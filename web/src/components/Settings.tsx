import { useEffect, useState } from "react";
import type { Day, Habit, Payload, Reminder, ReminderKind, Settings as SettingsT } from "../../../shared/types.ts";
import { hhmm, mins, slotOf, sortedReminders, uid } from "../../../shared/logic.ts";
import { HUB_URL, cx, deviceSubscription, go, inHub, installed, isIOS, pushSupported, subscribeDevice, useSend } from "../lib.ts";
import { Icon, IconButton, Section, Segmented, Sheet, Switch } from "./ui.tsx";

const KINDS: { value: ReminderKind; label: string; hint: string }[] = [
  { value: "plan", label: "Plan", hint: "what's on today and what you said was next" },
  { value: "nudge", label: "Nudge", hint: "a light poke" },
  { value: "guilt", label: "Guilt trip", hint: "Cinder gets personal" },
  { value: "last", label: "Last call", hint: "a countdown to the end of the day and what's at stake" },
];
const EMOJI = ["📖", "🏃", "🧘", "💪", "🎸", "✍️", "🧠", "💧", "🛏️", "🧹", "💻", "🌍"];

export function Settings({ data, today }: { data: Payload; today: Day }) {
  const { db } = data;
  const send = useSend();
  const [editing, setEditing] = useState<Habit | "new" | null>(null);
  const [error, setError] = useState("");
  const live = db.habits.filter((h) => !h.archived);
  const archived = db.habits.filter((h) => h.archived);

  const saveSettings = (patch: Partial<SettingsT>) => void send("PUT", "/api/settings", patch, (p) => void Object.assign(p.db.settings, patch)).catch((e) => setError(e.message));
  const move = (id: string, by: number) => {
    const order = live.map((h) => h.id);
    const i = order.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    const ids = [...order, ...archived.map((h) => h.id)];
    void send("POST", "/api/habits/order", { ids }, (p) => void p.db.habits.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
  };

  return (
    <>
      <header className="flex items-center gap-3">
        <IconButton name="back" label="Back to today" onClick={() => go("/")} />
        <h1 className="text-2xl font-bold">Settings</h1>
      </header>
      {error && <p className="mt-3 rounded-xl bg-alarm/15 p-3 text-alarm">{error}</p>}

      <Section title="Habits" hint="Every habit is daily for now. One tap a day keeps its streak.">
        <ul className="grid grid-cols-1 gap-2">
          {live.map((h, i) => (
            <li key={h.id} className="flex items-center gap-2 rounded-2xl bg-hearth p-2 pl-3">
              <span className="text-2xl">{h.emoji}</span>
              <span className="min-w-0 flex-1 truncate text-lg font-semibold">{h.name}</span>
              <IconButton name="up" label={`Move ${h.name} up`} disabled={i === 0} onClick={() => move(h.id, -1)} />
              <IconButton name="down" label={`Move ${h.name} down`} disabled={i === live.length - 1} onClick={() => move(h.id, 1)} />
              <button type="button" className="pill px-4" onClick={() => setEditing(h)}>
                Edit
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="pill pill-add mt-2 w-full" onClick={() => setEditing("new")}>
          <Icon name="plus" size={18} /> Add a habit
        </button>
        {archived.length > 0 && (
          <div className="mt-4">
            <p className="text-sm text-ash">Archived (history kept, no reminders)</p>
            <ul className="mt-2 grid grid-cols-1 gap-2">
              {archived.map((h) => (
                <li key={h.id} className="flex items-center gap-2 rounded-2xl p-2 pl-3 ring-1 ring-edge ring-inset">
                  <span className="text-xl opacity-60">{h.emoji}</span>
                  <span className="min-w-0 flex-1 truncate text-ash">{h.name}</span>
                  <button type="button" className="pill px-4" onClick={() => setEditing(h)}>
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Reminders data={data} save={saveSettings} />

      <Section title="Where reminders go" hint="Each reminder above picks its own channel. The two never repeat each other: push is one short line on the lock screen, Telegram is the full message with Cinder's picture and a Done button.">
        <div className="grid grid-cols-1 gap-3">
          <PushCard data={data} onError={setError} />
          <TelegramCard data={data} onError={setError} />
        </div>
      </Section>

      <p className="mt-10 text-sm text-faint">
        Times follow this device's time zone ({db.settings.tz}). Today is {today}.
        {!inHub && (
          <>
            {" "}
            <a className="text-ash underline" href={HUB_URL}>
              Open hub
            </a>
          </>
        )}
      </p>

      {editing && <HabitSheet habit={editing === "new" ? null : editing} onClose={() => setEditing(null)} onError={setError} />}
    </>
  );
}

// ---------- habits ----------

function HabitSheet({ habit, onClose, onError }: { habit: Habit | null; onClose: () => void; onError: (m: string) => void }) {
  const send = useSend();
  const [name, setName] = useState(habit?.name ?? "");
  const [emoji, setEmoji] = useState(habit?.emoji ?? "");
  const [confirm, setConfirm] = useState(false);
  const id = habit?.id ?? uid();

  const put = (archived: boolean) => {
    if (!name.trim()) return;
    void send("PUT", `/api/habits/${id}`, { name, emoji, archived }).catch((e) => onError(e.message));
    onClose();
  };

  return (
    <Sheet onClose={onClose} label={habit ? `Edit ${habit.name}` : "New habit"}>
      <h2 className="text-2xl font-bold">{habit ? "Edit habit" : "New habit"}</h2>
      <label className="mt-5 block">
        <span className="font-semibold">Name</span>
        <input className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="Read, run, practise guitar…" maxLength={60} autoFocus={!habit} onKeyDown={(e) => e.key === "Enter" && put(Boolean(habit?.archived))} />
      </label>
      <div className="mt-4">
        <span className="font-semibold">Icon</span>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {EMOJI.map((e) => (
            <button key={e} type="button" aria-pressed={emoji === e} onClick={() => setEmoji(e)} className={cx("grid size-11 place-items-center rounded-full text-xl", emoji === e ? "bg-paper" : "bg-stone")}>
              {e}
            </button>
          ))}
          <input className="field w-24! text-center" aria-label="Any other emoji" placeholder="or type" value={EMOJI.includes(emoji) ? "" : emoji} onChange={(e) => setEmoji(e.target.value.trim().slice(0, 8))} />
        </div>
      </div>
      <div className="mt-7 grid grid-cols-1 gap-2">
        <button type="button" className="pill pill-flame" disabled={!name.trim()} onClick={() => put(Boolean(habit?.archived))}>
          {habit ? "Save" : "Add habit"}
        </button>
        {habit && (
          <button type="button" className="pill" onClick={() => put(!habit.archived)}>
            {habit.archived ? "Bring back" : "Archive (keep history, stop reminders)"}
          </button>
        )}
        {habit &&
          (confirm ? (
            <button
              type="button"
              className="pill pill-alarm"
              onClick={() => {
                void send("DELETE", `/api/habits/${habit.id}`).catch((e) => onError(e.message));
                onClose();
              }}
            >
              Yes, delete it and its whole history
            </button>
          ) : (
            <button type="button" className="pill pill-alarm" onClick={() => setConfirm(true)}>
              Delete
            </button>
          ))}
      </div>
    </Sheet>
  );
}

// ---------- reminders ----------

type Where = "push" | "telegram" | "both";
const whereOf = (r: Reminder): Where => (r.push && r.telegram ? "both" : r.telegram ? "telegram" : "push");

function Reminders({ data, save }: { data: Payload; save: (patch: Partial<SettingsT>) => void }) {
  const s = data.db.settings;
  const list = sortedReminders(s);
  const set = (id: string, patch: Partial<Reminder>) => save({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const add = () => {
    const last = list.at(-1);
    // Half an hour after the latest one, but never past the end of the day.
    const slot = last ? Math.min(slotOf(last.time, s) + 30, 1439) : 6 * 60;
    save({ reminders: [...s.reminders, { id: uid(), time: hhmm((slot + mins(s.dayEnds)) % 1440), kind: last ? "last" : "plan", push: true, telegram: false, on: true }] });
  };
  const noPush = data.channels.push.devices === 0;
  const noTelegram = !data.channels.telegram.linked;
  const usesPush = list.some((r) => r.on && r.push);
  const usesTelegram = list.some((r) => r.on && r.telegram);

  return (
    <Section title="Reminders" hint="Cinder goes through these in order until everything is done, then stops for the day. Add as many last calls as you like.">
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-ash">
        {KINDS.map((k) => (
          <div key={k.value} className="contents">
            <dt className="font-semibold text-paper">{k.label}</dt>
            <dd>{k.hint}</dd>
          </div>
        ))}
      </dl>
      {(usesPush && noPush) || (usesTelegram && noTelegram) ? (
        <p className="mb-3 rounded-2xl bg-gold/12 p-3 text-sm text-gold">
          {usesPush && noPush && usesTelegram && noTelegram ? "Neither push nor Telegram is set up yet, so no reminder will arrive." : usesPush && noPush ? "Push isn't set up yet, so the push reminders won't arrive." : "Telegram isn't set up yet, so the Telegram reminders won't arrive."} Set it up under "Where reminders go" below.
        </p>
      ) : null}
      <label className="flex items-center justify-between gap-3 rounded-2xl bg-hearth p-3 pl-4">
        <span>
          <span className="block font-semibold">The day ends at</span>
          <span className="block text-sm text-ash">Anything done before this still counts for the day before.</span>
        </span>
        <TimeField value={s.dayEnds} max="06:00" onCommit={(dayEnds) => save({ dayEnds })} label="The day ends at" />
      </label>

      <ul className="mt-2 grid grid-cols-1 gap-2">
        {list.map((r) => {
          const kind = KINDS.find((k) => k.value === r.kind)!;
          const lateNight = mins(r.time) < mins(s.dayEnds);
          return (
            <li key={r.id} className={cx("rounded-2xl bg-hearth p-3", !r.on && "opacity-60")}>
              <div className="flex items-center gap-2">
                <TimeField value={r.time} onCommit={(time) => set(r.id, { time })} label="Time" />
                <select className="field min-w-0 flex-1 font-semibold" aria-label="Tone" value={r.kind} onChange={(e) => set(r.id, { kind: e.target.value as ReminderKind })}>
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <Switch on={r.on} onChange={(on) => set(r.id, { on })} label={`${r.time} ${kind.label} on`} />
              </div>
              {lateNight && <p className="mt-1.5 text-sm text-ash">After midnight, still for the day before.</p>}
              <div className="mt-2 flex items-center justify-between gap-2">
                <Segmented<Where>
                  label="Send to"
                  value={whereOf(r)}
                  onChange={(w) => set(r.id, { push: w !== "telegram", telegram: w !== "push" })}
                  options={[
                    { value: "push", label: "Push" },
                    { value: "telegram", label: "Telegram" },
                    { value: "both", label: "Both" },
                  ]}
                />
                <IconButton name="close" label={`Remove the ${r.time} reminder`} onClick={() => save({ reminders: s.reminders.filter((x) => x.id !== r.id) })} />
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="pill pill-add mt-2 w-full" onClick={add}>
        <Icon name="plus" size={18} /> Add a reminder
      </button>
    </Section>
  );
}

/** A time input that only saves a complete, valid time (typing "0" on the way to "01:00" shouldn't save anything). */
function TimeField({ value, onCommit, label, max }: { value: string; onCommit: (v: string) => void; label: string; max?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (/^\d\d:\d\d$/.test(draft) && (!max || draft <= max) && draft !== value) onCommit(draft);
    else setDraft(value);
  };
  return <input type="time" className="field" aria-label={label} value={draft} max={max} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

// ---------- channels ----------

function Card({ title, state, children }: { title: string; state: "on" | "off"; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-hearth p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold">{title}</h3>
        <span className={cx("rounded-full px-2.5 py-0.5 text-sm font-semibold", state === "on" ? "bg-flame/20 text-flame" : "bg-stone text-ash")}>{state === "on" ? "Connected" : "Not set up"}</span>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-3 text-ash">{children}</div>
    </div>
  );
}

function TestButton({ channel, onError }: { channel: "push" | "telegram"; onError: (m: string) => void }) {
  const send = useSend();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "none">("idle");
  return (
    <button
      type="button"
      className="pill"
      disabled={state === "sending"}
      onClick={() => {
        setState("sending");
        send<{ sent?: number } & Partial<Payload>>("POST", `/api/test/${channel}`)
          .then((r) => setState(r.sent ? "sent" : "none"))
          .catch((e) => (setState("idle"), onError(e.message)));
      }}
    >
      {state === "sending" ? "Sending…" : state === "sent" ? "Sent. Send another" : state === "none" ? "Nothing to send to. Try again" : "Send a test reminder"}
    </button>
  );
}

function PushCard({ data, onError }: { data: Payload; onError: (m: string) => void }) {
  const send = useSend();
  const [mine, setMine] = useState<PushSubscription | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void deviceSubscription().then(setMine), [data.channels.push.devices]);
  const devices = data.channels.push.devices;

  const enable = () => {
    setBusy(true);
    // No awaits before subscribing: iOS only shows the permission prompt straight from the tap.
    subscribeDevice(data.channels.push.publicKey)
      .then((sub) => send("POST", "/api/push/subscribe", sub))
      .then(() => deviceSubscription().then(setMine))
      .catch((e: Error) => onError(Notification.permission === "denied" ? "Notifications are blocked for this app. Allow them in the phone's Settings → Notifications → Habits, then try again." : `Couldn't turn on push: ${e.message}`))
      .finally(() => setBusy(false));
  };
  const disable = async () => {
    if (!mine) return;
    await send("POST", "/api/push/unsubscribe", { endpoint: mine.endpoint });
    await mine.unsubscribe().catch(() => {});
    setMine(null);
  };

  return (
    <Card title="Push to this phone" state={devices ? "on" : "off"}>
      <p>A short line on the lock screen, and a number on the app icon for habits still open. iPhones show text only: no picture, no buttons.</p>
      {inHub ? (
        <p className="text-gold">Push can't be turned on from inside the hub. Open the app on its own.</p>
      ) : !pushSupported || (isIOS && !installed) ? (
        <ol className="grid list-decimal gap-1 pl-5 text-paper">
          <li>Open this page in Safari on the iPhone.</li>
          <li>Tap Share, then "Add to Home Screen".</li>
          <li>Open Habits from the home screen and come back to this page.</li>
        </ol>
      ) : mine ? (
        <>
          <p className="text-paper">This device gets reminders.{devices > 1 ? ` ${devices} devices in total.` : ""}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TestButton channel="push" onError={onError} />
            <button type="button" className="pill pill-alarm" onClick={() => void disable()}>
              Turn off on this device
            </button>
          </div>
        </>
      ) : (
        <>
          {devices > 0 && <p className="text-paper">On for {devices === 1 ? "another device" : `${devices} other devices`}, not this one.</p>}
          <button type="button" className="pill pill-flame" disabled={busy} onClick={enable}>
            {busy ? "Waiting for permission…" : "Turn on push for this device"}
          </button>
        </>
      )}
    </Card>
  );
}

function TelegramCard({ data, onError }: { data: Payload; onError: (m: string) => void }) {
  const send = useSend();
  const t = data.channels.telegram;
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const connect = () => {
    setBusy(true);
    send("PUT", "/api/telegram", { token })
      .then(() => setToken(""))
      .catch((e) => onError(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Card title="Telegram" state={t.linked ? "on" : "off"}>
      <p>Cinder's picture, the list of what's open, and a Done button under the message. Reply to a "done" message to add a note or time spent.</p>
      {!t.bot ? (
        <>
          <ol className="grid list-decimal gap-1 pl-5 text-paper">
            <li>
              In Telegram, open{" "}
              <a className="underline" href="https://t.me/BotFather" target="_blank" rel="noopener">
                @BotFather
              </a>{" "}
              and send /newbot.
            </li>
            <li>Give the bot a name. BotFather answers with a token.</li>
            <li>Paste the token here.</li>
          </ol>
          <input className="field" aria-label="Bot token" placeholder="123456789:AA…" value={token} onChange={(e) => setToken(e.target.value.trim())} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          <button type="button" className="pill pill-flame" disabled={busy || !token.includes(":")} onClick={connect}>
            {busy ? "Checking with Telegram…" : "Connect the bot"}
          </button>
        </>
      ) : !t.linked ? (
        <>
          <p className="text-paper">@{t.bot} is ready. One step left: open it and press Start, so it knows where to write.</p>
          <a className="pill pill-flame" href={t.link} target="_blank" rel="noopener">
            Open @{t.bot} in Telegram
          </a>
          <button type="button" className="pill" onClick={() => void send("DELETE", "/api/telegram")}>
            Use a different bot
          </button>
        </>
      ) : (
        <>
          <p className="text-paper">@{t.bot} writes to your chat.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TestButton channel="telegram" onError={onError} />
            {confirm ? (
              <button type="button" className="pill pill-alarm" onClick={() => (setConfirm(false), void send("DELETE", "/api/telegram"))}>
                Yes, disconnect
              </button>
            ) : (
              <button type="button" className="pill pill-alarm" onClick={() => setConfirm(true)}>
                Disconnect
              </button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
