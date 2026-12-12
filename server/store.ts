import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PushSubscription } from "web-push";
import type { DB, Day } from "../shared/types.ts";
import { emptyDB, migrate } from "../shared/logic.ts";

// Three small JSON files in data/ (gitignored):
//   habits.json   the habits, logs and settings. The only one that matters; backed up daily.
//   secrets.json  push keys, phone subscriptions, the Telegram bot token. Never sent to the browser.
//   state.json    reminder bookkeeping. Safe to delete.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = process.env.HABITS_DATA ?? path.join(root, "data");
const BACKUPS = path.join(DATA_DIR, "backups");

export interface Secrets {
  vapid?: { publicKey: string; privateKey: string };
  devices: PushSubscription[];
  telegram?: { token: string; bot: string; code: string; chat?: number };
}

export interface State {
  sentDay: Day | null;
  sent: string[]; // keys of the reminders fired (or skipped) today
  lastAt: number; // when the last reminder went out, in ms
  recent: string[]; // wording and pictures used lately
  quiet: boolean; // backed off after days of silence
  quietDay: Day | null; // the day the one quiet reminder was last sent
  prompts: { message: number; habit: string; day: Day }[]; // "done" messages a reply can add a note to
}

function file<T>(name: string, make: () => T, indent?: number) {
  const full = path.join(DATA_DIR, name);
  let value: T | undefined;
  return {
    full,
    get(): T {
      if (value === undefined) {
        fs.mkdirSync(BACKUPS, { recursive: true });
        value = fs.existsSync(full) ? { ...make(), ...JSON.parse(fs.readFileSync(full, "utf8")) } : make();
      }
      return value as T;
    },
    save() {
      const tmp = full + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(this.get(), null, indent), { mode: 0o600 });
      fs.renameSync(tmp, full); // atomic: a crash never leaves half a file
    },
  };
}

const dbFile = file<DB>("habits.json", () => emptyDB(), 1);
const secretsFile = file<Secrets>("secrets.json", () => ({ devices: [] }), 1);
const stateFile = file<State>("state.json", () => ({ sentDay: null, sent: [], lastAt: 0, recent: [], quiet: false, quietDay: null, prompts: [] }));

let checked = false;
export function load(): DB {
  const db = dbFile.get();
  if (!checked) {
    checked = true;
    // A file from an older version: keep a copy of it as it was, then bring it up to date.
    const before = JSON.stringify(db, null, 1);
    const version = db.version;
    if (migrate(db)) {
      fs.writeFileSync(path.join(BACKUPS, `habits-before-v${version + 1}.json`), before, { mode: 0o600 });
      dbFile.save();
    }
  }
  return db;
}
export function save() {
  dbFile.save();
  // One backup per day: the first write of the day.
  const day = path.join(BACKUPS, `habits-${new Date().toISOString().slice(0, 10)}.json`);
  if (!fs.existsSync(day)) fs.copyFileSync(dbFile.full, day);
}

export const secrets = () => secretsFile.get();
export const saveSecrets = () => secretsFile.save();
export const state = () => stateFile.get();
export const saveState = () => stateFile.save();
