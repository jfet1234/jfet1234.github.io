/*
 * 路線 3D 地圖：真的地圖（OpenFreeMap，可以拖、轉、縮放，有 3D 建物）上，把路口的高架、匝道畫成立體，
 * 一台車沿著路線開過每個要注意的路口，可以連續播：開完一個就飛到下一個。
 * 起終點 → 路線服務（Valhalla，失敗改 OSRM）→ core.js 挑路口 → 抓那一帶的向量圖塊（mvt.js 解成道路）
 * → geo.js 算高度 → layer.js 畫在地圖裡。道路資料和地圖同一個來源，不用 Overpass。
 * 常用地點、常用路線、路口筆記、傳到手機、Google 導航是從「路口預習」（D-147，2026-12-09 移除）搬來的。
 * 資料存在 localStorage 的 route_map_3d_v1；第一次開啟時帶入舊的 route_preview_v1（只讀，不刪）。
 */
import { createRoadLayer } from "./layer.js";

const C = window.RoutePreviewCore;
const G = window.Route3DGeo;
const T = window.RouteMapTiles;
const STORE_KEY = "route_map_3d_v1";
const LEGACY_KEY = "route_preview_v1";
const PHONE_BASE = "https://jfet1234.github.io/route-map-3d/";
const STANDALONE = document.documentElement.hasAttribute("data-standalone");
const VALHALLA = "https://valhalla1.openstreetmap.de/route";
const TRACE = "https://valhalla1.openstreetmap.de/trace_attributes";
const OSRM = "https://router.project-osrm.org/route/v1/driving";
const PHOTON = "https://photon.komoot.io/api/";
const NOMINATIM = "https://nominatim.openstreetmap.org";
const OFM_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const OFM_TILEJSON = "https://tiles.openfreemap.org/planet";
const PHOTO = "https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}";
const EMAP = "https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}";
const WIDE = window.matchMedia("(min-width: 980px)");

const $ = (selector) => document.querySelector(selector);
const state = load();
const trip = { origin: null, destination: null, vias: [], alt: 0 };
const routeCache = new Map();
const tileCache = new Map();
let result = null;
let selected = -1;
let planId = 0;
let loadId = 0;
let lastNominatim = 0;
let suggest = { field: null, items: [], active: -1, timer: 0, seq: 0, note: "" };
let map = null;
let mapReady = false;
let baseStyle = "ofm";
let roads = null;
let sceneInfo = null;
let tileUrl = "";
let junctionMarkers = [];
let pinMarkers = [];
let noteCard = null;
let pickAt = 0;            // 上次在地圖上叫出「設為終點」選單的時間（右鍵與長按可能同時觸發）
let speedScene = null;      // 這一幕的速限與測速照相（車道導航外觀）：{ dTurn, sTurn, cams, limitAt, cameras }
let cameraItems = null;     // speed-cameras.json 讀進來的 Promise
const speedCache = new Map();
let tripOpen = true;        // 起終點卡展開；規劃好路線就收成一行（D-151 補充）

// ---------- 儲存 ----------

// 用 function 宣告：load() 在檔案開頭就會呼叫。
function okPoint(p) {
    return Boolean(p) && Number.isFinite(p.lat) && Number.isFinite(p.lon);
}

function okRoute(r) {
    return Boolean(r) && okPoint(r.origin) && okPoint(r.destination);
}

function okNote(n) {
    return okPoint(n) && Number.isFinite(n.heading);
}

function load() {
    const fallback = { last: null, filter: "mid", view: "chase", speed: 1, ground: "map", auto: true, immersive: false, immLook: "lane", places: [], routes: [], notes: [], imported: true };
    try {
        const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
        const next = {
            last: saved.last && okRoute(saved.last) ? saved.last : null,
            filter: ["mid", "all"].includes(saved.filter) ? saved.filter : "mid",
            view: saved.view === "free" ? "free" : "chase",
            speed: [0.5, 1, 2].includes(saved.speed) ? saved.speed : 1,
            ground: saved.ground === "photo" ? "photo" : "map",
            auto: saved.auto !== false,
            immersive: saved.immersive === true,
            immLook: saved.immLook === "glow" ? "glow" : "lane",
            places: Array.isArray(saved.places) ? saved.places.filter(okPoint).slice(0, 30) : [],
            routes: Array.isArray(saved.routes) ? saved.routes.filter(okRoute).slice(0, 50) : [],
            notes: Array.isArray(saved.notes) ? saved.notes.filter(okNote) : [],
            imported: Boolean(saved.imported)
        };
        if (!next.imported) importLegacy(next);
        return next;
    } catch (error) {
        return fallback;
    }
}

// 第一次開啟：把「路口預習」存的常用地點、常用路線、筆記、上次路線帶進來（舊資料留著不刪）。
function importLegacy(next) {
    next.imported = true;
    try {
        const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || "null");
        if (!old) return;
        const near = (a, b) => C.distance([a.lon, a.lat], [b.lon, b.lat]) < 30;
        (Array.isArray(old.places) ? old.places.filter(okPoint) : []).forEach((p) => {
            if (!next.places.some((q) => near(p, q))) next.places.push(plainPoint(p));
        });
        (Array.isArray(old.routes) ? old.routes.filter(okRoute) : []).forEach((r) => {
            if (!next.routes.some((q) => near(r.origin, q.origin) && near(r.destination, q.destination))) next.routes.push(r);
        });
        (Array.isArray(old.notes) ? old.notes.filter(okNote) : []).forEach((n) => {
            if (!next.notes.some((q) => C.distance([q.lon, q.lat], [n.lon, n.lat]) < 40 && Math.abs(C.turnAngle(q.heading, n.heading)) < 45)) next.notes.push(n);
        });
        if (!next.last && old.last && okRoute(old.last)) next.last = old.last;
    } catch (error) {
        // 舊資料讀不懂就略過。
    }
}

function save() {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (error) {
        // 無痕模式或空間滿了：不影響使用。
    }
}

function plainPoint(p) {
    return p ? { name: p.name || "", lat: p.lat, lon: p.lon } : null;
}

function tripCopy() {
    return { origin: plainPoint(trip.origin), destination: plainPoint(trip.destination), vias: trip.vias.map(plainPoint), alt: trip.alt };
}

// ---------- 小工具 ----------

function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}

async function fetchJson(url, ms, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        const response = await fetch(url, Object.assign({ signal: controller.signal }, init || {}));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

let toastTimer = 0;
function toast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.hidden = true;
    }, 2600);
}

function hint(text, tone) {
    const el = $("#trip-hint");
    el.textContent = text || "";
    el.dataset.tone = tone || "";
}

function typing(target) {
    return target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && target.type !== "range");
}

function pointLabel(p) {
    return `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
}

// ---------- 地點搜尋 ----------

async function nominatimWait() {
    const wait = lastNominatim + 1100 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastNominatim = Date.now();
}

async function searchPhoton(text) {
    const url = `${PHOTON}?q=${encodeURIComponent(text)}&limit=6&bbox=119.3,21.8,122.1,25.4&lat=24.8&lon=121.0`;
    const json = await fetchJson(url, 8000);
    return (json.features || []).map((f) => {
        const p = f.properties || {};
        const street = [p.street, p.housenumber ? `${p.housenumber}號` : ""].join("");
        const name = p.name || street || p.city || "";
        const sub = [p.city || p.county || p.state, p.district || p.locality, p.name ? street : ""].filter(Boolean).join(" ");
        return { name, sub, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
    }).filter((r) => r.name);
}

async function searchNominatim(text) {
    await nominatimWait();
    const url = `${NOMINATIM}/search?format=jsonv2&countrycodes=tw&limit=6&accept-language=zh-TW&q=${encodeURIComponent(text)}`;
    const json = await fetchJson(url, 10000);
    return (json || []).map((r) => {
        const parts = String(r.display_name || "").split(",").map((s) => s.trim());
        return { name: r.name || parts[0], sub: parts.slice(1, 4).reverse().join(" "), lat: Number(r.lat), lon: Number(r.lon) };
    }).filter((r) => r.name && Number.isFinite(r.lat));
}

// 地圖上點的位置換成名稱：先找地名或路名門牌，查不到就用座標。
async function reverseName(lat, lon) {
    try {
        await nominatimWait();
        const r = await fetchJson(`${NOMINATIM}/reverse?format=jsonv2&zoom=18&accept-language=zh-TW&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, 8000);
        const a = (r && r.address) || {};
        const street = a.road ? `${a.road}${a.house_number ? `${a.house_number}號` : ""}` : "";
        const name = (r && r.name) || street || String((r && r.display_name) || "").split(",")[0].trim();
        if (name) return name;
    } catch (error) {
        // 沒網路或服務沒回應：用座標。
    }
    return pointLabel({ lat, lon });
}

const NOT_FOUND = "找不到這個地方。可以換個寫法、只寫路名，或在 Google 地圖找到後把網址貼進來；也可以在地圖上按右鍵（手機長按）設定。";

async function photonSafe(q) {
    try {
        return await searchPhoton(q);
    } catch (error) {
        return [];
    }
}

// 回傳 { items, approx（退一步找到時用的字）, message（找不到時的說明） }。
async function search(text) {
    const raw = text.trim();
    if (!raw) return { items: [] };
    const g = C.googleMapsInfo(raw);
    if (g && g.short) return { items: [], message: "這是手機分享的短網址，網頁讀不到位置。請在瀏覽器打開它，等網址變成很長的 google.com/maps/… 再複製貼上；或在 Google 地圖對著地點按右鍵，點最上面的座標複製。" };
    if (g && g.point) return { items: [{ name: g.name || pointLabel(g.point), sub: "Google 地圖網址", lat: g.point.lat, lon: g.point.lon }] };
    const coords = g ? null : C.parseLocation(raw);
    if (coords) return { items: [{ name: pointLabel(coords), sub: "座標", lat: coords.lat, lon: coords.lon }] };
    // Google 搜尋結果的網址沒有地點位置：用網址裡的名稱找。
    const q = g ? g.name : raw;
    if (!q) return { items: [], message: "這個 Google 地圖網址裡沒有地點。請在 Google 地圖點開那個地點，再複製網址。" };
    const mine = state.places.filter((p) => p.name.includes(q)).map((p) => Object.assign({ sub: "常用地點", mine: true }, p));
    let found = await photonSafe(q);
    if (!found.length) {
        try {
            found = await searchNominatim(q);
            if (!found.length && /\d+\s*號/.test(q)) found = await searchNominatim(q.replace(/\d+(之\d+)?\s*號.*$/, ""));
        } catch (error) {
            found = [];
        }
    }
    // 還是找不到：去掉「服務中心」「大樓」這類尾巴、或縮短再找（只問 Photon，Nominatim 一秒只能問一次）。
    let approx = "";
    if (!found.length && !mine.length) {
        for (const alt of C.searchFallbacks(q)) {
            found = await photonSafe(alt);
            if (found.length) {
                approx = alt;
                break;
            }
        }
    }
    return { items: mine.concat(found).slice(0, 8), approx, query: q };
}

function fieldInput(field) {
    return field === "origin" ? $("#origin-input") : $("#dest-input");
}

