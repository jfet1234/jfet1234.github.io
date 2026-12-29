const CACHE = "transit-timetable-625f8cd424";
const FILES = ["./", "app.js", "core.js", "help.html", "hub/datefield.css", "hub/datefield.js", "hub/menu.css", "hub/menu.js", "hub/scrollbar.css", "hub/scrollbar.js", "hub/styles.css", "hub/theme.css", "hub/theme.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "metro-data.js", "styles.css", "tra-data.js", "version.js", "views/cards.js", "views/common.js", "views/dashboard.js", "views/glance.js", "views/ticket.js", "views/timeline.js"];

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key.startsWith("transit-timetable-") && key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    // 只處理自己網站的檔案；地圖圖磚、查詢服務等外部請求與 /api/（Function，要即時）交給瀏覽器。
    const url = new URL(event.request.url);
    if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/transit-data/")) {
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
