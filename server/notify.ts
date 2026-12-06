import type { DB, Day, Mood, Reminder } from "../shared/types.ts";
import { GIVE_UP_AFTER, addDays, habitDay, moodForKind, nextNote, nowSlot, openHabits, plural, settle, slotOf, sortedReminders, streak } from "../shared/logic.ts";
import { CHAT, GIVE_UP, PUSH, VERDICT, contextOf as context, lastCallFooter, pick, type Tone } from "../shared/copy.ts";
import { load, save, saveState, secrets, state } from "./store.ts";
import { sendPush, type PushMessage } from "./push.ts";
import { sendChat, type ChatMessage } from "./telegram.ts";

// Decides what to send and when. One message per reminder covers every open habit; nothing is sent once they're all done.

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
export const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

/** The list of open habits with streaks and "you said next" notes, plus a Done button for each. */
export function openList(db: DB, today: Day): Pick<ChatMessage, "buttons"> & { lines: string } {
  const open = openHabits(db, today);
  const lines = open.map((h) => {
    const n = streak(db, h.id, today).count;
    const next = nextNote(db, h.id, today);
    return `${h.emoji} <b>${esc(h.name)}</b>${n ? `  ${plural(n, "day")}` : ""}${next ? `\n     <i>you said next: ${esc(cut(next, 90))}</i>` : ""}`;
  });
  return { lines: lines.join("\n"), buttons: open.map((h) => ({ text: `✓ ${h.emoji} ${h.name}`, data: `d:${h.id}:${today}` })) };
}

function verdictText(db: DB, today: Day) {
  const v = db.verdict;
  if (!v || v.told) return null;
  const recent = v.day === addDays(today, -1);
  if (v.frozen) return { mood: "frozen" as Mood, ...VERDICT.frozen(db.freezes, recent) };
  const top = [...v.habits].sort((a, b) => b.streak - a.streak)[0];
  const name = db.habits.find((h) => h.id === top.habit)?.name ?? "A habit";
  return { mood: "ash" as Mood, ...VERDICT.lost(name, top.streak, v.habits.length - 1, recent) };
}

function remember(id: string) {
  const st = state();
  st.recent = [...st.recent, id].slice(-14);
}

/** Builds and sends one reminder. `first` = the first one of the habit day, which also carries yesterday's verdict. */
async function fire(db: DB, r: Pick<Reminder, "kind" | "push" | "telegram">, now: Date, first: boolean) {
  const st = state();
  const today = habitDay(now, db.settings);
  const c = context(db, now);
  const verdict = first ? verdictText(db, today) : null;
  if (!c && !verdict) return; // everything is done: silence is the reward

  // Days of nothing: say so once, then back off to the first reminder of each day.
  if (first && !st.quiet && c && silentFor(db, today) >= GIVE_UP_AFTER) {
    st.quiet = true;
    if (r.push) await sendPush({ title: GIVE_UP.title, body: GIVE_UP.body, badge: c.n });
    if (r.telegram) await sendChat({ mood: "sulk", text: GIVE_UP.chat, ...pickButtons(db, today) });
    return;
  }
  if (st.quiet && !first) return;

  const tone: Tone = st.quiet ? "quiet" : r.kind;
  if (r.push) {
    let m: PushMessage | null = null;
    if (c) {
      const line = pick(PUSH[tone], c, st.recent);
      remember(line.id);
      m = { title: line.title(c), body: line.body(c), badge: c.n };
    }
    if (verdict) m = { title: verdict.title, body: m ? `${verdict.body} Today: ${c!.list}.` : verdict.body, badge: c?.n ?? 0 };
    if (m) await sendPush(m);
  }
  if (r.telegram) {
    const parts: string[] = [];
    if (verdict) parts.push(esc(verdict.chat));
    let buttons: ChatMessage["buttons"] = [];
    if (c) {
      const line = pick(CHAT[tone], c, st.recent);
      remember(line.id);
      const list = openList(db, today);
      buttons = list.buttons;
      parts.push(esc(line.text(c)), list.lines);
      if (r.kind === "last" && !st.quiet) parts.push(esc(lastCallFooter(c)));
    }
    await sendChat({ mood: verdict?.mood ?? (st.quiet ? "sulk" : moodForKind(r.kind)), text: parts.join("\n\n"), buttons });
  }
  if (verdict && db.verdict) {
    db.verdict.told = true;
    save();
  }
}

const pickButtons = (db: DB, today: Day) => ({ buttons: openList(db, today).buttons });

/** Full days in a row, up to yesterday, with nothing done at all while there was something to do. */
function silentFor(db: DB, today: Day): number {
  let n = 0;
  for (let d = addDays(today, -1); n < 60; d = addDays(d, -1), n++) {
    if (db.logs.some((l) => l.day === d)) break;
    if (!db.habits.some((h) => h.created <= d && (!h.archived || h.archived > d))) break;
  }
  return n;
}

/** A log came in: the back-off is over. */
export function wakeUp() {
  const st = state();
  if (st.quiet) {
    st.quiet = false;
    saveState();
  }
}

let busy = false;
/** Runs every few seconds: closes finished days and fires any reminder whose time has come. */
export async function tick(now = new Date()) {
  if (busy) return;
  busy = true;
  try {
    const db = load();
    const s = db.settings;
    const today = habitDay(now, s);
    if (settle(db, today)) save();

    const st = state();
    if (st.sentDay !== today) {
      st.sentDay = today;
      st.sent = [];
      saveState();
    }
    const at = nowSlot(now, s);
    const on = sortedReminders(s).filter((r) => r.on && (r.push || r.telegram));
    for (const [i, r] of on.entries()) {
      const slot = slotOf(r.time, s);
      const key = `${r.id}@${r.time}`;
      if (slot > at || st.sent.includes(key)) continue;
      st.sent.push(key);
      saveState();
      if (at - slot > 30) continue; // too late to be useful: the server was down, or the reminder was only just added
      await fire(db, r, now, i === 0).catch((err) => console.error("reminder failed", err));
      saveState();
    }
  } finally {
    busy = false;
  }
}

/** "Send a test" from the settings page: a real reminder in the given tone, right now, on one channel. */
export async function test(channel: "push" | "telegram"): Promise<number> {
  const db = load();
  const now = new Date();
  const c = context(db, now);
  if (channel === "push") {
    if (!c) return sendPush({ title: "Cinder here", body: "This is what a reminder looks like. Nothing is open right now.", badge: 0 });
    const line = pick(PUSH.guilt, c, []);
    return sendPush({ title: line.title(c), body: line.body(c), badge: c.n });
  }
  if (!secrets().telegram?.chat) return 0;
  if (!c) return (await sendChat({ mood: "happy", text: "This is what a reminder looks like. Nothing is open right now, so I'm glowing.", buttons: [] })) ? 1 : 0;
  const list = openList(db, habitDay(now, db.settings));
  return (await sendChat({ mood: "worried", text: `${esc(pick(CHAT.guilt, c, []).text(c))}\n\n${list.lines}`, buttons: list.buttons })) ? 1 : 0;
}
