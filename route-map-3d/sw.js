const CACHE = "route-map-3d-ad19e10440";
const FILES = ["./", "app.js", "core.js", "geo.js", "help.html", "hub/menu.css", "hub/menu.js", "hub/palette-slate.css", "hub/scrollbar.css", "hub/scrollbar.js", "hub/styles.css", "hub/theme.css", "hub/theme.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg", "index.html", "layer.js", "manifest.webmanifest", "mvt.js", "speed-cameras.json", "styles.css", "vendor/maplibre-gl/maplibre-gl.css", "vendor/maplibre-gl/maplibre-gl.js", "vendor/qrcode.js", "vendor/three-LICENSE.txt", "vendor/three.core.js", "vendor/three.module.js"];

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    // 只處理自己網站的檔案；地圖圖磚、查詢服務等外部請求與 /api/（Function，要即時）交給瀏覽器。
    const url = new URL(event.request.url);
    if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
        return;
    }
    event.respondWith(
        caches.match(event.request, { ignoreSearch: true }).then((cached) => {
            const network = fetch(event.request).then((response) => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE).then((cache) => cache.put(event.request, copy));
                }
                return response;
            }).catch(() => cached);
            return cached || network;
        })
    );
});
