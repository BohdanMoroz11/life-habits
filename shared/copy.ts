import type { DB, Habit, Mood, Step } from "./types.ts";
import { clockOf, fmtLeft, fmtMinutes, habitDay, lateBy, minutesLeft, nextNote, openHabits, plural, rnd, streak } from "./logic.ts";

// Everything Cinder says. Push and Telegram have separate lines on purpose: push is one short jab for the lock screen,
// Telegram is the longer message with the picture, the list and the Done buttons.
// The banks are long because a line that has been seen twice stops working.

export interface Ctx {
  habit: string; // the habit the message is about
  streak: number; // its streak
  at: string; // the time the owner set for it, "20:00"
  late: number; // minutes past that time. Negative: still to come.
  ago: string; // the same as words, "47 min"
  until: string; // time until it, "45 min"
  clock: string; // the wall clock now, "20:47"
  n: number; // habits the message covers
  list: string; // their names, joined
  next?: string; // what the owner said was next for the habit
  left: string; // time until the day closes, "2h 10m"
  freezes: number;
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/**
 * What a message can talk about. `about` narrows it to some of the open habits (a reminder for one habit doesn't
 * list the ones that aren't due yet). The habit in front is `focus`, or else the one that is most overdue.
 */
export function contextOf(db: DB, now: Date, about?: Habit[], focus?: Habit): Ctx | null {
  const s = db.settings;
  const today = habitDay(now, s);
  const open = about ?? openHabits(db, today);
  if (!open.length) return null;
  const h = focus ?? [...open].sort((a, b) => lateBy(b, now, s) - lateBy(a, now, s) || streak(db, b.id, today).count - streak(db, a.id, today).count)[0];
  const late = lateBy(h, now, s);
  const next = nextNote(db, h.id, today);
  return {
    habit: h.name,
    streak: streak(db, h.id, today).count,
    at: h.at,
    late,
    ago: fmtMinutes(Math.max(1, late)),
    until: fmtMinutes(Math.max(1, -late)),
    clock: clockOf(now, s),
    n: open.length,
    list: open.map((x) => x.name).join(", "),
    next: next && cut(next, 90),
    left: fmtLeft(minutesLeft(now, s)),
    freezes: db.freezes,
  };
}

export type Tone = Step | "quiet";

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
const noStreak = (c: Ctx) => c.streak === 0;
const hasNext = (c: Ctx) => Boolean(c.next);
const days = (c: Ctx) => plural(c.streak, "day");

export const PUSH: Record<Tone, PushLine[]> = {
  // About 45 minutes before the habit's time.
  soon: [
    { id: "ps1", title: (c) => `${c.habit} at ${c.at}`, body: (c) => `That's in ${c.until}. I'm warming up.` },
    { id: "ps2", when: hasNext, title: (c) => `${c.habit}, ${c.at}. Your note:`, body: (c) => `“${c.next}”` },
    { id: "ps3", when: hasStreak, title: (c) => `Day ${c.streak + 1} starts at ${c.at}`, body: (c) => `${c.habit}. ${c.until} to get yourself in position.` },
    { id: "ps4", title: (c) => `${c.until} to ${c.habit}`, body: (c) => `You picked ${c.at}. I'm only the messenger. A burning one.` },
    { id: "ps5", title: (c) => `Clear your ${c.at}`, body: (c) => `${c.habit} has it booked. I checked. Twice.` },
    { id: "ps6", title: (c) => `⏳ ${c.habit} in ${c.until}`, body: () => "Finish what you're doing. Slowly. No, faster." },
    { id: "ps7", when: hasNext, title: (c) => `You told yourself what to do at ${c.at}`, body: (c) => `${c.habit}: “${c.next}”` },
    { id: "ps8", title: () => "I'm stretching", body: (c) => `${c.habit} is at ${c.at} and one of us should be ready.` },
    { id: "ps9", title: () => "Small heads-up from a small coal", body: (c) => `${c.habit}, ${c.at}. ${c.until} from now.` },
    { id: "ps10", title: (c) => `${c.at} is coming`, body: (c) => `It always does. ${c.habit} comes with it.` },
    { id: "ps11", when: hasStreak, title: (c) => `${days(c)} of ${c.habit} so far`, body: (c) => `Number ${c.streak + 1} is due at ${c.at}. I've already told the other coals.` },
    { id: "ps12", title: () => "Don't start a new episode", body: (c) => `${c.habit} is in ${c.until}.` },
    { id: "ps13", title: () => "Pre-heating", body: (c) => `${c.habit} at ${c.at}. Be there. I will be, I live here.` },
    { id: "ps14", title: (c) => `🔥 ${c.until}`, body: (c) => `Then ${c.habit}. Then I leave you alone. That's the deal.` },
    { id: "ps15", when: noStreak, title: (c) => `Day 1 of ${c.habit} is at ${c.at}`, body: (c) => `${c.until} from now. Every streak I've ever had started like this.` },
    { id: "ps16", title: () => "This is the polite one", body: (c) => `${c.habit}, ${c.at}. The later ones are less polite.` },
  ],
  // At the time.
  now: [
    { id: "pw1", title: (c) => `It's ${c.at}. ${c.habit}.`, body: () => "You picked the time. I just keep it." },
    { id: "pw2", title: (c) => `${c.habit}. Now.`, body: (c) => `This is the ${c.at} you promised me.` },
    { id: "pw3", when: hasNext, title: (c) => `${c.at}. Here's your own plan:`, body: (c) => `${c.habit}: “${c.next}”` },
    { id: "pw4", when: hasStreak, title: (c) => `Day ${c.streak + 1} of ${c.habit} is open`, body: (c) => `It's ${c.at}. Go and close it.` },
    { id: "pw5", title: (c) => `⏰ ${c.at}`, body: (c) => `${c.habit}. Do the first two minutes and see what happens.` },
    { id: "pw6", title: () => "Knock knock", body: (c) => `It's ${c.habit}. It's ${c.at}. Open up.` },
    { id: "pw7", title: (c) => `This is your ${c.at} self calling`, body: (c) => `${c.habit}. You said you'd pick up.` },
    { id: "pw8", title: () => "Go", body: (c) => `${c.habit}. I'll hold the flame steady.` },
    { id: "pw9", title: (c) => `${c.habit} o'clock`, body: () => "One tap when it's done and I stop looking at you." },
    { id: "pw10", title: () => "I'm lit and waiting", body: (c) => `${c.at}, ${c.habit}, you. In that order.` },
    { id: "pw11", title: () => "Now would be good", body: (c) => `Now is ${c.at}. ${c.at} is ${c.habit}.` },
    { id: "pw12", when: hasStreak, title: (c) => `${days(c)} say you'll start now`, body: (c) => `${c.habit}. Don't make them wrong.` },
    { id: "pw13", title: () => "The time you set is the time it is", body: (c) => `${c.habit}.` },
    { id: "pw14", title: (c) => `🔥 ${c.habit}`, body: (c) => `${c.at}. No speech today. Just go.` },
    { id: "pw15", title: () => "Starting on time is the cheapest way to shut me up", body: (c) => `${c.habit}. It's ${c.at}.` },
    { id: "pw16", when: noStreak, title: (c) => `${c.at}. Day 1 of ${c.habit}.`, body: () => "It has to be some day. I vote this one." },
  ],
  // The first hour or two after the time passed.
  late: [
    { id: "pt1", title: (c) => `You said ${c.at}. It's ${c.clock}.`, body: (c) => `${c.habit} is still open.` },
    { id: "pt2", title: (c) => `${c.ago} late`, body: (c) => `${c.habit} was ${c.at}. I've been standing here the whole time.` },
    { id: "pt3", title: (c) => `${c.at} came and went`, body: (c) => `I watched it go. ${c.habit} didn't happen.` },
    { id: "pt4", title: (c) => `Still ${c.habit}?`, body: (c) => `Still ${c.habit}. ${c.ago} overdue.` },
    { id: "pt5", title: () => "I checked the clock", body: (c) => `It says ${c.clock}. You said ${c.at}. One of you is wrong.` },
    { id: "pt6", when: hasNext, title: (c) => `${c.ago} ago you had a plan`, body: (c) => `“${c.next}” It's still a good plan.` },
    { id: "pt7", when: hasStreak, title: (c) => `Day ${c.streak + 1} is ${c.ago} late`, body: (c) => `${c.habit}. It's not gone yet. It's just late.` },
    { id: "pt8", title: () => "Was it something I said?", body: (c) => `${c.habit}, ${c.at}. It's ${c.clock} now.` },
    { id: "pt9", title: (c) => `⏰ +${c.ago}`, body: (c) => `${c.habit}. Late still counts. Not doing it doesn't.` },
    { id: "pt10", title: () => "I'm getting smaller", body: (c) => `${c.ago} past ${c.at} and no ${c.habit}. I notice these things.` },
    { id: "pt11", title: () => "Not nagging. Reporting.", body: (c) => `${c.habit}: planned ${c.at}, current status: not done.` },
    { id: "pt12", title: (c) => `“Around ${c.at}”`, body: (c) => `We're stretching "around" pretty far. ${c.habit}.` },
    { id: "pt13", title: () => "I kept your seat warm", body: (c) => `Literally. ${c.habit} was ${c.ago} ago.` },
    { id: "pt14", title: () => "If you start now", body: (c) => `I'll pretend ${c.at} never happened. ${c.habit}.` },
    { id: "pt15", title: (c) => `${c.clock}`, body: (c) => `Not ${c.at}. I'm only saying. ${c.habit}.` },
    { id: "pt16", title: () => "👀", body: (c) => `${c.habit} was due ${c.ago} ago. I can wait. I'm bad at it, but I can.` },
  ],
  // Hours after.
  guilt: [
    { id: "pg1", title: () => "My flame is the size of a pea", body: (c) => `${c.habit} was ${c.at}. This is your doing.` },
    { id: "pg2", when: hasStreak, title: (c) => `${days(c)}. All of them watching.`, body: (c) => `${c.habit} is ${c.ago} overdue. Two minutes still counts.` },
    { id: "pg3", title: () => "I told the other coals you'd show up", body: (c) => `At ${c.at}. It's ${c.clock}. Don't make me a liar.` },
    { id: "pg4", title: () => "It's fine. I'm fine.", body: (c) => `I'll just sit here in the dark while ${c.habit} stays undone.` },
    { id: "pg5", when: hasNext, title: () => "You wrote this for today", body: (c) => `“${c.next}” Past you believed in present you.` },
    { id: "pg6", title: () => "Getting cold in here", body: (c) => `${c.ago} since ${c.at}. ${c.habit}. You know.` },
    { id: "pg7", title: (c) => `${c.ago}`, body: (c) => `That's how long I've waited for ${c.habit}. I counted. I have nothing else.` },
    { id: "pg8", title: (c) => `Remember ${c.at}?`, body: (c) => `I do. ${c.habit} was going to happen. Good times.` },
    { id: "pg9", title: () => "I'm not angry", body: (c) => `I'm a small coal with a smaller flame. ${c.habit} would fix both.` },
    { id: "pg10", when: hasStreak, title: (c) => `${c.habit}: ${days(c)}, then today`, body: () => "Today is the one that will look bad in the calendar." },
    { id: "pg11", title: () => "🥶", body: (c) => `${c.habit}. ${c.ago} late. One tap and I'm warm again.` },
    { id: "pg12", title: (c) => `You've looked at your phone since ${c.at}`, body: (c) => `I know because I'm in it. ${c.habit}.` },
    { id: "pg13", title: () => "I rehearsed a speech", body: (c) => `It was long. Short version: ${c.habit}. Please.` },
    { id: "pg14", title: () => "The smallest version counts", body: (c) => `Five minutes of ${c.habit} and I never mention ${c.at} again.` },
    { id: "pg15", title: () => "Nobody's coming to do it for you", body: (c) => `I would. Look at my arms. ${c.habit}.` },
    { id: "pg16", title: () => "I've seen this day before", body: (c) => `It ends with "tomorrow". Do ${c.habit} now.` },
    { id: "pg17", title: () => "Quick update on me", body: (c) => `Dimmer. Colder. Still thinking about ${c.habit} at ${c.at}.` },
    { id: "pg18", when: noStreak, title: (c) => `${c.habit} has no streak yet`, body: (c) => `It was going to get one at ${c.at}. It still can.` },
  ],
  // The run-up to the end of the day.
  last: [
    { id: "pl1", when: hasStreak, title: (c) => `${c.left} left`, body: (c) => `Then your ${c.streak}-day ${c.habit} streak goes out. So do I.` },
    { id: "pl2", title: () => "Last call", body: (c) => `${c.list}. Do the smallest version. It counts.` },
    { id: "pl3", when: (c) => hasStreak(c) && c.freezes > 0, title: () => "I'm about to burn a freeze", body: (c) => `No ${c.habit} in ${c.left} and I use one. ${c.freezes} left.` },
    { id: "pl4", when: (c) => hasStreak(c) && c.freezes === 0, title: () => "No freezes left", body: (c) => `If ${c.habit} isn't done in ${c.left}, ${days(c)} turn to ash.` },
    { id: "pl5", title: () => "I can see the ash from here", body: (c) => `${c.left}. ${c.habit}. Please.` },
    { id: "pl6", title: () => "Still awake? So am I, barely", body: (c) => `${c.left} to get ${c.habit} done.` },
    { id: "pl7", when: noStreak, title: (c) => `${c.left} left today`, body: (c) => `${c.habit} is still open. Day 1 has to be some day.` },
    { id: "pl8", title: (c) => `🚨 ${c.left}`, body: (c) => `${c.habit} was ${c.at}. This is the last stretch.` },
    { id: "pl9", title: () => "Don't go to bed on me", body: (c) => `${c.habit}. ${c.left}. I'll be quick if you are.` },
    { id: "pl10", when: hasStreak, title: (c) => `${days(c)} end in ${c.left}`, body: (c) => `Unless ${c.habit} happens. Your move.` },
    { id: "pl11", title: (c) => `You said ${c.at}`, body: (c) => `It's ${c.clock}. The day closes on ${c.habit} in ${c.left}.` },
    { id: "pl12", title: () => "One tap", body: (c) => `That's the distance between me and a pile of ash. ${c.habit}, ${c.left}.` },
    { id: "pl13", title: () => "Flicker", body: (c) => `That's all that's left of me. ${c.habit}, ${c.left}.` },
    { id: "pl14", title: () => "Tomorrow you'll ask why", body: (c) => `Tonight you can still do ${c.habit}. ${c.left}.` },
    { id: "pl15", when: (c) => hasStreak(c) && c.freezes > 0, title: () => "Save the freeze", body: (c) => `${c.habit} takes less than ${c.left}. A freeze takes a week to earn back.` },
    { id: "pl16", title: (c) => `The day closes in ${c.left}`, body: (c) => `${c.list} still open. Smallest version. Go.` },
  ],
  quiet: [
    { id: "pq1", title: () => "Still here", body: (c) => `${c.list}. Whenever you're ready.` },
    { id: "pq2", title: () => "Still a coal", body: (c) => `One tap on ${c.habit} and I'm back.` },
    { id: "pq3", title: (c) => `${c.habit}, ${c.at}`, body: () => "No speech. Just so you know I didn't leave." },
    { id: "pq4", title: () => "One message a day", body: (c) => `This is it. ${c.list}.` },
  ],
};

export const CHAT: Record<Tone, ChatLine[]> = {
  soon: [
    { id: "cs1", text: (c) => `${c.habit} at ${c.at}. That's in ${c.until}. I'm warming up.` },
    { id: "cs2", text: (c) => `Heads-up from inside your phone: ${c.at} is ${c.until} away.` },
    { id: "cs3", text: (c) => `I've cleared my schedule. ${c.at}, ${c.habit}.` },
    { id: "cs4", when: hasStreak, text: (c) => `Day ${c.streak + 1} of ${c.habit} is ${c.until} away.` },
    { id: "cs5", text: (c) => `You picked ${c.at}. I'm just the coal who remembers.` },
    { id: "cs6", text: (c) => `${c.until}. Enough to finish what you're doing and not start anything new.` },
    { id: "cs7", text: (c) => `Stretching. Glowing. Waiting for ${c.at}.` },
    { id: "cs8", when: hasNext, text: (c) => `In ${c.until} you're doing ${c.habit}. You even left yourself instructions.` },
    { id: "cs9", text: (c) => `No pressure yet. That starts at ${c.at}.` },
    { id: "cs10", text: (c) => `This is the polite one. ${c.habit}, ${c.at}.` },
    { id: "cs11", text: (c) => `I had a dream you were on time. Let's see. ${c.at}.` },
    { id: "cs12", text: () => "The plan, as you set it:" },
    { id: "cs13", when: noStreak, text: (c) => `Day 1 of ${c.habit} is ${c.until} away. Every streak I've had started exactly like this.` },
  ],
  now: [
    { id: "cw1", text: (c) => `It's ${c.at}. ${c.habit}.` },
    { id: "cw2", text: () => "This is the time you picked. I'm lit and ready." },
    { id: "cw3", text: () => "Go. I'll hold the flame steady." },
    { id: "cw4", when: hasStreak, text: (c) => `Day ${c.streak + 1} of ${c.habit} starts now.` },
    { id: "cw5", text: (c) => `Knock knock. It's ${c.at}.` },
    { id: "cw6", text: (c) => `${c.habit} o'clock. Tap Done when it's done and I leave you alone.` },
    { id: "cw7", text: (c) => `You said ${c.at}. The clock agrees with you. Your move.` },
    { id: "cw8", text: (c) => `No speech. ${c.habit}. Now.` },
    { id: "cw9", text: () => "Do the first two minutes. That's all I'm asking. For now." },
    { id: "cw10", text: () => "Everything's ready. I'm the only one who had to prepare, and I did." },
    { id: "cw11", when: hasNext, text: (c) => `${c.at}. You already decided what to do. It's written right here.` },
    { id: "cw12", text: () => "Starting on time is the cheapest way to make me shut up." },
    { id: "cw13", text: (c) => `Now is ${c.at}. ${c.at} is ${c.habit}. I don't make the rules, you did.` },
  ],
  late: [
    { id: "ct1", text: (c) => `You said ${c.at}. It's ${c.clock}.` },
    { id: "ct2", text: (c) => `${c.ago} late. I've been standing here the whole time.` },
    { id: "ct3", text: (c) => `${c.at} came and went. I watched it go.` },
    { id: "ct4", text: (c) => `I checked the clock. It says ${c.clock}. You said ${c.at}. One of you is wrong.` },
    { id: "ct5", text: (c) => `Not nagging. Reporting. ${c.habit}: planned ${c.at}, not done.` },
    { id: "ct6", text: (c) => `"Around ${c.at}" is getting stretched pretty far.` },
    { id: "ct7", text: (c) => `I've gone down a size since ${c.at}.` },
    { id: "ct8", text: () => "Late still counts. Not doing it doesn't." },
    { id: "ct9", when: hasStreak, text: (c) => `Day ${c.streak + 1} of ${c.habit} is ${c.ago} late. Not gone. Late.` },
    { id: "ct10", text: (c) => `Was it something I said? It's ${c.clock}.` },
    { id: "ct11", text: (c) => `If you start now, I'll pretend ${c.at} never happened.` },
    { id: "ct12", text: (c) => `Still here. Still ${c.habit}. ${c.ago} over.` },
    { id: "ct13", text: () => "I kept your seat warm. Literally." },
    { id: "ct14", when: hasNext, text: (c) => `${c.ago} ago you had a plan. It's still a good plan, and it's still right here.` },
  ],
  guilt: [
    { id: "cg1", text: () => "I'm burning low and I'd like you to know whose fault that is." },
    { id: "cg2", text: () => "The other coals asked about you. I changed the subject." },
    { id: "cg3", text: () => "It's getting dark in here. One tap fixes it." },
    { id: "cg4", when: hasStreak, text: (c) => `You've kept ${c.habit} going for ${days(c)}. Days like this are where streaks die. Don't.` },
    { id: "cg5", text: () => "I'm not angry. I'm a small coal with a smaller flame, looking at this list:" },
    { id: "cg6", text: (c) => `${c.ago} since ${c.at}. I counted every minute. I have nothing else to do.` },
    { id: "cg7", text: (c) => `Remember ${c.at}? ${c.habit} was going to happen. Good times.` },
    { id: "cg8", text: (c) => `You've picked up your phone since ${c.at}. I know. I'm in it.` },
    { id: "cg9", text: (c) => `I rehearsed a long speech. Short version: ${c.habit}. Please.` },
    { id: "cg10", text: (c) => `Five minutes of it and I never mention ${c.at} again.` },
    { id: "cg11", text: () => 'I\'ve seen this day before. It ends with "tomorrow".' },
    { id: "cg12", text: () => "It's fine. I'm fine. This is what fine looks like." },
    { id: "cg13", text: () => "Nobody else is going to do it. I would, but look at my arms." },
    { id: "cg14", when: hasStreak, text: (c) => `${days(c)} in a row, and then a day where you read this and did nothing. Don't let that be the story.` },
    { id: "cg15", text: (c) => `Quick update on me: dimmer, colder, still thinking about ${c.at}.` },
  ],
  last: [
    { id: "cl1", text: (c) => `Last call. ${c.left} until the day closes.` },
    { id: "cl2", text: (c) => `${c.left} left. I'm down to a flicker.` },
    { id: "cl3", text: (c) => `Asking nicely. ${c.left} left.` },
    { id: "cl4", text: (c) => `Do the two-minute version. I won't tell anyone. ${c.left} left.` },
    { id: "cl5", when: hasStreak, text: (c) => `${days(c)} of ${c.habit} and ${c.left} to keep them.` },
    { id: "cl6", text: (c) => `It was ${c.at}. It's ${c.clock}. The day closes in ${c.left}.` },
    { id: "cl7", text: (c) => `Don't go to bed on me. ${c.left}.` },
    { id: "cl8", text: (c) => `One tap is the distance between me and a pile of ash. ${c.left}.` },
    { id: "cl9", text: (c) => `Tomorrow you'll ask why. Tonight you still have ${c.left}.` },
    { id: "cl10", text: (c) => `I can see the ash from here. ${c.left}.` },
    { id: "cl11", text: (c) => `The smallest version counts. It always did. ${c.left}.` },
    { id: "cl12", text: (c) => `Still awake? So am I. Barely. ${c.left}.` },
  ],
  quiet: [
    { id: "cq1", text: () => "Still here. Still a coal." },
    { id: "cq2", text: () => "No speech today. Just the list." },
    { id: "cq3", text: () => "One message a day. This is it." },
    { id: "cq4", text: () => "I didn't leave. That's the whole message." },
  ],
};

/** How many recent line and picture ids are remembered, so nothing comes back soon. */
export const MEMORY = 70;

/**
 * Picks a line (or picture) that fits and wasn't used lately. When everything that fits has been used,
 * it takes the one used longest ago instead of a random one, so two reminders in a row never match.
 */
export function pick<C, T extends { id: string; when?: (c: C) => boolean }>(lines: T[], c: C, recent: string[]): T {
  const fits = lines.filter((l) => !l.when || l.when(c));
  const fresh = fits.filter((l) => !recent.includes(l.id));
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  return [...fits].sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0];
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

// ---------- in the app ----------

type Say = { when?: (c: Ctx) => boolean; text: (c: Ctx) => string };

const SPEECH: Partial<Record<Mood, Say[]>> = {
  hopeful: [
    { when: hasNext, text: (c) => `You said next for ${c.habit}: “${c.next}”` },
    { text: (c) => `${c.habit} at ${c.at}. I'll be quiet until then. Mostly.` },
    { text: (c) => `Nothing is due yet. ${c.habit} is at ${c.at}.` },
    { text: (c) => (c.n > 1 ? `${plural(c.n, "thing")} today. First up: ${c.habit}, ${c.at}.` : `One thing today: ${c.habit}, ${c.at}. I believe in you, loosely.`) },
    { text: (c) => `I'm lit. Keep me that way at ${c.at}.` },
    { when: hasStreak, text: (c) => `Day ${c.streak + 1} of ${c.habit} is booked for ${c.at}.` },
  ],
  uneasy: [
    { text: (c) => `You said ${c.at}. It's ${c.clock}.` },
    { text: (c) => `${c.habit} is ${c.ago} late. I'm not worried. I'm a bit worried.` },
    { text: (c) => `${c.at} was the plan for ${c.habit}. I'm still holding you to it.` },
    { text: (c) => `Late still counts. ${c.habit}, ${c.ago} over.` },
    { text: (c) => `${c.at} came and went. I watched it go.` },
  ],
  worried: [
    { when: hasStreak, text: (c) => `${days(c)} of ${c.habit}, and today is still blank.` },
    { when: noStreak, text: (c) => `${c.habit} is still open. My flame has opinions about that.` },
    { text: (c) => `${c.ago} since ${c.at}. I've been counting.` },
    { text: (c) => `It's getting dark in here. ${c.habit} would fix that.` },
    { text: (c) => `I told the other coals you'd show up at ${c.at}.` },
    { text: (c) => `Five minutes of ${c.habit} and I never mention ${c.at} again.` },
  ],
  panic: [
    { text: (c) => `${c.left} left. ${c.habit}. Do the tiny version. Please.` },
    { text: (c) => `The day closes in ${c.left} and ${c.habit} is still open.` },
    { when: hasStreak, text: (c) => `${days(c)} go out in ${c.left}. So do I.` },
    { text: (c) => `It was ${c.at}. It's ${c.clock}. ${c.left} left.` },
  ],
  sulk: [
    { text: () => "Oh. You're here. The list hasn't changed." },
    { text: () => "I stopped shouting. It wasn't working. The list is below." },
    { text: (c) => `${c.habit}. One tap. I'll act like nothing happened.` },
  ],
};

const HAPPY = [
  "Everything's done. Look at me. I'm glowing.",
  "Done. I'm the warmest thing in this room.",
  "All done. I'll be unbearable about this until tomorrow.",
  "That's the whole list. See you tomorrow. I'll be here, burning.",
  "Nothing left to nag about. I checked.",
];

/** What Cinder says on the Today screen. `seed` (the day) keeps the line still for the day and changes it the next. */
export function speech(mood: Mood, c: Ctx | null, seed = ""): string {
  if (!c) return mood === "happy" ? HAPPY[Math.floor(rnd(seed + "happy") * HAPPY.length)] : "Nothing to keep me lit yet. Add a habit and I'll take it from there.";
  const fits = (SPEECH[mood] ?? []).filter((l) => !l.when || l.when(c));
  if (!fits.length) return `${c.list}.`;
  return fits[Math.floor(rnd(seed + mood) * fits.length)].text(c);
}
