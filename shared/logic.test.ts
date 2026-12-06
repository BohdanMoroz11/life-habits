import test from "node:test";
import assert from "node:assert/strict";
import { addDays, emptyDB, habitDay, logDone, moodOf, nowSlot, settle, slotOf, sortedReminders, streak } from "./logic.ts";
import type { DB } from "./types.ts";

const at = (iso: string) => new Date(iso);
function make(): DB {
  const db = emptyDB("Europe/Kyiv");
  db.habits.push({ id: "read", name: "Reading", emoji: "📖", created: "2026-11-01" }, { id: "run", name: "Running", emoji: "🏃", created: "2026-11-01" });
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

test("reminders after midnight sort last in the day", () => {
  const s = emptyDB("UTC").settings;
  assert.deepEqual(sortedReminders(s).map((r) => r.time), ["09:30", "14:00", "19:00", "22:00", "23:30", "00:45"]);
  assert.ok(slotOf("00:45", s) > slotOf("23:30", s));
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

test("mood follows the reminders that have passed", () => {
  const db = make();
  db.settings.tz = "UTC";
  assert.equal(moodOf(db, at("2026-11-05T08:00:00Z")), "hopeful");
  assert.equal(moodOf(db, at("2026-11-05T15:00:00Z")), "uneasy");
  assert.equal(moodOf(db, at("2026-11-05T20:00:00Z")), "worried");
  assert.equal(moodOf(db, at("2026-11-06T01:00:00Z")), "panic");
  done(db, "read", "2026-11-05");
  done(db, "run", "2026-11-05");
  assert.equal(moodOf(db, at("2026-11-06T01:00:00Z")), "happy");
});
