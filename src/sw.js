// The build fills in these two values. Only the program is cached here, never financial data.
const CACHE = __CACHE__
const FILES = __FILES__

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('wealth-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// A new version waits until the person presses Update, so a backup can be made first.
self.addEventListener('message', (event) => {
  if (event.data === 'activate') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.endsWith('/config.json')) {
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          const copy = r.clone()
          if (r.ok) event.waitUntil(caches.open(CACHE).then((c) => c.put('config.json', copy)))
          return r
        })
        .catch(() => caches.match('config.json')),
    )
    return
  }
  const wanted = event.request.mode === 'navigate' ? './' : event.request
  event.respondWith(caches.match(wanted, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(event.request)))
})
