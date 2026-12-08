/*
 * 數字炸彈：純計算（藏炸彈、輪流猜、縮小範圍、超時、剩兩個／剩一個的規則、結算、設定檢查）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.BombCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const MIN_PLAYERS = 2;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const LIMIT_LOW = 0;
    const LIMIT_HIGH = 9999;
    const MIN_SPAN = 2;
    const MIN_SECONDS = 5;
    const MAX_SECONDS = 30;
    const DEFAULT_SECONDS = 10;
    const START_MODES = ["first", "random"];
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];

    // history 每筆的 result：
    // tooHigh 猜太大（範圍上限變成 guess−1）、tooLow 猜太小（下限變成 guess+1）、
    // bomb 猜中爆炸、timeout 超時爆炸、skip 超時但設定不爆炸（換人、範圍不變）、
    // last 範圍只剩炸彈一個數字，輪到的人直接爆炸。
    const RESULTS = ["tooHigh", "tooLow", "bomb", "timeout", "skip", "last"];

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
            min: 1,
            max: 100,
            seconds: DEFAULT_SECONDS,
            timeoutExplodes: true,
            startMode: "first"
        };
    }

    function isLimit(value) {
        return Number.isInteger(value) && value >= LIMIT_LOW && value <= LIMIT_HIGH;
    }

    // 秒數：0 表示不限時，其他要在 5～30 秒之間的整數。
    function isSeconds(value) {
        return value === 0 || (Number.isInteger(value) && value >= MIN_SECONDS && value <= MAX_SECONDS);
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    // 範圍要兩端都合法、而且 max−min ≥ 2 才採用，否則兩端一起用預設值。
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
        if (isLimit(raw.min) && isLimit(raw.max) && raw.max - raw.min >= MIN_SPAN) {
            settings.min = raw.min;
            settings.max = raw.max;
        }
        if (isSeconds(raw.seconds)) {
            settings.seconds = raw.seconds;
        }
        if (typeof raw.timeoutExplodes === "boolean") {
            settings.timeoutExplodes = raw.timeoutExplodes;
        }
        if (START_MODES.includes(raw.startMode)) {
            settings.startMode = raw.startMode;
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
        if (!isLimit(settings.min) || !isLimit(settings.max)) {
            problems.push(`範圍要是 ${LIMIT_LOW}～${LIMIT_HIGH} 的整數`);
        } else if (settings.max - settings.min < MIN_SPAN) {
            problems.push(`最大值要比最小值大至少 ${MIN_SPAN}`);
        }
        if (!isSeconds(settings.seconds)) {
            problems.push(`秒數要是 ${MIN_SECONDS}～${MAX_SECONDS} 秒，或 0（不限時）`);
        }
        return problems;
    }

    // 開新局：炸彈在 min～max 之間均勻抽（含兩端）；起始玩家看 startMode。
    function createGame(settings, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const players = settings.players.slice();
        const bomb = settings.min + Math.floor(rand() * (settings.max - settings.min + 1));
        const turn = settings.startMode === "random" ? Math.floor(rand() * players.length) : 0;
        return {
            players,
            min: settings.min,
            max: settings.max,
            low: settings.min,
            high: settings.max,
            bomb,
            turn,
            seconds: settings.seconds,
            timeoutExplodes: settings.timeoutExplodes !== false,
            status: "playing",
            loser: -1,
            history: []
        };
    }

    function currentPlayer(game) {
        return game.turn;
    }

    function nextPlayer(game) {
        return (game.turn + 1) % game.players.length;
    }

    // 合法的猜測：遊戲進行中、整數、在目前範圍內（含兩端）。
    function validGuess(game, n) {
        return game.status === "playing" && Number.isInteger(n) && n >= game.low && n <= game.high;
    }

    // 範圍剩兩個數字時回傳 [a, b]（下一個人一定要從中選一個），否則 null。
    function forcedPair(game) {
        return game.status === "playing" && game.high - game.low === 1 ? [game.low, game.high] : null;
    }

    function explode(next, player, result, guess) {
        next.status = "exploded";
        next.loser = player;
        next.turn = player;
        next.history.push({ player, guess, low: next.low, high: next.high, result });
        return next;
    }

    function copy(game) {
        return { ...game, players: game.players.slice(), history: game.history.map((entry) => ({ ...entry })) };
    }

    // 換到下一位；如果範圍只剩一個數字（就是炸彈），輪到的人直接爆炸。
    function advance(next) {
        next.turn = nextPlayer(next);
        if (next.low === next.high) {
            return explode(next, next.turn, "last", next.low);
        }
        return next;
    }

    // 猜一個數字：不合法的輸入不改變狀態（回傳原本的 game）。
    // history 的 low／high 是這次猜完之後的範圍（爆炸時是爆炸當下的範圍）。
    function guess(game, n) {
        if (!validGuess(game, n)) {
            return game;
        }
        const next = copy(game);
        const player = next.turn;
        if (n === next.bomb) {
            return explode(next, player, "bomb", n);
        }
        let result;
        if (n > next.bomb) {
            next.high = n - 1;
            result = "tooHigh";
        } else {
            next.low = n + 1;
            result = "tooLow";
        }
        next.history.push({ player, guess: n, low: next.low, high: next.high, result });
        return advance(next);
    }

    // 超時：timeoutExplodes 時輪到的人爆炸；關掉時記一筆 skip、換下一位，範圍不變。
    function timeout(game) {
        if (game.status !== "playing") {
            return game;
        }
        const next = copy(game);
        const player = next.turn;
        if (next.timeoutExplodes) {
            return explode(next, player, "timeout", null);
        }
        next.history.push({ player, guess: null, low: next.low, high: next.high, result: "skip" });
        return advance(next);
    }

    // 結算：guesses 是實際喊出數字的次數（不含超時與自動爆炸）；
    // closest 是沒爆炸的猜測中離炸彈最近的，平手取先猜的；沒有就是 null。
    function summary(game) {
        const spoken = game.history.filter((entry) => entry.result === "tooHigh" || entry.result === "tooLow" || entry.result === "bomb");
        let closest = null;
        for (const entry of spoken) {
            if (entry.result === "bomb") {
                continue;
            }
            const diff = Math.abs(entry.guess - game.bomb);
            if (!closest || diff < closest.diff) {
                closest = { player: entry.player, name: game.players[entry.player], guess: entry.guess, diff };
            }
        }
        const last = game.history[game.history.length - 1];
        return {
            bomb: game.bomb,
            loser: game.loser,
            loserName: game.loser >= 0 ? game.players[game.loser] : "",
            reason: game.status === "exploded" && last ? last.result : "",
            guesses: spoken.length,
            closest
        };
    }

    return {
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        LIMIT_LOW,
        LIMIT_HIGH,
        MIN_SPAN,
        MIN_SECONDS,
        MAX_SECONDS,
        DEFAULT_SECONDS,
        START_MODES,
        RESULTS,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        createGame,
        currentPlayer,
        nextPlayer,
        validGuess,
        forcedPair,
        guess,
        timeout,
        summary
    };
});
