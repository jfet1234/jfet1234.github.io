/*
 * 小瑪莉麻仔台：純計算遊戲核心。
 * 本檔不處理畫面、音效或真實金錢，可由瀏覽器與 Node 測試共用。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.MiniMaryCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const VERSION = 1;
    const START_CREDITS = 10000;
    const MAX_HISTORY = 50;
    const BONUS_MULTIPLIERS = [40, 60, 100, 200, 400];
    const BONUS_WEIGHTS = [40, 30, 20, 8, 2];
    const BONUS_AVERAGE = 78;
    const ONCE_MORE_PROBABILITY = 0.02;
    const BONUS_PROBABILITY = 0.05;

    // 格位機率與倍率皆公開。一般格以機率 × 倍率約 3.2% 校準；
    // 扣除未中獎、納入 BONUS 與 ONCE MORE 後，全格均押的理論回收約 91.7%。
    const FIELDS = [
        { id: "orange-a", name: "柳橙", icon: "🍊", type: "normal", multiplier: 40, probability: 0.0200, row: 1, column: 1 },
        { id: "bell-a", name: "鈴鐺", icon: "🔔", type: "normal", multiplier: 75, probability: 0.010667, row: 1, column: 2 },
        { id: "bar-a", name: "BAR", icon: "BAR", type: "normal", multiplier: 150, probability: 0.005333, row: 1, column: 3 },
        { id: "bar-b", name: "BAR", icon: "BAR", type: "normal", multiplier: 150, probability: 0.005333, row: 1, column: 4 },
        { id: "seven-a", name: "幸運 7", icon: "7", type: "normal", multiplier: 300, probability: 0.002667, row: 1, column: 5 },
        { id: "bonus", name: "BONUS", icon: "BONUS", type: "bonus", multiplier: null, probability: BONUS_PROBABILITY, row: 1, column: 6 },
        { id: "cherry-a", name: "櫻桃", icon: "🍒", type: "normal", multiplier: 40, probability: 0.0200, row: 1, column: 7 },
        { id: "melon-a", name: "西瓜", icon: "🍉", type: "normal", multiplier: 40, probability: 0.0200, row: 1, column: 8 },
        { id: "bell-b", name: "鈴鐺", icon: "🔔", type: "normal", multiplier: 75, probability: 0.010667, row: 2, column: 8 },
        { id: "lemon-a", name: "檸檬", icon: "🍋", type: "normal", multiplier: 40, probability: 0.0200, row: 3, column: 8 },
        { id: "star", name: "幸運星", icon: "★", type: "normal", multiplier: 500, probability: 0.0016, row: 4, column: 8 },
        { id: "once-more", name: "再來一次", icon: "↻", type: "once", multiplier: null, probability: ONCE_MORE_PROBABILITY, row: 5, column: 8 },
        { id: "apple-a", name: "蘋果", icon: "🍎", type: "normal", multiplier: 40, probability: 0.0200, row: 8, column: 8 },
        { id: "orange-b", name: "柳橙", icon: "🍊", type: "normal", multiplier: 40, probability: 0.0200, row: 8, column: 7 },
        { id: "bell-c", name: "鈴鐺", icon: "🔔", type: "normal", multiplier: 75, probability: 0.010667, row: 8, column: 6 },
        { id: "seven-b", name: "幸運 7", icon: "7", type: "normal", multiplier: 300, probability: 0.002667, row: 8, column: 5 },
        { id: "bar-c", name: "BAR", icon: "BAR", type: "normal", multiplier: 150, probability: 0.005333, row: 8, column: 4 },
        { id: "plum", name: "李子", icon: "●", type: "normal", multiplier: 40, probability: 0.0200, row: 8, column: 3 },
        { id: "cherry-b", name: "櫻桃", icon: "🍒", type: "normal", multiplier: 40, probability: 0.0200, row: 8, column: 2 },
        { id: "melon-b", name: "西瓜", icon: "🍉", type: "normal", multiplier: 40, probability: 0.0200, row: 8, column: 1 },
        { id: "apple-b", name: "蘋果", icon: "🍎", type: "normal", multiplier: 40, probability: 0.0200, row: 5, column: 1 },
        { id: "lemon-b", name: "檸檬", icon: "🍋", type: "normal", multiplier: 40, probability: 0.0200, row: 4, column: 1 },
        { id: "bell-d", name: "鈴鐺", icon: "🔔", type: "normal", multiplier: 75, probability: 0.010667, row: 3, column: 1 },
        { id: "cherry-c", name: "櫻桃", icon: "🍒", type: "normal", multiplier: 40, probability: 0.0200, row: 2, column: 1 }
    ];

    FIELDS.forEach((field, index) => {
        field.index = index;
    });

    const FIELD_BY_ID = Object.fromEntries(FIELDS.map((field) => [field.id, field]));

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function whole(value) {
        const number = Number(value);
        return Number.isSafeInteger(number) && number >= 0 ? number : 0;
    }

    function randomUnit() {
        if (typeof crypto !== "undefined" && crypto.getRandomValues) {
            const values = new Uint32Array(1);
            crypto.getRandomValues(values);
            return values[0] / 4294967296;
        }
        return Math.random();
    }

    function normalizeBets(raw) {
        const bets = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            return bets;
        }
        FIELDS.forEach((field) => {
            const amount = whole(raw[field.id]);
            if (amount > 0) {
                bets[field.id] = amount;
            }
        });
        return bets;
    }

    function betTotal(bets) {
        return Object.values(normalizeBets(bets)).reduce((total, value) => total + value, 0);
    }

    function createState() {
        return {
            version: VERSION,
            credits: START_CREDITS,
            sound: true,
            bets: {},
            lockedBets: null,
            pendingReplay: false,
            history: [],
            stats: {
                rounds: 0,
                paidRounds: 0,
                freeRounds: 0,
                wins: 0,
                bonusHits: 0,
                onceMoreHits: 0,
                paid: 0,
                won: 0,
                biggest: 0
            }
        };
    }

    function normalize(raw) {
        const state = createState();
        if (!raw || typeof raw !== "object" || raw.version !== VERSION) {
            return state;
        }
        state.credits = whole(raw.credits);
        state.sound = raw.sound !== false;
        state.bets = normalizeBets(raw.bets);
        state.pendingReplay = raw.pendingReplay === true;
        state.lockedBets = state.pendingReplay ? normalizeBets(raw.lockedBets) : null;
        if (state.pendingReplay && betTotal(state.lockedBets) === 0) {
            state.pendingReplay = false;
            state.lockedBets = null;
        }
        const rawStats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
        Object.keys(state.stats).forEach((key) => {
            state.stats[key] = whole(rawStats[key]);
        });
        if (Array.isArray(raw.history)) {
            state.history = raw.history.slice(0, MAX_HISTORY).filter((entry) => entry && typeof entry === "object").map((entry) => ({
                at: typeof entry.at === "string" ? entry.at : "",
                label: typeof entry.label === "string" ? entry.label.slice(0, 60) : "紀錄",
                total: whole(entry.total),
                payout: whole(entry.payout),
                free: entry.free === true
            }));
        }
        return state;
    }

    function saveBets(state, bets) {
        if (state.pendingReplay) {
            return state;
        }
        const next = clone(state);
        next.bets = normalizeBets(bets);
        return next;
    }

    function weightedBonus(rng) {
        const total = BONUS_WEIGHTS.reduce((sum, value) => sum + value, 0);
        let cursor = rng() * total;
        for (let index = 0; index < BONUS_WEIGHTS.length; index += 1) {
            cursor -= BONUS_WEIGHTS[index];
            if (cursor < 0) {
                return BONUS_MULTIPLIERS[index];
            }
        }
        return BONUS_MULTIPLIERS[BONUS_MULTIPLIERS.length - 1];
    }

    function chooseOutcome(rng) {
        let cursor = rng();
        for (const field of FIELDS) {
            cursor -= field.probability;
            if (cursor < 0) {
                if (field.type === "bonus") {
                    return { type: "bonus", fieldId: field.id, bonusMultiplier: weightedBonus(rng) };
                }
                if (field.type === "once") {
                    return { type: "once", fieldId: field.id };
                }
                return { type: "normal", fieldId: field.id, multiplier: field.multiplier };
            }
        }
        return { type: "miss", fieldId: null, multiplier: 0 };
    }

    function outcomeLabel(outcome) {
        if (outcome.type === "miss") {
            return "本局未中獎";
        }
        const field = FIELD_BY_ID[outcome.fieldId];
        if (outcome.type === "once") {
            return "ONCE MORE：免費再跑一次";
        }
        if (outcome.type === "bonus") {
            return `BONUS ×${outcome.bonusMultiplier}`;
        }
        return `${field.name} ×${outcome.multiplier}`;
    }

    function addHistory(state, entry) {
        state.history.unshift(entry);
        state.history = state.history.slice(0, MAX_HISTORY);
    }

    function playRound(state, requestedBets, rng = randomUnit) {
        const next = clone(state);
        const free = next.pendingReplay;
        const bets = free ? normalizeBets(next.lockedBets) : normalizeBets(requestedBets);
        const total = betTotal(bets);
        if (total <= 0) {
            throw new Error("請至少在一格下注 1 點");
        }
        if (!free && total > next.credits) {
            throw new Error("本局總下注超過目前點數");
        }
        if (!free) {
            next.credits -= total;
            next.stats.paid += total;
            next.stats.paidRounds += 1;
            next.bets = bets;
            next.lockedBets = bets;
        } else {
            next.stats.freeRounds += 1;
        }
        next.pendingReplay = false;
        next.stats.rounds += 1;

        const outcome = chooseOutcome(rng);
        const field = outcome.fieldId ? FIELD_BY_ID[outcome.fieldId] : null;
        const fieldBet = field ? (bets[field.id] || 0) : 0;
        let payout = 0;
        if (outcome.type === "normal") {
            payout = Math.floor(fieldBet * outcome.multiplier);
        } else if (outcome.type === "bonus") {
            payout = Math.floor(fieldBet * outcome.bonusMultiplier);
            next.stats.bonusHits += 1;
        } else if (outcome.type === "once") {
            next.pendingReplay = true;
            next.stats.onceMoreHits += 1;
        }
        if (payout > 0) {
            next.credits += payout;
            next.stats.wins += 1;
            next.stats.won += payout;
            next.stats.biggest = Math.max(next.stats.biggest, payout);
        }
        if (!next.pendingReplay) {
            next.lockedBets = null;
        }
        addHistory(next, {
            at: new Date().toISOString(),
            label: outcomeLabel(outcome),
            total: free ? 0 : total,
            payout,
            free
        });
        return {
            state: next,
            result: {
                ...outcome,
                field,
                fieldBet,
                total: free ? 0 : total,
                payout,
                free,
                replayPending: next.pendingReplay,
                label: outcomeLabel(outcome)
            }
        };
    }

    function theoreticalReturn(bets) {
        const clean = normalizeBets(bets);
        let expected = 0;
        FIELDS.forEach((field) => {
            const amount = clean[field.id] || 0;
            if (field.type === "normal") {
                expected += field.probability * amount * field.multiplier;
            } else if (field.type === "bonus") {
                expected += field.probability * amount * BONUS_AVERAGE;
            }
        });
        return expected / (1 - ONCE_MORE_PROBABILITY);
    }

    function reset() {
        return createState();
    }

    return {
        VERSION,
        START_CREDITS,
        MAX_HISTORY,
        FIELDS,
        BONUS_MULTIPLIERS,
        BONUS_WEIGHTS,
        BONUS_AVERAGE,
        ONCE_MORE_PROBABILITY,
        BONUS_PROBABILITY,
        FIELD_BY_ID,
        createState,
        normalize,
        normalizeBets,
        betTotal,
        saveBets,
        randomUnit,
        chooseOutcome,
        outcomeLabel,
        playRound,
        theoreticalReturn,
        reset
    };
});
