import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Mood } from "../shared/types.ts";
import { habitDay, logDone, logFor, openHabits, plural, streak } from "../shared/logic.ts";
import { load, save, saveSecrets, saveState, secrets, state } from "./store.ts";
import { PUBLIC_URL } from "./push.ts";
import { esc, openList, wakeUp } from "./notify.ts";

// The Telegram side: Cinder's picture with the reminder, a Done button per habit, and replies that become notes.
// Uses long polling (outgoing requests only), so nothing has to get in past the hub login.

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), "../web/public/cinder");

interface Reply {
  ok: boolean;
  result?: any;
  description?: string;
}

async function call(method: string, body: Record<string, unknown> | FormData, token = secrets().telegram?.token, timeout = 20_000): Promise<Reply> {
  if (!token) return { ok: false, description: "no bot connected" };
  const form = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: form ? undefined : { "content-type": "application/json" },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  return (await r.json()) as Reply;
}

export interface ChatMessage {
  mood?: Mood; // which picture of Cinder to send along
  text: string; // HTML
  buttons: { text: string; data: string }[];
}

const keyboard = (buttons: ChatMessage["buttons"]) => ({
  inline_keyboard: [...buttons.map((b) => [{ text: b.text, callback_data: b.data }]), [{ text: "Open the app", url: PUBLIC_URL }]],
});

/** Sends to the linked chat. Returns the message id, or null if there is no linked chat or Telegram refused. */
export async function sendChat(m: ChatMessage): Promise<number | null> {
  const chat = secrets().telegram?.chat;
  if (!chat) return null;
  const markup = keyboard(m.buttons);
  let r: Reply | undefined;
  if (m.mood && m.text.length <= 1000) r = await sendPhoto(chat, m.mood, m.text, markup);
  if (!r?.ok) r = await call("sendMessage", { chat_id: chat, text: m.text, parse_mode: "HTML", reply_markup: markup });
  if (!r.ok) console.error("telegram refused", r.description);
  return r.ok ? r.result.message_id : null;
}

async function sendPhoto(chat: number, mood: Mood, caption: string, markup: unknown): Promise<Reply | undefined> {
  const file = path.join(art, `${mood}.png`);
  if (!fs.existsSync(file)) return;
  const st = state();
  const v = Math.round(fs.statSync(file).mtimeMs);
  const known = st.files[mood]?.v === v ? st.files[mood].id : undefined;
  if (known) {
    const r = await call("sendPhoto", { chat_id: chat, photo: known, caption, parse_mode: "HTML", reply_markup: markup });
    if (r.ok) return r;
  }
  // First time for this picture: upload it, then reuse the id Telegram gives back.
  const form = new FormData();
  form.set("chat_id", String(chat));
  form.set("caption", caption);
  form.set("parse_mode", "HTML");
  form.set("reply_markup", JSON.stringify(markup));
  form.set("photo", new Blob([fs.readFileSync(file)], { type: "image/png" }), `${mood}.png`);
  const r = await call("sendPhoto", form);
  const id = r.result?.photo?.at(-1)?.file_id;
  if (r.ok && id) {
    st.files[mood] = { id, v };
    saveState();
  }
  return r;
}

// ---------- connecting a bot ----------

/** Checks the token with Telegram and stores it. The chat is linked when the owner opens the bot through the link. */
export async function connect(token: string): Promise<{ ok: boolean; error?: string }> {
  let me: Reply;
  try {
    me = await call("getMe", {}, token);
  } catch {
    return { ok: false, error: "Couldn't reach Telegram. Try again." };
  }
  if (!me.ok) return { ok: false, error: "Telegram doesn't recognise that token. Copy it again from BotFather." };
  secrets().telegram = { token, bot: me.result.username, code: crypto.randomBytes(8).toString("hex") };
  saveSecrets();
  startPolling();
  return { ok: true };
}

export function disconnect() {
  delete secrets().telegram;
  saveSecrets();
  generation++;
}

// ---------- incoming: Done taps, notes, /today ----------

