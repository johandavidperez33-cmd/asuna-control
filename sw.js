// Service worker de Asuna Control: trae siempre lo último de la red; si no hay internet, usa lo guardado.
const CACHE = 'asuna-control-v24';
self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Solo guardamos en caché la propia app (no las llamadas a la API del bot)
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.searchParams.has('comprobar')) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(20000) })
      .then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request))
  );
});
