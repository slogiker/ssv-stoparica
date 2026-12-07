// Keep this URL for browsers that still have the old PWA worker registered.
// This replacement does not intercept requests or reload active timers.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => /^ssv-v\d+$/.test(key)).map(key => caches.delete(key)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
