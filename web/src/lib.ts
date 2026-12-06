import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Day, Payload } from "../../shared/types.ts";

// ---------- data ----------

async function api<T = Payload>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) location.reload(); // the hub login expired: reloading shows its login page
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error ?? `Server said ${r.status}`);
  return json as T;
}

export function useData() {
  return useQuery({ queryKey: ["db"], queryFn: () => api("GET", "/api/db"), refetchOnWindowFocus: true, refetchInterval: 60_000 });
}

/**
 * Sends a change. `optimistic` applies it to a copy of the data straight away so a tap feels instant;
 * the server's answer then replaces it. On failure the real data is fetched again and the error is thrown.
 */
export function useSend() {
  const qc = useQueryClient();
  return async <T extends Partial<Payload> = Payload>(method: string, url: string, body?: unknown, optimistic?: (p: Payload) => void): Promise<T> => {
    if (optimistic)
      qc.setQueryData<Payload>(["db"], (p) => {
        if (!p) return p;
        const copy = structuredClone(p);
        optimistic(copy);
        return copy;
      });
    try {
      const r = await api<T>(method, url, body);
      if (r.db) qc.setQueryData<Payload>(["db"], (p) => ({ ...p!, ...r }) as Payload);
      return r;
    } catch (err) {
      void qc.invalidateQueries({ queryKey: ["db"] });
      throw err;
    }
  };
}

// ---------- routing ----------
// #/ today · #/h/:id habit · #/settings

export function useRoute(): string[] {
  const get = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [r, setR] = useState(get);
  useEffect(() => {
    const f = () => {
      setR(get());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return r;
}
export const go = (path: string) => (location.hash = path);

// ---------- misc ----------

export function useNow(ms = 20_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const t = setInterval(tick, ms);
    addEventListener("focus", tick);
    return () => (clearInterval(t), removeEventListener("focus", tick));
  }, [ms]);
  return now;
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const at = (day: Day) => new Date(day + "T12:00:00Z");
export const fmtDay = (day: Day, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) => at(day).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
/** 0 = Monday. */
export const weekday = (day: Day) => (at(day).getUTCDay() + 6) % 7;

// The hub (apps.bohdanmoroz.com) can also show this app in an iframe next to its app sidebar.
// inHub is true there: use it for anything that should differ inside the hub.
export const HUB_URL = "https://apps.bohdanmoroz.com";
export const inHub = window.self !== window.top;

// ---------- push on this device ----------

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// Registered up front: iOS only shows the permission prompt if subscribing happens right inside the tap.
let registration: ServiceWorkerRegistration | undefined;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then((r) => (registration = r), () => {});

const keyBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function deviceSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported) return null;
  const r = registration ?? (await navigator.serviceWorker.getRegistration());
  return (await r?.pushManager.getSubscription()) ?? null;
}

export async function subscribeDevice(publicKey: string): Promise<PushSubscriptionJSON> {
  const r = registration ?? (await navigator.serviceWorker.ready);
  const sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  return sub.toJSON();
}

/** The number on the home screen icon: habits still open today. */
export function setBadge(n: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {});
}
