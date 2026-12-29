// 時刻表：狀態、儲存、對話框與事件。計算在 core.js，畫面排版在 views/。
(function () {
    "use strict";

    const VERSION = window.TransitVersion || "";      // 沒載到時頁尾空白，下一次檢查會換上
    const KEY = "transit_timetable_data";
    const LAYOUTS = [["cards", "彩色卡片"], ["glance", "一眼倒數"], ["timeline", "旅程時間軸"], ["dashboard", "總覽儀表板"], ["ticket", "車票卡滑動"]];
    const core = window.TransitCore;
    const $ = (id) => document.getElementById(id);
    const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    const icon = {
        walk: svg('<circle cx="13" cy="4.200" r="1.900" style="fill:currentColor;stroke:none"/><path d="m12.500 8-1.500 6 4 2.500L16 21M11 14l-1.500 3.500L7 21M12.500 8 8.500 10 8 13.500M12.500 8l2.500 3.500 3 .8"/>'),
        swap: svg('<path d="M7 4 3.500 7.500 7 11M4 7.500h13M17 13l3.500 3.500L17 20M20 16.500H7"/>'),
        edit: svg('<path d="m4 20 1-4L16.500 4.500l3 3L8 19l-4 1Z"/>'),
        add: svg('<path d="M12 5v14M5 12h14"/>'),
        search: svg('<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>'),
        refresh: svg('<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.500M20 4.500v5h-5"/>'),
        star: svg('<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8Z"/>'),
        left: svg('<path d="m14.500 6-6 6 6 6"/>'),
        right: svg('<path d="m9.500 6 6 6-6 6"/>'),
        minus: svg('<path d="M6 12h12"/>'),
        close: svg('<path d="m6 6 12 12M18 6 6 18"/>')
    };

    /* ---------- 儲存 ---------- */
    const SEED = {
        routes: [
            { id: "seed-zhongxiao", name: "範例：A7 → 忠孝新生", legs: [{ from: "A7", to: "A1" }, { from: "BL12", to: "BL14" }] },
            { id: "seed-nangang", name: "A7 → 南港", legs: [{ from: "A7", to: "A1" }, { from: "T1000", to: "T0980" }] }
        ],
        favs: ["A7", "A1", "BL12", "BL14", "T1000", "T0980"]
    };
    const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const clampWalk = (value) => Math.max(0, Math.min(120, Math.round(Number(value)) || 0));

    function clean(raw) {
        const data = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
        const seen = new Set();
        return {
            v: 1,
            seeded: Array.isArray(data.seeded) ? data.seeded.map(String) : [],
            routes: (Array.isArray(data.routes) ? data.routes : []).filter(core.validRoute).map((route) => {
                let id = typeof route.id === "string" && /^[\w-]{1,60}$/.test(route.id) ? route.id : newId();
                if (seen.has(id)) id = newId();
                seen.add(id);
                return { id, name: String(route.name || "").slice(0, 60), legs: route.legs.map(({ from, to }) => ({ from, to })) };
            }),
            favs: [...new Set(Array.isArray(data.favs) ? data.favs : [])].filter((id) => core.stations.has(id)),
            routeId: typeof data.routeId === "string" ? data.routeId : "",
            layout: LAYOUTS.some(([key]) => key === data.layout) ? data.layout : "cards",
            last: core.stations.has(data.last) ? data.last : "",
            dir: typeof data.dir === "string" ? data.dir.slice(0, 8) : "",
            before: data.before == null ? 15 : clampWalk(data.before),
            after: data.after == null ? 15 : clampWalk(data.after),
            reminder: data.reminder && Number.isFinite(data.reminder.at) ? { at: data.reminder.at, text: String(data.reminder.text || "").slice(0, 200) } : null
        };
    }

    let broken = false;      // 讀到看不懂的資料時不覆寫，讓使用者先匯出

    function load() {
        let raw = null;
        try {
            const text = localStorage.getItem(KEY);
            raw = text ? JSON.parse(text) : null;
        } catch {
            broken = true;
        }
        const data = clean(raw);
        // 種子只補一次：刪掉之後不會再出現。
        if (!data.seeded.includes("v1")) {
            const ids = new Set(data.routes.map((route) => route.id));
            data.routes.push(...SEED.routes.filter((route) => !ids.has(route.id)).map((route) => structuredClone(route)));
            data.favs = [...new Set([...data.favs, ...SEED.favs])];
            data.seeded.push("v1");
        }
        return data;
    }

    let data = load();
    let saveFailed = false;

    function save() {
        if (broken) return;
        try {
            localStorage.setItem(KEY, JSON.stringify(data));
            saveFailed = false;
        } catch {
            saveFailed = true;
        }
    }

    /* ---------- 狀態 ---------- */
    let clock = core.taipei();
    const ui = {
        page: "route", tab: "next", reversed: false, trip: null, card: "", more: false, open: "", leg: 0, held: null, day: 0, hour: null, jump: false,
        plan: { date: core.nextWorkday(clock.date), time: 600, option: null }, updated: clock
    };
    const routeLabel = (legs) => `${core.station(legs[0].from).name} → ${core.station(legs[legs.length - 1].to).name}`;
    const routeName = (route, legs = route.legs) => route.name && !ui.reversed ? route.name : routeLabel(legs);
    const currentRoute = () => data.routes.find((route) => route.id === data.routeId) || data.routes[0] || null;
    const currentLegs = () => {
        const route = currentRoute();
        return route && (ui.reversed ? core.reverse(route.legs) : route.legs);
    };

    /* ---------- 台鐵當天資料 ---------- */
    const asked = new Map();

    const standalone = document.documentElement.hasAttribute("data-standalone");      // 打包版沒有伺服器，改讀每天更新的合併檔
    let traFailed = false;      // 工具中心版：這次問伺服器沒有成功

    function wantTra(date) {
        if (standalone) return;
        const last = asked.get(date) || 0;
        if (Date.now() - last < 30 * 60000) return;
        asked.set(date, Date.now());
        fetch(`/api/transit/tra?date=${date}`).then((response) => response.ok ? response.json() : null).then((result) => {
            traFailed = !result;
            if (result && Array.isArray(result.trains)) {
                core.setTraDay(result);
                render();
            }
            else render();
        }).catch(() => { traFailed = true; render(); });      // 沒有伺服器就用內建的，畫面下方會標示
    }

    /* 台鐵即時誤點：工具中心版問本機服務，網站版問個人 Netlify 的轉接服務（relay/）。先顯示時刻表，查到再補上；有人在看才查，免費額度有限。 */
    const LIVE_URL = standalone ? "https://live--jfet-transit-live.netlify.app/api/transit/live" : "/api/transit/live";
    const LIVE_EVERY = 115000;
    const LIVE_KEEP = 6 * 60000;       // 資料時間超過這麼久就不用，改標延誤未知
    const IDLE = 10 * 60000;
    const live = { asked: 0, at: 0, state: "", error: "" };      // state：""還沒查、asking、ok、fail、idle
    let touched = Date.now();

    function wantLive() {
        if (document.hidden || live.busy) return;
        if (Date.now() - touched > IDLE) { if (live.state !== "ok") live.state = "idle"; return; }
        if (Date.now() - live.asked < LIVE_EVERY) return;
        live.asked = Date.now();
        live.busy = true;
        if (live.state !== "ok") live.state = "asking";
        const done = (result) => {
            live.busy = false;
            const at = Date.parse(result?.updatedAt);
            if (at && result.trains && Date.now() - at < LIVE_KEEP) {
                const { date, min } = core.taipei(at);
                live.at = at;
                live.state = "ok";
                core.setTraLive({ date, min, trains: result.trains });
            } else if (live.state !== "ok") {
                live.state = "fail";
                live.error = result?.error || "";
            }
            render();
        };
        fetch(LIVE_URL, { signal: AbortSignal.timeout(40000) }).then((response) => response.json()).then(done).catch(() => done(null));
    }

    function expireLive() {
        if (live.state !== "ok" || Date.now() - live.at < LIVE_KEEP) return;
        live.state = Date.now() - touched > IDLE ? "idle" : "fail";
        live.error = "";
        core.setTraLive(null);
    }

    let seenNow = 0;      // 以畫面基準日計的現在，抵達規劃與跨午夜的分段檢視和 clock.min 不同

    /** 台鐵班次的誤點標籤。沒有即時資料時不寫準點；很久以後才發車的不標。 */
    function delay(event) {
        if (!event || !event.train) return "";
        const mark = (level, text) => `<span class="tag delay t${level}">${text}</span>`;
        if (event.live) return event.delay ? mark(0, `晚 ${event.delay} 分`) : mark(3, "準點");
        const wait = event.train.stops[0][2] + event.shift - seenNow;
        if (wait > 180 || seenNow - (event.train.stops.at(-1)[1] + event.shift) > 60) return "";
        if (live.state === "asking") return mark(4, "誤點查詢中");
        return mark(4, wait > 0 && live.state === "ok" ? "未發車" : "延誤未知");
    }

    /** 晚點的車，展開時說明表定時間。 */
    const planned = (event) => event.live && event.delay && !event.gone ? `　表定 ${core.clock(event.sched)}，預估 ${core.clock(event.dep)}，誤點可能縮短，請提早到` : "";

    function liveText() {
        if (live.state === "ok") return `台鐵誤點 ${core.clock(core.taipei(live.at).min)} 更新，時間已加上誤點`;
        if (live.state === "asking") return "台鐵誤點查詢中";
        if (live.state === "idle") return "台鐵誤點暫停更新，點一下畫面繼續";
        return live.state === "fail" ? `台鐵延誤未知${live.error ? `（${esc(live.error)}）` : ""}` : "";
    }

    /* 網站版：GitHub 每天清晨更新 transit-data/tra.json。先用上次存的，再抓新的；抓不到就繼續用手上最新的。 */
    const BOOK_URL = "../transit-data/tra.json";
    const BOOK_CACHE = "transit-tra-data";
    let bookAt = 0;

    async function loadBook(force) {
        if (!standalone || !force && Date.now() - bookAt < 60 * 60000) return;
        const first = !bookAt;
        bookAt = Date.now();
        const store = await window.caches?.open(BOOK_CACHE).catch(() => null);
        try {
            const saved = first && await store?.match(BOOK_URL);
            if (saved && core.setTraBook(await saved.json())) render();
        } catch { /* 存的壞了就等新的 */ }
        try {
            const response = await fetch(BOOK_URL, { cache: "no-cache", signal: AbortSignal.timeout(20000) });
            if (!response.ok) throw new Error();
            const copy = response.clone();
            if (core.setTraBook(await response.json())) {
                store?.put(BOOK_URL, copy).catch(() => {});
                render();
            }
        } catch { bookAt = Date.now() - 50 * 60000; }      // 十分鐘後再試
    }

    /** 台鐵資料過期、快過期或很久沒更新時的說明；沒問題是空字串。date 是現在看的日期。 */
    function traNote(date) {
        if (core.traSource(date).kind === "live") return "";
        const { made, last } = core.traBook();
        const left = core.dayDiff(clock.date, last);
        const old = core.dayDiff(made, clock.date);
        const fix = standalone ? "請連上網路再重新整理；還是一樣就是自動更新壞了，需要處理" : "請確認電腦有連上網路，再按重新整理";
        if (left < 0) return `台鐵時刻表過期了，只到 ${dayText(last)}，查不到台鐵班次。${fix}`;
        if (!core.traKnown(date) && left >= 45) return `台鐵官方目前只公布到 ${dayText(last)}`;
        if (!core.traKnown(date)) return `手上的台鐵時刻表只到 ${dayText(last)}，查不到這一天。${fix}`;
        // 工具中心版每天向官方抓，問失敗才需要提醒。
        if (!standalone && !traFailed) return "";
        if (left < 14) return `台鐵時刻表只到 ${dayText(last)}，快過期了，需要更新`;
        if (old >= 4) return `台鐵時刻表 ${old} 天沒更新，臨時改點可能不準`;
        return "";
    }

    /* ---------- 畫面共用 ---------- */
    const btn = (action, value, html, cls = "", extra = "") => `<button type="button" data-a="${action}" data-v="${esc(value)}" class="${cls}" ${extra}>${html}</button>`;
    // 顏色用的 class：北捷依線路分色（ln-BL 等），桃機、台鐵用系統色。加上 ln 才會連文字一起上色。
    const paint = (id) => { const s = core.station(id); return s.sys === "tp" ? `tp ln-${s.line}` : s.sys; };
    const lineText = (id) => core.station(id).sys === "tp" ? `ln ln-${core.station(id).line}` : "";
    const sys = (id) => `<span class="sys ${paint(id)}">${core.SYSTEMS[core.station(id).sys]}</span>`;
    const tag = (m) => `<span class="tag t${m.level}">${m.text}</span>`;
    const left = (minute) => minute - clock.min;

    function count(minutes) {
        const m = Math.max(0, minutes);
        if (m >= 60) return { text: core.duration(m), full: core.duration(m), unit: "後出發", long: true };
        return { text: String(m), full: `${m} 分`, unit: m ? "分鐘後出發" : "現在出發", long: false };
    }

    function stops(event, mark = "") {
        return `<ol class="stops">${core.stopsOf(event).map((stop) => `<li class="${stop.at === null ? "skip" : ""}${stop.id === mark ? " mark" : ""}"><time>${stop.at === null ? "不停" : core.clock(stop.at)}</time><span>${esc(stop.name)}</span></li>`).join("")}</ol>`;
    }

    const dayText = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}（${"日一二三四五六"[core.weekday(iso)]}）`;
    const lateText = (late) => late > 0 ? `遲到 ${core.duration(late)}` : late ? `早到 ${core.duration(-late)}` : "準時到";
    const dayWord = (minute) => minute < 0 ? "（前一天）" : minute >= core.DAY ? "（隔天）" : "";

    let shown = null;      // 畫面上正在看的那趟，給提醒與行事曆用
    const helpers = {
        core, esc, icon, sys, paint, lineText, btn, tag, delay, planned, stops, count, left, lateText, dayWord,
        noTrip: (legs) => legs.some((leg) => core.station(leg.from).sys === "tr") && !core.traKnown(clock.date)
            ? "沒有台鐵今天的時刻表，查不到這條路線" : "一天內都沒有接得上的班次，請檢查路線的轉乘站",
        wait: (legs, trip, i) => trip.legs[i].freq ? "" : tag(core.margin(trip.legs[i].dep - trip.legs[i - 1].arr, core.walk(legs[i - 1].to, legs[i].from))),
        bell(minute, trip) {
            // 誤點可能縮短，提醒用表定時間算，免得太晚出門。
            const first = trip.legs[0];
            shown = { minute: minute - (first.dep - (first.sched ?? first.dep)), trip };
            const on = data.reminder;
            return btn("bell", "", on ? `提醒已設 ${core.clock(core.taipei(on.at).min)}` : "設出門提醒", `outline${on ? " on" : ""}`, 'aria-haspopup="menu"');
        }
    };
    const views = Object.fromEntries(LAYOUTS.map(([key]) => [key, window.TransitViews[key](helpers)]));
    let view = views.cards;
    // 版面 4 的總覽：其他路線的下一班、每個收藏站各方向的下一班。
    helpers.overview = () => ({
        routes: data.routes.filter((route) => route !== currentRoute()).map((route) => ({ id: route.id, name: route.name || routeLabel(route.legs), trip: core.trips(route.legs, clock.date, clock.min, clock.min + core.DAY, 1)[0] })),
        stations: data.favs.map((id) => ({ station: core.station(id), groups: core.board(id, clock.date, clock.min, 1) }))
    });

    function applyLayout() {
        view = views[data.layout];
        document.body.dataset.layout = data.layout;
        document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
    }

    /* ---------- 路線頁 ---------- */
    function routeHead() {
        const route = currentRoute();
        // 總覽儀表板的下一班頁本來就列出全部路線，這裡只放名稱。
        const own = view.ownRoutes && ui.tab === "next";
        return `<div class="bar">${own ? `<b class="grow title">${esc(routeName(route, currentLegs()))}</b>` : `<div class="row scroll grow">${data.routes.map((item) => btn("route", item.id, esc(item === route ? routeName(item, currentLegs()) : item.name || routeName(item)), `pill${item === route ? " on" : ""}`, `aria-pressed="${item === route}"`)).join("")}</div>`}
            <div class="tools">${btn("reverse", "", icon.swap, `icon${ui.reversed ? " on" : ""}`, `aria-label="反轉成回程" aria-pressed="${ui.reversed}"`)}${btn("edit", "", icon.edit, "icon", 'aria-label="修改路線"')}${btn("new", "", icon.add, "icon", 'aria-label="新增路線"')}</div></div>`;
    }

    const tabs = () => `<div class="switch" role="group" aria-label="路線模式">${btn("tab", "next", "下一班", ui.tab === "next" ? "on" : "", `aria-pressed="${ui.tab === "next"}"`)}${btn("tab", "plan", "抵達規劃", ui.tab === "plan" ? "on" : "", `aria-pressed="${ui.tab === "plan"}"`)}</div>`;
    const usesTra = (legs) => legs.some((leg) => core.station(leg.from).sys === "tr");

    function nextView() {
        const legs = currentLegs();
        const trips = core.trips(legs, clock.date, clock.min, clock.min + core.DAY, 6);
        const picked = trips.find((trip) => trip.id === ui.trip) || trips[0];
        if (!picked || ui.trip !== picked.id) ui.trip = null;
        ui.current = picked;
        const gap = trips.length ? left(trips[0].dep) : 0;
        const notice = gap > 90 ? `接下來 ${core.duration(gap)}沒有車，下一班是${trips[0].dep >= core.DAY ? "明天" : "今天"} ${core.clock(trips[0].dep)}` : "";
        return view.route({ legs, trips, picked, more: ui.more, notice, name: esc(routeName(currentRoute(), legs)) });
    }

    function planForm() {
        const step = (label, id, value, minus, plus, mode) => `<div class="field"><label for="${id}">${label}</label><div class="stepper">${btn("step", `${id}:-1`, minus, "", `aria-label="${label}減少"`)}<input id="${id}" value="${value}" inputmode="numeric" autocomplete="off" enterkeyhint="done">${btn("step", `${id}:1`, plus, "", `aria-label="${label}增加"`)}</div>${mode || ""}</div>`;
        return `<div class="form">
            <div class="field"><label for="plan-date">抵達日期</label><div class="hub-date-row"><input id="plan-date" type="text" data-date data-date-weekday inputmode="numeric" autocomplete="off" enterkeyhint="done"><button type="button" class="hub-cal-button" data-cal-open aria-label="開啟日曆" aria-expanded="false"><svg class="hub-cal-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4"/></svg></button></div></div>
            ${step("想幾點到", "plan-time", core.clock(ui.plan.time), icon.left, icon.right)}
            ${step("家到車站（分）", "plan-before", data.before, icon.minus, icon.add)}
            ${step("車站到目的地（分）", "plan-after", data.after, icon.minus, icon.add)}</div>`;
    }

    function planOut() {
        const legs = currentLegs();
        const { date, time } = ui.plan;
        const now = clock.min - core.dayDiff(clock.date, date) * core.DAY;
        seenNow = now;
        const result = core.plan(legs, { date, time, before: data.before, after: data.after, now });
        const chosen = result.options[Math.min(ui.plan.option ?? result.best, result.options.length - 1)];
        ui.planResult = result;
        const notes = [];
        if (core.dayDiff(clock.date, date) < 0) notes.push("這一天已經過了，請選今天以後的日期");
        else if (result.status === "late") notes.push(`${core.clock(time)} 前到不了，最快 ${core.clock(result.options[0].end)} 到`);
        else if (result.status === "night") notes.push(`${core.clock(time)} 前後沒有剛好的車，以下是最接近的班次`);
        if (!core.calendarKnown(date)) notes.push(`${date.slice(0, 4)} 年的國定假日還沒公布，只依週末判斷假日`);
        return view.plan({ legs, result, chosen, before: data.before, after: data.after, name: esc(routeName(currentRoute(), legs)), notice: notes.map((text) => `<p class="notice">${text}</p>`).join("") });
    }

    /* ---------- 分段檢視：看的是點進來那一趟，車開走後仍保留，路上也能看轉乘 ---------- */
    const heldNow = () => clock.min - core.dayDiff(clock.date, ui.held.base) * core.DAY;

    function segmentView() {
        const { legs, base } = ui.held;
        const trip = ui.held.trip = core.refresh(legs, base, ui.held.trip);
        const now = heldNow();
        seenNow = now;
        const rows = core.segment(legs, base, trip, ui.leg, Math.min(now, trip.legs[0].dep));
        ui.rows = rows;
        // 跨過午夜時基準日不同，倒數要用那一天的「現在」。
        const saved = clock;
        clock = { ...clock, min: now };
        try {
            return view.segment({ legs, leg: ui.leg, trip, rows, open: ui.open, card: ui.card });
        } finally {
            clock = saved;
        }
    }

    /* ---------- 站點看板 ---------- */
    const boardStation = () => data.last || data.favs[0] || "";

    function stationHead(id) {
        const s = id && core.station(id);
        const pills = [...new Set([...data.favs, ...(id ? [id] : [])])].map((item) => {
            const one = core.station(item);
            return btn("station", item, `${core.SYSTEMS[one.sys]} ${esc(core.label(one))}`, `pill ${lineText(item)}${item === id ? " on" : ""}`, `aria-pressed="${item === id}"`);
        }).join("");
        const fav = data.favs.includes(id);
        return `<div class="bar"><div class="row scroll grow">${pills}</div><div class="tools">${s ? btn("fav", id, icon.star, `icon star${fav ? " on" : ""}`, `aria-label="${fav ? "取消收藏" : "收藏這一站"}" aria-pressed="${fav}"`) : ""}${btn("find", "", icon.search, "icon", 'aria-label="搜尋車站"')}${btn("refresh", "", icon.refresh, "icon", 'aria-label="立即更新"')}</div></div>${s ? "" : `<p class="empty">還沒有選車站，按放大鏡搜尋。</p>`}`;
    }

    function boardView() {
        const id = boardStation();
        const s = id && core.station(id);
        const head = stationHead(id);
        if (!s) return head;
        const groups = core.board(id, clock.date, clock.min, ui.more ? 12 : view.boardRows || 3);
        if (!groups.length) return `${head}<p class="empty">${s.sys === "tr" && !core.traKnown(clock.date) ? "沒有今天的台鐵時刻表" : "查不到從這一站開出的班次"}</p>`;
        return head + view.board({ groups, open: ui.open, more: ui.more, station: s, card: ui.card });
    }

    /* ---------- 整天時刻表 ---------- */
    /** 現在看的是哪一天的表：today 是「今天」那個選項，過了午夜末班還沒開走時仍是昨天。 */
    function tableDay(id) {
        const service = core.serviceDay(id, clock.date, clock.min);
        const choices = core.dayChoices(service.date);
        const chosen = choices.find((item) => item.mask === ui.day) || choices.find((item) => item.today);
        return { choices, chosen, now: chosen.today ? service.now : null };
    }

    function tableView() {
        const id = boardStation();
        const head = stationHead(id);
        if (!id) return head;
        const { choices, chosen, now } = tableDay(id);
        const t = core.table(id, chosen.date, data.dir);
        const option = (action, value, text, on) => btn(action, value, text, on ? "on" : "", `aria-pressed="${on}"`);
        const days = `<div class="switch" role="group" aria-label="哪一天">${choices.map((item) => option("day", item.mask, item.today ? `今天・${item.name} ${dayText(item.date).slice(0, -3)}` : `${item.name} ${dayText(item.date)}`, item === chosen)).join("")}</div>`;
        const dirs = t.dirs.length > 1 ? `<div class="switch dirs" role="group" aria-label="方向">${t.dirs.map((item) => option("dir", item.dir, esc(item.title), item.dir === t.dir)).join("")}</div>` : "";
        const top = `${head}<div class="table-head">${dirs}${days}</div>`;
        if (t.bands) {
            return `${top}<p class="small muted center">文湖線官方只公布班距，沒有逐班時刻；兩個方向相同</p><div class="bands">${t.bands.map(([start, end, min, max]) => `<div class="thin line${now !== null && now >= start && now < end ? " now" : ""}"><b class="time grow">${core.clock(start)} – ${core.clock(end)}</b><span>約每 ${min === max ? min : `${min}–${max}`} 分一班</span></div>`).join("")}</div>`;
        }
        const unknown = core.station(id).sys === "tr" && !core.traKnown(chosen.date);
        if (!t.count) return `${top}<p class="empty">${unknown ? "沒有這一天的台鐵時刻表" : "這一天沒有從這一站開出的班次"}</p>`;
        const rows = t.hours.flatMap((item) => item.rows);
        const next = now === null ? null : rows.find((row) => row.dep >= now) || null;
        // 儀表板與車票一次看一個小時：選過的優先，其次是下一班那個小時，不是今天的表就看現在這個鐘點。
        const want = ui.hour ?? Math.floor((next ? next.dep : now ?? clock.min) / 60);
        const hour = (t.hours.find((item) => item.hour >= want) || t.hours.at(-1)).hour;
        const note = `首班 ${core.clock(t.first)}・末班 ${core.clock(t.last)}・共 ${t.count} 班${now !== null && !next ? "・今天的車都開走了" : ""}`;
        return `${top}<p class="small muted center">${note}</p>${view.table({ hours: t.hours, hour, state: { now, next, open: ui.open } })}
            <p class="legend small muted">${t.legend.map(([text, word]) => `<span><b>${esc(text)}</b> ${esc(word)}</span>`).join("")}<span>點分鐘看沿線各站</span></p>`;
    }

    /* ---------- 畫出來 ---------- */
    /** 現在看的是哪一天的班次。 */
    const viewDate = () => ui.page === "table" ? tableDay(boardStation()).chosen.date : ui.page === "route" && ui.tab === "plan" ? ui.plan.date : clock.date;

    /** 目前畫面看得到今天的台鐵班次，才需要誤點。整天時刻表只列表定時間。 */
    function usesLive() {
        const traRoute = (route) => usesTra(route.legs);
        if (ui.page === "table") return false;
        if (ui.page === "board") return core.station(boardStation())?.sys === "tr";
        if (ui.page === "segment" && ui.held) return usesTra(ui.held.legs);
        if (!currentLegs()) return false;
        if (ui.tab === "plan") return usesTra(currentLegs()) && core.dayDiff(ui.plan.date, clock.date) === 0;
        return usesTra(currentLegs()) || Boolean(view.ownRoutes) && (data.routes.some(traRoute) || data.favs.some((id) => core.station(id).sys === "tr"));
    }

    function footText(tra) {
        const now = `${core.clock(ui.updated.min)} 更新`;
        const wide = usesLive();
        const parts = [wide ? `捷運依時刻表推算・延誤未知　${now}` : `時刻表推算・延誤未知　${now}`];
        if (wide && liveText()) parts.push(liveText());
        if (tra) {
            const source = core.traSource(viewDate());
            const day = (text) => dayText(String(text).slice(0, 10));
            if (source.kind === "live") parts.push(source.stale ? `台鐵是舊資料，${day(source.fetchedAt)} 下載` : "台鐵官方當日時刻表");
            if (source.kind === "built-in") parts.push(source.daily ? `台鐵時刻表 ${day(source.made)} 更新` : `台鐵用內建時刻表，${day(source.made)} 產生`);
        }
        if (saveFailed) parts.push("這個瀏覽器不能儲存，關掉後設定會不見");
        if (broken) parts.push("存在這台裝置的資料壞了，這次的修改不會儲存");
        return parts.map((text) => `<span>${text}</span>`).join("") + `<span>${VERSION}</span>`;
    }

    let formFor = "";

    function render() {
        clock = core.taipei();
        ui.updated = clock;
        seenNow = clock.min;
        shown = null;
        expireLive();
        if (usesLive()) wantLive();
        const box = $("view");
        const scrolls = [...box.querySelectorAll(".scroll")].map((node) => node.scrollLeft);
        const focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement : null;
        const focusKey = focus && focus.dataset.a ? [focus.dataset.a, focus.dataset.v] : null;
        const legs = currentLegs();
        let tra = false;
        document.querySelectorAll(".nav button").forEach((node) => node.classList.toggle("on", node.dataset.v === (ui.page === "segment" ? "route" : ui.page)));

        if (ui.page === "board" || ui.page === "table") {
            box.innerHTML = ui.page === "board" ? boardView() : tableView();
            const id = boardStation();
            tra = Boolean(id) && core.station(id).sys === "tr";
        } else if (!legs) {
            box.innerHTML = `<p class="empty">還沒有路線。</p>${btn("new", "", "新增路線", "outline")}`;
        } else if (ui.page === "segment" && ui.held) {
            box.innerHTML = segmentView();
            tra = usesTra(ui.held.legs);
        } else if (ui.tab === "plan") {
            // 表單只在切進來或換路線時重畫，避免打字打到一半被清掉。
            const key = `${data.layout}|${data.routeId}|${ui.reversed}|${data.routes.length}`;
            if (!$("plan-out") || formFor !== key) {
                box.innerHTML = `${tabs()}${routeHead()}<div class="two"><div>${planForm()}</div><div id="plan-out"></div></div>`;
                window.ToolsHubDate.set($("plan-date"), ui.plan.date);
                formFor = key;
            }
            $("plan-out").innerHTML = planOut();
            tra = usesTra(legs);
        } else {
            box.innerHTML = tabs() + routeHead() + nextView();
            tra = usesTra(legs);
        }
        if (tra) {
            wantTra(clock.date);
            if (ui.page === "table") wantTra(tableDay(boardStation()).chosen.date);
            if (ui.page === "route" && ui.tab === "plan") wantTra(ui.plan.date);
            else if (clock.min > 1200) wantTra(core.addDays(clock.date, 1));
        }
        // 儀表板的下一班頁也列其他路線與收藏站，裡面有台鐵就要一起看。
        const listed = view.ownRoutes && ui.page === "route" && ui.tab === "next" && (data.favs.some((id) => core.station(id).sys === "tr") || data.routes.some((route) => usesTra(route.legs)));
        const note = tra || listed ? traNote(viewDate()) : "";
        $("tra-note").hidden = !note;
        if ($("tra-note").textContent !== note) $("tra-note").textContent = note;
        $("foot").innerHTML = footText(tra);
        box.querySelectorAll(".swipe").forEach(bindSwipe);
        const rows = box.querySelectorAll(".scroll");
        rows.forEach((node, i) => {
            node.scrollLeft = scrolls[i] || 0;
            const on = node.querySelector(".on");
            if (on && (on.offsetLeft < node.scrollLeft || on.offsetLeft + on.offsetWidth > node.scrollLeft + node.clientWidth)) node.scrollLeft = on.offsetLeft - 24;
        });
        if (ui.jump) {
            ui.jump = false;
            box.querySelector(".hour.now, .hour:not(.gone)")?.scrollIntoView({ block: "center" });
        }
        if (focusKey && !box.contains(document.activeElement)) {
            const again = [...box.querySelectorAll("[data-a]")].find((node) => node.dataset.a === focusKey[0] && node.dataset.v === focusKey[1]);
            if (again) again.focus({ preventScroll: true });
        }
    }

    /* 左右滑的卡片：停下來之後，把停在的那張當成選取。 */
    function bindSwipe(node) {
        const cards = [...node.children];
        const place = (i) => cards[i].offsetLeft - (node.clientWidth - cards[i].offsetWidth) / 2;
        node.scrollLeft = place(Number(node.dataset.i));
        let timer = 0;
        node.addEventListener("scroll", () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (!node.isConnected) return;
                const gaps = cards.map((_, i) => Math.abs(place(i) - node.scrollLeft));
                const i = gaps.indexOf(Math.min(...gaps));
                if (i !== Number(node.dataset.i)) actions[node.dataset.swipe](cards[i].dataset.v);
            }, 160);
        });
    }

    function go(page) {
        ui.page = page;
        ui.open = "";
        ui.card = "";
        ui.more = false;
        ui.day = 0;
        ui.hour = null;
        if (page !== "segment") ui.held = null;
        scrollTo(0, 0);
        jumpToNow();
        render();
    }

    /** 看今天的整張表時，下一次畫完捲到現在這個小時（儀表板與車票本來就只看一個小時）。 */
    function jumpToNow() {
        ui.jump = ui.page === "table" && !ui.day && !["dashboard", "ticket"].includes(data.layout);
    }

    /* ---------- 選站 ---------- */
    let picking = null;

    function openPicker({ title, ids = null, near = [], onPick }) {
        picking = { ids, near, onPick, sys: "" };
        $("picker-title").textContent = title;
        $("picker-input").value = "";
        drawPicker();
        $("picker").showModal();
        // 手機一打開就跳鍵盤會蓋住清單，只有用滑鼠的裝置才自動聚焦。
        if (matchMedia("(pointer: fine)").matches) $("picker-input").focus();
        else document.activeElement.blur();
    }

    function drawPicker() {
        const text = $("picker-input").value;
        const { ids, near, sys: only } = picking;
        const systems = ["ty", "tp", "tr"].filter((key) => !ids || [...ids].some((id) => core.station(id).sys === key));
        $("picker-systems").innerHTML = systems.length > 1 ? [["", "全部"], ...systems.map((key) => [key, core.SYSTEMS[key]])].map(([key, name]) => btn("system", key, name, `pill${key === only ? " on" : ""}`, `aria-pressed="${key === only}"`)).join("") : "";
        // 北捷各線的字用該線顏色；其他系統不變。
        const line = (s) => ` ${lineText(s.id)}`;
        const row = (s, note = "") => `<button type="button" class="station" data-a="pick" data-v="${s.id}">${sys(s.id)}<b class="grow${line(s)}">${esc(core.label(s))}</b><span class="small ${note ? "muted" : `muted${line(s)} dot`}">${note || esc(s.group)}</span></button>`;
        const found = core.search(text, { sys: only, ids });
        const groups = new Map();
        for (const s of found) {
            const key = s.sys === "tr" ? `台鐵・${s.group}` : `${core.SYSTEMS[s.sys]}・${s.group}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(s);
        }
        const nearby = !text && !only && near.length ? `<h3>走得到的轉乘站</h3>${near.map((s) => row(s, `步行約 ${s.walk} 分`)).join("")}` : "";
        $("picker-list").innerHTML = nearby + [...groups].map(([name, list]) => `<h3 class="${line(list[0])} dot">${esc(name)}</h3>${list.map((s) => row(s)).join("")}`).join("")
            || `<p class="empty">沒有符合「${esc(text)}」的車站</p>`;
        $("picker-list").scrollTop = 0;
    }

    /* ---------- 路線編輯 ---------- */
    let draft = null;

    function openEditor(route) {
        draft = route ? { id: route.id, name: route.name, legs: route.legs.map((leg) => ({ ...leg })) } : { id: "", name: "", legs: [{ from: "", to: "" }] };
        draft.sure = false;
        $("editor-title").textContent = route ? "修改路線" : "新增路線";
        drawEditor();
        $("editor").showModal();
    }

    function drawEditor(error = "") {
        const name = (id) => id ? `${sys(id)}<b class="grow ${lineText(id)}">${esc(core.label(core.station(id)))}</b>` : `<span class="grow muted">選車站</span>`;
        const typed = $("editor-name");
        if (typed) draft.name = typed.value;
        $("editor-body").innerHTML = `<div class="field"><label for="editor-name">路線名稱（可以不填）</label><input id="editor-name" maxlength="60" autocomplete="off" value="${esc(draft.name)}" placeholder="例：家 → 公司"></div>
            ${draft.legs.map((leg, i) => {
                const before = i && draft.legs[i - 1].to && leg.from ? core.walk(draft.legs[i - 1].to, leg.from) : 0;
                return `${before ? `<p class="walk">${icon.walk}<span class="grow">步行約 ${before} 分（估計）${before > 25 ? "，有點遠，確認一下轉乘站" : ""}</span></p>` : ""}
                    <fieldset><legend>第 ${i + 1} 段</legend>${draft.legs.length > 1 ? btn("drop-leg", i, icon.close, "icon drop", `aria-label="刪除第 ${i + 1} 段"`) : ""}
                    ${btn("choose", `${i}:from`, `<span class="small muted">從</span>${name(leg.from)}`, "choose")}${btn("choose", `${i}:to`, `<span class="small muted">到</span>${name(leg.to)}`, "choose", leg.from ? "" : "disabled")}</fieldset>`;
            }).join("")}
            ${draft.legs.length < core.MAX_LEGS ? btn("add-leg", "", "加一段轉乘", "more") : `<p class="small muted center">最多 ${core.MAX_LEGS} 段</p>`}
            <p class="bad" role="alert">${error}</p>
            <div class="dialog-actions">${draft.id ? btn("delete", "", draft.sure ? "再按一次刪除" : "刪除路線", `outline danger${draft.sure ? " on" : ""}`) : ""}${btn("save", "", "儲存", "solid")}</div>`;
    }

    function chooseStation(i, side) {
        const leg = draft.legs[i];
        const done = (id) => {
            draft.name = $("editor-name").value;
            leg[side] = id;
            if (side === "from" && leg.to && !core.reachable(id).has(leg.to)) leg.to = "";
            drawEditor();
        };
        if (side === "from") openPicker({ title: `第 ${i + 1} 段：從哪一站上車`, near: i && draft.legs[i - 1].to ? core.transfers(draft.legs[i - 1].to) : [], onPick: done });
        else openPicker({ title: `從 ${core.label(core.station(leg.from))} 到哪一站`, ids: core.reachable(leg.from), onPick: done });
    }

    function saveRoute() {
        draft.name = $("editor-name").value.trim();
        const missing = draft.legs.findIndex((leg) => !core.validLeg(leg));
        if (missing >= 0) return drawEditor(`第 ${missing + 1} 段還沒選好上下車的車站`);
        const route = { id: draft.id || newId(), name: draft.name, legs: draft.legs.map(({ from, to }) => ({ from, to })) };
        const at = data.routes.findIndex((item) => item.id === route.id);
        if (at >= 0) data.routes[at] = route;
        else data.routes.push(route);
        data.routeId = route.id;
        ui.reversed = false;
        ui.trip = null;
        ui.plan.option = null;
        formFor = "";
        save();
        $("editor").close();
        go("route");
    }

    /* ---------- 設定 ---------- */
    let message = "";

    function drawSettings() {
        const theme = window.ToolsHubTheme.preference();
        $("settings-body").innerHTML = `<h3>介面版面</h3><div class="layouts" role="group" aria-label="介面版面">${LAYOUTS.map(([key, name]) => btn("layout", key, name, `pill${data.layout === key ? " on" : ""}`, `aria-pressed="${data.layout === key}"`)).join("")}</div>
            <h3>深淺色</h3><div class="switch" role="group" aria-label="深淺色">${[["system", "跟隨系統"], ["light", "淺色"], ["dark", "深色"]].map(([key, name]) => btn("theme", key, name, theme === key ? "on" : "", `aria-pressed="${theme === key}"`)).join("")}</div>
            <h3>路線與收藏</h3><p class="small muted">存在這台裝置，換手機或清除瀏覽器資料會消失。換裝置前先匯出。</p>
            <div class="dialog-actions">${btn("export", "", "匯出", "outline")}${btn("import", "", "匯入", "outline")}</div>
            <p role="status" class="small">${esc(message)}</p>
            <p class="small muted center"><a href="help.html">使用說明</a>　${VERSION}</p>`;
    }

    function download(name, type, text) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([text], { type }));
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }

    async function importFile(file) {
        try {
            const raw = JSON.parse(await file.text());
            if (!raw || raw.app !== "transit-timetable" || !raw.data) throw new Error();
            const incoming = clean(raw.data);
            const have = new Map(data.routes.map((route) => [JSON.stringify(route.legs) + route.name, route]));
            let added = 0;
            for (const route of incoming.routes) {
                if (have.has(JSON.stringify(route.legs) + route.name)) continue;
                data.routes.push({ ...route, id: data.routes.some((item) => item.id === route.id) ? newId() : route.id });
                added++;
            }
            const favs = data.favs.length;
            data.favs = [...new Set([...data.favs, ...incoming.favs])];
            data.before = incoming.before;
            data.after = incoming.after;
            broken = false;
            save();
            message = `已加入 ${added} 條路線、${data.favs.length - favs} 個收藏站，原本的都保留`;
        } catch {
            message = "這不是時刻表匯出的檔案，沒有匯入";
        }
        formFor = "";
        drawSettings();
        render();
    }

    /* ---------- 提醒 ---------- */
    // 把「基準日的第幾分鐘」換成實際時間。
    const toMs = (base, minute) => Date.parse(`${base}T00:00:00+08:00`) + minute * 60000;

    function bellMenu(anchor) {
        const { minute, trip } = shown;
        const base = ui.tab === "plan" ? ui.plan.date : clock.date;
        const at = toMs(base, minute);
        const word = ui.tab === "plan" ? "出門" : "發車";
        const name = routeName(currentRoute(), currentLegs());
        const text = `${core.clock(minute)} ${word}：${name}`;
        const soon = at - 5 * 60000 <= Date.now();
        const items = [{ head: soon ? "這班快開了，來不及設提醒" : "這個頁面要開著才會響" }, ...[5, 10, 15, 20, 30].filter((n) => at - n * 60000 > Date.now()).map((n) => ({
            label: `${word}前 ${n} 分提醒`, note: core.clock(minute - n), run: () => setReminder(at - n * 60000, text)
        })), { sep: true }, { label: "加入行事曆", run: () => addCalendar(base, minute, trip, name) }];
        if (data.reminder) items.push({ label: "取消提醒", danger: true, run: () => setReminder(null) });
        window.ToolsHubMenu.open(anchor, items, { align: "start", label: "出門提醒" });
    }

    function setReminder(at, text) {
        data.reminder = at ? { at, text } : null;
        save();
        if (at && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
        render();
    }

    function addCalendar(base, minute, trip, name) {
        const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
        const safe = (text) => text.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
        const detail = trip.legs.map((ride) => `${core.station(ride.from).name} ${core.clock(ride.dep)} → ${core.clock(ride.arr)}`).join("\n");
        download("出門提醒.ics", "text/calendar", ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//transit-timetable//ZH", "BEGIN:VEVENT",
            `UID:${newId()}@transit-timetable`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(toMs(base, minute))}`, `DTEND:${stamp(toMs(base, trip.end ?? trip.arr))}`,
            `SUMMARY:${safe(`出門：${name}`)}`, `DESCRIPTION:${safe(`${detail}\n時刻表推算，延誤未知`)}`,
            "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:該出門了", "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"));
    }

    function checkReminder() {
        if (!data.reminder || Date.now() < data.reminder.at) return;
        const { at, text } = data.reminder;
        data.reminder = null;
        save();
        // 關掉頁面很久才回來，就不再提醒舊的。
        if (Date.now() - at < 30 * 60000) {
            $("alarm").innerHTML = `<b class="grow">${esc(text)}</b>${btn("alarm-off", "", "知道了", "outline")}`;
            $("alarm").hidden = false;
            try { navigator.vibrate?.([300, 150, 300]); } catch { /* 不支援震動 */ }
            beep();
            if ("Notification" in window && Notification.permission === "granted") {
                try { new Notification("該出門了", { body: text }); } catch { /* 手機瀏覽器不允許直接跳通知 */ }
            }
        }
        render();
    }

    let audio = null;
    function beep() {
        try {
            audio = audio || new AudioContext();
            for (let i = 0; i < 3; i++) {
                const tone = audio.createOscillator();
                const gain = audio.createGain();
                gain.gain.value = 0.15;
                tone.frequency.value = 880;
                tone.connect(gain).connect(audio.destination);
                tone.start(audio.currentTime + i * 0.4);
                tone.stop(audio.currentTime + i * 0.4 + 0.2);
            }
        } catch { /* 沒有聲音時畫面上仍有提醒 */ }
    }

    /* ---------- 動作 ---------- */
    const actions = {
        page: (v) => go(v),
        tab: (v) => { ui.tab = v; ui.more = false; ui.plan.option = null; formFor = ""; if (v === "next") ui.trip = null; render(); },
        route: (v) => { data.routeId = v; ui.reversed = false; ui.trip = null; ui.plan.option = null; save(); render(); },
        reverse: () => { ui.reversed = !ui.reversed; ui.trip = null; ui.plan.option = null; render(); },
        new: () => openEditor(null),
        edit: () => openEditor(currentRoute()),
        trip: (v) => { ui.trip = Number(v); render(); },
        more: () => { ui.more = !ui.more; render(); },
        seg: (v) => { ui.held = { legs: currentLegs(), base: clock.date, trip: ui.current }; ui.leg = Number(v); go("segment"); },
        leg: (v) => { ui.leg = Number(v); ui.open = ""; ui.card = ""; render(); },
        card: (v) => { ui.card = v; ui.open = ""; render(); },
        slide: (v, node) => { const box = node.closest(".slide").previousElementSibling; const next = box.children[Number(box.dataset.i) + Number(v)]; if (next) actions[box.dataset.swipe](next.dataset.v); },
        layout: (v) => { data.layout = v; save(); applyLayout(); formFor = ""; jumpToNow(); render(); if ($("settings").open) drawSettings(); },
        palette: (_, node) => window.ToolsHubMenu.open(node, LAYOUTS.map(([key, name]) => ({ label: name, on: data.layout === key, run: () => actions.layout(key) })), { label: "介面版面" }),
        open: (v) => { ui.open = ui.open === v ? "" : v; render(); },
        rebook: (v) => {
            const event = ui.rows.find((row) => core.eventKey(row) === v);
            const trip = event && core.rebook(ui.held.legs, ui.held.base, ui.held.trip, ui.leg, event);
            if (trip) ui.held.trip = trip;
            ui.open = "";
            ui.card = "";
            render();
        },
        option: (v) => { ui.plan.option = Number(v); render(); },
        step: (v) => {
            const [id, sign] = v.split(":");
            const node = $(id);
            if (id === "plan-time") ui.plan.time = ((Number(sign) > 0 ? Math.floor(ui.plan.time / 15) + 1 : Math.ceil(ui.plan.time / 15) - 1) * 15 + core.DAY) % core.DAY;
            else { const key = id.slice(5); data[key] = clampWalk(data[key] + Number(sign)); save(); }
            node.value = id === "plan-time" ? core.clock(ui.plan.time) : data[id.slice(5)];
            node.classList.remove("is-bad");
            ui.plan.option = null;
            render();
        },
        station: (v) => { data.last = v; ui.open = ""; ui.card = ""; ui.more = false; ui.hour = null; save(); jumpToNow(); render(); },
        day: (v) => { ui.day = tableDay(boardStation()).choices.some((item) => item.today && item.mask === Number(v)) ? 0 : Number(v); ui.open = ""; ui.hour = null; jumpToNow(); render(); },
        dir: (v) => { data.dir = v; ui.open = ""; ui.hour = null; save(); render(); },
        hour: (v) => { ui.hour = Number(v); ui.open = ""; render(); },
        fav: (v) => { data.favs = data.favs.includes(v) ? data.favs.filter((id) => id !== v) : [...data.favs, v]; data.last = v; save(); render(); },
        go: (v) => { data.last = v; save(); go("board"); },
        find: () => openPicker({ title: "找車站", onPick: (id) => { actions.station(id); } }),
        refresh: () => { asked.clear(); live.asked = 0; loadBook(true); render(); },
        settings: () => { message = ""; drawSettings(); $("settings").showModal(); },
        close: (_, node) => node.closest("dialog").close(),
        system: (v) => { picking.sys = v; drawPicker(); },
        pick: (v) => { const done = picking.onPick; $("picker").close(); done(v); },
        choose: (v) => { const [i, side] = v.split(":"); chooseStation(Number(i), side); },
        "add-leg": () => { draft.legs.push({ from: "", to: "" }); drawEditor(); },
        "drop-leg": (v) => { draft.legs.splice(Number(v), 1); drawEditor(); },
        save: saveRoute,
        delete: () => {
            if (!draft.sure) { draft.sure = true; return drawEditor(); }
            data.routes = data.routes.filter((route) => route.id !== draft.id);
            data.routeId = "";
            ui.reversed = false;
            formFor = "";
            save();
            $("editor").close();
            go("route");
        },
        theme: (v) => { window.ToolsHubTheme.set(v); drawSettings(); },
        export: () => { const { reminder, ...rest } = data; download(`時刻表-${clock.date}.json`, "application/json", JSON.stringify({ app: "transit-timetable", exportedAt: new Date().toISOString(), data: rest }, null, 2)); },
        import: () => $("import-file").click(),
        bell: (_, node) => bellMenu(node),
        "alarm-off": () => { $("alarm").hidden = true; }
    };

    document.addEventListener("click", (event) => {
        const node = event.target.closest("[data-a]");
        if (node && actions[node.dataset.a]) actions[node.dataset.a](node.dataset.v, node);
        else if (event.target.matches("dialog.sheet") && event.target.id !== "editor") event.target.close();
    });

    function parseTime(text) {
        const m = /^\s*(\d{1,2})\s*[:：.]?\s*(\d{2})\s*$/.exec(text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
        return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
    }

    document.addEventListener("input", (event) => {
        const node = event.target;
        if (node.id === "picker-input") return drawPicker();
        if (node.id === "plan-date") {
            const iso = window.ToolsHubDate.value(node);
            if (!iso) return;
            ui.plan.date = iso;
        } else if (node.id === "plan-time") {
            const time = parseTime(node.value);
            node.classList.toggle("is-bad", time === null);
            if (time === null) return;
            ui.plan.time = time;
        } else if (node.id === "plan-before" || node.id === "plan-after") {
            const good = /^\d{1,3}$/.test(node.value.trim()) && Number(node.value) <= 120;
            node.classList.toggle("is-bad", !good);
            if (!good) return;
            data[node.id.slice(5)] = Number(node.value);
            save();
        } else return;
        ui.plan.option = null;
        render();
    });

    document.addEventListener("change", (event) => {
        const node = event.target;
        if (node.id === "import-file" && node.files[0]) { importFile(node.files[0]); node.value = ""; }
        // 離開欄位時整理成看得懂的值，打錯的還原成目前用的。
        if (node.id === "plan-time") { node.value = core.clock(ui.plan.time); node.classList.remove("is-bad"); }
        if (node.id === "plan-before" || node.id === "plan-after") { node.value = data[node.id.slice(5)]; node.classList.remove("is-bad"); }
    });

    document.addEventListener("keydown", (event) => {
        if ((event.metaKey || event.ctrlKey) && (event.key === "s" || event.key === "Enter") && $("editor").open && !$("picker").open) {
            event.preventDefault();
            saveRoute();
        } else if (event.key.toLowerCase() === "s" && !event.metaKey && !event.ctrlKey && !event.altKey && !event.target.matches("input") && !document.querySelector("dialog[open]")) {
            actions.layout(LAYOUTS[(LAYOUTS.findIndex(([key]) => key === data.layout) + 1) % LAYOUTS.length][0]);
        } else if (event.key === "Enter" && event.target.id === "picker-input" && !event.isComposing) {
            const first = $("picker-list").querySelector(".station");
            if (first) first.click();
        } else if (event.key === "Enter" && event.target.matches(".form input") && !event.isComposing) event.target.blur();
    });

    /* ---------- 自動更新 ---------- */
    // 工具中心：讀 version.js 比版本序。打包版：檔案由離線快取提供，請瀏覽器檢查 sw.js，內容有變就會裝好新的快取。
    // 兩種都等使用者沒在打字、沒開對話框時才重新載入，並回到原本的畫面；同一個新版只自動載入一次。
    const RESUME = "transit_timetable_resume";
    const TRIED = "transit_timetable_updated_to";
    let pending = "";      // 等著換上的版本

    const busy = () => Boolean(document.querySelector("dialog[open], #hub-menu:not([hidden])") || document.activeElement?.matches("input") || ui.page === "segment" || !$("alarm").hidden);

    function applyUpdate() {
        if (!pending || busy()) return;
        const target = pending;
        pending = "";
        try {
            if (sessionStorage.getItem(TRIED) === target) return;
            sessionStorage.setItem(TRIED, target);
            sessionStorage.setItem(RESUME, JSON.stringify({ page: ui.page, tab: ui.tab, reversed: ui.reversed, plan: ui.plan, day: ui.day, hour: ui.hour, more: ui.more, top: scrollY }));
        } catch { return; }      // 記不住就不自動載入，免得一直重來
        location.reload();
    }

    async function checkUpdate() {
        loadBook();
        applyUpdate();
        try {
            if (standalone) {
                await (await navigator.serviceWorker?.getRegistration())?.update();
                return;
            }
            const found = /"(v[\d.]+)"/.exec(await (await fetch("version.js", { cache: "no-store" })).text());
            if (found && found[1] !== VERSION) pending = found[1];
        } catch { return; }      // 沒網路，下次再看
        applyUpdate();
    }

    if (standalone && navigator.serviceWorker) {
        // 第一次開啟時快取剛裝好也會通知，那不是更新。
        let had = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener("controllerchange", async () => {
            if (!had) { had = true; return; }
            pending = (await caches.keys()).filter((key) => key.startsWith("transit-timetable-")).join() || "new";
            applyUpdate();
        });
    }

    function resume() {
        try {
            const saved = JSON.parse(sessionStorage.getItem(RESUME));
            sessionStorage.removeItem(RESUME);
            if (!saved) return;
            const { top, ...rest } = saved;
            Object.assign(ui, rest);
            render();
            scrollTo(0, top);
        } catch { /* 回不去就停在第一頁 */ }
    }

    // 手機鍵盤彈出時，對話框縮成看得見的高度，清單不會被鍵盤蓋住。
    function fitKeyboard() {
        const v = window.visualViewport;
        document.documentElement.style.setProperty("--seen-height", `${Math.round(v ? v.height : innerHeight)}px`);
        document.documentElement.style.setProperty("--seen-top", `${Math.round(v ? v.offsetTop : 0)}px`);
    }
    window.visualViewport?.addEventListener("resize", fitKeyboard);
    window.visualViewport?.addEventListener("scroll", fitKeyboard);

    window.addEventListener("storage", (event) => {
        if (event.key === KEY && !$("editor").open) { data = load(); formFor = ""; applyLayout(); render(); }
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkReminder(); render(); checkUpdate(); } });
    setInterval(checkUpdate, 5 * 60000);
    setInterval(() => {
        checkReminder();
        applyUpdate();
        const now = core.taipei();
        if (now.min !== clock.min || now.date !== clock.date) render();
    }, 1000);

    // 十分鐘沒人碰就停止查誤點，一碰到畫面馬上接著查。
    for (const name of ["pointerdown", "keydown", "wheel", "touchmove", "visibilitychange"]) {
        document.addEventListener(name, () => {
            const slept = Date.now() - touched > IDLE;
            touched = Date.now();
            if (slept && !document.hidden) setTimeout(render);
        }, { passive: true });
    }

    window.addEventListener("toolshub:themechange", applyLayout);
    fitKeyboard();
    applyLayout();
    save();
    render();
    resume();
    checkUpdate();
}());
