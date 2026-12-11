/*
 * 路線 3D 地圖的路口分析（原本是路口預習的 core.js，2026-12-09 搬來）：路線（OSRM 格式，Valhalla 或 OSRM 給的）→ 每個要做動作的地方 → 預習卡。
 * 這裡不碰畫面與網路，Node 測試直接讀（tests/core.test.cjs）。
 *
 * 判斷難不難的依據（台灣的 OpenStreetMap 很少標車道，所以車道建議大多是推算的）：
 * 匝道、岔路、上下高架或國道、左側出口、連續動作（兩個動作靠太近）、多岔路口、斜角或大角度轉彎、
 * 迴轉、圓環、轉彎前同一側還有別的路口（容易轉錯條）。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.RoutePreviewCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const EARTH = 6371008.8;
    const TAIWAN = { minLat: 21.8, maxLat: 26.5, minLon: 118.0, maxLon: 122.5 };
    const COMPASS = ["北", "東北", "東", "東南", "南", "西南", "西", "西北"];

    // ---------- 幾何 ----------

    function rad(deg) {
        return deg * Math.PI / 180;
    }

    function deg(r) {
        return r * 180 / Math.PI;
    }

    // 座標一律 [經度, 緯度]（和 GeoJSON、MapLibre 一樣）。
    function distance(a, b) {
        const dLat = rad(b[1] - a[1]);
        const dLon = rad(b[0] - a[0]);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
        return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
    }

    function bearing(a, b) {
        const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
        const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
        return (deg(Math.atan2(y, x)) + 360) % 360;
    }

    function destination(from, heading, meters) {
        const d = meters / EARTH;
        const lat1 = rad(from[1]);
        const lon1 = rad(from[0]);
        const brg = rad(heading);
        const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
        const lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
        return [deg(lon2), deg(lat2)];
    }

    // b 相對於 a 轉了幾度：正的往右、負的往左（-180～180）。
    function turnAngle(a, b) {
        let d = ((b - a) % 360 + 360) % 360;
        if (d > 180) d -= 360;
        return d;
    }

    function lineLength(coords) {
        let total = 0;
        for (let i = 1; i < coords.length; i += 1) total += distance(coords[i - 1], coords[i]);
        return total;
    }

    // 線的前 meters 公尺。
    function sliceHead(coords, meters) {
        if (coords.length < 2) return coords.slice();
        const out = [coords[0]];
        let left = meters;
        for (let i = 1; i < coords.length; i += 1) {
            const d = distance(coords[i - 1], coords[i]);
            if (d >= left) {
                out.push(destination(coords[i - 1], bearing(coords[i - 1], coords[i]), left));
                return out;
            }
            out.push(coords[i]);
            left -= d;
        }
        return out;
    }

    // 線的最後 meters 公尺。
    function sliceTail(coords, meters) {
        return sliceHead(coords.slice().reverse(), meters).reverse();
    }

    // Google 編碼折線（Valhalla 用 6 位小數，OSRM 預設 5 位）。
    function decodePolyline(text, precision) {
        const factor = 10 ** (precision || 6);
        const out = [];
        let index = 0;
        let lat = 0;
        let lon = 0;
        while (index < text.length) {
            for (let k = 0; k < 2; k += 1) {
                let shift = 0;
                let result = 0;
                let byte;
                do {
                    byte = text.charCodeAt(index) - 63;
                    index += 1;
                    result |= (byte & 0x1f) << shift;
                    shift += 5;
                } while (byte >= 0x20 && index < text.length);
                const value = result & 1 ? ~(result >> 1) : result >> 1;
                if (k === 0) lat += value;
                else lon += value;
            }
            out.push([lon / factor, lat / factor]);
        }
        return out;
    }

    function geometryOf(item, precision) {
        if (!item) return [];
        const g = item.geometry;
        if (typeof g === "string") return decodePolyline(g, precision);
        if (g && Array.isArray(g.coordinates)) return g.coordinates;
        return [];
    }

    // ---------- 文字 ----------

    function formatDistance(meters) {
        if (!Number.isFinite(meters)) return "";
        if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} 公尺`;
        return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} 公里`;
    }

    function formatDuration(seconds) {
        const minutes = Math.max(1, Math.round(seconds / 60));
        if (minutes < 60) return `${minutes} 分`;
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return m ? `${h} 小時 ${m} 分` : `${h} 小時`;
    }

    function compass(heading) {
        return COMPASS[Math.round((((heading % 360) + 360) % 360) / 45) % 8];
    }

    function inTaiwan(lat, lon) {
        return lat >= TAIWAN.minLat && lat <= TAIWAN.maxLat && lon >= TAIWAN.minLon && lon <= TAIWAN.maxLon;
    }

    // 看得懂：「25.03, 121.54」、「N25.03 E121.54」、經緯度寫反、Google 地圖網址（@緯,經、!3d緯!4d經、q=緯,經）。
    function parseLocation(text) {
        const s = String(text || "").trim();
        if (!s) return null;
        const pick = (lat, lon) => {
            let a = Number(lat);
            let b = Number(lon);
            if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
            if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
            if (!inTaiwan(a, b) && inTaiwan(b, a)) [a, b] = [b, a];
            if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
            return { lat: a, lon: b };
        };
        let m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
        if (m) return pick(m[1], m[2]);
        m = s.match(/[?&](?:q|query|ll|destination|daddr)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);
        if (m) return pick(m[1], m[2]);
        m = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
        if (m) return pick(m[1], m[2]);
        m = s.match(/^[NS北]?\s*(-?\d{1,3}\.\d+)\s*[°]?\s*[NS]?\s*[,，\s]\s*[EW東]?\s*(-?\d{1,3}\.\d+)\s*[°]?\s*[EW]?$/i);
        if (m) return pick(m[1], m[2]);
        return null;
    }

    // Google 地圖網址：讀出地點名稱與位置。
    // /maps/place/名稱/…!3d緯!4d經 是地點本身；/maps/search/… 的 @緯,經 只是畫面中心，改用名稱搜尋。
    // 手機分享的短網址（maps.app.goo.gl）要連到 Google 才知道位置，網頁讀不到，回 { short: true }。
    function googleMapsInfo(text) {
        const s = String(text || "").trim();
        if (/^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(s)) return { short: true };
        if (!/^(https?:\/\/)?(www\.)?google\.[a-z.]+\/maps|^(https?:\/\/)?maps\.google\.[a-z.]+/i.test(s)) return null;
        const decode = (t) => {
            try {
                return decodeURIComponent(t.replace(/\+/g, " ")).trim();
            } catch (error) {
                return t.trim();
            }
        };
        let name = "";
        const path = s.match(/\/maps\/(place|search)\/([^/?#@]+)/);
        if (path) name = decode(path[2]);
        if (!name) {
            const q = s.match(/[?&](?:q|query)=([^&#]+)/);
            if (q && !/^-?\d+(\.\d+)?(,|%2C)/i.test(q[1])) name = decode(q[1]);
        }
        const exact = /!3d-?\d/.test(s) || /[?&](?:q|query|ll|destination|daddr)=-?\d/i.test(s);
        const point = path && path[1] === "search" && !exact ? null : parseLocation(s);
        return { name, point };
    }

    // 找不到時退一步再找：去掉括號、空白後面那段、尾巴的通用字（服務中心、大樓、門市…），
    // 還是太長就從後面一次少兩個字（至少留 4 個字）。最多 4 個。
    const GENERIC_TAIL = /(旅客服務中心|遊客中心|服務中心|服務臺|服務台|服務處|管理中心|管理處|管理室|辦公室|辦事處|大樓|大廈|門市|分店|分館|總店|停車場|出入口|入口|出口|大門|正門|側門|櫃[台臺檯])$/;

    function searchFallbacks(text) {
        const q = String(text || "").trim();
        const out = [];
        const add = (t) => {
            const x = t.trim();
            if (x.length >= 2 && x !== q && !out.includes(x)) out.push(x);
        };
        const plain = q.replace(/[（(][^）)]*[）)]/g, " ").replace(/\s+/g, " ").trim();
        add(plain);
        let t = plain;
        if (/\s/.test(t)) {
            t = t.split(" ").slice(0, -1).join(" ");
            add(t);
        }
        while (GENERIC_TAIL.test(t)) {
            t = t.replace(GENERIC_TAIL, "").trim();
            add(t);
        }
        for (let i = 0; i < 2 && t.length > 5 && /[\u3400-\u9fff]$/.test(t); i += 1) {
            t = t.slice(0, -2);
            add(t);
        }
        return out.slice(0, 4);
    }

    // ---------- 路名 ----------

    const FAST_NAME = /高架|快速道路|快速公路|高速公路|國道|系統交流道|轉接道|環東大道|環河快速|特二號/;
    const FAST_REF = /國道|快速|^台?(6[1-8]|7[2-8]|8[2-8])(線|甲|乙)?$/;

    function refList(ref) {
        return String(ref || "").split(/[;；]/).map((r) => r.trim()).filter(Boolean);
    }

    // ref 常是「1; 國道1號」：有中文的比較好懂；只有數字時，國道（motorway）補「國道 N 號」，其他補「台 N 線」。
    function pickRef(ref, motorway) {
        const list = refList(ref);
        if (!list.length) return "";
        const zh = list.find((r) => /[一-鿿]/.test(r) && !/^\d+[甲乙丙]?$/.test(r));
        if (zh) return zh;
        const first = list[0];
        if (/^\d+[甲乙丙]?$/.test(first)) {
            return motorway && /^\d+[甲乙]?$/.test(first) && Number.parseInt(first, 10) < 20 ? `國道${first}號` : `台${first}線`;
        }
        return first;
    }

    function isMotorway(step) {
        const first = step && step.intersections && step.intersections[0];
        return Boolean(first && Array.isArray(first.classes) && first.classes.includes("motorway"));
    }

    function roadLabel(step) {
        if (!step) return "";
        const name = String(step.name || "").trim();
        if (name) return name;
        return pickRef(step.ref, isMotorway(step));
    }

    // 一般交流道（不是系統交流道）的匝道算下平面，不算快速道路。
    function isFast(step) {
        if (!step) return false;
        if (/交流道/.test(step.name || "") && !/系統/.test(step.name || "")) return false;
        if (isMotorway(step)) return true;
        if (FAST_NAME.test(step.name || "")) return true;
        return refList(step.ref).some((r) => FAST_REF.test(r));
    }

    // 快速道路是哪一種：國道、高架（市區快速道路、高架橋）。
    function fastKind(step) {
        if (refList(step && step.ref).some((r) => /國道/.test(r)) || /國道/.test((step && step.name) || "")) return "國道";
        return "高架";
    }

    // 招牌寫的方向；只有數字的是路線編號（例如「1」→ 國道1號）。
    function destinationsOf(step) {
        const raw = String((step && step.destinations) || "").replace(/^[^:]*:\s*/, (m) => (/[一-鿿]/.test(m) ? m : ""));
        return raw.split(/[,;，；]/).map((d) => d.trim()).filter(Boolean)
            .map((d) => (/^\d+[甲乙]?$/.test(d) ? pickRef(d, isFast(step)) : d))
            .filter((d, i, all) => all.indexOf(d) === i);
    }

    // ---------- 路線 → 步驟 ----------

    // 把每一段（經過點會切段）接起來；中間的「抵達／出發」拿掉。
    function flattenSteps(route) {
        const legs = (route && route.legs) || [];
        const out = [];
        legs.forEach((leg, li) => {
            (leg.steps || []).forEach((step, si) => {
                const type = step.maneuver && step.maneuver.type;
                if (type === "arrive" && li < legs.length - 1) return;
                if (type === "depart" && li > 0) return;
                if (type === "exit roundabout" || type === "exit rotary") return;
                out.push(Object.assign({}, step, { leg: li, legStep: si }));
            });
        });
        return out;
    }

    function sideOf(modifier) {
        const m = String(modifier || "");
        if (m === "uturn") return "uturn";
        if (/right/.test(m)) return "right";
        if (/left/.test(m)) return "left";
        return "straight";
    }

    function sideWord(side) {
        return side === "right" ? "右" : side === "left" ? "左" : "";
    }

    // 轉彎前、同一側經過幾個路口（含巷子）：只算最後 range 公尺內的。
    function countOpenings(prev, location, side, range) {
        if (!prev || !Array.isArray(prev.intersections) || (side !== "left" && side !== "right")) return { count: 0, nearest: null };
        let count = 0;
        let nearest = null;
        prev.intersections.slice(1).forEach((x) => {
            if (!Array.isArray(x.bearings) || !Array.isArray(x.location) || !Number.isInteger(x.in)) return;
            const dist = distance(x.location, location);
            if (dist > range || dist < 8) return;
            const heading = (x.bearings[x.in] + 180) % 360;
            const has = x.bearings.some((b, i) => {
                if (i === x.in || i === x.out) return false;
                const rel = ((b - heading) % 360 + 360) % 360;
                return side === "right" ? rel > 20 && rel < 160 : rel > 200 && rel < 340;
            });
            if (has) {
                count += 1;
                nearest = nearest == null ? dist : Math.min(nearest, dist);
            }
        });
        return { count, nearest };
    }

    // 直走時旁邊有沒有角度很接近的岔路（容易跟著偏過去）。
    function nearStraightBranch(x) {
        if (!x || !Array.isArray(x.bearings) || !Number.isInteger(x.in) || !Number.isInteger(x.out)) return false;
        const out = x.bearings[x.out];
        return x.bearings.some((b, i) => i !== x.in && i !== x.out && Math.abs(turnAngle(out, b)) < 35);
    }

    // 路口有幾個方向的路：分隔島兩邊的車道會各算一條，角度相差 30 度內的併成一個方向。
    function roadCount(x) {
        if (!x || !Array.isArray(x.bearings)) return 0;
        const sorted = x.bearings.slice().sort((a, b) => a - b);
        if (!sorted.length) return 0;
        let groups = 1;
        for (let i = 1; i < sorted.length; i += 1) {
            if (sorted[i] - sorted[i - 1] > 30) groups += 1;
        }
        if (groups > 1 && sorted[0] + 360 - sorted[sorted.length - 1] <= 30) groups -= 1;
        return groups;
    }

    function lanesOf(x) {
        if (!x || !Array.isArray(x.lanes) || !x.lanes.length) return null;
        return x.lanes.map((lane) => ({ valid: Boolean(lane.valid || lane.active), indications: Array.isArray(lane.indications) ? lane.indications : [] }));
    }

    function laneRange(lanes) {
        const idx = lanes.map((l, i) => (l.valid ? i + 1 : 0)).filter(Boolean);
        if (!idx.length || idx.length === lanes.length) return "";
        const a = idx[0];
        const b = idx[idx.length - 1];
        return a === b ? `第 ${a} 線` : `第 ${a}～${b} 線`;
    }

    function tag(text, tone) {
        return { text, tone: tone || "" };
    }

    function isRamp(step) {
        const t = step && step.maneuver && step.maneuver.type;
        return t === "on ramp" || t === "off ramp" || t === "fork";
    }

    // 一個步驟 → 一張預習卡。
    function buildCard(steps, i, precision) {
        const s = steps[i];
        const m = s.maneuver || {};
        const prev = steps[i - 1] || null;
        const next = steps[i + 1] || null;
        const type = m.type || "";
        const modifier = m.modifier || "straight";
        const side = sideOf(modifier);
        const sw = sideWord(side);
        const road = roadLabel(s);
        const prevRoad = roadLabel(prev);
        const fastNow = isFast(s);
        const fastPrev = isFast(prev);
        const location = Array.isArray(m.location) ? m.location : [0, 0];
        const headingBefore = Number.isFinite(m.bearing_before) ? m.bearing_before : (Number.isFinite(m.bearing_after) ? m.bearing_after : 0);
        const headingAfter = Number.isFinite(m.bearing_after) ? m.bearing_after : headingBefore;
        const x = (s.intersections && s.intersections[0]) || {};
        const dests = destinationsOf(s).filter((d) => d !== road);
        const exit = String(s.exits || "").split(/[;,]/)[0].trim();
        const approach = prev ? prev.distance : 0;
        const tags = [];
        const lines = [];
        let score = 0;
        let kind = "turn";
        let icon = "straight";
        let title = "";
        let lane = "";

        if (type === "depart") {
            kind = "depart";
            icon = "depart";
            title = "出發";
            lines.push(`沿 ${road || "這條路"} 往${compass(headingAfter)}開`);
        } else if (type === "arrive") {
            kind = "arrive";
            icon = "arrive";
            title = "抵達";
            lines.push(side === "straight" ? "目的地就在前面" : `目的地在${sw}手邊`);
        } else if (type === "roundabout" || type === "rotary" || type === "roundabout turn") {
            kind = "roundabout";
            icon = "roundabout";
            title = m.exit ? `圓環第 ${m.exit} 個出口` : "進圓環";
            score += 3;
            tags.push(tag("圓環", "hard"));
            lines.push(`進圓環後順著繞，${m.exit ? `數到第 ${m.exit} 個出口出去` : "照路名出去"}${road ? `，接 ${road}` : ""}`);
            if (m.exit >= 4) lines.push("出口數可能把只能進、不能出的路也算進去，以路名和地圖為準");
            lane = "進圓環前先放慢，出口前打方向燈";
        } else {
            const rampLike = type === "on ramp" || type === "off ramp" || type === "fork"
                || (fastNow !== fastPrev && /slight/.test(modifier) && type !== "merge");
            if (rampLike) {
                kind = type === "fork" ? "fork" : "ramp";
                const sameRoad = Boolean(road) && road === prevRoad;
                const up = fastNow && !fastPrev;
                const down = !fastNow && fastPrev;
                let verb;
                if (up) verb = `上${fastKind(s)}`;
                else if (down) verb = fastKind(prev) === "國道" ? "下交流道" : "下高架";
                else if (side === "straight") verb = type === "fork" ? "岔路走中間" : `直走接 ${road || "匝道"}`;
                else if (type === "fork") verb = sameRoad ? `岔路靠${sw}，繼續走 ${road}` : `岔路走${sw}邊`;
                else if (fastNow && fastPrev) verb = type === "off ramp" ? `走${sw}邊出口` : `靠${sw}接 ${road || "主線"}`;
                else verb = `靠${sw}走匝道`;
                title = (up || down) && side !== "straight" ? `靠${sw}${verb}` : verb;
                icon = side === "left" ? "fork-left" : side === "right" ? "fork-right" : "straight";
                // 直走接過去、同一條路的岔路比較不會錯。
                if (side === "straight" && !up && !down) score += 1;
                else if (sameRoad && type === "fork") score += 2;
                else score += 3;
                tags.push(tag(type === "fork" ? "岔路" : "匝道", score >= 3 ? "hard" : "mid"));
                if (up) tags.push(tag(`上${fastKind(s)}`, "info"));
                if (down) tags.push(tag("下平面", "info"));
                if (side === "left" && fastPrev && type === "off ramp") {
                    score += 2;
                    tags.push(tag("左側出口", "hard"));
                    lines.push("出口在左邊（少見），別習慣性往右切");
                }
                const where = type === "fork" ? "岔路" : "出口";
                if (side === "straight") lane = "保持在中間的車道，不要跟著兩邊的車流偏出去";
                else if (fastPrev) lane = `${where}前 1 公里就開始往${sw}切，最晚前 500 公尺要在最${sw}邊的車道`;
                else lane = `前 300 公尺先切到${sw}側車道${up ? "，跟著往上的那條" : ""}`;
            } else if (side === "uturn") {
                kind = "uturn";
                icon = "uturn";
                title = "迴轉";
                score += 3;
                tags.push(tag("迴轉", "hard"));
                lane = "提早切到最左線，確認這裡可以迴轉（有些路口禁止迴轉）";
            } else if (type === "merge") {
                kind = "merge";
                icon = side === "left" ? "slight-left" : side === "right" ? "slight-right" : "straight";
                title = `匯入 ${road || "主線"}`;
                score += 1;
                tags.push(tag("匯入車流", "mid"));
                const from = side === "left" ? "左" : "右";
                lane = side === "straight" ? "匯入時注意兩側來車" : `從${from}邊併進去，注意${from}後方來車`;
            } else if (side === "straight") {
                kind = "straight";
                icon = "straight";
                title = "直走";
                if (road && road !== prevRoad) lines.push(`路名變成 ${road}`);
                if (nearStraightBranch(x)) {
                    score += 2;
                    tags.push(tag("旁邊有岔路", "mid"));
                    lane = "旁邊有角度很接近的岔路，保持直走、不要跟著偏";
                }
            } else {
                kind = "turn";
                const slight = /slight/.test(modifier);
                const sharp = /sharp/.test(modifier);
                icon = `${slight ? "slight-" : sharp ? "sharp-" : ""}${side}`;
                if (slight) {
                    title = `靠${sw}走`;
                    score += 1;
                    tags.push(tag("斜角", "mid"));
                } else if (sharp) {
                    title = `大角度${sw}轉`;
                    score += 2;
                    tags.push(tag("急彎", "hard"));
                } else {
                    title = type === "end of road" ? `路底${sw}轉` : `${sw}轉`;
                }
                if (slight) lane = `靠${sw}側車道，注意不要開進旁邊另一條斜的路`;
                else if (side === "right") lane = "前 150 公尺切到最右邊的汽車道";
                else lane = "前 200 公尺切到最左線（有左轉專用道就進去）";

                // 同一側先經過幾個路口？
                if (!slight && !fastPrev && type !== "end of road") {
                    const o = countOpenings(prev, location, side, 300);
                    if (o.count > 0) {
                        lines.push(`${sw}手邊第 ${o.count + 1} 個路口（含巷子）轉，前面 ${o.count} 個先別轉`);
                        if (o.count >= 2 || (o.nearest != null && o.nearest < 60)) {
                            score += 1;
                            tags.push(tag(o.nearest != null && o.nearest < 60 ? "前面路口很近" : `前面還有 ${o.count} 個路口`, "mid"));
                        }
                    } else if (prev) {
                        lines.push(`最後 300 公尺內${sw}手邊第一個路口就轉`);
                    }
                }
            }
        }

        if (road && road !== prevRoad && kind !== "depart" && kind !== "arrive" && kind !== "straight" && !title.includes(road)) {
            lines.unshift(`進 ${road}`);
        }
        if (exit) lines.push(`出口 ${exit}`);
        if (dests.length) lines.push(`看招牌：往 ${dests.join("／")}`);

        // 路口有幾條路。
        const ways = roadCount(x);
        if (ways >= 5 && kind !== "depart" && kind !== "arrive") {
            score += 2;
            tags.push(tag(`${ways} 岔路口`, "hard"));
            lines.push(`這裡有 ${ways} 個方向的路交會，看清楚是哪一條`);
        }

        // 車道資料（有標才有）。
        const lanes = lanesOf(x);
        if (lanes) {
            const range = laneRange(lanes);
            if (range) lane = `${lanes.length} 線道中走${range}（從左數）`;
        }

        // 和上一個動作靠太近。
        const easy = kind === "straight" && score === 0;
        if (prev && !easy && kind !== "arrive" && (prev.maneuver || {}).type !== "depart") {
            const near = fastPrev ? 500 : 150;
            if (approach < near) {
                score += 2;
                tags.push(tag("緊接上一個", "hard"));
                lines.push(`上一個動作做完只有 ${formatDistance(approach)} 就到這裡`);
            }
        }

        // 和下一個動作靠太近：先提醒車道。
        let thenText = "";
        if (next && !easy && kind !== "arrive") {
            const nm = next.maneuver || {};
            const nSide = sideOf(nm.modifier);
            const nextEasy = nm.type === "arrive" || ((nm.type === "new name" || nm.type === "continue") && nSide === "straight");
            // 剛下快速道路時車速還快，也用快速道路的距離。
            const near = fastNow || fastPrev ? 600 : 200;
            if (!nextEasy && s.distance < near && (nSide === "left" || nSide === "right")) {
                const nsw = sideWord(nSide);
                thenText = `接著 ${formatDistance(s.distance)} 內又要往${nsw}，${kind === "depart" ? "一出發" : "轉完"}就待在${nsw}側車道`;
                score += 1;
                if (side !== "straight" && nSide !== side && kind !== "depart") {
                    score += 1;
                    tags.push(tag("要連續切車道", "hard"));
                } else {
                    tags.push(tag("連續動作", "mid"));
                }
            }
        }

        if (kind === "depart" || kind === "arrive") score = 0;
        const level = score >= 3 ? "hard" : score >= 1 ? "mid" : "easy";
        const big = fastPrev || fastNow || kind === "ramp";
        const before = sliceTail(geometryOf(prev, precision), big ? 600 : 250);
        const after = sliceHead(geometryOf(s, precision), big ? 450 : 150);
        const segment = before.concat(after.slice(before.length ? 1 : 0));

        return {
            index: i,
            kind,
            icon,
            title,
            road,
            prevRoad,
            lines,
            lane,
            then: thenText,
            lanes,
            tags,
            score,
            level,
            location,
            headingBefore,
            headingAfter,
            approach,
            approachText: prev && kind !== "depart" ? `沿 ${prevRoad || (isRamp(prev) ? "匝道" : "這條路")} 開 ${formatDistance(approach)}後` : "",
            fast: big,
            segment,
            focus: { center: location, bearing: kind === "depart" ? headingAfter : headingBefore, zoom: big ? 15.9 : 17.4, pitch: 50 },
            streetView: streetViewUrl(location, kind === "depart" ? headingAfter : headingBefore, big ? 90 : 35)
        };
    }

    // 主要走哪幾條路：快速道路優先，否則開最久的兩條。
    function mainRoads(steps) {
        const totals = new Map();
        steps.forEach((s) => {
            const label = roadLabel(s);
            if (!label || /巷|弄/.test(label)) return;
            const prevTotal = totals.get(label) || { d: 0, fast: false };
            totals.set(label, { d: prevTotal.d + (s.distance || 0), fast: prevTotal.fast || isFast(s) });
        });
        const list = [...totals.entries()].map(([name, v]) => ({ name, d: v.d, fast: v.fast }));
        const fast = list.filter((r) => r.fast && r.d > 800).sort((a, b) => b.d - a.d).map((r) => r.name);
        if (fast.length) return fast.slice(0, 3);
        return list.sort((a, b) => b.d - a.d).slice(0, 2).map((r) => r.name);
    }

    function analyze(route, options) {
        const opts = options || {};
        const precision = opts.precision || 6;
        const steps = flattenSteps(route);
        const cards = steps.map((_, i) => buildCard(steps, i, precision));
        const coords = route && route.geometry ? geometryOf(route, precision) : [];
        return {
            cards,
            coords,
            distance: route ? route.distance : 0,
            duration: route ? route.duration : 0,
            hard: cards.filter((c) => c.level === "hard").length,
            mid: cards.filter((c) => c.level === "mid").length,
            roads: mainRoads(steps)
        };
    }

    // 預習要看的卡：mode = hard（只看難的）、mid（難的＋要注意）、all；出發、抵達一定在。
    function pickCards(cards, mode, starred) {
        const keep = mode === "all" ? () => true
            : mode === "mid" ? (c) => c.level !== "easy"
                : (c) => c.level === "hard";
        return cards.filter((c) => c.kind === "depart" || c.kind === "arrive" || keep(c) || (starred && starred(c)));
    }

    // ---------- 筆記：同一個路口、同一個方向進來就算同一個 ----------

    function noteMatches(note, card) {
        return distance([note.lon, note.lat], card.location) < 40 && Math.abs(turnAngle(note.heading, card.headingBefore)) < 45;
    }

    function findNote(notes, card) {
        return (notes || []).find((n) => noteMatches(n, card)) || null;
    }

    // ---------- 網址 ----------

    function pointText(p) {
        return `${Number(p.lat).toFixed(6)},${Number(p.lon).toFixed(6)}`;
    }

    function streetViewUrl(location, heading, back) {
        const at = destination(location, (heading + 180) % 360, back);
        return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at[1].toFixed(6)},${at[0].toFixed(6)}&heading=${Math.round(heading)}&pitch=0&fov=90`;
    }

    // Google 地圖導航：帶著經過點，讓 Google 走同一條路（手機最多 3 個經過點）。
    function googleUrl(trip) {
        const params = [
            "api=1",
            `origin=${encodeURIComponent(pointText(trip.origin))}`,
            `destination=${encodeURIComponent(pointText(trip.destination))}`,
            "travelmode=driving"
        ];
        const vias = (trip.vias || []).slice(0, 3);
        if (vias.length) params.push(`waypoints=${vias.map((v) => encodeURIComponent(pointText(v))).join("%7C")}`);
        return `https://www.google.com/maps/dir/?${params.join("&")}`;
    }

    // 行程寫進網址的 # 後面（傳到手機用）。
    function encodeTrip(trip) {
        const p = new URLSearchParams();
        p.set("o", pointText(trip.origin));
        if (trip.origin.name) p.set("on", trip.origin.name);
        p.set("d", pointText(trip.destination));
        if (trip.destination.name) p.set("dn", trip.destination.name);
        if (trip.vias && trip.vias.length) p.set("v", trip.vias.map(pointText).join(";"));
        if (trip.alt) p.set("a", String(trip.alt));
        return p.toString();
    }

    function decodeTrip(text) {
        const p = new URLSearchParams(String(text || "").replace(/^#/, ""));
        const point = (value, name) => {
            const m = String(value || "").match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
            if (!m) return null;
            const lat = Number(m[1]);
            const lon = Number(m[2]);
            return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, name: name || `${lat.toFixed(5)}, ${lon.toFixed(5)}` } : null;
        };
        const origin = point(p.get("o"), p.get("on"));
        const dest = point(p.get("d"), p.get("dn"));
        if (!origin || !dest) return null;
        const vias = (p.get("v") || "").split(";").filter(Boolean).map((v, i) => point(v, `經過點 ${i + 1}`)).filter(Boolean);
        const alt = Math.max(0, Math.min(2, parseInt(p.get("a") || "0", 10) || 0));
        return { origin, destination: dest, vias, alt };
    }

    // ---------- 速限與測速照相（車道導航外觀，D-151 補充） ----------

    // 路線每個點從起點算起的距離（公尺）。
    function cumulate(coords) {
        const cum = [0];
        for (let i = 1; i < coords.length; i += 1) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i]));
        return cum;
    }

    // 點投影到路線上：回傳 { d（路線距離）, off（離路線幾公尺）, seg（第幾段） }。
    // from、to 限定只找路線距離在這個範圍裡的段（路線會繞回同一個地方時用）。
    function locateOnRoute(coords, cum, point, from, to) {
        const kx = Math.cos(rad(point[1])) * EARTH * Math.PI / 180;
        const ky = EARTH * Math.PI / 180;
        const lo = Number.isFinite(from) ? from : -Infinity;
        const hi = Number.isFinite(to) ? to : Infinity;
        let best = null;
        for (let i = 1; i < coords.length; i += 1) {
            if (cum[i] < lo || cum[i - 1] > hi) continue;
            const ax = (coords[i - 1][0] - point[0]) * kx;
            const ay = (coords[i - 1][1] - point[1]) * ky;
            const bx = (coords[i][0] - point[0]) * kx;
            const by = (coords[i][1] - point[1]) * ky;
            const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
            const t = len2 > 1e-9 ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / len2)) : 0;
            const off = Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t);
            if (!best || off < best.off) best = { d: cum[i - 1] + (cum[i] - cum[i - 1]) * t, off, seg: i - 1 };
        }
        return best;
    }

    // Valhalla trace_attributes 的 edges → 路線每一段的速限（km/h；沒標的是 0）。
    // edges 的 begin_shape_index／end_shape_index 指向送出去的折線點（edge_walk 不會改點）。
    function limitsFromTrace(edges, count) {
        const out = new Array(Math.max(0, count - 1)).fill(0);
        (edges || []).forEach((e) => {
            const kmh = Number(e.speed_limit);
            if (!(kmh > 0 && kmh < 200)) return;
            const a = Math.max(0, e.begin_shape_index | 0);
            const b = Math.min(out.length, e.end_shape_index | 0);
            for (let i = a; i < b; i += 1) out[i] = kmh;
        });
        return out;
    }

    // 路線距離 d 那一段的值（速限）。
    function valueAt(cum, values, d) {
        if (!values || !values.length) return 0;
        let lo = 0;
        let hi = cum.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] <= d) lo = mid;
            else hi = mid;
        }
        return values[Math.min(lo, values.length - 1)] || 0;
    }

    // 在路線上的測速照相：離路線 maxOff 公尺內，而且拍攝方向和路線同向（差 60 度內；雙向、不明的都算）。
    // 知道路線那裡的速限（limits）時，照相點的速限差 30 以上就不算：多半是高架旁邊、底下的平面道路。
    // items：speed-cameras.json 的 [經度, 緯度, 速限, 拍攝方向, 區間]。回傳照路線距離排好的 [{ d, limit, section, lngLat }]。
    function camerasOnRoute(coords, cum, items, maxOff, limits) {
        if (coords.length < 2 || !items || !items.length) return [];
        const reach = maxOff || 25;
        const pad = 0.002;
        let w = Infinity;
        let e = -Infinity;
        let s = Infinity;
        let n = -Infinity;
        coords.forEach((c) => {
            w = Math.min(w, c[0]);
            e = Math.max(e, c[0]);
            s = Math.min(s, c[1]);
            n = Math.max(n, c[1]);
        });
        const out = [];
        items.forEach((it) => {
            const p = [it[0], it[1]];
            if (p[0] < w - pad || p[0] > e + pad || p[1] < s - pad || p[1] > n + pad) return;
            const at = locateOnRoute(coords, cum, p);
            if (!at || at.off > reach) return;
            const heading = it[3];
            if (heading >= 0 && Math.abs(turnAngle(bearing(coords[at.seg], coords[at.seg + 1]), heading)) > 60) return;
            const road = limits ? limits[Math.min(at.seg, limits.length - 1)] : 0;
            if (road && Math.abs(road - it[2]) >= 30) return;
            out.push({ d: at.d, limit: it[2], section: Boolean(it[4]), lngLat: p });
        });
        return out.sort((a, b) => a.d - b.d);
    }

    return {
        cumulate, locateOnRoute, limitsFromTrace, valueAt, camerasOnRoute,
        distance, bearing, destination, turnAngle, lineLength, sliceHead, sliceTail, decodePolyline, geometryOf,
        formatDistance, formatDuration, compass, inTaiwan, parseLocation, googleMapsInfo, searchFallbacks,
        pickRef, roadLabel, isFast, roadCount, fastKind, destinationsOf, flattenSteps, sideOf, countOpenings,
        buildCard, analyze, pickCards, mainRoads, noteMatches, findNote,
        streetViewUrl, googleUrl, encodeTrip, decodeTrip
    };
});