function closeSuggest() {
    suggest.field = null;
    suggest.note = "";
    suggest.items = [];
    suggest.active = -1;
    $("#suggest").hidden = true;
}

function renderSuggest(message) {
    const box = $("#suggest");
    if (!suggest.field) {
        box.hidden = true;
        return;
    }
    const input = fieldInput(suggest.field);
    const form = $("#trip-form");
    box.style.top = `${input.getBoundingClientRect().bottom - form.getBoundingClientRect().top + 4}px`;
    if (message) {
        box.innerHTML = `<p class="suggest-msg">${esc(message)}</p>`;
    } else {
        const note = suggest.note ? `<p class="suggest-note">${esc(suggest.note)}</p>` : "";
        box.innerHTML = note + suggest.items.map((item, i) => `<button type="button" role="option" class="suggest-item${i === suggest.active ? " is-active" : ""}" aria-selected="${i === suggest.active}" data-i="${i}">
            <span class="s-name">${item.mine ? "★ " : ""}${esc(item.name)}</span><span class="s-sub">${esc(item.sub || "")}</span></button>`).join("");
    }
    box.hidden = false;
}

async function runSearch(field, text) {
    const seq = ++suggest.seq;
    suggest.field = field;
    renderSuggest("搜尋中…");
    const res = await search(text);
    if (seq !== suggest.seq || suggest.field !== field) return null;
    const items = res.items;
    suggest.items = items;
    suggest.active = items.length ? 0 : -1;
    suggest.note = res.approx ? `找不到「${res.query}」，以下是「${res.approx}」的結果：` : "";
    renderSuggest(items.length ? "" : res.message || NOT_FOUND);
    return items;
}

function choosePlace(field, item) {
    trip[field] = { name: item.name, lat: item.lat, lon: item.lon, mine: Boolean(item.mine) };
    fieldInput(field).value = item.name;
    closeSuggest();
    renderFields();
    if (trip.origin && trip.destination) plan();
    else {
        const other = field === "origin" ? "destination" : "origin";
        if (!trip[other]) fieldInput(other).focus();
    }
}

// ---------- 路線 ----------

function tripKey() {
    return JSON.stringify([trip.origin, ...trip.vias, trip.destination].map((p) => [p.lat.toFixed(5), p.lon.toFixed(5)]));
}

async function routeValhalla() {
    const loc = (p, type) => ({ lat: p.lat, lon: p.lon, type });
    const body = {
        locations: [loc(trip.origin, "break"), ...trip.vias.map((v) => loc(v, "through")), loc(trip.destination, "break")],
        costing: "auto",
        format: "osrm",
        directions_options: { units: "kilometers" }
    };
    if (!trip.vias.length) body.alternates = 2;
    const json = await fetchJson(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(body))}`, 25000);
    if (json.code !== "Ok" || !Array.isArray(json.routes) || !json.routes.length) throw new Error(json.message || "Valhalla 沒有路線");
    return { routes: json.routes, source: "Valhalla" };
}

async function routeOsrm() {
    const coords = [trip.origin, ...trip.vias, trip.destination].map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
    const url = `${OSRM}/${coords}?steps=true&overview=full&geometries=polyline6&alternatives=${trip.vias.length ? "false" : "true"}`;
    const json = await fetchJson(url, 20000);
    if (json.code !== "Ok" || !Array.isArray(json.routes) || !json.routes.length) throw new Error(json.message || "OSRM 沒有路線");
    return { routes: json.routes, source: "OSRM" };
}

async function fetchRoutes() {
    const key = tripKey();
    if (routeCache.has(key)) return routeCache.get(key);
    let res;
    try {
        res = await routeValhalla();
    } catch (error) {
        res = await routeOsrm();
    }
    routeCache.set(key, res);
    return res;
}

// ---------- 速限與測速照相（車道導航外觀） ----------

// 警政署測速執法設置點：打包在工具裡（警政署網址不能跨網域讀），讀不到就當沒有。
function loadCameras() {
    if (!cameraItems) {
        cameraItems = fetchJson("speed-cameras.json", 15000)
            .then((json) => (Array.isArray(json.items) ? json.items : []))
            .catch(() => {
                cameraItems = null;
                return [];
            });
    }
    return cameraItems;
}

// 路線每一段的速限：Valhalla trace_attributes（沿路線走一遍、回傳每條路的速限；OpenStreetMap 有標的才有）。
async function traceLimits(route) {
    const body = {
        encoded_polyline: route.geometry,
        shape_match: "edge_walk",
        costing: "auto",
        filters: { attributes: ["edge.speed_limit", "edge.begin_shape_index", "edge.end_shape_index"], action: "include" }
    };
    const json = await fetchJson(TRACE, 25000, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return Array.isArray(json.edges) ? json.edges : null;
}

// 目前選的路線：{ coords, cum, limits（每段 km/h，拿不到是 null）, cams（路線上的照相點） }；每條路線只問一次。
function routeSpeed() {
    if (!result) return null;
    const alt = trip.alt;
    const key = `${tripKey()}|${alt}|${result.source}`;
    if (!speedCache.has(key)) {
        const route = result.routes[alt];
        const coords = result.analyses[alt].coords;
        const cum = C.cumulate(coords);
        const entry = {};
        entry.job = Promise.all([
            typeof route.geometry === "string" ? traceLimits(route).catch(() => null) : null,
            loadCameras()
        ]).then(([edges, items]) => {
            const limits = edges ? C.limitsFromTrace(edges, coords.length) : null;
            entry.value = { coords, cum, limits, cams: C.camerasOnRoute(coords, cum, items, 25, limits) };
            return entry.value;
        });
        speedCache.set(key, entry);
    }
    return speedCache.get(key);
}

// 路線距離對到這一幕的位置：路口在路線上的距離（路線服務每一步的距離加總附近，找最近的點）＝ 這一幕的 sTurn。
function sceneSpeed(card, geo, info) {
    const steps = result.steps[trip.alt] || [];
    let hint = 0;
    for (let i = 0; i < card.index && i < steps.length; i += 1) hint += steps[i].distance || 0;
    const at = C.locateOnRoute(info.coords, info.cum, card.location, hint - 400, hint + 400);
    const dTurn = at ? at.d : hint;
    const toRoute = (s) => dTurn + (s - geo.sTurn);
    return {
        dTurn,
        sTurn: geo.sTurn,
        cams: info.cams,
        limitAt: info.limits ? (s) => C.valueAt(info.cum, info.limits, toRoute(s)) : null,
        cameras: info.cams.map((c) => ({ s: geo.sTurn + c.d - dTurn, limit: c.limit, section: c.section }))
            .filter((c) => c.s >= 0 && c.s <= geo.length)
    };
}

// 車道導航外觀才去問；資料晚到就補給場景（場景已經換掉就不給）。
function applySpeed() {
    if (!laneLook() || !sceneInfo || speedScene) return null;
    const entry = routeSpeed();
    if (!entry) return null;
    const scene = sceneInfo;
    if (entry.value) {
        speedScene = sceneSpeed(scene.card, scene.geo, entry.value);
        return speedScene;
    }
    entry.job.then((info) => {
        if (sceneInfo !== scene || !laneLook() || speedScene) return;
        speedScene = sceneSpeed(scene.card, scene.geo, info);
        roads.setSpeedInfo(speedScene);
    });
    return null;
}

async function plan() {
    if (!trip.origin || !trip.destination) return;
    const id = ++planId;
    closeSuggest();
    hint("規劃路線中…");
    document.body.classList.add("is-loading");
    let res;
    try {
        res = await fetchRoutes();
    } catch (error) {
        if (id !== planId) return;
        document.body.classList.remove("is-loading");
        hint("路線服務暫時連不上，請稍後再試（需要網路）。", "warn");
        return;
    }
    if (id !== planId) return;
    document.body.classList.remove("is-loading");
    result = {
        routes: res.routes,
        source: res.source,
        steps: res.routes.map((r) => C.flattenSteps(r)),
        analyses: res.routes.map((r) => C.analyze(r, { precision: 6 }))
    };
    trip.alt = Math.min(trip.alt || 0, result.routes.length - 1);
    hint(result.source === "OSRM" ? "主要的路線服務沒回應，這次用備用服務（沒有招牌方向資料）。" : "");
    state.last = tripCopy();
    save();
    history.replaceState(null, "", `#${C.encodeTrip(trip)}`);
    selected = -1;
    tripOpen = false;
    renderAll();
    drawRoutes();
    const first = visibleCards().find((c) => c.kind !== "depart" && c.kind !== "arrive");
    if (first) selectCard(first.index);
    else {
        status("這條路線沒有要特別注意的路口。想看每一個動作，在清單上面選「全部」。");
        overview();
    }
}

function current() {
    return result ? result.analyses[trip.alt] : null;
}

// ---------- 筆記 ----------

function noteOf(card) {
    return C.findNote(state.notes, card);
}

function starred(card) {
    const n = noteOf(card);
    return Boolean(n && n.star);
}

// 勾「我常轉錯」的路口不管篩選都列出。
function visibleCards() {
    const a = current();
    if (!a) return [];
    return C.pickCards(a.cards, state.filter, starred).filter((c) => c.kind !== "depart");
}

// ---------- 畫面：左欄 ----------

function renderFields() {
    $("#origin-input").value = trip.origin ? trip.origin.name : $("#origin-input").value;
    $("#dest-input").value = trip.destination ? trip.destination.name : $("#dest-input").value;
    $("#via-list").innerHTML = trip.vias.map((v, i) => `<li class="via">
        <span class="via-dot" aria-hidden="true">${i + 1}</span><span class="via-name">${esc(v.name)}</span>
        <button type="button" class="via-x" data-via="${i}" aria-label="移除經過點 ${i + 1}">×</button></li>`).join("");
    renderPlaces();
    renderTrip();
}

// 有路線、沒在改起終點時，起終點卡收成「起點 → 終點」一行。
function renderTrip() {
    const compact = Boolean(result) && !tripOpen;
    $('[data-card="trip"]').classList.toggle("is-compact", compact);
    $("#trip-summary").hidden = !compact;
    $("#trip-done").hidden = compact || !result;
    if (!compact) return;
    $("#ts-origin").textContent = trip.origin ? trip.origin.name : "";
    $("#ts-dest").textContent = trip.destination ? trip.destination.name : "";
    $("#ts-via").textContent = trip.vias.length ? `經過 ${trip.vias.length} 點` : "";
}

function setTripOpen(open) {
    tripOpen = open;
    if (!open) {
        // 打字會先清掉那一格（等選了地點才算數）：收起時沒選的換回目前路線的起終點。
        clearTimeout(suggest.timer);
        closeSuggest();
        const last = state.last || {};
        trip.origin = trip.origin || plainPoint(last.origin);
        trip.destination = trip.destination || plainPoint(last.destination);
    }
    // 收起時把打到一半沒選的字換回目前的起終點。
    renderFields();
    $("#trip-summary").setAttribute("aria-expanded", String(open));
    if (open) $("#dest-input").focus({ preventScroll: true });
    else $("#trip-summary").focus({ preventScroll: true });
}

