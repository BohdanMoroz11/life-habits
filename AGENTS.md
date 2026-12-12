# AGENTS.md

Context for coding agents (and future me). Read this before changing things.

## What this is

A personal habit tracker for one person, whose whole job is to **make the owner actually do the things**. Sibling of `~/projects/gym-tracker`, `nba-tracker` and `football-tracker` (same stack and spirit, own design). The owner cares about **UI/UX**, not the code.

It borrows what works on the owner in Duolingo: a mascot that is always in front of you, reminders that don't read like standard notifications and lean on guilt, a streak, and freezes so one bad day doesn't end everything. The mascot is our own: **Cinder**, a lump of coal whose flame is the streak.

Note the tone is the opposite of the gym app on purpose. There, no guilt about gaps. Here, guilt is the feature.

## Privacy rules

- Personal data is gitignored: `data/` (habits, notes, the Telegram bot token, push keys) and `private/`.
- Committed code stays generic. No real habit names or notes in code, docs, tests or screenshots.
- Never print or copy `data/secrets.json`.

## Stack

- **Server**: Node + Express, TypeScript via `tsx`. `server/`. See Deployment below. Outside the container the API defaults to `127.0.0.1:5210` (Courtside 5180, Touchline 5190, Gym 5200).
- **Frontend**: React 18 + Vite + Tailwind v4 + TanStack Query. `web/`. Dev server on 5213 proxies `/api`.
- **Shared**: `shared/types.ts` (the contract), `shared/logic.ts` (days, streaks, freezes, when reminders go out, mood; used by both sides), `shared/copy.ts` (everything Cinder says), `shared/cinder.ts` (the drawing), `shared/posters.ts` (the pictures for Telegram).
- **Storage**: JSON files in `data/` (override with `HABITS_DATA`). `habits.json` is the data, with a daily copy in `data/backups/`. `secrets.json` and `state.json` are server-only. Atomic writes. `DB.version` is 2; `migrate()` in `shared/logic.ts` upgrades an older file on first load, after saving a copy as `data/backups/habits-before-v2.json`.
- Hash routing: `#/` today, `#/h/:id` habit, `#/settings`.

## Layout

```
server/
  index.ts     API routes, serves dist/, starts the reminder loop (NO_REMINDERS=1 turns that off for a local copy)
  store.ts     the three JSON files, and the upgrade of an older habits.json
  notify.ts    tick(): closes days, sends what has come due; builds each message; test sends
  push.ts      web push to the home screen app (VAPID keys are generated on first run)
  telegram.ts  bot: sending with a picture, Done buttons, note replies, linking. Long polling.
  art.ts       SVG to PNG (resvg). fonts/ holds the one font the pictures use.
shared/
  types.ts     Habit, Log, Step, Settings, Verdict, DB, Mood, Payload
  logic.ts     habitDay/slotOf (the day that ends at 03:00), streak, settle (freezes), logDone, schedule (reminder times), moodOf, migrate
  logic.test.ts  npm test
  copy.ts      PUSH and CHAT line banks per stage, pick() rotation, verdict and give-up wording, in-app speech
  cinder.ts    Cinder as an SVG string: several faces per mood (LOOKS), plus drawCinder(look) for any face
  posters.ts   about 45 Telegram pictures, each a scene with the real numbers drawn in
scripts/art.ts npm run art: renders the app icons. `npm run art -- <folder>` also writes contact sheets of every picture and face.
web/src/
  lib.ts       useData, useSend (optimistic), router, push subscription helpers, icon badge
  components/  Today (mascot, habit rows with the "next" note), LogSheet (optional note, what's next, time spent), HabitPage (stats, calendar, notes),
               Settings (habits and their times, when reminders stop, channels), ui
web/public/sw.js  service worker, only for push
```

## Domain model

