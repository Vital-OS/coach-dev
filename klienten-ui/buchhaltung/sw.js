// App-Shell-Cache: statische Dateien werden gecacht, damit die PWA offline
// startet. API-Pfade (/api/…) nie cachen.

const CACHE_VERSION = 'buchhaltung-v4-coach'
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './db.js',
  './categories.js',
  './sync.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached
      return fetch(event.request).then(res => {
        const copy = res.clone()
        caches.open(CACHE_VERSION).then(cache => cache.put(event.request, copy))
        return res
      }).catch(() => cached)
    })
  )
})
