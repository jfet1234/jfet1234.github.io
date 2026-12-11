/*
 * 路線 3D 地圖：讀 OpenFreeMap 的向量圖塊（Mapbox Vector Tile，OpenMapTiles 格式），
 * 把道路（transportation）轉成 geo.js 吃的格式（像 Overpass 的 way：nodes、geometry、tags）。
 * 圖塊沒有 OSM 節點編號：同一個座標（四捨五入到約 0.1 公尺）當同一個節點，相連的路就接得起來。
 * 路名在另一層（transportation_name），依位置與方向配到道路上。
 * 不碰畫面與網路；瀏覽器是 window.RouteMapTiles，Node 測試用 require。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.RouteMapTiles = api;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const ZOOM = 14;

    // ---------- protobuf ----------

    function Reader(bytes) {
        this.b = bytes;
        this.pos = 0;
    }

    Reader.prototype.varint = function () {
        let result = 0;
        let mul = 1;
        for (;;) {
            const byte = this.b[this.pos++];
            result += (byte & 0x7f) * mul;
            if (byte < 0x80) return result;
            mul *= 128;
        }
    };

    Reader.prototype.skip = function (wire) {
        if (wire === 0) this.varint();
        else if (wire === 1) this.pos += 8;
        else if (wire === 2) this.pos += this.varint();
        else if (wire === 5) this.pos += 4;
        else throw new Error(`不認得的欄位型態 ${wire}`);
    };

    Reader.prototype.packed = function () {
        const end = this.varint() + this.pos;
        const out = [];
        while (this.pos < end) out.push(this.varint());
        return out;
    };

    Reader.prototype.string = function () {
        const len = this.varint();
        const s = utf8(this.b, this.pos, this.pos + len);
        this.pos += len;
        return s;
    };

    function utf8(b, start, end) {
        if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(b.subarray(start, end));
        return Buffer.from(b.buffer, b.byteOffset + start, end - start).toString("utf8");
    }

    function zigzag(n) {
        return n % 2 === 1 ? -(n + 1) / 2 : n / 2;
    }

    function readValue(r) {
        const end = r.varint() + r.pos;
        let value = null;
        while (r.pos < end) {
            const tag = r.varint();
            const field = Math.floor(tag / 8);
            const wire = tag & 7;
            if (field === 1) value = r.string();
            else if (field === 2) {
                value = new DataView(r.b.buffer, r.b.byteOffset + r.pos, 4).getFloat32(0, true);
                r.pos += 4;
            } else if (field === 3) {
                value = new DataView(r.b.buffer, r.b.byteOffset + r.pos, 8).getFloat64(0, true);
                r.pos += 8;
            } else if (field === 4 || field === 5) value = r.varint();
            else if (field === 6) value = zigzag(r.varint());
            else if (field === 7) value = Boolean(r.varint());
            else r.skip(wire);
        }
        return value;
    }

    function readFeature(r) {
        const end = r.varint() + r.pos;
        const f = { id: 0, tags: [], type: 0, geometry: [] };
        while (r.pos < end) {
            const tag = r.varint();
            const field = Math.floor(tag / 8);
            const wire = tag & 7;
            if (field === 1) f.id = r.varint();
            else if (field === 2) f.tags = r.packed();
            else if (field === 3) f.type = r.varint();
            else if (field === 4) f.geometry = r.packed();
            else r.skip(wire);
        }
        return f;
    }

    // 指令序列 → 線段陣列（每段是 [[x, y], ...]，圖塊座標）。
    function lines(cmds) {
        const out = [];
        let x = 0;
        let y = 0;
        let cur = null;
        let i = 0;
        while (i < cmds.length) {
            const c = cmds[i++];
            const id = c & 7;
            const count = c >> 3;
            if (id === 7) {
                if (cur && cur.length) cur.push(cur[0].slice());
                continue;
            }
            for (let k = 0; k < count; k += 1) {
                x += zigzag(cmds[i++]);
                y += zigzag(cmds[i++]);
                if (id === 1) {
                    cur = [];
                    out.push(cur);
                }
                cur.push([x, y]);
            }
        }
        return out;
    }

    // 只解要用的圖層：{ 圖層名: { extent, features: [{ type, props, lines }] } }
    function decode(buffer, wanted) {
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        const r = new Reader(bytes);
        const layers = {};
        while (r.pos < bytes.length) {
            const tag = r.varint();
            if (Math.floor(tag / 8) !== 3) {
                r.skip(tag & 7);
                continue;
            }
            const end = r.varint() + r.pos;
            let name = "";
            let extent = 4096;
            const keys = [];
            const values = [];
            const raw = [];
            while (r.pos < end) {
                const t = r.varint();
                const field = Math.floor(t / 8);
                const wire = t & 7;
                if (field === 1) name = r.string();
                else if (field === 2) raw.push(readFeature(r));
                else if (field === 3) keys.push(r.string());
                else if (field === 4) values.push(readValue(r));
                else if (field === 5) extent = r.varint();
                else r.skip(wire);
            }
            if (wanted && !wanted.includes(name)) continue;
            layers[name] = {
                extent,
                features: raw.map((f) => {
                    const props = {};
                    for (let k = 0; k + 1 < f.tags.length; k += 2) props[keys[f.tags[k]]] = values[f.tags[k + 1]];
                    return { id: f.id, type: f.type, props, lines: lines(f.geometry) };
                })
            };
        }
        return layers;
    }

    // ---------- 圖塊座標 ----------

    function tileOf(lon, lat, z) {
        const n = 2 ** z;
        const r = lat * Math.PI / 180;
        return { x: (lon + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n };
    }

    function lonLat(z, tx, ty, px, py, extent) {
        const n = 2 ** z;
        const x = tx + px / extent;
        const y = ty + py / extent;
        return [x / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI];
    }

    // bbox [南, 西, 北, 東] → 要抓的圖塊。
    function tilesFor(bbox, z) {
        const zoom = z || ZOOM;
        const a = tileOf(bbox[1], bbox[2], zoom);
        const b = tileOf(bbox[3], bbox[0], zoom);
        const out = [];
        for (let x = Math.floor(a.x); x <= Math.floor(b.x); x += 1) {
            for (let y = Math.floor(a.y); y <= Math.floor(b.y); y += 1) out.push({ z: zoom, x, y });
        }
        return out;
    }

    // ---------- 轉成 geo.js 的道路 ----------

    const CLASSES = { motorway: "motorway", trunk: "trunk", primary: "primary", secondary: "secondary", tertiary: "tertiary", minor: "residential" };

    function nameOf(props) {
        return props["name:zh-Hant"] || props["name:zh"] || props.name || "";
    }

    // tiles：[{ z, x, y, layers }]（layers 是 decode 的結果）。
    function toElements(tiles) {
        const ids = new Map();
        const nodeId = (ll) => {
            const key = `${Math.round(ll[0] * 1e6)},${Math.round(ll[1] * 1e6)}`;
            if (!ids.has(key)) ids.set(key, ids.size + 1);
            return ids.get(key);
        };
        const named = [];
        const ways = [];
        const seen = new Set();
        let wayId = 0;
        tiles.forEach((t) => {
            const names = t.layers.transportation_name;
            if (names) {
                names.features.forEach((f) => {
                    const name = nameOf(f.props);
                    if (!name) return;
                    f.lines.forEach((ln) => named.push({ name, ref: f.props.ref || "", pts: ln.map((p) => lonLat(t.z, t.x, t.y, p[0], p[1], names.extent)) }));
                });
            }
            const roads = t.layers.transportation;
            if (!roads) return;
            roads.features.forEach((f) => {
                const p = f.props;
                const base = CLASSES[p.class];
                if (!base || f.type !== 2) return;
                const tags = { highway: p.ramp ? `${base === "residential" ? "tertiary" : base}_link` : base };
                if (p.oneway === 1) tags.oneway = "yes";
                else if (p.oneway === -1) tags.oneway = "-1";
                if (p.brunnel === "bridge") tags.bridge = "yes";
                else if (p.brunnel === "tunnel") tags.tunnel = "yes";
                if (Number.isFinite(p.layer)) tags.layer = String(p.layer);
                f.lines.forEach((ln) => {
                    if (ln.length < 2) return;
                    const geom = ln.map((q) => lonLat(t.z, t.x, t.y, q[0], q[1], roads.extent));
                    const nodes = geom.map(nodeId);
                    // 相鄰圖塊的緩衝區會有一模一樣的線：只留一份。
                    const sig = `${tags.highway}|${nodes.join(",")}`;
                    if (seen.has(sig)) return;
                    seen.add(sig);
                    wayId += 1;
                    // 同一個 feature 常常包好幾條線（同等級的路合在一起）：每條線各自一份 tags，路名才不會互相蓋掉。
                    ways.push({ type: "way", id: wayId, nodes, geometry: geom.map((g) => ({ lon: g[0], lat: g[1] })), tags: Object.assign({}, tags) });
                });
            });
        });
        assignNames(ways, named);
        return ways;
    }

    // 路名：道路中點附近 12 公尺內、方向相近的路名線。
    function assignNames(ways, named) {
        if (!named.length) return;
        const M = 111195;
        ways.forEach((w) => {
            const g = w.geometry;
            const mid = Math.floor(g.length / 2);
            const a = g[Math.max(0, mid - 1)];
            const b = g[Math.min(g.length - 1, mid)];
            const c = { lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 };
            const k = Math.cos(c.lat * Math.PI / 180);
            const dx = (b.lon - a.lon) * k;
            const dy = b.lat - a.lat;
            let best = null;
            named.forEach((n) => {
                for (let i = 1; i < n.pts.length; i += 1) {
                    const p = n.pts[i - 1];
                    const q = n.pts[i];
                    const ex = (q[0] - p[0]) * k;
                    const ey = q[1] - p[1];
                    const len2 = ex * ex + ey * ey;
                    if (!len2) continue;
                    const t = Math.max(0, Math.min(1, (((c.lon - p[0]) * k) * ex + (c.lat - p[1]) * ey) / len2));
                    const d = Math.hypot((c.lon - p[0]) * k - ex * t, (c.lat - p[1]) - ey * t) * M;
                    if (d > 12) continue;
                    const cos = Math.abs(dx * ex + dy * ey) / ((Math.hypot(dx, dy) * Math.sqrt(len2)) || 1);
                    if (cos < 0.8) continue;
                    if (!best || d < best.d) best = { d, name: n.name, ref: n.ref };
                }
            });
            if (best) {
                w.tags.name = best.name;
                if (best.ref) w.tags.ref = best.ref;
            }
        });
    }

    return { ZOOM, decode, tileOf, lonLat, tilesFor, toElements };
});