- **Habit**: name, emoji, `at` (roughly when the owner means to do it, "HH:MM"), `created`, optional `archived`. Daily only for now. Order = array order. **`at` is the only timing the owner sets.** Everything about when to nag follows from it.
- **Habit day**: ends at `settings.dayEnds` (default 03:00, allowed 00:00–06:00), not midnight, because the owner is often up past 1am. `habitDay()` gives the current one. Clock times before `dayEnds` belong to the previous day and sort last (`slotOf`).
- **Log**: one habit done on one day. One tap creates it. `did`, `next` and `minutes` are all optional. `next` ("what's next") is the note the owner opens the app to read: it is shown in full on the habit's row on Today until the habit is done again, and quoted in reminders. A day done without a note doesn't erase the last one (`lastNext`).
- **Streak** (per habit, computed, never stored): done days in an unbroken run. A day still open doesn't break it. Frozen days bridge the run but don't add to it.
- **Freezes**: a shared bank of 2 (`FREEZE_CAP`). When a day closes with something missed and a streak at stake, **one freeze covers the whole day** for every habit (`settle`). No freeze left: those streaks restart. A habit's streak reaching a multiple of 7 pays one back (`EARN_EVERY`). Doing a frozen day after the fact refunds it.
- **Verdict**: what `settle` decided for the last missed day (freeze used, or streaks lost). Shown on Today until dismissed (`seen`) and sent once (`told`) with whatever goes out first the next day, or by itself in the morning (the "news" reminder, around 10:00), never at 3am.
- **Reminders** are not configured, they are derived (`schedule()`). For each habit: a heads-up about 45 minutes before `at` (`soon`), one at the time (`now`), then follow-ups after it with growing gaps (`late`, then `guilt`) whose wording says how late it is. Three last calls (`last`) lead up to `settings.stop` (default 01:30), after which nothing is sent. Nothing goes out in the morning for an evening habit.
- **No reminder has a fixed minute.** Every one is shifted by a seeded random offset that changes each day (`rnd(day + habit + step)`), because a reminder you can expect is a reminder you ignore. The offsets are stable within a day, so a restart doesn't re-roll them. Don't show the planned times anywhere in the UI.
- **Sending** (`tick`): a reminder more than 30 minutes overdue is dropped; any reminder waits 10 minutes after the previous one; the same step for another habit due within 30 minutes joins the same message. Changing a habit's `at` gives it a fresh set for the day. Done habits are skipped; once everything a message is about is done, it isn't sent.
- **Channels are not duplicates, and they alternate.** Push and Telegram take turns down a habit's reminders (which starts is random per day); the one at the habit's time, the final last call and the news go to both. If one channel isn't set up, the other takes everything. Push is one short line plus the icon badge (iOS allows no picture and no buttons). Telegram is the long form: a picture, the open list with lateness, streaks and "you said next", and a Done button per habit. Different wording banks (`PUSH`, `CHAT`).
- **Variety is a feature.** About 15 lines per stage per channel; `pick()` never reuses one of the last 70 lines or pictures, and when a bank is used up it takes the one used longest ago. Telegram pictures (`posters.ts`) are separate scenes with different colours, and most draw the real numbers (the habit's time, how late, time left, streak). In the app Cinder has several faces per mood, one per day, and several lines per mood. When adding lines or pictures, add to the banks; don't replace.
- **Giving up**: after 5 full days of nothing, the first reminder says the reminders aren't working, then only one reminder a day is sent (`state.quiet`) until anything is marked done.
- **Mood** (`moodOf`): happy when all done; hopeful until the first open habit's time; then uneasy, worried after 90 minutes late, panic once the last calls have started. `ash` and `frozen` show verdicts, `sulk` is the quiet mode. The page's light (`--glow`) follows the mood.
- Past days can be fixed from the habit calendar (forgot to tap). This is a personal tool, not an anti-cheat system.

## Design

Direction: **"a room lit by one coal"**. Soot-plum dark, warm paper text, and Cinder's flame as the only light. Three states carry all the colour: lit (flame orange) = done, unlit (stone) = open or missed, ice blue = frozen. One typeface, Bricolage Grotesque, self-hosted.

- **Cinder is the status.** He is the first thing on the Today screen and his state says how the day is going before any text does. Don't shrink him or move him below the list.
- **One tap marks a habit done.** The note sheet opens after, and closing it any way keeps the habit done. Never add a required field or a confirm step to Done.
- **Guilt is in Cinder's voice**, first person, short, specific to the habit, its time and the streak at stake ("You said 20:00. It's 20:47."). No generic "Don't forget your habits!" lines, no exclamation-mark cheerleading.
- **The "next" note is on Today, in full.** It's the second reason the owner opens the app. Never truncate it to one line or move it behind a tap. A late habit says so in red on its row.
- **The app is a dark room; the Telegram pictures are not.** They are loud posters in any colour, because they have to stand out in a chat list. Keep the two apart: no poster colours in the app. The pictures draw only digits and fixed English words (the font file is Latin only), never habit names.
- **Every tappable thing looks tappable**: filled pills (44px+), dashed outline for "add", red outline for destructive.
- Destructive things ask once (delete habit, disconnect Telegram). "Not done after all" doesn't: it's one tap to redo.
- Phone first (iPhone via home screen). Lists need `grid-cols-1` so long text truncates instead of pushing buttons off screen.
- Motion: the flame flickers, a done mark pops, sheets rise. Reduced motion respected.
- Check at 390×844 and 1440×900.

## Conventions

- Small files, functional components, Tailwind inline, minimal comments explaining *why*.
- Run `npm run typecheck`, `npm test` and `npm run build` before committing.
- After changing `shared/cinder.ts` or `shared/posters.ts`, run `npm run art -- /some/tmp/folder` and look at the contact sheets.
- To try things without touching real data: `HABITS_DATA=/some/tmp NO_REMINDERS=1 npm start`. Never run a second copy with reminders on against the real `data/`: both would poll the same Telegram bot.

## Ideas for later

- Weekly or weekday-only habits; a rest day that doesn't need a freeze.
- A "how pushy" setting, if the derived reminders turn out too many or too few (the numbers are the constants above `schedule()`).
- A home screen widget through the Scriptable app (web apps can't provide one). Needs a token route past the hub login.
- Clearing a stale icon badge after finishing in Telegram (iOS has no silent push for web apps).
- Weekly summary; time-spent charts.

<!-- platform:start -->
## Deployment

Live at https://habits.bohdanmoroz.com, behind the shared hub login. Do not add auth to this app.

The hub also shows this app in an iframe at https://apps.bohdanmoroz.com/habits, next to a sidebar of all apps. `inHub` (exported from `web/src/lib.ts`) is true there. Use it for anything that should differ inside the hub. For now it hides the "Open hub" link, because the sidebar already does that job.

- The `life-habits` container mounts this repo's primary checkout and runs `npm run live`. Caddy reaches it at `life-habits:3000`. No host port is published.
- There is no build or deploy step. Files changed in the primary checkout go live automatically, so `main` there is production.
- Worktree changes are not live until merged into the primary checkout's `main`. If merged on GitHub, run `git pull` in the primary checkout.
- Preview in a worktree with `npm run dev`. Don't use the primary checkout for experiments.
- If dependencies change, once they're on `main` run `npm install` in the primary checkout, on the host, then `docker restart life-habits`.
- If `compose.yml` changes, run `docker compose up -d` in the primary checkout.
- Logs: `docker logs -f life-habits`.
- Never use root or an Alpine image: files and `node_modules` are shared with the host.
- Routing, login and the app list belong to the `hub` repo. Don't change them from here.
- `data/` is the only copy of real user data and holds the bot token and push keys. Never delete, overwrite or print it.
<!-- platform:end -->
