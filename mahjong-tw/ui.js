/*
 * 畫面共用：localStorage 讀寫、牌面 HTML、家規（多套）與金額設定。
 * 算台數、記分板、速查表都從這裡拿目前的家規；改了就發 "settings" 事件讓各頁重畫。
 */
(function () {
    "use strict";

    const Core = window.MahjongTwCore;
    const Tiles = window.MahjongTwTiles;
    const SETTINGS_KEY = "mahjong_tw_settings_v2";
    const OLD_SETTINGS_KEY = "mahjong_tw_settings_v1";
    const SHARE_PREFIX = "MJTW1:";
    const MODES = ["quick", "full", "pick"];
    const events = new EventTarget();
    const $ = (id) => document.getElementById(id);

    function load(key) {
        try {
            return JSON.parse(localStorage.getItem(key)) || null;
        } catch {
            return null;
        }
    }

    function save(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // 無痕模式或空間不足時照常使用，只是不記住
        }
    }

    function escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
    }

    function tileHtml(tile, extra = "") {
        const name = Core.tileName(tile);
        return `<span class="tile ${extra}" role="img" aria-label="${name}" title="${name}">${Tiles.svg(tile)}</span>`;
    }

    function groupsHtml(groups) {
        return groups.map((group) => `<span class="tile-group">${(Array.isArray(group) ? group : Core.parseTiles(group)).map((tile) => tileHtml(tile)).join("")}</span>`).join("");
    }

    // 線條圖示（24×24、描邊）；c 是要另外畫的圓 [cx, cy, r]
    const ICONS = {
        home: { d: "M3 11 12 4l9 7M5 10v10h14V10" },
        help: { d: "M9.5 9.2a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.8-1.1 1.6v.6M12 17v.4", c: [[12, 12, 9]] },
        moon: { d: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" },
        gear: { d: "M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1", c: [[12, 12, 3.2], [12, 12, 6.4]] },
        user: { d: "M4 21c1-4 4-6 8-6s7 2 8 6", c: [[12, 8, 4]] },
        bolt: { d: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z" },
        compass: { d: "M15.5 8.5 13 13l-4.5 2.5L11 11Z", c: [[12, 12, 9]] },
        grid: { d: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" },
        hand: { d: "M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6 7-2.5 0-4-1-5.5-3L3 13.5a1.5 1.5 0 0 1 2.3-1.9L8 14" },
        clipboard: { d: "M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8 11h8M8 15h6" },
        pencil: { d: "M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4" },
        trophy: { d: "M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8 20h8M10 17h4" },
        calc: { d: "M6 3h12v18H6zM9 7h6M9 11h.01M12 11h.01M15 11h.01M9 14.5h.01M12 14.5h.01M9 18h.01M12 18h.01M15 14.5V18" },
        check: { d: "M5 12.5 10 17l9-10" },
        coins: { d: "M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3ZM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5" },
        copy: { d: "M8 8h12v12H8zM4 16V4h12" },
        download: { d: "M12 4v11M7 10l5 5 5-5M4 20h16" },
        list: { d: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" },
        info: { d: "M12 11v6M12 7.5v.01", c: [[12, 12, 9]] },
        search: { d: "M16 16l5 5", c: [[11, 11, 7]] },
        ban: { d: "M5.6 5.6l12.8 12.8", c: [[12, 12, 9]] },
        book: { d: "M3 5.5A1.5 1.5 0 0 1 4.5 4H10a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H3ZM21 5.5A1.5 1.5 0 0 0 19.5 4H14a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7Z" },
        eye: { d: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z", c: [[12, 12, 3]] },
        bulb: { d: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" },
        cards: { d: "M7 4h9a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM17 7l2.6.8a1 1 0 0 1 .6 1.2L17 19" },
        wind: { d: "M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3" },
        plus: { d: "M12 5v14M5 12h14" },
        flower: { d: "M12 6.5V3M12 11.5V21M9.5 9H6M14.5 9H18M12 17c-2-2-5-2-6-1M12 17c2-2 5-2 6-1", c: [[12, 9, 2.5]] },
        dice: { d: "M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01M15 9h.01M9 15h.01" },
        target: { c: [[12, 12, 9], [12, 12, 5], [12, 12, 1]] },
        alert: { d: "M12 3 2 20h20L12 3ZM12 10v4M12 17v.01" },
        refresh: { d: "M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4" },
        crown: { d: "M3 8l4 4 5-7 5 7 4-4-2 11H5L3 8Z" },
        chevron: { d: "M9 6l6 6-6 6" },
        down: { d: "M6 9l6 6 6-6" }
    };

    function icon(name, cls = "") {
        const item = ICONS[name];
        if (!item) return "";
        const circles = (item.c || []).map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join("");
        return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${item.d ? `<path d="${item.d}"/>` : ""}${circles}</svg>`;
    }

    // 把 data-icon／data-tile 換成圖示或小牌（放在原本文字前面），只做一次
    function hydrate(root = document) {
        root.querySelectorAll("[data-icon]:not([data-hydrated])").forEach((element) => {
            element.insertAdjacentHTML("afterbegin", icon(element.dataset.icon));
            element.dataset.hydrated = "1";
        });
        root.querySelectorAll("[data-tile]:not([data-hydrated])").forEach((element) => {
            element.insertAdjacentHTML("afterbegin", tileHtml(element.dataset.tile, "mini"));
            element.dataset.hydrated = "1";
        });
    }

    function money(amount) {
        return Number(amount).toLocaleString("zh-TW");
    }

    function newId() {
        return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    }

    function normalizeProfile(saved, fallbackName) {
        const name = typeof saved?.name === "string" && saved.name.trim() ? saved.name.trim().slice(0, 20) : fallbackName;
        return {
            id: typeof saved?.id === "string" && saved.id ? saved.id : newId(),
            name,
            tai: Core.normalizeTai(saved?.tai),
            options: Core.normalizeOptions(saved?.options)
        };
    }

    // v2：多套家規。沒有 v2 時讀 v1（只有一套台數），轉成「我的家規」，v1 原樣保留
    function loadSettings() {
        const saved = load(SETTINGS_KEY);
        if (saved && Array.isArray(saved.profiles) && saved.profiles.length) {
            const profiles = saved.profiles.slice(0, 20).map((profile, index) => normalizeProfile(profile, `家規 ${index + 1}`));
            const ids = new Set();
            profiles.forEach((profile) => {
                if (ids.has(profile.id)) profile.id = newId();
                ids.add(profile.id);
            });
            return {
                profiles,
                active: profiles.some((profile) => profile.id === saved.active) ? saved.active : profiles[0].id,
                money: Core.normalizeMoney(saved.money),
                mode: MODES.includes(saved.mode) ? saved.mode : "quick"
            };
        }
        const old = load(OLD_SETTINGS_KEY) || {};
        const profile = normalizeProfile({ name: old.tai ? "我的家規" : "常見台數", tai: old.tai }, "常見台數");
        return { profiles: [profile], active: profile.id, money: Core.normalizeMoney(old.money), mode: "quick" };
    }

    const settings = loadSettings();

    function profile() {
        return settings.profiles.find((item) => item.id === settings.active) || settings.profiles[0];
    }

    function saveSettings() {
        save(SETTINGS_KEY, settings);
    }

    function changed(what) {
        saveSettings();
        events.dispatchEvent(new CustomEvent("settings", { detail: what }));
    }

    function isCustom(item = profile()) {
        return Core.RULES.some((rule) => item.tai[rule.id] !== rule.tai)
            || Core.OPTIONS.some((option) => item.options[option.id] !== option.value);
    }

    function uniqueName(name) {
        let result = name;
        let count = 2;
        while (settings.profiles.some((item) => item.name === result)) {
            result = `${name} ${count}`;
            count += 1;
        }
        return result;
    }

    function addProfile(base, name) {
        if (settings.profiles.length >= 20) return null;
        const created = normalizeProfile({ name: uniqueName(name), tai: base.tai, options: base.options }, "新的家規");
        created.id = newId();
        settings.profiles.push(created);
        settings.active = created.id;
        changed("profile");
        return created;
    }

    // 分享文字只帶跟預設不同的項目，比較短
    function shareText(item = profile()) {
        const tai = Object.fromEntries(Core.RULES.filter((rule) => item.tai[rule.id] !== rule.tai).map((rule) => [rule.id, item.tai[rule.id]]));
        const options = Object.fromEntries(Core.OPTIONS.filter((option) => item.options[option.id] !== option.value).map((option) => [option.id, item.options[option.id]]));
        const changes = [
            ...Core.RULES.filter((rule) => item.tai[rule.id] !== rule.tai).map((rule) => `${rule.name} ${item.tai[rule.id]} 台`),
            ...Core.OPTIONS.filter((option) => item.options[option.id] !== option.value).map((option) => `${option.name}：${item.options[option.id] ? "是" : "否"}`)
        ];
        return [
            `台灣麻將家規「${item.name}」`,
            changes.length ? `跟常見台數不同的地方：${changes.join("、")}` : "全部用常見台數。",
            "（整段貼到「台灣麻將教學 → 算台數 → 家規設定 → 貼上匯入」就能用）",
            `${SHARE_PREFIX}${JSON.stringify({ name: item.name, tai, options })}`
        ].join("\n");
    }

    function importShare(text) {
        const line = String(text).split("\n").map((part) => part.trim()).find((part) => part.startsWith(SHARE_PREFIX));
        if (!line) throw new Error("找不到家規資料，請把分享的整段文字貼上。");
        let data;
        try {
            data = JSON.parse(line.slice(SHARE_PREFIX.length));
        } catch {
            throw new Error("家規資料不完整，可能只複製到一半。");
        }
        const created = addProfile({ tai: { ...Core.DEFAULT_TAI, ...(data.tai || {}) }, options: { ...Core.DEFAULT_OPTIONS, ...(data.options || {}) } }, typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 20) : "匯入的家規");
        if (!created) throw new Error("家規最多 20 套，請先刪掉不用的。");
        return created;
    }

    // 切換分頁：改網址後立刻通知 app.js 重畫，不用等瀏覽器的 hashchange
    function go(tab) {
        history.replaceState(null, "", `#${tab}`);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        window.scrollTo(0, 0);
    }

    window.MahjongTwUI = {
        Core, $, load, save, escapeHtml, tileHtml, groupsHtml, money, settings, profile, saveSettings, changed, isCustom,
        addProfile, shareText, importShare, events, go, icon, hydrate,
        on: (name, handler) => events.addEventListener(name, handler)
    };
})();
