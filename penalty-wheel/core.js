/*
 * 聚會懲罰輪盤：題庫與純計算（三軸拉霸組句、尺度與喝酒篩選、重抽次數、紀錄、舊自訂項目轉成題庫格式、其他遊戲的交接網址）。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.PenaltyCore = factory((root.HubBanks || {})["penalty-wheel"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.actions) || !Array.isArray(bank.amounts) || !Array.isArray(bank.targets)) {
        throw new Error("聚會懲罰輪盤：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    // 尺度：選某尺度時抽 level ≤ 該尺度的項目。
    const LEVELS = [
        { id: 1, name: "溫和" },
        { id: 2, name: "普通" },
        { id: 3, name: "刺激" }
    ];

    // 動作的種類決定接哪一類份量：次數（深蹲 10 次）、時間（單腳站 30 秒）、移動（學企鵝走路繞桌子一圈）、一次（唱兒歌副歌，最後鞠躬謝幕）。
    const KINDS = [
        { id: "count", name: "次數" },
        { id: "time", name: "時間" },
        { id: "move", name: "移動" },
        { id: "once", name: "一次" }
    ];

    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const MAX_FROM_LENGTH = 12;
    const MAX_REASON_LENGTH = 20;
    const MAX_SENTENCE_LENGTH = 40;
    const MAX_HISTORY = 50;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];
    const PAGE_URL = "../penalty-wheel/";

    // 題庫從 bank.js 來（id 分別是 a、m、t 加序號，舊項目 id 不要改）：
    // 動作 { id, text, kind, level, drink? }：文字要能接在任何對象片語後面、任何同種類份量前面。
    // 份量 { id, text, kind, level }：數字開頭的份量組句時前面會補一個空白（「深蹲 10 次」）。
    // 對象 { id, text, level }：插在名字和動作之間的片語，空字串表示受罰的人自己做。
    const ACTIONS = bank.actions.map((entry) => {
        const item = { id: entry.id, text: entry.text, kind: entry.kind, level: entry.level };
        if (entry.drink === true) {
            item.drink = true;
        }
        return item;
    });
    const AMOUNTS = bank.amounts.map((entry) => ({ id: entry.id, text: entry.text, kind: entry.kind, level: entry.level }));
    const TARGETS = bank.targets.map((entry) => ({ id: entry.id, text: entry.text || "", level: entry.level }));

    function levelName(id) {
        const item = LEVELS.find((level) => level.id === id);
        return item ? item.name : "";
    }

    function kindName(id) {
        const item = KINDS.find((kind) => kind.id === id);
        return item ? item.name : "";
    }

    function cleanText(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    }

    // 從網址或別處帶進來的文字：去掉控制字元與方向控制字元，再去空白、截長度。
    function cleanParam(value, max) {
        if (typeof value !== "string") {
            return "";
        }
        return cleanText(value.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "")).slice(0, max);
    }

    // 舊版的「自訂滾輪清單」（localStorage 的 custom）已併進題庫（D-066）：這裡只把舊資料轉成題庫的格式給 app 匯入。
    // 回傳 { tables: { actions, amounts, targets }, count }，每張表是 [{ index, record }]：index 是在舊清單裡的位置
    // （匯入失敗時 app 依此把沒加進去的留在舊資料），record 符合 schemas 的欄位（id 交給 importCustom 自動編號）。
    // 預設值：尺度一律「溫和」（舊版自訂項目所有尺度都抽得到，溫和也是每個尺度都抽得到）、不標喝酒；
    // 種類沿用舊資料，不認得或沒寫的當「一次」（和舊版一樣）；文字去頭尾空白、連續空白併成一個；空白與同一張表重複的略過。
    function legacyCustom(raw) {
        const tables = { actions: [], amounts: [], targets: [] };
        const custom = raw && typeof raw === "object" && raw.custom && typeof raw.custom === "object" ? raw.custom : null;
        let count = 0;
        if (!custom) {
            return { tables, count };
        }
        for (const part of Object.keys(tables)) {
            const list = Array.isArray(custom[part]) ? custom[part] : [];
            const seen = new Set();
            list.forEach((item, index) => {
                const text = item && typeof item === "object" ? cleanText(item.text) : "";
                if (!text || seen.has(text)) {
                    return;
                }
                seen.add(text);
                const record = { text };
                if (part !== "targets") {
                    record.kind = KINDS.some((kind) => kind.id === item.kind) ? item.kind : "once";
                }
                record.level = 1;
                tables[part].push({ index, record });
                count += 1;
            });
        }
        return { tables, count };
    }

    function cleanName(value) {
        return cleanParam(value, MAX_NAME_LENGTH);
    }

    // 玩家名單：去頭尾空白、最多 10 字，空白與重複的名字直接略過，最多 12 人。
    function cleanPlayers(names) {
        const list = [];
        for (const raw of Array.isArray(names) ? names : []) {
            const name = cleanName(raw);
            if (name && !list.includes(name)) {
                list.push(name);
            }
            if (list.length >= MAX_PLAYERS) {
                break;
            }
        }
        return list;
    }

    function createSettings() {
        return {
            players: DEFAULT_NAMES.slice(),
            level: 2,
            noDrink: true,
            history: []
        };
    }

    function cleanEntry(entry) {
        if (!entry || typeof entry !== "object") {
            return null;
        }
        const sentence = cleanParam(entry.sentence, 80);
        if (!sentence) {
            return null;
        }
        return {
            at: Number.isFinite(entry.at) ? entry.at : 0,
            who: cleanParam(entry.who, MAX_NAME_LENGTH),
            from: cleanParam(entry.from, MAX_FROM_LENGTH),
            sentence
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用；未知欄位丟掉（舊的 custom 也不讀，app 另外用 legacyCustom 處理並保留）。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (Array.isArray(raw.players)) {
            const players = cleanPlayers(raw.players.filter((name) => typeof name === "string"));
            if (players.length >= MIN_PLAYERS) {
                settings.players = players;
            }
        }
        if (LEVELS.some((level) => level.id === raw.level)) {
            settings.level = raw.level;
        }
        if (typeof raw.noDrink === "boolean") {
            settings.noDrink = raw.noDrink;
        }
        if (Array.isArray(raw.history)) {
            settings.history = raw.history.map(cleanEntry).filter(Boolean).slice(0, MAX_HISTORY);
        }
        return settings;
    }

    // 開始前的檢查：回傳要提醒使用者的問題，沒有問題時是空陣列。
    function validate(settings) {
        const problems = [];
        if (settings.players.length < MIN_PLAYERS) {
            problems.push(`至少要 ${MIN_PLAYERS} 位玩家`);
        }
        if (settings.players.length > MAX_PLAYERS) {
            problems.push(`最多 ${MAX_PLAYERS} 位玩家`);
        }
        return problems;
    }

    // 三個滾輪各自要顯示的項目：題庫依尺度與 noDrink 篩選。
    function reelItems(settings) {
        const level = settings.level;
        const allowed = (item) => item.level <= level && !(settings.noDrink && item.drink);
        return {
            actions: ACTIONS.filter(allowed),
            amounts: AMOUNTS.filter(allowed),
            targets: TARGETS.filter(allowed)
        };
    }

    // 組句：名字＋對象＋動作＋份量；份量是數字開頭時補一個空白。
    function compose(who, target, action, amount) {
        const amountText = amount ? amount.text : "";
        const gap = /^[0-9A-Za-z]/.test(amountText) ? " " : "";
        return `${who || ""}${target ? target.text : ""}${action ? action.text : ""}${gap}${amountText}`;
    }

    function pickOne(list, random) {
        const rand = typeof random === "function" ? random : Math.random;
        return list.length ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))] : null;
    }

    // 轉一次：先抽動作，再抽同種類的份量與一個對象，組成一句話。
    function spin(settings, who, rng) {
        const reels = reelItems(settings);
        const action = pickOne(reels.actions, rng);
        const amount = pickOne(reels.amounts.filter((item) => item.kind === action.kind), rng) || { id: "none", text: "", kind: action.kind, level: 1 };
        const target = pickOne(reels.targets, rng);
        return { action, amount, target, sentence: compose(cleanName(who), target, action, amount) };
    }

    // 這一局的重抽紀錄：每人每局可以重抽 1 次。
    function createSession(players) {
        return { players: cleanPlayers(players), rerolled: [] };
    }

    function canReroll(session, who) {
        return !session.rerolled.includes(cleanName(who));
    }

    // 用掉重抽：回傳新的紀錄；已經用過時原封不動回傳。
    function useReroll(session, who) {
        const name = cleanName(who);
        if (!canReroll(session, name)) {
            return session;
        }
        return { players: session.players.slice(), rerolled: session.rerolled.concat(name) };
    }

    // 新增一筆紀錄：最新的放最前面，最多 50 筆。沒給時間就用現在。
    function addHistory(settings, entry) {
        const item = cleanEntry(Object.assign({ at: Date.now() }, entry));
        const next = Object.assign({}, settings, { history: (settings.history || []).slice() });
        if (item) {
            next.history.unshift(item);
            next.history = next.history.slice(0, MAX_HISTORY);
        }
        return next;
    }

    function clearHistory(settings) {
        return Object.assign({}, settings, { history: [] });
    }

    // 讀其他遊戲帶過來的受罰資訊，例 ?who=阿傑&from=數字炸彈&reason=踩到炸彈。
    function parseHandoff(search) {
        const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
        return {
            who: cleanParam(params.get("who") || "", MAX_NAME_LENGTH),
            from: cleanParam(params.get("from") || "", MAX_FROM_LENGTH),
            reason: cleanParam(params.get("reason") || "", MAX_REASON_LENGTH)
        };
    }

    // 其他遊戲用：產生連到懲罰輪盤的相對網址，空的欄位不放。
    function handoffUrl(who, from, reason) {
        const parts = [
            ["who", cleanParam(who, MAX_NAME_LENGTH)],
            ["from", cleanParam(from, MAX_FROM_LENGTH)],
            ["reason", cleanParam(reason, MAX_REASON_LENGTH)]
        ].filter(([, value]) => value);
        if (!parts.length) {
            return PAGE_URL;
        }
        return `${PAGE_URL}?${parts.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;
    }

    return {
        LEVELS,
        KINDS,
        ACTIONS,
        AMOUNTS,
        TARGETS,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        MAX_FROM_LENGTH,
        MAX_REASON_LENGTH,
        MAX_SENTENCE_LENGTH,
        MAX_HISTORY,
        PAGE_URL,
        levelName,
        kindName,
        legacyCustom,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        reelItems,
        compose,
        spin,
        createSession,
        canReroll,
        useReroll,
        addHistory,
        clearHistory,
        parseHandoff,
        handoffUrl
    };
});
