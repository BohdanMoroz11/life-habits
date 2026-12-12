import { useState } from "react";
import type { Day, Habit, Mood, Payload } from "../../../shared/types.ts";
import { FREEZE_CAP, activeHabits, fmtLeft, fmtMinutes, lastNext, lateBy, logFor, minutesLeft, moodOf, openHabits, plural, rnd, streak } from "../../../shared/logic.ts";
import { contextOf, speech } from "../../../shared/copy.ts";
import { cx, fmtDay, go, useSend } from "../lib.ts";
import { Cinder, Flame, Icon, IconButton, Sheet, Snow } from "./ui.tsx";
import { LogSheet, useMarkDone } from "./LogSheet.tsx";

/** How bright the room is for each mood. */
export const GLOW: Record<Mood, string> = {
  happy: "rgba(255,138,31,.34)",
  hopeful: "rgba(255,138,31,.17)",
  uneasy: "rgba(255,138,31,.11)",
  worried: "rgba(255,138,31,.07)",
  panic: "rgba(255,90,60,.06)",
  sulk: "rgba(255,138,31,.04)",
  ash: "rgba(160,150,175,.07)",
  frozen: "rgba(143,211,255,.2)",
};

export function Today({ data, now, today }: { data: Payload; now: Date; today: Day }) {
  const { db } = data;
  const mark = useMarkDone();
  const send = useSend();
  const [sheet, setSheet] = useState<{ habit: string; earned?: boolean } | null>(null);
  const [freezeInfo, setFreezeInfo] = useState(false);

  const habits = activeHabits(db, today);
  const open = openHabits(db, today);
  const verdict = db.verdict && !db.verdict.seen ? db.verdict : null;
  const mood: Mood = verdict && open.length ? (verdict.frozen ? "frozen" : "ash") : moodOf(db, now, data.quiet);
  const left = minutesLeft(now, db.settings);
  const sheetHabit = sheet && db.habits.find((h) => h.id === sheet.habit);

  const done = async (h: Habit) => {
    setSheet({ habit: h.id });
    const earned = await mark(h.id, today).catch(() => false);
    if (earned) setSheet((s) => (s?.habit === h.id ? { ...s, earned } : s));
  };

  let line: string;
  if (verdict?.frozen) line = `You missed ${fmtDay(verdict.day, { weekday: "long" })}. I burned a freeze to keep ${verdict.habits.length === 1 ? "the streak" : "the streaks"} alive. ${plural(db.freezes, "freeze")} left.`;
  else if (verdict) {
    const top = [...verdict.habits].sort((a, b) => b.streak - a.streak)[0];
    const name = db.habits.find((h) => h.id === top.habit)?.name ?? "A habit";
    line = `The ${name} streak ended at ${plural(top.streak, "day")}${verdict.habits.length > 1 ? `, and ${plural(verdict.habits.length - 1, "other")} went with it` : ""}. No freeze was left. I've relit. Day 1 is today.`;
  } else line = speech(mood, habits.length ? contextOf(db, now) : null, today);

  return (
    <>
      <header className="flex items-center gap-2">
        <h1 className="mr-auto text-lg font-semibold">{fmtDay(today)}</h1>
        <button type="button" onClick={() => setFreezeInfo(true)} className="pill gap-1.5 bg-ice/12 px-3.5 text-ice" aria-label={`${plural(db.freezes, "freeze")} in the bank. What is a freeze?`}>
          <Snow />
          <span className="num">{db.freezes}</span>
        </button>
        <IconButton name="gear" label="Settings" onClick={() => go("/settings")} />
      </header>

      <section className="mt-2 flex flex-col items-center text-center">
        {/* A different face of the same mood each day. */}
        <Cinder mood={mood} variant={Math.floor(rnd(today + mood) * 60)} size={196} />
        <div className="bubble mt-1 max-w-sm">
          <p className="text-[1.05rem] leading-snug text-pretty">{line}</p>
          {verdict && (
            <button type="button" className="pill mt-3 w-full" onClick={() => void send("POST", "/api/verdict/seen", undefined, (p) => p.db.verdict && (p.db.verdict.seen = true))}>
              {verdict.frozen ? "Thanks, Cinder" : "Start again"}
            </button>
          )}
        </div>
        {habits.length > 0 && (
          <p className="mt-3 text-sm text-ash">
            {open.length ? (
              <>
                {open.length} of {habits.length} open, day ends in <span className="font-semibold text-paper">{fmtLeft(left)}</span>
              </>
            ) : (
              `All ${habits.length} done. Next day starts in ${fmtLeft(left)}.`
            )}
          </p>
        )}
      </section>

      {habits.length === 0 ? (
        <div className="mt-8 grid">
          <button type="button" className="pill pill-flame" onClick={() => go("/settings")}>
            <Icon name="plus" /> Add your first habit
          </button>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-2.5">
          {habits.map((h) => (
            <HabitRow key={h.id} data={data} habit={h} today={today} now={now} onDone={() => void done(h)} onEdit={() => setSheet({ habit: h.id })} />
          ))}
        </ul>
      )}

      {sheetHabit && <LogSheet data={data} habit={sheetHabit} day={today} today={today} earned={sheet?.earned} onClose={() => setSheet(null)} />}

      {freezeInfo && (
        <Sheet onClose={() => setFreezeInfo(false)} label="Freezes">
          <div className="flex items-center gap-3 text-ice">
            <Snow size={28} />
            <h2 className="text-2xl font-bold">
              {db.freezes} of {FREEZE_CAP} freezes
            </h2>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-3 text-ash">
            <li>Miss a day and a freeze is used on its own. Every streak stays alive, it just doesn't grow that day.</li>
            <li>One freeze covers the whole day, however many habits you missed.</li>
            <li>Each time a habit's streak reaches a multiple of 7 days, you get one back. You can hold {FREEZE_CAP}.</li>
            <li>Miss a day with no freeze left and the streaks you missed start again at zero.</li>
          </ul>
          <button type="button" className="pill mt-6 w-full" onClick={() => setFreezeInfo(false)}>
            Got it
          </button>
        </Sheet>
      )}
    </>
  );
}

