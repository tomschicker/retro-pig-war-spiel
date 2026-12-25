// Offline-Speicher: Nach dem ersten Laden startet das Spiel ohne Internet.
// VERSION setzt tools/build_pages.sh; jede neue Fassung ersetzt die alte ganz.
const VERSION = 'rpw-8a00d606f0fe', FILES = ["./", "config.json", "manifest.webmanifest", "peer_host.js", "lib/peerjs.min.js", "index.js", "index.wasm.gz", "index.pck.gz", "index.audio.worklet.js", "index.audio.position.worklet.js", "index.png", "index.icon.png", "index.apple-touch-icon.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rpw-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Startseite zuerst frisch holen, damit neue Fassungen ankommen; alles andere aus dem Speicher.
  const fresh = e.request.mode === 'navigate' || url.pathname.endsWith('/config.json');
  const cached = () => caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true }));
  e.respondWith(fresh ? fetch(e.request).then(r => (r.ok ? r : cached().then(c => c ?? r))).catch(() => cached().then(r => r ?? Response.error())) : cached().then(r => r ?? fetch(e.request)));
});
