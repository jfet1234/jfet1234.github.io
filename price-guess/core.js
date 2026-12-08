/*
 * 猜價錢：題庫與純計算（建題庫、不重複出題、舊自訂題目轉成題庫格式、設定檢查、收估價、揭曉計分、排名、手機公開／私密資料）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 *
 * 題庫價格是參考價，Claude 2026 年整理，實際依店家、地區與時間而定。
 * price 是常見價格；low～high 是畫面上註明的合理區間（例：各店約 35～50 元）；規費類固定價格的 low＝high＝price。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.PriceCore = factory((root.HubBanks || {})["price-guess"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.questions)) {
        throw new Error("猜價錢：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const CATEGORIES = [
        { id: "snack", name: "小吃" },
        { id: "store", name: "超商與飲料" },
        { id: "daily", name: "生活用品" },
        { id: "tech", name: "3C 家電" },
        { id: "travel", name: "交通與票價" },
        { id: "classic", name: "經典物價" }
    ];
    // 舊版「自訂題目」（設定裡的 custom 文字）匯入題庫時給的預設值，見 legacyCustom。
    const LEGACY_CATEGORY = "daily";
    const LEGACY_SPEC = "一份";
    const LEGACY_NOTE = "原本的自訂題目，價格由主持人設定。";

    // 計分方式：under 最接近但不超過（預設）、closest 最接近（超過也算）。
    const MODES = [
        { id: "under", name: "最接近但不超過" },
        { id: "closest", name: "最接近（超過也算）" }
    ];

    // 題庫從 bank.js 來，每題 { id, name, spec, category, price, low, high, note? }。不寫真實品牌。
    // id 用「類別-流水號」（例 snack-01），題庫往後追加時舊題 id 不變，跨局不重複的紀錄才不會亂掉。
    const QUESTIONS = bank.questions.map((entry) => {
        const item = { id: entry.id, name: entry.name, spec: entry.spec, category: entry.category, price: entry.price, low: entry.low, high: entry.high };
        if (entry.note) {
            item.note = entry.note;
        }
        return item;
    });

    const MIN_GUESS = 0;
    const MAX_GUESS = 9999999;
    const MAX_INPUT_LENGTH = 20;
    const MAX_NAME_LENGTH = 10;
    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_ITEM_NAME = 16;
    const MAX_SPEC = 24;
    const ROUND_OPTIONS = [5, 10, 15];
    const DEFAULT_ROUNDS = 10;
    const EXACT_BONUS = 2;
    const MAX_USED = 500;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];

    function categoryName(id) {
        const item = CATEGORIES.find((category) => category.id === id);
        return item ? item.name : "";
    }

    function modeName(id) {
        const item = MODES.find((mode) => mode.id === id);
        return item ? item.name : "";
    }

    // 估價與自訂價格共用：整數、或只有數字的字串（可含千分位逗號、空白、全形數字、結尾「元」）。
    // 範圍 0～9,999,999；不合格回傳 null。物件 { guess } 也收（手機可能這樣送）。
    function cleanInput(value) {
        let raw = value;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            raw = raw.guess;
        }
        let n = null;
        if (typeof raw === "number") {
            n = raw;
        } else if (typeof raw === "string" && raw.length <= MAX_INPUT_LENGTH) {
            const text = raw.normalize("NFKC").replace(/[\s,]/g, "").replace(/元$/, "");
            if (/^\d{1,7}$/.test(text)) {
                n = Number(text);
            }
        }
        return Number.isInteger(n) && n >= MIN_GUESS && n <= MAX_GUESS ? n : null;
    }

    function cleanText(value, max) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
    }

    // 舊版的自訂題目（設定的 custom 文字，一行一題「名稱｜規格｜價格」，規格可省略）轉成題庫 questions 的格式。
    // 自訂題目已經合併進題庫（bank.js），這裡只用來匯入：每一行（非空白）都轉成一筆，盡量轉，轉不好的交給題庫檢查回報原因。
    // 規格省略時給「一份」、類別給 daily（生活用品）、區間就是價格本身（low＝high＝price，和原本自訂題一樣）、
    // 小知識寫「原本的自訂題目…」。回傳 { records, lines }，lines[i] 是 records[i] 的原始那一行（沒通過的留下來用）。
    function legacyCustom(raw) {
        const text = raw && typeof raw === "object" ? raw.custom : raw;
        const records = [];
        const lines = [];
        if (typeof text !== "string") {
            return { records, lines };
        }
        for (const line of text.split(/\r\n|\r|\n/)) {
            const rawLine = line.trim();
            if (!rawLine) {
                continue;
            }
            const parts = rawLine.split(/[｜|]/).map((part) => part.trim().replace(/\s+/g, " "));
            const name = parts[0] || "";
            const spec = parts.length >= 3 ? parts.slice(1, -1).join(" ").trim() : "";
            const price = parts.length >= 2 ? cleanInput(parts[parts.length - 1]) : null;
            const record = { name, spec: spec || LEGACY_SPEC, category: LEGACY_CATEGORY };
            if (price !== null) {
                record.price = price;
                record.low = price;
                record.high = price;
            }
            record.note = LEGACY_NOTE;
            records.push(record);
            lines.push(rawLine);
        }
        return { records, lines };
    }

    // 依勾選的類別組題庫。
    function buildPool(categories) {
        const picked = new Set(Array.isArray(categories) ? categories : []);
        return QUESTIONS.filter((item) => picked.has(item.category));
    }

    function pick(list, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
    }

    // 先抽沒出過的題（used 跨局累積）；這個題庫全部出過時，清掉它的紀錄重抽，
    // 但這一局已出過的（avoid）仍然避開，一局之內不重複。
    function drawQuestion(pool, used, rng, avoid) {
        const usedList = Array.isArray(used) ? used : [];
        if (!pool.length) {
            return { question: null, used: usedList.slice(), recycled: false };
        }
        const usedSet = new Set(usedList);
        const fresh = pool.filter((item) => !usedSet.has(item.id));
        const recycled = fresh.length === 0;
        let list = fresh;
        let kept = usedList;
        if (recycled) {
            const poolIds = new Set(pool.map((item) => item.id));
            const avoidSet = new Set(Array.isArray(avoid) ? avoid : []);
            kept = usedList.filter((id) => !poolIds.has(id));
            const notInGame = pool.filter((item) => !avoidSet.has(item.id));
            list = notInGame.length ? notInGame : pool;
        }
        const question = pick(list, rng);
        return { question, used: kept.concat(question.id).slice(-MAX_USED), recycled };
    }

    function cleanName(value) {
        return cleanText(value, MAX_NAME_LENGTH);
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
            mode: "under",
            rounds: DEFAULT_ROUNDS,
            categories: CATEGORIES.map((category) => category.id),
            phoneMode: false,
            used: []
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    // 舊存檔的 custom（自訂題目）與分類裡的 "custom" 不再使用，這裡不讀；custom 文字由 app 原樣保留到匯入或刪除為止。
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
        if (MODES.some((mode) => mode.id === raw.mode)) {
            settings.mode = raw.mode;
        }
        if (ROUND_OPTIONS.includes(raw.rounds)) {
            settings.rounds = raw.rounds;
        }
        if (Array.isArray(raw.categories)) {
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
        if (!MODES.some((mode) => mode.id === settings.mode)) {
            problems.push("請選計分方式");
        }
        if (!ROUND_OPTIONS.includes(settings.rounds)) {
            problems.push(`題數要是 ${ROUND_OPTIONS.join("／")} 題`);
        }
        const categories = Array.isArray(settings.categories) ? settings.categories : [];
        if (!categories.length) {
            problems.push("至少選一個題目類別");
        } else {
            const size = buildPool(categories).length;
            if (!size) {
                problems.push("這個組合沒有題目");
            } else if (ROUND_OPTIONS.includes(settings.rounds) && size < settings.rounds) {
                problems.push(`題目只有 ${size} 題，不夠出 ${settings.rounds} 題`);
            }
        }
        return problems;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // 開新局。status：ready 等第一題、guessing 收估價中、revealed 已揭曉、finished 結束。
    // guesses 的 key 是座位 index 字串；question 是完整題目（含價格，只給主畫面用）。
    function createGame(settings, rng) {
        void rng;
        const players = settings.players.map(cleanName);
        return {
            players,
            mode: settings.mode === "closest" ? "closest" : "under",
            rounds: settings.rounds,
            phoneMode: settings.phoneMode === true,
            pool: buildPool(settings.categories),
            used: Array.isArray(settings.used) ? settings.used.slice() : [],
            asked: [],
            round: 0,
            status: "ready",
            question: null,
            guesses: {},
            result: null,
            scores: players.map(() => 0),
            history: []
        };
    }

    function isLastRound(game) {
        return game.round >= game.rounds;
    }

    // 不含價格、區間、小知識的題目（揭曉前給手機看）。
    function publicQuestion(question) {
        if (!question) {
            return null;
        }
        return { id: question.id, name: question.name, spec: question.spec, category: question.category, categoryName: categoryName(question.category) };
    }

    // 出下一題：ready 或 revealed 時才能出；最後一題揭曉後再呼叫就結束這局。抽不到題目時不變。
    function nextQuestion(game, rng) {
        if (game.status !== "ready" && game.status !== "revealed") {
            return game;
        }
        const next = clone(game);
        if (game.status === "revealed" && isLastRound(game)) {
            next.status = "finished";
            return next;
        }
        const drawn = drawQuestion(next.pool, next.used, rng, next.asked);
        if (!drawn.question) {
            return game;
        }
        next.used = drawn.used;
        next.asked.push(drawn.question.id);
        next.question = drawn.question;
        next.round += 1;
        next.status = "guessing";
        next.guesses = {};
        next.result = null;
        return next;
    }

    // 收估價中換一題（題目不好猜時用）：同一題號，清掉已送的估價。
    function swapQuestion(game, rng) {
        if (game.status !== "guessing") {
            return game;
        }
        const next = clone(game);
        const drawn = drawQuestion(next.pool, next.used, rng, next.asked);
        if (!drawn.question || drawn.question.id === game.question.id) {
            return game;
        }
        next.used = drawn.used;
        next.asked.push(drawn.question.id);
        next.question = drawn.question;
        next.guesses = {};
        return next;
    }

    function validSeat(game, seat) {
        return Number.isInteger(seat) && seat >= 0 && seat < game.players.length;
    }

    // 送估價（手機與主持人代打都用這個）：收估價中、座位合法、數字合法才收；同一人再送會蓋掉。
    function submit(game, seat, value) {
        const guess = cleanInput(value);
        if (game.status !== "guessing" || !validSeat(game, seat) || guess === null) {
            return game;
        }
        const next = clone(game);
        next.guesses[String(seat)] = guess;
        return next;
    }

    // 主持人清掉某人的估價（打錯時用）。
    function withdraw(game, seat) {
        if (game.status !== "guessing" || !validSeat(game, seat) || !(String(seat) in game.guesses)) {
            return game;
        }
        const next = clone(game);
        delete next.guesses[String(seat)];
        return next;
    }

    function submittedSeats(game) {
        return game.players.map((_, seat) => String(seat) in game.guesses);
    }

    // 判定一題：每人 { seat, guess, diff, over, points, exact }，沒送的人 guess／diff 是 null、0 分。
    // under：只看沒超過的估價，差距最小的人贏；全部超過就沒人得分。closest：差距最小的人贏，超過也算。
    // 贏家 +1，猜到完全一樣再 +2；差距相同一起得分。
    function judge(players, guesses, price, mode) {
        const rows = players.map((_, seat) => {
            const key = String(seat);
            const guess = Object.prototype.hasOwnProperty.call(guesses, key) ? guesses[key] : null;
            if (guess === null) {
                return { seat, guess: null, diff: null, over: false, points: 0, exact: false };
            }
            return { seat, guess, diff: Math.abs(guess - price), over: guess > price, points: 0, exact: guess === price };
        });
        const eligible = rows.filter((row) => row.guess !== null && (mode === "closest" || !row.over));
        if (!eligible.length) {
            return { rows, winners: [] };
        }
        const best = Math.min(...eligible.map((row) => row.diff));
        const winners = [];
        for (const row of eligible) {
            if (row.diff === best) {
                row.points = 1 + (row.exact ? EXACT_BONUS : 0);
                winners.push(row.seat);
            }
        }
        return { rows, winners };
    }

    // 排名：分數高到低，同分同名次（1、1、3），同分依座位順序排。
    function rankScores(players, scores) {
        const list = players.map((name, seat) => ({ seat, name, score: scores[seat] || 0 }));
        list.sort((a, b) => b.score - a.score || a.seat - b.seat);
        list.forEach((item, index) => {
            item.rank = index > 0 && item.score === list[index - 1].score ? list[index - 1].rank : index + 1;
        });
        return list;
    }

    function standings(game) {
        return rankScores(game.players, game.scores);
    }

    // 揭曉：計分、記錄，回傳新的 game；這題的結果放在 game.result：
    // { answer: { price, low, high, note }, rows, winners, standings }。不是收估價中就不變。
    function reveal(game) {
        if (game.status !== "guessing" || !game.question) {
            return game;
        }
        const next = clone(game);
        const q = next.question;
        const { rows, winners } = judge(next.players, next.guesses, q.price, next.mode);
        for (const row of rows) {
            next.scores[row.seat] += row.points;
        }
        const answer = { price: q.price, low: q.low, high: q.high };
        if (q.note) {
            answer.note = q.note;
        }
        next.result = { answer, rows, winners, standings: rankScores(next.players, next.scores) };
        next.status = "revealed";
        next.history.push({ round: next.round, id: q.id, name: q.name, spec: q.spec, price: q.price, rows, winners });
        return next;
    }

    // 提早結束（主持人按「結束」）：收估價中那題不算。
    function finish(game) {
        if (game.status === "finished") {
            return game;
        }
        const next = clone(game);
        next.status = "finished";
        next.guesses = {};
        return next;
    }

    // 結算：排名，加上每人贏幾題、猜中幾題（完全一樣），以及整局最準的一次（差距最小，同差距取先出現的）。
    function summary(game) {
        const wins = game.players.map(() => 0);
        const exacts = game.players.map(() => 0);
        let closest = null;
        for (const entry of game.history) {
            for (const row of entry.rows) {
                if (row.points > 0) {
                    wins[row.seat] += 1;
                }
                if (row.exact) {
                    exacts[row.seat] += 1;
                }
                if (row.guess !== null && (!closest || row.diff < closest.diff)) {
                    closest = { seat: row.seat, name: game.players[row.seat], round: entry.round, item: entry.name, guess: row.guess, price: entry.price, diff: row.diff };
                }
            }
        }
        return {
            standings: standings(game).map((item) => ({ ...item, wins: wins[item.seat], exacts: exacts[item.seat] })),
            closest
        };
    }

    // 聚會手機用的 qid：換題或換題號就換，手機會清掉上一題的輸入。
    function qidOf(game) {
        return game.question ? `${game.round}-${game.question.id}` : `${game.status}-${game.round}`;
    }

    // 所有手機都看得到的資料。揭曉前不放價格、區間、小知識與任何人的估價，只放誰送了。
    function publicView(game) {
        const view = {
            phase: game.status,
            qid: qidOf(game),
            accepting: game.status === "guessing",
            round: game.round,
            rounds: game.rounds,
            mode: game.mode,
            modeName: modeName(game.mode),
            players: game.players.slice(),
            question: publicQuestion(game.question),
            submitted: submittedSeats(game),
            scores: game.scores.slice()
        };
        if (game.status === "revealed" && game.result) {
            view.answer = clone(game.result.answer);
            view.rows = clone(game.result.rows);
            view.winners = game.result.winners.slice();
        }
        if (game.status === "finished") {
            view.standings = standings(game);
        }
        return view;
    }

    // 每個座位只拿到自己的估價：key 是座位 index 字串，只有送過的人才有。
    function privateFor(game) {
        const result = {};
        for (const key of Object.keys(game.guesses)) {
            result[key] = { guess: game.guesses[key] };
        }
        return result;
    }

    return {
        CATEGORIES,
        LEGACY_CATEGORY,
        LEGACY_SPEC,
        LEGACY_NOTE,
        MODES,
        QUESTIONS,
        MIN_GUESS,
        MAX_GUESS,
        MAX_NAME_LENGTH,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_ITEM_NAME,
        MAX_SPEC,
        ROUND_OPTIONS,
        DEFAULT_ROUNDS,
        EXACT_BONUS,
        MAX_USED,
        categoryName,
        modeName,
        cleanInput,
        legacyCustom,
        buildPool,
        drawQuestion,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        createGame,
        isLastRound,
        publicQuestion,
        nextQuestion,
        swapQuestion,
        submit,
        withdraw,
        submittedSeats,
        judge,
        rankScores,
        standings,
        reveal,
        finish,
        summary,
        qidOf,
        publicView,
        privateFor
    };
});
