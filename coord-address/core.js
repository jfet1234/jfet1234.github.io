/*
 * 座標轉地址純計算：解析座標寫法、解讀向量圖磚、找最近道路與路口、組出報案用文字。
 * Node 測試與瀏覽器共用；不連網路，資料由 app.js 抓好再傳進來。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.CoordCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    // 臺澎金馬大致範圍（含金門、馬祖、蘭嶼、彭佳嶼）。
    const TAIWAN = { minLat: 21.7, maxLat: 26.5, minLon: 118.1, maxLon: 122.2 };
    const DIRECTIONS = ["北", "東北", "東", "東南", "南", "西南", "西", "西北"];
    // 路口判斷用：同一組路名在這個距離內算同一個路口（快慢車道、分隔島會切出好幾個交點）。
    const SAME_PAIR_METERS = 45;
    // 不同路名的交點靠這麼近，合成一個多岔路口。
    const MERGE_JUNCTION_METERS = 25;
    // 路的端點離另一條路多近算接上（圖磚座標有量化誤差）。
    const TOUCH_METERS = 3;
    const SEARCH_METERS = 700;

    // ---------- 解析座標 ----------

    function normalize(text) {
        return String(text || "")
            .replace(/[０-９．，：－＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
            .replace(/[Ｎｎ]/g, "N").replace(/[Ｓｓ]/g, "S").replace(/[Ｅｅ]/g, "E").replace(/[Ｗｗ]/g, "W")
            .replace(/[′’‘`´]/g, "'")
            .replace(/[″“”]|''/g, "\"")
            .replace(/º|˚/g, "°")
            .replace(/北緯/g, "N").replace(/南緯/g, "S").replace(/東經/g, "E").replace(/西經/g, "W")
            .replace(/緯度|經度|lat(?:itude)?|lon(?:gitude)?|lng/gi, " ")
            .replace(/度/g, "°").replace(/分/g, "'").replace(/秒/g, "\"");
    }

    function hemisphereSign(letter) {
        return /[SW]/i.test(letter || "") ? -1 : 1;
    }

    function axisOf(letter) {
        if (!letter) {
            return null;
        }
        return /[NS]/i.test(letter) ? "lat" : "lon";
    }

    // NMEA 的 ddmm.mmmm（例：2502.8694、12131.0234）。
    function fromNmea(value) {
        const degrees = Math.floor(value / 100);
        return degrees + (value - degrees * 100) / 60;
    }

    // 兩個數字決定誰是緯度：有標 N／E 就照標示，否則看數值範圍（經度大於 90）。
    function assign(parts) {
        let [a, b] = parts;
        let swapped = false;
        if (a.axis === "lon" || b.axis === "lat" || (!a.axis && !b.axis && Math.abs(a.value) > 90 && Math.abs(b.value) <= 90)) {
            [a, b] = [b, a];
            swapped = !parts[0].axis;
        }
        return { lat: a.value * a.sign, lon: b.value * b.sign, swapped };
    }

    function finish(result, format) {
        if (!result || !Number.isFinite(result.lat) || !Number.isFinite(result.lon)) {
            return null;
        }
        if (Math.abs(result.lat) > 90 || Math.abs(result.lon) > 180) {
            return { error: "數字超出經緯度的範圍，請確認有沒有貼錯。" };
        }
        const out = { lat: round(result.lat, 7), lon: round(result.lon, 7), format };
        const notes = [];
        if (result.swapped) {
            notes.push("偵測到「經度在前」，已自動對調");
        }
        if (!inTaiwan(out.lat, out.lon)) {
            notes.push("這個位置不在臺灣，請確認座標");
        }
        if (notes.length) {
            out.note = notes.join("；");
        }
        return out;
    }

    function parseCoords(input) {
        const raw = String(input || "").trim();
        if (!raw) {
            return { error: "請貼上座標。" };
        }
        const text = normalize(raw);

        // 地圖網址：Google 的 @lat,lon、?q=lat,lon、ll=；OSM 的 #map=z/lat/lon。
        let m = text.match(/@(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/)
            || text.match(/[?&](?:q|query|ll|center|destination)=(-?\d{1,3}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i)
            || text.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
        if (m) {
            return finish(assign([{ value: +m[1], sign: 1 }, { value: +m[2], sign: 1 }]), "地圖網址");
        }
        m = text.match(/#map=\d+\/(-?\d{1,3}\.\d+)\/(-?\d{1,3}\.\d+)/);
        if (m) {
            return finish({ lat: +m[1], lon: +m[2] }, "地圖網址");
        }

        // NMEA 原始句子：2502.8694,N,12131.0234,E
        m = text.match(/(\d{4}\.\d+)\s*,\s*([NS])\s*,\s*(\d{5}\.\d+)\s*,\s*([EW])/i);
        if (m) {
            return finish({ lat: fromNmea(+m[1]) * hemisphereSign(m[2]), lon: fromNmea(+m[3]) * hemisphereSign(m[4]) }, "NMEA");
        }

        // 度分秒：25°02'52.2"N 121°31'01.4"E、N25°02.869' E121°31.023'
        if (/[°'"]/.test(text)) {
            const re = /([NSEW])?\s*(\d{1,3}(?:\.\d+)?)\s*°\s*(?:(\d{1,2}(?:\.\d+)?)\s*'\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*"?\s*)?([NSEW])?/gi;
            const parts = [];
            let hit;
            while ((hit = re.exec(text)) && parts.length < 2) {
                const letter = hit[1] || hit[5];
                const value = +hit[2] + (hit[3] ? +hit[3] / 60 : 0) + (hit[4] ? +hit[4] / 3600 : 0);
                parts.push({ value, sign: hemisphereSign(letter), axis: axisOf(letter) });
            }
            if (parts.length === 2) {
                return finish(assign(parts), "度分秒");
            }
        }

        // 一般數字：每個數字前後可能有 N／E 標示。
        const tokens = [];
        // 後綴字母後面如果緊接數字，那是下一個數字的前綴（E121.5 N25.0）。
        const re = /([NSEW])?\s*:?\s*(-?\d+(?:\.\d+)?)(?:\s*([NSEW])(?![a-z])(?!\s*:?\s*-?\d))?/gi;
        let hit;
        while ((hit = re.exec(text))) {
            tokens.push({ value: +hit[2], text: hit[2], letter: hit[1] || hit[3] || "", decimals: (hit[2].split(".")[1] || "").length });
        }
        const tagged = tokens.filter((t) => t.letter);
        // 有標 N／E：N25 02.869 E121 31.023（度＋分）或 N25.0478 E121.5170。
        if (tagged.length >= 2) {
            const parts = [];
            for (let i = 0; i < tokens.length && parts.length < 2; i += 1) {
                const t = tokens[i];
                if (!t.letter) {
                    continue;
                }
                let value = t.value;
                const next = tokens[i + 1];
                if (!t.text.includes(".") && next && !next.letter && next.value < 60) {
                    value += next.value / 60;
                    const third = tokens[i + 2];
                    if (!next.text.includes(".") && third && !third.letter && third.value < 60) {
                        value += third.value / 3600;
                    }
                } else if (value > 180) {
                    value = fromNmea(value);
                }
                parts.push({ value: Math.abs(value), sign: hemisphereSign(t.letter) * Math.sign(value || 1), axis: axisOf(t.letter) });
            }
            if (parts.length === 2) {
                return finish(assign(parts), "經緯度");
            }
        }
        // 沒標示：優先找小數位數多的兩個數（略過時間、車速這類整數）。
        const precise = tokens.filter((t) => t.decimals >= 3);
        const pick = precise.length >= 2 ? precise : tokens.filter((t) => t.text.includes("."));
        if (pick.length >= 2) {
            const parts = pick.slice(0, 2).map((t) => {
                const value = Math.abs(t.value) > 180 ? fromNmea(Math.abs(t.value)) * Math.sign(t.value) : t.value;
                return { value, sign: 1 };
            });
            return finish(assign(parts), "十進位");
        }
        if (tokens.length === 6) {
            const v = tokens.map((t) => t.value);
            return finish(assign([{ value: v[0] + v[1] / 60 + v[2] / 3600, sign: 1 }, { value: v[3] + v[4] / 60 + v[5] / 3600, sign: 1 }]), "度分秒");
        }
        if (tokens.length === 4) {
            const v = tokens.map((t) => t.value);
            return finish(assign([{ value: v[0] + v[1] / 60, sign: 1 }, { value: v[2] + v[3] / 60, sign: 1 }]), "度分");
        }
        return { error: "看不出經緯度。可以貼像「25.047823, 121.517056」或「N25°02'52\" E121°31'01\"」這樣的寫法。" };
    }

    function inTaiwan(lat, lon) {
        return lat >= TAIWAN.minLat && lat <= TAIWAN.maxLat && lon >= TAIWAN.minLon && lon <= TAIWAN.maxLon;
    }

    function round(value, digits) {
        const f = 10 ** digits;
        return Math.round(value * f) / f;
    }

    // ---------- 圖磚 ----------

    function lngLatToTile(lon, lat, z) {
        const n = 2 ** z;
        const x = (lon + 180) / 360 * n;
        const rad = lat * Math.PI / 180;
        const y = (1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * n;
        return { x: Math.floor(x), y: Math.floor(y), fx: x - Math.floor(x), fy: y - Math.floor(y), z };
    }

    function tileToLngLat(x, y, z) {
        const n = 2 ** z;
        const lon = x / n * 360 - 180;
        const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
        return [lon, lat];
    }

    // 點附近要讀哪些圖磚：靠近圖磚邊緣時把隔壁也讀進來。
    function tilesAround(lon, lat, z, marginMeters) {
        const t = lngLatToTile(lon, lat, z);
        const tileMeters = 40075016.686 * Math.cos(lat * Math.PI / 180) / 2 ** z;
        const margin = marginMeters / tileMeters;
        const dxs = [0];
        const dys = [0];
        if (t.fx < margin) dxs.push(-1);
        if (t.fx > 1 - margin) dxs.push(1);
        if (t.fy < margin) dys.push(-1);
        if (t.fy > 1 - margin) dys.push(1);
        const list = [];
        for (const dx of dxs) {
            for (const dy of dys) {
                list.push({ z, x: t.x + dx, y: t.y + dy });
            }
        }
        return list;
    }

    // ---------- Mapbox Vector Tile 解碼（只解需要的圖層） ----------

    function Reader(bytes) {
        this.buf = bytes;
        this.pos = 0;
    }
    Reader.prototype.varint = function () {
        let result = 0;
        let shift = 0;
        let byte;
        do {
            byte = this.buf[this.pos++];
            result += (byte & 0x7f) * 2 ** shift;
            shift += 7;
        } while (byte >= 0x80);
        return result;
    };
    Reader.prototype.skip = function (wire) {
        if (wire === 0) this.varint();
        else if (wire === 1) this.pos += 8;
        else if (wire === 2) this.pos += this.varint();
        else if (wire === 5) this.pos += 4;
        else throw new Error(`不支援的欄位型別 ${wire}`);
    };
    Reader.prototype.sub = function () {
        const len = this.varint();
        const r = new Reader(this.buf.subarray(this.pos, this.pos + len));
        this.pos += len;
        return r;
    };
    Reader.prototype.string = function () {
        const len = this.varint();
        const s = utf8(this.buf.subarray(this.pos, this.pos + len));
        this.pos += len;
        return s;
    };
    Reader.prototype.packed = function () {
        const r = this.sub();
        const out = [];
        while (r.pos < r.buf.length) out.push(r.varint());
        return out;
    };

    const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;
    function utf8(bytes) {
        return decoder.decode(bytes);
    }

    function zigzag(n) {
        return n % 2 ? -(n + 1) / 2 : n / 2;
    }

    function readValue(r) {
        const end = r.pos + r.varint();
        let value = null;
        while (r.pos < end) {
            const tag = r.varint();
            const field = Math.floor(tag / 8);
            const wire = tag & 7;
            if (field === 1) value = r.string();
            else if (field === 2) { value = new DataView(r.buf.buffer, r.buf.byteOffset + r.pos, 4).getFloat32(0, true); r.pos += 4; }
            else if (field === 3) { value = new DataView(r.buf.buffer, r.buf.byteOffset + r.pos, 8).getFloat64(0, true); r.pos += 8; }
            else if (field === 4 || field === 5) value = r.varint();
            else if (field === 6) value = zigzag(r.varint());
            else if (field === 7) value = Boolean(r.varint());
            else r.skip(wire);
        }
        return value;
    }

    function decodeGeometry(commands) {
        const lines = [];
        let line = null;
        let x = 0;
        let y = 0;
        let i = 0;
        while (i < commands.length) {
            const cmd = commands[i] & 7;
            const count = commands[i] >> 3;
            i += 1;
            if (cmd === 7) {
                if (line && line.length) line.push(line[0].slice());
                continue;
            }
            for (let k = 0; k < count; k += 1) {
                x += zigzag(commands[i]);
                y += zigzag(commands[i + 1]);
                i += 2;
                if (cmd === 1) {
                    line = [];
                    lines.push(line);
                }
                line.push([x, y]);
            }
        }
        return lines;
    }

    // 回傳 { 圖層名: [{ type, properties, lines（圖磚座標）, extent }] }。
    function decodeTile(bytes, wantedLayers) {
        const want = wantedLayers ? new Set(wantedLayers) : null;
        const tile = new Reader(bytes);
        const out = {};
        while (tile.pos < tile.buf.length) {
            const tag = tile.varint();
            if ((tag >> 3) !== 3 || (tag & 7) !== 2) {
                tile.skip(tag & 7);
                continue;
            }
            const layer = tile.sub();
            let name = "";
            let extent = 4096;
            const keys = [];
            const values = [];
            const rawFeatures = [];
            while (layer.pos < layer.buf.length) {
                const ltag = layer.varint();
                const field = ltag >> 3;
                if (field === 1) name = layer.string();
                else if (field === 2) rawFeatures.push(layer.sub());
                else if (field === 3) keys.push(layer.string());
                else if (field === 4) values.push(readValue(layer));
                else if (field === 5) extent = layer.varint();
                else layer.skip(ltag & 7);
                if (want && name && !want.has(name)) break;
            }
            if (want && !want.has(name)) {
                continue;
            }
            out[name] = rawFeatures.map((f) => {
                const feature = { type: 0, properties: {}, lines: [], extent };
                while (f.pos < f.buf.length) {
                    const ftag = f.varint();
                    const field = ftag >> 3;
                    if (field === 2) {
                        const tags = f.packed();
                        for (let i = 0; i + 1 < tags.length; i += 2) feature.properties[keys[tags[i]]] = values[tags[i + 1]];
                    } else if (field === 3) feature.type = f.varint();
                    else if (field === 4) feature.lines = decodeGeometry(f.packed());
                    else f.skip(ftag & 7);
                }
                return feature;
            });
        }
        return out;
    }

    // 把圖磚座標換成經緯度。
    function featureToLngLat(feature, tile) {
        const n = 2 ** tile.z;
        return feature.lines.map((line) => line.map(([px, py]) => {
            const lon = (tile.x + px / feature.extent) / n * 360 - 180;
            const yy = (tile.y + py / feature.extent) / n;
            const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * yy))) * 180 / Math.PI;
            return [lon, lat];
        }));
    }

    // ---------- 平面量測 ----------

    function projector(lat0, lon0) {
        const kx = 111320 * Math.cos(lat0 * Math.PI / 180);
        const ky = 110574;
        return {
            to: ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky],
            from: ([x, y]) => [lon0 + x / kx, lat0 + y / ky]
        };
    }

    function distance(a, b) {
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
    }

    function closestOnSegment(p, a, b) {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
        return { point: [a[0] + t * dx, a[1] + t * dy], t };
    }

    function segmentCross(a, b, c, d) {
        const r = [b[0] - a[0], b[1] - a[1]];
        const s = [d[0] - c[0], d[1] - c[1]];
        const denom = r[0] * s[1] - r[1] * s[0];
        if (Math.abs(denom) < 1e-9) {
            return null;
        }
        const qp = [c[0] - a[0], c[1] - a[1]];
        const t = (qp[0] * s[1] - qp[1] * s[0]) / denom;
        const u = (qp[0] * r[1] - qp[1] * r[0]) / denom;
        if (t < 0 || t > 1 || u < 0 || u > 1) {
            return null;
        }
        return [a[0] + t * r[0], a[1] + t * r[1]];
    }

    // 方位角（0＝北，順時針），a → b。
    function bearing(a, b) {
        const deg = Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
        return (deg + 360) % 360;
    }

    function directionName(deg) {
        return DIRECTIONS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
    }

    // 兩個經緯度之間：方位與距離（公尺）。
    function heading(from, to) {
        const proj = projector(from.lat, from.lon);
        const a = proj.to([from.lon, from.lat]);
        const b = proj.to([to.lon, to.lat]);
        const deg = bearing(a, b);
        return { degrees: deg, name: directionName(deg), meters: distance(a, b) };
    }

    // ---------- 道路與路口 ----------

    // 路名後面的括號說明（側車道、大客車專用道）拿掉，才會跟主線同名。
    function cleanName(name) {
        return String(name || "").replace(/\s*[（(][^）)]*[）)]\s*/g, "").trim();
    }

    // 匝道、出入口、停車場車道、地下街通道這類不適合拿來報地點。
    const JUNK_NAME = /匝道|出口$|入口$|停車場|地下街|通道$|車道$|迴車道|轉運站|站前廣場|廣場$/;

    function roadName(props) {
        const name = cleanName(props["name:zh-Hant"] || props["name:zh"] || props.name);
        if (name) {
            return JUNK_NAME.test(name) ? "" : name;
        }
        const ref = String(props.ref || "").trim();
        if (!ref) {
            return "";
        }
        // 省道、縣道只有編號時：台1 → 台1線。
        const first = ref.split(";")[0];
        return /^(台|臺)?\d+[甲乙丙丁]?$/.test(first) ? `台${first.replace(/^(台|臺)/, "")}線` : first;
    }

    // 「忠孝西路一段」→「忠孝西路」：同一條路不同段的接點不算路口。
    function baseName(name) {
        return name.replace(/[一二三四五六七八九十0-9]+段$/, "");
    }

    const SKIP_CLASSES = new Set(["path", "track", "bridleway", "footway", "cycleway", "steps", "ferry", "rail", "transit", "aerialway", "pier", "pedestrian", "corridor"]);

    // features: [{ properties, coords: [[[lon,lat],...], ...] }]（已換成經緯度）
    function analyze(features, point, options) {
        const opts = Object.assign({ searchMeters: SEARCH_METERS }, options);
        const proj = projector(point.lat, point.lon);
        const origin = [0, 0];
        const roads = [];
        for (const f of features) {
            const props = f.properties || {};
            const name = roadName(props);
            if (!name || SKIP_CLASSES.has(props.class) || SKIP_CLASSES.has(props.subclass) || props.subclass === "junction" || props.indoor) {
                continue;
            }
            for (const line of f.coords) {
                const pts = line.map(proj.to);
                if (pts.length < 2) continue;
                let near = false;
                for (const p of pts) {
                    if (Math.abs(p[0]) < opts.searchMeters && Math.abs(p[1]) < opts.searchMeters) {
                        near = true;
                        break;
                    }
                }
                if (!near) continue;
                roads.push({
                    name,
                    base: baseName(name),
                    cls: props.class || "",
                    // 圖磚的路名圖層沒有橋／隧道欄位，只有 layer（高架為正、地下為負）。
                    level: props.brunnel === "bridge" || props.brunnel === "tunnel" ? `${props.brunnel}${props.layer || ""}` : String(props.layer || 0),
                    pts,
                    box: bbox(pts)
                });
            }
        }

        // 最近的路。
        let nearest = null;
        for (const road of roads) {
            for (let i = 1; i < road.pts.length; i += 1) {
                const c = closestOnSegment(origin, road.pts[i - 1], road.pts[i]);
                const d = distance(origin, c.point);
                if (!nearest || d < nearest.meters - 0.01 || (Math.abs(d - nearest.meters) < 0.01 && rank(road.cls) < rank(nearest.cls))) {
                    nearest = { name: road.name, cls: road.cls, meters: d, point: c.point, tangent: [road.pts[i][0] - road.pts[i - 1][0], road.pts[i][1] - road.pts[i - 1][1]] };
                }
            }
        }

        // 所有路口（不同路名的交點、或一條路的端點接到另一條路上）。
        const raw = [];
        for (let i = 0; i < roads.length; i += 1) {
            const a = roads[i];
            for (let j = i + 1; j < roads.length; j += 1) {
                const b = roads[j];
                if (a.name === b.name || a.base === b.base || !boxesTouch(a.box, b.box, TOUCH_METERS)) {
                    continue;
                }
                // 一高一低（橋、隧道對平面道路）不算路口。
                const levelsDiffer = a.level !== b.level;
                for (const p of intersections(a.pts, b.pts, levelsDiffer)) {
                    raw.push({ names: [a.name, b.name], point: p, classes: [a.cls, b.cls] });
                }
            }
        }
        const junctions = clusterJunctions(raw)
            .map((j) => {
                const meters = distance(origin, j.point);
                return Object.assign(j, { meters, lngLat: proj.from(j.point), fromJunction: meters < 1 ? null : directionName(bearing(j.point, origin)) });
            })
            .filter((j) => j.meters <= opts.searchMeters)
            .sort((x, y) => x.meters - y.meters);

        // 在最近那條路上，前後兩個路口。
        let between = null;
        if (nearest) {
            const t = nearest.tangent;
            const tl = Math.hypot(t[0], t[1]) || 1;
            const along = (j) => ((j.point[0] - nearest.point[0]) * t[0] + (j.point[1] - nearest.point[1]) * t[1]) / tl;
            const onRoad = junctions.filter((j) => j.names.includes(nearest.name));
            const ahead = onRoad.filter((j) => along(j) > 0).sort((x, y) => along(x) - along(y))[0] || null;
            const behind = onRoad.filter((j) => along(j) <= 0).sort((x, y) => along(y) - along(x))[0] || null;
            between = { ahead, behind };
        }

        return {
            nearestRoad: nearest ? { name: nearest.name, cls: nearest.cls, meters: nearest.meters, lngLat: proj.from(nearest.point) } : null,
            junctions,
            between,
            roadCount: roads.length
        };
    }

    function rank(cls) {
        const order = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"];
        const i = order.indexOf(cls);
        return i < 0 ? order.length : i;
    }

    function bbox(pts) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const [x, y] of pts) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
        return [minX, minY, maxX, maxY];
    }

    function boxesTouch(a, b, pad) {
        return a[0] - pad <= b[2] && b[0] - pad <= a[2] && a[1] - pad <= b[3] && b[1] - pad <= a[3];
    }

    function intersections(p, q, levelsDiffer) {
        const found = [];
        // 交叉（立體交叉不算）。
        if (!levelsDiffer) {
            for (let i = 1; i < p.length; i += 1) {
                for (let k = 1; k < q.length; k += 1) {
                    const hit = segmentCross(p[i - 1], p[i], q[k - 1], q[k]);
                    if (hit) found.push(hit);
                }
            }
        }
        // 端點接上（T 字路口、匝道接平面）：橋或隧道的端點落地處也算。
        const ends = [[p[0], q], [p[p.length - 1], q], [q[0], p], [q[q.length - 1], p]];
        for (const [end, line] of ends) {
            for (let i = 1; i < line.length; i += 1) {
                const c = closestOnSegment(end, line[i - 1], line[i]);
                if (distance(end, c.point) <= TOUCH_METERS) {
                    found.push(end);
                    break;
                }
            }
        }
        return found;
    }

    function clusterJunctions(raw) {
        // 先依路名組合合併（同一個路口的多個交點），再把靠很近的不同組合併成多岔路口。
        const pairs = [];
        for (const r of raw) {
            const key = r.names.slice().sort().join("|");
            const hit = pairs.find((c) => c.key === key && distance(c.point, r.point) <= SAME_PAIR_METERS);
            if (hit) {
                hit.sum[0] += r.point[0];
                hit.sum[1] += r.point[1];
                hit.count += 1;
                hit.point = [hit.sum[0] / hit.count, hit.sum[1] / hit.count];
            } else {
                pairs.push({ key, names: r.names.slice(), classes: r.classes.slice(), point: r.point.slice(), sum: r.point.slice(), count: 1 });
            }
        }
        const merged = [];
        for (const p of pairs) {
            const hit = merged.find((m) => distance(m.point, p.point) <= MERGE_JUNCTION_METERS);
            if (hit) {
                p.names.forEach((n, i) => {
                    if (!hit.names.includes(n)) {
                        hit.names.push(n);
                        hit.classes.push(p.classes[i]);
                    }
                });
                hit.weight += p.count;
                hit.point = [(hit.point[0] * (hit.weight - p.count) + p.point[0] * p.count) / hit.weight, (hit.point[1] * (hit.weight - p.count) + p.point[1] * p.count) / hit.weight];
            } else {
                merged.push({ names: p.names, classes: p.classes, point: p.point, weight: p.count });
            }
        }
        // 大路寫前面；巷弄排後面。
        return merged.map((m) => {
            const order = m.names.map((n, i) => ({ n, r: rank(m.classes[i]) + (isLane(n) ? 10 : 0) })).sort((a, b) => a.r - b.r);
            return { names: order.map((o) => o.n), point: m.point };
        });
    }

    // ---------- 文字 ----------

    function isLane(name) {
        return /[巷弄]$/.test(name);
    }

    // 路口最多寫三條路；有兩條以上大路時不寫巷弄。
    function junctionNames(names) {
        const main = names.filter((n) => !isLane(n));
        return (main.length >= 2 ? main : names).slice(0, 3);
    }

    function junctionLabel(allNames) {
        if (!allNames || !allNames.length) return "";
        const names = junctionNames(allNames);
        if (names.length === 1) return `${names[0]}口`;
        const head = names.slice(0, -1).join("、");
        return `${head}與${names[names.length - 1]}口`;
    }

    function roundMeters(m) {
        if (m < 100) return Math.max(5, Math.round(m / 5) * 5);
        return Math.round(m / 10) * 10;
    }

    function formatMeters(m) {
        return m >= 1000 ? `${(m / 1000).toFixed(1)} 公里` : `${roundMeters(m)} 公尺`;
    }

    // 組出可以直接貼給 1999 的幾種地點寫法。
    function describe(admin, analysis, house) {
        const area = admin ? `${admin.city || ""}${admin.town || ""}` : "";
        const out = [];
        const road = analysis && analysis.nearestRoad;
        const j = analysis && primaryJunction(analysis);
        if (j && j.meters <= 150) {
            const near = j.meters <= 20;
            out.push({
                kind: "junction",
                label: "路口",
                text: `${area}${junctionLabel(j.names)}${near ? "" : `（路口往${j.fromJunction}約 ${roundMeters(j.meters)} 公尺）`}`,
                hint: near ? "就在路口" : `離路口約 ${roundMeters(j.meters)} 公尺`
            });
        }
        if (road && road.meters <= 60) {
            const b = analysis.between || {};
            const sides = [b.behind, b.ahead].filter(Boolean).map((x) => otherName(x.names, road.name));
            let text = `${area}${road.name}`;
            if (sides.length === 2) {
                text += `（${sides[0]}與${sides[1]}之間）`;
            } else if (sides.length === 1) {
                text += `（近${sides[0]}口）`;
            }
            out.push({ kind: "road", label: "路段", text, hint: `在${road.name}上` });
        }
        if (house && house.road && house.number) {
            // 縣市區用國土測繪中心的（OSM 的區、里欄位常放錯層級）。
            out.push({
                kind: "house",
                label: "門牌",
                text: `${area || `${house.city || ""}${house.town || ""}`}${house.road}${house.number.replace(/號$/, "")}號附近`,
                hint: road && house.road !== road.name ? `門牌在${house.road}，不一定是你所在的路` : "最近的門牌（OSM）"
            });
        }
        if (!out.length && road) {
            out.push({ kind: "road", label: "附近道路", text: `${area}${road.name}附近（約 ${formatMeters(road.meters)}）`, hint: "附近沒有找到路口" });
        }
        if (!out.length && area) {
            out.push({ kind: "area", label: "行政區", text: `${area}${admin.village || ""}`, hint: "附近沒有道路資料" });
        }
        return out;
    }

    function otherName(names, self) {
        const rest = junctionNames(names.filter((n) => n !== self)).slice(0, 2);
        return rest.length ? rest.join("、") : names[0];
    }

    // 報案用的路口：人在某條路上時，先找這條路上的路口；路口離太遠才改用最近的任何路口。
    function primaryJunction(analysis) {
        const road = analysis.nearestRoad;
        const nearestAny = analysis.junctions[0] || null;
        if (!road || road.meters > 30) {
            return nearestAny;
        }
        const b = analysis.between || {};
        const onRoad = [b.ahead, b.behind].filter(Boolean).sort((x, y) => x.meters - y.meters)[0] || null;
        if (!onRoad) {
            return nearestAny;
        }
        // 別條路的路口近很多（例如人在路口邊、最近的路只是剛好算到另一條），還是用最近的。
        return nearestAny && nearestAny.meters + 40 < onRoad.meters && nearestAny.meters <= 20 ? nearestAny : onRoad;
    }

    function pad2(n) {
        return String(n).padStart(2, "0");
    }

    // 2026-10-21T08:15 → 2026/10/21 08:15；只有日期（2026-10-21）→ 2026/10/21
    function formatDateTime(value) {
        const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
        if (!m) return "";
        return m[4] ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}` : `${m[1]}/${m[2]}/${m[3]}`;
    }

    function localDateTimeValue(date) {
        const d = date || new Date();
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }

    function reportText(fields) {
        const lines = [];
        const push = (label, value) => {
            if (value && String(value).trim()) lines.push(`${label}：${String(value).trim()}`);
        };
        push("時間", formatDateTime(fields.time));
        push("地點", fields.location);
        push("行向", fields.direction);
        push("車號", fields.plate ? String(fields.plate).toUpperCase() : "");
        push("車種", fields.vehicle);
        push("違規事項", fields.violation);
        push("說明", fields.note);
        if (fields.coords) {
            push("座標", fields.coords);
        }
        return lines.join("\n");
    }

    function formatCoords(lat, lon) {
        return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }

    return {
        TAIWAN,
        parseCoords,
        inTaiwan,
        lngLatToTile,
        tileToLngLat,
        tilesAround,
        decodeTile,
        featureToLngLat,
        heading,
        directionName,
        roadName,
        baseName,
        analyze,
        junctionLabel,
        roundMeters,
        formatMeters,
        describe,
        primaryJunction,
        formatDateTime,
        localDateTimeValue,
        reportText,
        formatCoords
    };
});
