const CACHE = "spot-diff-3267793209";
const FILES = ["./", "app.js", "assets/puzzles/breakfast-shop-a.jpg", "assets/puzzles/breakfast-shop-b.jpg", "assets/puzzles/campground-a.jpg", "assets/puzzles/campground-b.jpg", "assets/puzzles/classroom-a.jpg", "assets/puzzles/classroom-b.jpg", "assets/puzzles/index.js", "assets/puzzles/kitchen-a.jpg", "assets/puzzles/kitchen-b.jpg", "assets/puzzles/lunar-new-year-living-room-a.jpg", "assets/puzzles/lunar-new-year-living-room-b.jpg", "assets/puzzles/night-market-a.jpg", "assets/puzzles/night-market-b.jpg", "assets/puzzles/seaside-a.jpg", "assets/puzzles/seaside-b.jpg", "assets/puzzles/temple-entrance-a.jpg", "assets/puzzles/temple-entrance-b.jpg", "bank.js", "core.js", "help.html", "hub/scrollbar.css", "hub/scrollbar.js", "hub/styles.css", "hub/theme.css", "hub/theme.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "marks.js", "styles.css"];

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
