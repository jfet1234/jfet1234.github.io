/*
 * 國王遊戲：指令題庫與純計算（發號碼、選國王、抽指令、填號碼、私密資料、揭曉、設定檢查、讀舊版自訂指令以便匯入題庫）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.KingCore = factory((root.HubBanks || {})["king-game"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.commands)) {
        throw new Error("國王遊戲：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    // 尺度：家庭（老少咸宜、完全不含喝酒）、朋友（可以小尷尬）、派對（更放得開，但一樣不碰性暗示與危險動作）。
    const LEVELS = [
        { id: "family", name: "家庭" },
        { id: "friends", name: "朋友" },
        { id: "party", name: "派對" }
    ];
    // 舊版自訂指令匯入題庫時給的尺度（舊版自訂指令每個尺度都抽得到）。
    const IMPORT_LEVEL = "friends";

    // 佔位：{a} {b} {c} 是不同的號碼，{king} 是國王的名字。號碼後面的「號」寫在題目裡。
    const SLOT_KEYS = ["a", "b", "c"];

    // 題目用到 {a}{b}{c} 中的最後一個字母決定需要幾個號碼。
    function countSlots(text) {
        let slots = 0;
        SLOT_KEYS.forEach((key, index) => {
            if (String(text).includes(`{${key}}`)) {
                slots = index + 1;
            }
        });
        return slots;
    }

    // 指令題庫：從 bank.js 來，每筆 { id, level, text, drink? }；slots（要幾個號碼）由 text 裡的 {a}{b}{c} 算出，不存在 bank.js。
    // id 是尺度代號＋兩位數序號（family f、friends r、party p，例 f01），舊題 id 不要改。
    const COMMANDS = bank.commands.map((entry) => {
        const item = { id: entry.id, level: entry.level, text: entry.text, slots: countSlots(entry.text) };
        if (entry.drink === true) {
            item.drink = true;
        }
        return item;
    });

    const MIN_PLAYERS = 3;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const MAX_USED = 500;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬", "阿傑"];
    // 和題庫規則 drinkMarked 一樣：提到這些字的指令要標 drink。
    const DRINK_WORDS = /喝|酒|乾杯|敬.*一杯|倒滿/;

    function levelName(id) {
        const item = LEVELS.find((level) => level.id === id);
        return item ? item.name : "";
    }

    // 舊版 localStorage 的 custom（一行一個的字串）轉成題庫 commands 的 records，給「匯入題庫」用。
    // 回傳 { count, items: [{ original, record }] }：original 是舊資料那一行原樣（匯入失敗的要留著），record 是要匯入的指令。
    // 轉換：去頭尾與多餘空白、同一行重複的只算一次；尺度一律「朋友」；提到喝、酒、乾杯等字標 drink。
    // 佔位不對（沒有 {a}、跳過 {b} 用 {c}）或超過 60 字的不在這裡改，交給題庫檢查，沒過的留在舊資料。
    function legacyCustom(raw) {
        const items = [];
        const custom = raw && typeof raw === "object" ? raw.custom : null;
        if (typeof custom !== "string") {
            return { count: 0, items };
        }
        const seen = new Set();
        for (const line of custom.split(/[\n\r]+/)) {
            const text = line.trim().replace(/\s+/g, " ");
            if (!text || seen.has(text)) {
                continue;
            }
            seen.add(text);
            const record = { level: IMPORT_LEVEL, text };
            if (DRINK_WORDS.test(text)) {
                record.drink = true;
            }
            items.push({ original: line, record });
        }
        return { count: items.length, items };
    }

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 玩家名單：去頭尾空白、最多 10 字；空白名字與重複名字直接拿掉，最多 12 人。
    function cleanPlayers(names) {
        const list = [];
        const seen = new Set();
        for (const raw of Array.isArray(names) ? names : []) {
            const name = cleanName(raw);
            if (!name || seen.has(name)) {
                continue;
            }
            seen.add(name);
            list.push(name);
            if (list.length >= MAX_PLAYERS) {
                break;
            }
        }
        return list;
    }

    function createSettings() {
        return {
            players: DEFAULT_NAMES.slice(),
            level: "friends",
            noDrink: true,
            avoidRepeatKing: true,
            used: []
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    // 舊版的 custom 不再出題，這裡丟掉；還沒匯入或刪除前由 app 另外保留原樣（見 legacyCustom）。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (Array.isArray(raw.players)) {
            const players = cleanPlayers(raw.players);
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
        if (typeof raw.avoidRepeatKing === "boolean") {
            settings.avoidRepeatKing = raw.avoidRepeatKing;
        }
        if (Array.isArray(raw.used)) {
            settings.used = raw.used.filter((id) => typeof id === "string").slice(-MAX_USED);
        }
        return settings;
    }

    // 開始前的檢查：回傳要提醒使用者的問題，沒有問題時是空陣列。
    function validate(settings) {
        const problems = [];
        const raw = Array.isArray(settings.players) ? settings.players : [];
        const names = raw.map(cleanName);
        if (names.some((name) => !name)) {
            problems.push("玩家名字不能空白");
        }
        if (new Set(names.filter(Boolean)).size !== names.filter(Boolean).length) {
            problems.push("玩家名字不能重複");
        }
        if (raw.length < MIN_PLAYERS) {
            problems.push(`至少要 ${MIN_PLAYERS} 位玩家`);
        }
        if (raw.length > MAX_PLAYERS) {
            problems.push(`最多 ${MAX_PLAYERS} 位玩家`);
        }
        return problems;
    }

    function shuffle(items, random) {
        const rand = typeof random === "function" ? random : Math.random;
        const list = items.slice();
        for (let i = list.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rand() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }

    // 選國王：avoidRepeatKing 時，把歷史切成「每個人都當過一次」的一段一段，
    // 只從目前這段還沒當過的人裡抽；剛好開新的一段時，排除上一任國王，避免連任。
    function kingCandidates(count, history, avoidRepeat) {
        const all = Array.from({ length: count }, (_, index) => index);
        const past = (Array.isArray(history) ? history : []).filter((index) => Number.isInteger(index) && index >= 0 && index < count);
        if (!avoidRepeat || count < 2) {
            return all;
        }
        let cycle = new Set();
        for (const index of past) {
            cycle.add(index);
            if (cycle.size === count) {
                cycle = new Set();
            }
        }
        const last = past.length ? past[past.length - 1] : -1;
        const fresh = all.filter((index) => !cycle.has(index) && index !== last);
        return fresh.length ? fresh : all.filter((index) => index !== last);
    }

    // 發牌：抽國王，其他人拿到 1～(n−1) 的隨機排列。history 是之前每回合國王的座位 index。
    function deal(players, settings, history, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const names = players.slice();
        const avoid = !settings || settings.avoidRepeatKing !== false;
        const past = Array.isArray(history) ? history.slice() : [];
        const candidates = kingCandidates(names.length, past, avoid);
        const king = candidates[Math.floor(rand() * candidates.length)];
        const others = names.map((_, index) => index).filter((index) => index !== king);
        const order = shuffle(others.map((_, i) => i + 1), rand);
        const numbers = {};
        const byNumber = {};
        others.forEach((index, i) => {
            numbers[index] = order[i];
            byNumber[order[i]] = index;
        });
        return {
            round: past.length + 1,
            players: names,
            king,
            numbers,
            byNumber,
            history: past.concat(king),
            command: null
        };
    }

    // 下一回合：沿用這局的國王歷史重新發牌。
    function nextRound(game, settings, rng) {
        return deal(game.players, settings, game.history, rng);
    }

    // 指令池：只抽該尺度，不往下混較低尺度（家庭題在派對局太溫和，玩家選了尺度就照尺度出）。
    // 勾「不喝酒」或家庭尺度時，排除喝酒題（家庭尺度本來就不能有）。
    function buildPool(settings) {
        const level = settings && LEVELS.some((item) => item.id === settings.level) ? settings.level : "friends";
        const noDrink = !settings || settings.noDrink !== false || level === "family";
        return COMMANDS.filter((item) => item.level === level && !(noDrink && item.drink));
    }

    // 把佔位換成號碼與國王名字；numbers 依序對應 {a} {b} {c}。
    function fill(text, numbers, kingName) {
        let result = String(text);
        SLOT_KEYS.forEach((key, index) => {
            if (Array.isArray(numbers) && numbers[index] !== undefined) {
                result = result.split(`{${key}}`).join(String(numbers[index]));
            }
        });
        return result.split("{king}").join(kingName === undefined ? "國王" : String(kingName));
    }

    // 抽指令：先抽沒出過的；號碼不夠用（slots 大於 n−1）的題目跳過；這個池子全部出過時清掉紀錄重抽。
    // 回傳 { id, text, numbers, used, recycled }；used 是新的已出題紀錄，由呼叫端存回設定。
    function drawCommand(game, settings, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const available = game.players.length - 1;
        const pool = buildPool(settings).filter((item) => item.slots <= available);
        const used = Array.isArray(settings && settings.used) ? settings.used : [];
        if (!pool.length) {
            return { id: null, text: "", numbers: [], used: used.slice(), recycled: false };
        }
        const usedSet = new Set(used);
        const fresh = pool.filter((item) => !usedSet.has(item.id));
        const recycled = fresh.length === 0;
        const item = shuffle(recycled ? pool : fresh, rand)[0];
        const numbers = shuffle(Array.from({ length: available }, (_, i) => i + 1), rand).slice(0, item.slots);
        const poolIds = new Set(pool.map((entry) => entry.id));
        const kept = used.filter((id) => id !== item.id && !(recycled && poolIds.has(id)));
        kept.push(item.id);
        return {
            id: item.id,
            text: fill(item.text, numbers, game.players[game.king]),
            numbers,
            drink: Boolean(item.drink),
            used: kept.slice(-MAX_USED),
            recycled
        };
    }

    // 記下這回合的指令（回傳新物件）；id 是題庫裡的指令 id（「這題有問題」用）。
    function setCommand(game, command) {
        return { ...game, command: command ? { id: command.id || null, text: command.text, numbers: command.numbers.slice() } : null };
    }

    // 給手機的私密資料：key 是座位 index 字串；國王是 { king: true }，其他人是 { number }。
    function privateFor(game) {
        const result = {};
        game.players.forEach((_, index) => {
            result[String(index)] = index === game.king ? { king: true } : { number: game.numbers[index] };
        });
        return result;
    }

    // 某位玩家看到的內容（電腦上按住名字時用）。
    function secretOf(game, index) {
        return privateFor(game)[String(index)] || null;
    }

    // 揭曉：依號碼由小到大列出每個號碼是誰。
    function reveal(game) {
        return Object.keys(game.byNumber)
            .map(Number)
            .sort((a, b) => a - b)
            .map((number) => ({ number, index: game.byNumber[number], name: game.players[game.byNumber[number]] }));
    }

    return {
        LEVELS,
        IMPORT_LEVEL,
        SLOT_KEYS,
        COMMANDS,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        MAX_USED,
        levelName,
        countSlots,
        legacyCustom,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        shuffle,
        kingCandidates,
        deal,
        nextRound,
        buildPool,
        fill,
        drawCommand,
        setCommand,
        privateFor,
        secretOf,
        reveal
    };
});
