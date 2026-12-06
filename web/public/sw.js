// Only here for push. On iOS 18.4+ the system shows reminders by itself (Declarative Web Push);
// older systems and other browsers hand the same message to this worker, which must show it every time.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let n = {};
  try {
    n = e.data.json().notification ?? {};
  } catch {}
  const badge = Number(n.app_badge);
  const jobs = [self.registration.showNotification(n.title || "Cinder", { body: n.body || "", data: { url: n.navigate || "/" } })];
  if (Number.isFinite(badge) && navigator.setAppBadge) jobs.push((badge ? navigator.setAppBadge(badge) : navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window" }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow(e.notification.data?.url || "/"))),
  );
});
