/*
 * 關鍵字禁語：題庫與純計算（建題庫、不重複抽卡、舊自訂題卡轉成題庫格式、設定檢查、回合流程、計分與結算）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.TabooCore = factory((root.HubBanks || {})["taboo-words"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.cards)) {
        throw new Error("關鍵字禁語：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const CATEGORIES = [
        { id: "life", name: "生活" },
        { id: "food", name: "食物" },
        { id: "place", name: "地點" },
        { id: "job", name: "人物職業" },
        { id: "trend", name: "流行語" }
    ];
    // 舊版自訂題卡（localStorage 的 custom）匯入題庫時的預設類別。
    const LEGACY_CATEGORY = "life";

    const TEAMS = [
        { id: "red", name: "紅隊" },
        { id: "blue", name: "藍隊" }
    ];

    // 題卡從 bank.js 來，每張 { id, word, banned, category }。禁語挑描述時最容易脫口而出的詞（1～5 個）；
    // 不能等於題目詞、不能是題目詞的一部分，也不能把題目詞整個包進去。
    // id 用「類別-流水號」（例 food-03），題庫往後追加時舊卡的 id 不變，跨局不重複的紀錄才不會亂掉。
    const CARDS = bank.cards.map((card) => ({ id: card.id, word: card.word, banned: card.banned.slice(), category: card.category }));

    const MAX_WORD_LENGTH = 8;
    const MAX_BANNED_LENGTH = 6;
    const BANNED_COUNT = 5;
    const MAX_NAME_LENGTH = 10;
    const MIN_TEAM = 1;
    const MAX_TEAM = 8;
    const MIN_PLAYERS = 3;
    const MIN_SECONDS = 30;
    const MAX_SECONDS = 120;
    const DEFAULT_SECONDS = 60;
    const MAX_SKIP = 5;
    const DEFAULT_SKIP = 3;
    const MIN_ROUNDS = 1;
    const MAX_ROUNDS = 5;
    const DEFAULT_ROUNDS = 3;
    const MAX_USED = 500;
    const DEFAULT_TEAMS = { red: ["小明", "Amy", "阿傑"], blue: ["阿華", "小芬", "雅婷"] };

    function categoryName(id) {
        const item = CATEGORIES.find((category) => category.id === id);
        return item ? item.name : "";
    }

    function teamName(id) {
        const item = TEAMS.find((team) => team.id === id);
        return item ? item.name : "";
    }

    function otherTeam(id) {
        return id === "red" ? "blue" : "red";
    }

    // 檢查一張卡的題目詞與禁語，回傳第一個問題（沒問題時是空字串）。
    function cardProblem(word, banned) {
        if (!word) {
            return "沒有題目詞";
        }
        if (word.length > MAX_WORD_LENGTH) {
            return `題目詞最多 ${MAX_WORD_LENGTH} 個字`;
        }
        if (!banned.length) {
            return "至少要 1 個禁語";
        }
        if (banned.length > BANNED_COUNT) {
            return `禁語最多 ${BANNED_COUNT} 個`;
        }
        for (const item of banned) {
            if (item.length > MAX_BANNED_LENGTH) {
                return `禁語「${item}」超過 ${MAX_BANNED_LENGTH} 個字`;
            }
            if (word.includes(item) || item.includes(word)) {
                return `禁語「${item}」和題目詞重疊`;
            }
        }
        if (new Set(banned).size !== banned.length) {
            return "禁語重複";
        }
        return "";
    }

    function cleanText(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    }

    // 舊版的「自訂題卡」（localStorage 的 custom，[{ id, word, banned, category: "custom" }]）已併進題庫（D-066）：
    // 這裡只把舊資料轉成題庫的格式給 app 匯入。回傳 { records: [{ index, record }], count }：index 是在舊清單裡的位置
    // （匯入失敗時 app 依此把沒加進去的留在舊資料），record 是 { word, banned, category }（id 交給 importCustom 自動編號）。
    // 轉換：題目詞與禁語去頭尾空白、連續空白併成一個；禁語去掉空的與重複的；類別一律「生活」（舊版自訂題卡沒有分類）；
    // 沒有題目詞或同一個題目詞重複的略過。字數、個數、禁語和題目詞重疊這些交給題庫檢查（沒過的留在舊資料、顯示原因）。
    function legacyCustom(raw) {
        const records = [];
        const list = raw && typeof raw === "object" && Array.isArray(raw.custom) ? raw.custom : [];
        const seen = new Set();
        list.forEach((card, index) => {
            const word = card && typeof card === "object" ? cleanText(card.word) : "";
            if (!word || seen.has(word)) {
                return;
            }
            seen.add(word);
            const banned = [];
            for (const item of Array.isArray(card.banned) ? card.banned : []) {
                const text = cleanText(item);
                if (text && !banned.includes(text)) {
                    banned.push(text);
                }
            }
            records.push({ index, record: { word, banned, category: LEGACY_CATEGORY } });
        });
        return { records, count: records.length };
    }

    // 依勾選的類別組題庫。
    function buildPool(categories) {
        const picked = new Set(Array.isArray(categories) ? categories : []);
        return CARDS.filter((card) => picked.has(card.category));
    }

    function pick(list, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
    }

    // 先抽沒抽過的卡；題庫全部抽過時，清掉這個題庫的紀錄重抽（盡量不連續抽到同一張）。
    function drawCard(pool, used, rng, skipId) {
        const usedList = Array.isArray(used) ? used : [];
        if (!pool.length) {
            return { card: null, used: usedList.slice(), recycled: false };
        }
        const usedSet = new Set(usedList);
        const fresh = pool.filter((card) => !usedSet.has(card.id));
        const recycled = fresh.length === 0;
        let list = fresh;
        let kept = usedList;
        if (recycled) {
            const poolIds = new Set(pool.map((card) => card.id));
            kept = usedList.filter((id) => !poolIds.has(id));
            list = pool.length > 1 ? pool.filter((card) => card.id !== skipId) : pool;
        }
        const card = pick(list, rng);
        return { card, used: kept.concat(card.id).slice(-MAX_USED), recycled };
    }

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 兩隊名單：去空白、去掉空的名字；名字兩隊合起來不能重複，重複的加編號。每隊最多 8 人。
    function cleanTeams(teams) {
        const source = teams && typeof teams === "object" ? teams : {};
        const seen = new Set();
        const result = {};
        for (const team of TEAMS) {
            const list = [];
            for (const raw of Array.isArray(source[team.id]) ? source[team.id] : []) {
                const base = cleanName(raw);
                if (!base) {
                    continue;
                }
                let name = base;
                let suffix = 2;
                while (seen.has(name)) {
                    name = `${base.slice(0, MAX_NAME_LENGTH - 2)} ${suffix}`;
                    suffix += 1;
                }
                seen.add(name);
                list.push(name);
                if (list.length >= MAX_TEAM) {
                    break;
                }
            }
            result[team.id] = list;
        }
        return result;
    }

    function teamsOk(teams) {
        return teams.red.length >= MIN_TEAM && teams.blue.length >= MIN_TEAM && teams.red.length + teams.blue.length >= MIN_PLAYERS;
    }

    function intIn(value, min, max) {
        return Number.isInteger(value) && value >= min && value <= max;
    }

    function createSettings() {
        return {
            teams: { red: DEFAULT_TEAMS.red.slice(), blue: DEFAULT_TEAMS.blue.slice() },
            seconds: DEFAULT_SECONDS,
            skipLimit: DEFAULT_SKIP,
            rounds: DEFAULT_ROUNDS,
            categories: CATEGORIES.map((category) => category.id),
            phoneMode: false,
            used: []
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用（舊的 custom 不讀，app 另外用 legacyCustom 處理並保留）。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (raw.teams && typeof raw.teams === "object") {
            const teams = cleanTeams(raw.teams);
            if (teamsOk(teams)) {
                settings.teams = teams;
            }
        }
        if (intIn(raw.seconds, MIN_SECONDS, MAX_SECONDS)) {
            settings.seconds = raw.seconds;
        }
        if (intIn(raw.skipLimit, 0, MAX_SKIP)) {
            settings.skipLimit = raw.skipLimit;
        }
        if (intIn(raw.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
            settings.rounds = raw.rounds;
        }
        if (Array.isArray(raw.categories)) {
            // 舊版的「自訂」類別（custom）已經沒有了，讀到時略過。
            const known = new Set(CATEGORIES.map((category) => category.id));
            const categories = raw.categories.filter((id, index, list) => known.has(id) && list.indexOf(id) === index);
            if (categories.length) {
                settings.categories = categories;
            }
        }
        if (typeof raw.phoneMode === "boolean") {
            settings.phoneMode = raw.phoneMode;
        }
        if (Array.isArray(raw.used)) {
            settings.used = raw.used.filter((id) => typeof id === "string").slice(-MAX_USED);
        }
        return settings;
    }

    // 開始前的檢查：回傳要提醒使用者的問題，沒有問題時是空陣列。
    function validate(settings) {
        const problems = [];
        for (const team of TEAMS) {
            const size = settings.teams[team.id].length;
            if (size < MIN_TEAM) {
                problems.push(`${team.name}至少要 ${MIN_TEAM} 人`);
            }
            if (size > MAX_TEAM) {
                problems.push(`${team.name}最多 ${MAX_TEAM} 人`);
            }
        }
        if (settings.teams.red.length + settings.teams.blue.length < MIN_PLAYERS) {
            problems.push(`兩隊合計至少要 ${MIN_PLAYERS} 人`);
        }
        if (!settings.categories.length) {
            problems.push("至少選一個題目類別");
        } else if (!buildPool(settings.categories).length) {
            problems.push("這個組合沒有題卡");
        }
        return problems;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // 開新局：紅隊先。round 是第幾輪（兩隊各打一回合算一輪），status：ready 等開始、playing 回合中、finished 結束。
    function createGame(settings, rng) {
        void rng;
        return {
            seconds: settings.seconds,
            skipLimit: settings.skipLimit,
            rounds: settings.rounds,
            phoneMode: settings.phoneMode,
            pool: buildPool(settings.categories),
            used: Array.isArray(settings.used) ? settings.used.slice() : [],
            teams: {
                red: { players: settings.teams.red.slice(), score: 0, next: 0 },
                blue: { players: settings.teams.blue.slice(), score: 0, next: 0 }
            },
            current: "red",
            round: 1,
            status: "ready",
            turn: null,
            history: []
        };
    }

    // 這回合（或下一回合）的描述者：隊內依名單輪流。
    function currentDescriber(game) {
        if (game.turn) {
            return game.turn.describer;
        }
        const team = game.teams[game.current];
        return team.players.length ? team.players[team.next % team.players.length] : "";
    }

    // 換下一張卡（排除剛出現的那張）。
    function nextCard(game, rng) {
        const drawn = drawCard(game.pool, game.used, rng, game.turn && game.turn.card ? game.turn.card.id : "");
        game.used = drawn.used;
        game.turn.card = drawn.card;
    }

    function startTurn(game, rng) {
        if (game.status !== "ready") {
            return game;
        }
        const next = clone(game);
        next.status = "playing";
        next.turn = { team: next.current, describer: currentDescriber(next), card: null, results: [], skips: 0, skipBlocked: false };
        nextCard(next, rng);
        return next;
    }

    // 記下這張卡的結果、加減分，再換下一張。
    function mark(game, result, delta, rng) {
        if (game.status !== "playing" || !game.turn || !game.turn.card) {
            return game;
        }
        const next = clone(game);
        next.turn.results.push({ word: next.turn.card.word, result });
        next.turn.skipBlocked = false;
        next.teams[next.turn.team].score += delta;
        nextCard(next, rng);
        return next;
    }

    // 猜對 +1。
    function correct(game, rng) {
        return mark(game, "correct", 1, rng);
    }

    // 描述者說到禁語：對手按「犯規」，−1（分數可以變負），同時換卡。
    function foul(game, rng) {
        return mark(game, "foul", -1, rng);
    }

    // 跳過不扣分；用完次數時不換卡，只標示 skipBlocked 讓畫面提醒。
    function skip(game, rng) {
        if (game.status !== "playing" || !game.turn) {
            return game;
        }
        if (game.turn.skips >= game.skipLimit) {
            if (game.turn.skipBlocked) {
                return game;
            }
            const next = clone(game);
            next.turn.skipBlocked = true;
            return next;
        }
        const next = mark(game, "skip", 0, rng);
        if (next !== game) {
            next.turn.skips += 1;
        }
        return next;
    }

    function skipsLeft(game) {
        return game.turn ? Math.max(0, game.skipLimit - game.turn.skips) : game.skipLimit;
    }

    // 時間到：記錄這回合、換隊；藍隊打完算一輪，輪數打完就結束。
    function endTurn(game) {
        if (game.status !== "playing" || !game.turn) {
            return game;
        }
        const next = clone(game);
        const turn = next.turn;
        const gained = turn.results.reduce((sum, item) => sum + (item.result === "correct" ? 1 : item.result === "foul" ? -1 : 0), 0);
        next.history.push({ round: next.round, team: turn.team, describer: turn.describer, results: turn.results, gained });
        next.teams[turn.team].next += 1;
        next.turn = null;
        next.current = otherTeam(turn.team);
        if (turn.team === "blue") {
            next.round += 1;
        }
        if (next.round > next.rounds) {
            next.round = next.rounds;
            next.status = "finished";
        } else {
            next.status = "ready";
        }
        return next;
    }

    function countResults(results, kind) {
        return results.filter((item) => item.result === kind).length;
    }

    // 結算：比分、勝隊（平手為 "tie"）、每輪表格、單回合答對最多的描述者（同數取先出現的）。
    function summary(game) {
        const scores = { red: game.teams.red.score, blue: game.teams.blue.score };
        const winner = scores.red > scores.blue ? "red" : scores.blue > scores.red ? "blue" : "tie";
        const perRound = [];
        for (let round = 1; round <= game.rounds; round += 1) {
            const row = { round, red: null, blue: null };
            for (const entry of game.history.filter((item) => item.round === round)) {
                row[entry.team] = {
                    describer: entry.describer,
                    gained: entry.gained,
                    correct: countResults(entry.results, "correct"),
                    skip: countResults(entry.results, "skip"),
                    foul: countResults(entry.results, "foul")
                };
            }
            perRound.push(row);
        }
        let best = null;
        for (const entry of game.history) {
            const count = countResults(entry.results, "correct");
            if (count > 0 && (!best || count > best.correct)) {
                best = { describer: entry.describer, team: entry.team, correct: count };
            }
        }
        return { scores, winner, perRound, best };
    }

    return {
        CATEGORIES,
        LEGACY_CATEGORY,
        TEAMS,
        CARDS,
        MAX_WORD_LENGTH,
        MAX_BANNED_LENGTH,
        BANNED_COUNT,
        MAX_NAME_LENGTH,
        MIN_TEAM,
        MAX_TEAM,
        MIN_PLAYERS,
        MIN_SECONDS,
        MAX_SECONDS,
        DEFAULT_SECONDS,
        MAX_SKIP,
        DEFAULT_SKIP,
        MIN_ROUNDS,
        MAX_ROUNDS,
        DEFAULT_ROUNDS,
        MAX_USED,
        categoryName,
        teamName,
        cardProblem,
        legacyCustom,
        buildPool,
        drawCard,
        cleanName,
        cleanTeams,
        createSettings,
        normalize,
        validate,
        createGame,
        currentDescriber,
        startTurn,
        correct,
        foul,
        skip,
        skipsLeft,
        endTurn,
        summary
    };
});
