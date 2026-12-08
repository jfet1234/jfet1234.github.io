/*
 * 真心話大冒險：題庫與純計算（設定檢查、輪流或隨機抽人、不重複抽題、完成／換題／不敢做、排名、讀舊版自訂題目以便匯入題庫）。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.TruthCore = factory((root.HubBanks || {})["truth-or-dare"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.questions)) {
        throw new Error("真心話大冒險：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    // 尺度：家庭完全不含喝酒；派對可以搞笑、尷尬，但不碰性暗示、受傷、對外傳訊或霸凌。
    const LEVELS = [
        { id: "family", name: "家庭" },
        { id: "friends", name: "朋友" },
        { id: "coworkers", name: "同事" },
        { id: "party", name: "派對" }
    ];
    const TYPES = [
        { id: "truth", name: "真心話" },
        { id: "dare", name: "大冒險" }
    ];
    const PICKS = ["turn", "random"];
    // 舊版自訂題目匯入題庫時給的尺度（舊版自訂題所有尺度都抽得到）。
    const IMPORT_LEVEL = "friends";

    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const MAX_TEXT_LENGTH = 40;
    const MAX_USED = 1000;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];
    // 交給懲罰輪盤時顯示的來源名稱。
    const FROM_NAME = "真心話大冒險";
    const DRINK = "🍺";

    // 題庫：從 bank.js 來，每筆 { id, type, level, text, drink? }（drink: true 是跟喝酒有關的題目）。
    // 編號規則：尺度-種類-序號（例 friends-dare-1）；新增題目用新的序號，舊題 id 不要改，避免舊紀錄對不上。
    const QUESTIONS = bank.questions.map((item) => {
        const question = { id: item.id, type: item.type, level: item.level, text: item.text };
        if (item.drink === true) {
            question.drink = true;
        }
        return question;
    });

    function levelName(id) {
        const item = LEVELS.find((level) => level.id === id);
        return item ? item.name : "";
    }

    function typeName(id) {
        const item = TYPES.find((type) => type.id === id);
        return item ? item.name : "";
    }

    function cleanText(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    }

    // 舊版 localStorage 的 custom（{ truth: [], dare: [] }）轉成題庫 questions 的 records，給「匯入題庫」用。
    // 回傳 { count, items: [{ type, original, record }] }：original 是舊資料原字串（匯入失敗的要原樣留著），record 是要匯入的題目。
    // 轉換：去頭尾與多餘空白；🍺 拿掉並標 drink；提到喝、酒、乾杯也標 drink（讓「不含喝酒」開關照常排除）；
    // 真心話沒有問號時，結尾的「。！!.」換成「？」，沒有就補「？」；尺度一律「朋友」。超過 40 字等問題交給題庫檢查，沒過的留在舊資料。
    function legacyCustom(raw) {
        const items = [];
        const custom = raw && typeof raw === "object" ? raw.custom : null;
        if (!custom || typeof custom !== "object") {
            return { count: 0, items };
        }
        for (const type of TYPES) {
            const list = Array.isArray(custom[type.id]) ? custom[type.id] : [];
            for (const original of list) {
                if (typeof original !== "string") {
                    continue;
                }
                let text = cleanText(original.replace(/🍺/g, " "));
                if (!text) {
                    continue;
                }
                const drink = original.includes(DRINK) || /喝|酒|乾杯/.test(text);
                if (type.id === "truth" && !/[？?]/.test(text)) {
                    text = `${text.replace(/[。！!.．]+$/, "")}？`;
                }
                const record = { type: type.id, level: IMPORT_LEVEL, text };
                if (drink) {
                    record.drink = true;
                }
                items.push({ type: type.id, original, record });
            }
        }
        return { count: items.length, items };
    }

    // 某尺度、某種類可以抽的題目（noDrink 時排除喝酒題）。
    function buildPool(level, type, noDrink) {
        return QUESTIONS.filter((item) => item.level === level && item.type === type && !(noDrink && item.drink));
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

    // 先抽還沒出過的；這個題庫全部出過時，清掉這個題庫的紀錄重新抽（盡量避開 skip 這一題）。
    function drawFrom(pool, used, random, skip) {
        const usedList = Array.isArray(used) ? used : [];
        const usedSet = new Set(usedList);
        const others = pool.filter((item) => item.id !== skip);
        const candidates = others.length ? others : pool;
        const fresh = candidates.filter((item) => !usedSet.has(item.id));
        const recycled = fresh.length === 0 && candidates.length > 0;
        const list = recycled ? candidates : fresh;
        if (!list.length) {
            return { card: null, used: usedList.slice(), recycled: false };
        }
        const card = shuffle(list, random)[0];
        const poolIds = new Set(pool.map((item) => item.id));
        const kept = usedList.filter((id) => id !== card.id && !(recycled && poolIds.has(id)));
        kept.push(card.id);
        return { card, used: kept.slice(-MAX_USED), recycled };
    }

    function cleanName(value) {
        return cleanText(value).slice(0, MAX_NAME_LENGTH);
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
            level: "friends",
            pick: "turn",
            penaltyLink: true,
            noDrink: true,
            used: []
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用；未知欄位丟掉。
    // 舊版的 custom 不再出題，這裡也丟掉；還沒匯入或刪除前由 app 另外保留原樣（見 legacyCustom）。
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
        if (PICKS.includes(raw.pick)) {
            settings.pick = raw.pick;
        }
        if (typeof raw.penaltyLink === "boolean") {
            settings.penaltyLink = raw.penaltyLink;
        }
        if (typeof raw.noDrink === "boolean") {
            settings.noDrink = raw.noDrink;
        }
        if (Array.isArray(raw.used)) {
            settings.used = raw.used.filter((id) => typeof id === "string").slice(-MAX_USED);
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

    function randomIndex(length, random) {
        const rand = typeof random === "function" ? random : Math.random;
        return Math.min(length - 1, Math.floor(rand() * length));
    }

    // 開一局：輪流從第一位開始；隨機就先抽一位。used 從設定帶進來，結束後存回設定就能跨局不重複。
    function createGame(settings, rng) {
        const players = settings.players.slice();
        return {
            players,
            level: settings.level,
            pick: settings.pick,
            penaltyLink: settings.penaltyLink,
            noDrink: settings.noDrink,
            used: settings.used.slice(),
            round: 1,
            turns: 0,
            current: settings.pick === "random" && players.length > 1 ? randomIndex(players.length, rng) : 0,
            card: null,
            scores: players.map(() => 0),
            refusals: players.map(() => 0),
            swapped: [],
            history: []
        };
    }

    function clone(game) {
        return JSON.parse(JSON.stringify(game));
    }

    // 換下一位：輪流就照順序；隨機不連續抽到同一人（只有 1 人時例外）。每輪完 players.length 次算一回合。
    function nextPlayer(game, rng) {
        const next = clone(game);
        const total = next.players.length;
        if (next.pick === "random" && total > 1) {
            const others = next.players.map((_, index) => index).filter((index) => index !== next.current);
            next.current = others[randomIndex(others.length, rng)];
        } else {
            next.current = total ? (next.current + 1) % total : 0;
        }
        next.turns += 1;
        next.round = Math.floor(next.turns / Math.max(1, total)) + 1;
        next.card = null;
        return next;
    }

    // 抽題：回傳新 game 與題目；type 不對或沒有題目時 card 是 null、game 不變。
    function draw(game, type, rng) {
        if (!TYPES.some((item) => item.id === type)) {
            return { game, card: null, recycled: false };
        }
        const pool = buildPool(game.level, type, game.noDrink);
        const result = drawFrom(pool, game.used, rng, game.card ? game.card.id : undefined);
        if (!result.card) {
            return { game, card: null, recycled: false };
        }
        const next = clone(game);
        next.card = { ...result.card };
        next.used = result.used;
        return { game: next, card: next.card, recycled: result.recycled };
    }

    function record(next, result) {
        next.history.push({
            round: next.round,
            player: next.current,
            id: next.card.id,
            type: next.card.type,
            text: next.card.text,
            result
        });
    }

    // 完成：目前玩家 +1 分，題卡收起來。沒有題卡時不變。
    function complete(game) {
        if (!game.card) {
            return game;
        }
        const next = clone(game);
        next.scores[next.current] += 1;
        record(next, "done");
        next.card = null;
        return next;
    }

    // 不敢做：記一次，題卡收起來（畫面接著跳懲罰輪盤）。沒有題卡時不變。
    function refuse(game) {
        if (!game.card) {
            return game;
        }
        const next = clone(game);
        next.refusals[next.current] += 1;
        record(next, "refuse");
        next.card = null;
        return next;
    }

    function canSwap(game) {
        return Boolean(game.card) && !game.swapped.includes(game.current);
    }

    // 換一題：同一人一局只能 1 次，換同種類的另一題。
    // 不能換時 game 不變並回傳 error：no-card 還沒抽題、used 已經換過、empty 沒有別的題目。
    function swap(game, rng) {
        if (!game.card) {
            return { game, card: null, error: "no-card" };
        }
        if (game.swapped.includes(game.current)) {
            return { game, card: game.card, error: "used" };
        }
        const pool = buildPool(game.level, game.card.type, game.noDrink).filter((item) => item.id !== game.card.id);
        const result = drawFrom(pool, game.used, rng);
        if (!result.card) {
            return { game, card: game.card, error: "empty" };
        }
        const next = clone(game);
        record(next, "swap");
        next.swapped.push(next.current);
        next.card = { ...result.card };
        next.used = result.used;
        return { game: next, card: next.card, error: "" };
    }

    // 排名：完成數多的在前，同分時不敢做少的在前；兩項都相同名次一樣（例 1、1、3）。
    function ranking(game) {
        const list = game.players.map((name, index) => ({ player: index, name, done: game.scores[index], refused: game.refusals[index], rank: 0 }));
        list.sort((a, b) => b.done - a.done || a.refused - b.refused || a.player - b.player);
        list.forEach((item, index) => {
            const prev = list[index - 1];
            item.rank = prev && prev.done === item.done && prev.refused === item.refused ? prev.rank : index + 1;
        });
        return list;
    }

    // 統計：總共出了幾題、完成、不敢做、換題次數。
    function stats(game) {
        const count = (result) => game.history.filter((entry) => entry.result === result).length;
        return { rounds: game.round, done: count("done"), refused: count("refuse"), swapped: count("swap") };
    }

    return {
        LEVELS,
        TYPES,
        PICKS,
        QUESTIONS,
        IMPORT_LEVEL,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        MAX_TEXT_LENGTH,
        MAX_USED,
        FROM_NAME,
        levelName,
        typeName,
        legacyCustom,
        buildPool,
        shuffle,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        createGame,
        nextPlayer,
        draw,
        complete,
        refuse,
        canSwap,
        swap,
        ranking,
        stats
    };
});
