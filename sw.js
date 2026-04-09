const CACHE = 'relpad-v33';
const SOUNDFONT_CACHE = 'relpad-soundfonts';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/chords.js',
  './js/synth.js',
  './js/keyboard.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE && k !== SOUNDFONT_CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = e.request.url;
  
  // 音源ファイルのキャッシュ（外部ドメイン）
  if (url.includes('gleitz.github.io')) {
    e.respondWith(
      caches.open(SOUNDFONT_CACHE).then(cache => {
        return cache.match(e.request).then(res => {
          return res || fetch(e.request).then(netRes => {
            cache.put(e.request, netRes.clone());
            return netRes;
          });
        });
      })
    );
  } else {
    // ローカルアセットのキャッシュ
    e.respondWith(
      caches.match(e.request).then(cached => cached || fetch(e.request))
    );
  }
});