function HabitRow({ data, habit, today, now, onDone, onEdit }: { data: Payload; habit: Habit; today: Day; now: Date; onDone: () => void; onEdit: () => void }) {
  const { db } = data;
  const [all, setAll] = useState(false);
  const log = logFor(db, habit.id, today);
  const s = streak(db, habit.id, today);
  const late = lateBy(habit, now, db.settings);
  const summary = log ? [log.minutes && fmtMinutes(log.minutes), log.did].filter(Boolean).join(", ") : "";
  // The note to read before starting: what the owner last said was next. Once today is done, it's the note just left for next time.
  const left = log ? undefined : lastNext(db, habit.id, today);
  const note = log ? log.next?.trim() : left?.text;
  const label = log ? "Next time" : left?.stale ? `Next, written ${fmtDay(left.day, { weekday: "long" })}` : "Next";
  const long = Boolean(note && (note.length > 220 || note.split("\n").length > 5));

  return (
    <li className={cx("rounded-2xl p-3", log ? "bg-flame/10" : "bg-hearth")}>
      <div className="flex items-center gap-3">
        <a href={`#/h/${habit.id}`} className="flex min-w-0 flex-1 items-center gap-3" aria-label={`${habit.name}: history`}>
          <span className={cx("grid size-12 shrink-0 place-items-center rounded-full text-2xl", log ? "bg-flame/20" : "bg-stone")}>{habit.emoji}</span>
          <span className="min-w-0">
            <span className="block truncate text-lg leading-tight font-semibold">{habit.name}</span>
            <span className="flex items-center gap-1 text-sm text-ash">
              <Flame lit={s.doneToday} size={15} className={log ? "lit" : undefined} />
              <span className={cx("num", s.doneToday ? "text-flame" : s.count ? "text-paper" : "text-faint")}>{s.count}</span>
              <span className="truncate">{log ? summary || (s.count === 1 ? "day" : "days") : s.count ? `${s.count === 1 ? "day" : "days"} at stake` : "no streak yet"}</span>
            </span>
            {!log && (
              <span className={cx("block truncate text-sm", late >= 10 ? "font-semibold text-alarm" : "text-ash")}>
                {late >= 10 ? `${fmtMinutes(late)} late, planned ${habit.at}` : late > -10 ? `now, ${habit.at}` : `around ${habit.at}`}
              </span>
            )}
          </span>
        </a>
        {log ? (
          <button type="button" className="pill px-4" onClick={onEdit}>
            <Icon name="check" size={18} /> {log.did || log.minutes || log.next ? "Edit" : "Add note"}
          </button>
        ) : (
          <button type="button" className="pill pill-flame min-h-12 px-6 text-lg" onClick={onDone}>
            Done
          </button>
        )}
      </div>
      {note && (
        <div className="mt-2.5 rounded-xl bg-soot/55 px-3.5 py-2.5">
          <p className={cx("text-pretty whitespace-pre-wrap", log ? "text-ash" : "text-paper", long && !all && "line-clamp-5")}>
            <span className="font-semibold text-gold">{label}: </span>
            {note}
          </p>
          {long && (
            <button type="button" className="mt-1 min-h-9 text-sm font-semibold text-ash underline" onClick={() => setAll(!all)}>
              {all ? "Show less" : "Show all of it"}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
