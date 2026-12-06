import type { DB, Mood, ReminderKind } from "./types.ts";
import { fmtLeft, habitDay, minutesLeft, nextNote, openHabits, plural, streak } from "./logic.ts";

// Everything Cinder says. Push and Telegram have separate lines on purpose: push is one short jab for the lock screen,
// Telegram is the longer message with the picture, the list and the Done buttons.

export interface Ctx {
  habit: string; // the open habit with the most at stake
  streak: number; // its streak
  n: number; // habits still open
  list: string; // their names, joined
  next?: string; // what the owner said was next for it
  left: string; // time until the day closes, "2h 10m"
  freezes: number;
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** The open habits right now, with the one that has the most at stake up front for the wording. Null when nothing is open. */
export function contextOf(db: DB, now: Date): Ctx | null {
  const today = habitDay(now, db.settings);
  const open = openHabits(db, today);
  if (!open.length) return null;
  const focus = open.map((h) => ({ h, n: streak(db, h.id, today).count })).sort((a, b) => b.n - a.n)[0];
  const next = nextNote(db, focus.h.id, today);
  return {
    habit: focus.h.name,
    streak: focus.n,
    n: open.length,
    list: open.map((h) => h.name).join(", "),
    next: next && cut(next, 90),
    left: fmtLeft(minutesLeft(now, db.settings)),
    freezes: db.freezes,
  };
}

export type Tone = ReminderKind | "quiet";

interface PushLine {
  id: string;
  when?: (c: Ctx) => boolean;
  title: (c: Ctx) => string;
  body: (c: Ctx) => string;
}
interface ChatLine {
  id: string;
  when?: (c: Ctx) => boolean;
  text: (c: Ctx) => string;
}

const hasStreak = (c: Ctx) => c.streak > 0;
const hasNext = (c: Ctx) => Boolean(c.next);
const things = (c: Ctx) => plural(c.n, "thing");

export const PUSH: Record<Tone, PushLine[]> = {
  plan: [
    { id: "pp1", title: () => "Morning. I'm lit.", body: (c) => `${things(c)} today: ${c.list}.` },
    { id: "pp2", when: hasNext, title: (c) => `${c.habit}: you left a note`, body: (c) => `“${c.next}”` },
    { id: "pp3", when: hasStreak, title: (c) => `Day ${c.streak + 1} of ${c.habit}`, body: () => "It only counts if you show up. I'll be here. Burning." },
    { id: "pp4", title: () => "New day, same coal", body: (c) => `${c.list}. Pick one and start.` },
    { id: "pp5", title: () => "I had a dream you did everything", body: (c) => `Make it real: ${c.list}.` },
  ],
  nudge: [
    { id: "pn1", title: (c) => `${c.habit}?`, body: () => "Just checking. No pressure. A little pressure." },
    { id: "pn2", title: () => "Half the day is gone", body: (c) => `${c.list} still open. I noticed. I notice everything.` },
    { id: "pn3", when: hasStreak, title: (c) => `${plural(c.streak, "day")} of ${c.habit}`, body: () => "Would be a shame if somebody did nothing today." },
    { id: "pn4", title: () => "I'm getting smaller", body: (c) => `Nothing done yet. ${c.habit} would warm me right up.` },
    { id: "pn5", title: () => "Quick question", body: (c) => `Is now a good time for ${c.habit}? Trick question. It is.` },
  ],
  guilt: [
    { id: "pg1", title: () => "My flame is the size of a pea", body: (c) => `${c.habit} is still open. This is your doing.` },
    { id: "pg2", when: hasStreak, title: (c) => `${plural(c.streak, "day")}. All of them watching.`, body: (c) => `${c.habit} isn't done. Two minutes still counts.` },
    { id: "pg3", title: () => "I told the other coals you'd show up", body: (c) => `Don't make me a liar. ${c.list}.` },
    { id: "pg4", title: () => "It's fine. I'm fine.", body: (c) => `I'll just sit here in the dark while ${c.habit} stays undone.` },
    { id: "pg5", when: hasNext, title: () => "You wrote this yesterday", body: (c) => `“${c.next}” Past you believed in present you.` },
    { id: "pg6", title: () => "Getting cold in here", body: (c) => `${things(c)} left. You know which ones.` },
  ],
  last: [
    { id: "pl1", when: hasStreak, title: (c) => `${c.left} left`, body: (c) => `Then your ${c.streak}-day ${c.habit} streak goes out. So do I.` },
    { id: "pl2", title: () => "Last call", body: (c) => `${c.list}. Do the smallest version. It counts.` },
    { id: "pl3", when: (c) => hasStreak(c) && c.freezes > 0, title: () => "I'm about to burn a freeze", body: (c) => `No ${c.habit} in ${c.left} and I use one. ${c.freezes} left.` },
    { id: "pl4", when: (c) => hasStreak(c) && c.freezes === 0, title: () => "No freezes left", body: (c) => `If ${c.habit} isn't done in ${c.left}, ${plural(c.streak, "day")} turn to ash.` },
    { id: "pl5", title: () => "I can see the ash from here", body: (c) => `${c.left}. ${c.habit}. Please.` },
    { id: "pl6", title: () => "Still awake? So am I, barely", body: (c) => `${c.left} to get ${c.habit} done.` },
    { id: "pl7", when: (c) => !hasStreak(c), title: (c) => `${c.left} left today`, body: (c) => `${c.habit} is still open. Day 1 has to be some day.` },
  ],
  quiet: [
    { id: "pq1", title: () => "Still here", body: (c) => `${c.list}. Whenever you're ready.` },
    { id: "pq2", title: () => "Still a coal", body: (c) => `One tap on ${c.habit} and I'm back.` },
  ],
};

export const CHAT: Record<Tone, ChatLine[]> = {
  plan: [
    { id: "cp1", text: () => "New day. I'm lit and ready. Here's what keeps me that way:" },
    { id: "cp2", text: () => "Good morning from inside your phone. Today's fuel:" },
    { id: "cp3", text: (c) => `I counted while you slept. ${plural(c.n, "thing")} to do:` },
    { id: "cp4", when: hasStreak, text: (c) => `Day ${c.streak + 1} of ${c.habit} is on the table. So is the rest:` },
  ],
  nudge: [
    { id: "cn1", text: () => "Checking in. Nothing's been marked done yet, which I'm sure is an oversight." },
    { id: "cn2", text: () => "I've gone down a size since this morning. Still open:" },
    { id: "cn3", text: () => "Not nagging. Reporting. These are still open:" },
    { id: "cn4", text: (c) => `If you start ${c.habit} now, you get the whole evening off from me.` },
  ],
  guilt: [
    { id: "cg1", text: () => "I'm burning low and I'd like you to know whose fault that is." },
    { id: "cg2", text: () => "The other coals asked about you. I changed the subject." },
    { id: "cg3", text: () => "It's getting dark in here. One tap fixes it." },
    { id: "cg4", when: hasStreak, text: (c) => `You've kept ${c.habit} going for ${plural(c.streak, "day")}. Evenings like this are where streaks die. Don't.` },
    { id: "cg5", text: () => "I'm not angry. I'm a small coal with a smaller flame, looking at this list:" },
  ],
  last: [
    { id: "cl1", text: (c) => `Last call. ${c.left} until the day closes.` },
    { id: "cl2", text: (c) => `${c.left} left. I'm down to a flicker.` },
    { id: "cl3", text: (c) => `This is me asking nicely for the final time today. ${c.left}.` },
    { id: "cl4", text: (c) => `Do the two-minute version. I won't tell anyone. ${c.left} left.` },
    { id: "cl5", when: hasStreak, text: (c) => `${plural(c.streak, "day")} of ${c.habit} and ${c.left} to keep them.` },
  ],
  quiet: [
    { id: "cq1", text: () => "Still here. Still a coal." },
    { id: "cq2", text: () => "No speech today. Just the list." },
  ],
};

/** Picks a line that fits and wasn't used recently, so the same wording doesn't come back day after day. */
export function pick<T extends { id: string; when?: (c: Ctx) => boolean }>(lines: T[], c: Ctx, recent: string[]): T {
  const fits = lines.filter((l) => !l.when || l.when(c));
  const fresh = fits.filter((l) => !recent.includes(l.id));
  const pool = fresh.length ? fresh : fits;
  return pool[Math.floor(Math.random() * pool.length)];
}

export const lastCallFooter = (c: Ctx) => (c.freezes > 0 ? `If you miss, I burn a freeze. ${c.freezes} left.` : "No freezes left. A miss ends the streak.");

/** `recent` = the missed day was yesterday. After a longer gap the wording stops claiming that. */
export const VERDICT = {
  frozen: (freezes: number, recent: boolean) => ({
    title: "I used a freeze",
    body: `You missed ${recent ? "yesterday" : "a day"}. The streaks are safe. ${plural(freezes, "freeze")} left.`,
    chat: `${recent ? "Yesterday you didn't show" : "You missed a day"}. I burned a freeze to keep the streaks alive. ${plural(freezes, "freeze")} left.`,
  }),
  lost: (habit: string, streak: number, more: number, recent: boolean) => ({
    title: `${habit}: streak over`,
    body: `It ended at ${plural(streak, "day")}${more ? `, and ${plural(more, "other streak")} went with it` : ""}. I've relit. Day 1 is today.`,
    chat: `${recent ? "Yesterday the" : "The"} ${habit} streak ended at ${plural(streak, "day")}${more ? `, and ${plural(more, "other streak")} went with it` : ""}. There was no freeze left. I've relit myself. Day 1 is today.`,
  }),
};

export const GIVE_UP = {
  title: "These reminders aren't working",
  body: "I'll go quiet for a while. You know where I am.",
  chat: "It looks like these reminders aren't working. I'll stop sending so many. You know where I am.",
};

/** What Cinder says on the Today screen. */
export function speech(mood: Mood, c: Ctx | null, name = ""): string {
  if (!c) {
    if (mood === "happy") return name ? `${name}, done. I'm glowing.` : "Everything's done. Look at me. I'm glowing.";
    return "Nothing to keep me lit yet. Add a habit and I'll take it from there.";
  }
  switch (mood) {
    case "hopeful":
      return c.next ? `You said next for ${c.habit}: “${c.next}”` : `${plural(c.n, "thing")} today. I believe in you, loosely.`;
    case "uneasy":
      return `Still open: ${c.list}. I'm not worried. I'm a bit worried.`;
    case "worried":
      return c.streak ? `${plural(c.streak, "day")} of ${c.habit}, and today is still blank.` : `${c.habit} is still open. My flame has opinions about that.`;
    case "panic":
      return `${c.left} left. ${c.habit}. Do the tiny version. Please.`;
    case "sulk":
      return "Oh. You're here. The list hasn't changed.";
    default:
      return `${c.list}.`;
  }
}
