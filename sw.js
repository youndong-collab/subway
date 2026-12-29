// 알림 받기. iOS 18.4 부터는 아이폰이 직접 띄우므로 이 부분은 그 전 기기와 다른 브라우저에서 쓰인다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json().notification ?? {}; } catch { /* 내용이 없어도 알림은 꼭 띄워야 한다 */ }
  e.waitUntil(self.registration.showNotification(n.title ?? '지하철 알림', { body: n.body ?? '', icon: 'icon-192.png', lang: 'ko' }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = open.find((c) => c.url.startsWith(self.registration.scope));
    return mine ? mine.focus() : self.clients.openWindow('./');
  })());
});
