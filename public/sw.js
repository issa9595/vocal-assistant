/* Service worker de Lumia : affiche les rappels et ouvre la bonne page quand on les touche. */
// Prend tout de suite la main sur les onglets déjà ouverts : sinon, toucher le premier rappel n'y change pas de page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let m = { title: "Lumia", body: "", url: "/app" };
  try { m = { ...m, ...e.data.json() }; } catch { /* message vide ou illisible : on garde le texte par défaut */ }
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon: "/icone-192.png", badge: "/icone-192.png", data: { url: m.url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/app", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
    for (const f of fenetres) if (f.url.startsWith(self.location.origin) && "focus" in f) { f.navigate(url); return f.focus(); }
    return self.clients.openWindow(url);
  }));
});