let generation = 0;
export function startPolling() {
  const mine = ++generation;
  void (async () => {
    let offset = 0;
    while (mine === generation && secrets().telegram) {
      try {
        const r = await call("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] }, undefined, 65_000);
        if (!r.ok) {
          console.error("telegram polling", r.description);
          await new Promise((f) => setTimeout(f, 10_000));
          continue;
        }
        for (const u of r.result) {
          offset = u.update_id + 1;
          await handle(u).catch((err) => console.error("telegram update failed", err));
        }
      } catch {
        await new Promise((f) => setTimeout(f, 5_000));
      }
    }
  })();
}

async function handle(u: any) {
  const t = secrets().telegram;
  if (!t) return;
  const chat: number | undefined = u.message?.chat?.id ?? u.callback_query?.message?.chat?.id;
  const text: string = u.message?.text?.trim() ?? "";

  // Linking: only the link from the settings page carries the right code, so nobody else can claim the bot.
  if (text.startsWith("/start") && text.split(/\s+/)[1] === t.code && chat) {
    t.chat = chat;
    saveSecrets();
    await sendChat({ mood: "hopeful", text: "Linked. I'm Cinder. I stay lit as long as you do your habits, and I'll be in touch when you don't.\n\n/today shows what's open.", buttons: [] });
    return;
  }
  if (!chat || chat !== t.chat) return;

  if (u.callback_query) return tapped(u.callback_query);

  const prompt = u.message?.reply_to_message && state().prompts.find((p) => p.message === u.message.reply_to_message.message_id);
  if (prompt && text) return noted(prompt, text);

  if (text === "/today" || text === "/start") return today();
  if (text) await call("sendMessage", { chat_id: chat, text: "To add a note, reply to one of my “done” messages. /today shows what's open." });
}

async function today() {
  const db = load();
  const day = habitDay(new Date(), db.settings);
  const list = openList(db, day);
  if (!db.habits.length) await sendChat({ mood: "hopeful", text: "No habits yet. Add one in the app.", buttons: [] });
  else if (!list.buttons.length) await sendChat({ mood: "happy", text: "Everything's done today. I'm glowing.", buttons: [] });
  else await sendChat({ text: `Still open today:\n\n${list.lines}`, buttons: list.buttons });
}

async function tapped(q: any) {
  const [, habit, day] = String(q.data ?? "").split(":");
  const db = load();
  const now = new Date();
  const todayIs = habitDay(now, db.settings);
  const h = db.habits.find((x) => x.id === habit);
  const answer = (text: string) => call("answerCallbackQuery", { callback_query_id: q.id, text });
  if (!h) return answer("That habit is gone.");
  if (day !== todayIs) return answer("That day is closed. Open the app to fix it.");
  if (logFor(db, habit, day)) {
    await answer("Already done.");
  } else {
    const { earned } = logDone(db, habit, day, {}, "telegram", now.toISOString());
    save();
    wakeUp();
    await answer("Done.");
    const n = streak(db, habit, day).count;
    const open = openHabits(db, day).length;
    const lines = [
      `✓ <b>${esc(h.name)}</b> done. ${n === 1 ? "Day 1." : `${n} days in a row.`}${earned ? " That earned a freeze." : ""}`,
      open ? `${plural(open, "habit")} still open.` : "That's everything for today. I'm glowing.",
      "<i>Reply to this message to add a note or the time you spent, like “40m chapter 3”.</i>",
    ];
    const id = await sendChat({ mood: open ? undefined : "happy", text: lines.join("\n"), buttons: [] });
    if (id) {
      const st = state();
      st.prompts = [...st.prompts, { message: id, habit, day }].slice(-40);
      saveState();
    }
  }
  // Take the finished habit's button off the reminder it was tapped on.
  if (q.message) await call("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: keyboard(openList(db, todayIs).buttons) });
}

/** "40m chapter 3" → 40 minutes and the note "chapter 3". Either part alone works too. */
export function parseNote(text: string): { minutes?: number; did?: string } {
  const m = text.match(/^(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b[\s,.:;-]*/i);
  if (!m) return { did: text };
  const n = Number(m[1].replace(",", "."));
  const minutes = Math.round(/^h/i.test(m[2]) ? n * 60 : n);
  return { minutes, did: text.slice(m[0].length).trim() || undefined };
}

async function noted(prompt: { habit: string; day: string }, text: string) {
  const db = load();
  const log = logFor(db, prompt.habit, prompt.day);
  const chat = secrets().telegram?.chat;
  if (!log) return void (await call("sendMessage", { chat_id: chat, text: "That one isn't marked done any more, so there's nothing to attach the note to." }));
  const { minutes, did } = parseNote(text);
  logDone(db, prompt.habit, prompt.day, { did: did ?? log.did, next: log.next, minutes: minutes ?? log.minutes }, "telegram", log.at);
  save();
  await call("sendMessage", { chat_id: chat, text: "Saved." });
}