function renderPlaces() {
    const box = $("#places");
    const chips = state.places.map((p, i) => `<button type="button" class="chip" data-place="${i}" aria-haspopup="menu">★ ${esc(p.name)}</button>`);
    const canSave = [trip.origin, trip.destination].filter(Boolean)
        .filter((p) => !p.mine && !state.places.some((s) => C.distance([s.lon, s.lat], [p.lon, p.lat]) < 30));
    if (canSave.length) chips.push('<button type="button" class="chip chip-add" id="add-place" aria-haspopup="menu">＋ 存成常用地點</button>');
    box.innerHTML = chips.join("");
    box.hidden = !chips.length;
}

function renderSaved() {
    const list = $("#saved-list");
    // 沒存過路線就不佔左欄的位置（路口清單要夠高）。
    $('[data-card="saved"]').hidden = !state.routes.length;
    if (!state.routes.length) {
        list.innerHTML = "";
        return;
    }
    list.innerHTML = state.routes.map((r, i) => `<li class="saved">
        <button type="button" class="saved-main" data-route="${i}"><span class="saved-name">${esc(r.name)}</span>
        <span class="saved-sub">${esc(r.origin.name)} → ${esc(r.destination.name)}${r.vias && r.vias.length ? `（經過 ${r.vias.length} 點）` : ""}</span></button>
        <button type="button" class="icon-btn saved-more" data-route-menu="${i}" aria-label="${esc(r.name)} 的更多動作" aria-haspopup="menu">⋯</button></li>`).join("");
}

function useTrip(t) {
    trip.origin = plainPoint(t.origin);
    trip.destination = plainPoint(t.destination);
    trip.vias = (t.vias || []).filter((v) => v && Number.isFinite(v.lat)).slice(0, 3).map((v, i) => Object.assign(plainPoint(v), { name: v.name || `經過點 ${i + 1}` }));
    trip.alt = Number.isInteger(t.alt) ? t.alt : 0;
    renderFields();
    plan();
}

function renderAll() {
    renderFields();
    renderRoutes();
    renderCards();
}

function renderRoutes() {
    syncImmersiveLayout();
    const card = $('[data-card="routes"]');
    const list = $('[data-card="list"]');
    if (!result) {
        card.hidden = true;
        list.hidden = true;
        return;
    }
    card.hidden = false;
    list.hidden = false;
    const letters = "ABC";
    $("#google-btn").href = C.googleUrl(trip);
    // 選中的那條完整顯示，其他路線縮成一排小按鈕（點了就換），讓路口清單有位置。
    const roadText = (r) => r.roads.join("、") || "一般道路";
    const a = result.analyses[trip.alt];
    const others = result.analyses.map((o, i) => i === trip.alt ? "" : `<button type="button" role="radio" class="route-mini" aria-checked="false" data-alt="${i}"
        title="${letters[i]}：${C.formatDuration(o.duration)}、${C.formatDistance(o.distance)}，經 ${esc(roadText(o))}；難 ${o.hard}、注意 ${o.mid}">
        <span class="ro-letter">${letters[i]}</span><span class="rm-time">${C.formatDuration(o.duration)}</span><span class="lv lv-hard">難 ${o.hard}</span></button>`).join("");
    $("#route-options").innerHTML = `<button type="button" role="radio" class="route-opt" aria-checked="true" data-alt="${trip.alt}">
        <span class="ro-letter">${letters[trip.alt]}</span>
        <span class="ro-main"><span class="ro-time">${C.formatDuration(a.duration)}</span><span class="ro-dist">${C.formatDistance(a.distance)}</span></span>
        <span class="ro-roads">經 ${esc(roadText(a))}</span>
        <span class="ro-count"><span class="lv lv-hard">難 ${a.hard}</span><span class="lv lv-mid">注意 ${a.mid}</span></span>
    </button>${others ? `<div class="route-others"><span class="ro-others-label">其他路線</span>${others}</div>` : ""}`;
}

const ARROWS = {
    straight: '<path d="M12 21V4"/><path d="m6.5 9.5 5.5-5.5 5.5 5.5"/>',
    right: '<path d="M7 21v-8a3 3 0 0 1 3-3h9"/><path d="m14.5 5.5 4.5 4.5-4.5 4.5"/>',
    left: '<path d="M17 21v-8a3 3 0 0 0-3-3H5"/><path d="M9.5 5.5 5 10l4.5 4.5"/>',
    "slight-right": '<path d="M8 21v-7l9-9"/><path d="M10.5 5H17v6.5"/>',
    "slight-left": '<path d="M16 21v-7L7 5"/><path d="M13.5 5H7v6.5"/>',
    "sharp-right": '<path d="M7 21V5l10 13"/><path d="M17 12v6h-6"/>',
    "sharp-left": '<path d="M17 21V5L7 18"/><path d="M7 12v6h6"/>',
    uturn: '<path d="M16 21V9a4 4 0 0 0-8 0v9"/><path d="m4.5 14.5 3.5 3.5 3.5-3.5"/>',
    "fork-right": '<path d="M12 21v-7"/><path class="ghost" d="M12 14 7 4"/><path d="m12 14 5-10"/><path d="M12.6 5.2 17 4l1.2 4.4"/>',
    "fork-left": '<path d="M12 21v-7"/><path class="ghost" d="m12 14 5-10"/><path d="M12 14 7 4"/><path d="M11.4 5.2 7 4 5.8 8.4"/>',
    roundabout: '<circle cx="12" cy="10" r="4"/><path d="M12 21v-7"/><path d="m15 7 4-4"/><path d="M15 3h4v4"/>',
    depart: '<circle cx="12" cy="18" r="2.5"/><path d="M12 15.5V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/>',
    arrive: '<path d="M12 21s-6-5.6-6-10a6 6 0 0 1 12 0c0 4.4-6 10-6 10Z"/><circle cx="12" cy="11" r="2.2"/>'
};

function arrowSvg(icon, cls) {
    return `<svg class="${cls || "arrow"}" viewBox="0 0 24 24" aria-hidden="true">${ARROWS[icon] || ARROWS.straight}</svg>`;
}

function renderCards() {
    const a = current();
    const list = $("#card-list");
    if (!a) {
        list.innerHTML = "";
        return;
    }
    document.querySelectorAll("#filter-seg [data-filter]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.filter === state.filter)));
    const cards = visibleCards();
    list.innerHTML = cards.map((card) => `<li>
        <button type="button" class="jc${card.index === selected ? " is-on" : ""}" data-step="${card.index}" data-level="${card.level}"${starred(card) ? " data-star" : ""} aria-current="${card.index === selected}">
            <span class="jc-no">${card.kind === "arrive" ? "終" : card.index}</span>
            ${arrowSvg(card.icon, "jc-arrow")}
            <span class="jc-body">
                ${card.approachText ? `<span class="jc-approach">${esc(card.approachText)}</span>` : ""}
                <span class="jc-title">${esc(card.title)}</span>
                ${noteOf(card) ? `<span class="jc-note">${starred(card) ? "★ 我常錯" : "📝 有筆記"}</span>` : ""}
            </span>
        </button>
    </li>`).join("");
    if (!cards.length) list.innerHTML = '<li class="empty">這條路線沒有要特別注意的路口。想看每一個動作，選上面的「全部」。</li>';
    const on = list.querySelector(".jc.is-on");
    if (on) on.scrollIntoView({ block: "nearest" });
}

// ---------- 地圖 ----------

function photoSource() {
    return { type: "raster", tiles: [PHOTO], tileSize: 256, maxzoom: 19, attribution: "空照：內政部國土測繪中心" };
}

// OpenFreeMap liberty：路名改中文、3D 建物半透明（免得擋住車子），加一層預設隱藏的空照。
function patchStyle(style) {
    const layers = [];
    let photoAt = -1;
    // 道路編號牌用 ref_length 比大小，沒有這個欄位時 MapLibre 會一直警告；補成 99（不畫）。
    style = JSON.parse(JSON.stringify(style).split('["get","ref_length"]').join('["coalesce",["get","ref_length"],99]'));
    style.layers.forEach((layer) => {
        const field = layer.layout && layer.layout["text-field"];
        // 只換寫了 name 的文字（編號牌的 ref 留著）。
        if (layer.type === "symbol" && field && JSON.stringify(field).includes("name")) {
            layer.layout["text-field"] = ["coalesce", ["get", "name:zh-Hant"], ["get", "name:zh-TW"], ["get", "name:zh"], ["get", "name"]];
        }
        // 國道編號牌：拉近看時沿路一直重複、蓋住路口，近看就不畫。
        if (/shield/.test(layer.id)) layer.maxzoom = 15.5;
        if (layer.type === "fill-extrusion") {
            layer.paint = Object.assign({}, layer.paint, { "fill-extrusion-opacity": 0.55 });
        }
        if (photoAt < 0 && (layer.type === "line" || layer.type === "fill-extrusion" || layer.type === "symbol") && layer.id !== "background") photoAt = layers.length;
        layers.push(layer);
    });
    style.sources.photo = photoSource();
    layers.splice(Math.max(1, photoAt), 0, { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } });
    style.layers = layers;
    return style;
}

// OpenFreeMap 連不上：國土測繪中心電子地圖（沒有 3D 建物）。
function fallbackStyle() {
    return {
        version: 8,
        sources: {
            emap: { type: "raster", tiles: [EMAP], tileSize: 256, maxzoom: 19, attribution: "底圖：內政部國土測繪中心" },
            photo: photoSource()
        },
        layers: [
            { id: "background", type: "background", paint: { "background-color": cssVar("--hub-r3-ground") } },
            { id: "emap", type: "raster", source: "emap" },
            { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } }
        ]
    };
}

function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

async function loadStyle() {
    try {
        const style = await fetchJson(OFM_STYLE, 12000);
        if (!style || !Array.isArray(style.layers)) throw new Error("樣式格式不對");
        baseStyle = "ofm";
        return patchStyle(style);
    } catch (error) {
        baseStyle = "emap";
        return fallbackStyle();
    }
}

