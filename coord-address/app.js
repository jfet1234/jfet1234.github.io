/*
 * 座標轉地址畫面：貼座標 → 讀道路圖磚找路口、查行政區與門牌 → 組出 1999 用的地點與檢舉文字。
 * 計算都在 core.js；這裡只處理畫面與網路。設定存在 localStorage（coord_address_ 前綴）。
 * 版面比照國道里程定位的「標準地圖」：地圖鋪滿，卡片浮在左右兩欄，每張卡可收合（記住）。
 */
(function () {
    "use strict";

    const C = window.CoordCore;
    const STORE_KEY = "coord_address_v1";
    const TILE_ZOOM = 14;
    const TILEJSON = "https://tiles.openfreemap.org/planet";
    const NOMINATIM = "https://nominatim.openstreetmap.org/reverse";
    const NLSC_TOWN = "https://api.nlsc.gov.tw/other/TownVillagePointQuery";
    const BASEMAPS = {
        emap: { tiles: "https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}", attribution: "底圖：內政部國土測繪中心" },
        photo: { tiles: "https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}", attribution: "空照：內政部國土測繪中心" }
    };
    const TAIWAN_BOUNDS = [[119.3, 21.85], [122.1, 25.35]];
    const KIND_ORDER = { junction: 0, road: 1, house: 2, area: 3 };
    const CARDS = ["query", "result", "nearby", "report"];
    const VIOLATIONS = ["闖紅燈", "違規停車", "併排停車", "紅線停車", "占用人行道", "變換車道未打方向燈", "轉彎未打方向燈",
        "跨越雙白線", "跨越雙黃線", "違規迴轉", "違規左轉", "逆向行駛", "未禮讓行人", "未保持安全距離", "蛇行、惡意逼車",
        "行駛路肩", "機車行駛禁行機車道", "未依標誌標線行駛", "駕駛時使用手機", "噪音車（改裝排氣管）"];
    const WIDE = window.matchMedia("(min-width: 761px)");

    const $ = (selector) => document.querySelector(selector);
    const state = load();
    const tileCache = new Map();
    const townCache = new Map();
    const houseCache = new Map();
    let tileTemplate = null;
    let lastNominatim = 0;
    let lookupId = 0;
    let current = null;
    let map = null;
    let marker = null;
    let nextMarker = null;

    function load() {
        const fallback = { recent: [], basemap: "emap", includeCoords: false, folded: {}, reportOpen: false };
        try {
            const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
            return Object.assign(fallback, {
                recent: Array.isArray(saved.recent) ? saved.recent.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon)).slice(0, 10) : [],
                basemap: BASEMAPS[saved.basemap] ? saved.basemap : "emap",
                includeCoords: Boolean(saved.includeCoords),
                folded: saved.folded && typeof saved.folded === "object" ? saved.folded : {},
                reportOpen: Boolean(saved.reportOpen)
            });
        } catch (error) {
            return fallback;
        }
    }

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ recent: state.recent, basemap: state.basemap, includeCoords: state.includeCoords, folded: state.folded, reportOpen: state.reportOpen }));
        } catch (error) {
            // 無痕模式或空間滿了：不影響使用。
        }
    }

    function escapeHtml(text) {
        return String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
    }

    function color(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    async function fetchWithTimeout(url, ms) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ms);
        try {
            return await fetch(url, { signal: controller.signal });
        } finally {
            clearTimeout(timer);
        }
    }

    // ---------- 資料來源 ----------

    // OpenFreeMap 的圖磚網址每週換版本，先讀 TileJSON 拿到目前的網址。
    async function getTileTemplate() {
        if (!tileTemplate) {
            const response = await fetchWithTimeout(TILEJSON, 10000);
            if (!response.ok) {
                throw new Error(`TileJSON ${response.status}`);
            }
            const json = await response.json();
            tileTemplate = json.tiles && json.tiles[0];
            if (!tileTemplate) {
                throw new Error("TileJSON 沒有圖磚網址");
            }
        }
        return tileTemplate;
    }

    async function gunzipIfNeeded(bytes) {
        if (bytes[0] !== 0x1f || bytes[1] !== 0x8b || typeof DecompressionStream === "undefined") {
            return bytes;
        }
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    }

    async function loadTile(tile) {
        const key = `${tile.z}/${tile.x}/${tile.y}`;
        if (!tileCache.has(key)) {
            const promise = (async () => {
                const template = await getTileTemplate();
                const url = template.replace("{z}", tile.z).replace("{x}", tile.x).replace("{y}", tile.y);
                const response = await fetchWithTimeout(url, 15000);
                if (!response.ok) {
                    throw new Error(`圖磚 ${response.status}`);
                }
                const bytes = await gunzipIfNeeded(new Uint8Array(await response.arrayBuffer()));
                const layers = C.decodeTile(bytes, ["transportation_name"]);
                return (layers.transportation_name || []).map((f) => ({ properties: f.properties, coords: C.featureToLngLat(f, tile) }));
            })();
            tileCache.set(key, promise);
            promise.catch(() => tileCache.delete(key));
        }
        return tileCache.get(key);
    }

    async function lookupRoads(point) {
        const tiles = C.tilesAround(point.lon, point.lat, TILE_ZOOM, 800);
        const lists = await Promise.all(tiles.map(loadTile));
        return C.analyze(lists.flat(), point);
    }

    async function lookupAdmin(point) {
        const key = `${point.lon.toFixed(5)},${point.lat.toFixed(5)}`;
        if (!townCache.has(key)) {
            const response = await fetchWithTimeout(`${NLSC_TOWN}/${point.lon}/${point.lat}`, 8000);
            const xml = new DOMParser().parseFromString(await response.text(), "application/xml");
            const pick = (tag) => ((xml.querySelector(tag) || {}).textContent || "").trim();
            const admin = { city: pick("ctyName"), town: pick("townName"), village: pick("villageName") };
            if (!admin.city) {
                throw new Error("查不到行政區");
            }
            townCache.set(key, admin);
        }
        return townCache.get(key);
    }

    // Nominatim 規定每秒最多一次；拖曳時只在放開後查。
    async function lookupHouse(point) {
        const key = `${point.lon.toFixed(5)},${point.lat.toFixed(5)}`;
        if (!houseCache.has(key)) {
            const wait = lastNominatim + 1100 - Date.now();
            if (wait > 0) {
                await new Promise((resolve) => setTimeout(resolve, wait));
            }
            lastNominatim = Date.now();
            const url = `${NOMINATIM}?format=jsonv2&addressdetails=1&zoom=18&accept-language=zh-TW&lat=${point.lat}&lon=${point.lon}`;
            const response = await fetchWithTimeout(url, 10000);
            if (!response.ok) {
                throw new Error(`Nominatim ${response.status}`);
            }
            const json = await response.json();
            const a = json.address || {};
            houseCache.set(key, {
                road: a.road || "",
                number: a.house_number || "",
                city: a.city || a.county || a.state || "",
                town: a.suburb || a.city_district || a.town || a.village || ""
            });
        }
        return houseCache.get(key);
    }

    // ---------- 查詢 ----------

    function submit(text, options) {
        const parsed = C.parseCoords(text);
        const hint = $("#coord-hint");
        if (!parsed || parsed.error) {
            hint.textContent = (parsed && parsed.error) || "看不出經緯度。";
            hint.dataset.tone = "warn";
            return;
        }
        hint.textContent = parsed.note || "";
        hint.dataset.tone = parsed.note && /不在臺灣/.test(parsed.note) ? "warn" : "";
        locate({ lat: parsed.lat, lon: parsed.lon }, options);
    }

    function locate(point, options) {
        const opts = options || {};
        const id = ++lookupId;
        current = { point, roads: null, admin: null, house: null, errors: {}, pending: { roads: true, admin: true, house: true } };
        $("#coord-input").value = C.formatCoords(point.lat, point.lon);
        history.replaceState(null, "", `#${point.lat.toFixed(6)},${point.lon.toFixed(6)}`);
        render();
        showOnMap(opts.fly !== false);
        updateNext();

        const settle = (name, promise) => promise.then((value) => {
            if (id !== lookupId) return;
            current[name] = value;
        }).catch((error) => {
            if (id !== lookupId) return;
            current.errors[name] = error;
        }).finally(() => {
            if (id !== lookupId) return;
            current.pending[name] = false;
            render();
            if (name === "roads") drawJunctions();
            if (!current.pending.roads && !current.pending.admin) remember();
        });
        settle("roads", lookupRoads(point));
        settle("admin", lookupAdmin(point));
        settle("house", lookupHouse(point));
    }

    function variants() {
        if (!current) return [];
        const list = C.describe(current.admin, current.roads, current.house);
        list.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
        return list;
    }

    // ---------- 畫面 ----------

    function status(name, label) {
        if (current.pending[name]) return `<li class="src loading">${label}查詢中…</li>`;
        if (current.errors[name]) return `<li class="src fail">${label}暫時查不到</li>`;
        return "";
    }

    function render() {
        const box = $("#result");
        if (!current) {
            box.innerHTML = `<div class="empty">
                <p>把行車紀錄器畫面或軟體上的經緯度貼上來，按「轉換」。</p>
                <p class="formats">看得懂：<code>25.047823, 121.517056</code>、<code>N25.0478 E121.5170</code>、<code>25°02'52.2"N 121°31'01.4"E</code>、Google 地圖網址。也可以直接點地圖。</p>
            </div>`;
            renderNearby();
            applyReportOpen();
            return;
        }
        const { point, admin, roads } = current;
        const list = variants();
        const best = list[0];
        const loading = current.pending.roads || current.pending.admin;
        const lat = point.lat.toFixed(6);
        const lon = point.lon.toFixed(6);
        const coords = C.formatCoords(point.lat, point.lon);
        const sources = [status("roads", "道路與路口"), status("admin", "行政區"), status("house", "門牌")].join("");

        let headline;
        if (best) {
            headline = `<div class="headline">
                <p class="eyebrow">${escapeHtml(best.label)}・${escapeHtml(best.hint)}</p>
                <h2>${escapeHtml(best.text)}</h2>
                <button type="button" class="primary copy-main" data-copy="${escapeHtml(best.text)}">複製地點</button>
            </div>`;
        } else if (loading) {
            headline = '<div class="headline"><p class="eyebrow">查詢中</p><h2 class="placeholder">正在找最近的路口…</h2></div>';
        } else {
            headline = '<div class="headline"><p class="eyebrow">查不到</p><h2 class="placeholder">附近找不到道路資料</h2></div>';
        }

        const rows = list.slice(1).map((v) => copyRow(v.label, v.text, v.hint)).join("")
            + copyRow("座標", coords, "原始位置");

        const facts = [];
        if (admin) {
            facts.push(`<div><dt>行政區</dt><dd>${escapeHtml(`${admin.city} ${admin.town} ${admin.village}`)}</dd></div>`);
        }
        if (roads && roads.nearestRoad) {
            facts.push(`<div><dt>最近道路</dt><dd>${escapeHtml(roads.nearestRoad.name)}（${C.formatMeters(roads.nearestRoad.meters)}）</dd></div>`);
        }

        box.innerHTML = `
            ${headline}
            ${sources ? `<ul class="sources">${sources}</ul>` : ""}
            <ul class="variants">${rows}</ul>
            ${facts.length ? `<dl class="facts">${facts.join("")}</dl>` : ""}
            <div class="actions">
                <a class="ghost" href="https://www.google.com/maps/search/?api=1&query=${lat},${lon}" target="_blank" rel="noopener">Google 地圖</a>
                <a class="ghost" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}" target="_blank" rel="noopener">街景</a>
            </div>
            <p class="source-note">道路與門牌：© OpenStreetMap 貢獻者；行政區：內政部國土測繪中心。路口是依道路中心線推算，報案前請對照地圖確認。</p>`;
        renderNearby();
        renderReport(list);
    }

    // 右欄「附近路口」：最近 5 個，點一下地圖移過去。
    function renderNearby() {
        const box = $("#nearby");
        let html;
        if (!current) {
            html = '<p class="nearby-empty">轉換後列出最近 5 個路口，地圖上是藍點。</p>';
        } else if (current.pending.roads) {
            html = '<p class="nearby-empty">查詢中…</p>';
        } else {
            const nearby = current.roads ? current.roads.junctions.slice(0, 5) : [];
            html = nearby.length
                ? `<ol>${nearby.map((j, i) => `<li><button type="button" class="link" data-junction="${i}">${escapeHtml(C.junctionLabel(j.names))}</button><span class="dist">${j.fromJunction ? `在路口${escapeHtml(j.fromJunction)}側 ` : ""}${C.formatMeters(j.meters)}</span></li>`).join("")}</ol>`
                : '<p class="nearby-empty">附近 150 公尺內找不到路口。</p>';
        }
        box.innerHTML = html;
    }

    function copyRow(label, text, hint) {
        return `<li class="variant">
            <span class="variant-label">${escapeHtml(label)}</span>
            <span class="variant-text">${escapeHtml(text)}<small>${escapeHtml(hint || "")}</small></span>
            <button type="button" class="ghost small" data-copy="${escapeHtml(text)}">複製</button>
        </li>`;
    }

    function renderReport(list) {
        applyReportOpen();
        const select = $("#report-location");
        const previous = select.value;
        const options = list.map((v) => ({ value: v.text, label: `${v.label}：${v.text}` }));
        options.push({ value: C.formatCoords(current.point.lat, current.point.lon), label: `座標：${C.formatCoords(current.point.lat, current.point.lon)}` });
        select.innerHTML = options.map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join("");
        // 使用者自己選過才保留；否則跟著用最好的寫法（查詢進行中選項會一直變多）。
        if (current.locationPicked && options.some((o) => o.value === previous)) {
            select.value = previous;
        }
        updateReportText();
    }

    function updateReportText() {
        if (!current) return;
        const direction = $("#report-direction");
        let directionText = direction.value;
        if (directionText === "auto") {
            directionText = current.heading ? `往${current.heading.name}` : "";
        }
        $("#report-text").value = C.reportText({
            time: reportTime(),
            location: $("#report-location").value,
            direction: directionText,
            plate: $("#report-plate").value,
            vehicle: $("#report-vehicle").value,
            violation: $("#report-violation").value,
            note: $("#report-note").value,
            coords: state.includeCoords ? C.formatCoords(current.point.lat, current.point.lon) : ""
        });
    }

    // 日期欄（共用元件）＋時刻 → core 用的 2026-10-21T08:15（只有日期也可以）。
    function reportTime() {
        const date = window.ToolsHubDate ? window.ToolsHubDate.value($("#report-date")) : "";
        if (!date) return "";
        const clock = $("#report-clock").value;
        return clock ? `${date}T${clock}` : date;
    }

    function setReportNow() {
        const [date, clock] = C.localDateTimeValue(new Date()).split("T");
        if (window.ToolsHubDate) {
            window.ToolsHubDate.set($("#report-date"), date);
        } else {
            $("#report-date").value = date.replace(/-/g, "/");
        }
        $("#report-clock").value = clock;
        updateReportText();
    }

    // 「依下一個座標」只在算得出行向時放進選單（共用選單會列出所有 option）。
    function setAutoDirection(name) {
        const select = $("#report-direction");
        let option = select.querySelector('option[value="auto"]');
        if (!name) {
            if (option) {
                const wasAuto = select.value === "auto";
                option.remove();
                if (wasAuto) select.value = "";
            }
            return;
        }
        if (!option) {
            option = document.createElement("option");
            option.value = "auto";
            select.insertBefore(option, select.options[1] || null);
        }
        option.textContent = `往${name}（依下一個座標）`;
        select.value = "auto";
    }

    // 下一個座標：算行向（例如「往西北」）並在地圖上畫一個小點。
    function updateNext() {
        const input = $("#next-input");
        const hint = $("#next-hint");
        current && (current.heading = null);
        const text = input.value.trim();
        if (!text || !current) {
            hint.textContent = "";
            setAutoDirection(null);
            drawNext(null);
            updateReportText();
            return;
        }
        const next = C.parseCoords(text);
        if (!next || next.error) {
            hint.textContent = "下一個座標看不懂，行向沒有計算。";
            hint.dataset.tone = "warn";
            setAutoDirection(null);
            drawNext(null);
            updateReportText();
            return;
        }
        const h = C.heading(current.point, next);
        if (h.meters < 3) {
            hint.textContent = "兩個座標幾乎在同一點，算不出行向（車可能停著）。";
            hint.dataset.tone = "warn";
            setAutoDirection(null);
            drawNext(null);
            updateReportText();
            return;
        }
        current.heading = h;
        hint.textContent = `行向：往${h.name}（移動 ${C.formatMeters(h.meters)}）`;
        hint.dataset.tone = "";
        setAutoDirection(h.name);
        drawNext(next);
        updateReportText();
    }

    // ---------- 卡片收合與檢舉文字卡 ----------

    function applyFolds() {
        CARDS.forEach((id) => {
            const box = document.querySelector(`[data-card="${id}"]`);
            const folded = Boolean(state.folded[id]);
            box.classList.toggle("is-folded", folded);
            box.querySelector(".sm-card-body").hidden = folded;
            const button = box.querySelector("[data-fold]");
            const title = box.querySelector("h2").textContent;
            button.setAttribute("aria-expanded", String(!folded));
            button.setAttribute("aria-label", `${folded ? "展開" : "收合"}「${title}」`);
        });
    }

    // 檢舉文字卡由右下的按鈕打開（記住）；還沒查座標時按鈕不能按。
    function applyReportOpen() {
        const open = Boolean(state.reportOpen && current);
        const button = $("#report-toggle");
        $('[data-card="report"]').hidden = !open;
        button.disabled = !current;
        button.title = current ? "" : "先轉換一個座標";
        button.setAttribute("aria-expanded", String(open));
        button.classList.toggle("is-on", open);
    }

    function remember() {
        const best = variants()[0];
        const item = { lat: current.point.lat, lon: current.point.lon, label: best ? best.text : C.formatCoords(current.point.lat, current.point.lon), at: Date.now() };
        state.recent = [item, ...state.recent.filter((r) => !(Math.abs(r.lat - item.lat) < 1e-6 && Math.abs(r.lon - item.lon) < 1e-6))].slice(0, 10);
        save();
        renderRecent();
    }

    function renderRecent() {
        $("#recent-wrap").hidden = state.recent.length === 0;
        $("#recent").innerHTML = state.recent.map((item, index) => `<button type="button" class="chip" data-recent="${index}" title="${escapeHtml(C.formatCoords(item.lat, item.lon))}">${escapeHtml(item.label)}</button>`).join("");
    }

    async function copy(text, button) {
        const original = button.textContent;
        let ok = false;
        try {
            await navigator.clipboard.writeText(text);
            ok = true;
        } catch (error) {
            // 沒有剪貼簿權限時（例如用 IP 開啟），退回選取文字的作法。
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            ok = document.execCommand("copy");
            area.remove();
        }
        button.textContent = ok ? "已複製" : "無法複製";
        setTimeout(() => {
            button.textContent = original;
        }, 1500);
    }

    // ---------- 地圖 ----------

    function buildStyle() {
        const base = BASEMAPS[state.basemap];
        return {
            version: 8,
            glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
            sources: {
                basemap: { type: "raster", tiles: [base.tiles], tileSize: 256, maxzoom: 19, attribution: `${base.attribution}｜道路 © OpenStreetMap` },
                junctions: { type: "geojson", data: junctionGeojson() },
                trail: { type: "geojson", data: trailGeojson() }
            },
            layers: [
                { id: "basemap", type: "raster", source: "basemap" },
                {
                    id: "trail", type: "line", source: "trail",
                    paint: { "line-color": color("--hub-ca-target"), "line-width": 3, "line-dasharray": [2, 1.5] }
                },
                {
                    id: "junctions", type: "circle", source: "junctions",
                    paint: {
                        "circle-radius": ["case", ["==", ["get", "rank"], 0], 7, 5],
                        "circle-color": color("--hub-ca-junction"),
                        "circle-stroke-color": color("--hub-ca-halo"),
                        "circle-stroke-width": 2
                    }
                },
                {
                    id: "junction-labels", type: "symbol", source: "junctions",
                    filter: ["<", ["get", "rank"], 3],
                    layout: { "text-field": ["get", "label"], "text-size": 12, "text-offset": [0, 1.2], "text-anchor": "top", "text-font": ["Open Sans Regular"], "text-max-width": 10 },
                    paint: { "text-color": color("--hub-ca-junction-text"), "text-halo-color": color("--hub-ca-halo"), "text-halo-width": 2 }
                }
            ]
        };
    }

    function junctionGeojson() {
        const list = current && current.roads ? current.roads.junctions.slice(0, 5) : [];
        return {
            type: "FeatureCollection",
            features: list.map((j, rank) => ({ type: "Feature", properties: { rank, label: C.junctionLabel(j.names) }, geometry: { type: "Point", coordinates: j.lngLat } }))
        };
    }

    function trailGeojson() {
        const next = current && current.next;
        return {
            type: "FeatureCollection",
            features: next ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[current.point.lon, current.point.lat], [next.lon, next.lat]] } }] : []
        };
    }

    function initMap() {
        map = new maplibregl.Map({
            container: "map",
            style: buildStyle(),
            bounds: TAIWAN_BOUNDS,
            fitBoundsOptions: { padding: mapPadding(20) },
            minZoom: 5,
            maxZoom: 19,
            localIdeographFontFamily: "'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
            attributionControl: { compact: true },
            dragRotate: false,
            pitchWithRotate: false
        });
        map.touchZoomRotate.disableRotation();
        map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
        map.on("click", (event) => {
            locate({ lat: round6(event.lngLat.lat), lon: round6(event.lngLat.lng) }, { fly: false });
        });
        map.once("load", () => {
            if (current) {
                showOnMap(true);
                drawJunctions();
            }
        });
    }

    // 電腦版地圖被左右兩欄卡片蓋住，定位時讓紅點落在兩欄中間。
    function mapPadding(extra) {
        const more = extra || 0;
        if (!WIDE.matches) {
            return { top: more, bottom: more, left: more, right: more };
        }
        const left = $(".sm-left");
        const right = $(".sm-right");
        return { top: 16 + more, bottom: 16 + more, left: left.offsetLeft + left.offsetWidth + more, right: window.innerWidth - right.offsetLeft + more };
    }

    function round6(value) {
        return Math.round(value * 1e6) / 1e6;
    }

    function markerElement(kind) {
        const el = document.createElement("div");
        el.className = `target ${kind || ""}`;
        el.innerHTML = '<span class="target-dot"></span>';
        return el;
    }

    function showOnMap(fly) {
        if (!map || !current) return;
        if (!marker) {
            marker = new maplibregl.Marker({ element: markerElement(), draggable: true });
            marker.on("dragend", () => {
                const ll = marker.getLngLat();
                locate({ lat: round6(ll.lat), lon: round6(ll.lng) }, { fly: false });
            });
        }
        marker.setLngLat([current.point.lon, current.point.lat]).addTo(map);
        if (fly) {
            map.flyTo({ center: [current.point.lon, current.point.lat], zoom: Math.max(map.getZoom(), 17), padding: mapPadding(), duration: 800 });
        }
        drawJunctions();
    }

    function drawJunctions() {
        if (!map || !map.isStyleLoaded()) return;
        const source = map.getSource("junctions");
        if (source) source.setData(junctionGeojson());
        const trail = map.getSource("trail");
        if (trail) trail.setData(trailGeojson());
    }

    function drawNext(next) {
        if (current) current.next = next ? { lat: next.lat, lon: next.lon } : null;
        if (!map) return;
        if (next) {
            if (!nextMarker) {
                nextMarker = new maplibregl.Marker({ element: markerElement("next") });
            }
            nextMarker.setLngLat([next.lon, next.lat]).addTo(map);
        } else if (nextMarker) {
            nextMarker.remove();
        }
        drawJunctions();
    }

    function refreshMapColors() {
        if (!map) return;
        map.setStyle(buildStyle());
    }

    // ---------- 綁定 ----------

    function bind() {
        $("#coord-form").addEventListener("submit", (event) => {
            event.preventDefault();
            submit($("#coord-input").value);
        });
        // 貼上就直接轉換。
        $("#coord-input").addEventListener("paste", () => {
            setTimeout(() => submit($("#coord-input").value), 0);
        });
        $("#result").addEventListener("click", (event) => {
            const copyButton = event.target.closest("[data-copy]");
            if (copyButton) {
                copy(copyButton.dataset.copy, copyButton);
            }
        });
        $("#nearby").addEventListener("click", (event) => {
            const junction = event.target.closest("[data-junction]");
            if (junction && map && current && current.roads) {
                const j = current.roads.junctions[Number(junction.dataset.junction)];
                map.flyTo({ center: j.lngLat, zoom: Math.max(map.getZoom(), 17), padding: mapPadding(), duration: 600 });
            }
        });
        document.querySelectorAll("[data-fold]").forEach((button) => {
            button.addEventListener("click", () => {
                const id = button.dataset.fold;
                state.folded = { ...state.folded, [id]: !state.folded[id] };
                save();
                applyFolds();
            });
        });
        $("#report-toggle").addEventListener("click", () => {
            if (!current) return;
            state.reportOpen = !state.reportOpen;
            if (state.reportOpen && state.folded.report) {
                state.folded = { ...state.folded, report: false };
                applyFolds();
            }
            save();
            applyReportOpen();
        });
        $("#zoom-in").addEventListener("click", () => map && map.zoomIn());
        $("#zoom-out").addEventListener("click", () => map && map.zoomOut());
        $("#violation-pick").addEventListener("click", (event) => {
            const button = event.currentTarget;
            const input = $("#report-violation");
            if (!window.ToolsHubMenu) return;
            window.ToolsHubMenu.open(button, VIOLATIONS.map((label) => ({
                label,
                on: input.value === label,
                run: () => {
                    input.value = label;
                    updateReportText();
                }
            })), { align: "end", label: "常見違規事項" });
        });
        $("#report-now").addEventListener("click", setReportNow);
        $("#recent").addEventListener("click", (event) => {
            const button = event.target.closest("[data-recent]");
            if (button) {
                const item = state.recent[Number(button.dataset.recent)];
                $("#coord-hint").textContent = "";
                locate({ lat: item.lat, lon: item.lon });
            }
        });
        $("#recent-clear").addEventListener("click", () => {
            state.recent = [];
            save();
            renderRecent();
        });
        $("#report-location").addEventListener("change", () => {
            if (current) current.locationPicked = true;
        });
        ["#report-location", "#report-date", "#report-clock", "#report-direction", "#report-plate", "#report-vehicle", "#report-violation", "#report-note"].forEach((selector) => {
            $(selector).addEventListener("input", updateReportText);
            $(selector).addEventListener("change", updateReportText);
        });
        $("#next-input").addEventListener("input", updateNext);
        $("#report-coords").checked = state.includeCoords;
        $("#report-coords").addEventListener("change", (event) => {
            state.includeCoords = event.target.checked;
            save();
            updateReportText();
        });
        $("#report-copy").addEventListener("click", (event) => copy($("#report-text").value, event.currentTarget));
        setReportNow();

        document.querySelectorAll("[data-basemap]").forEach((button) => {
            button.setAttribute("aria-checked", String(button.dataset.basemap === state.basemap));
            button.addEventListener("click", () => {
                state.basemap = button.dataset.basemap;
                save();
                document.querySelectorAll("[data-basemap]").forEach((b) => b.setAttribute("aria-checked", String(b === button)));
                const source = map && map.getSource("basemap");
                if (source && source.setTiles) {
                    source.setTiles([BASEMAPS[state.basemap].tiles]);
                }
            });
        });
        window.addEventListener("toolshub:themechange", refreshMapColors);
        window.addEventListener("hashchange", () => {
            const point = readHash();
            if (point && (!current || point.lat !== current.point.lat || point.lon !== current.point.lon)) {
                locate(point);
            }
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !(window.ToolsHubMenu && window.ToolsHubMenu.isOpen())) {
                event.preventDefault();
                $("#coord-input").focus();
            }
        });
    }

    // 網址 #25.047823,121.517056 可以直接打開某個位置。
    function readHash() {
        const match = decodeURIComponent(location.hash.slice(1)).match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        return match ? { lat: Number(match[1]), lon: Number(match[2]) } : null;
    }

    function start() {
        if (!C) {
            $("#result").innerHTML = '<div class="empty warn">讀不到 core.js。</div>';
            return;
        }
        bind();
        applyFolds();
        renderRecent();
        render();
        if (window.maplibregl) {
            initMap();
        } else {
            $("#map").innerHTML = '<p class="map-error">地圖元件載入失敗，轉換仍可使用。</p>';
        }
        const point = readHash();
        if (point) {
            locate(point);
        } else {
            $("#coord-input").focus();
        }
    }

    start();
})();
