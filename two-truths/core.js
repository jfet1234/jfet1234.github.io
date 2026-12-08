/*
 * 兩真一假：純計算（設定檢查、每個人寫三件事、出題順序、投票、揭曉計分、多輪、手機公開／私密資料）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.TruthsCore = factory((root.HubBanks || {})["two-truths"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.prompts)) {
        throw new Error("兩真一假：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const STATEMENT_COUNT = 3;
    const MIN_STATEMENT = 2;
    const MAX_STATEMENT = 40;
    const MIN_ROUNDS = 1;
    const MAX_ROUNDS = 2;
    const MIN_READY = 2;
    const ORDERS = ["seat", "random"];
    const LETTERS = ["A", "B", "C"];
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];

    // phase：writing 大家寫三件事、voting 輪到某人出題（投票中）、revealed 這題揭曉、finished 全部結束。
    const PHASES = ["writing", "voting", "revealed", "finished"];

    // 靈感題庫：從 bank.js 來，每筆 { id, text }（id 是 p＋兩位數序號）；手機可以抽來參考，不用照著寫。
    // PROMPTS 只放文字，畫面與手機照舊用文字；要知道是哪一筆（「這題有問題」跳到題庫管理）用 promptId。
    const PROMPTS = bank.prompts.map((item) => item.text);
    const PROMPT_IDS = new Map(bank.prompts.map((item) => [item.text, item.id]));

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 玩家名單：去頭尾空白、最多 10 字；空白與重複名字拿掉，最多 12 人。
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

    function intIn(value, min, max) {
        return Number.isInteger(value) && value >= min && value <= max;
    }

    function createSettings() {
        return {
            players: DEFAULT_NAMES.slice(),
            order: "seat",
            rounds: 1
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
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
        if (ORDERS.includes(raw.order)) {
            settings.order = raw.order;
        }
        if (intIn(raw.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
            settings.rounds = raw.rounds;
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
        if (!ORDERS.includes(settings.order)) {
            problems.push("出題順序要選「座位順序」或「隨機」");
        }
        if (!intIn(settings.rounds, MIN_ROUNDS, MAX_ROUNDS)) {
            problems.push(`輪數要是 ${MIN_ROUNDS}～${MAX_ROUNDS} 輪`);
        }
        return problems;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // 開新局：每個座位一格 entries（null 表示還沒寫），分數都從 0 開始。
    function createGame(settings) {
        const players = settings.players.slice();
        return {
            players,
            order: ORDERS.includes(settings.order) ? settings.order : "seat",
            rounds: intIn(settings.rounds, MIN_ROUNDS, MAX_ROUNDS) ? settings.rounds : 1,
            round: 1,
            phase: "writing",
            entries: players.map(() => null),
            scores: players.map(() => 0),
            queue: [],
            turn: -1,
            votes: {},
            lastReveal: null,
            history: []
        };
    }

    // 一句話：去頭尾空白、連續空白變一個；長度用字元數算（emoji 算一個字）。
    function cleanStatement(value) {
        if (typeof value !== "string") {
            return "";
        }
        const text = value.trim().replace(/\s+/g, " ");
        const length = Array.from(text).length;
        return length >= MIN_STATEMENT && length <= MAX_STATEMENT ? text : "";
    }

    // 手機（或主持人代打）送來的三件事：{ statements: [三句], falseIndex: 0～2 }。
    // 任何一句不合格、三句有重複、falseIndex 不對，就整筆丟掉（回傳 null）。
    function cleanStatements(raw) {
        if (!raw || typeof raw !== "object" || !Array.isArray(raw.statements) || raw.statements.length !== STATEMENT_COUNT) {
            return null;
        }
        const statements = raw.statements.map(cleanStatement);
        if (statements.some((text) => !text) || new Set(statements).size !== STATEMENT_COUNT) {
            return null;
        }
        if (!intIn(raw.falseIndex, 0, STATEMENT_COUNT - 1)) {
            return null;
        }
        return { statements, falseIndex: raw.falseIndex };
    }

    // 給輸入畫面（手機、主持人代打）看的問題清單：cleanStatements 只回答「收不收」，這裡說明為什麼不收。
    // texts 是三句原文，falseIndex 是選的假話（還沒選就是 null）；沒有問題時是空陣列。
    function statementProblems(texts, falseIndex) {
        const problems = [];
        const list = Array.isArray(texts) ? texts : [];
        const cleaned = LETTERS.map((letter, index) => {
            const raw = typeof list[index] === "string" ? list[index].trim().replace(/\s+/g, " ") : "";
            const length = Array.from(raw).length;
            if (!length) {
                problems.push(`${letter} 還沒寫`);
            } else if (length < MIN_STATEMENT) {
                problems.push(`${letter} 至少 ${MIN_STATEMENT} 個字`);
            } else if (length > MAX_STATEMENT) {
                problems.push(`${letter} 最多 ${MAX_STATEMENT} 個字`);
            }
            return raw;
        });
        const filled = cleaned.filter(Boolean);
        if (new Set(filled).size !== filled.length) {
            problems.push("三件事不能一模一樣");
        }
        if (!intIn(falseIndex, 0, STATEMENT_COUNT - 1)) {
            problems.push("選一件「這件是假的」");
        }
        return problems;
    }

    function validSeat(game, seat) {
        return intIn(seat, 0, game.players.length - 1);
    }

    // 寫好（或修改）三件事：只有準備階段可以寫；壞資料不改變狀態（回傳原本的 game）。
    function submitStatements(game, seat, raw) {
        if (game.phase !== "writing" || !validSeat(game, seat)) {
            return game;
        }
        const entry = cleanStatements(raw);
        if (!entry) {
            return game;
        }
        const next = clone(game);
        next.entries[seat] = entry;
        return next;
    }

    // 收回自己寫的（例如想整個重寫）：準備階段才可以。
    function clearStatements(game, seat) {
        if (game.phase !== "writing" || !validSeat(game, seat) || !game.entries[seat]) {
            return game;
        }
        const next = clone(game);
        next.entries[seat] = null;
        return next;
    }

    // 誰已經寫好：主持人畫面只看得到這個，看不到內容。
    function readyList(game) {
        return game.players.map((name, seat) => ({ seat, name, ready: Boolean(game.entries[seat]) }));
    }

    function readyCount(game) {
        return game.entries.filter(Boolean).length;
    }

    function canStart(game) {
        return game.phase === "writing" && readyCount(game) >= MIN_READY;
    }

    function shuffle(list, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const result = list.slice();
        for (let i = result.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rand() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    function currentAuthor(game) {
        return game.turn >= 0 && game.turn < game.queue.length ? game.queue[game.turn] : -1;
    }

    // 開始出題：準備階段、至少 2 人寫好才可以。只有寫好的人會出題，順序看 order。
    // 開始後沒寫的人這一輪就不出題（但可以投票）。
    function startTurn(game, rng) {
        if (!canStart(game)) {
            return game;
        }
        const next = clone(game);
        const ready = next.players.map((_, seat) => seat).filter((seat) => next.entries[seat]);
        next.queue = next.order === "random" ? shuffle(ready, rng) : ready;
        next.turn = 0;
        next.votes = {};
        next.lastReveal = null;
        next.phase = "voting";
        return next;
    }

    // 手機送來的票：數字 0～2，或 { choice: 0～2 }；其他一律丟掉（回傳 null）。
    function cleanVote(raw) {
        const value = raw && typeof raw === "object" ? raw.choice : raw;
        return intIn(value, 0, STATEMENT_COUNT - 1) ? value : null;
    }

    // 投票（揭曉前可以改票）：出題者本人不能投；壞資料不改變狀態。
    function vote(game, seat, raw) {
        const choice = cleanVote(raw);
        if (game.phase !== "voting" || !validSeat(game, seat) || seat === currentAuthor(game) || choice === null) {
            return game;
        }
        const next = clone(game);
        next.votes[String(seat)] = choice;
        return next;
    }

    // 還有誰可以投、誰已經投了（主持人看進度用，不含投哪個）。
    function voteStatus(game) {
        const author = currentAuthor(game);
        return game.players
            .map((name, seat) => ({ seat, name, voted: Object.prototype.hasOwnProperty.call(game.votes, String(seat)) }))
            .filter((item) => item.seat !== author);
    }

    // 揭曉（只計算，不改狀態）：投中的人 +1；出題者每騙到一個（投了但沒投中）+1；沒投不算。
    // votes 是 { 座位: 選項 }，correct／fooled 是座位清單（照座位排序），points 是每個座位這題得的分數。
    function reveal(game) {
        const author = currentAuthor(game);
        if (author < 0) {
            return null;
        }
        const falseIndex = game.entries[author].falseIndex;
        const votes = {};
        const correct = [];
        const fooled = [];
        const seats = Object.keys(game.votes).map(Number).sort((a, b) => a - b);
        for (const seat of seats) {
            const choice = game.votes[String(seat)];
            votes[String(seat)] = choice;
            if (choice === falseIndex) {
                correct.push(seat);
            } else {
                fooled.push(seat);
            }
        }
        const points = game.players.map(() => 0);
        for (const seat of correct) {
            points[seat] += 1;
        }
        points[author] += fooled.length;
        return {
            author,
            statements: game.entries[author].statements.slice(),
            falseIndex,
            votes,
            correct,
            fooled,
            points
        };
    }

    // 套用揭曉結果：加分、記一筆 history，phase 變 revealed。
    function applyReveal(game) {
        if (game.phase !== "voting") {
            return game;
        }
        const result = reveal(game);
        const next = clone(game);
        next.scores = next.scores.map((score, seat) => score + result.points[seat]);
        next.lastReveal = result;
        next.history.push({ round: next.round, ...clone(result) });
        next.phase = "revealed";
        return next;
    }

    // 下一題：還有人沒出題就換下一位；這輪出完了，還有下一輪就回到準備階段（大家重寫），否則結束。
    function nextTurn(game) {
        if (game.phase !== "revealed") {
            return game;
        }
        const next = clone(game);
        next.votes = {};
        if (next.turn + 1 < next.queue.length) {
            next.turn += 1;
            next.lastReveal = null;
            next.phase = "voting";
            return next;
        }
        if (next.round < next.rounds) {
            next.round += 1;
            next.entries = next.players.map(() => null);
            next.queue = [];
            next.turn = -1;
            next.lastReveal = null;
            next.phase = "writing";
            return next;
        }
        next.phase = "finished";
        return next;
    }

    // 排名：分數高的在前，同分同名次（1、1、3）；同分照座位順序。
    function standings(game) {
        const list = game.players
            .map((name, seat) => ({ seat, name, score: game.scores[seat] }))
            .sort((a, b) => b.score - a.score || a.seat - b.seat);
        let rank = 0;
        return list.map((item, index) => {
            if (index === 0 || item.score !== list[index - 1].score) {
                rank = index + 1;
            }
            return { ...item, rank };
        });
    }

    // 所有手機看得到的資料：準備階段只放誰寫好了；投票中放出題者的三件事（不放答案）與誰投了（不放投哪個）；
    // 揭曉後才放答案與每個人的票。
    function publicView(game) {
        const view = {
            phase: game.phase,
            round: game.round,
            rounds: game.rounds,
            players: game.players.slice(),
            scores: game.scores.slice(),
            ready: readyList(game).map((item) => item.ready),
            turn: game.turn,
            turns: game.queue.length,
            current: null,
            voted: [],
            result: null
        };
        const author = currentAuthor(game);
        if ((game.phase === "voting" || game.phase === "revealed") && author >= 0) {
            view.current = {
                author,
                name: game.players[author],
                statements: game.entries[author].statements.map((text, index) => ({ letter: LETTERS[index], text }))
            };
            view.voted = voteStatus(game).filter((item) => item.voted).map((item) => item.seat);
        }
        if (game.phase === "revealed" && game.lastReveal) {
            view.result = clone(game.lastReveal);
        }
        if (game.phase === "finished") {
            view.standings = standings(game);
        }
        return view;
    }

    // 只給某個座位的資料：自己寫的三件事（用來在手機上修改）、自己投的票、是不是輪到自己出題。
    function privateFor(game, seat) {
        if (!validSeat(game, seat)) {
            return null;
        }
        const entry = game.entries[seat];
        const key = String(seat);
        return {
            seat,
            name: game.players[seat],
            statements: entry ? entry.statements.slice() : null,
            falseIndex: entry ? entry.falseIndex : null,
            ready: Boolean(entry),
            canEdit: game.phase === "writing",
            isAuthor: game.phase === "voting" && currentAuthor(game) === seat,
            myVote: Object.prototype.hasOwnProperty.call(game.votes, key) ? game.votes[key] : null
        };
    }

    // 一次給所有座位的私密資料（主畫面 push 用的 private 物件）。
    function privateAll(game) {
        const result = {};
        game.players.forEach((_, seat) => {
            result[String(seat)] = privateFor(game, seat);
        });
        return result;
    }

    // 抽一句靈感題（可以指定不要跟上一句一樣）。
    function randomPrompt(rng, avoid) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const list = PROMPTS.length > 1 && avoid ? PROMPTS.filter((text) => text !== avoid) : PROMPTS;
        return list[Math.floor(rand() * list.length)];
    }

    function prompts() {
        return PROMPTS.slice();
    }

    // 靈感題文字在 bank.js 的 id；不是題庫裡的文字回傳空字串。
    function promptId(text) {
        return PROMPT_IDS.get(text) || "";
    }

    return {
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        STATEMENT_COUNT,
        MIN_STATEMENT,
        MAX_STATEMENT,
        MIN_ROUNDS,
        MAX_ROUNDS,
        MIN_READY,
        ORDERS,
        LETTERS,
        PHASES,
        PROMPTS,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        createGame,
        cleanStatement,
        cleanStatements,
        statementProblems,
        submitStatements,
        clearStatements,
        readyList,
        readyCount,
        canStart,
        currentAuthor,
        startTurn,
        cleanVote,
        vote,
        voteStatus,
        reveal,
        applyReveal,
        nextTurn,
        standings,
        publicView,
        privateFor,
        privateAll,
        randomPrompt,
        prompts,
        promptId
    };
});
