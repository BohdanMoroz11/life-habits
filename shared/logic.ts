import type { DB, Day, Habit, Log, Mood, Reminder, ReminderKind, Settings } from "./types.ts";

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

export const sortedReminders = (s: Settings): Reminder[] => [...s.reminders].sort((a, b) => slotOf(a.time, s) - slotOf(b.time, s));

export const fmtLeft = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m} min`);
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// ---------- habits and logs ----------

export const activeOn = (h: Habit, day: Day) => h.created <= day && (!h.archived || h.archived > day);
export const activeHabits = (db: DB, day: Day) => db.habits.filter((h) => activeOn(h, day));
export const logFor = (db: DB, habit: string, day: Day): Log | undefined => db.logs.find((l) => l.habit === habit && l.day === day);
export const openHabits = (db: DB, day: Day) => activeHabits(db, day).filter((h) => !logFor(db, h.id, day));

/** The latest "what's next" the owner left for a habit before the given day. */
export function nextNote(db: DB, habit: string, before: Day): string | undefined {
  let best: Log | undefined;
  for (const l of db.logs) if (l.habit === habit && l.day < before && (!best || l.day > best.day)) best = l;
  return best?.next?.trim() || undefined;
}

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

// ---------- mood ----------

const KIND_MOOD: Record<ReminderKind, Mood> = { plan: "hopeful", nudge: "uneasy", guilt: "worried", last: "panic" };
export const moodForKind = (k: ReminderKind) => KIND_MOOD[k];

/** How Cinder looks right now: lit when everything is done, otherwise as far gone as the latest reminder that has passed. */
export function moodOf(db: DB, now: Date, quiet = false): Mood {
  const s = db.settings;
  const today = habitDay(now, s);
  if (!activeHabits(db, today).length) return "hopeful";
  if (!openHabits(db, today).length) return "happy";
  if (quiet) return "sulk";
  const at = nowSlot(now, s);
  const on = sortedReminders(s).filter((r) => r.on);
  if (!on.length) return at < 720 ? "hopeful" : at < 1020 ? "uneasy" : at < 1260 ? "worried" : "panic";
  const passed = on.filter((r) => slotOf(r.time, s) <= at).at(-1);
  return passed ? KIND_MOOD[passed.kind] : "hopeful";
}

// ---------- defaults ----------

export const DEFAULT_REMINDERS = (): Reminder[] => [
  { id: uid(), time: "09:30", kind: "plan", push: false, telegram: true, on: true },
  { id: uid(), time: "14:00", kind: "nudge", push: true, telegram: false, on: true },
  { id: uid(), time: "19:00", kind: "guilt", push: false, telegram: true, on: true },
  { id: uid(), time: "22:00", kind: "last", push: true, telegram: false, on: true },
  { id: uid(), time: "23:30", kind: "last", push: false, telegram: true, on: true },
  { id: uid(), time: "00:45", kind: "last", push: true, telegram: true, on: true },
];

export const emptyDB = (tz = "UTC"): DB => ({
  version: 1,
  habits: [],
  logs: [],
  frozen: [],
  freezes: FREEZE_CAP,
  earned: [],
  settings: { tz, dayEnds: "03:00", reminders: DEFAULT_REMINDERS() },
  settled: null,
});
