// The build fills in these two values. Only the program is cached here, never financial data.
const CACHE = __CACHE__
const FILES = __FILES__

const START = './'
const scriptIn = (page) => page.match(/assets\/index-[\w-]+\.js/)?.[0]

/** True when an installed copy has a start page whose program file it does not hold, so it cannot open. */
async function broken(name) {
  const cache = await caches.open(name)
  const script = scriptIn((await (await cache.match(START))?.text()) ?? '')
  return !script || !(await cache.match(script))
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('wealth-') && k !== CACHE)
    // Ask the server for every file. The browser may still hold the last version's start page.
    await (await caches.open(CACHE)).addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))
    if (await broken(CACHE)) {
      await caches.delete(CACHE)
      throw new Error('The new version is not fully published yet.')
    }
    // Nobody can press Update in a copy that does not open, so replace it straight away.
    if (old.length && (await Promise.all(old.map(broken))).every(Boolean)) await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('wealth-') && k !== CACHE)
    const repair = old.length > 0 && (await Promise.all(old.map(broken))).every(Boolean)
    await Promise.all(old.map((k) => caches.delete(k)))
    await self.clients.claim()
    if (repair) for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {})
  })())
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
