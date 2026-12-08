/*
 * 不能答對：題庫與純計算（建題庫、不重複抽題、設定檢查、輪流與出局、投票、排名、讀舊的自訂題目）。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.NoRightCore = factory((root.HubBanks || {})["no-right-answer"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.topics)) {
        throw new Error("不能答對：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const CATEGORIES = [
        { id: "place", name: "地點" },
        { id: "class", name: "分類" },
        { id: "life", name: "生活" },
        { id: "trap", name: "陷阱" }
    ];
    // 舊版的自訂題目（設定裡的 custom）匯入題庫時的預設值：類別「生活」、難度「普通」；
    // 沒寫參考答案的（題庫至少要 1 個）補「待補」並在說明寫清楚。
    const LEGACY_DEFAULTS = { category: "life", level: 2, refs: ["待補"], note: "從自訂題目匯入，參考答案待補" };

    // 難度看範圍大小：範圍越大，越難想到「不屬於」的東西。
    const LEVELS = [
        { id: 1, name: "簡單" },
        { id: 2, name: "普通" },
        { id: 3, name: "地獄" }
    ];

    // 題目從 bank.js 來，每題 { id, title, category, level, note?, refs }。參考答案只是吵架時的依據，不是標準答案；
    // note 是抽屜裡顯示在參考答案清單上方的說明（例「幾乎所有東西都算」）。
    const TOPICS = bank.topics.map((topic) => ({
        id: topic.id,
        title: topic.title,
        category: topic.category,
        level: topic.level,
        note: topic.note || "",
        refs: topic.refs.slice()
    }));

    const SECONDS = [4, 5, 6, 7, 8];
    const DEFAULT_SECONDS = 5;
    const MIN_SECONDS = 3;
    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 10;
    const MAX_NAME_LENGTH = 8;
    const MAX_TITLE_LENGTH = 20;
    const MAX_ANSWER_LENGTH = 20;
    const MAX_LEGACY = 100;
    const MAX_REFS = 40;
    const MAX_USED = 500;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy"];

    function categoryName(id) {
        const item = CATEGORIES.find((category) => category.id === id);
        return item ? item.name : "";
    }

    function levelName(id) {
        const item = LEVELS.find((level) => level.id === id);
        return item ? item.name : "";
    }

    function cleanText(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    }

    // 舊版設定的自訂題目（custom：[{ title, refs }]）。已經不用來出題，只給「匯入題庫」用：
    // 回傳 { present: 設定裡有沒有 custom 欄位, topics: [{ title, refs }] }。範圍去空白、去重複、20 字內；
    // 參考答案去空白、去重複，超過 20 字的略過，最多 40 個。
    function legacyCustom(raw) {
        const present = Boolean(raw && typeof raw === "object" && Object.prototype.hasOwnProperty.call(raw, "custom"));
        const seen = new Set();
        const topics = [];
        for (const item of present && Array.isArray(raw.custom) ? raw.custom : []) {
            const title = item && typeof item === "object" ? cleanText(item.title) : "";
            if (!title || Array.from(title).length > MAX_TITLE_LENGTH || seen.has(title)) {
                continue;
            }
            seen.add(title);
            const refs = [];
            for (const word of Array.isArray(item.refs) ? item.refs : []) {
                const ref = cleanText(word);
                if (ref && Array.from(ref).length <= MAX_ANSWER_LENGTH && !refs.includes(ref) && refs.length < MAX_REFS) {
                    refs.push(ref);
                }
            }
            topics.push({ title, refs });
            if (topics.length >= MAX_LEGACY) {
                break;
            }
        }
        return { present, topics };
    }

    // 舊自訂題目轉成 bank.js 的 topics 紀錄（id 由題庫自動編號）。
    function legacyRecords(topics) {
        return (Array.isArray(topics) ? topics : []).map((topic) => {
            const record = { title: topic.title, category: LEGACY_DEFAULTS.category, level: LEGACY_DEFAULTS.level };
            if (topic.refs.length) {
                record.refs = topic.refs.slice();
            } else {
                record.note = LEGACY_DEFAULTS.note;
                record.refs = LEGACY_DEFAULTS.refs.slice();
            }
            return record;
        });
    }

    function keyOf(topic) {
        return topic.title;
    }

    // 題目依類別與難度篩選。
    function buildPool(categories, levels) {
        const pickedCategories = new Set(categories);
        const pickedLevels = new Set(levels);
        return TOPICS.filter((topic) => pickedCategories.has(topic.category) && pickedLevels.has(topic.level));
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

    // 先抽還沒出過的題目；這個題庫全部出過時，清掉這個題庫的紀錄重新抽。
    function drawTopic(pool, used, random, skip) {
        const usedSet = new Set(Array.isArray(used) ? used : []);
        const others = pool.filter((topic) => keyOf(topic) !== skip);
        const candidates = others.length ? others : pool;
        const fresh = candidates.filter((topic) => !usedSet.has(keyOf(topic)));
        const recycled = fresh.length === 0 && candidates.length > 0;
        const list = recycled ? candidates : fresh;
        if (!list.length) {
            return { topic: null, used: Array.isArray(used) ? used.slice() : [], recycled: false };
        }
        const topic = shuffle(list, random)[0];
        const poolKeys = new Set(pool.map(keyOf));
        const kept = (Array.isArray(used) ? used : []).filter((key) => key !== keyOf(topic) && !(recycled && poolKeys.has(key)));
        kept.push(keyOf(topic));
        return { topic, used: kept.slice(-MAX_USED), recycled };
    }

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 玩家名單：去空白、去重複；空的名字自動補「玩家 N」。
    function cleanPlayers(names) {
        const list = [];
        const seen = new Set();
        for (const raw of Array.isArray(names) ? names : []) {
            let name = cleanName(raw) || `玩家 ${list.length + 1}`;
            let suffix = 2;
            const base = name;
            while (seen.has(name)) {
                name = `${base.slice(0, MAX_NAME_LENGTH - 2)} ${suffix}`;
                suffix += 1;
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
            levels: [2],
            categories: ["place", "class", "life"],
            seconds: DEFAULT_SECONDS,
            sound: true,
            used: []
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。舊版的 custom 不在這裡（見 legacyCustom）。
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
        if (Array.isArray(raw.levels)) {
            const known = new Set(LEVELS.map((level) => level.id));
            settings.levels = raw.levels.filter((id, index, list) => known.has(id) && list.indexOf(id) === index);
        }
        if (Array.isArray(raw.categories)) {
            const known = new Set(CATEGORIES.map((category) => category.id));
            settings.categories = raw.categories.filter((id, index, list) => known.has(id) && list.indexOf(id) === index);
        }
        if (SECONDS.includes(raw.seconds)) {
            settings.seconds = raw.seconds;
        }
        if (typeof raw.sound === "boolean") {
            settings.sound = raw.sound;
        }
        if (Array.isArray(raw.used)) {
            settings.used = raw.used.filter((key) => typeof key === "string").slice(-MAX_USED);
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
        if (!settings.categories.length) {
            problems.push("至少選一個題目類別");
        } else if (!settings.levels.length) {
            problems.push("至少選一個難度");
        } else if (!buildPool(settings.categories, settings.levels).length) {
            problems.push("這個組合沒有題目");
        }
        return problems;
    }

    // 每輪秒數：起始秒數每輪減 1，最少 3 秒。
    function secondsForRound(start, round) {
        return Math.max(MIN_SECONDS, start - (Math.max(1, round) - 1));
    }

    // 比對重複答案用：去掉空白與標點，英文不分大小寫，全形英數字轉半形。
    function normalizeAnswer(text) {
        return String(text || "")
            .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
            .toLowerCase()
            .replace(/[\s\p{P}\p{S}]+/gu, "");
    }

    function cleanAnswer(text) {
        return String(text || "").trim().replace(/\s+/g, " ").slice(0, MAX_ANSWER_LENGTH);
    }

    function createGame(players, topic, start) {
        return {
            topic,
            start,
            players: players.map((name) => ({ name, out: false, round: 0, reason: "", answer: "" })),
            round: 1,
            turn: 0,
            log: [],
            winner: -1
        };
    }

    function alive(game) {
        return game.players.map((player, index) => (player.out ? -1 : index)).filter((index) => index >= 0);
    }

    // 已講過的答案（不含超時與沒記下的）。
    function spoken(game) {
        return game.log.filter((entry) => entry.text);
    }

    function findDuplicate(game, text) {
        const key = normalizeAnswer(text);
        if (!key) {
            return null;
        }
        return spoken(game).find((entry) => normalizeAnswer(entry.text) === key) || null;
    }

    // 下一位存活的玩家；繞回名單前面就進入下一輪。
    function nextTurn(game, from) {
        const total = game.players.length;
        for (let step = 1; step <= total; step += 1) {
            const index = (from + step) % total;
            if (!game.players[index].out) {
                return { turn: index, wrapped: index <= from };
            }
        }
        return { turn: from, wrapped: false };
    }

    const OUT_REASONS = new Set(["right", "vote", "duplicate", "timeout"]);

    // 判定這一位：safe 安全；right 答對、vote 投票判出局、duplicate 重複、timeout 超時都出局。
    // 不改動原本的 game，回傳新的狀態（方便「復原上一步」）。
    function judge(game, verdict, text, votes) {
        if (game.winner >= 0) {
            return game;
        }
        const next = JSON.parse(JSON.stringify(game));
        const answer = verdict === "timeout" ? "" : cleanAnswer(text);
        const player = next.players[next.turn];
        const entry = { player: next.turn, round: next.round, text: answer, verdict };
        if (votes) {
            entry.votes = { out: votes.out, safe: votes.safe };
        }
        next.log.push(entry);
        if (OUT_REASONS.has(verdict)) {
            player.out = true;
            player.round = next.round;
            player.reason = verdict;
            player.answer = answer;
        }
        const left = alive(next);
        if (left.length === 1) {
            next.winner = left[0];
            return next;
        }
        const { turn, wrapped } = nextTurn(next, next.turn);
        next.turn = turn;
        if (wrapped) {
            next.round += 1;
        }
        return next;
    }

    // 投票：多數決，平手算安全。
    function voteVerdict(out, safe) {
        return out > safe ? "vote" : "safe";
    }

    // 投票人：除了答題的人以外的存活玩家。
    function voters(game) {
        return alive(game).filter((index) => index !== game.turn);
    }

    // 結算排名：贏家第一，其餘依出局順序倒過來排（越晚出局越前面）。
    function ranking(game) {
        const outs = [];
        for (const entry of game.log) {
            if (OUT_REASONS.has(entry.verdict)) {
                outs.push(entry);
            }
        }
        const list = [];
        if (game.winner >= 0) {
            list.push({ player: game.winner, name: game.players[game.winner].name, verdict: "winner", round: game.round, text: "" });
        }
        for (const entry of outs.reverse()) {
            list.push({ player: entry.player, name: game.players[entry.player].name, verdict: entry.verdict, round: entry.round, text: entry.text, votes: entry.votes });
        }
        return list;
    }

    function stats(game) {
        return {
            rounds: game.round,
            answers: game.log.filter((entry) => entry.verdict !== "timeout").length
        };
    }

    // 出局原因的說明文字，例如「第 2 輪「粉筆」」「第 4 輪超時」。
    function describeOut(item) {
        if (item.verdict === "winner") {
            return "存活到最後";
        }
        const said = item.text ? `「${item.text}」` : "";
        if (item.verdict === "timeout") {
            return `第 ${item.round} 輪超時`;
        }
        if (item.verdict === "duplicate") {
            return `第 ${item.round} 輪${said}重複`;
        }
        if (item.verdict === "vote") {
            return `第 ${item.round} 輪${said}（投票）`;
        }
        return `第 ${item.round} 輪${said || "答對"}`;
    }

    return {
        CATEGORIES,
        LEVELS,
        TOPICS,
        LEGACY_DEFAULTS,
        SECONDS,
        DEFAULT_SECONDS,
        MIN_SECONDS,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        MAX_TITLE_LENGTH,
        MAX_ANSWER_LENGTH,
        MAX_USED,
        categoryName,
        levelName,
        legacyCustom,
        legacyRecords,
        keyOf,
        buildPool,
        shuffle,
        drawTopic,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        secondsForRound,
        normalizeAnswer,
        cleanAnswer,
        createGame,
        alive,
        spoken,
        findDuplicate,
        judge,
        voteVerdict,
        voters,
        ranking,
        stats,
        describeOut
    };
});
