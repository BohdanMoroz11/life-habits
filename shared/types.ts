// The contract between server and UI.

/** "YYYY-MM-DD". A habit day ends at settings.dayEnds, not at midnight, so 01:00 still belongs to the day before. */
export type Day = string;

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  created: Day;
  archived?: Day;
}

/** One habit done on one day. Everything except the fact itself is optional. */
export interface Log {
  habit: string;
  day: Day;
  at: string; // ISO time of the tap
  did?: string;
  next?: string;
  minutes?: number;
  via: "app" | "telegram";
}

/** Reminder tone, in the order a day escalates. */
export type ReminderKind = "plan" | "nudge" | "guilt" | "last";

export interface Reminder {
  id: string;
  time: string; // "HH:MM" on the wall clock. Times before dayEnds belong to the previous habit day.
  kind: ReminderKind;
  push: boolean;
  telegram: boolean;
  on: boolean;
}

export interface Settings {
  tz: string; // IANA zone, follows the device that opened the app last
  dayEnds: string; // "HH:MM"
  reminders: Reminder[];
}

/** What happened when a day closed with something missed. */
export interface Verdict {
  day: Day;
  frozen: boolean; // a freeze covered the day
  habits: { habit: string; streak: number }[]; // streaks that were saved (frozen) or lost
  seen?: boolean; // dismissed in the app
  told?: boolean; // sent with a reminder
}

export interface DB {
  version: 1;
  habits: Habit[]; // in display order
  logs: Log[];
  frozen: Day[]; // days a freeze covered (one freeze covers every habit that day)
  freezes: number; // in the bank
  earned: string[]; // "habit:day" keys that already paid out a freeze
  settings: Settings;
  settled: Day | null; // last day that was closed
  verdict?: Verdict;
}

export type Mood = "happy" | "hopeful" | "uneasy" | "worried" | "panic" | "ash" | "frozen" | "sulk";

export interface Channels {
  push: { publicKey: string; devices: number };
  telegram: { bot?: string; linked: boolean; link?: string };
}

/** GET /api/db */
export interface Payload {
  db: DB;
  channels: Channels;
  quiet: boolean; // reminders backed off after days of silence
}
