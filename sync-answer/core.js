/*
 * 默契大考驗：題庫與純計算（建題庫、不重複出題、舊自訂題目轉成題庫格式、設定檢查、收答案、答案比對分組、
 * 主持人合併／拆組、計分、排名、手機公開／私密資料）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 *
 * 玩法：每題每人寫一個答案，寫得跟別人一樣就得分；每人得分＝同組的其他人數。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.SyncCore = factory((root.HubBanks || {})["sync-answer"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.questions)) {
        throw new Error("默契大考驗：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const CATEGORIES = [
        { id: "food", name: "吃喝" },
        { id: "life", name: "生活" },
        { id: "place", name: "地方" },
        { id: "memory", name: "回憶" },
        { id: "random", name: "天馬行空" }
    ];
    // 舊版「自訂題目」（設定裡的 custom 文字）匯入題庫時給的預設值，見 legacyCustom。
    // 題庫的常見答案（hints）規定 3～6 個，舊自訂題沒有，先放三個提醒主持人的字（每個 12 字內），之後可在題庫管理改成真的常見答案。
    const LEGACY_CATEGORY = "random";
    const LEGACY_HINTS = ["沒有參考答案", "看大家的默契", "可到題庫補上"];

    // 題庫從 bank.js 來，每題 { id, text, category, hints }；hints 是常見答案（3～6 個，只給主持人參考，不給玩家看）。不寫真實品牌。
    // id 用「類別-流水號」（例 food-01），題庫往後追加時舊題 id 不變，跨局不重複的紀錄才不會亂掉。
    const QUESTIONS = bank.questions.map((item) => ({ id: item.id, text: item.text, category: item.category, hints: item.hints.slice() }));

    const MIN_ANSWER = 1;
    const MAX_ANSWER = 12;
    const MAX_INPUT_LENGTH = 100;
    const MAX_QUESTION = 30;
    const MAX_NAME_LENGTH = 10;
    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const ROUND_OPTIONS = [5, 10, 15];
    const DEFAULT_ROUNDS = 10;
    const MAX_USED = 500;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];

    function categoryName(id) {
        const item = CATEGORIES.find((category) => category.id === id);
        return item ? item.name : "";
    }

    function textLength(text) {
        return Array.from(text).length;
    }

    function cleanText(value, max) {
        return typeof value === "string" ? Array.from(value.trim().replace(/\s+/g, " ")).slice(0, max).join("") : "";
    }

    // 答案比對用的「標準寫法」，兩個答案標準寫法一樣就算同一組。規則依序：
    // 1. NFKC：全形英數與全形空白轉半形（「ＡＢＣ１」→「ABC1」）。
    // 2. 英文一律小寫（「Pizza」＝「pizza」）。
    // 3. 去掉所有空白（「珍珠 奶茶」＝「珍珠奶茶」）。
    // 4. 去掉標點與符號（「蛋餅！」、「『蛋餅』」、「蛋餅～」都是「蛋餅」）。
    // 5. 「臺」統一成「台」（「臺北」＝「台北」）。
    // 6. 去掉字尾的「的」與語氣詞（啦、喔、哦、囉、吧、啊、呀、耶），可連續去，但不會去到變空字串
    //    （「紅色的」＝「紅色」、「蛋餅啦」＝「蛋餅」；只有一個「的」時保留）。
    // 不處理同義詞與錯字（例如「奶茶」和「紅茶拿鐵」），那些交給主持人合併。
    function normalizeAnswer(value) {
        if (typeof value !== "string") {
            return "";
        }
        let text = value.normalize("NFKC").toLowerCase();
        text = text.replace(/\s+/g, "");
        text = text.replace(/[\p{P}\p{S}]/gu, "");
        text = text.replace(/臺/g, "台");
        while (text.length > 1 && /[的啦喔哦囉吧啊呀耶]$/.test(text)) {
            text = text.slice(0, -1);
        }
        return text;
    }

    // 手機送來的答案（主持人代打也用）：字串（或 { answer }），去頭尾空白、連續空白變一個，
    // 1～12 字，而且標準寫法不能是空的（只有標點不算）。不合格回傳 null。
    function cleanInput(value) {
        let raw = value;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            raw = raw.answer;
        }
        if (typeof raw !== "string" || raw.length > MAX_INPUT_LENGTH) {
            return null;
        }
        const text = raw.trim().replace(/\s+/g, " ");
        const length = textLength(text);
        if (length < MIN_ANSWER || length > MAX_ANSWER || !normalizeAnswer(text)) {
            return null;
        }
        return text;
    }

    // 舊版的自訂題目（設定的 custom 文字，一行一題）轉成題庫 questions 的格式。
    // 自訂題目已經合併進題庫（bank.js），這裡只用來匯入：每一行（非空白）都轉成一筆，去頭尾空白、連續空白變一個；
    // 類別給 random（天馬行空）、常見答案給 LEGACY_HINTS。太長的交給題庫檢查回報原因。
    // 回傳 { records, lines }，lines[i] 是 records[i] 的原始那一行（沒通過的留下來用）。
    function legacyCustom(raw) {
        const text = raw && typeof raw === "object" ? raw.custom : raw;
        const records = [];
        const lines = [];
        if (typeof text !== "string") {
            return { records, lines };
        }
        for (const line of text.split(/\r\n|\r|\n/)) {
            const clean = line.trim().replace(/\s+/g, " ");
            if (!clean) {
                continue;
            }
            records.push({ text: clean, category: LEGACY_CATEGORY, hints: LEGACY_HINTS.slice() });
            lines.push(clean);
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

    // 開新局。status：ready 等第一題、answering 收答案中、grouping 答案公開、主持人調整分組、
    // scored 這題已計分、finished 結束。answers 的 key 是座位 index 字串。
    function createGame(settings, rng) {
        void rng;
        const players = settings.players.map(cleanName);
        return {
            players,
            rounds: settings.rounds,
            phoneMode: settings.phoneMode === true,
            pool: buildPool(settings.categories),
            used: Array.isArray(settings.used) ? settings.used.slice() : [],
            asked: [],
            round: 0,
            status: "ready",
            question: null,
            answers: {},
            groups: [],
            points: null,
            scores: players.map(() => 0),
            history: []
        };
    }

    function isLastRound(game) {
        return game.round >= game.rounds;
    }

    // 給手機看的題目：不含 hints。
    function publicQuestion(question) {
        if (!question) {
            return null;
        }
        return { id: question.id, text: question.text, category: question.category, categoryName: categoryName(question.category) };
    }

    // 出下一題：ready 或 scored 時才能出；最後一題計分後再呼叫就結束這局。抽不到題目時不變。
    function nextQuestion(game, rng) {
        if (game.status !== "ready" && game.status !== "scored") {
            return game;
        }
        const next = clone(game);
        if (game.status === "scored" && isLastRound(game)) {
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
        next.status = "answering";
        next.answers = {};
        next.groups = [];
        next.points = null;
        return next;
    }

    // 收答案中換一題：同一題號，清掉已送的答案。
    function swapQuestion(game, rng) {
        if (game.status !== "answering") {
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
        next.answers = {};
        return next;
    }

    function validSeat(game, seat) {
        return Number.isInteger(seat) && seat >= 0 && seat < game.players.length;
    }

    // 送答案（手機與主持人代打都用這個）：收答案中、座位合法、答案合格才收；同一人再送會蓋掉。
    function submit(game, seat, value) {
        const answer = cleanInput(value);
        if (game.status !== "answering" || !validSeat(game, seat) || answer === null) {
            return game;
        }
        const next = clone(game);
        next.answers[String(seat)] = answer;
        return next;
    }

    // 主持人清掉某人的答案。
    function withdraw(game, seat) {
        if (game.status !== "answering" || !validSeat(game, seat) || !(String(seat) in game.answers)) {
            return game;
        }
        const next = clone(game);
        delete next.answers[String(seat)];
        return next;
    }

    function submittedSeats(game) {
        return game.players.map((_, seat) => String(seat) in game.answers);
    }

    // 依標準寫法分組。answers：{ 座位字串: 答案 }。回傳 [{ key, label, members: [{ seat, text }] }]：
    // key 是標準寫法、label 是組裡第一個人（座位最小）的原文；組依人數多到少、同人數依最小座位排。
    function groupAnswers(answers) {
        const map = new Map();
        const seats = Object.keys(answers && typeof answers === "object" ? answers : {})
            .map(Number)
            .filter((seat) => Number.isInteger(seat) && seat >= 0)
            .sort((a, b) => a - b);
        for (const seat of seats) {
            const text = answers[String(seat)];
            const key = normalizeAnswer(text);
            if (!key) {
                continue;
            }
            if (!map.has(key)) {
                map.set(key, { key, label: text, members: [] });
            }
            map.get(key).members.push({ seat, text });
        }
        return sortGroups(Array.from(map.values()));
    }

    function sortGroups(groups) {
        return groups.slice().sort((a, b) => b.members.length - a.members.length || a.members[0].seat - b.members[0].seat);
    }

    function copyGroups(groups) {
        return (Array.isArray(groups) ? groups : []).map((group) => ({ key: group.key, label: group.label, members: group.members.map((m) => ({ seat: m.seat, text: m.text })) }));
    }

    // 主持人合併：把 fromKey 那組整組併進 toKey（沿用 toKey 的 label）。key 不存在或相同時原樣回傳複本。
    function mergeGroups(groups, fromKey, toKey) {
        const list = copyGroups(groups);
        const from = list.find((group) => group.key === fromKey);
        const to = list.find((group) => group.key === toKey);
        if (!from || !to || from === to) {
            return list;
        }
        to.members = to.members.concat(from.members).sort((a, b) => a.seat - b.seat);
        return sortGroups(list.filter((group) => group !== from));
    }

    // 主持人拆組：把某人從原本的組拆出來自成一組（key 是「split-座位」，不會和標準寫法撞到）。
    // 本來就一個人一組時不變。
    function splitOut(groups, seat) {
        const list = copyGroups(groups);
        const group = list.find((item) => item.members.some((m) => m.seat === seat));
        if (!group || group.members.length < 2) {
            return list;
        }
        const member = group.members.find((m) => m.seat === seat);
        group.members = group.members.filter((m) => m.seat !== seat);
        if (group.label === member.text && !group.members.some((m) => m.text === member.text)) {
            group.label = group.members[0].text;
        }
        list.push({ key: `split-${seat}`, label: member.text, members: [member] });
        return sortGroups(list);
    }

    // 計分：每人得分＝同組其他人數。回傳 { 座位字串: 分數 }，只含有答案的人。
    function score(groups) {
        const result = {};
        for (const group of Array.isArray(groups) ? groups : []) {
            for (const member of group.members) {
                result[String(member.seat)] = group.members.length - 1;
            }
        }
        return result;
    }

    // 收答案結束：公開答案並自動分組，進入 grouping 讓主持人調整。
    function closeAnswers(game) {
        if (game.status !== "answering") {
            return game;
        }
        const next = clone(game);
        next.status = "grouping";
        next.groups = groupAnswers(next.answers);
        return next;
    }

    // grouping 時合併／拆組（包裝 mergeGroups／splitOut）。
    function merge(game, fromKey, toKey) {
        if (game.status !== "grouping") {
            return game;
        }
        return { ...clone(game), groups: mergeGroups(game.groups, fromKey, toKey) };
    }

    function split(game, seat) {
        if (game.status !== "grouping") {
            return game;
        }
        return { ...clone(game), groups: splitOut(game.groups, seat) };
    }

    // 回到自動分組（主持人調亂了時用）。
    function resetGroups(game) {
        if (game.status !== "grouping") {
            return game;
        }
        return { ...clone(game), groups: groupAnswers(game.answers) };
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

    // 計分並記錄這題：grouping 時才有作用。points 是每人這題得分的陣列（沒送答案 0 分）。
    function applyRound(game) {
        if (game.status !== "grouping") {
            return game;
        }
        const next = clone(game);
        const gained = score(next.groups);
        next.points = next.players.map((_, seat) => gained[String(seat)] || 0);
        next.points.forEach((value, seat) => {
            next.scores[seat] += value;
        });
        next.status = "scored";
        next.history.push({ round: next.round, id: next.question.id, text: next.question.text, groups: copyGroups(next.groups), points: next.points.slice() });
        return next;
    }

    // 提早結束：還沒計分的那題不算。
    function finish(game) {
        if (game.status === "finished") {
            return game;
        }
        const next = clone(game);
        next.status = "finished";
        next.answers = {};
        next.groups = [];
        return next;
    }

    // 結算：排名＋每人「和別人一樣」的題數；最有默契的一對（同組次數最多，同數取座位較前的一對，0 次時 null）。
    function summary(game) {
        const matched = game.players.map(() => 0);
        const pairCount = new Map();
        for (const entry of game.history) {
            for (const group of entry.groups) {
                const seats = group.members.map((m) => m.seat).sort((a, b) => a - b);
                if (seats.length > 1) {
                    seats.forEach((seat) => {
                        matched[seat] += 1;
                    });
                }
                for (let i = 0; i < seats.length; i += 1) {
                    for (let j = i + 1; j < seats.length; j += 1) {
                        const key = `${seats[i]}-${seats[j]}`;
                        pairCount.set(key, (pairCount.get(key) || 0) + 1);
                    }
                }
            }
        }
        let bestPair = null;
        for (const [key, count] of pairCount) {
            const [a, b] = key.split("-").map(Number);
            if (!bestPair || count > bestPair.count || (count === bestPair.count && (a < bestPair.seats[0] || (a === bestPair.seats[0] && b < bestPair.seats[1])))) {
                bestPair = { seats: [a, b], names: [game.players[a], game.players[b]], count };
            }
        }
        return {
            standings: standings(game).map((item) => ({ ...item, matched: matched[item.seat] })),
            bestPair
        };
    }

    function qidOf(game) {
        return game.question ? `${game.round}-${game.question.id}` : `${game.status}-${game.round}`;
    }

    // 所有手機都看得到的資料。收答案中只放題目與誰送了，不放任何人的答案與 hints；
    // 答案收齊（grouping）之後才公開分組。
    function publicView(game) {
        const view = {
            phase: game.status,
            qid: qidOf(game),
            accepting: game.status === "answering",
            round: game.round,
            rounds: game.rounds,
            players: game.players.slice(),
            question: publicQuestion(game.question),
            submitted: submittedSeats(game),
            scores: game.scores.slice()
        };
        if (game.status === "grouping" || game.status === "scored") {
            view.groups = copyGroups(game.groups);
        }
        if (game.status === "scored" && game.points) {
            view.points = game.points.slice();
        }
        if (game.status === "finished") {
            view.standings = standings(game);
        }
        return view;
    }

    // 每個座位只拿到自己的答案：key 是座位 index 字串，只有送過的人才有。
    function privateFor(game) {
        const result = {};
        for (const key of Object.keys(game.answers)) {
            result[key] = { answer: game.answers[key] };
        }
        return result;
    }

    return {
        CATEGORIES,
        LEGACY_CATEGORY,
        LEGACY_HINTS,
        QUESTIONS,
        MIN_ANSWER,
        MAX_ANSWER,
        MAX_QUESTION,
        MAX_NAME_LENGTH,
        MIN_PLAYERS,
        MAX_PLAYERS,
        ROUND_OPTIONS,
        DEFAULT_ROUNDS,
        MAX_USED,
        categoryName,
        normalizeAnswer,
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
        groupAnswers,
        mergeGroups,
        splitOut,
        score,
        closeAnswers,
        merge,
        split,
        resetGroups,
        rankScores,
        standings,
        applyRound,
        finish,
        summary,
        qidOf,
        publicView,
        privateFor
    };
});
