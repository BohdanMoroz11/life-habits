import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PushSubscription } from "web-push";
import type { Habit, Payload, Settings } from "../shared/types.ts";
import { DEFAULT_AT, habitDay, logDone, logFor, mins, settle, slotOf, undoLog, validZone } from "../shared/logic.ts";
import { load, save, saveSecrets, secrets, state } from "./store.ts";
import { vapid } from "./push.ts";
import { connect, disconnect, startPolling } from "./telegram.ts";
import { test, tick, wakeUp } from "./notify.ts";

const PORT = Number(process.env.PORT ?? 5210);
const HOST = process.env.HOST ?? "127.0.0.1"; // local default; the container sets HOST and PORT
const root = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: "1mb" }));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function payload(): Payload {
  const db = load();
  if (settle(db, habitDay(new Date(), db.settings))) save();
  const t = secrets().telegram;
  return {
    db,
    channels: {
      push: { publicKey: vapid().publicKey, devices: secrets().devices.length },
      telegram: { bot: t?.bot, linked: Boolean(t?.chat), link: t && !t.chat ? `https://t.me/${t.bot}?start=${t.code}` : undefined },
    },
    quiet: state().quiet,
  };
}

app.get("/api/db", (_req, res) => res.json(payload()));

// ---------- habits ----------

app.put("/api/habits/:id", (req, res) => {
  const db = load();
  const name = text(req.body?.name, 60);
  if (!name) return res.status(400).json({ error: "A habit needs a name." });
  const today = habitDay(new Date(), db.settings);
  const existing = db.habits.find((h) => h.id === req.params.id);
  const archived = req.body?.archived ? (existing?.archived ?? today) : undefined;
  const at = typeof req.body?.at === "string" && TIME.test(req.body.at) ? req.body.at : (existing?.at ?? DEFAULT_AT);
  const next: Habit = { id: req.params.id, name, emoji: text(req.body?.emoji, 8) || "🔥", at, created: existing?.created ?? today, archived };
  if (existing) Object.assign(existing, next);
  else db.habits.push(next);
  save();
  res.json(payload());
});

app.delete("/api/habits/:id", (req, res) => {
  const db = load();
  db.habits = db.habits.filter((h) => h.id !== req.params.id);
  db.logs = db.logs.filter((l) => l.habit !== req.params.id);
  save();
  res.json(payload());
});

app.post("/api/habits/order", (req, res) => {
  const db = load();
  const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const at = (id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  db.habits.sort((a, b) => at(a.id) - at(b.id));
  save();
  res.json(payload());
});

// ---------- done / not done ----------

app.put("/api/logs/:habit/:day", (req, res) => {
  const db = load();
  const { habit, day } = req.params;
  const today = habitDay(new Date(), db.settings);
  const h = db.habits.find((x) => x.id === habit);
  if (!h || !DAY.test(day) || day > today || day < h.created) return res.status(400).json({ error: "That day can't be logged." });
  const minutes = Number(req.body?.minutes);
  const fresh = !logFor(db, habit, day);
  const { earned } = logDone(db, habit, day, { did: text(req.body?.did, 2000), next: text(req.body?.next, 2000), minutes: Number.isFinite(minutes) ? minutes : undefined }, "app", new Date().toISOString());
  save();
  if (fresh) wakeUp();
  res.json({ ...payload(), earned });
});

app.delete("/api/logs/:habit/:day", (req, res) => {
  undoLog(load(), req.params.habit, req.params.day);
  save();
  res.json(payload());
});

app.post("/api/verdict/seen", (_req, res) => {
  const db = load();
  if (db.verdict) db.verdict.seen = true;
  save();
  res.json(payload());
});

// ---------- settings ----------

app.put("/api/settings", (req, res) => {
  const db = load();
  const b = req.body as Partial<Settings>;
  const s = db.settings;
  if (typeof b.tz === "string" && validZone(b.tz)) s.tz = b.tz;
  // The day may end anywhere from midnight to 06:00: later than that and "last night" starts eating the morning.
  if (typeof b.dayEnds === "string" && TIME.test(b.dayEnds) && mins(b.dayEnds) <= 360) s.dayEnds = b.dayEnds;
  // Reminders have to stop somewhere in the second half of the day, or the last calls would have nowhere to go.
  if (typeof b.stop === "string" && TIME.test(b.stop)) {
    if (slotOf(b.stop, s) < 720) return res.status(400).json({ error: "Reminders have to stop in the evening or at night, before the day ends." });
    s.stop = b.stop;
  }
  save();
  res.json(payload());
});

// ---------- channels ----------

app.post("/api/push/subscribe", (req, res) => {
  const sub = req.body as PushSubscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return res.status(400).json({ error: "bad subscription" });
  const s = secrets();
  s.devices = [...s.devices.filter((d) => d.endpoint !== sub.endpoint), { endpoint: sub.endpoint, keys: sub.keys }];
  saveSecrets();
  res.json(payload());
});

app.post("/api/push/unsubscribe", (req, res) => {
  const s = secrets();
  s.devices = s.devices.filter((d) => d.endpoint !== req.body?.endpoint);
  saveSecrets();
  res.json(payload());
});

app.put("/api/telegram", async (req, res) => {
  const r = await connect(text(req.body?.token, 200));
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json(payload());
});

app.delete("/api/telegram", (_req, res) => {
  disconnect();
  res.json(payload());
});

app.post("/api/test/:channel", async (req, res) => {
  const channel = req.params.channel === "telegram" ? "telegram" : "push";
  try {
    res.json({ sent: await test(channel) });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Sending failed." });
  }
});

// Serve the built frontend.
const dist = path.join(root, "../dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));

app.listen(PORT, HOST, () => console.log(`life-habits on http://${HOST}:${PORT}`));

// Reminders and day closing. NO_REMINDERS=1 keeps a local copy quiet while the live one is running.
if (!process.env.NO_REMINDERS) {
  if (secrets().telegram) startPolling();
  setInterval(() => void tick().catch((err) => console.error("tick failed", err)), 20_000);
  void tick().catch((err) => console.error("tick failed", err));
}
