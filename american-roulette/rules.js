/*
 * 美式輪盤規則核心：號碼、顏色、所有下注的定義與結算。
 * 純函式，瀏覽器（window.RouletteRules）與 Node 測試（module.exports）共用。
 * 號碼編碼：0～36 照字面，00 用 37 表示。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.RouletteRules = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const DOUBLE_ZERO = 37;

    // 輪盤上的號碼順序（從上方往順時針看），00 用 37。
    const WHEEL_ORDER = [
        0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1,
        DOUBLE_ZERO, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2
    ];

    const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

    const LIMITS = {
        start: 1000,
        min: 1,
        inside: 100,
        outside: 500
    };

    const CHIPS = [1, 5, 25, 100, 500];

    function label(n) {
        return n === DOUBLE_ZERO ? "00" : String(n);
    }

    function color(n) {
        if (n === 0 || n === DOUBLE_ZERO) {
            return "green";
        }
        return RED.has(n) ? "red" : "black";
    }

    function colorName(n) {
        return { green: "綠", red: "紅", black: "黑" }[color(n)];
    }

    // 下注桌上的位置：第 c 行（0～11）、第 r 列（0 = 1,4,7… 那列，2 = 3,6,9… 那列）。
    function cellOf(n) {
        return { c: Math.floor((n - 1) / 3), r: (n - 1) % 3 };
    }

    function numberAt(c, r) {
        return c * 3 + r + 1;
    }

    function range(from, to) {
        const list = [];
        for (let n = from; n <= to; n += 1) {
            list.push(n);
        }
        return list;
    }

    // 所有可下的注。每筆：key、kind、name（中文）、numbers、payout（賠率 x:1）、inside、spot（在號碼格座標上的位置）。
    // spot 座標：u 沿著行（0～12），v 沿著列（0～3，v = 0 是靠「打」那一側的外緣）。
    function buildBets() {
        const bets = [];
        const add = (bet) => bets.push(bet);
        const join = (numbers) => numbers.map(label).join("-");

        add({ key: "n:0", kind: "straight", name: "單號 0", numbers: [0], payout: 35, inside: true, spot: { zero: 0 } });
        add({ key: "n:00", kind: "straight", name: "單號 00", numbers: [DOUBLE_ZERO], payout: 35, inside: true, spot: { zero: 1 } });
        add({ key: "split:0-00", kind: "split", name: "兩號 0–00", numbers: [0, DOUBLE_ZERO], payout: 17, inside: true, spot: { zeroSplit: true } });
        add({ key: "line5", kind: "line5", name: "五號 0–00–1–2–3", numbers: [0, DOUBLE_ZERO, 1, 2, 3], payout: 6, inside: true, spot: { u: 0, v: 0, w: 0.36, h: 0.36 } });

        for (let n = 1; n <= 36; n += 1) {
            const { c, r } = cellOf(n);
            add({ key: `n:${n}`, kind: "straight", name: `單號 ${n}`, numbers: [n], payout: 35, inside: true, spot: { cell: { c, r } } });
        }
        // 兩號：左右相鄰（n 與 n+3）
        for (let c = 0; c < 11; c += 1) {
            for (let r = 0; r < 3; r += 1) {
                const numbers = [numberAt(c, r), numberAt(c + 1, r)];
                add({ key: `split:${join(numbers)}`, kind: "split", name: `兩號 ${numbers.join("–")}`, numbers, payout: 17, inside: true, spot: { u: c + 1, v: r + 0.5, w: 0.3, h: 0.6 } });
            }
        }
        // 兩號：上下相鄰（n 與 n+1）
        for (let c = 0; c < 12; c += 1) {
            for (let r = 0; r < 2; r += 1) {
                const numbers = [numberAt(c, r), numberAt(c, r + 1)];
                add({ key: `split:${join(numbers)}`, kind: "split", name: `兩號 ${numbers.join("–")}`, numbers, payout: 17, inside: true, spot: { u: c + 0.5, v: r + 1, w: 0.6, h: 0.3 } });
            }
        }
        // 四號
        for (let c = 0; c < 11; c += 1) {
            for (let r = 0; r < 2; r += 1) {
                const numbers = [numberAt(c, r), numberAt(c, r + 1), numberAt(c + 1, r), numberAt(c + 1, r + 1)];
                add({ key: `corner:${join(numbers)}`, kind: "corner", name: `四號 ${numbers.join("–")}`, numbers, payout: 8, inside: true, spot: { u: c + 1, v: r + 1, w: 0.34, h: 0.34 } });
            }
        }
        // 三號（一整行）與六號（相鄰兩行），點在靠「打」的外緣
        for (let c = 0; c < 12; c += 1) {
            const numbers = [numberAt(c, 0), numberAt(c, 1), numberAt(c, 2)];
            add({ key: `street:${join(numbers)}`, kind: "street", name: `三號 ${numbers[0]}–${numbers[2]}`, numbers, payout: 11, inside: true, spot: { u: c + 0.5, v: 0, w: 0.6, h: 0.3 } });
        }
        for (let c = 0; c < 11; c += 1) {
            const numbers = range(numberAt(c, 0), numberAt(c + 1, 2));
            add({ key: `six:${join(numbers)}`, kind: "six", name: `六號 ${numbers[0]}–${numbers[5]}`, numbers, payout: 5, inside: true, spot: { u: c + 1, v: 0, w: 0.34, h: 0.34 } });
        }
        // 外圍
        for (let d = 0; d < 3; d += 1) {
            add({ key: `dozen:${d + 1}`, kind: "dozen", name: ["第一打 1–12", "第二打 13–24", "第三打 25–36"][d], short: ["第一打 1–12", "第二打 13–24", "第三打 25–36"][d], numbers: range(d * 12 + 1, d * 12 + 12), payout: 2, inside: false, spot: { dozen: d } });
        }
        for (let r = 0; r < 3; r += 1) {
            add({ key: `col:${r + 1}`, kind: "column", name: `第 ${r + 1} 直行（${r + 1}、${r + 4}…${r + 34}）`, short: "2 賠 1", numbers: range(0, 11).map((c) => numberAt(c, r)), payout: 2, inside: false, spot: { column: r } });
        }
        const outside = [
            ["low", "小 1–18", "1–18", (n) => n <= 18],
            ["even", "雙", "雙", (n) => n % 2 === 0],
            ["red", "紅", "紅", (n) => RED.has(n)],
            ["black", "黑", "黑", (n) => !RED.has(n)],
            ["odd", "單", "單", (n) => n % 2 === 1],
            ["high", "大 19–36", "19–36", (n) => n >= 19]
        ];
        outside.forEach(([key, name, short, test], k) => {
            add({ key, kind: "even-money", name, short, numbers: range(1, 36).filter(test), payout: 1, inside: false, spot: { outside: k } });
        });
        return bets;
    }

    const BETS = buildBets();
    const BET_BY_KEY = new Map(BETS.map((bet) => [bet.key, bet]));

    function limitOf(key) {
        const bet = BET_BY_KEY.get(key);
        return bet && bet.inside ? LIMITS.inside : LIMITS.outside;
    }

    // 結算：bets = { key: 金額 }。回傳每筆的輸贏、總押注、總退回（本金＋彩金）與淨輸贏。
    function settle(bets, result) {
        const lines = [];
        let staked = 0;
        let returned = 0;
        Object.keys(bets).forEach((key) => {
            const amount = bets[key];
            const bet = BET_BY_KEY.get(key);
            if (!bet || !(amount > 0)) {
                return;
            }
            const won = bet.numbers.includes(result);
            const back = won ? amount * (bet.payout + 1) : 0;
            staked += amount;
            returned += back;
            lines.push({ key, name: bet.name, amount, won, win: won ? amount * bet.payout : 0, back });
        });
        return { lines, staked, returned, net: returned - staked };
    }

    // 均勻抽 0～37：用拒絕取樣避免取餘數的偏差。randomByte 預設用瀏覽器的加密亂數。
    function spinResult(randomByte) {
        const next = randomByte || (() => {
            const buffer = new Uint8Array(1);
            globalThis.crypto.getRandomValues(buffer);
            return buffer[0];
        });
        for (;;) {
            const value = next();
            if (value < 228) {
                return value % 38;
            }
        }
    }

    // 熱號／冷號：看最近 count 把；熱號次數多、同次數取較近出現的；冷號次數少、同次數取較久沒出現的。
    function hotCold(history, count) {
        const recent = history.slice(-count);
        const stats = WHEEL_ORDER.map((n) => ({ n, hits: 0, last: -1 }));
        const byNumber = new Map(stats.map((item) => [item.n, item]));
        recent.forEach((n, index) => {
            const item = byNumber.get(n);
            if (item) {
                item.hits += 1;
                item.last = index;
            }
        });
        const hot = stats.filter((item) => item.hits > 0).sort((a, b) => b.hits - a.hits || b.last - a.last).slice(0, 3);
        const cold = stats.slice().sort((a, b) => a.hits - b.hits || a.last - b.last || a.n - b.n).slice(0, 3);
        return { hot: hot.map((item) => item.n), cold: cold.map((item) => item.n), sample: recent.length };
    }

    return {
        DOUBLE_ZERO,
        WHEEL_ORDER,
        RED,
        LIMITS,
        CHIPS,
        BETS,
        BET_BY_KEY,
        label,
        color,
        colorName,
        cellOf,
        numberAt,
        limitOf,
        settle,
        spinResult,
        hotCold
    };
});
