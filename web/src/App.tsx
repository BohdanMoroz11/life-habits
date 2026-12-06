import { useEffect } from "react";
import type { CSSProperties } from "react";
import { habitDay, moodOf, openHabits } from "../../shared/logic.ts";
import { setBadge, useData, useNow, useRoute, useSend } from "./lib.ts";
import { GLOW, Today } from "./components/Today.tsx";
import { HabitPage } from "./components/HabitPage.tsx";
import { Settings } from "./components/Settings.tsx";
import { Cinder } from "./components/ui.tsx";

export function App() {
  const { data, error } = useData();
  const now = useNow();
  const route = useRoute();
  const send = useSend();

  // Times follow the device: the server needs its time zone to know when a day ends and when to nag.
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const savedTz = data?.db.settings.tz;
  useEffect(() => {
    if (savedTz && tz && savedTz !== tz) void send("PUT", "/api/settings", { tz }).catch(() => {});
  }, [savedTz, tz]);

  const today = data ? habitDay(now, data.db.settings) : null;
  const open = data && today ? openHabits(data.db, today).length : null;
  useEffect(() => {
    if (open !== null) setBadge(open);
  }, [open]);

  if (!data || !today)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center text-ash">
        {error ? (
          <div>
            <Cinder mood="ash" size={140} className="mx-auto" />
            <p className="mt-2">Can't reach the server. Check the connection and reload.</p>
          </div>
        ) : null}
      </main>
    );

  const mood = moodOf(data.db, now, data.quiet);
  const unseen = data.db.verdict && !data.db.verdict.seen && open ? (data.db.verdict.frozen ? "frozen" : "ash") : null;
  const habit = route[0] === "h" ? data.db.habits.find((h) => h.id === route[1]) : undefined;

  return (
    <div className="room min-h-dvh" style={{ "--glow": GLOW[unseen ?? mood] } as CSSProperties}>
      <main className="mx-auto max-w-xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        {route[0] === "settings" ? <Settings data={data} today={today} /> : habit ? <HabitPage data={data} habit={habit} today={today} /> : <Today data={data} now={now} today={today} />}
      </main>
    </div>
  );
}
