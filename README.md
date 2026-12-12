# Habits

> ⚡ Vibe coded: agents wrote it, I steered. Maintained to the standard of "works on my machine".

A personal habit tracker built to make me actually do things. It borrows what works on me in Duolingo: a mascot that is always in front of you, reminders that lean on guilt, a streak, and freezes for the days that go wrong.

The mascot is Cinder, a lump of coal. His flame is your streak. Do your habits and he glows. Don't, and he shrinks, sweats, panics and eventually goes out.

## Features

- **One tap marks a habit done.** A note, what's next and the time spent are all optional.
- **"What's next" stays in front of you.** Whatever you wrote last is on the main screen, in full, until you do the habit again, and it is quoted in the reminders.
- **A streak per habit**, with a calendar of done, frozen and missed days.
- **Freezes.** A bank of two. A missed day uses one on its own and every streak survives. Each 7 days of a streak earns one back.
- **The day ends when you say**, 03:00 by default, so doing it at 1am still counts.
- **One setting per habit: roughly when.** Reminders follow from that time: a heads-up shortly before, one at the time, then follow-ups that say how late you are, and last calls before the night ends. None of them comes at the same minute twice, and they stop the moment the habit is done.
- **Nothing repeats.** A long bank of lines, and about 45 different pictures for Telegram with the real numbers drawn in.
- **Two channels that don't repeat each other.** Phone push is one short line plus a number on the app icon. Telegram is the long form with Cinder's picture, the open list and a Done button; reply to add a note.
- **It gives up on you**, once, out loud, if you ignore it for five days.

## Run it

Needs Node 22+.

```bash
npm install
npm start          # builds the frontend, serves everything on http://127.0.0.1:5210
npm run dev        # Vite on :5213 with hot reload, API on :5210
npm test           # the day, streak and freeze rules
npm run art        # re-render the app icons; add a folder to get contact sheets of every picture and face
```

`PORT` and `HOST` override the address, `HABITS_DATA` the data folder, `PUBLIC_URL` the address reminders link to. `NO_REMINDERS=1` keeps a local copy from sending anything.

The live version runs in a container behind the shared login from the [hub](https://github.com/BohdanMoroz11/life-hub) repo.

## Data

Everything lives in `data/` (gitignored): `habits.json` with a daily copy in `data/backups/`, plus `secrets.json` (push keys, Telegram bot token) and `state.json` (reminder bookkeeping).

See [AGENTS.md](AGENTS.md) for architecture and design rules.
