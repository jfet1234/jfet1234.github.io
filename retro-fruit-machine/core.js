/*
 * 復古水果機：純計算遊戲核心。
 * 單一中線的三輪實體輪帶、保留（HOLD）、推輪（NUDGE）與比大小加倍都在此檔處理，
 * 可由 Node 測試與瀏覽器共用；不連線、不處理真實金錢。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.RetroFruitCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const VERSION = 1;
    const START_CREDITS = 100;
    const BETS = [1, 2, 5];
    const MAX_HELD = 2;
    const HOLD_CHANCE = 0.16;
    const NUDGE_CHANCE = 0.09;
    // 推輪次數 1～4 的權重
    const NUDGE_WEIGHTS = [5, 4, 2, 1];
    const GAMBLE_ROUNDS = 5;
    const GAMBLE_EDGE = 0.95;
    const GAMBLE_CAP = 2000;

    const SYMBOLS = {
        cherry: { name: "櫻桃" },
        lemon: { name: "檸檬" },
        orange: { name: "柳橙" },
        grape: { name: "葡萄" },
        bell: { name: "鈴鐺" },
        melon: { name: "西瓜" },
        bar: { name: "BAR" },
        seven: { name: "紅 7" }
    };

    // 每輪 20 格，由上往下排；畫面看得到中線上、下各一格。
    const REEL_STRIPS = [
        ["seven", "cherry", "lemon", "orange", "bell", "grape", "cherry", "lemon", "melon", "orange", "bar", "grape", "lemon", "cherry", "orange", "bell", "lemon", "grape", "cherry", "melon"],
        ["bar", "lemon", "orange", "cherry", "grape", "bell", "lemon", "orange", "melon", "seven", "grape", "lemon", "cherry", "orange", "bell", "grape", "lemon", "orange", "cherry", "melon"],
        ["melon", "orange", "lemon", "bell", "grape", "cherry", "orange", "lemon", "seven", "bell", "grape", "orange", "lemon", "melon", "bar", "grape", "bell", "lemon", "orange", "cherry"]
    ];

    // 賠率以押注的倍數計算。櫻桃只看左邊連續幾顆。
    const PAYTABLE = [
        { id: "seven", symbols: ["seven", "seven", "seven"], label: "紅 7 ×3", multiplier: 200 },
        { id: "bar", symbols: ["bar", "bar", "bar"], label: "BAR ×3", multiplier: 100 },
        { id: "melon", symbols: ["melon", "melon", "melon"], label: "西瓜 ×3", multiplier: 50 },
        { id: "bell", symbols: ["bell", "bell", "bell"], label: "鈴鐺 ×3", multiplier: 24 },
        { id: "grape", symbols: ["grape", "grape", "grape"], label: "葡萄 ×3", multiplier: 16 },
        { id: "orange", symbols: ["orange", "orange", "orange"], label: "柳橙 ×3", multiplier: 12 },
        { id: "lemon", symbols: ["lemon", "lemon", "lemon"], label: "檸檬 ×3", multiplier: 10 },
        { id: "cherry3", symbols: ["cherry", "cherry", "cherry"], label: "櫻桃 ×3", multiplier: 10 },
        { id: "cherry2", symbols: ["cherry", "cherry", null], label: "櫻桃 ×2", multiplier: 4 },
        { id: "cherry1", symbols: ["cherry", null, null], label: "櫻桃 ×1", multiplier: 1 }
    ];

    function wrap(index, length) {
        return ((index % length) + length) % length;
    }

    function stripLength(reel) {
        return REEL_STRIPS[reel].length;
    }

    function createState() {
        return {
            version: VERSION,
            credits: START_CREDITS,
            bet: BETS[0],
            sound: true,
            stops: [0, 8, 14],
            pendingWin: 0,
            lastCombo: null,
            feature: null,
            heldSpin: false,
            gamble: null,
            stats: { spins: 0, wins: 0, biggest: 0, refills: 0, paid: 0, won: 0 }
        };
    }

    function count(value) {
        return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
    }

    // 讀回保存資料。進行中的保留、推輪與比大小不保存；未收下的獎金直接入帳。
    function normalize(raw) {
        const state = createState();
        if (!raw || typeof raw !== "object" || raw.version !== VERSION) {
            return state;
        }
        state.credits = count(raw.credits) + count(raw.pendingWin);
        state.bet = BETS.includes(raw.bet) ? raw.bet : BETS[0];
        state.sound = raw.sound !== false;
        if (Array.isArray(raw.stops) && raw.stops.length === 3) {
            state.stops = raw.stops.map((stop, reel) => wrap(count(stop), stripLength(reel)));
        }
        const stats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
        Object.keys(state.stats).forEach((key) => {
            state.stats[key] = count(stats[key]);
        });
        return state;
    }

    function clone(state) {
        return JSON.parse(JSON.stringify(state));
    }

    function randomUnit() {
        if (typeof crypto !== "undefined" && crypto.getRandomValues) {
            const values = new Uint32Array(1);
            crypto.getRandomValues(values);
            return values[0] / 4294967296;
        }
        return Math.random();
    }

    function pick(rng, length) {
        return Math.min(length - 1, Math.floor(rng() * length));
    }

    // 每輪看得到的三格：[上, 中線, 下]
    function windowSymbols(stops) {
        return stops.map((stop, reel) => {
            const strip = REEL_STRIPS[reel];
            return [-1, 0, 1].map((offset) => strip[wrap(stop + offset, strip.length)]);
        });
    }

    function lineSymbols(stops) {
        return stops.map((stop, reel) => REEL_STRIPS[reel][wrap(stop, stripLength(reel))]);
    }

    function evaluate(line) {
        return PAYTABLE.find((entry) => entry.symbols.every((symbol, index) => symbol === null || symbol === line[index])) || null;
    }

    function rollFeature(rng) {
        const roll = rng();
        if (roll < HOLD_CHANCE) {
            return { type: "hold", held: [false, false, false] };
        }
        if (roll < HOLD_CHANCE + NUDGE_CHANCE) {
            const total = NUDGE_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
            let mark = rng() * total;
            let index = 0;
            while (index < NUDGE_WEIGHTS.length - 1 && mark >= NUDGE_WEIGHTS[index]) {
                mark -= NUDGE_WEIGHTS[index];
                index += 1;
            }
            return { type: "nudge", left: index + 1 };
        }
        return null;
    }

    function settle(state, combo) {
        state.lastCombo = combo ? combo.id : null;
        if (!combo) {
            return 0;
        }
        const win = combo.multiplier * state.bet;
        state.pendingWin = win;
        state.stats.wins += 1;
        return win;
    }

    function collect(state) {
        const next = clone(state);
        const amount = next.pendingWin;
        next.credits += amount;
        next.stats.won += amount;
        next.stats.biggest = Math.max(next.stats.biggest, amount);
        next.pendingWin = 0;
        next.gamble = null;
        return { state: next, amount };
    }

    function canSpin(state) {
        return state.credits + state.pendingWin >= state.bet;
    }

    // 轉一輪：未收下的獎金先入帳；保留中的輪不動。
    function spin(state, rng = randomUnit) {
        if (!canSpin(state)) {
            throw new Error("點數不足");
        }
        const collected = collect(state);
        const next = collected.state;
        const held = next.feature && next.feature.type === "hold" ? next.feature.held.slice() : [false, false, false];
        const heldSpin = held.some(Boolean);
        const from = next.stops.slice();
        next.credits -= next.bet;
        next.stats.paid += next.bet;
        next.stats.spins += 1;
        next.stops = next.stops.map((stop, reel) => (held[reel] ? stop : pick(rng, stripLength(reel))));
        next.feature = null;
        next.heldSpin = heldSpin;
        const combo = evaluate(lineSymbols(next.stops));
        const win = settle(next, combo);
        if (!win && !heldSpin) {
            next.feature = rollFeature(rng);
        }
        return { state: next, result: { from, stops: next.stops.slice(), held, win, combo, feature: next.feature, collected: collected.amount } };
    }

    function toggleHold(state, reel) {
        if (!state.feature || state.feature.type !== "hold") {
            return state;
        }
        const next = clone(state);
        const held = next.feature.held;
        if (!held[reel] && held.filter(Boolean).length >= MAX_HELD) {
            return state;
        }
        held[reel] = !held[reel];
        return next;
    }

    // 推輪：該輪往下移一格，上面那格進入中線。
    function nudge(state, reel) {
        if (!state.feature || state.feature.type !== "nudge" || state.feature.left <= 0) {
            return { state, win: 0, combo: null };
        }
        const next = clone(state);
        next.stops[reel] = wrap(next.stops[reel] - 1, stripLength(reel));
        next.feature.left -= 1;
        const combo = evaluate(lineSymbols(next.stops));
        const win = settle(next, combo);
        if (win || next.feature.left === 0) {
            next.feature = null;
        }
        return { state: next, win, combo };
    }

    function drawCard(rng) {
        return pick(rng, 13) + 1;
    }

    // 比大小：下一張比目前大或小才算中，同點算輸；可拿到的點數依中獎機率計算。
    function gambleOdds(card, bank) {
        const option = (wins) => {
            const amount = wins > 0 ? Math.min(GAMBLE_CAP, Math.floor((bank * 13 * GAMBLE_EDGE) / wins)) : 0;
            return { chance: wins / 13, amount, available: amount > bank };
        };
        return { high: option(13 - card), low: option(card - 1) };
    }

    function startGamble(state, rng = randomUnit) {
        if (state.pendingWin <= 0 || state.gamble) {
            return state;
        }
        const next = clone(state);
        next.feature = null;
        next.gamble = { card: drawCard(rng), round: 0, last: null };
        return next;
    }

    function guess(state, side, rng = randomUnit) {
        if (!state.gamble || (side !== "high" && side !== "low")) {
            return { state, won: false, card: null, collected: 0 };
        }
        const option = gambleOdds(state.gamble.card, state.pendingWin)[side];
        if (!option.available) {
            return { state, won: false, card: null, collected: 0 };
        }
        const next = clone(state);
        const card = drawCard(rng);
        const won = side === "high" ? card > next.gamble.card : card < next.gamble.card;
        next.gamble = { card, round: next.gamble.round + 1, last: { from: state.gamble.card, card, side, won } };
        if (!won) {
            next.pendingWin = 0;
            next.lastCombo = null;
            return { state: next, won, card, collected: 0 };
        }
        next.pendingWin = option.amount;
        if (next.gamble.round >= GAMBLE_ROUNDS || next.pendingWin >= GAMBLE_CAP) {
            const done = collect(next);
            return { state: done.state, won, card, collected: done.amount };
        }
        return { state: next, won, card, collected: 0 };
    }

    // 比輸之後收起比大小面板
    function closeGamble(state) {
        if (!state.gamble || state.pendingWin > 0) {
            return state;
        }
        const next = clone(state);
        next.gamble = null;
        return next;
    }

    function setBet(state, bet) {
        if (!BETS.includes(bet) || state.pendingWin > 0 || (state.feature && state.feature.type === "nudge")) {
            return state;
        }
        const next = clone(state);
        next.bet = bet;
        return next;
    }

    // 點數不夠轉時，免費補回起始點數。
    function refill(state) {
        if (canSpin(state)) {
            return state;
        }
        const next = clone(state);
        next.credits = START_CREDITS;
        next.feature = null;
        next.stats.refills += 1;
        return next;
    }

    function reset(state) {
        const next = createState();
        next.sound = state ? state.sound : true;
        return next;
    }

    return {
        VERSION,
        START_CREDITS,
        BETS,
        MAX_HELD,
        HOLD_CHANCE,
        NUDGE_CHANCE,
        GAMBLE_ROUNDS,
        GAMBLE_CAP,
        SYMBOLS,
        REEL_STRIPS,
        PAYTABLE,
        wrap,
        createState,
        normalize,
        randomUnit,
        windowSymbols,
        lineSymbols,
        evaluate,
        canSpin,
        spin,
        toggleHold,
        nudge,
        gambleOdds,
        startGamble,
        guess,
        closeGamble,
        collect,
        setBet,
        refill,
        reset
    };
});
