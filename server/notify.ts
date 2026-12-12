import type { DB, Day } from "../shared/types.ts";
import { GIVE_UP_AFTER, MERGE, addDays, fmtMinutes, habitDay, lateBy, nextNote, nowSlot, openHabits, plural, schedule, settle, stopSlot, streak, type Due } from "../shared/logic.ts";
import { CHAT, GIVE_UP, MEMORY, PUSH, VERDICT, contextOf, lastCallFooter, pick, type Ctx, type Tone } from "../shared/copy.ts";
import { posterSvg, postersFor, type PosterCtx, type PosterTone } from "../shared/posters.ts";
import { load, save, saveState, secrets, state } from "./store.ts";
import { sendPush, type PushMessage } from "./push.ts";
import { sendChat, type ChatMessage } from "./telegram.ts";
import { png } from "./art.ts";

// Decides what to send and when. The times come from schedule(): around each habit's own time, never the same two days running.
// One message covers every habit it is about; nothing is sent once they're all done.

/** A reminder that is this many minutes overdue is dropped: the server was down, or the habit's time was only just changed. */
const STALE = 30;
/** Minutes of peace after any reminder. One that falls inside waits. */
const GAP = 10;

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
export const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

/** The open habits, most overdue first, with how late each is, its streak and its "you said next" note, plus a Done button for each. */
export function openList(db: DB, today: Day, now: Date): Pick<ChatMessage, "buttons"> & { lines: string } {
  const s = db.settings;
  const open = [...openHabits(db, today)].sort((a, b) => lateBy(b, now, s) - lateBy(a, now, s));
  const lines = open.map((h) => {
    const n = streak(db, h.id, today).count;
    const late = lateBy(h, now, s);
    const when = late >= 10 ? `${fmtMinutes(late)} late` : late > -10 ? "now" : `around ${h.at}`;
    const next = nextNote(db, h.id, today);
    return `${h.emoji} <b>${esc(h.name)}</b>  ${when}${n ? `, ${plural(n, "day")} at stake` : ""}${next ? `\n     <i>you said next: ${esc(cut(next, 90))}</i>` : ""}`;
  });
  return { lines: lines.join("\n"), buttons: open.map((h) => ({ text: `✓ ${h.emoji} ${h.name}`, data: `d:${h.id}:${today}` })) };
}

function verdictText(db: DB, today: Day) {
  const v = db.verdict;
  if (!v || v.told) return null;
  const recent = v.day === addDays(today, -1);
  if (v.frozen) return { tone: "frozen" as PosterTone, ...VERDICT.frozen(db.freezes, recent) };
  const top = [...v.habits].sort((a, b) => b.streak - a.streak)[0];
  const name = db.habits.find((h) => h.id === top.habit)?.name ?? "A habit";
  return { tone: "ash" as PosterTone, ...VERDICT.lost(name, top.streak, v.habits.length - 1, recent) };
}

function remember(id: string) {
  const st = state();
  st.recent = [...st.recent, id].slice(-MEMORY);
}

const NOTHING: PosterCtx = { at: "", clock: "", ago: "", until: "", left: "", streak: 0, freezes: 0 };

/** Draws a picture for a tone that wasn't used lately. Never throws: a message without a picture beats no message. */
export function picture(tone: PosterTone, c: Partial<PosterCtx> = {}): Buffer | undefined {
  try {
    const full = { ...NOTHING, ...c };
    const p = pick(postersFor(tone), full, state().recent);
    remember(p.id);
    return png(posterSvg(p, full));
  } catch (err) {
    console.error("picture failed", err);
  }
}

const RANK: Record<Due["step"], number> = { news: 0, soon: 1, now: 2, late: 3, guilt: 4, last: 5 };

