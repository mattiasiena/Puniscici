// Tiene il gioco sul telefono. Prima la rete, poi la copia: così gli aggiornamenti arrivano da soli.
const C = 'puniscimi-21';
const F = ['./', 'index.html', 'style.css', 'carte.js', 'app.js', 'manifest.webmanifest', 'favicon.ico', 'fonts/bowlby.woff2', 'fonts/rubik.woff2', 'icone/icona-180.png', 'icone/icona-192.png', 'icone/icona-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('puniscimi-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});
