// 時刻表的純計算：日型、班次、轉乘、抵達規劃。不碰畫面與儲存，瀏覽器與 node 測試共用。
// 時間一律是「某個基準日 0 點起算的分鐘」，前一天的末班是負數或接續，隔天的班次是 1440 以上。
(function (root, factory) {
    if (typeof module !== "undefined") {
        module.exports = factory(require("./metro-data.js"), require("./tra-data.js"));
    } else {
        root.TransitCore = factory(root.TransitMetroData, root.TransitTraData);
    }
}(typeof window === "undefined" ? globalThis : window, function (metro, tra) {
    "use strict";

    const DAY = 1440;
    const SYSTEMS = { ty: "桃機", tp: "北捷", tr: "台鐵" };
    const MAX_WAIT = 240;
    const MAX_LEGS = 4;

    /* ---------- 日期 ---------- */
    const toUtc = (iso) => Date.parse(`${iso}T00:00:00Z`);
    const addDays = (iso, n) => new Date(toUtc(iso) + n * 86400000).toISOString().slice(0, 10);
    const weekday = (iso) => new Date(toUtc(iso)).getUTCDay();
    const dayDiff = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);

    function taipei(ms = Date.now()) {
        const d = new Date(ms + 8 * 3600000);
        return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes(), sec: d.getUTCSeconds() };
    }

    const offDays = new Set(metro.calendar.off);
    const workDays = new Set(metro.calendar.work);
    const satHolidays = new Set(metro.calendar.sat);

    /** 1 平日、2 週六、4 週日與國定假日（和資料的 mask 相同）。 */
    function dayMask(iso) {
        if (workDays.has(iso)) return 1;
        if (offDays.has(iso) || satHolidays.has(iso)) return 4;
        const day = weekday(iso);
        return day === 0 ? 4 : day === 6 ? 2 : 1;
    }

    const calendarKnown = (iso) => metro.calendar.years.includes(Number(iso.slice(0, 4)));

    function nextWorkday(iso) {
        let day = addDays(iso, 1);
        while (dayMask(day) !== 1) day = addDays(day, 1);
        return day;
    }

    const clock = (m) => {
        const v = ((Math.round(m) % DAY) + DAY) % DAY;
        return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
    };

    const duration = (m) => m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ""}`;

    /* ---------- 車站 ---------- */
    const stations = new Map();
    for (const [code, name, line, lat, lon] of metro.stations) {
        stations.set(code, { id: code, code, name, line, sys: line === "A" ? "ty" : "tp", group: metro.lines[line], lat, lon });
    }
    for (const [code, name, city, lat, lon] of tra.stations) {
        stations.set(`T${code}`, { id: `T${code}`, code: "", name, line: "TRA", sys: "tr", group: city, lat, lon });
    }
    const station = (id) => stations.get(id);
    const label = (s) => (s.code ? `${s.code} ${s.name}` : s.name);
    const normal = (text) => String(text).replace(/臺/g, "台").replace(/\s+/g, "").toLowerCase();

    function search(text, { sys = "", ids = null } = {}) {
        const key = normal(text);
        const list = [];
        for (const s of stations.values()) {
            if (sys && s.sys !== sys || ids && !ids.has(s.id)) continue;
            if (!key || normal(s.name + "站").includes(key) || normal(s.code).startsWith(key) || normal(s.group).includes(key) || normal(SYSTEMS[s.sys] + s.name).includes(key)) list.push(s);
        }
        return list;
    }

    /* ---------- 捷運 ---------- */
    const paths = [...metro.paths, metro.aOrder];
    const express = new Set(metro.aExpress);
    const tables = new Map();
    for (const row of metro.tables) {
        if (!tables.has(row[0])) tables.set(row[0], []);
        tables.get(row[0]).push(row);
    }

    function decode(text) {
        const start = text.indexOf(":");
        const out = [Number(text.slice(0, start))];
        for (const [, wide, digit] of text.slice(start + 1).matchAll(/\((\d+)\)|(.)/g)) {
            out.push(out[out.length - 1] + (wide ? Number(wide) : parseInt(digit, 36)));
        }
        return out;
    }

    const pathCache = new Map();
    /** 從 a 直達 b 會經過的車站（含頭尾）；不能一車到的是 null。 */
    function pathBetween(a, b) {
        const key = `${a}>${b}`;
        if (!pathCache.has(key)) {
            let found = null;
            for (const path of paths) {
                const i = path.indexOf(a);
                const j = path.indexOf(b);
                if (i >= 0 && j >= 0 && i !== j) {
                    const part = i < j ? path.slice(i, j + 1) : path.slice(j, i + 1).reverse();
                    if (!found || part.length < found.length) found = part;
                }
            }
            pathCache.set(key, found);
        }
        return pathCache.get(key);
    }

    const rideCache = new Map();
    function ride(a, b, kind = 0) {
        const key = `${a}>${b}>${kind}`;
        if (!rideCache.has(key)) {
            let value = null;
            if (station(a).line === "A") {
                value = metro.pairs[kind][`${a}>${b}`] ?? null;
            } else {
                const path = pathBetween(a, b);
                if (path) {
                    let seconds = 0;
                    for (let i = 1; i < path.length; i++) seconds += metro.runs[`${path[i - 1]}>${path[i]}`] ?? metro.runs[`${path[i]}>${path[i - 1]}`];
                    value = Math.max(1, Math.round(seconds / 60));
                }
            }
            rideCache.set(key, value);
        }
        return rideCache.get(key);
    }

    /* ---------- 台鐵 ---------- */
    const liveTra = new Map();       // 日期 → 伺服器給的當天資料
    const traCache = new Map();
    const builtIn = new Map();
    // 目前用的 60 天合併檔：先用內建的，網站版抓到每天更新的 tra.json 就換掉。
    let book = { made: tra.made, dates: tra.dates, trains: tra.trains, codes: tra.stations.map((row) => row[0]) };

    /** 換上比較新的合併檔（格式見 tra_book.py）；看不懂或比較舊就不換，回傳有沒有換。 */
    function setTraBook(data) {
        const good = data && /^\d{4}-\d\d-\d\d$/.test(data.made) && Array.isArray(data.dates) && data.dates.length && Array.isArray(data.trains) && data.trains.length && Array.isArray(data.codes);
        if (!good || data.made < book.made || data.made === book.made && book.daily) return false;
        book = { made: data.made, dates: data.dates, trains: data.trains, codes: data.codes, daily: true };
        builtIn.clear();
        traCache.clear();
        return true;
    }

    function decodeBuiltIn(iso) {
        const at = book.dates.indexOf(iso);
        if (at < 0) return null;
        if (!builtIn.has(iso)) {
            const list = [];
            for (const [no, cls, dir, flat, bits] of book.trains) {
                if (!(BigInt(`0x${bits}`) >> BigInt(at) & 1n)) continue;
                const stops = [];
                let last = 0;
                for (let i = 0; i < flat.length; i += 3) {
                    const arr = last + flat[i + 1];
                    last = arr + flat[i + 2];
                    const id = `T${book.codes[flat[i]]}`;
                    if (stations.has(id)) stops.push([id, arr, last]);
                }
                list.push({ no, cls, dir, stops });
            }
            builtIn.set(iso, list);
        }
        return builtIn.get(iso);
    }

    function setTraDay(data) {
        const list = data.trains.map(([no, cls, dir, flat]) => {
            const stops = [];
            for (let i = 0; i < flat.length; i += 3) if (stations.has(`T${flat[i]}`)) stops.push([`T${flat[i]}`, flat[i + 1], flat[i + 2]]);
            return { no, cls, dir, stops };
        });
        liveTra.set(data.date, { list, fetchedAt: data.fetchedAt, stale: data.stale });
        traCache.delete(data.date);
    }

    function traDay(iso) {
        if (!traCache.has(iso)) {
            const list = liveTra.has(iso) ? liveTra.get(iso).list : decodeBuiltIn(iso);
            const map = new Map();
            for (const train of list || []) {
                train.stops.forEach((stop, i) => {
                    if (i === train.stops.length - 1) return;
                    if (!map.has(stop[0])) map.set(stop[0], []);
                    map.get(stop[0]).push({ dep: stop[2], train, i });
                });
            }
            for (const rows of map.values()) rows.sort((a, b) => a.dep - b.dep);
            traCache.set(iso, list ? map : null);
        }
        return traCache.get(iso);
    }

    const traKnown = (iso) => liveTra.has(iso) || book.dates.includes(iso);
    /** 台鐵這一天的資料來源，給畫面標示用。 */
    const traSource = (iso) => liveTra.has(iso) ? { kind: "live", ...liveTra.get(iso) } : traKnown(iso) ? { kind: "built-in", made: book.made, daily: Boolean(book.daily) } : { kind: "none", last: book.dates.at(-1) };
    /** 合併檔是哪天做的、到哪一天為止，給過期提醒用。 */
    const traBook = () => ({ made: book.made, last: book.dates.at(-1), daily: Boolean(book.daily) });

    /* ---------- 台鐵即時誤點 ---------- */
    let live = null;                 // { date, min, trains: { 車次: [誤點分鐘, 目前站碼] } }，min 是資料時間
    const placeCache = new Map();

    function setTraLive(data) {
        live = data;
        placeCache.clear();
    }

    /** 列車在自己停靠站裡的第幾站；快車常回報在不停的站，那時是「前一站＋0.5」。找不到是 -1。 */
    function place(train, code) {
        if (!placeCache.has(train)) {
            let at = train.stops.findIndex(([id]) => id === `T${code}`);
            const here = station(`T${code}`);
            if (at < 0 && here) {
                let best = Infinity;
                for (let i = 0; i < train.stops.length - 1; i++) {
                    const a = station(train.stops[i][0]);
                    const b = station(train.stops[i + 1][0]);
                    const detour = meters(a, here) + meters(here, b) - meters(a, b);
                    if (detour < best) { best = detour; at = i + 0.5; }
                }
            }
            placeCache.set(train, at);
        }
        return placeCache.get(train);
    }

    /** 這班車（iso 那天的）現在的誤點與位置；還沒發車、已經跑完或沒回報是 null。 */
    function liveOf(train, iso) {
        const row = live && live.trains[train.no];
        if (!row) return null;
        const [delay, code] = row;
        const now = live.min + dayDiff(iso, live.date) * DAY;
        const start = train.stops[0][2];
        // 還沒發車的車也會回報「誤點 0」，那不代表準點；已知會晚發車的才先用。
        if (now < (delay ? start - 60 : start) || now > train.stops.at(-1)[1] + delay + 60) return null;
        return { delay, at: place(train, code) };
    }

    /** 加上誤點。sched 是表定開車時間；已經開過這一站的 gone，開車時間維持表定。 */
    function timed(event, iso, shift, to) {
        const arr = to ? arrival(event, to) : null;
        const now = event.train ? liveOf(event.train, iso) : null;
        const delay = now ? now.delay : 0;
        const gone = Boolean(now && now.at > event.i);
        const dep = event.dep + shift + (gone ? 0 : delay);
        return { ...event, dep, arr: arr == null ? null : arr + shift + delay, shift, ready: dep, sched: event.dep + shift, live: Boolean(now), delay, gone };
    }

    /** 已經選好的那一趟，用最新的誤點重算時間（不換班次）。 */
    function refresh(legs, base, trip) {
        const rides = trip.legs.map((ride, i) => ride.train ? { ...ride, ...timed({ ...ride, dep: ride.sched - ride.shift }, addDays(base, ride.shift / DAY), ride.shift, legs[i].to) } : ride);
        return asTrip(rides);
    }

    const asTrip = (rides) => ({ id: rides[0].sched ?? rides[0].dep, legs: rides, ready: rides[0].ready, dep: rides[0].dep, arr: rides[rides.length - 1].arr });

    /* ---------- 班次 ---------- */
    const dayCache = new Map();
    /** 某站某個營運日的全部班次（分鐘從那天 0 點起算）。 */
    function dayDepartures(id, iso) {
        const s = station(id);
        if (s.sys === "tr") {
            const map = traDay(iso);
            return map ? (map.get(id) || []).map((row) => ({
                from: id, dep: row.dep, no: row.train.no, cls: row.train.cls, target: row.train.stops[row.train.stops.length - 1][0],
                dir: row.train.dir === 1 ? "順行" : "逆行", train: row.train, i: row.i
            })) : [];
        }
        const mask = dayMask(iso);
        const key = `${id}|${mask}`;
        if (!dayCache.has(key)) {
            const list = [];
            for (const [, target, kind, bits, text] of tables.get(id) || []) {
                if (!(bits & mask)) continue;
                const path = pathBetween(id, target);
                for (const dep of decode(text)) list.push({ from: id, dep, kind, target, dir: path[1] });
            }
            dayCache.set(key, list.sort((a, b) => a.dep - b.dep));
        }
        return dayCache.get(key);
    }

    function arrival(event, to) {
        if (event.train) {
            const stop = event.train.stops.findIndex((row, i) => i > event.i && row[0] === to);
            return stop < 0 ? null : event.train.stops[stop][1];
        }
        const path = pathBetween(event.from, event.target);
        if (!path.includes(to) || to === event.from || event.kind && !(express.has(event.from) && express.has(to))) return null;
        const minutes = ride(event.from, to, event.kind);
        return minutes == null ? null : event.dep + minutes;
    }

    /** 基準日 base 的 [lo, hi] 之間、從 id 開出的班次；給 to 時只留有停的，並算出到站時間。 */
    function departures(id, base, lo, hi, to = null) {
        const out = [];
        for (let day = Math.floor(lo / DAY) - 1; day <= Math.floor(hi / DAY); day++) {
            const shift = day * DAY;
            for (const event of dayDepartures(id, addDays(base, day))) {
                const plain = event.dep + shift;
                // 誤點只會往後延，先用表定時間篩掉大部分，少算一點。
                if (plain > hi || plain < lo && !(live && event.train)) continue;
                const row = timed(event, addDays(base, day), shift, to);
                if (row.dep < lo || row.dep > hi || to && row.arr == null) continue;
                // 提早開走的車：表定時間還沒到，但已經過站了。
                if (row.gone && row.dep >= live.min + dayDiff(base, live.date) * DAY) continue;
                out.push(row);
            }
        }
        return out.sort((a, b) => a.dep - b.dep);
    }

    /** 沿線各站：[{ id, name, at }]，at 是 null 代表不停。 */
    function stopsOf(event) {
        if (event.train) return event.train.stops.slice(event.i).map(([id, arr], i) => ({ id, name: station(id).name, at: i ? arr + event.shift + (event.delay || 0) : event.dep }));
        if (event.freq) return pathBetween(event.from, event.to).map((id, i) => ({ id, name: station(id).name, at: event.dep + (i ? ride(event.from, id) : 0) }));
        return pathBetween(event.from, event.target).map((id, i) => ({
            id, name: station(id).name,
            at: !i ? event.dep : event.kind && !express.has(id) ? null : event.dep + ride(event.from, id, event.kind)
        }));
    }

    /* 文湖線只有班距，沒有逐班時刻。 */
    const isFrequency = (id) => station(id).line === "BR";

    function headway(base, at) {
        const day = Math.floor(at / DAY);
        const minute = at - day * DAY;
        const row = metro.headways.BR.find((item) => item.mask & dayMask(addDays(base, day)));
        const found = row.headways.find(([start, end]) => minute >= start && minute < end);
        return found ? { min: found[2], max: found[3] } : null;
    }

    function frequencyRide(leg, base, at) {
        let ready = at;
        let gap = headway(base, ready);
        if (!gap) {
            const day = Math.floor(at / DAY);
            const opening = metro.headways.BR[0].headways[0][0];
            ready = day * DAY + opening + (at - day * DAY > opening ? DAY : 0);
            gap = headway(base, ready);
        }
        const dep = ready + gap.max;
        return { from: leg.from, to: leg.to, target: leg.to, freq: gap, ready, dep, arr: dep + ride(leg.from, leg.to), shift: 0 };
    }

    /* ---------- 路線 ---------- */
    const SPECIAL_WALK = { "A1|BL12": 9, "A1|R10": 9, "A1|T1000": 10, "BL12|T1000": 6, "R10|T1000": 6 };

    function meters(a, b) {
        const rad = Math.PI / 180;
        const x = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad);
        return Math.hypot(x, (b.lat - a.lat) * rad) * 6371000;
    }

    /** 估計轉乘步行分鐘：同站 1 分，其他用直線距離乘 1.3、每分鐘 70 公尺，加上進出站。 */
    function walk(a, b) {
        if (a === b) return 1;
        const special = SPECIAL_WALK[`${a}|${b}`] ?? SPECIAL_WALK[`${b}|${a}`];
        if (special) return special;
        const p = station(a);
        const q = station(b);
        return Math.round((p.sys === q.sys ? 3 : 5) + meters(p, q) * 1.3 / 70);
    }

    function reachable(id) {
        const s = station(id);
        const ids = new Set();
        if (s.sys === "tr") {
            for (const other of stations.values()) if (other.sys === "tr" && other.id !== id) ids.add(other.id);
        } else {
            for (const path of paths) if (path.includes(id)) path.forEach((code) => code !== id && ids.add(code));
        }
        return ids;
    }

    /** 走得到的轉乘站，近的在前。 */
    function transfers(id, limit = 900) {
        const here = station(id);
        return [...stations.values()].filter((s) => s.id !== id && !(s.sys === "tr" && here.sys === "tr") && s.line !== here.line && meters(here, s) <= limit)
            .map((s) => ({ ...s, walk: walk(id, s.id) })).sort((a, b) => a.walk - b.walk);
    }

    const validLeg = (leg) => Boolean(leg && stations.has(leg.from) && stations.has(leg.to) && reachable(leg.from).has(leg.to));
    const validRoute = (route) => Boolean(route && Array.isArray(route.legs) && route.legs.length >= 1 && route.legs.length <= MAX_LEGS && route.legs.every(validLeg));
    const reverse = (legs) => legs.map((leg) => ({ from: leg.to, to: leg.from })).reverse();

    /** 從 at 開始搭這一段，最早到的那班（同時到的取晚開的）。 */
    function earliest(leg, base, at) {
        if (isFrequency(leg.from)) return frequencyRide(leg, base, at);
        let best = null;
        for (const event of departures(leg.from, base, at, at + MAX_WAIT, leg.to)) {
            if (best && event.dep >= best.arr) break;
            if (!best || event.arr <= best.arr) best = event;
        }
        return best;
    }

    function connect(legs, base, first) {
        const rides = [first];
        for (let i = 1; i < legs.length; i++) {
            const next = earliest(legs[i], base, rides[i - 1].arr + walk(legs[i - 1].to, legs[i].from));
            if (!next) return null;
            rides.push(next);
        }
        return asTrip(rides);
    }

    /** [lo, hi] 之間出發的全程接法；比別人早出發卻沒有比較早到的去掉。 */
    function trips(legs, base, lo, hi, limit = Infinity) {
        const out = [];
        const keep = (trip) => {
            while (out.length && out[out.length - 1].arr > trip.arr) out.pop();
            out.push(trip);
        };
        if (isFrequency(legs[0].from)) {
            let at = lo;
            while (at <= hi && out.length < limit) {
                const first = frequencyRide(legs[0], base, at);
                if (first.ready > hi) break;
                const trip = connect(legs, base, first);
                if (trip) keep(trip);
                at = Math.max(first.ready + first.freq.max, at + 1);
            }
            return out;
        }
        // 一次看六小時，不夠再往後，避免每分鐘更新都把整天算一遍。
        for (let start = lo; start <= hi && out.length < limit + 2; start += 360) {
            for (const first of departures(legs[0].from, base, start, Math.min(hi, start + 359), legs[0].to)) {
                const trip = connect(legs, base, first);
                if (trip) keep(trip);
                if (out.length >= limit + 4) break;
            }
        }
        return out.slice(0, limit);
    }

    const MARGINS = ["趕不上", "要衝刺", "要快走", "正常步行剛好", "可放慢"];
    function margin(gap, need) {
        const ratio = gap / need;
        const level = ratio < 0.55 ? 0 : ratio < 0.78 ? 1 : ratio < 1 ? 2 : ratio < 1.6 ? 3 : 4;
        return { level, text: MARGINS[level] };
    }

    /** 分段檢視：第 i 段可以搭的班次。第一段從 now 起；轉乘段從前一段到站起，標出轉乘餘裕與系統接好的那班。 */
    function segment(legs, base, trip, i, now, count = 8) {
        const leg = legs[i];
        if (isFrequency(leg.from)) return [{ ...trip.legs[i], pick: true, gap: null, margin: null }];
        const from = i ? trip.legs[i - 1].arr + 1 : now;
        const need = i ? walk(legs[i - 1].to, leg.from) : 0;
        const chosen = trip.legs[i];
        const all = departures(leg.from, base, from, from + 720, leg.to);
        const at = all.findIndex((event) => eventKey(event) === eventKey(chosen));
        // 等很久才接得上時，前面放不下也要看得到系統接的那班。
        const start = Math.max(0, at - count + 3);
        return all.slice(start, start + count).map((event) => ({
            ...event, pick: eventKey(event) === eventKey(chosen),
            gap: i ? event.dep - trip.legs[i - 1].arr : null, margin: i ? margin(event.dep - trip.legs[i - 1].arr, need) : null
        }));
    }

    /** 第 i 段改搭 event，後面的重新接。接不上回傳 null。 */
    function rebook(legs, base, trip, i, event) {
        const rides = [...trip.legs.slice(0, i), event];
        for (let k = i + 1; k < legs.length; k++) {
            const next = earliest(legs[k], base, rides[k - 1].arr + walk(legs[k - 1].to, legs[k].from));
            if (!next) return null;
            rides.push(next);
        }
        return asTrip(rides);
    }

    /**
     * 抵達規劃：date 當天 time 分要到，出發端走 before 分、抵達端走 after 分。now 是以 date 為基準的現在（過去的班次不列）。
     * status：ok 有剛好的班次；late 來不及；night 前後沒有車；none 完全找不到。
     */
    function plan(legs, { date, time, before, after, now = -Infinity }) {
        const lo = Math.max(time - after - 960, now + before);
        const options = lo > time + 960 ? [] : trips(legs, date, Math.ceil(lo), time + 960)
            .map((trip) => ({ ...trip, leave: trip.ready - before, end: trip.arr + after, late: trip.arr + after - time }));
        let at = -1;
        options.forEach((option, i) => {
            if (option.late <= 0) at = i;
        });
        const pick = (i, name) => options[i] ? [{ ...options[i], name }] : [];
        if (!options.length) return { status: "none", options: [], best: 0 };
        if (at < 0) {
            const started = time - after - 960 >= now + before;
            return { status: started ? "night" : "late", options: [...pick(0, started ? "首班車" : "最快一班"), ...pick(1, "再下一班")], best: 0 };
        }
        if (-options[at].late > 90) return { status: "night", options: [...pick(at, "前面最後一班"), ...pick(at + 1, "之後第一班")], best: 0 };
        const early = pick(at - 1, "提早一班");
        return { status: "ok", options: [...early, ...pick(at, "建議班次"), ...pick(at + 1, "再晚一班")], best: early.length };
    }

    /* ---------- 站點看板 ---------- */
    function board(id, base, now, count) {
        const s = station(id);
        if (isFrequency(id)) {
            const gap = headway(base, now);
            const path = metro.paths.find((item) => item.includes(id));
            const at = path.indexOf(id);
            return [path[0], path[path.length - 1]].filter((end) => end !== id).map((end) => ({ dir: end, title: `往${station(end).name}`, freq: gap || "closed", at, rows: [] }));
        }
        const coming = departures(id, base, now, now + DAY);
        // 方向與名稱看整天的班次，不會因為深夜剩一班就變掉。
        return directions(id, [...dayDepartures(id, base), ...dayDepartures(id, addDays(base, 1))])
            .map(({ dir, title }) => ({ dir, title, freq: null, rows: coming.filter((event) => event.dir === dir).slice(0, count) }));
    }

    /** 這些班次分成哪幾個方向：[{ dir, title, main }]，main 是最多班開往的終點。 */
    function directions(id, day) {
        const groups = new Map();
        for (const event of day) {
            if (!groups.has(event.dir)) groups.set(event.dir, new Map());
            const targets = groups.get(event.dir);
            targets.set(event.target, (targets.get(event.target) || 0) + 1);
        }
        return [...groups].map(([dir, targets]) => {
            const top = [...targets].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([target]) => target);
            const names = top.map((target) => station(target).name).join("・");
            return { dir, title: station(id).sys === "tr" ? `${dir}　往${names}` : `往${names}`, main: top[0] };
        }).sort((a, b) => a.dir < b.dir ? 1 : -1);
    }

    /* ---------- 整天時刻表 ---------- */
    const KINDS = [[1, "平日"], [2, "週六"], [4, "假日"]];

    /** 平日、週六、假日各自最近的一天；和 iso 同日型的就是 iso 本身。 */
    function dayChoices(iso) {
        return KINDS.map(([mask, name]) => {
            let date = iso;
            while (dayMask(date) !== mask) date = addDays(date, 1);
            return { mask, name, date, today: date === iso };
        });
    }

    /** 過了午夜、昨天的末班還沒開走時，「今天」指的是昨天那張表。now 跟著換成那天的分鐘。 */
    function serviceDay(id, iso, now) {
        const before = addDays(iso, -1);
        const late = now < 240 && !isFrequency(id) && dayDepartures(id, before).some((event) => event.dep >= now + DAY);
        return late ? { date: before, now: now + DAY } : { date: iso, now };
    }

    /** 某站某天的整張表：各方向，以及選定方向依小時分列的班次。hour 超過 23 是隔天凌晨。文湖線只有各時段的班距。 */
    function table(id, iso, dir = "") {
        if (isFrequency(id)) return { dirs: [], dir: "", hours: [], count: 0, bands: metro.headways.BR.find((row) => row.mask & dayMask(iso)).headways };
        const day = dayDepartures(id, iso);
        const dirs = directions(id, day);
        const chosen = dirs.find((item) => item.dir === dir) || dirs[0];
        const hours = new Map();
        const rows = day.filter((event) => chosen && event.dir === chosen.dir).map((event) => ({ ...event, shift: 0 }));
        for (const row of rows) {
            const hour = Math.floor(row.dep / 60);
            if (!hours.has(hour)) hours.set(hour, []);
            hours.get(hour).push(row);
        }
        // 不是開往主要終點的，標終點的第一個字；同字的多標一個字。
        const marks = new Map();
        if (station(id).sys !== "tr") {
            for (const { target } of rows) {
                if (target === chosen.main || marks.has(target)) continue;
                const name = station(target).name;
                marks.set(target, [...marks.values()].includes(name[0]) ? name.slice(0, 2) : name[0]);
            }
        }
        const mark = (row) => row.train ? `${row.cls} ${row.no}` : `${row.kind ? "直" : ""}${marks.get(row.target) || ""}`;
        const legend = [...(rows.some((row) => row.kind) ? [["直", "直達車"]] : []), ...[...marks].map(([target, text]) => [text, `到${station(target).name}`])];
        return {
            dirs, dir: chosen ? chosen.dir : "", count: rows.length, first: rows[0]?.dep, last: rows.at(-1)?.dep, legend,
            hours: [...hours].map(([hour, list]) => ({ hour, rows: list.map((row) => ({ ...row, mark: mark(row) })) }))
        };
    }

    const eventName = (event) => event.train ? `${event.cls} ${event.no}　往${station(event.target).name}` : `${event.kind ? "直達車　" : ""}往${station(event.target).name}`;
    const eventKey = (event) => `${event.from}|${event.sched ?? event.dep}|${event.no || event.target}|${event.kind || 0}`;

    return {
        DAY, SYSTEMS, MAX_LEGS, taipei, addDays, dayDiff, weekday, dayMask, calendarKnown, nextWorkday, clock, duration,
        stations, station, label, search, reachable, transfers, walk, ride, pathBetween, departures, dayDepartures, stopsOf,
        isFrequency, headway, validLeg, validRoute, reverse, trips, rebook, segment, margin, plan, board, table, dayChoices, serviceDay, eventName, eventKey,
        setTraDay, setTraLive, refresh, setTraBook, traBook, traKnown, traSource
    };
}));
