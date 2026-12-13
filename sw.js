// THE LAST BREATH is a PC game now (Windows app). This replaces the old offline worker of the browser version:
// it deletes the old offline copy, removes itself and reloads open pages, so nobody gets stuck on an old version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