/** Builds and sends one message for the reminders that came due together. */
async function fire(db: DB, items: Due[], now: Date) {
  const st = state();
  const s = db.settings;
  const today = habitDay(now, s);
  const open = openHabits(db, today);
  const top = [...items].sort((a, b) => RANK[b.step] - RANK[a.step])[0];

  // Who it is about: the habits whose reminders these are. A last call is for everything whose time has come.
  const ids = new Set(items.map((i) => i.habit));
  const about = open.filter((h) => ids.has(h.id) || (top.step === "last" && lateBy(h, now, s) >= 0));
  const focus = top.step === "last" ? [...about].sort((a, b) => streak(db, b.id, today).count - streak(db, a.id, today).count)[0] : about.find((h) => h.id === top.habit);
  const c = about.length ? contextOf(db, now, about, focus) : null;
  // Whatever goes out first in a day also carries the news of the night: a freeze used, or a streak lost.
  const verdict = verdictText(db, today);
  if (!c && !verdict) return; // nothing open that this is about: silence is the reward

  const can = { push: secrets().devices.length > 0, telegram: Boolean(secrets().telegram?.chat) };
  // Each reminder has its channel. If that one isn't set up, the other takes it.
  const want = verdict || items.some((i) => i.via === "both") ? "both" : top.via;
  const push = can.push && (want !== "telegram" || !can.telegram);
  const chat = can.telegram && (want !== "push" || !can.push);
  const list = openList(db, today, now);

  // Days of nothing: say so once, then back off to one reminder a day.
  if (c && !st.quiet && silentFor(db, today) >= GIVE_UP_AFTER) {
    st.quiet = true;
    st.quietDay = today;
    if (can.push) await sendPush({ title: GIVE_UP.title, body: GIVE_UP.body, badge: open.length });
    if (can.telegram) await sendChat({ picture: picture("quiet"), text: GIVE_UP.chat, buttons: list.buttons });
    return;
  }
  if (st.quiet) {
    if (st.quietDay === today) return;
    st.quietDay = today;
  }

  const tone: Tone = st.quiet || top.step === "news" ? "quiet" : top.step;
  if (push) {
    let m: PushMessage | null = null;
    if (c) {
      const line = pick(PUSH[tone], c, st.recent);
      remember(line.id);
      m = { title: line.title(c), body: line.body(c), badge: open.length };
    }
    if (verdict) m = { title: verdict.title, body: open.length ? `${verdict.body} Today: ${open.map((h) => `${h.name} around ${h.at}`).join(", ")}.` : verdict.body, badge: open.length };
    if (m) await sendPush(m);
  }
  if (chat) {
    const parts: string[] = [];
    if (verdict) parts.push(esc(verdict.chat));
    if (c) {
      const line = pick(CHAT[tone], c, st.recent);
      remember(line.id);
      parts.push(esc(line.text(c)), list.lines);
      if (tone === "last") parts.push(esc(lastCallFooter(c)));
    } else if (list.lines) parts.push(list.lines);
    await sendChat({ picture: picture(verdict?.tone ?? tone, c ?? { freezes: db.freezes }), text: parts.join("\n\n"), buttons: list.buttons });
  }
  if (verdict && db.verdict && (push || chat)) {
    db.verdict.told = true;
    save();
  }
}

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
/** Runs every few seconds: closes finished days and sends whatever has come due. */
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
    const open = new Set(openHabits(db, today).map((h) => h.id));
    // A done habit's reminders are skipped, not ticked off: marked "not done after all", it gets the rest of them.
    const live = schedule(db, today).filter((d) => !st.sent.includes(d.key) && (d.habit === null || open.has(d.habit)));
    const due = live.filter((d) => d.slot <= at);
    if (!due.length) return;
    const fresh = due.filter((d) => at - d.slot <= STALE);
    if (!fresh.length) {
      st.sent.push(...due.map((d) => d.key));
      return saveState();
    }
    if (now.getTime() - st.lastAt < GAP * 60_000) return;
    // The same reminder for another habit, about to come due, goes into this message: two habits set for the same time don't ping twice.
    const soon = live.filter((d) => d.slot > at && d.slot <= at + MERGE && d.habit !== null && fresh.some((f) => f.step === d.step && f.habit !== d.habit));
    st.sent.push(...due.map((d) => d.key), ...soon.map((d) => d.key));
    st.lastAt = now.getTime();
    saveState();
    await fire(db, [...fresh, ...soon], now).catch((err) => console.error("reminder failed", err));
    saveState();
  } finally {
    busy = false;
  }
}

/** The tone a reminder would have if one went out right now. */
function toneNow(db: DB, now: Date, c: Ctx): Tone {
  const s = db.settings;
  if (c.late < -5) return "soon";
  if (c.late < 20) return "now";
  if (nowSlot(now, s) >= stopSlot(s) - 110) return "last";
  return c.late < 150 ? "late" : "guilt";
}

/** "Send a test" from the settings page: a real reminder, as it would read right now, on one channel. */
export async function test(channel: "push" | "telegram"): Promise<number> {
  const db = load();
  const now = new Date();
  const st = state();
  const today = habitDay(now, db.settings);
  const c = contextOf(db, now);
  const tone = c ? toneNow(db, now, c) : "soon";
  try {
    if (channel === "push") {
      if (!c) return await sendPush({ title: "Cinder here", body: "This is what a reminder looks like. Nothing is open right now.", badge: 0 });
      const line = pick(PUSH[tone], c, st.recent);
      remember(line.id);
      return await sendPush({ title: line.title(c), body: line.body(c), badge: c.n });
    }
    if (!secrets().telegram?.chat) return 0;
    if (!c) return (await sendChat({ picture: picture("happy"), text: "This is what a reminder looks like. Nothing is open right now, so I'm glowing.", buttons: [] })) ? 1 : 0;
    const list = openList(db, today, now);
    const line = pick(CHAT[tone], c, st.recent);
    remember(line.id);
    return (await sendChat({ picture: picture(tone, c), text: `${esc(line.text(c))}\n\n${list.lines}`, buttons: list.buttons })) ? 1 : 0;
  } finally {
    saveState();
  }
}
