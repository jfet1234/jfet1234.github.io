/*
 * 路線 3D 地圖的高度計算（原本是路口 3D 預習的 geo.js，2026-12-09 搬來）：開放街圖道路（向量圖塊轉成的 Overpass 格式） → 平面座標、路寬、每個點的高度（高架、匝道坡道、地下道），
 * 把路線貼到正確的那一層（高架和底下平面道路重疊時，靠路的連接關係分辨），找出路口的其他岔路。
 * 不碰畫面與網路；瀏覽器是 window.Route3DGeo，Node 測試用 require。
 * 座標：x 往東、y 往北（公尺），h 是離地高度（公尺）。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.Route3DGeo = api;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const EARTH = 6371008.8;
    const LEVEL = 6.5;          // 一層高架離地多高
    const SLOPE = 0.06;         // 引道坡度（6%）：沒標橋、接在橋後面的路
    const RAMP = 0.08;          // 匝道從平面道路分出去後，最陡的爬升坡度（8%）
    const TUNNEL = -6;          // 地下道路面
    const MAX_SNAP = 16;        // 路線點離道路多遠以內才算在這條路上

    // 每種道路：單向／雙向預設幾線道、每線寬、重要程度。
    const ROADS = {
        motorway: { fast: true, one: 3, two: 6, lane: 3.6, rank: 9 },
        trunk: { fast: true, one: 2, two: 4, lane: 3.5, rank: 8 },
        primary: { one: 2, two: 4, lane: 3.3, rank: 7 },
        secondary: { one: 2, two: 4, lane: 3.2, rank: 6 },
        tertiary: { one: 1, two: 2, lane: 3.2, rank: 5 },
        unclassified: { one: 1, two: 2, lane: 3.0, rank: 3 },
        residential: { one: 1, two: 2, lane: 2.8, rank: 2 },
        living_street: { one: 1, two: 1, lane: 3.0, rank: 1 }
    };

    // ---------- 座標 ----------

    function projector(origin) {
        const lat0 = origin[1] * Math.PI / 180;
        const ky = EARTH * Math.PI / 180;
        const kx = ky * Math.cos(lat0);
        return {
            origin,
            toXY: (p) => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * ky],
            toLL: (q) => [origin[0] + q[0] / kx, origin[1] + q[1] / ky]
        };
    }

    function dist(a, b) {
        return Math.hypot(b.x - a.x, b.y - a.y);
    }

    // 方位角（度，北 0、東 90）→ 單位向量。
    function headingVector(deg) {
        const r = deg * Math.PI / 180;
        return { x: Math.sin(r), y: Math.cos(r) };
    }

    function angleBetween(ax, ay, bx, by) {
        const la = Math.hypot(ax, ay) || 1;
        const lb = Math.hypot(bx, by) || 1;
        const c = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
        return Math.acos(c) * 180 / Math.PI;
    }

    // ---------- 道路 ----------

    function isYes(value) {
        return value != null && value !== "no" && value !== "0" && value !== "false";
    }

    // Overpass 的 elements（out geom，要有 nodes）→ 道路清單。
    function parseRoads(elements, proj) {
        const roads = [];
        (elements || []).forEach((el) => {
            if (!el || el.type !== "way" || !el.tags || !el.tags.highway) return;
            if (!Array.isArray(el.geometry) || !Array.isArray(el.nodes) || el.nodes.length !== el.geometry.length || el.nodes.length < 2) return;
            const t = el.tags;
            const link = /_link$/.test(t.highway);
            const base = t.highway.replace(/_link$/, "");
            const spec = ROADS[base];
            if (!spec) return;
            const reversed = t.oneway === "-1";
            const oneway = reversed || t.oneway === "yes" || t.oneway === "1" || t.oneway === "true"
                || t.highway === "motorway" || t.junction === "roundabout" || (link && t.oneway !== "no");
            const tagLanes = parseInt(t.lanes, 10);
            const lanes = tagLanes >= 1 && tagLanes <= 12 ? tagLanes : link ? 1 : oneway ? spec.one : spec.two;
            const fast = Boolean(spec.fast);
            const laneWidth = link ? 3.6 : spec.lane;
            const shoulder = fast ? 1.2 : 0.4;
            const bridge = isYes(t.bridge);
            const tunnel = isYes(t.tunnel);
            const layerTag = parseInt(t.layer, 10);
            const layer = Number.isFinite(layerTag) ? layerTag : bridge ? 1 : tunnel ? -1 : 0;
            let nodes = el.nodes.slice();
            let geom = el.geometry.map((g) => proj.toXY([g.lon, g.lat]));
            if (reversed) {
                nodes = nodes.reverse();
                geom = geom.reverse();
            }
            roads.push({
                id: el.id,
                highway: t.highway,
                base,
                link,
                fast,
                rank: spec.rank,
                oneway,
                lanes,
                laneWidth,
                shoulder,
                width: lanes * laneWidth + shoulder * 2,
                bridge,
                tunnel,
                layer,
                name: t.name || "",
                ref: t.ref || "",
                turnLanes: t["turn:lanes"] || "",
                nodes,
                pts: geom.map((p) => ({ x: p[0], y: p[1], h: 0 }))
            });
        });
        return roads;
    }

    function roadName(road) {
        if (!road) return "";
        if (road.name) return road.name;
        if (road.ref) return road.ref;
        return road.link ? "匝道" : "";
    }

    // 這條路本身在哪一層：橋＝第幾層高架，地下道＝地下，其他在地面。
    function levelOf(road) {
        if (road.bridge) return road.layer <= 0 ? 1 : road.layer * LEVEL;
        if (road.tunnel) return TUNNEL;
        return 0;
    }

    // 路網：節點 → 相連的邊、經過的道路。
    function buildGraph(roads) {
        const edges = new Map();
        const byNode = new Map();
        const add = (a, b, d) => {
            if (!edges.has(a)) edges.set(a, []);
            edges.get(a).push({ to: b, d });
        };
        roads.forEach((r) => {
            r.nodes.forEach((n) => {
                if (!byNode.has(n)) byNode.set(n, new Set());
                byNode.get(n).add(r);
            });
            for (let i = 1; i < r.nodes.length; i += 1) {
                const d = dist(r.pts[i - 1], r.pts[i]);
                add(r.nodes[i - 1], r.nodes[i], d);
                add(r.nodes[i], r.nodes[i - 1], d);
            }
        });
        return { edges, byNode };
    }

    // 高度：橋和地下道的點固定在那一層；沒標橋的路（引道、匝道坡段）從相連的橋往外按坡度降到地面。
    // 一般路口（三條以上的路交會）只接值、不再往外傳，免得旁邊的平面道路被抬高；匝道系統內的分岔照樣傳。
    function assignHeights(roads) {
        const graph = buildGraph(roads);
        const fixed = new Map();
        roads.forEach((r) => {
            r.level = levelOf(r);
            if (r.level === 0) return;
            r.nodes.forEach((n) => {
                const old = fixed.get(n);
                if (old == null || Math.abs(r.level) > Math.abs(old)) fixed.set(n, r.level);
            });
        });
        const passable = (n) => {
            const list = graph.edges.get(n) || [];
            if (list.length <= 2) return true;
            return [...(graph.byNode.get(n) || [])].every((r) => r.link || r.fast || r.level !== 0);
        };
        const spread = (sign) => {
            const best = new Map();
            const open = [];
            fixed.forEach((h, n) => {
                if (h * sign > 0) {
                    best.set(n, h * sign);
                    open.push(n);
                }
            });
            const done = new Set();
            while (open.length) {
                let k = 0;
                for (let i = 1; i < open.length; i += 1) if (best.get(open[i]) > best.get(open[k])) k = i;
                const u = open.splice(k, 1)[0];
                if (done.has(u)) continue;
                done.add(u);
                const value = best.get(u);
                (graph.edges.get(u) || []).forEach((e) => {
                    if (fixed.has(e.to)) return;
                    const v = value - SLOPE * e.d;
                    if (v <= 0.05 || v <= (best.get(e.to) || 0)) return;
                    best.set(e.to, v);
                    if (passable(e.to)) open.push(e.to);
                });
            }
            return best;
        };
        // 橋的端點直接接在平面道路中間（平面路穿過這個點繼續走）：那是匝道起點，要貼地，
        // 橋本身從這裡按坡度爬上去，平面道路也不會被抬高。
        const anchors = new Set();
        fixed.forEach((h, n) => {
            const through = [...(graph.byNode.get(n) || [])].some((r) => r.level === 0 && !r.link && !r.fast
                && r.nodes.indexOf(n) > 0 && r.nodes.indexOf(n) < r.nodes.length - 1);
            if (through) anchors.add(n);
        });
        anchors.forEach((n) => fixed.delete(n));
        const up = spread(1);
        const down = spread(-1);
        const cap = new Map();
        const open = [...anchors];
        anchors.forEach((n) => cap.set(n, 0));
        while (open.length) {
            let k = 0;
            for (let i = 1; i < open.length; i += 1) if (cap.get(open[i]) < cap.get(open[k])) k = i;
            const u = open.splice(k, 1)[0];
            const base = cap.get(u);
            (graph.edges.get(u) || []).forEach((e) => {
                const v = base + RAMP * e.d;
                if (v < LEVEL * 3 && v < (cap.has(e.to) ? cap.get(e.to) : Infinity)) {
                    cap.set(e.to, v);
                    open.push(e.to);
                }
            });
        }
        const heightOf = (n) => {
            let h;
            if (fixed.has(n)) h = fixed.get(n);
            else {
                const a = up.get(n) || 0;
                const b = down.get(n) || 0;
                h = a >= b ? a : -b;
            }
            const limit = cap.has(n) ? cap.get(n) : Infinity;
            return Math.sign(h) * Math.min(Math.abs(h), limit);
        };
        roads.forEach((r) => {
            r.pts.forEach((p, i) => {
                p.h = heightOf(r.nodes[i]);
            });
            r.top = Math.max(...r.pts.map((p) => p.h));
        });
        return graph;
    }

    // ---------- 路線 ----------

    // 折線每隔 step 公尺取一點；s 是從起點算的距離。
    function resample(line, step) {
        const out = [];
        if (!line.length) return out;
        let s = 0;
        out.push({ x: line[0].x, y: line[0].y, s: 0 });
        let next = step;
        for (let i = 1; i < line.length; i += 1) {
            const a = line[i - 1];
            const b = line[i];
            const len = dist(a, b);
            while (len > 0 && next <= s + len) {
                const t = (next - s) / len;
                out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: next });
                next += step;
            }
            s += len;
        }
        const last = line[line.length - 1];
        if (s - out[out.length - 1].s > 0.5) out.push({ x: last.x, y: last.y, s });
        return out;
    }

    function segmentsOf(roads) {
        const segs = [];
        roads.forEach((r) => {
            for (let i = 1; i < r.pts.length; i += 1) {
                const a = r.pts[i - 1];
                const b = r.pts[i];
                const len = dist(a, b);
                if (len < 0.01) continue;
                segs.push({ road: r, i, a, b, len, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len });
            }
        });
        return segs;
    }

    function project(seg, p) {
        const t = Math.max(0, Math.min(1, ((p.x - seg.a.x) * seg.dx + (p.y - seg.a.y) * seg.dy) / seg.len));
        const x = seg.a.x + (seg.b.x - seg.a.x) * t;
        const y = seg.a.y + (seg.b.y - seg.a.y) * t;
        return { x, y, t, d: Math.hypot(p.x - x, p.y - y), h: seg.a.h + (seg.b.h - seg.a.h) * t };
    }

    function sharesNode(a, b, cache) {
        if (a === b) return true;
        const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
        if (cache.has(key)) return cache.get(key);
        const set = new Set(a.nodes);
        const yes = b.nodes.some((n) => set.has(n));
        cache.set(key, yes);
        return yes;
    }

    // 路線貼到道路上：每個點找方向相符的候選路段，再用「同一條路或相連的路最便宜」挑出整條最合理的走法，
    // 所以高架和正下方的平面道路方向一樣時，也能從上匝道那一刻起一直留在高架上。
    function matchRoute(points, roads) {
        const segs = segmentsOf(roads);
        const cache = new Map();
        const steps = points.map((p, i) => {
            const a = points[Math.max(0, i - 1)];
            const b = points[Math.min(points.length - 1, i + 1)];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const cands = [];
            segs.forEach((seg) => {
                // 先用外框快篩。
                if (Math.min(seg.a.x, seg.b.x) - MAX_SNAP > p.x || Math.max(seg.a.x, seg.b.x) + MAX_SNAP < p.x) return;
                if (Math.min(seg.a.y, seg.b.y) - MAX_SNAP > p.y || Math.max(seg.a.y, seg.b.y) + MAX_SNAP < p.y) return;
                const q = project(seg, p);
                if (q.d > MAX_SNAP) return;
                let ang = angleBetween(dx, dy, seg.dx, seg.dy);
                if (!seg.road.oneway) ang = Math.min(ang, 180 - ang);
                if (ang > 45) return;
                cands.push({ road: seg.road, h: q.h, d: q.d, cost: (q.d * q.d) / 8 + ang / 30 });
            });
            cands.sort((x, y) => x.cost - y.cost);
            const keep = cands.slice(0, 6);
            keep.push({ road: null, h: null, d: MAX_SNAP, cost: 12 });
            return keep;
        });
        // 動態規劃（Viterbi）。
        const n = steps.length;
        if (!n) return [];
        const total = steps.map((list) => list.map(() => Infinity));
        const back = steps.map((list) => list.map(() => -1));
        steps[0].forEach((c, j) => {
            total[0][j] = c.cost;
        });
        for (let i = 1; i < n; i += 1) {
            steps[i].forEach((c, j) => {
                steps[i - 1].forEach((p, k) => {
                    let move = 0;
                    if (!c.road || !p.road) move = c.road === p.road ? 0 : 2;
                    else if (c.road !== p.road) move = sharesNode(c.road, p.road, cache) ? 1 : 25;
                    const v = total[i - 1][k] + move + c.cost;
                    if (v < total[i][j]) {
                        total[i][j] = v;
                        back[i][j] = k;
                    }
                });
            });
        }
        let j = 0;
        total[n - 1].forEach((v, k) => {
            if (v < total[n - 1][j]) j = k;
        });
        const pick = new Array(n);
        for (let i = n - 1; i >= 0; i -= 1) {
            pick[i] = steps[i][j];
            j = back[i][j];
        }
        // 沒貼到路的點：用前後的高度補；最後稍微抹平。
        const hs = pick.map((c) => (c.road ? c.h : null));
        for (let i = 0; i < n; i += 1) {
            if (hs[i] != null) continue;
            let a = i - 1;
            while (a >= 0 && hs[a] == null) a -= 1;
            let b = i + 1;
            while (b < n && pick[b].road == null) b += 1;
            const ha = a >= 0 ? hs[a] : null;
            const hb = b < n ? pick[b].h : null;
            hs[i] = ha != null && hb != null ? ha + (hb - ha) * (i - a) / (b - a) : (ha != null ? ha : hb != null ? hb : 0);
        }
        return points.map((p, i) => {
            let sum = 0;
            let count = 0;
            for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k += 1) {
                sum += hs[k];
                count += 1;
            }
            const road = pick[i].road;
            return { x: p.x, y: p.y, s: p.s, h: sum / count, road };
        });
    }

    // 路線上距離 s 的位置與方向（線性內插）。
    function along(path, s) {
        if (!path.length) return { x: 0, y: 0, h: 0, dx: 0, dy: 1 };
        const total = path[path.length - 1].s;
        const target = Math.max(0, Math.min(total, s));
        let lo = 0;
        let hi = path.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (path[mid].s <= target) lo = mid;
            else hi = mid;
        }
        const a = path[lo];
        const b = path[hi];
        const t = b.s > a.s ? (target - a.s) / (b.s - a.s) : 0;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            h: a.h + (b.h - a.h) * t,
            dx: (b.x - a.x) / len,
            dy: (b.y - a.y) / len,
            road: t < 0.5 ? a.road : b.road
        };
    }

    // 路線上離某點最近的位置（回傳 s）。
    function nearestS(path, x, y) {
        let best = 0;
        let bestD = Infinity;
        for (let i = 1; i < path.length; i += 1) {
            const a = path[i - 1];
            const b = path[i];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len < 1e-6) continue;
            const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (len * len)));
            const px = a.x + (b.x - a.x) * t;
            const py = a.y + (b.y - a.y) * t;
            const d = Math.hypot(x - px, y - py);
            if (d < bestD) {
                bestD = d;
                best = a.s + (b.s - a.s) * t;
            }
        }
        return best;
    }

    // 轉彎往哪邊：左 1、右 -1、直走 0（core.js 的 icon）。
    function sideOfIcon(icon) {
        if (/left/.test(icon || "") || icon === "uturn") return 1;
        if (/right/.test(icon || "")) return -1;
        return 0;
    }

    // 車子實際開的線：雙向道路走右半邊；轉彎、岔路、出口前慢慢切到要轉的那一側車道，轉過去之後再回到新道路上。
    // 道路資料只有中心線，所以這是依車道數推出來的位置。
    function laneShift(path, sTurn, side, fast) {
        const n = path.length;
        if (!n) return [];
        const wStart = fast ? 480 : 170;
        const wEnd = fast ? 220 : 60;
        const after = fast ? 60 : 25;
        const baseOf = (r) => (r && !r.oneway ? -(r.lanes * r.laneWidth) / 4 : 0);
        let iTurn = 0;
        for (let i = 0; i < n; i += 1) if (path[i].s <= sTurn - 2) iTurn = i;
        let rT = null;
        for (let i = iTurn; i >= 0 && path[iTurn].s - path[i].s < 60; i -= 1) {
            if (path[i].road) {
                rT = path[i].road;
                break;
            }
        }
        let target = 0;
        if (rT && side) {
            const full = rT.lanes * rT.laneWidth;
            const lw = rT.laneWidth;
            if (rT.oneway) target = side > 0 ? full / 2 - lw / 2 : -full / 2 + lw / 2;
            else target = side > 0 ? -lw / 2 : -full / 2 + lw / 2;
        }
        const raw = path.map((p) => baseOf(p.road));
        const base = raw.map((_, i) => {
            let sum = 0;
            let count = 0;
            for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k += 1) {
                sum += raw[k];
                count += 1;
            }
            return sum / count;
        });
        return path.map((p, i) => {
            const d = sTurn - p.s;
            let k = 0;
            if (side) {
                if (d > wStart) k = 0;
                else if (d > wEnd) k = (wStart - d) / (wStart - wEnd);
                else if (d >= 0) k = 1;
                else k = Math.max(0, 1 + d / after);
                k = k * k * (3 - 2 * k);
            }
            const lat = base[i] * (1 - k) + target * k;
            const a = path[Math.max(0, i - 1)];
            const b = path[Math.min(n - 1, i + 1)];
            const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const nx = -(b.y - a.y) / len;
            const ny = (b.x - a.x) / len;
            return { x: p.x + nx * lat, y: p.y + ny * lat, h: p.h, s: p.s, road: p.road, lat };
        });
    }

    // 路口的其他方向：沿每個方位走 reach 公尺，找最近、方向往外的道路；out 是路線要走的那個。
    function branchesAt(roads, center, bearings, inIndex, outIndex, reach, routeRoads) {
        const segs = segmentsOf(roads);
        const result = [];
        (bearings || []).forEach((b, i) => {
            if (i === inIndex) return;
            const v = headingVector(b);
            let best = null;
            [reach, reach * 0.6, reach * 1.4].some((r) => {
                const target = { x: center.x + v.x * r, y: center.y + v.y * r };
                segs.forEach((seg) => {
                    const q = project(seg, target);
                    if (q.d > 18) return;
                    // 道路方向要大致順著這個方位往外。
                    let ang = angleBetween(v.x, v.y, seg.dx, seg.dy);
                    if (!seg.road.oneway) ang = Math.min(ang, 180 - ang);
                    if (ang > 55) return;
                    const onRoute = routeRoads && routeRoads.has(seg.road);
                    if (i !== outIndex && onRoute) return;
                    const cost = q.d + ang / 6 + (i === outIndex && onRoute ? -6 : 0);
                    if (!best || cost < best.cost) best = { cost, x: q.x, y: q.y, h: q.h, road: seg.road };
                });
                return best;
            });
            result.push({
                bearing: b,
                route: i === outIndex,
                x: best ? best.x : center.x + v.x * reach,
                y: best ? best.y : center.y + v.y * reach,
                h: best ? best.h : 0,
                name: best ? roadName(best.road) : "",
                found: Boolean(best)
            });
        });
        return result;
    }

    // 兩點以上的路線範圍（含邊界）→ Overpass 用的 [南, 西, 北, 東]。
    function bboxOf(coords, margin) {
        let minLon = Infinity;
        let minLat = Infinity;
        let maxLon = -Infinity;
        let maxLat = -Infinity;
        coords.forEach((c) => {
            minLon = Math.min(minLon, c[0]);
            maxLon = Math.max(maxLon, c[0]);
            minLat = Math.min(minLat, c[1]);
            maxLat = Math.max(maxLat, c[1]);
        });
        const dLat = margin / 111195;
        const dLon = margin / (111195 * Math.cos(((minLat + maxLat) / 2) * Math.PI / 180));
        return [minLat - dLat, minLon - dLon, maxLat + dLat, maxLon + dLon];
    }

    // 建物：外框（平面座標，逆時針）與高度。
    function parseBuildings(elements, proj, limit) {
        const out = [];
        (elements || []).forEach((el) => {
            if (!el || el.type !== "way" || !el.tags || !el.tags.building || !Array.isArray(el.geometry) || el.geometry.length < 4) return;
            const pts = el.geometry.map((g) => proj.toXY([g.lon, g.lat]));
            const first = pts[0];
            const last = pts[pts.length - 1];
            if (first[0] === last[0] && first[1] === last[1]) pts.pop();
            if (pts.length < 3) return;
            let area = 0;
            for (let i = 0; i < pts.length; i += 1) {
                const a = pts[i];
                const b = pts[(i + 1) % pts.length];
                area += a[0] * b[1] - b[0] * a[1];
            }
            if (area < 0) pts.reverse();
            const t = el.tags;
            const tagH = parseFloat(t.height);
            const levels = parseFloat(t["building:levels"]);
            let height = Number.isFinite(tagH) && tagH > 0 ? tagH : Number.isFinite(levels) && levels > 0 ? levels * 3.3 : 0;
            if (!height) height = /house|detached|garage|shed|roof/.test(t.building) ? 6 : /apartments|residential|commercial|office|hotel/.test(t.building) ? 21 : 10;
            out.push({ id: el.id, pts: pts.map((p) => ({ x: p[0], y: p[1] })), height: Math.min(height, 250), area: Math.abs(area) / 2 });
        });
        out.sort((a, b) => b.area - a.area);
        return out.slice(0, limit || 1200);
    }

    // 一整個路口場景：道路、高度、建物、路線（貼好高度）與路口位置。
    // card：core.js 的路口卡（segment、location）；step：路線服務的那一步（intersections 有各方位）。
    function buildScene(elements, card, step) {
        const proj = projector(card.location);
        const roads = parseRoads(elements, proj);
        const graph = assignHeights(roads);
        // 路口節點（三條以上的邊交會）：畫標線時在這附近斷開。
        const junctions = new Set();
        graph.edges.forEach((list, n) => {
            if (list.length >= 3) junctions.add(n);
        });
        const buildings = parseBuildings(elements, proj);
        const raw = (card.segment || []).map((c) => {
            const q = proj.toXY(c);
            return { x: q[0], y: q[1] };
        });
        const path = matchRoute(resample(raw, 4), roads);
        const sTurn = nearestS(path, 0, 0);
        // 轉過去之後才走的路（排除在「不要走」之外）；轉之前的路可能直直延伸成錯的那條，不排除。
        const routeRoads = new Set(path.filter((p) => p.s > sTurn + 8).map((p) => p.road).filter(Boolean));
        path.filter((p) => p.s < sTurn - 8).forEach((p) => routeRoads.delete(p.road));
        const x = step && step.intersections && step.intersections[0];
        const reach = card.fast ? 110 : 40;
        const branches = x && Array.isArray(x.bearings)
            ? branchesAt(roads, along(path, sTurn), x.bearings, Number.isInteger(x.in) ? x.in : -1, Number.isInteger(x.out) ? x.out : -1, reach, routeRoads)
            : [];
        const approachRoad = along(path, Math.max(0, sTurn - 30)).road || null;
        const side = sideOfIcon(card.icon);
        const drive = laneShift(path, sTurn, side, Boolean(card.fast));
        return {
            proj,
            roads,
            junctions,
            buildings,
            path,
            drive,
            side,
            sTurn,
            length: path.length ? path[path.length - 1].s : 0,
            branches,
            approach: approachRoad ? { name: roadName(approachRoad), lanes: approachRoad.lanes, oneway: approachRoad.oneway, turnLanes: approachRoad.turnLanes } : null,
            maxHeight: Math.max(0, ...path.map((p) => p.h)),
            minHeight: Math.min(0, ...path.map((p) => p.h))
        };
    }

    return {
        LEVEL, SLOPE, RAMP, ROADS,
        projector, headingVector, angleBetween, parseRoads, roadName, levelOf, assignHeights,
        resample, matchRoute, along, nearestS, sideOfIcon, laneShift, branchesAt, bboxOf, parseBuildings, buildScene
    };
});
