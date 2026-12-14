self.addEventListener("push", (event) => {
  let payload = {
    title: "New update from Sujan Kumar Roy",
    body: "Open to read the latest update.",
    url: "/updates",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          payload.title = parsed.title.trim();
        }
        if (typeof parsed.body === "string" && parsed.body.trim()) {
          payload.body = parsed.body.trim();
        }
        if (typeof parsed.url === "string" && parsed.url.startsWith("/")) {
          payload.url = parsed.url;
        }
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/sujan-roy-512x512.png",
      badge: "/favicon-32x32.png",
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/updates";
  const targetUrl = rawUrl.startsWith("/") ? rawUrl : "/updates";

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ("focus" in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
