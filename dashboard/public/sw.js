// Shows notifications and opens the right page when you click one.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

self.addEventListener("message", (event) => {
  const { title, body, url, tag } = event.data;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag, // two open tabs still give you only one notification
      data: url,
      icon: "/notification-icon.png",
      badge: "/notification-badge.png",
    }),
  );
});

async function openPage(url) {
  const [tab] = await self.clients.matchAll({ type: "window" });
  if (!tab) return self.clients.openWindow(url);
  await tab.focus().catch(() => {}); // open the page even if it can't
  return tab.navigate(url);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openPage(event.notification.data));
});
