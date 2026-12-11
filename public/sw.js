// Service worker do RA Documentos web: deixa o app abrir rápido e funcionar como app na Tela de Início.
// Nunca guarda nada da API (/api): os dados dos clientes não ficam em cache.
const CACHE = 'ra-documentos-web-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/')) return;

  // Arquivos com hash no nome: do cache, se já tiver
  if (url.pathname.startsWith('/app/assets/')) {
    e.respondWith(
      caches.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
        if (resp.ok) { const copia = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return resp;
      })),
    );
    return;
  }

  // Página e demais arquivos: sempre a versão nova; o cache só vale sem internet
  e.respondWith(
    fetch(e.request).then((resp) => {
      if (resp.ok) { const copia = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
      return resp;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('/app/'))),
  );
});
