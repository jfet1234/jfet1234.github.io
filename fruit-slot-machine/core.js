/*
 * 水果老虎機：純計算遊戲核心。
 * 固定輪帶、九條賠線、獎金、免費遊戲、虛擬大獎池與猜大小都在此檔處理，
 * 可由 Node 測試與瀏覽器共用；不連線、不處理真實金錢。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.FruitSlotCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const VERSION = 1;
    const INITIAL_BALANCE = 10000;
    const INITIAL_JACKPOT = 5000;
    const BETS = [10, 20, 50, 100];
    const MAX_HISTORY = 50;
    const FREE_SPINS_AWARD = 8;
    const FREE_MULTIPLIER = 2;
    const JACKPOT_CONTRIBUTION_RATE = 0.1;

    const SYMBOLS = {
        cherry: { name: "櫻桃", glyph: "🍒", multiplier: 2 },
        lemon: { name: "檸檬", glyph: "🍋", multiplier: 3 },
        orange: { name: "橘子", glyph: "🍊", multiplier: 4 },
        plum: { name: "李子", glyph: "🟣", multiplier: 6 },
        bell: { name: "鈴鐺", glyph: "🔔", multiplier: 10 },
        bar: { name: "BAR", glyph: "BAR", multiplier: 18 },
        seven: { name: "7", glyph: "7", multiplier: 40 },
        wild: { name: "Wild", glyph: "★", multiplier: 25 },
        scatter: { name: "Scatter", glyph: "✦", multiplier: 0 },
        jackpot: { name: "Jackpot", glyph: "J", multiplier: 0 }
    };

    // 每輪 24 格。三個輪帶刻意錯開，正式遊玩固定使用這個組合。
    const REEL_STRIPS = [
        ["cherry", "lemon", "orange", "plum", "cherry", "bell", "lemon", "bar", "orange", "cherry", "wild", "plum", "lemon", "seven", "orange", "cherry", "bell", "lemon", "scatter", "plum", "cherry", "bar", "orange", "jackpot"],
        ["lemon", "cherry", "orange", "plum", "bell", "cherry", "bar", "lemon", "orange", "wild", "cherry", "plum", "seven", "lemon", "orange", "cherry", "bell", "scatter", "plum", "lemon", "bar", "cherry", "jackpot", "orange"],
        ["orange", "lemon", "cherry", "plum", "bell", "orange", "bar", "cherry", "lemon", "wild", "plum", "orange", "seven", "cherry", "lemon", "bell", "scatter", "orange", "plum", "cherry", "bar", "lemon", "jackpot", "cherry"]
    ];

    const PAYLINES = [
        { id: 1, name: "中線", rows: [1, 1, 1] },
        { id: 2, name: "上線", rows: [0, 0, 0] },
        { id: 3, name: "下線", rows: [2, 2, 2] },
        { id: 4, name: "斜下", rows: [0, 1, 2] },
        { id: 5, name: "斜上", rows: [2, 1, 0] },
        { id: 6, name: "V 線", rows: [0, 1, 0] },
        { id: 7, name: "倒 V 線", rows: [2, 1, 2] },
        { id: 8, name: "上折線", rows: [0, 0, 1] },
        { id: 9, name: "下折線", rows: [2, 2, 1] }
    ];

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function finite(value, fallback) {
        const number = Number(value);
        return Number.isFinite(number) ? number : fallback;
    }

    function whole(value, fallback, min = 0) {
        return Math.max(min, Math.floor(finite(value, fallback)));
    }

    function round(value) {
        return Math.round(finite(value, 0) * 100) / 100;
    }

    function createState() {
        return {
            version: VERSION,
            balance: INITIAL_BALANCE,
            bet: 10,
            jackpot: INITIAL_JACKPOT,
            freeSpins: 0,
            sound: true,
            history: [],
            stats: {
                paidSpins: 0,
                totalSpins: 0,
                wins: 0,
                wagered: 0,
                paidOut: 0,
                biggestWin: 0
            },
            last: null,
            pendingDouble: null
        };
    }

    function normalizeRecord(record) {
        if (!record || typeof record !== "object") {
            return null;
        }
        return {
            id: String(record.id || ""),
            at: String(record.at || ""),
            mode: record.mode === "free" ? "free" : "paid",
            bet: whole(record.bet, 10, 0),
            grid: Array.isArray(record.grid) ? record.grid.slice(0, 3).map((column) => Array.isArray(column) ? column.slice(0, 3) : []) : [],
            payout: whole(record.payout, 0, 0),
            ordinaryWin: whole(record.ordinaryWin, 0, 0),
            jackpotWin: whole(record.jackpotWin, 0, 0),
            freeAward: whole(record.freeAward, 0, 0),
            lines: Array.isArray(record.lines) ? record.lines.slice(0, PAYLINES.length) : [],
            double: record.double && typeof record.double === "object" ? {
                guess: record.double.guess === "big" ? "big" : "small",
                roll: whole(record.double.roll, 0, 0),
                won: Boolean(record.double.won)
            } : null,
            pending: Boolean(record.pending)
        };
    }

    function normalize(input) {
        if (!input || typeof input !== "object") {
            return createState();
        }
        const defaults = createState();
        const state = {
            ...defaults,
            version: VERSION,
            balance: whole(input.balance, defaults.balance, 0),
            bet: BETS.includes(whole(input.bet, defaults.bet, 0)) ? whole(input.bet, defaults.bet, 0) : defaults.bet,
            jackpot: Math.max(INITIAL_JACKPOT, whole(input.jackpot, defaults.jackpot, 0)),
            freeSpins: whole(input.freeSpins, 0, 0),
            sound: input.sound !== false,
            history: Array.isArray(input.history) ? input.history.map(normalizeRecord).filter(Boolean).slice(0, MAX_HISTORY) : [],
            stats: {
                paidSpins: whole(input.stats && input.stats.paidSpins, 0, 0),
                totalSpins: whole(input.stats && input.stats.totalSpins, 0, 0),
                wins: whole(input.stats && input.stats.wins, 0, 0),
                wagered: whole(input.stats && input.stats.wagered, 0, 0),
                paidOut: whole(input.stats && input.stats.paidOut, 0, 0),
                biggestWin: whole(input.stats && input.stats.biggestWin, 0, 0)
            },
            last: input.last && typeof input.last === "object" ? clone(input.last) : null,
            pendingDouble: input.pendingDouble && typeof input.pendingDouble === "object" ? {
                id: String(input.pendingDouble.id || ""),
                amount: whole(input.pendingDouble.amount, 0, 0)
            } : null
        };
        if (!state.pendingDouble || !state.pendingDouble.id || !state.pendingDouble.amount) {
            state.pendingDouble = null;
            state.history.forEach((record) => {
                record.pending = false;
            });
        }
        return state;
    }

    function randomUnit() {
        if (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.getRandomValues) {
            const values = new Uint32Array(1);
            globalThis.crypto.getRandomValues(values);
            return values[0] / 4294967296;
        }
        return Math.random();
    }

    function randomStops(rng = randomUnit) {
        return REEL_STRIPS.map((strip) => Math.min(strip.length - 1, Math.floor(rng() * strip.length)));
    }

    function gridFromStops(stops) {
        if (!Array.isArray(stops) || stops.length !== 3) {
            throw new Error("需要三個輪帶停格");
        }
        return REEL_STRIPS.map((strip, reel) => {
            const stop = whole(stops[reel], 0, 0) % strip.length;
            return [-1, 0, 1].map((offset) => strip[(stop + offset + strip.length) % strip.length]);
        });
    }

    function getLineSymbols(grid, line) {
        return line.rows.map((row, column) => grid[column][row]);
    }

    function winningSymbol(symbols) {
        const regular = symbols.filter((symbol) => symbol !== "wild");
        if (!regular.length) {
            return "wild";
        }
        const candidate = regular[0];
        if (!SYMBOLS[candidate] || candidate === "scatter" || candidate === "jackpot") {
            return null;
        }
        return regular.every((symbol) => symbol === candidate) ? candidate : null;
    }

    function evaluate(grid, bet, options = {}) {
        const multiplier = options.freeMode ? FREE_MULTIPLIER : 1;
        const lineWins = [];
        PAYLINES.forEach((line) => {
            const symbols = getLineSymbols(grid, line);
            const symbol = winningSymbol(symbols);
            if (!symbol) {
                return;
            }
            const win = whole(bet * SYMBOLS[symbol].multiplier * multiplier, 0, 0);
            if (win > 0) {
                lineWins.push({
                    line: line.id,
                    name: line.name,
                    rows: line.rows.slice(),
                    symbol,
                    multiplier: SYMBOLS[symbol].multiplier * multiplier,
                    payout: win
                });
            }
        });
        const symbols = grid.flat();
        const scatterCount = symbols.filter((symbol) => symbol === "scatter").length;
        const jackpotCount = symbols.filter((symbol) => symbol === "jackpot").length;
        const freeAward = scatterCount >= 3 ? FREE_SPINS_AWARD : 0;
        const jackpotWin = jackpotCount >= 3 ? whole(options.jackpot, 0, 0) : 0;
        const ordinaryWin = lineWins.reduce((total, line) => total + line.payout, 0);
        return {
            grid,
            lineWins,
            ordinaryWin,
            scatterCount,
            freeAward,
            jackpotCount,
            jackpotWin,
            totalPayout: ordinaryWin + jackpotWin
        };
    }

    function settleStats(state, payout) {
        state.stats.paidOut += payout;
        if (payout > 0) {
            state.stats.wins += 1;
            state.stats.biggestWin = Math.max(state.stats.biggestWin, payout);
        }
    }

    function makeRecord(id, result, isFree, bet) {
        return {
            id,
            at: new Date().toISOString(),
            mode: isFree ? "free" : "paid",
            bet,
            grid: clone(result.grid),
            payout: result.totalPayout,
            ordinaryWin: result.ordinaryWin,
            jackpotWin: result.jackpotWin,
            freeAward: result.freeAward,
            lines: clone(result.lineWins),
            double: null,
            pending: false
        };
    }

    function spin(input, options = {}) {
        const state = normalize(input);
        if (state.pendingDouble) {
            return { ok: false, code: "DOUBLE_PENDING", state };
        }
        const isFree = state.freeSpins > 0;
        if (!isFree && state.balance < state.bet) {
            return { ok: false, code: "INSUFFICIENT_BALANCE", state };
        }

        if (isFree) {
            state.freeSpins -= 1;
        } else {
            state.balance -= state.bet;
            state.jackpot += Math.max(1, Math.floor(state.bet * JACKPOT_CONTRIBUTION_RATE));
            state.stats.paidSpins += 1;
            state.stats.wagered += state.bet;
        }
        state.stats.totalSpins += 1;

        const stops = options.stops ? options.stops.slice() : randomStops(options.rng || randomUnit);
        const grid = gridFromStops(stops);
        const result = evaluate(grid, state.bet, { freeMode: isFree, jackpot: state.jackpot });
        if (result.freeAward) {
            state.freeSpins += result.freeAward;
        }
        state.balance += result.totalPayout;
        if (result.jackpotWin) {
            state.jackpot = INITIAL_JACKPOT;
        }

        const id = `spin-${Date.now()}-${state.stats.totalSpins}`;
        const record = makeRecord(id, result, isFree, state.bet);
        const canDouble = !isFree && result.ordinaryWin > 0 && !result.jackpotWin && !result.freeAward;
        if (canDouble) {
            record.pending = true;
            state.pendingDouble = { id, amount: result.ordinaryWin };
        } else {
            settleStats(state, result.totalPayout);
        }
        state.history.unshift(record);
        state.history = state.history.slice(0, MAX_HISTORY);
        state.last = {
            id,
            mode: record.mode,
            bet: record.bet,
            stops,
            grid: clone(grid),
            lineWins: clone(result.lineWins),
            ordinaryWin: result.ordinaryWin,
            jackpotWin: result.jackpotWin,
            freeAward: result.freeAward,
            scatterCount: result.scatterCount,
            jackpotCount: result.jackpotCount,
            payout: result.totalPayout,
            pendingDouble: canDouble
        };
        return { ok: true, state, result: state.last };
    }

    function guessDouble(input, guess, rng = randomUnit) {
        const state = normalize(input);
        if (!state.pendingDouble) {
            return { ok: false, code: "NO_DOUBLE", state };
        }
        if (guess !== "small" && guess !== "big") {
            return { ok: false, code: "INVALID_GUESS", state };
        }
        const roll = Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
        const actual = roll <= 3 ? "small" : "big";
        const won = actual === guess;
        const pending = state.pendingDouble;
        const record = state.history.find((entry) => entry.id === pending.id);
        if (!record) {
            return { ok: false, code: "MISSING_RECORD", state };
        }
        if (won) {
            state.balance += pending.amount;
            record.payout += pending.amount;
        } else {
            state.balance = Math.max(0, state.balance - pending.amount);
            record.payout -= pending.amount;
        }
        record.pending = false;
        record.double = { guess, roll, won };
        state.pendingDouble = null;
        if (state.last && state.last.id === record.id) {
            state.last.payout = record.payout;
            state.last.pendingDouble = false;
            state.last.double = clone(record.double);
        }
        settleStats(state, record.payout);
        return { ok: true, state, won, roll, actual, payout: record.payout };
    }

    function setBet(input, bet) {
        const state = normalize(input);
        const value = whole(bet, state.bet, 0);
        if (!BETS.includes(value)) {
            return { ok: false, code: "INVALID_BET", state };
        }
        if (state.pendingDouble) {
            return { ok: false, code: "DOUBLE_PENDING", state };
        }
        state.bet = value;
        return { ok: true, state };
    }

    function reset() {
        return createState();
    }

    return {
        VERSION,
        INITIAL_BALANCE,
        INITIAL_JACKPOT,
        BETS,
        MAX_HISTORY,
        FREE_SPINS_AWARD,
        FREE_MULTIPLIER,
        SYMBOLS,
        REEL_STRIPS,
        PAYLINES,
        createState,
        normalize,
        randomUnit,
        randomStops,
        gridFromStops,
        getLineSymbols,
        winningSymbol,
        evaluate,
        spin,
        guessDouble,
        setBet,
        reset,
        round
    };
});
