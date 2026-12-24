// Tasker service worker: shows push notifications and opens the app on click. No offline caching (the UI must stay current).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});   // network only
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Tasker', {
    body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag, renotify: Boolean(d.tag && !d.silent), silent: Boolean(d.silent),
    requireInteraction: Boolean(d.stay), ...(d.silent ? {} : { vibrate: d.stay ? [200, 100, 200, 100, 400] : [120] }), actions: d.actions || [], data: { url: d.url || '/', ring: d.ring },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const { url = '/', ring } = e.notification.data || {};
  if (e.action && ring) {   // answered on the notification: the app stays closed
    const send = () => fetch('/ring', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: ring, action: e.action, minutes: 10 }) });
    e.waitUntil(send().catch(() => new Promise(r => setTimeout(r, 3000)).then(send)).then(r => { if (!r.ok) throw 0; }).catch(() => self.clients.openWindow(url)));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => new URL(x.url).origin === self.location.origin);
    return c ? c.focus() : self.clients.openWindow(url);   // an open page keeps what is typed in it; it asks for open alarms by itself
  }));
});
