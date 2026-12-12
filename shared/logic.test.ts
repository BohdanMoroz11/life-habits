import test from "node:test";
import assert from "node:assert/strict";
import { addDays, emptyDB, habitDay, lastNext, logDone, migrate, moodOf, nowSlot, schedule, settle, slotOf, stopSlot, streak } from "./logic.ts";
import { CHAT, PUSH, contextOf, pick } from "./copy.ts";
import { SAMPLE, allPosters, posterSvg } from "./posters.ts";
import type { DB } from "./types.ts";

const at = (iso: string) => new Date(iso);
function make(): DB {
  const db = emptyDB("Europe/Kyiv");
  db.habits.push({ id: "read", name: "Reading", emoji: "📖", at: "20:00", created: "2026-11-01" }, { id: "run", name: "Running", emoji: "🏃", at: "20:00", created: "2026-11-01" });
  db.settled = "2026-10-31";
  return db;
}
const done = (db: DB, habit: string, day: string) => logDone(db, habit, day, {}, "app", day + "T10:00:00Z");

test("01:00 still belongs to the day before, 03:00 starts the next one", () => {
  const s = emptyDB("Europe/Kyiv").settings; // UTC+2 in winter
  assert.equal(habitDay(at("2026-12-06T23:00:00Z"), s), "2026-12-06"); // 01:00 on the 7th in Kyiv
  assert.equal(habitDay(at("2026-12-07T00:59:00Z"), s), "2026-12-06"); // 02:59
  assert.equal(habitDay(at("2026-12-07T01:00:00Z"), s), "2026-12-07"); // 03:00
  assert.equal(nowSlot(at("2026-12-07T01:00:00Z"), s), 0);
});

test("times after midnight sit late in the day", () => {
  const s = emptyDB("UTC").settings;
  assert.ok(slotOf("00:45", s) > slotOf("23:30", s));
  assert.equal(stopSlot(s), slotOf("01:30", s));
  assert.equal(stopSlot({ ...s, stop: "05:00" }), 1435); // not a time in the second half of the day: the end of the day stands in
});

const clock = (slot: number) => `${String(Math.floor(((slot + 180) % 1440) / 60)).padStart(2, "0")}:${String((slot + 180) % 60).padStart(2, "0")}`;

test("reminders gather around the habit's time, and nothing comes in the morning", () => {
  const db = make();
  db.habits.pop();
  const s = db.settings;
  for (let i = 0; i < 40; i++) {
    const plan = schedule(db, addDays("2026-11-05", i));
    const mine = plan.filter((d) => d.habit === "read");
    const t = slotOf("20:00", s);
    assert.ok(plan[0].slot >= t - 57 && plan[0].slot <= t - 33, `first one about 45 minutes before, got ${clock(plan[0].slot)}`);
    assert.deepEqual(mine.slice(0, 2).map((d) => d.step), ["soon", "now"]);
    assert.ok(Math.abs(mine[1].slot - t - 3) <= 7);
    assert.ok(mine.slice(2).every((d) => d.slot > t + 25 && (d.step === "late" || d.step === "guilt")));
    const last = plan.filter((d) => d.step === "last");
    assert.equal(last.length, 3);
    assert.ok(last.every((d) => d.slot < stopSlot(s) && d.slot > mine.at(-1)!.slot));
    assert.ok(stopSlot(s) - last[2].slot <= 20, "the final call lands just before reminders stop");
    for (let j = 1; j < plan.length; j++) assert.ok(plan[j].slot >= plan[j - 1].slot);
  }
});

