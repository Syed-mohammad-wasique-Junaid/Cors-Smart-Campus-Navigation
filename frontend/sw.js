// Network first; the saved copy is used only when the network fails.
const CACHE = "wayfinder-v2";
const SHELL = ["/", "/accuracy.html", "/css/nav.css", "/css/theme.css", "/css/accuracy.css",
  "/vendor/leaflet.css", "/vendor/leaflet.js", "/js/accuracy.js", "/js/offline.js", "/js/extras.js", "/js/greeter.js", "/js/api.js", "/js/navApp.js",
  "/js/leafletCampusMap.js", "/js/mapRenderer.js", "/js/positioningClient.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  const isRoute = request.method === "POST" && url.pathname === "/api/navigation/route";
  if (request.method !== "GET" && !isRoute) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Routes are saved per request body.
    const key = isRoute ? `/api/navigation/route?body=${encodeURIComponent(await request.clone().text())}` : request;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
