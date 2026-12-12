import type { DB, Day, Habit, Log, Mood, Settings, Step } from "./types.ts";

export const FREEZE_CAP = 2;
/** A habit's streak hitting a multiple of this pays one freeze back. */
export const EARN_EVERY = 7;
/** Full days of nothing before the reminders back off. */
export const GIVE_UP_AFTER = 5;

export const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- days and clock ----------

export const mins = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** The calendar date and minutes past midnight on the wall clock in a time zone. */
export function wall(now: Date, tz: string): { day: Day; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: validZone(tz) ? tz : "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(now);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const addDays = (day: Day, n: number): Day => new Date(Date.parse(day + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: Day, b: Day) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);

/** The habit day it is right now: before dayEnds it is still yesterday. */
export function habitDay(now: Date, s: Settings): Day {
  const w = wall(now, s.tz);
  return w.minutes < mins(s.dayEnds) ? addDays(w.day, -1) : w.day;
}

/** Minutes into the habit day (0 = the moment the day starts). Reminders are ordered and fired by this. */
export const slotOf = (time: string, s: Settings) => (mins(time) - mins(s.dayEnds) + 1440) % 1440;
export const nowSlot = (now: Date, s: Settings) => (wall(now, s.tz).minutes - mins(s.dayEnds) + 1440) % 1440;
export const minutesLeft = (now: Date, s: Settings) => 1440 - nowSlot(now, s);

/** How far past its time a habit is right now, in minutes. Negative: still to come. */
export const lateBy = (h: Habit, now: Date, s: Settings) => nowSlot(now, s) - slotOf(h.at, s);
/** The wall clock right now, "20:47". */
export const clockOf = (now: Date, s: Settings) => hhmm(wall(now, s.tz).minutes);

export const fmtLeft = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m} min`);
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// ---------- habits and logs ----------

export const activeOn = (h: Habit, day: Day) => h.created <= day && (!h.archived || h.archived > day);
export const activeHabits = (db: DB, day: Day) => db.habits.filter((h) => activeOn(h, day));
export const logFor = (db: DB, habit: string, day: Day): Log | undefined => db.logs.find((l) => l.habit === habit && l.day === day);
export const openHabits = (db: DB, day: Day) => activeHabits(db, day).filter((h) => !logFor(db, h.id, day));

/** The latest "what's next" the owner wrote for a habit before the given day, and when. Days done without a note don't erase it. */
export function lastNext(db: DB, habit: string, before: Day): { text: string; day: Day; stale: boolean } | undefined {
  let best: Log | undefined;
  let latest: Day = "";
  for (const l of db.logs) {
    if (l.habit !== habit || l.day >= before) continue;
    if (l.day > latest) latest = l.day;
    if (l.next?.trim() && (!best || l.day > best.day)) best = l;
  }
  return best && { text: best.next!.trim(), day: best.day, stale: best.day !== latest };
}
export const nextNote = (db: DB, habit: string, before: Day) => lastNext(db, habit, before)?.text;

// ---------- streaks ----------

export interface Streak {
  count: number; // done days in the current unbroken run (frozen days bridge the run but don't add to it)
  doneToday: boolean;
  best: number;
  total: number; // days done, ever
}

export function streak(db: DB, habit: string, today: Day): Streak {
  const done = new Set<Day>();
  let first = today;
  for (const l of db.logs)
    if (l.habit === habit) {
      done.add(l.day);
      if (l.day < first) first = l.day;
    }
  const frozen = new Set(db.frozen);
  const doneToday = done.has(today);

  let count = 0;
  for (let d = doneToday ? today : addDays(today, -1); d >= first; d = addDays(d, -1)) {
    if (done.has(d)) count++;
    else if (!frozen.has(d)) break;
  }

  let best = 0;
  let run = 0;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (done.has(d)) best = Math.max(best, ++run);
    else if (!frozen.has(d) && d !== today) run = 0;
  }
  return { count, doneToday, best: Math.max(best, count), total: done.size };
}

// ---------- closing days: freezes and lost streaks ----------

/** Closes every day before `today` that isn't closed yet. A missed day with a streak at stake burns a freeze, or ends the streaks. */
export function settle(db: DB, today: Day): boolean {
  const last = addDays(today, -1);
  if (db.settled === null) {
    db.settled = last;
    return true;
  }
  if (db.settled >= last) return false;
  for (let d = addDays(db.settled, 1); d <= last; d = addDays(d, 1)) {
    // Streak as it stood going into the missed day.
    const atStake = openHabits(db, d)
      .map((h) => ({ habit: h.id, streak: streak(db, h.id, d).count }))
      .filter((x) => x.streak > 0);
    if (atStake.length) {
      const frozen = db.freezes > 0;
      if (frozen) {
        db.freezes--;
        db.frozen.push(d);
      }
      db.verdict = { day: d, frozen, habits: atStake };
    }
    db.settled = d;
  }
  return true;
}

/** Marks a habit done (or updates its note). Returns whether this earned a freeze. */
export function logDone(db: DB, habit: string, day: Day, patch: Pick<Log, "did" | "next" | "minutes">, via: Log["via"], at: string): { earned: boolean } {
  const existing = logFor(db, habit, day);
  const clean = {
    did: patch.did?.trim() || undefined,
    next: patch.next?.trim() || undefined,
    minutes: patch.minutes && patch.minutes > 0 ? Math.min(Math.round(patch.minutes), 1440) : undefined,
  };
  if (existing) Object.assign(existing, clean);
  else db.logs.push({ habit, day, at, via, ...clean });

  // Done after the fact: if nothing is missing on a frozen day any more, the freeze comes back.
  if (!existing && db.frozen.includes(day) && openHabits(db, day).length === 0) {
    db.frozen = db.frozen.filter((d) => d !== day);
    db.freezes = Math.min(FREEZE_CAP, db.freezes + 1);
  }

  let earned = false;
  const key = `${habit}:${day}`;
  if (!existing && !db.earned.includes(key)) {
    const n = streak(db, habit, day).count;
    if (n > 0 && n % EARN_EVERY === 0 && db.freezes < FREEZE_CAP) {
      db.freezes++;
      db.earned.push(key);
      earned = true;
    }
  }
  return { earned };
}

export function undoLog(db: DB, habit: string, day: Day) {
  db.logs = db.logs.filter((l) => !(l.habit === habit && l.day === day));
}

// ---------- when reminders go out ----------

export const DEFAULT_AT = "20:00";
export const DEFAULT_STOP = "01:30";
/** The heads-up comes about this long before a habit's time. */
const SOON = 45;
/** Minutes past a habit's time for each follow-up. The gaps grow, so a morning habit doesn't fill the whole day. */
const LATE = [40, 100, 180, 300, 450, 630, 840, 1080];
/** Last calls, in minutes before settings.stop. They are for everything still open. */
const LAST = [110, 58, 14];
/** Habits set for about the same time: a reminder for one that is due this soon after the same reminder for another goes out with it. */
export const MERGE = 30;

export interface Due {
  key: string; // names the reminder for the day. Holds the habit's time, so moving the time gives a fresh set.
  habit: string | null; // null: a last call (or the morning news), not tied to one habit
  step: Step | "news";
  slot: number; // minutes into the habit day
  via: "push" | "telegram" | "both";
}

/** A number from 0 to 1 that is always the same for the same seed: the day's "random" times survive a restart. */
export function rnd(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const jitter = (seed: string, by: number) => Math.round((rnd(seed) * 2 - 1) * by);

/** The slot after which nothing is sent. A stop time that isn't in the second half of the day counts as the end of the day. */
export function stopSlot(s: Settings): number {
  const x = slotOf(s.stop, s);
  return x < 720 ? 1435 : Math.min(x, 1435);
}

/**
 * Every reminder of one day, in order. Nothing is fixed to the clock: each one lands a different number of minutes
 * off every day, so it can't be expected. A habit gets a heads-up before its time, one at its time, and follow-ups
 * after it that say how late it is. The last calls lead up to settings.stop.
 */
export function schedule(db: DB, day: Day): Due[] {
  const s = db.settings;
  const stop = stopSlot(s);
  const out: Due[] = [];
  for (const h of activeHabits(db, day)) {
    const t = slotOf(h.at, s);
    const id = `${h.id}@${h.at}`;
    const seed = `${day}:${id}`;
    // Push and Telegram take turns down a habit's reminders. Which one starts changes by day.
    const flip = rnd(seed + ":via") < 0.5;
    const via = (i: number): Due["via"] => ((i % 2 === 0) === flip ? "push" : "telegram");
    out.push({ key: `${id}:soon`, habit: h.id, step: "soon", slot: t - SOON + jitter(seed + ":soon", 12), via: via(0) });
    out.push({ key: `${id}:now`, habit: h.id, step: "now", slot: Math.max(1, t + 3 + jitter(seed + ":now", 7)), via: "both" });
    LATE.forEach((after, i) => {
      const slot = t + after + jitter(`${seed}:late${i}`, Math.min(25, 10 + i * 4));
      if (slot < stop - LAST[0] - 15) out.push({ key: `${id}:late${i}`, habit: h.id, step: i < 2 ? "late" : "guilt", slot, via: via(i + 1) });
    });
  }
  LAST.forEach((before, i) => {
    const final = i === LAST.length - 1;
    out.push({ key: `last${i}@${s.stop}`, habit: null, step: "last", slot: stop - before + jitter(`${day}:last${i}`, final ? 6 : 12), via: final ? "both" : rnd(`${day}:lastvia`) < 0.5 === (i % 2 === 0) ? "push" : "telegram" });
  });
  // A freeze was used or a streak ended overnight: that is news, and it comes in the morning even if the habits are for the evening.
  if (db.verdict && !db.verdict.told) out.push({ key: `news:${db.verdict.day}`, habit: null, step: "news", slot: slotOf("10:00", s) + jitter(`${day}:news`, 40), via: "both" });
  return out.filter((d) => d.slot >= 0 && d.slot <= stop).sort((a, b) => a.slot - b.slot);
}

// ---------- mood ----------

/** How Cinder looks right now: lit when everything is done, calm until the first habit's time, then worse the later it gets. */
export function moodOf(db: DB, now: Date, quiet = false): Mood {
  const s = db.settings;
  const today = habitDay(now, s);
  if (!activeHabits(db, today).length) return "hopeful";
  const open = openHabits(db, today);
  if (!open.length) return "happy";
  if (quiet) return "sulk";
  const late = Math.max(...open.map((h) => lateBy(h, now, s)));
  if (late < 0) return "hopeful";
  if (nowSlot(now, s) >= stopSlot(s) - LAST[0]) return "panic";
  return late >= 90 ? "worried" : "uneasy";
}

// ---------- defaults and older files ----------

export const emptyDB = (tz = "UTC"): DB => ({
  version: 2,
  habits: [],
  logs: [],
  frozen: [],
  freezes: FREEZE_CAP,
  earned: [],
  settings: { tz, dayEnds: "03:00", stop: DEFAULT_STOP },
  settled: null,
});

/**
 * Brings a file written by an older version up to date. Version 1 had a hand-made list of reminder times;
 * now each habit has its own time and the reminders follow from it. Returns whether anything changed.
 */
export function migrate(db: DB): boolean {
  const raw = db as unknown as { version: number; settings: Settings & { reminders?: { time: string; on: boolean }[] } };
  if (raw.version >= 2) return false;
  for (const h of db.habits) h.at ??= DEFAULT_AT;
  const s = raw.settings;
  if (!s.stop) {
    // Keep the owner's latest reminder as the point where reminders stop.
    const latest = Math.max(-1, ...(s.reminders ?? []).filter((r) => r.on).map((r) => slotOf(r.time, s)));
    s.stop = latest >= 720 ? hhmm((Math.min(latest + 10, 1435) + mins(s.dayEnds)) % 1440) : DEFAULT_STOP;
  }
  delete s.reminders;
  raw.version = 2;
  return true;
}
