import { useState } from "react";
import type { Day, Habit, Payload } from "../../../shared/types.ts";
import { activeOn, addDays, daysBetween, fmtMinutes, streak } from "../../../shared/logic.ts";
import { cx, fmtDay, go, weekday } from "../lib.ts";
import { Flame, IconButton, Snow } from "./ui.tsx";
import { LogSheet } from "./LogSheet.tsx";

const MAX_WEEKS = 12;
const MIN_WEEKS = 5;

export function HabitPage({ data, habit, today }: { data: Payload; habit: Habit; today: Day }) {
  const { db } = data;
  const [day, setDay] = useState<Day | null>(null);
  const s = streak(db, habit.id, today);
  const logs = db.logs.filter((l) => l.habit === habit.id).sort((a, b) => (a.day < b.day ? 1 : -1));
  const done = new Set(logs.map((l) => l.day));
  const frozen = new Set(db.frozen);
  const minutes = logs.reduce((sum, l) => sum + (l.minutes ?? 0), 0);

  // Whole weeks, Monday first, ending with this week.
  // From the week the habit started (at least a few weeks, so a new habit isn't a wall of empty days).
  const age = Math.ceil((daysBetween(habit.created, today) + weekday(habit.created) + 1) / 7);
  const WEEKS = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, age));
  const start = addDays(today, -weekday(today) - (WEEKS - 1) * 7);
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const notes = logs.filter((l) => l.did || l.next || l.minutes);

  return (
    <>
      <header className="flex items-center gap-3">
        <IconButton name="back" label="Back to today" onClick={() => go("/")} />
        <h1 className="min-w-0 truncate text-2xl font-bold">
          {habit.emoji} {habit.name}
        </h1>
      </header>

      <div className="mt-6 flex items-end gap-3">
        <Flame lit={s.doneToday} size={56} />
        <p className="num text-7xl leading-[0.85]">{s.count}</p>
        <p className="pb-1 text-ash">
          {s.count === 1 ? "day" : "days"} in a row
          <br />
          {s.doneToday ? "today is done" : s.count ? "today is still open" : "start today"}
          <br />
          around {habit.at} every day
        </p>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
        {[
          ["Best streak", s.best],
          ["Days done", s.total],
          ["Time logged", minutes ? fmtMinutes(minutes) : "0"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-hearth px-2 py-3">
            <dd className="num text-2xl">{value}</dd>
            <dt className="text-sm text-ash">{label}</dt>
          </div>
        ))}
      </dl>

      <section className="mt-8">
        <h2 className="text-xl font-bold">Calendar</h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ash">
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded-full bg-flame" /> done
          </span>
          <span className="flex items-center gap-1.5 text-ice">
            <Snow size={13} /> freeze used
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded-full ring-[1.5px] ring-edge ring-inset" /> missed
          </span>
          <span>Tap a day to fix it.</span>
        </p>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className="text-xs text-faint">
              {d}
            </span>
          ))}
          {days.map((d) => {
            const live = d <= today && activeOn(habit, d);
            const label = `${fmtDay(d, { day: "numeric", month: "long" })}: ${done.has(d) ? "done" : frozen.has(d) && live ? "freeze used" : live ? (d === today ? "open" : "missed") : "not tracked"}`;
            const cell = cx(
              "num grid aspect-square place-items-center rounded-xl text-sm",
              done.has(d) ? "bg-flame text-[#2a1503]" : !live ? "text-faint/50" : frozen.has(d) ? "bg-ice/20 text-ice" : "text-ash ring-[1.5px] ring-edge ring-inset",
              d === today && "outline-2 outline-offset-2 outline-paper",
            );
            return live ? (
              <button key={d} type="button" className={cell} aria-label={label} title={label} onClick={() => setDay(d)}>
                {Number(d.slice(8))}
              </button>
            ) : (
              <span key={d} className={cell} aria-label={label}>
                {Number(d.slice(8))}
              </span>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold">Notes</h2>
        {notes.length === 0 ? (
          <p className="mt-2 text-ash">Nothing written yet. Notes and time spent show up here.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2">
            {notes.map((l) => (
              <li key={l.day}>
                <button type="button" onClick={() => setDay(l.day)} className="block w-full rounded-2xl bg-hearth p-3.5 text-left">
                  <span className="flex justify-between gap-3 text-sm text-ash">
                    <span>{fmtDay(l.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                    {l.minutes ? <span className="num text-paper">{fmtMinutes(l.minutes)}</span> : null}
                  </span>
                  {l.did && <span className="mt-1 block whitespace-pre-wrap">{l.did}</span>}
                  {l.next && <span className="mt-1 block whitespace-pre-wrap text-gold">Next: {l.next}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {day && <LogSheet data={data} habit={habit} day={day} today={today} onClose={() => setDay(null)} />}
    </>
  );
}
