import { useState } from "react";
import type { Day, Habit, Payload } from "../../../shared/types.ts";
import { fmtMinutes, logDone, logFor, streak, undoLog } from "../../../shared/logic.ts";
import { cx, fmtDay, useSend } from "../lib.ts";
import { Flame, Sheet } from "./ui.tsx";

const QUICK = [10, 20, 30, 45, 60, 90, 120];

/** Marks a habit done for a day (one tap, optimistic). Returns whether the tap earned a freeze. */
export function useMarkDone() {
  const send = useSend();
  return async (habit: string, day: Day, patch: { did?: string; next?: string; minutes?: number } = {}) => {
    const r = await send<Payload & { earned?: boolean }>("PUT", `/api/logs/${habit}/${day}`, patch, (p) => void logDone(p.db, habit, day, patch, "app", new Date().toISOString()));
    return Boolean(r.earned);
  };
}

/**
 * Opens right after Done, and from any done habit or calendar day. Everything in it is optional:
 * closing it any way keeps the habit done and saves whatever was typed.
 */
export function LogSheet({ data, habit, day, today, earned, onClose }: { data: Payload; habit: Habit; day: Day; today: Day; earned?: boolean; onClose: () => void }) {
  const { db } = data;
  const log = logFor(db, habit.id, day);
  const send = useSend();
  const mark = useMarkDone();
  const [did, setDid] = useState(log?.did ?? "");
  const [next, setNext] = useState(log?.next ?? "");
  const [minutes, setMinutes] = useState<number | undefined>(log?.minutes);
  const [custom, setCustom] = useState(log?.minutes && !QUICK.includes(log.minutes) ? String(log.minutes) : "");
  const n = streak(db, habit.id, day).count;

  const close = () => {
    const changed = did.trim() !== (log?.did ?? "") || next.trim() !== (log?.next ?? "") || minutes !== log?.minutes;
    if (log && changed) void mark(habit.id, day, { did, next, minutes });
    onClose();
  };
  const notDone = () => {
    void send("DELETE", `/api/logs/${habit.id}/${day}`, undefined, (p) => undoLog(p.db, habit.id, day));
    onClose();
  };

  // A past day opened from the calendar that isn't done yet: offer to mark it.
  if (!log)
    return (
      <Sheet onClose={onClose} label={`${habit.name}, ${fmtDay(day)}`}>
        <p className="text-sm text-ash">{fmtDay(day)}</p>
        <h2 className="mt-1 text-2xl font-bold">
          {habit.emoji} {habit.name} wasn't marked done
        </h2>
        <p className="mt-2 text-ash">Did it and forgot to tap? Mark it now and the streak is repaired.</p>
        <div className="mt-5 grid grid-cols-1 gap-2">
          <button type="button" className="pill pill-flame" onClick={() => void mark(habit.id, day)}>
            I did it that day
          </button>
          <button type="button" className="pill" onClick={onClose}>
            Leave it
          </button>
        </div>
      </Sheet>
    );

  return (
    <Sheet onClose={close} label={`${habit.name} done`}>
      <div className="flex items-center gap-4">
        <div className="lit grid size-16 shrink-0 place-items-center rounded-full bg-flame/15">
          <Flame lit size={36} />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-ash">{day === today ? "Done today" : fmtDay(day)}</p>
          <h2 className="text-2xl leading-tight font-bold">
            {habit.emoji} {habit.name}
          </h2>
          <p className="text-flame">
            <span className="num text-lg">{n}</span> {n === 1 ? "day" : "days in a row"}
            {earned && <span className="ml-2 rounded-full bg-ice/15 px-2 py-0.5 text-sm font-semibold text-ice">Freeze earned</span>}
          </p>
        </div>
      </div>

      <label className="mt-6 block">
        <span className="font-semibold">What did you do?</span>
        <textarea className="field mt-1.5" rows={2} value={did} onChange={(e) => setDid(e.target.value)} placeholder="Optional" />
      </label>

      <label className="mt-4 block">
        <span className="font-semibold">What's next?</span>
        <textarea className="field mt-1.5" rows={2} value={next} onChange={(e) => setNext(e.target.value)} placeholder="Optional. It stays on the main screen until you do this again." />
      </label>

      <div className="mt-4">
        <span className="font-semibold">Time spent</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {QUICK.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutes === m}
              onClick={() => (setMinutes(minutes === m ? undefined : m), setCustom(""))}
              className={cx("pill px-3.5 text-sm", minutes === m && "pill-flame")}
            >
              {fmtMinutes(m)}
            </button>
          ))}
          <label className="flex items-center gap-2">
            <input
              className="field w-20! text-center"
              inputMode="numeric"
              aria-label="Minutes spent"
              placeholder="other"
              value={custom}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                setCustom(v);
                setMinutes(v ? Number(v) : undefined);
              }}
            />
            <span className="text-sm text-ash">min</span>
          </label>
        </div>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-2">
        <button type="button" className="pill pill-flame" onClick={close}>
          Save
        </button>
        <button type="button" className="pill pill-alarm" onClick={notDone}>
          Not done after all
        </button>
      </div>
    </Sheet>
  );
}
