import webpush from "web-push";
import { saveSecrets, secrets } from "./store.ts";

// Web push to the home screen app on the phone. iOS shows text only (no picture, no buttons) plus a number on the app icon.
export const PUBLIC_URL = process.env.PUBLIC_URL ?? "https://habits.bohdanmoroz.com";

export function vapid() {
  const s = secrets();
  if (!s.vapid) {
    s.vapid = webpush.generateVAPIDKeys();
    saveSecrets();
  }
  return s.vapid;
}

export interface PushMessage {
  title: string;
  body: string;
  badge: number; // habits still open, shown on the app icon
}

/** Sends to every subscribed device. Returns how many accepted it. */
export async function sendPush(m: PushMessage): Promise<number> {
  const s = secrets();
  const keys = vapid();
  // Declarative Web Push (iOS 18.4+): the system shows it without waking the service worker, and sets the icon badge.
  // Older systems hand the same JSON to web/public/sw.js, which shows it itself.
  const payload = JSON.stringify({
    web_push: 8030,
    notification: { title: m.title, body: m.body, navigate: PUBLIC_URL + "/", silent: false, app_badge: String(m.badge) },
  });
  let ok = 0;
  const dead: string[] = [];
  for (const device of s.devices) {
    try {
      await webpush.sendNotification(device, payload, { TTL: 3 * 3600, urgency: "high", vapidDetails: { subject: PUBLIC_URL, ...keys } });
      ok++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) dead.push(device.endpoint); // the phone dropped the subscription
      else console.error("push failed", status ?? err);
    }
  }
  if (dead.length) {
    s.devices = s.devices.filter((d) => !dead.includes(d.endpoint));
    saveSecrets();
  }
  return ok;
}
