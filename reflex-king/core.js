/*
 * 一秒反應王：題庫與純計算（設定檢查、出題、手機搶按計分與排名、現場模式扣心與出局、結算）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.ReflexCore = factory((root.HubBanks || {})["reflex-king"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.live)) {
        throw new Error("一秒反應王：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const MODES = [
        { id: "phone", name: "手機搶按" },
        { id: "live", name: "現場動作" }
    ];

    // 手機搶按的題型。
    const TYPES = [
        { id: "go", name: "綠燈才按" },
        { id: "color", name: "看字的顏色" },
        { id: "bigger", name: "比大小" },
        { id: "arrow", name: "反方向" },
        { id: "odd", name: "找不同" },
        { id: "count", name: "數一數" },
        { id: "math", name: "算式對不對" }
    ];
    // 第一版只有前三種題型；舊存檔三種全勾時視為「全選」，自動帶入新題型。
    const OLD_TYPES = ["go", "color", "bigger"];

    // 綠燈題的燈號與機率：green 要按；red 紅燈、fake 假綠燈（藍綠色）都不能按。
    const LIGHTS = [
        { id: "green", name: "綠燈", weight: 0.55 },
        { id: "red", name: "紅燈", weight: 0.25 },
        { id: "fake", name: "假綠燈", weight: 0.2 }
    ];
    // 綠燈裡有這個比例「閃一下就滅」，滅了還是要按。
    const FLASH_CHANCE = 0.3;
    // 比大小：有這個比例把錯的那個數字畫得特別大。
    const LOUD_CHANCE = 0.5;

    // 反方向題：畫面上的箭頭與要按的反方向。
    const ARROWS = [
        { id: "up", mark: "↑", opposite: "down" },
        { id: "down", mark: "↓", opposite: "up" },
        { id: "left", mark: "←", opposite: "right" },
        { id: "right", mark: "→", opposite: "left" }
    ];

    // 找不同：九宮格裡八格一樣、一格是長得很像的另一個。
    const ODD_PAIRS = [
        ["😀", "😃"], ["🍎", "🍅"], ["🐶", "🐺"], ["⭐", "🌟"], ["🌕", "🌝"], ["🍊", "🍑"],
        ["🚗", "🚙"], ["🐻", "🐨"], ["🐱", "🐯"], ["🍪", "🍩"], ["🌻", "🌼"], ["⚽", "🏀"],
        ["🐸", "🐢"], ["🎈", "🎀"], ["🍋", "🍌"], ["🐧", "🐦"]
    ];
    const ODD_CELLS = 9;

    // 數一數：點的數量範圍（也是手機上的按鈕）。
    const COUNT_MIN = 3;
    const COUNT_MAX = 7;

    // 算式題：一半是對的；錯的答案差這些數。
    const MATH_OFFSETS = [-10, -2, -1, 1, 2, 10];

    // 顏色題的四個顏色：word 是畫面上的字，id 同時是答案與按鈕代號。
    const COLORS = [
        { id: "red", word: "紅" },
        { id: "blue", word: "藍" },
        { id: "green", word: "綠" },
        { id: "yellow", word: "黃" }
    ];

    // 現場指令：從 bank.js 來，每筆 { id, text, kind }；kind 是 action 動作類、speak 說話類。
    // 每句 14 字以內，不碰別人身體、不做危險動作。id 是「種類-兩位數序號」（例 action-01）。
    const LIVE = bank.live.map((item) => ({ id: item.id, text: item.text, kind: item.kind }));
    const LIVE_KINDS = [
        { id: "action", name: "動作" },
        { id: "speak", name: "說話" }
    ];
    // 老師說：開啟時有這個比例指令前面加「老師說：」（要做），其他是陷阱（不准動）。
    const SIMON_CHANCE = 0.7;
    const SIMON_PREFIX = "老師說：";

    // 手機搶按：第 1～4 名的分數，第 5 名以後答對的分數，紅燈按下去的扣分。
    const RANK_POINTS = [100, 80, 60, 40];
    const LATE_POINTS = 20;
    const RED_PENALTY = -50;

    const QUESTIONS = [5, 10, 15];
    const DEFAULT_QUESTIONS = 10;
    const MIN_HEARTS = 1;
    const MAX_HEARTS = 5;
    const DEFAULT_HEARTS = 3;
    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const DEFAULT_DELAY_MIN = 1000;
    const DEFAULT_DELAY_MAX = 4000;
    // delay 的合法範圍（normalize 用）。
    const DELAY_FLOOR = 300;
    const DELAY_CEIL = 10000;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬", "阿傑", "雅婷"];

    function modeName(id) {
        const item = MODES.find((mode) => mode.id === id);
        return item ? item.name : "";
    }

    function typeName(id) {
        const item = TYPES.find((type) => type.id === id);
        return item ? item.name : "";
    }

    function colorWord(id) {
        const item = COLORS.find((color) => color.id === id);
        return item ? item.word : "";
    }

    function lightName(id) {
        const item = LIGHTS.find((light) => light.id === id);
        return item ? item.name : "";
    }

    // 現場指令畫面上的字：老師說題前面加「老師說：」。
    function liveText(display) {
        return display.simon ? `${SIMON_PREFIX}${display.text}` : display.text;
    }

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 玩家名單：去空白、去重複（重複的加編號）；空的名字自動補「玩家 N」，最多 12 人。
    function cleanPlayers(names) {
        const list = [];
        const seen = new Set();
        for (const raw of Array.isArray(names) ? names : []) {
            const base = cleanName(raw) || `玩家 ${list.length + 1}`;
            let name = base;
            let suffix = 2;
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

    function intIn(value, min, max) {
        return Number.isInteger(value) && value >= min && value <= max;
    }

    function createSettings() {
        return {
            mode: "phone",
            types: TYPES.map((type) => type.id),
            questions: DEFAULT_QUESTIONS,
            hearts: DEFAULT_HEARTS,
            simon: true,
            players: DEFAULT_NAMES.slice(),
            delayMin: DEFAULT_DELAY_MIN,
            delayMax: DEFAULT_DELAY_MAX
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (MODES.some((mode) => mode.id === raw.mode)) {
            settings.mode = raw.mode;
        }
        if (Array.isArray(raw.types)) {
            const known = new Set(TYPES.map((type) => type.id));
            const types = raw.types.filter((id, index, list) => known.has(id) && list.indexOf(id) === index);
            const allOld = types.length === OLD_TYPES.length && OLD_TYPES.every((id) => types.includes(id));
            if (allOld) {
                settings.types = TYPES.map((type) => type.id);
            } else if (types.length) {
                settings.types = types;
            }
        }
        if (QUESTIONS.includes(raw.questions)) {
            settings.questions = raw.questions;
        }
        if (intIn(raw.hearts, MIN_HEARTS, MAX_HEARTS)) {
            settings.hearts = raw.hearts;
        }
        if (typeof raw.simon === "boolean") {
            settings.simon = raw.simon;
        }
        if (Array.isArray(raw.players)) {
            const players = cleanPlayers(raw.players.filter((name) => typeof name === "string"));
            if (players.length >= MIN_PLAYERS) {
                settings.players = players;
            }
        }
        // 兩個 delay 要一起合法（範圍內且 min ≤ max）才採用，避免只改一邊變成 min > max。
        if (intIn(raw.delayMin, DELAY_FLOOR, DELAY_CEIL) && intIn(raw.delayMax, DELAY_FLOOR, DELAY_CEIL) && raw.delayMin <= raw.delayMax) {
            settings.delayMin = raw.delayMin;
            settings.delayMax = raw.delayMax;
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
        if (settings.mode === "phone" && !settings.types.length) {
            problems.push("至少選一種題型");
        }
        return problems;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function randInt(rng, min, max) {
        const rand = typeof rng === "function" ? rng : Math.random;
        return min + Math.min(max - min, Math.floor(rand() * (max - min + 1)));
    }

    function pick(list, rng) {
        return list[randInt(rng, 0, list.length - 1)];
    }

    function chance(rng, p) {
        const rand = typeof rng === "function" ? rng : Math.random;
        return rand() < p;
    }

    // 依 weight 抽一個。
    function pickWeighted(list, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const total = list.reduce((sum, item) => sum + item.weight, 0);
        let roll = rand() * total;
        for (const item of list) {
            roll -= item.weight;
            if (roll < 0) {
                return item;
            }
        }
        return list[list.length - 1];
    }

    // 從 0～size-1 不重複抽 count 個。
    function sample(size, count, rng) {
        const pool = Array.from({ length: size }, (_, index) => index);
        const out = [];
        while (out.length < count && pool.length) {
            out.push(pool.splice(randInt(rng, 0, pool.length - 1), 1)[0]);
        }
        return out;
    }

    // 開新局。asked 是已結算的題數；status：playing 進行中、finished 結束。
    function createGame(settings, rng) {
        void rng;
        return {
            mode: settings.mode,
            types: settings.types.slice(),
            questions: settings.questions,
            hearts: settings.hearts,
            simon: settings.simon !== false,
            delayMin: settings.delayMin,
            delayMax: settings.delayMax,
            players: settings.players.map((name) => ({ name, score: 0, hearts: settings.hearts, out: false, outAt: 0 })),
            asked: 0,
            log: [],
            status: "playing"
        };
    }

    // 出下一題。answer 只給主畫面判斷，手機端要用 publicTask 拿掉。
    function nextTask(game, rng) {
        const qid = game.asked + 1;
        const delay = randInt(rng, game.delayMin, game.delayMax);
        if (game.mode === "live") {
            // 這局出過的指令先不出；全部出過才重複。
            const said = new Set(game.log.map((entry) => entry.text));
            const fresh = LIVE.filter((item) => !said.has(item.text));
            const item = pick(fresh.length ? fresh : LIVE, rng);
            const display = { text: item.text, kind: item.kind };
            if (game.simon) {
                display.simon = chance(rng, SIMON_CHANCE);
            }
            // bankId：這個指令在 bank.js 的 id（主畫面「這題有問題」用）。
            return { qid, type: "live", delay, display, answer: null, choices: [], bankId: item.id };
        }
        const type = pick(game.types, rng);
        const base = { qid, type, delay };
        if (type === "go") {
            const light = pickWeighted(LIGHTS, rng).id;
            const flash = light === "green" && chance(rng, FLASH_CHANCE);
            return { ...base, display: { light, flash }, answer: light === "green" ? "press" : "hold", choices: [{ id: "press", label: "按！" }] };
        }
        if (type === "color") {
            // 字和顯示的顏色一定不同；rule 是 color 時答案是「顯示的顏色」，word 時是「字的意思」。
            const word = pick(COLORS, rng);
            const color = pick(COLORS.filter((item) => item.id !== word.id), rng);
            const rule = chance(rng, 0.5) ? "color" : "word";
            return {
                ...base,
                display: { word: word.word, color: color.id, rule },
                answer: rule === "color" ? color.id : word.id,
                choices: COLORS.map((item) => ({ id: item.id, label: item.word }))
            };
        }
        if (type === "arrow") {
            const arrow = pick(ARROWS, rng);
            return { ...base, display: { dir: arrow.id }, answer: arrow.opposite, choices: ARROWS.map((item) => ({ id: item.id, label: item.mark })) };
        }
        if (type === "odd") {
            const pair = pick(ODD_PAIRS, rng);
            const flip = chance(rng, 0.5);
            const same = flip ? pair[1] : pair[0];
            const other = flip ? pair[0] : pair[1];
            const odd = randInt(rng, 0, ODD_CELLS - 1);
            const cells = Array.from({ length: ODD_CELLS }, (_, index) => (index === odd ? other : same));
            return { ...base, display: { cells }, answer: String(odd), choices: cells.map((cell, index) => ({ id: String(index), label: cell })) };
        }
        if (type === "count") {
            // 點放在 4×3 的格子裡（各格內稍微偏移），不會重疊；x、y 是 0～100 的百分比。
            const count = randInt(rng, COUNT_MIN, COUNT_MAX);
            const dots = sample(12, count, rng).map((cell) => ({
                x: Math.round(12.5 + (cell % 4) * 25 + randInt(rng, -6, 6)),
                y: Math.round(16.7 + Math.floor(cell / 4) * 33.3 + randInt(rng, -8, 8))
            }));
            const choices = [];
            for (let n = COUNT_MIN; n <= COUNT_MAX; n += 1) {
                choices.push({ id: String(n), label: String(n) });
            }
            return { ...base, display: { dots }, answer: String(count), choices };
        }
        if (type === "math") {
            const op = pick(["+", "−", "×"], rng);
            let a;
            let b;
            let result;
            if (op === "+") {
                a = randInt(rng, 2, 20);
                b = randInt(rng, 2, 20);
                result = a + b;
            } else if (op === "−") {
                a = randInt(rng, 10, 30);
                b = randInt(rng, 1, a - 1);
                result = a - b;
            } else {
                a = randInt(rng, 2, 9);
                b = randInt(rng, 2, 9);
                result = a * b;
            }
            const right = chance(rng, 0.5);
            const offsets = MATH_OFFSETS.filter((offset) => result + offset >= 0);
            const shown = right ? result : result + pick(offsets, rng);
            return {
                ...base,
                display: { a, op, b, shown },
                answer: right ? "yes" : "no",
                choices: [{ id: "yes", label: "對" }, { id: "no", label: "錯" }]
            };
        }
        // 比大小：rule 是 big 點比較大的、small 點比較小的；loud 是畫得特別大的那一邊（一定是錯的那邊）。
        const left = randInt(rng, 1, 99);
        let right = randInt(rng, 1, 98);
        if (right >= left) {
            right += 1;
        }
        const rule = chance(rng, 0.5) ? "big" : "small";
        const bigSide = left > right ? "left" : "right";
        const answer = rule === "big" ? bigSide : (bigSide === "left" ? "right" : "left");
        const loud = chance(rng, LOUD_CHANCE) ? (answer === "left" ? "right" : "left") : null;
        return {
            ...base,
            type: "bigger",
            display: { left, right, rule, loud },
            answer,
            choices: [{ id: "left", label: "左邊" }, { id: "right", label: "右邊" }]
        };
    }

    // 給手機用的題目：拿掉答案。
    function publicTask(task) {
        const copy = clone(task);
        delete copy.answer;
        return copy;
    }

    function pointsForRank(rank) {
        return rank <= RANK_POINTS.length ? RANK_POINTS[rank - 1] : LATE_POINTS;
    }

    // 計分：inputs 是 [{ seat, value, ms, early }]，沒按的人沒有 input；同一人只算第一筆。
    // 傳 players（人數）時，沒按的人也會列出（none，紅燈題是 held）。
    // 答對的人依毫秒排名，同毫秒同名次；第 1～4 名 100／80／60／40，之後 20。
    // 按錯、太早按 0 分；紅燈、假綠燈按了 −50、沒按 0 分。
    function scoreTask(task, inputs, players) {
        const bySeat = new Map();
        for (const input of Array.isArray(inputs) ? inputs : []) {
            if (!input || !Number.isInteger(input.seat) || input.seat < 0 || bySeat.has(input.seat)) {
                continue;
            }
            if (Number.isInteger(players) && input.seat >= players) {
                continue;
            }
            bySeat.set(input.seat, input);
        }
        const seats = Number.isInteger(players)
            ? Array.from({ length: players }, (_, index) => index)
            : Array.from(bySeat.keys()).sort((a, b) => a - b);
        const redLight = task.type === "go" && task.answer === "hold";
        const results = seats.map((seat) => {
            const input = bySeat.get(seat);
            const ms = input && Number.isFinite(input.ms) ? Math.max(0, Math.round(input.ms)) : null;
            const result = { seat, status: "none", ms, rank: null, points: 0 };
            if (task.type === "live") {
                return result;
            }
            if (!input) {
                result.status = redLight ? "held" : "none";
            } else if (input.early) {
                result.status = "early";
            } else if (redLight) {
                result.status = "wrong";
                result.points = RED_PENALTY;
            } else if ((task.type === "go" || input.value === task.answer) && ms !== null) {
                result.status = "correct";
            } else {
                result.status = "wrong";
            }
            return result;
        });
        const ranked = results.filter((item) => item.status === "correct").sort((a, b) => a.ms - b.ms);
        ranked.forEach((item, index) => {
            item.rank = index > 0 && ranked[index - 1].ms === item.ms ? ranked[index - 1].rank : index + 1;
            item.points = pointsForRank(item.rank);
        });
        return results;
    }

    function alive(game) {
        return game.players.map((player, index) => (player.out ? -1 : index)).filter((index) => index >= 0);
    }

    // 結束條件：題數用完；現場模式剩一人（或沒人）也結束。
    function isOver(game) {
        if (game.asked >= game.questions) {
            return true;
        }
        return game.mode === "live" && alive(game).length <= 1;
    }

    // 結算一題：加分、記錄，題數 +1。現場模式在主持人扣完心後呼叫（results 給空陣列）。
    // 傳 task 時記下題型與指令，現場模式用來避免同一局重複出同一句。
    function applyScores(game, results, task) {
        if (game.status === "finished") {
            return game;
        }
        const next = clone(game);
        const list = Array.isArray(results) ? results : [];
        for (const item of list) {
            const player = next.players[item.seat];
            if (player && Number.isFinite(item.points)) {
                player.score += item.points;
            }
        }
        next.asked += 1;
        next.log.push({
            qid: task ? task.qid : next.asked,
            type: task ? task.type : "",
            text: task && task.display && task.display.text ? task.display.text : "",
            results: clone(list)
        });
        if (isOver(next)) {
            next.status = "finished";
        }
        return next;
    }

    // 現場模式：主持人點最慢或做錯的人扣一顆心；心沒了出局，剩一人時結束。
    function loseHeart(game, index) {
        const player = game.players[index];
        if (game.status === "finished" || !player || player.out) {
            return game;
        }
        const next = clone(game);
        const target = next.players[index];
        target.hearts -= 1;
        if (target.hearts <= 0) {
            target.hearts = 0;
            target.out = true;
            target.outAt = next.asked + 1;
        }
        if (alive(next).length <= 1) {
            next.status = "finished";
        }
        return next;
    }

    // 每人答對次數與最快毫秒。
    function playerStats(game, seat) {
        let correct = 0;
        let best = null;
        for (const entry of game.log) {
            for (const item of entry.results) {
                if (item.seat === seat && item.status === "correct") {
                    correct += 1;
                    if (best === null || item.ms < best) {
                        best = item.ms;
                    }
                }
            }
        }
        return { correct, best };
    }

    // 排名：手機模式看總分；現場模式看剩幾顆心，出局的人越晚出局越前面。同分同名次。
    function standings(game) {
        const live = game.mode === "live";
        const key = (player) => (live ? [player.hearts, player.out ? player.outAt : Infinity] : [player.score]);
        const rows = game.players.map((player, seat) => ({
            seat,
            name: player.name,
            score: player.score,
            hearts: player.hearts,
            out: player.out,
            ...playerStats(game, seat)
        }));
        const compare = (a, b) => {
            const ka = key(game.players[a.seat]);
            const kb = key(game.players[b.seat]);
            for (let i = 0; i < ka.length; i += 1) {
                if (ka[i] !== kb[i]) {
                    return kb[i] > ka[i] ? 1 : -1;
                }
            }
            return 0;
        };
        rows.sort((a, b) => compare(a, b) || a.seat - b.seat);
        rows.forEach((row, index) => {
            row.rank = index > 0 && compare(rows[index - 1], row) === 0 ? rows[index - 1].rank : index + 1;
        });
        return rows;
    }

    // 整局最快的一次答對（同毫秒取先出現的）；沒人答對時是 null。
    function fastest(game) {
        let best = null;
        for (const entry of game.log) {
            for (const item of entry.results) {
                if (item.status === "correct" && (!best || item.ms < best.ms)) {
                    best = { seat: item.seat, ms: item.ms, qid: entry.qid };
                }
            }
        }
        return best;
    }

    return {
        MODES,
        TYPES,
        COLORS,
        LIVE,
        LIVE_KINDS,
        RANK_POINTS,
        LATE_POINTS,
        RED_PENALTY,
        LIGHTS,
        FLASH_CHANCE,
        ARROWS,
        ODD_PAIRS,
        COUNT_MIN,
        COUNT_MAX,
        SIMON_CHANCE,
        SIMON_PREFIX,
        QUESTIONS,
        DEFAULT_QUESTIONS,
        MIN_HEARTS,
        MAX_HEARTS,
        DEFAULT_HEARTS,
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        DEFAULT_DELAY_MIN,
        DEFAULT_DELAY_MAX,
        DELAY_FLOOR,
        DELAY_CEIL,
        modeName,
        typeName,
        colorWord,
        lightName,
        liveText,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        createGame,
        nextTask,
        publicTask,
        scoreTask,
        applyScores,
        loseHeart,
        alive,
        isOver,
        standings,
        fastest
    };
});