test("the minute changes from day to day but stays put within a day", () => {
  const db = make();
  const days = Array.from({ length: 30 }, (_, i) => addDays("2026-11-05", i));
  const at = (step: string) => new Set(days.map((d) => schedule(db, d).find((x) => x.habit === "read" && x.step === step)!.slot));
  assert.ok(at("soon").size >= 10);
  assert.ok(at("now").size >= 6);
  assert.ok(at("late").size >= 10);
  assert.deepEqual(schedule(db, "2026-11-05"), schedule(db, "2026-11-05"));
  // Moving the habit's time gives it a fresh set of reminders.
  const before = new Set(schedule(db, "2026-11-05").map((d) => d.key));
  db.habits[0].at = "22:00";
  assert.ok(schedule(db, "2026-11-05").filter((d) => d.habit === "read").every((d) => !before.has(d.key)));
});

test("a morning habit is chased through the day with growing gaps", () => {
  const db = make();
  db.habits.pop();
  db.habits[0].at = "08:00";
  const mine = schedule(db, "2026-11-05").filter((d) => d.habit === "read" && d.step !== "soon" && d.step !== "now");
  assert.ok(mine.length >= 6 && mine.length <= 8);
  const gaps = mine.slice(1).map((d, i) => d.slot - mine[i].slot);
  assert.ok(gaps.at(-1)! > gaps[0]);
});

test("news of a freeze comes in the morning, once", () => {
  const db = make();
  db.verdict = { day: "2026-11-04", frozen: true, habits: [{ habit: "read", streak: 3 }] };
  const news = schedule(db, "2026-11-05").filter((d) => d.step === "news");
  assert.equal(news.length, 1);
  assert.ok(Math.abs(news[0].slot - slotOf("10:00", db.settings)) <= 40);
  db.verdict.told = true;
  assert.equal(schedule(db, "2026-11-05").filter((d) => d.step === "news").length, 0);
});

test("an old file gets a time per habit and keeps where the reminders used to stop", () => {
  const old = { ...make(), version: 1 } as any;
  for (const h of old.habits) delete h.at;
  delete old.settings.stop;
  old.settings.reminders = [
    { id: "a", time: "09:30", kind: "plan", push: true, telegram: false, on: true },
    { id: "b", time: "01:10", kind: "last", push: true, telegram: true, on: true },
    { id: "c", time: "02:30", kind: "last", push: true, telegram: true, on: false },
  ];
  assert.equal(migrate(old), true);
  assert.equal(old.version, 2);
  assert.deepEqual(old.habits.map((h: any) => h.at), ["20:00", "20:00"]);
  assert.equal(old.settings.stop, "01:20");
  assert.equal(old.settings.reminders, undefined);
  assert.equal(migrate(old), false);
});

test("the note for next time survives a day done without one", () => {
  const db = make();
  logDone(db, "read", "2026-11-01", { next: "chapter 4" }, "app", "x");
  assert.deepEqual(lastNext(db, "read", "2026-11-02"), { text: "chapter 4", day: "2026-11-01", stale: false });
  logDone(db, "read", "2026-11-02", {}, "telegram", "x");
  assert.deepEqual(lastNext(db, "read", "2026-11-03"), { text: "chapter 4", day: "2026-11-01", stale: true });
  assert.equal(lastNext(db, "run", "2026-11-03"), undefined);
});

test("wording doesn't repeat until the whole bank has been used", () => {
  const db = make();
  db.settings.tz = "UTC";
  const c = contextOf(db, at("2026-11-05T21:00:00Z"))!;
  assert.equal(c.at, "20:00");
  assert.equal(c.ago, "1h");
  const recent: string[] = [];
  const fits = PUSH.late.filter((l) => !l.when || l.when(c)).length;
  for (let i = 0; i < fits; i++) recent.push(pick(PUSH.late, c, recent).id);
  assert.equal(new Set(recent).size, fits);
  assert.equal(pick(PUSH.late, c, recent).id, recent[0]); // all used: the one used longest ago comes back first
  for (const bank of [PUSH, CHAT]) for (const tone of Object.values(bank)) assert.ok((tone as { when?: unknown }[]).filter((l) => !l.when).length >= 3);
  const ids = ([...Object.values(PUSH), ...Object.values(CHAT)].flat() as { id: string }[]).map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every picture draws", () => {
  const ids = new Set<string>();
  for (const p of allPosters()) {
    assert.ok(!ids.has(p.id));
    ids.add(p.id);
    assert.match(posterSvg(p, SAMPLE), /^<svg[^]*<\/svg>$/);
    assert.match(posterSvg(p, { ...SAMPLE, left: "9m", ago: "11h 40m", streak: 365 }), /<\/svg>$/);
  }
  assert.ok(ids.size >= 40);
});

