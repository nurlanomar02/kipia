// КИПиА: офлайн-кэш. При обновлении справочника увеличьте номер версии.
const CACHE = "kipia-v6";
const CORE = ["./", "./index.html", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png", "./equipment.js", "./qr-pilot.js", "./labels.html", "./vendor/qrcode.js"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  // Чужие сайты (Supabase и т.п.) — напрямую в сеть, без кэша. Кэшируем только свои файлы и шрифты.
  const host = new URL(req.url).host;
  if (host !== location.host && !/fonts\.(googleapis|gstatic)\.com$/.test(host)) return;
  // Страница: сначала сеть (чтобы получать обновления), без сети — из кэша
  if (req.mode === "navigate") {
    const isLabels = new URL(req.url).pathname.endsWith("/labels.html");
    const slot = isLabels ? "./labels.html" : "./index.html";
    e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(slot, copy)); } return r; })
      .catch(() => caches.match(slot)));
    return;
  }
  // Остальное (иконки, шрифты): из кэша, в фоне обновить
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});