// Service worker: la app abre sin conexión y muestra los últimos datos guardados.
// Los cambios hechos sin conexión los guarda la propia app (lib/offline.js) y los envía al volver la red.
const VERSION = 'cio-v3';
const API = `${VERSION}-api`;
const SHELL = ['/', '/manifest.webmanifest', '/icono.svg', '/tema.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== API).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const sinConexion = () => new Response(JSON.stringify({ error: 'Sin conexión y sin datos guardados para esta pantalla.' }),
  { status: 503, headers: { 'Content-Type': 'application/json', 'X-Sin-Conexion': '1' } });

/** Red primero; si no hay red o tarda demasiado (cobertura mala), la última copia guardada */
function redOCopia(req) {
  return new Promise((resolve) => {
    let hecho = false;
    const copia = () => caches.open(API).then((c) => c.match(req));
    const t = setTimeout(async () => { const r = await copia(); if (r && !hecho) { hecho = true; resolve(r); } }, 6000);
    fetch(req).then((res) => {
      if (res.ok && (res.headers.get('content-type') || '').includes('json')) { const c2 = res.clone(); caches.open(API).then((c) => c.put(req, c2)); }
      clearTimeout(t); if (!hecho) { hecho = true; resolve(res); }
    }).catch(async () => {
      clearTimeout(t); if (hecho) return;
      const r = await copia(); hecho = true; resolve(r || sinConexion());
    });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Archivos binarios (fotos, planos) y PDFs: siempre red
  if (url.pathname.startsWith('/api/archivos/') || url.pathname.startsWith('/api/pendiente/pdf') || url.pathname.startsWith('/api/auth/logout')) return;
  if (url.pathname.startsWith('/api/')) { e.respondWith(redOCopia(req)); return; }
  if (url.pathname.startsWith('/assets/') || url.pathname === '/municipios.json') {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  // Navegación: red primero, si no, la app guardada
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('/', copy)); return res; }).catch(() => caches.match('/')));
  }
});