test("a streak counts done days and survives today being open", () => {
  const db = make();
  for (const d of ["2026-11-01", "2026-11-02", "2026-11-03"]) done(db, "read", d);
  assert.equal(streak(db, "read", "2026-11-03").count, 3);
  assert.equal(streak(db, "read", "2026-11-04").count, 3); // today not done yet: still alive
  assert.equal(streak(db, "read", "2026-11-05").count, 0); // a whole day missed
});

test("a missed day burns one freeze for every habit, then streaks are lost", () => {
  const db = make();
  for (const d of ["2026-11-01", "2026-11-02"]) (done(db, "read", d), done(db, "run", d));
  settle(db, "2026-11-04"); // the 3rd was missed by both
  assert.equal(db.freezes, 1);
  assert.deepEqual(db.frozen, ["2026-11-03"]);
  assert.equal(db.verdict?.frozen, true);
  assert.equal(db.verdict?.habits.length, 2);
  assert.equal(streak(db, "read", "2026-11-04").count, 2); // bridged, not extended

  done(db, "read", "2026-11-04");
  settle(db, "2026-11-06"); // the 4th: running missed, last freeze. The 5th: both missed, nothing left.
  assert.equal(db.freezes, 0);
  assert.deepEqual(db.frozen, ["2026-11-03", "2026-11-04"]);
  assert.equal(db.verdict?.day, "2026-11-05");
  assert.equal(db.verdict?.frozen, false);
  assert.equal(streak(db, "read", "2026-11-06").count, 0);
  assert.equal(streak(db, "read", "2026-11-06").best, 3);
});

test("no streak at stake means no freeze spent", () => {
  const db = make();
  settle(db, "2026-11-10");
  assert.equal(db.freezes, 2);
  assert.equal(db.verdict, undefined);
});

test("every 7th day pays a freeze back, up to the cap, once", () => {
  const db = make();
  db.freezes = 1;
  let earned = false;
  for (let i = 0; i < 7; i++) earned = done(db, "read", addDays("2026-11-01", i)).earned;
  assert.equal(earned, true);
  assert.equal(db.freezes, 2);
  assert.equal(done(db, "read", "2026-11-07").earned, false);
});

test("doing a frozen day after the fact gives the freeze back", () => {
  const db = make();
  db.habits.pop();
  done(db, "read", "2026-11-01");
  settle(db, "2026-11-03");
  assert.equal(db.freezes, 1);
  done(db, "read", "2026-11-02");
  assert.equal(db.freezes, 2);
  assert.deepEqual(db.frozen, []);
});

test("mood follows how late the habit is", () => {
  const db = make();
  db.settings.tz = "UTC";
  assert.equal(moodOf(db, at("2026-11-05T08:00:00Z")), "hopeful");
  assert.equal(moodOf(db, at("2026-11-05T19:30:00Z")), "hopeful"); // before 20:00 nothing is wrong yet
  assert.equal(moodOf(db, at("2026-11-05T20:30:00Z")), "uneasy");
  assert.equal(moodOf(db, at("2026-11-05T22:00:00Z")), "worried");
  assert.equal(moodOf(db, at("2026-11-06T00:30:00Z")), "panic");
  assert.equal(moodOf(db, at("2026-11-06T00:30:00Z"), true), "sulk");
  done(db, "read", "2026-11-05");
  done(db, "run", "2026-11-05");
  assert.equal(moodOf(db, at("2026-11-06T01:00:00Z")), "happy");
});