async function initMap() {
    const maplibregl = window.maplibregl;
    const style = await loadStyle();
    map = new maplibregl.Map({
        container: "map",
        style,
        center: [120.97, 24.4],
        zoom: 6.8,
        maxPitch: 88,   // 高架底下低角度跟車要接近平視（layer.js）
        maxZoom: 22,
        canvasContextAttributes: { antialias: true },
        attributionControl: { compact: true, customAttribution: "路線 Valhalla" }
    });
    if (typeof map.setVerticalFieldOfView === "function") map.setVerticalFieldOfView(50);
    // 網路斷斷續續時圖塊會抓不到，MapLibre 預設每張都印錯誤；改成警告（3D 道路讀不到時畫面上另有提示）。
    map.on("error", (event) => {
        console.warn("地圖：", event.error && event.error.message ? event.error.message : event.error);
    });
    // liberty 的圖示表少幾個（例如 motorcycle_parking），補透明圖，免得一直警告。
    map.on("styleimagemissing", (event) => {
        if (!map.hasImage(event.id)) map.addImage(event.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    await new Promise((resolve) => map.once("load", resolve));
    map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "route-alt", type: "line", source: "routes", filter: ["!", ["get", "on"]], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": cssVar("--hub-rp-alt"), "line-width": 5, "line-opacity": 0.8 } });
    map.addLayer({ id: "route-halo", type: "line", source: "routes", filter: ["get", "on"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": cssVar("--hub-rp-halo"), "line-width": 9 } });
    map.addLayer({ id: "route-main", type: "line", source: "routes", filter: ["get", "on"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": cssVar("--hub-r3-route"), "line-width": 5 } });
    roads = createRoadLayer(map, { frame: onFrame, finished: onFinished });
    map.addLayer(roads.layer);
    // 使用者一碰地圖（按下、滾輪）就改成自由看：跟車每一格都會重設鏡頭，會把拖曳打斷，所以要在按下時就交出來。
    const takeOver = () => {
        if (state.view === "chase" && roads.loaded) setView("free");
    };
    map.getCanvasContainer().addEventListener("pointerdown", takeOver, true);
    map.getCanvasContainer().addEventListener("wheel", takeOver, { capture: true, passive: true });
    map.on("click", "route-alt", (event) => {
        const f = event.features && event.features[0];
        // 長按放開後地圖也會送一次點擊：剛叫出選單就不換路線。
        if (f && performance.now() - pickAt > 1000) chooseAlt(f.properties.alt);
    });
    // 右鍵（手機長按）叫出「設為終點／起點、加經過點」。點一下仍是切成自由看。
    map.on("contextmenu", (event) => {
        if (event.originalEvent) event.originalEvent.preventDefault();
        openPick(event.point, event.lngLat);
    });
    bindLongPress(map.getCanvasContainer());
    // 點過地圖之後按 ← →，MapLibre 會平移地圖、這裡又換路口：攔下來只換路口。↑ ↓、＋－ 照舊給地圖。
    map.getContainer().addEventListener("keydown", (event) => {
        if (!result || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.code !== "ArrowLeft" && event.code !== "ArrowRight") return;
        event.stopPropagation();
        onKey(event);
    }, true);
    map.on("mouseenter", "route-alt", () => {
        map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "route-alt", () => {
        map.getCanvas().style.cursor = "";
    });
    // 拉遠看（全程、縮小）時收起分岔名牌，免得一堆字擠在一起。
    const far = () => $("#stage").classList.toggle("is-far", map.getZoom() < 14.5);
    map.on("zoom", far);
    far();
    mapReady = true;
    applyGround();
    applyLook();
    fitPadding();
    const resized = new ResizeObserver(fitPadding);
    resized.observe($("#controls"));
    resized.observe($("#hud"));
    window.addEventListener("resize", fitPadding);
}

// ---------- 在地圖上指定起終點 ----------

function bindLongPress(box) {
    let press = null;
    const cancel = () => {
        if (press) clearTimeout(press.timer);
        press = null;
    };
    box.addEventListener("pointerdown", (event) => {
        cancel();
        if (event.pointerType !== "touch" || !event.isPrimary) return;
        const r = box.getBoundingClientRect();
        const pt = { x: event.clientX - r.left, y: event.clientY - r.top };
        press = {
            x: event.clientX,
            y: event.clientY,
            timer: setTimeout(() => {
                press = null;
                openPick(pt, map.unproject([pt.x, pt.y]));
            }, 550)
        };
    });
    box.addEventListener("pointermove", (event) => {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
    });
    box.addEventListener("pointerup", cancel);
    box.addEventListener("pointercancel", cancel);
}

function openPick(point, lngLat) {
    if (!mapReady || performance.now() - pickAt < 700) return;
    pickAt = performance.now();
    const dot = $("#pick-dot");
    dot.style.left = `${point.x}px`;
    dot.style.top = `${point.y}px`;
    dot.hidden = false;
    const at = { lat: lngLat.lat, lon: lngLat.lng };
    const items = [
        { label: "設為終點", run: () => pickPlace("destination", at) },
        { label: "設為起點", run: () => pickPlace("origin", at) }
    ];
    if (trip.origin && trip.destination && trip.vias.length < 3) items.push({ label: "加經過點", run: () => pickPlace("via", at) });
    window.ToolsHubMenu.open(dot, items, { align: "start", label: "地圖上這個點", onClose: () => {
        dot.hidden = true;
    } });
}

async function pickPlace(field, at) {
    hint("查這個點的地址…");
    const p = Object.assign({ name: await reverseName(at.lat, at.lon) }, at);
    hint("");
    if (field !== "via") {
        choosePlace(field, p);
        return;
    }
    insertVia(p);
    renderFields();
    plan();
}

// 經過點插在繞最少路的位置（直線距離估算），不一定排在最後。
function insertVia(p) {
    const pts = [trip.origin, ...trip.vias, trip.destination];
    const d = (a, b) => C.distance([a.lon, a.lat], [b.lon, b.lat]);
    let best = 0;
    let cost = Infinity;
    for (let i = 0; i < pts.length - 1; i += 1) {
        const c = d(pts[i], p) + d(p, pts[i + 1]) - d(pts[i], pts[i + 1]);
        if (c < cost) {
            cost = c;
            best = i;
        }
    }
    trip.vias.splice(best, 0, p);
}

// 地圖中心避開下面的播放列：車子才不會被蓋住。
function fitPadding() {
    if (!mapReady) return;
    const stage = $("#stage").getBoundingClientRect();
    const bar = $("#controls");
    const bottom = bar.hidden ? 0 : Math.max(0, Math.round(stage.bottom - bar.getBoundingClientRect().top));
    // 車道導航外觀上方的深藍長條佔掉一塊：地圖上緣讓出來，畫面往下移，名牌才不會被蓋住。
    const hud = $("#hud");
    const top = laneLook() && !hud.hidden ? Math.round(hud.getBoundingClientRect().height) : 0;
    const now = map.getPadding();
    if (now.bottom !== bottom || now.top !== top) map.setPadding({ top, left: 0, right: 0, bottom });
    // 沉浸模式的抵達時間列放在播放列上面。
    $("#stage").style.setProperty("--bar-h", `${bottom}px`);
}

function drawRoutes() {
    if (!mapReady) return;
    const features = result ? result.analyses.map((a, i) => ({
        type: "Feature",
        properties: { alt: i, on: i === trip.alt },
        geometry: { type: "LineString", coordinates: a.coords }
    })) : [];
    // 選中的畫在最上面。
    features.sort((a, b) => Number(a.properties.on) - Number(b.properties.on));
    map.getSource("routes").setData({ type: "FeatureCollection", features });
    drawJunctions();
}

function drawJunctions() {
    junctionMarkers.forEach((m) => m.remove());
    junctionMarkers = [];
    pinMarkers.forEach((m) => m.remove());
    pinMarkers = [];
    if (!mapReady || !result) return;
    const maplibregl = window.maplibregl;
    visibleCards().forEach((card) => {
        if (card.kind === "arrive") return;
        const el = document.createElement("button");
        el.type = "button";
        el.className = `jpin${card.index === selected ? " is-on" : ""}`;
        el.dataset.level = card.level;
        if (starred(card)) el.dataset.star = "";
        el.dataset.step = String(card.index);
        el.textContent = String(card.index);
        el.setAttribute("aria-label", `路口 ${card.index}：${card.title}`);
        el.addEventListener("click", (event) => {
            event.stopPropagation();
            selectCard(card.index);
        });
        junctionMarkers.push(new maplibregl.Marker({ element: el }).setLngLat(card.location).addTo(map));
    });
    [["o", trip.origin], ["d", trip.destination]].forEach(([kind, p]) => {
        if (!p) return;
        const el = document.createElement("div");
        el.className = `pin pin-${kind}`;
        el.setAttribute("aria-hidden", "true");
        pinMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map));
    });
}

function overview() {
    const a = current();
    if (!mapReady || !a || !a.coords.length) return;
    if (roads) {
        roads.pause();
        setView("free", true);
    }
    let w = 180;
    let s = 90;
    let e = -180;
    let n = -90;
    a.coords.forEach(([lon, lat]) => {
        w = Math.min(w, lon);
        e = Math.max(e, lon);
        s = Math.min(s, lat);
        n = Math.max(n, lat);
    });
    map.fitBounds([[w, s], [e, n]], { padding: WIDE.matches ? 80 : 40, pitch: 0, bearing: 0, duration: 1200 });
}

function chooseAlt(i) {
    if (!result || i === trip.alt) return;
    trip.alt = i;
    state.last = tripCopy();
    save();
    history.replaceState(null, "", `#${C.encodeTrip(trip)}`);
    renderRoutes();
    renderCards();
    drawRoutes();
    const first = visibleCards().find((c) => c.kind !== "arrive");
    if (first) selectCard(first.index);
}

// ---------- 沉浸模式（D-151 補充）：夜間藍調地圖、發光路線、白色車，地圖全螢幕 ----------

const lookOriginal = new Map();   // 「圖層|屬性」→ 原本的值，關掉沉浸模式時改回去
let skyOriginal;
let lightOriginal;

function lookPaint(id, prop, value) {
    const key = `${id}|${prop}`;
    if (!lookOriginal.has(key)) lookOriginal.set(key, map.getPaintProperty(id, prop));
    map.setPaintProperty(id, prop, value);
}

// 依圖層種類與資料層上色（liberty 的圖層名稱見 README「沉浸模式」）。pre：藍調 --hub-r3i-、車道導航 --hub-r3l-（兩組變數名稱相同）。
function immersivePaint(layer, pre) {
    const v = (name) => cssVar(name.replace("--hub-r3i-", pre));
    const src = layer["source-layer"] || "";
    const id = layer.id;
    if (layer.type === "background") return { "background-color": v("--hub-r3i-ground") };
    if (layer.type === "raster") {
        if (id === "photo") return { "raster-brightness-max": 0.6, "raster-saturation": -0.3 };
        return { "raster-brightness-max": 0.45, "raster-saturation": -0.6 };
    }
    // 車道導航外觀：建物淡一點，路比較突出。
    if (layer.type === "fill-extrusion") return { "fill-extrusion-color": v("--hub-r3i-building"), "fill-extrusion-opacity": pre === "--hub-r3l-" ? 0.6 : 0.85 };
    if (layer.type === "fill") {
        if (src === "water") return { "fill-color": v("--hub-r3i-water") };
        if (src === "park" || /wood|grass|wetland/.test(id)) return { "fill-color": v("--hub-r3i-park"), "fill-outline-color": v("--hub-r3i-park") };
        if (src === "building") return { "fill-color": v("--hub-r3i-building-flat"), "fill-outline-color": v("--hub-r3i-building-flat") };
        if (src === "transportation") return null;
        return { "fill-color": v("--hub-r3i-landuse") };
    }
    if (layer.type === "line") {
        if (src === "waterway") return { "line-color": v("--hub-r3i-water") };
        if (src === "park") return { "line-color": v("--hub-r3i-park") };
        if (src === "boundary") return { "line-color": v("--hub-r3i-boundary") };
        if (src === "aeroway") return { "line-color": v("--hub-r3i-road") };
        if (src !== "transportation") return null;
        if (/casing/.test(id)) return { "line-color": v("--hub-r3i-road-casing") };
        if (/rail/.test(id)) return { "line-color": v("--hub-r3i-rail") };
        if (/motorway|trunk_primary/.test(id)) return { "line-color": v("--hub-r3i-road-major") };
        return { "line-color": v("--hub-r3i-road") };
    }
    if (layer.type === "symbol" && layer.layout && layer.layout["text-field"]) {
        return { "text-color": v(/poi|highway-name|waterway|water_name/.test(id) ? "--hub-r3i-label-soft" : "--hub-r3i-label"), "text-halo-color": v("--hub-r3i-label-halo") };
    }
    return null;
}

// 沒有路線時左欄要留著輸入起終點，有路線才收起。
function syncImmersiveLayout() {
    document.body.classList.toggle("is-immersive", state.immersive && Boolean(result));
    document.body.dataset.look = state.immLook;
    // 車道導航外觀的車速、底部路名、右側按鈕：離開時馬上收起（打開時由每一格的 renderNav 顯示）。
    if (!laneLook()) ["#speedo", "#road-pill", "#nav-fabs", "#limit-sign", "#cam-alert"].forEach((sel) => {
        $(sel).hidden = true;
    });
}

function applyLook() {
    const on = state.immersive;
    const lane = state.immLook === "lane";
    const pre = lane ? "--hub-r3l-" : "--hub-r3i-";
    syncImmersiveLayout();
    if (roads) roads.setLook(on ? (lane ? "lane" : "immersive") : "standard");
    // 第一次換到車道導航外觀：補問這一幕的速限與測速照相。
    if (roads && laneLook() && sceneInfo && !speedScene) {
        const speed = applySpeed();
        if (speed) roads.setSpeedInfo(speed);
    }
    if (mapReady) {
        waterGlow(on && lane);
        if (on) {
            if (skyOriginal === undefined) {
                skyOriginal = map.getSky ? map.getSky() || null : null;
                lightOriginal = map.getLight ? map.getLight() || null : null;
            }
            map.getStyle().layers.forEach((layer) => {
                if (/^route-/.test(layer.id)) return;
                const paint = immersivePaint(layer, pre);
                if (paint) Object.entries(paint).forEach(([prop, value]) => lookPaint(layer.id, prop, value));
            });
            lookPaint("route-main", "line-color", cssVar(`${pre}route`));
            lookPaint("route-halo", "line-color", cssVar(`${pre}route`));
            lookPaint("route-halo", "line-opacity", lane ? 0.35 : 0.45);
            lookPaint("route-halo", "line-blur", lane ? 4 : 5);
            lookPaint("route-halo", "line-width", lane ? 12 : 14);
            // 車道導航：天空透明，露出地圖後面的星空（styles.css），地平線留一圈微光。
            const sky = lane ? "rgba(0, 0, 0, 0)" : cssVar(`${pre}sky`);
            if (map.setSky) map.setSky({ "sky-color": sky, "horizon-color": cssVar(`${pre}horizon`), "fog-color": cssVar(`${pre}ground`), "sky-horizon-blend": lane ? 0.35 : 0.6, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.85 });
            if (map.setLight) map.setLight({ anchor: "viewport", color: cssVar(`${pre}light`), intensity: lane ? 0.45 : 0.4 });
        } else if (lookOriginal.size) {
            lookOriginal.forEach((value, key) => {
                const [id, prop] = key.split("|");
                if (map.getLayer(id)) map.setPaintProperty(id, prop, value);
            });
            lookOriginal.clear();
            // setSky／setLight 只改有寫的屬性：要把改過的屬性明確設回 MapLibre 的預設值（或樣式原本的值）。
            if (map.setSky) map.setSky(Object.assign({ "sky-color": "#88C6FC", "horizon-color": "#ffffff", "fog-color": "#ffffff", "sky-horizon-blend": 0.8, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.5 }, skyOriginal || {}));
            if (map.setLight) map.setLight(Object.assign({ anchor: "viewport", color: "#ffffff", intensity: 0.5 }, lightOriginal || {}));
            skyOriginal = undefined;
        }
        // 左欄收起或回來，地圖大小跟著變。
        map.resize();
        fitPadding();
    }
    renderControls();
}

// 車道導航外觀：水岸畫一圈發光的線（加在水面圖層上面；樣式裡沒有水面圖層就不畫）。
function waterGlow(show) {
    const ids = ["lane-water-glow", "lane-water-edge"];
    if (!show) {
        ids.forEach((id) => {
            if (map.getLayer(id)) map.removeLayer(id);
        });
        return;
    }
    if (map.getLayer(ids[0])) return;
    const layers = map.getStyle().layers;
    const i = layers.findIndex((l) => l.type === "fill" && l["source-layer"] === "water");
    if (i < 0) return;
    const water = layers[i];
    const before = layers[i + 1] ? layers[i + 1].id : undefined;
    const color = cssVar("--hub-r3l-water-glow");
    const zoom = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 17, b];
    map.addLayer({ id: ids[0], type: "line", source: water.source, "source-layer": "water", paint: { "line-color": color, "line-width": zoom(2, 10), "line-blur": zoom(2, 8), "line-opacity": 0.45 } }, before);
    map.addLayer({ id: ids[1], type: "line", source: water.source, "source-layer": "water", paint: { "line-color": color, "line-width": zoom(0.6, 1.8), "line-opacity": 0.85 } }, before);
}

function setImmersive(on) {
    state.immersive = Boolean(on);
    save();
    applyLook();
}

// 沉浸模式的外觀：glow 藍調、lane 車道導航。不在沉浸模式時一起打開。
function setImmLook(name) {
    state.immLook = name === "glow" ? "glow" : "lane";
    state.immersive = true;
    save();
    applyLook();
}

function applyGround() {
    if (!mapReady) return;
    const photo = state.ground === "photo";
    map.setLayoutProperty("photo", "visibility", photo ? "visible" : "none");
    // 空照時收起平面道路線（看真的標線），路名與建物留著。
    map.getStyle().layers.forEach((layer) => {
        if (layer.type === "line" && layer["source-layer"] === "transportation") map.setLayoutProperty(layer.id, "visibility", photo ? "none" : "visible");
    });
    if (baseStyle === "emap") map.setLayoutProperty("emap", "visibility", photo ? "none" : "visible");
}

// ---------- 路口：抓圖塊 → 立體 ----------

async function tileTemplate() {
    if (!tileUrl) {
        const json = await fetchJson(OFM_TILEJSON, 12000);
        if (!json || !Array.isArray(json.tiles) || !json.tiles[0]) throw new Error("沒有圖塊網址");
        tileUrl = json.tiles[0];
    }
    return tileUrl;
}

function fetchTile(t) {
    const key = `${t.z}/${t.x}/${t.y}`;
    if (tileCache.has(key)) return tileCache.get(key);
    const job = (async () => {
        const url = (await tileTemplate()).replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (response.status === 204 || response.status === 404) return { z: t.z, x: t.x, y: t.y, layers: {} };
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const layers = T.decode(await response.arrayBuffer(), ["transportation", "transportation_name"]);
            return { z: t.z, x: t.x, y: t.y, layers };
        } finally {
            clearTimeout(timer);
        }
    })();
    tileCache.set(key, job);
    job.catch(() => tileCache.delete(key));
    return job;
}

async function fetchArea(card) {
    const box = G.bboxOf(card.segment && card.segment.length ? card.segment : [card.location], 160);
    const tiles = await Promise.all(T.tilesFor(box).map(fetchTile));
    return T.toElements(tiles);
}

function cardAt(index) {
    const a = current();
    return a ? a.cards.find((c) => c.index === index) || null : null;
}

function stepAt(index) {
    return result ? result.steps[trip.alt][index] : null;
}

function signOf(card, step) {
    const dests = step ? C.destinationsOf(step).filter((d) => d !== card.road) : [];
    const exit = step ? String(step.exits || "").split(/[;,]/)[0].trim() : "";
    const angles = { straight: 0, "slight-right": 40, right: 90, "sharp-right": 135, "slight-left": -40, left: -90, "sharp-left": -135, uturn: -170, "fork-right": 35, "fork-left": -35, roundabout: 0, arrive: 0 };
    return {
        text: dests.length ? `往 ${dests.slice(0, 2).join("／")}` : card.road || "",
        sub: dests.length && card.road ? card.road : "",
        exit,
        angle: angles[card.icon] || 0,
        fast: card.fast
    };
}

function status(text, retry) {
    const el = $("#stage-status");
    el.hidden = !text;
    $("#stage-msg").textContent = text || "";
    $("#retry-btn").hidden = !retry;
    document.body.classList.toggle("is-loading-area", Boolean(text) && !retry);
}

function flyToCard(card) {
    return new Promise((resolve) => {
        const done = () => resolve();
        map.once("moveend", done);
        map.flyTo({
            center: card.location,
            zoom: card.fast ? 16.2 : 17.2,
            pitch: 60,
            bearing: card.kind === "depart" ? card.headingAfter : card.headingBefore,
            duration: 2200,
            curve: 1.6,
            essential: true
        });
    });
}

async function selectCard(index) {
    const card = cardAt(index);
    if (!card || !mapReady) return;
    selected = index;
    renderCards();
    drawJunctions();
    const id = ++loadId;
    $("#street-btn").href = card.streetView;
    showHud(card, null);
    roads.clear();
    sceneInfo = null;
    speedScene = null;
    $("#road-chip").hidden = true;
    $("#road-pill").hidden = true;
    renderControls();
    status("讀取路口的立體道路…");
    if (!WIDE.matches) $("#stage").scrollIntoView({ block: "start", behavior: "smooth" });
    let elements;
    try {
        [elements] = await Promise.all([fetchArea(card), flyToCard(card)]);
    } catch (error) {
        if (id !== loadId) return;
        status("地圖資料暫時讀不到（OpenFreeMap），稍等一下再試。", true);
        return;
    }
    if (id !== loadId) return;
    const geo = G.buildScene(elements, card, stepAt(index));
    if (!geo.path.length) {
        status("這個路口附近找不到道路資料。", true);
        return;
    }
    status("");
    sceneInfo = { card, geo };
    const speed = applySpeed();
    roads.load(geo, { fast: card.fast, sign: signOf(card, stepAt(index)), lanes: card.lanes, icon: card.icon, speed });
    roads.setSpeed(state.speed);
    showHud(card, geo);
    renderControls();
    if (state.view === "chase") {
        roads.setFollow(true);
        const pose = roads.startPose();
        await new Promise((resolve) => {
            map.once("moveend", resolve);
            map.easeTo(Object.assign({}, pose, { duration: 900 }));
        });
        if (id !== loadId) return;
    } else {
        roads.setFollow(false);
    }
    roads.play();
    prefetchNext(index);
}

function nextCard(index) {
    const cards = visibleCards().filter((c) => c.kind !== "arrive");
    const i = cards.findIndex((c) => c.index === index);
    return cards[i + 1] || null;
}

function prefetchNext(index) {
    const next = nextCard(index);
    if (next) setTimeout(() => fetchArea(next).catch(() => {}), 800);
}

// 一個路口開完：連續播就飛到下一個。
function onFinished() {
    if (!state.auto || selected < 0) return false;
    const next = nextCard(selected);
    if (!next) return false;
    setTimeout(() => selectCard(next.index), 0);
    return true;
}

function levelText(geo) {
    if (!geo) return "";
    const at = (d) => G.along(geo.path, geo.sTurn + d).h;
    const before = at(-40);
    const ahead = [];
    for (let d = 20; d <= 300; d += 20) if (geo.sTurn + d <= geo.length) ahead.push(at(d));
    const after = Math.max(before, ...ahead);
    const afterLow = Math.min(before, ...ahead);
    if (after - before > 3) return `這條會往上爬上高架（離地約 ${Math.round(after)} 公尺）；平面那條不要走`;
    if (before - afterLow > 3) return `這條會往下降到平面（現在離地約 ${Math.round(before)} 公尺）`;
    if (before > 3) return `你在高架上（離地約 ${Math.round(before)} 公尺）`;
    if (afterLow < -2) return "這條會往下進地下道";
    return "";
}

function showHud(card, geo) {
    $("#hud").hidden = false;
    $("#hud-arrow").innerHTML = arrowSvg(card.icon, "hud-svg");
    $("#hud-title").textContent = card.title;
    $("#hud-dist").textContent = card.approachText || "";
    const level = levelText(geo);
    $("#hud-level").hidden = !level;
    $("#hud-level").textContent = level;
    $("#hud-lane").textContent = card.lane || "";
    $("#hud-lane").hidden = !card.lane;
    $("#hud-then").hidden = !card.then;
    $("#hud-then").textContent = card.then || "";
    // 沉浸模式才看得到（CSS）：要轉進去的路名、車道箭頭。
    $("#hud-road").textContent = card.road && card.road !== card.prevRoad ? card.road : "";
    $("#hud-road").hidden = !$("#hud-road").textContent;
    $("#hud-lanes").innerHTML = lanesHtml(card);
    $("#hud-lanes").hidden = !$("#hud-lanes").innerHTML;
    const n = noteOf(card);
    $("#hud-note").hidden = !(n && (n.text || n.star));
    $("#hud-note").textContent = n ? `${n.star ? "★ 我常在這裡轉錯" : ""}${n.star && n.text ? "：" : ""}${n.text || ""}` : "";
    $("#note-btn").textContent = n ? "改筆記" : "寫筆記";
}

// 車道箭頭：每條車道一個，可以走的亮、其他暗；箭頭選和這次動作同方向的那個。
const LANE_ICON = { left: "left", "sharp left": "sharp-left", "slight left": "slight-left", straight: "straight", "slight right": "slight-right", right: "right", "sharp right": "sharp-right", uturn: "uturn" };

function lanesHtml(card) {
    if (!Array.isArray(card.lanes) || card.lanes.length < 2 || card.lanes.length > 10) return "";
    const want = /left/.test(card.icon) ? "left" : /right/.test(card.icon) ? "right" : "straight";
    return card.lanes.map((lane) => {
        const list = lane.indications.filter((x) => LANE_ICON[x]);
        const pick = (lane.valid && list.find((x) => x.includes(want))) || list[0] || "straight";
        return `<span class="lane${lane.valid ? " is-on" : ""}">${arrowSvg(LANE_ICON[pick], "lane-svg")}</span>`;
    }).join("");
}

// 從現在的位置到終點：路線服務每一步的距離與時間，加上離這個路口還有多遠。
function etaFrom(card, remaining) {
    const steps = result && result.steps[trip.alt];
    const a = current();
    if (!steps || !a) return null;
    let doneD = 0;
    let doneT = 0;
    for (let i = 0; i < card.index && i < steps.length; i += 1) {
        doneD += steps[i].distance || 0;
        doneT += steps[i].duration || 0;
    }
    const ref = steps[remaining > 0 ? card.index - 1 : card.index] || steps[card.index] || {};
    const speed = ref.duration > 0 && ref.distance > 0 ? ref.distance / ref.duration : 10;
    const dist = Math.max(0, a.distance - doneD + remaining);
    const time = Math.max(0, a.duration - doneT + remaining / speed);
    return { dist, time, at: new Date(Date.now() + time * 1000) };
}

let etaText = "";

function renderNav(f) {
    const chip = $("#road-chip");
    const eta = $("#eta");
    const lane = laneLook() && Boolean(sceneInfo);
    $("#speedo").hidden = !lane;
    $("#nav-fabs").hidden = !lane;
    renderSpeed(f, lane);
    if (!state.immersive || !sceneInfo) {
        chip.hidden = true;
        eta.hidden = true;
        $("#road-pill").hidden = true;
        return;
    }
    // 路名用路線服務的（和說明卡一致）：轉之前是開進來的路、轉之後是轉進去的路；沒有才用圖塊的路名。
    const card = sceneInfo.card;
    const name = (f.remaining > 0 ? card.prevRoad : card.road) || f.road;
    // 車道導航外觀：路名放在底部白色長條、左邊顯示模擬車速；車子下面不放小牌。
    const pill = $("#road-pill");
    pill.hidden = !lane || !name;
    if (lane && name && pill.textContent !== name) pill.textContent = name;
    if (lane) {
        const kmh = String(f.kmh || 0);
        if ($("#speedo-num").textContent !== kmh) $("#speedo-num").textContent = kmh;
    }
    if (!lane && f.car && name) {
        if (chip.textContent !== name) chip.textContent = name;
        // 車道導航外觀鏡頭比較近、車子比較大，小牌往下放一點才不會蓋到車尾。
        const below = state.immLook === "lane" ? 62 : 26;
        chip.style.transform = `translate(${Math.round(f.car.x)}px, ${Math.round(f.car.y + below)}px) translateX(-50%)`;
        chip.hidden = false;
    } else {
        chip.hidden = true;
    }
    const e = etaFrom(sceneInfo.card, f.remaining);
    if (!e) {
        eta.hidden = true;
        return;
    }
    const hh = String(e.at.getHours()).padStart(2, "0");
    const mm = String(e.at.getMinutes()).padStart(2, "0");
    const text = [`${hh}:${mm}`, C.formatDuration(e.time), C.formatDistance(e.dist)];
    if (text.join("|") !== etaText) {
        etaText = text.join("|");
        $("#eta-time").textContent = text[0];
        $("#eta-left").textContent = text[1];
        $("#eta-dist").textContent = text[2];
    }
    eta.hidden = false;
}

// 速限牌（速限資料有標的路段才有）與下一支測速照相的提醒（800 公尺內）。
let camText = "";

function renderSpeed(f, lane) {
    const sign = $("#limit-sign");
    const limit = lane ? f.limit || 0 : 0;
    sign.hidden = !limit;
    if (limit && $("#limit-num").textContent !== String(limit)) $("#limit-num").textContent = String(limit);
    $("#speedo").classList.toggle("is-over", Boolean(limit) && f.kmh > limit);
    const alert = $("#cam-alert");
    const sp = lane ? speedScene : null;
    let cam = null;
    let left = 0;
    if (sp) {
        const here = sp.dTurn + (f.s - sp.sTurn);
        cam = sp.cams.find((c) => c.d - here > -3) || null;
        left = cam ? Math.max(0, cam.d - here) : 0;
        if (left > 800) cam = null;
    }
    alert.hidden = !cam;
    if (!cam) {
        camText = "";
        return;
    }
    const text = [cam.section ? "區間測速" : "測速照相", String(cam.limit), left < 15 ? "就在這裡" : `還有 ${C.formatDistance(left)}`];
    if (text.join("|") === camText) return;
    camText = text.join("|");
    $("#cam-kind").textContent = text[0];
    $("#cam-limit").textContent = text[1];
    $("#cam-dist").textContent = text[2];
    alert.classList.toggle("is-near", left < 150);
}

let scrubbing = false;
let lastPlaying = null;

function laneLook() {
    return state.immersive && state.immLook === "lane" && Boolean(result);
}

function onFrame(f) {
    const d = Math.round(f.remaining);
    const text = d > 5 ? `還有 ${C.formatDistance(d)}` : d >= -5 ? "就是這裡" : "已經過了";
    if (laneLook() && d > 5) {
        // 車道導航外觀：大字數字＋單位（「還有」不寫）。
        const [num, unit] = C.formatDistance(d).split(" ");
        const html = `<b class="hud-num">${esc(num)}</b><span class="hud-unit">${esc(unit || "")}</span>`;
        if ($("#hud-dist").innerHTML !== html) $("#hud-dist").innerHTML = html;
    } else if ($("#hud-dist").textContent !== text || $("#hud-dist").children.length) {
        $("#hud-dist").textContent = text;
    }
    $("#hud").dataset.near = String(d <= 60 && d >= -5);
    if (!scrubbing) $("#scrub").value = String(Math.round((f.s - f.s0) / Math.max(1, f.s1 - f.s0) * 1000));
    syncPlay(f.playing);
    renderNav(f);
}

function syncPlay(playing) {
    if (playing === lastPlaying) return;
    lastPlaying = playing;
    $("#play-glyph").setAttribute("d", playing ? "M8 5v14M16 5v14" : "M7 4.5v15l12.5-7.5Z");
    $("#play-btn").setAttribute("aria-label", playing ? "暫停" : "播放");
}

function renderControls() {
    $("#controls").hidden = !result;
    fitPadding();
    const ready = Boolean(sceneInfo);
    ["#play-btn", "#replay-btn", "#scrub"].forEach((sel) => {
        $(sel).disabled = !ready;
    });
    document.querySelectorAll("#view-seg [data-view]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.view === state.view)));
    document.querySelectorAll("#speed-seg [data-speed]").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.speed) === state.speed)));
    document.querySelectorAll("#ground-seg [data-ground]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.ground === state.ground)));
    $("#auto-btn").setAttribute("aria-pressed", String(state.auto));
    $("#look-btn").setAttribute("aria-pressed", String(state.immersive));
    document.querySelectorAll("#imm-seg [data-imm]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.imm === state.immLook)));
    $("#fab-chase").setAttribute("aria-pressed", String(state.view === "chase"));
    const cards = visibleCards().filter((c) => c.kind !== "arrive");
    const i = cards.findIndex((c) => c.index === selected);
    $("#prev-btn").disabled = i <= 0;
    $("#next-btn").disabled = i < 0 || i >= cards.length - 1;
}

function move(delta) {
    const cards = visibleCards().filter((c) => c.kind !== "arrive");
    const i = cards.findIndex((c) => c.index === selected);
    const next = cards[i + delta];
    if (next) selectCard(next.index);
}

// quiet：看全程時切成自由，不用提示。
function setView(mode, quiet) {
    state.view = mode === "free" ? "free" : "chase";
    save();
    if (roads) {
        roads.setFollow(state.view === "chase");
    }
    renderControls();
    if (!quiet && mode === "free" && sceneInfo) toast(`改成自由看：可以拖、轉、縮放；按「跟車」回來。${matchMedia("(pointer: coarse)").matches ? "長按" : "按右鍵"}地圖可以設終點`);
}

function setGround(mode) {
    state.ground = mode === "photo" ? "photo" : "map";
    save();
    applyGround();
    renderControls();
}

function setAuto(on) {
    state.auto = Boolean(on);
    save();
    renderControls();
}

const SPEEDS = [0.5, 1, 2];

function setSpeed(x) {
    if (!SPEEDS.includes(x)) return;
    state.speed = x;
    save();
    if (roads) roads.setSpeed(state.speed);
    renderControls();
}

function setFilter(f) {
    state.filter = f === "all" ? "all" : "mid";
    save();
    renderCards();
    drawJunctions();
    renderControls();
}

// ---------- 常用地點、路線 ----------

function openPlaceMenu(button, i) {
    const p = state.places[i];
    window.ToolsHubMenu.open(button, [
        { label: "設為起點", run: () => choosePlace("origin", Object.assign({ mine: true }, p)) },
        { label: "設為終點", run: () => choosePlace("destination", Object.assign({ mine: true }, p)) },
        { sep: true },
        { label: "從常用地點移除", danger: true, run: () => {
            state.places.splice(i, 1);
            save();
            renderPlaces();
        } }
    ], { align: "start" });
}

function openAddPlaceMenu(button) {
    const items = [["origin", "起點"], ["destination", "終點"]]
        .filter(([f]) => trip[f])
        .map(([f, label]) => ({ label: `存「${trip[f].name}」（${label}）`, run: () => addPlace(trip[f]) }));
    window.ToolsHubMenu.open(button, items, { align: "start" });
}

function addPlace(p) {
    if (state.places.some((s) => C.distance([s.lon, s.lat], [p.lon, p.lat]) < 30)) return;
    state.places.push(plainPoint(p));
    save();
    renderPlaces();
    toast(`已存成常用地點：${p.name}`);
}

// 起終點 30 公尺內相同就覆蓋更新。
function saveRoute() {
    if (!trip.origin || !trip.destination || !result) return;
    const copy = tripCopy();
    const near = (a, b) => C.distance([a.lon, a.lat], [b.lon, b.lat]) < 30;
    const same = state.routes.findIndex((r) => near(r.origin, copy.origin) && near(r.destination, copy.destination));
    if (same >= 0) {
        state.routes[same] = Object.assign(state.routes[same], copy);
        toast(`已更新「${state.routes[same].name}」`);
    } else {
        state.routes.unshift(Object.assign({ name: `${copy.origin.name} → ${copy.destination.name}` }, copy));
        toast("已儲存路線");
    }
    save();
    renderSaved();
}

function openRouteMenu(button, i) {
    window.ToolsHubMenu.open(button, [
        { label: "改名", run: () => renameRoute(i) },
        { sep: true },
        { label: "刪除這條路線", danger: true, run: () => {
            state.routes.splice(i, 1);
            save();
            renderSaved();
        } }
    ], { align: "end" });
}

function renameRoute(i) {
    const li = document.querySelector(`[data-route="${i}"]`).closest(".saved");
    const r = state.routes[i];
    li.innerHTML = `<form class="rename"><input type="text" value="${esc(r.name)}" aria-label="路線名稱" maxlength="40"><button class="btn btn-small btn-primary">好</button></form>`;
    const input = li.querySelector("input");
    input.focus();
    input.select();
    const done = (ok) => {
        if (ok && input.value.trim()) {
            r.name = input.value.trim();
            save();
        }
        renderSaved();
    };
    li.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        done(true);
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            done(false);
        }
    });
}

// ---------- 路口筆記 ----------

function openNote(index) {
    const card = cardAt(index);
    if (!card) return;
    noteCard = card;
    const n = noteOf(card);
    const no = card.kind === "arrive" ? "終點" : `路口 ${card.index}`;
    $("#note-where").textContent = `${no}：${card.title}${card.road && !card.title.includes(card.road) ? `（${card.road}）` : ""}。同一個路口、同方向進來，換別條路線也會看到。`;
    $("#note-text").value = n ? n.text || "" : "";
    $("#note-star").checked = n ? Boolean(n.star) : true;
    $("#note-delete").hidden = !n;
    if (roads) roads.pause();
    $("#note-dialog").showModal();
    $("#note-text").focus();
}

function saveNote() {
    if (!noteCard) return;
    const text = $("#note-text").value.trim();
    const star = $("#note-star").checked;
    const old = noteOf(noteCard);
    if (!text && !star) {
        if (old) state.notes.splice(state.notes.indexOf(old), 1);
    } else if (old) {
        Object.assign(old, { text, star, updated: Date.now() });
    } else {
        state.notes.push({ lat: noteCard.location[1], lon: noteCard.location[0], heading: Math.round(noteCard.headingBefore), title: noteCard.title, text, star, updated: Date.now() });
    }
    save();
    closeNote();
    toast("已存筆記");
}

function deleteNote() {
    const old = noteCard && noteOf(noteCard);
    if (old) state.notes.splice(state.notes.indexOf(old), 1);
    save();
    closeNote();
}

function closeNote() {
    const card = noteCard;
    if ($("#note-dialog").open) $("#note-dialog").close();
    noteCard = null;
    renderCards();
    drawJunctions();
    renderControls();
    if (card && sceneInfo && sceneInfo.card.index === card.index) showHud(card, sceneInfo.geo);
}

// ---------- 傳到手機 ----------

function phoneBase() {
    if (STANDALONE || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return location.origin + location.pathname.replace(/index\.html$/, "");
    return PHONE_BASE;
}

// 連結帶著這條路線上的筆記，手機打開時合併進去。
function phoneUrl() {
    let url = `${phoneBase()}#${C.encodeTrip(trip)}`;
    const a = current();
    if (a) {
        const notes = state.notes.filter((n) => a.cards.some((c) => C.noteMatches(n, c)))
            .map((n) => [Number(n.lat.toFixed(5)), Number(n.lon.toFixed(5)), n.heading, n.star ? 1 : 0, (n.text || "").slice(0, 80)]);
        if (notes.length) url += `&n=${encodeURIComponent(JSON.stringify(notes))}`;
    }
    return url;
}

function openPhone() {
    if (!result) return;
    const url = phoneUrl();
    $("#phone-url").value = url;
    const box = $("#phone-qr");
    try {
        const qr = window.qrcode(0, "L");
        qr.addData(url);
        qr.make();
        box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (error) {
        box.innerHTML = '<p class="hint">筆記太多，QR code 放不下；請複製下面的連結傳到手機。</p>';
    }
    const local = !STANDALONE && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    $("#phone-note").textContent = local
        ? "用手機相機掃描就能打開同一條路線（含這條路線上的筆記）。手機版放在 GitHub Pages：還沒放上去的話，先到「APP部署管理」按「放到 GitHub Pages」。"
        : "用手機相機掃描就能打開同一條路線（含這條路線上的筆記）。";
    $("#phone-dialog").showModal();
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        toast("已複製");
    } catch (error) {
        $("#phone-url").select();
        toast("請按 ⌘C 複製");
    }
}

function mergeNotesFromHash() {
    const m = location.hash.match(/[#&]n=([^&]+)/);
    if (!m) return;
    try {
        const list = JSON.parse(decodeURIComponent(m[1]));
        let added = 0;
        list.forEach(([lat, lon, heading, star, text]) => {
            if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(heading)) return;
            const exists = state.notes.some((n) => C.distance([n.lon, n.lat], [lon, lat]) < 40 && Math.abs(C.turnAngle(n.heading, heading)) < 45);
            if (!exists) {
                state.notes.push({ lat, lon, heading, star: Boolean(star), text: String(text || ""), updated: Date.now() });
                added += 1;
            }
        });
        if (added) {
            save();
            toast(`帶進 ${added} 則路口筆記`);
        }
    } catch (error) {
        // 連結被截斷：略過筆記。
    }
}

// ---------- 事件 ----------

function bindField(field) {
    const input = fieldInput(field);
    input.addEventListener("input", () => {
        trip[field] = null;
        clearTimeout(suggest.timer);
        const text = input.value;
        if (!text.trim()) {
            closeSuggest();
            return;
        }
        suggest.timer = setTimeout(() => runSearch(field, text), 450);
    });
    input.addEventListener("keydown", async (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (suggest.field !== field || !suggest.items.length) return;
            event.preventDefault();
            const n = suggest.items.length;
            suggest.active = (suggest.active + (event.key === "ArrowDown" ? 1 : -1) + n) % n;
            renderSuggest();
        } else if (event.key === "Enter") {
            event.preventDefault();
            if (event.isComposing) return;
            clearTimeout(suggest.timer);
            if (suggest.field === field && suggest.items[suggest.active]) {
                choosePlace(field, suggest.items[suggest.active]);
                return;
            }
            const items = await runSearch(field, input.value);
            // 退一步找到的不自動選，讓使用者看過再挑。
            if (items && items.length === 1 && !suggest.note) choosePlace(field, items[0]);
        } else if (event.key === "Escape") {
            if (!$("#suggest").hidden) closeSuggest();
            else if (result) setTripOpen(false);
        }
    });
}

function bind() {
    bindField("origin");
    bindField("destination");
    $("#suggest").addEventListener("mousedown", (event) => event.preventDefault());
    $("#suggest").addEventListener("click", (event) => {
        const b = event.target.closest("[data-i]");
        if (b && suggest.field) choosePlace(suggest.field, suggest.items[Number(b.dataset.i)]);
    });
    document.addEventListener("click", (event) => {
        if (!event.target.closest("#trip-form")) closeSuggest();
    });
    $("#trip-form").addEventListener("submit", (event) => event.preventDefault());
    $("#trip-summary").addEventListener("click", () => setTripOpen(true));
    $("#trip-done").addEventListener("click", () => setTripOpen(false));
    $("#swap-btn").addEventListener("click", () => {
        [trip.origin, trip.destination] = [trip.destination, trip.origin];
        const a = $("#origin-input").value;
        $("#origin-input").value = $("#dest-input").value;
        $("#dest-input").value = a;
        trip.vias.reverse();
        renderFields();
        plan();
    });
    $("#locate-btn").addEventListener("click", () => {
        if (!navigator.geolocation) {
            toast("這個瀏覽器不能取得位置");
            return;
        }
        hint("取得目前位置中…");
        navigator.geolocation.getCurrentPosition((pos) => {
            hint("");
            choosePlace("origin", { name: "目前位置", lat: pos.coords.latitude, lon: pos.coords.longitude });
        }, () => hint("沒辦法取得位置（可能沒開定位權限）。", "warn"), { enableHighAccuracy: true, timeout: 10000 });
    });
    $("#via-list").addEventListener("click", (event) => {
        const b = event.target.closest("[data-via]");
        if (!b) return;
        trip.vias.splice(Number(b.dataset.via), 1);
        renderFields();
        plan();
    });
    $("#places").addEventListener("click", (event) => {
        const chip = event.target.closest("[data-place]");
        if (chip) openPlaceMenu(chip, Number(chip.dataset.place));
        else if (event.target.closest("#add-place")) openAddPlaceMenu(event.target.closest("#add-place"));
    });
    $("#saved-list").addEventListener("click", (event) => {
        const more = event.target.closest("[data-route-menu]");
        const main = event.target.closest("[data-route]");
        if (more) openRouteMenu(more, Number(more.dataset.routeMenu));
        else if (main && state.routes[Number(main.dataset.route)]) useTrip(state.routes[Number(main.dataset.route)]);
    });
    $("#save-route-btn").addEventListener("click", saveRoute);
    $("#phone-btn").addEventListener("click", openPhone);
    $("#phone-copy").addEventListener("click", () => copyText($("#phone-url").value));
    $("#note-btn").addEventListener("click", () => {
        if (selected >= 0) openNote(selected);
    });
    $("#note-form").addEventListener("submit", (event) => {
        event.preventDefault();
        saveNote();
    });
    $("#note-cancel").addEventListener("click", closeNote);
    $("#note-delete").addEventListener("click", deleteNote);
    $("#note-dialog").addEventListener("close", () => {
        noteCard = null;
    });
    $("#route-options").addEventListener("click", (event) => {
        const b = event.target.closest("[data-alt]");
        if (b) chooseAlt(Number(b.dataset.alt));
    });
    $("#filter-seg").addEventListener("click", (event) => {
        const b = event.target.closest("[data-filter]");
        if (b) setFilter(b.dataset.filter);
    });
    $("#card-list").addEventListener("click", (event) => {
        const b = event.target.closest("[data-step]");
        if (b) selectCard(Number(b.dataset.step));
    });
    $("#retry-btn").addEventListener("click", () => {
        if (selected >= 0) selectCard(selected);
    });
    $("#play-btn").addEventListener("click", () => {
        if (!roads || !sceneInfo) return;
        if (!roads.playing && state.view === "chase") roads.setFollow(true);
        roads.toggle();
    });
    $("#replay-btn").addEventListener("click", () => {
        if (!roads || !sceneInfo) return;
        roads.restart();
        roads.play();
    });
    $("#prev-btn").addEventListener("click", () => move(-1));
    $("#next-btn").addEventListener("click", () => move(1));
    $("#overview-btn").addEventListener("click", overview);
    $("#auto-btn").addEventListener("click", () => setAuto(!state.auto));
    const scrub = $("#scrub");
    scrub.addEventListener("pointerdown", () => {
        scrubbing = true;
        if (roads) roads.pause();
    });
    scrub.addEventListener("input", () => {
        if (!roads) return;
        roads.pause();
        roads.seek(Number(scrub.value) / 1000);
    });
    const endScrub = () => {
        scrubbing = false;
    };
    scrub.addEventListener("pointerup", endScrub);
    scrub.addEventListener("change", endScrub);
    $("#view-seg").addEventListener("click", (event) => {
        const b = event.target.closest("[data-view]");
        if (b) setView(b.dataset.view, true);
    });
    $("#speed-seg").addEventListener("click", (event) => {
        const b = event.target.closest("[data-speed]");
        if (b) setSpeed(Number(b.dataset.speed));
    });
    $("#look-btn").addEventListener("click", () => setImmersive(!state.immersive));
    $("#fab-note").addEventListener("click", () => {
        if (selected >= 0) openNote(selected);
    });
    $("#fab-overview").addEventListener("click", overview);
    $("#fab-chase").addEventListener("click", () => setView("chase", true));
    $("#imm-seg").addEventListener("click", (event) => {
        const b = event.target.closest("[data-imm]");
        if (b) setImmLook(b.dataset.imm);
    });
    $("#ground-seg").addEventListener("click", (event) => {
        const b = event.target.closest("[data-ground]");
        if (b) setGround(b.dataset.ground);
    });
    document.addEventListener("keydown", onKey);
    $("#keys-btn").addEventListener("click", openKeys);
    window.addEventListener("toolshub:themechange", () => {
        if (roads) roads.refreshColors();
    });
}

// 快速鍵（D-151 補充，2026-12-09）：用實體鍵位（event.code），注音輸入法開著也能按；打字時單鍵不觸發。
function onKey(event) {
    const mod = event.metaKey || event.ctrlKey;
    const code = event.code;
    // ⌘S、⌘Enter：筆記開著時存筆記；⌘S 另外在沒有對話框時存路線。
    if (mod && !event.shiftKey && !event.altKey && (code === "KeyS" || code === "Enter" || code === "NumpadEnter")) {
        if ($("#note-dialog").open) {
            event.preventDefault();
            saveNote();
        } else if (code === "KeyS") {
            event.preventDefault();
            if (result && !anyDialogOpen()) saveRoute();
        }
        return;
    }
    if (typing(event.target) || mod || event.altKey) return;
    if (window.ToolsHubMenu && window.ToolsHubMenu.isOpen()) return;
    if (anyDialogOpen()) return;
    // 到處都能用（沒有路線也可以）。
    if (code === "Slash" && event.shiftKey) {
        event.preventDefault();
        openKeys();
        return;
    }
    if (event.shiftKey) return;
    if (code === "Slash" || code === "KeyE") {
        event.preventDefault();
        editTrip();
        return;
    }
    if (event.key === "Escape") {
        if (state.immersive && result) setImmersive(false);
        else if (result && tripOpen) setTripOpen(false);
        return;
    }
    if (!result) return;
    const digit = /^(Digit|Numpad)([1-3])$/.exec(code);
    if (digit) {
        const i = Number(digit[2]) - 1;
        if (result.analyses[i]) chooseAlt(i);
        return;
    }
    switch (code) {
        case "Space":
            if (!sceneInfo) return;
            event.preventDefault();
            $("#play-btn").click();
            break;
        case "ArrowRight":
            event.preventDefault();
            move(1);
            break;
        case "ArrowLeft":
            event.preventDefault();
            move(-1);
            break;
        case "Home":
        case "End": {
            event.preventDefault();
            const cards = visibleCards().filter((c) => c.kind !== "arrive");
            const card = code === "Home" ? cards[0] : cards[cards.length - 1];
            if (card && card.index !== selected) selectCard(card.index);
            break;
        }
        case "Comma":
        case "Period":
            if (!roads || !sceneInfo) return;
            event.preventDefault();
            roads.nudge(code === "Period" ? 1 : -1);
            break;
        case "BracketLeft":
        case "BracketRight": {
            const i = SPEEDS.indexOf(state.speed) + (code === "BracketRight" ? 1 : -1);
            if (SPEEDS[i] !== undefined) setSpeed(SPEEDS[i]);
            toast(`速度：${["慢", "正常", "快"][SPEEDS.indexOf(state.speed)]}`);
            break;
        }
        case "KeyR":
            $("#replay-btn").click();
            break;
        case "KeyV":
            setView(state.view === "chase" ? "free" : "chase", true);
            break;
        case "KeyG":
            setGround(state.ground === "photo" ? "map" : "photo");
            break;
        case "KeyI":
            setImmersive(!state.immersive);
            break;
        case "KeyL":
            if (!state.immersive) setImmersive(true);
            else setImmLook(state.immLook === "lane" ? "glow" : "lane");
            break;
        case "KeyA":
            setAuto(!state.auto);
            break;
        case "KeyO":
            overview();
            break;
        case "KeyF":
            setFilter(state.filter === "mid" ? "all" : "mid");
            toast(state.filter === "all" ? "列出全部路口" : "只列難＋要注意的路口");
            break;
        case "KeyN":
            if (selected < 0) return;
            event.preventDefault();
            openNote(selected);
            break;
        case "KeyS":
            if (selected >= 0) $("#street-btn").click();
            break;
        case "KeyM":
            $("#google-btn").click();
            break;
        case "KeyP":
            openPhone();
            break;
        default:
            break;
    }
}

function anyDialogOpen() {
    return ["#note-dialog", "#phone-dialog", "#keys-dialog"].some((sel) => $(sel).open);
}

// / 或 E：展開起終點、游標放在終點欄。沉浸模式左欄收起，先回一般模式。
function editTrip() {
    if (state.immersive && result) setImmersive(false);
    if (result) setTripOpen(true);
    else $("#dest-input").focus({ preventScroll: true });
}

function openKeys() {
    if (!anyDialogOpen()) $("#keys-dialog").showModal();
}

// ---------- 開始 ----------

async function start() {
    bind();
    renderControls();
    try {
        await initMap();
    } catch (error) {
        status("這台裝置的瀏覽器不能顯示立體地圖（WebGL）。", false);
        return;
    }
    save();
    renderSaved();
    mergeNotesFromHash();
    const fromHash = C.decodeTrip(location.hash);
    if (fromHash) useTrip(fromHash);
    else if (state.last) useTrip(state.last);
    else renderFields();
    window.RouteMap3DDebug = {
        layer: () => (roads ? roads.debug() : null),
        info: () => (sceneInfo ? {
            index: sceneInfo.card.index,
            title: sceneInfo.card.title,
            card: sceneInfo.card,
            roads: sceneInfo.geo.roads.length,
            maxHeight: sceneInfo.geo.maxHeight,
            branches: sceneInfo.geo.branches.map((b) => ({ route: b.route, name: b.name, h: b.h })),
            level: levelText(sceneInfo.geo)
        } : null),
        selected: () => selected,
        // 這一幕的速限與測速照相（車道導航外觀）：路口在路線上的距離、路線上的照相點、這一幕畫的照相點、有沒有速限資料。
        speed: () => (speedScene ? {
            dTurn: Math.round(speedScene.dTurn),
            routeCams: speedScene.cams.length,
            sceneCams: speedScene.cameras.map((c) => Math.round(c.s)),
            limits: Boolean(speedScene.limitAt)
        } : null),
        hud: (card) => showHud(card, null),
        state: () => ({ view: state.view, auto: state.auto, ground: state.ground, speed: state.speed, immersive: state.immersive, immLook: state.immLook }),
        saved: () => ({ places: state.places.length, routes: state.routes.map((r) => r.name), notes: state.notes.length }),
        map: () => map,
        base: () => baseStyle,
        photo: () => (mapReady ? map.getLayoutProperty("photo", "visibility") : null),
        seekBefore: (d) => {
            if (!roads) return;
            roads.pause();
            roads.seekBefore(d);
        },
        // 測試用：同一個路口換上別的車道資料重畫（測試路線沒有車道資料）。
        withLanes: (lanes) => {
            if (!sceneInfo) return null;
            const card = Object.assign({}, sceneInfo.card, { lanes });
            roads.load(sceneInfo.geo, { fast: Boolean(card.fast), sign: null, lanes, icon: card.icon, speed: speedScene });
            roads.setSpeed(state.speed);
            roads.setFollow(state.view === "chase");
            return roads.debug().lane;
        },
        // 測試用：直接載入一組道路（Overpass 格式）和路口，不經過路線服務與圖塊（合成高架底下的路段）。
        loadScene: (elements, card) => {
            loadId += 1;
            const geo = G.buildScene(elements, card, null);
            sceneInfo = { card, geo };
            speedScene = null;
            status("");
            roads.load(geo, { fast: Boolean(card.fast), sign: null, lanes: card.lanes, icon: card.icon });
            roads.setSpeed(state.speed);
            roads.setFollow(state.view === "chase");
            return geo.path.length;
        }
    };
}

start();
