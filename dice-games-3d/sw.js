const CACHE = "dice-games-3d-7e2db0693e";
const FILES = ["./", "app.js", "assets/bowl.png", "assets/cup.png", "assets/die-1.png", "assets/die-2.png", "assets/die-3.png", "assets/die-4.png", "assets/die-5.png", "assets/die-6.png", "assets/table.jpg", "dice3d.js", "help.html", "hub/scrollbar.css", "hub/scrollbar.js", "hub/styles.css", "hub/theme.css", "hub/theme.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "shared/dice-games/core.js", "shared/dice-games/games.js", "styles.css", "vendor/RoundedBoxGeometry.js", "vendor/cannon-es-LICENSE.txt", "vendor/cannon-es.js", "vendor/three-LICENSE.txt", "vendor/three.core.js", "vendor/three.module.js"];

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
