/*
 * 骰子遊戲：8 個遊戲的純計算規則（擲骰、判分、結算、電腦對手的決策）。
 * Node 測試與瀏覽器共用；亂數由呼叫端傳入，測試可以固定種子。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DiceCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const SIDES = [4, 6, 8, 10, 12, 20];
    const MAX_FREE_DICE = 10;
    const MAX_PLAYERS = 6;
    const MAX_NAME = 8;

    const GAMES = [
        { id: "free", name: "自由擲骰", short: "擲骰" },
        { id: "highlow", name: "比大小", short: "比大小" },
        { id: "eighteen", name: "十八仔", short: "十八仔" },
        { id: "sicbo", name: "骰寶", short: "骰寶" },
        { id: "liar", name: "吹牛骰", short: "吹牛" },
        { id: "scholar", name: "博狀元", short: "博狀元" },
        { id: "yacht", name: "快艇骰子", short: "快艇" },
        { id: "pig", name: "豬骰", short: "豬骰" }
    ];

    // ---------- 共用 ----------

    function rollDie(rng, sides) {
        return 1 + Math.floor(rng() * (sides || 6));
    }

    function rollDice(rng, count, sides) {
        const dice = [];
        for (let i = 0; i < count; i += 1) {
            dice.push(rollDie(rng, sides));
        }
        return dice;
    }

    function sum(dice) {
        return dice.reduce((total, value) => total + value, 0);
    }

    function counts(dice) {
        const map = [0, 0, 0, 0, 0, 0, 0];
        for (const value of dice) {
            map[value] += 1;
        }
        return map;
    }

    // 底池結算：每人下注 ante（籌碼不足就押全部），最高者拿走底池，平手平分，餘數給排前面的人。
    // ranks 依座位順序；回傳每人的籌碼變化。全部都是 0 分（例如十八仔大家都無點）時不收底池。
    function settlePot(chips, ranks, ante) {
        const stakes = chips.map((value, index) => (ranks[index] === null ? 0 : Math.min(value, ante)));
        const deltas = stakes.map((stake) => (stake ? -stake : 0));
        const active = ranks.map((rank, index) => (rank === null || stakes[index] === 0 ? -Infinity : rank));
        const best = Math.max(...active);
        if (best <= 0 || best === -Infinity) {
            return { deltas: chips.map(() => 0), winners: [], pot: 0 };
        }
        const winners = active.map((rank, index) => (rank === best ? index : -1)).filter((index) => index >= 0);
        const pot = sum(stakes);
        const share = Math.floor(pot / winners.length);
        let remainder = pot - share * winners.length;
        for (const index of winners) {
            deltas[index] += share + (remainder > 0 ? 1 : 0);
            remainder -= 1;
        }
        return { deltas, winners, pot };
    }

    // ---------- 比大小 ----------

    // 回傳點數和最高的座位；不只一位時要加賽。
    function highLowLeaders(sums) {
        const best = Math.max(...sums);
        return sums.map((value, index) => (value === best ? index : -1)).filter((index) => index >= 0);
    }

    // ---------- 十八仔 ----------

    const EIGHTEEN_DEFAULTS = { twoPairs: "high", tripleReroll: true };

    // 判一手 4 顆骰子。rank：一色 100＋點數、有點 3～12、無點 0。
    function evaluateEighteen(dice, options) {
        const opts = Object.assign({}, EIGHTEEN_DEFAULTS, options);
        const map = counts(dice);
        const groups = [];
        for (let face = 6; face >= 1; face -= 1) {
            if (map[face] > 0) {
                groups.push({ face, count: map[face] });
            }
        }
        groups.sort((a, b) => b.count - a.count || b.face - a.face);
        const none = { type: "none", rank: 0, points: 0, label: "無點" };
        if (groups[0].count === 4) {
            return { type: "yise", rank: 100 + groups[0].face, points: 0, label: `一色 ${groups[0].face}` };
        }
        if (groups[0].count === 3) {
            if (opts.tripleReroll) {
                return none;
            }
            return pointResult(groups[0].face + groups[1].face);
        }
        if (groups[0].count === 2 && groups[1].count === 2) {
            if (opts.twoPairs === "reroll") {
                return none;
            }
            // 兩對：小的那對當「對子」，大的那對兩顆加起來算點（5・5・6・6 → 12）。
            return pointResult(groups[0].face * 2);
        }
        if (groups[0].count === 2) {
            return pointResult(groups[1].face + groups[2].face);
        }
        return none;
    }

    function pointResult(points) {
        let label = `${points} 點`;
        if (points === 12) {
            label = "十八";
        } else if (points === 3) {
            label = "逼機";
        }
        return { type: "point", rank: points, points, label };
    }

    // ---------- 骰寶 ----------

    const SICBO_TOTAL_ODDS = { 4: 60, 5: 30, 6: 18, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 18, 16: 30, 17: 60 };

    function sicboBets() {
        const bets = [
            { key: "big", label: "大", note: "11～17", odds: 1 },
            { key: "small", label: "小", note: "4～10", odds: 1 },
            { key: "odd", label: "單", note: "總和單數", odds: 1 },
            { key: "even", label: "雙", note: "總和雙數", odds: 1 }
        ];
        for (let total = 4; total <= 17; total += 1) {
            bets.push({ key: `t${total}`, label: String(total), note: "總點數", odds: SICBO_TOTAL_ODDS[total] });
        }
        for (let face = 1; face <= 6; face += 1) {
            bets.push({ key: `triple${face}`, label: `圍 ${face}`, note: "指定圍骰", odds: 150 });
        }
        bets.push({ key: "anyTriple", label: "全圍", note: "任一圍骰", odds: 24 });
        return bets;
    }

    const SICBO_BETS = sicboBets();
    const SICBO_ODDS = Object.fromEntries(SICBO_BETS.map((bet) => [bet.key, bet.odds]));

    function sicboWins(dice, key) {
        const total = sum(dice);
        const triple = dice[0] === dice[1] && dice[1] === dice[2];
        switch (key) {
            case "big":
                return !triple && total >= 11 && total <= 17;
            case "small":
                return !triple && total >= 4 && total <= 10;
            case "odd":
                return !triple && total % 2 === 1;
            case "even":
                return !triple && total % 2 === 0;
            case "anyTriple":
                return triple;
            default:
                if (key.startsWith("triple")) {
                    return triple && dice[0] === Number(key.slice(6));
                }
                if (key.startsWith("t")) {
                    return total === Number(key.slice(1));
                }
                return false;
        }
    }

    // 回傳每注的結果與總共拿回多少（贏的注連本金一起退回）。
    function settleSicbo(dice, bets) {
        const lines = [];
        let stake = 0;
        let returned = 0;
        for (const [key, amount] of Object.entries(bets)) {
            if (!amount || !(key in SICBO_ODDS)) {
                continue;
            }
            stake += amount;
            const win = sicboWins(dice, key);
            const back = win ? amount * (SICBO_ODDS[key] + 1) : 0;
            returned += back;
            lines.push({ key, amount, win, back });
        }
        return { lines, stake, returned, net: returned - stake };
    }

    function sicboSummary(dice) {
        const total = sum(dice);
        if (dice[0] === dice[1] && dice[1] === dice[2]) {
            return { total, size: "圍", parity: "圍", label: `圍 ${dice[0]}` };
        }
        return {
            total,
            size: total >= 11 ? "大" : "小",
            parity: total % 2 === 1 ? "單" : "雙",
            label: `${total} ${total >= 11 ? "大" : "小"}`
        };
    }

    // ---------- 吹牛骰 ----------

    // 有萬用 1 時只能喊 2～6；最小開局數量等於玩家人數。
    function liarFaces(wild) {
        return wild ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6];
    }

    function liarMinBid(players, wild) {
        return { count: Math.max(1, players), face: liarFaces(wild)[0] };
    }

    function liarValidBid(previous, bid, totalDice, wild) {
        if (!liarFaces(wild).includes(bid.face) || bid.count < 1 || bid.count > totalDice) {
            return false;
        }
        if (!previous) {
            return true;
        }
        return bid.count > previous.count || (bid.count === previous.count && bid.face > previous.face);
    }

    function liarCount(allDice, face, wild) {
        let total = 0;
        for (const value of allDice) {
            if (value === face || (wild && value === 1 && face !== 1)) {
                total += 1;
            }
        }
        return total;
    }

    // 比上一口大的最小喊法（同數量換大點數，或數量加一從最小點數開始）。
    function liarNextBid(previous, wild) {
        const faces = liarFaces(wild);
        if (!previous) {
            return null;
        }
        const index = faces.indexOf(previous.face);
        if (index >= 0 && index < faces.length - 1) {
            return { count: previous.count, face: faces[index + 1] };
        }
        return { count: previous.count + 1, face: faces[0] };
    }

    // 電腦的決策：用自己手上的骰子＋其他人的期望值估計，喊價明顯超過估計就開。
    // level：1 簡單（常亂喊、晚開）、2 普通、3 困難。
    function liarDecide(own, previous, totalDice, players, wild, rng, level) {
        const unknown = totalDice - own.length;
        const chance = wild ? 1 / 3 : 1 / 6;
        const expect = (face) => liarCount(own, face, wild) + unknown * chance;
        const slack = level === 1 ? 1.6 : level === 3 ? 0.4 : 0.9;
        if (previous && previous.count > expect(previous.face) + slack) {
            return { action: "challenge" };
        }
        const faces = liarFaces(wild);
        let bestFace = faces[0];
        for (const face of faces) {
            if (expect(face) > expect(bestFace) || (expect(face) === expect(bestFace) && rng() < 0.5)) {
                bestFace = face;
            }
        }
        let bid;
        if (!previous) {
            const base = liarMinBid(players, wild);
            bid = { count: Math.max(base.count, Math.floor(expect(bestFace))), face: bestFace };
        } else {
            bid = liarValidBid(previous, { count: previous.count, face: bestFace }, totalDice, wild)
                ? { count: previous.count, face: bestFace }
                : { count: previous.count + 1, face: bestFace };
            // 簡單的電腦偶爾虛張聲勢，多喊一個。
            if (level === 1 && rng() < 0.25) {
                bid = { count: bid.count + 1, face: bid.face };
            }
        }
        if (bid.count > totalDice) {
            return previous ? { action: "challenge" } : { action: "bid", bid: { count: totalDice, face: bestFace } };
        }
        if (previous && bid.count > expect(bid.face) + slack + 0.6) {
            return { action: "challenge" };
        }
        return { action: "bid", bid };
    }

    // ---------- 博狀元 ----------

    const SCHOLAR_AWARDS = [
        { key: "zhuangyuan", name: "狀元", stock: 1 },
        { key: "duitang", name: "對堂", stock: 2 },
        { key: "sanhong", name: "三紅", stock: 4 },
        { key: "sijin", name: "四進", stock: 8 },
        { key: "erju", name: "二舉", stock: 16 },
        { key: "yixiu", name: "一秀", stock: 32 }
    ];

    // 判 6 顆骰子能拿什麼。狀元有分高低（rank 越大越大），後來更大的狀元可以搶走。
    function evaluateScholar(dice) {
        const map = counts(dice);
        const fours = map[4];
        const rest = sum(dice.filter((value) => value !== 4));
        const top = Math.max(...map);
        const topFace = map.indexOf(top);
        const zy = (title, level) => ({
            awards: ["zhuangyuan"],
            title,
            rank: level * 100 + rest
        });
        if (fours === 4 && map[1] === 2) {
            return zy("狀元插金花", 7);
        }
        if (fours === 6) {
            return zy("六杯紅", 6);
        }
        if (map[1] === 6) {
            return zy("遍地錦", 5);
        }
        if (top === 6) {
            return zy("六杯黑", 4);
        }
        if (fours === 5) {
            return zy("五紅", 3);
        }
        if (top === 5) {
            return zy("五子登科", 2);
        }
        if (fours === 4) {
            return zy("四紅（狀元）", 1);
        }
        if ([1, 2, 3, 4, 5, 6].every((face) => map[face] === 1)) {
            return { awards: ["duitang"], title: "對堂", rank: 0 };
        }
        if (fours === 3) {
            return { awards: ["sanhong"], title: "三紅", rank: 0 };
        }
        if (top === 4 && topFace !== 4) {
            // 四進帶二舉／帶一秀，兩樣都拿。
            if (fours === 2) {
                return { awards: ["sijin", "erju"], title: "四進帶二舉", rank: 0 };
            }
            if (fours === 1) {
                return { awards: ["sijin", "yixiu"], title: "四進帶一秀", rank: 0 };
            }
            return { awards: ["sijin"], title: "四進", rank: 0 };
        }
        if (fours === 2) {
            return { awards: ["erju"], title: "二舉", rank: 0 };
        }
        if (fours === 1) {
            return { awards: ["yixiu"], title: "一秀", rank: 0 };
        }
        return { awards: [], title: "沒中", rank: 0 };
    }

    function scholarStock() {
        return Object.fromEntries(SCHOLAR_AWARDS.map((award) => [award.key, award.stock]));
    }

    // 套用一次擲骰：扣獎項庫存；狀元只有一個，比目前持有者大才換人。
    // 回傳 { gained: [key...], stolen: 被搶走的人 }。state 會被修改。
    function applyScholar(state, seat, result) {
        const gained = [];
        let stolen = null;
        for (const key of result.awards) {
            if (key === "zhuangyuan") {
                if (!state.champion || result.rank > state.champion.rank) {
                    stolen = state.champion ? state.champion.seat : null;
                    state.champion = { seat, rank: result.rank, title: result.title };
                    gained.push(key);
                }
                continue;
            }
            if (state.stock[key] > 0) {
                state.stock[key] -= 1;
                gained.push(key);
            }
        }
        return { gained, stolen };
    }

    // 狀元以外的獎項都發完就結束。
    function scholarFinished(stock) {
        return SCHOLAR_AWARDS.every((award) => award.key === "zhuangyuan" || stock[award.key] === 0);
    }

    // ---------- 快艇骰子 ----------

    const YACHT_CATEGORIES = [
        { key: "ones", name: "1 點", upper: true },
        { key: "twos", name: "2 點", upper: true },
        { key: "threes", name: "3 點", upper: true },
        { key: "fours", name: "4 點", upper: true },
        { key: "fives", name: "5 點", upper: true },
        { key: "sixes", name: "6 點", upper: true },
        { key: "threeKind", name: "三條", upper: false },
        { key: "fourKind", name: "四條", upper: false },
        { key: "fullHouse", name: "葫蘆", upper: false },
        { key: "smallStraight", name: "小順", upper: false },
        { key: "largeStraight", name: "大順", upper: false },
        { key: "yacht", name: "快艇", upper: false },
        { key: "chance", name: "機會", upper: false }
    ];
    const YACHT_BONUS_LINE = 63;
    const YACHT_BONUS = 35;

    function hasRun(map, length) {
        let run = 0;
        for (let face = 1; face <= 6; face += 1) {
            run = map[face] > 0 ? run + 1 : 0;
            if (run >= length) {
                return true;
            }
        }
        return false;
    }

    function yachtScore(dice, key) {
        const map = counts(dice);
        const total = sum(dice);
        const top = Math.max(...map);
        const upper = ["ones", "twos", "threes", "fours", "fives", "sixes"].indexOf(key);
        if (upper >= 0) {
            return map[upper + 1] * (upper + 1);
        }
        switch (key) {
            case "threeKind":
                return top >= 3 ? total : 0;
            case "fourKind":
                return top >= 4 ? total : 0;
            case "fullHouse":
                return map.includes(3) && map.includes(2) ? 25 : 0;
            case "smallStraight":
                return hasRun(map, 4) ? 30 : 0;
            case "largeStraight":
                return hasRun(map, 5) ? 40 : 0;
            case "yacht":
                return top === 5 ? 50 : 0;
            case "chance":
                return total;
            default:
                return 0;
        }
    }

    // sheet：{ key: 分數 }，沒填的不在裡面。
    function yachtTotals(sheet) {
        let upper = 0;
        let lower = 0;
        for (const category of YACHT_CATEGORIES) {
            const value = sheet[category.key];
            if (typeof value !== "number") {
                continue;
            }
            if (category.upper) {
                upper += value;
            } else {
                lower += value;
            }
        }
        const bonus = upper >= YACHT_BONUS_LINE ? YACHT_BONUS : 0;
        return { upper, bonus, lower, total: upper + bonus + lower };
    }

    function yachtOpen(sheet) {
        return YACHT_CATEGORIES.filter((category) => typeof sheet[category.key] !== "number").map((category) => category.key);
    }

    // 電腦保留哪幾顆（回傳 index）：有順子機會就留順子，否則留最多的點數。
    function yachtBotKeep(dice, sheet) {
        const map = counts(dice);
        const open = yachtOpen(sheet);
        const straightOpen = open.includes("largeStraight") || open.includes("smallStraight");
        if (straightOpen) {
            for (const run of [[2, 3, 4, 5], [1, 2, 3, 4], [3, 4, 5, 6]]) {
                const hit = run.filter((face) => map[face] > 0).length;
                if (hit === 4) {
                    const keep = [];
                    const used = new Set();
                    dice.forEach((value, index) => {
                        if (run.includes(value) && !used.has(value)) {
                            used.add(value);
                            keep.push(index);
                        }
                    });
                    return keep;
                }
            }
        }
        let face = 6;
        for (let f = 6; f >= 1; f -= 1) {
            if (map[f] > map[face]) {
                face = f;
            }
        }
        return dice.map((value, index) => (value === face ? index : -1)).filter((index) => index >= 0);
    }

    // 電腦選格子：分數最高的；全部 0 分時犧牲最不可惜的格子。
    function yachtBotPick(dice, sheet) {
        const open = yachtOpen(sheet);
        const sacrifice = ["ones", "yacht", "twos", "largeStraight", "fourKind", "threes", "smallStraight", "fullHouse", "fours", "threeKind", "fives", "sixes", "chance"];
        let best = null;
        let bestValue = -1;
        for (const key of open) {
            let value = yachtScore(dice, key);
            // 機會留到後面用，避免太早填掉。
            if (key === "chance" && open.length > 3) {
                value -= 8;
            }
            if (value > bestValue) {
                best = key;
                bestValue = value;
            }
        }
        if (bestValue <= 0) {
            return sacrifice.find((key) => open.includes(key));
        }
        return best;
    }

    // ---------- 豬骰 ----------

    // 電腦在本回合累積到 holdAt 分、或已經夠贏時停手。
    function pigBotHolds(turnTotal, score, target, holdAt) {
        return score + turnTotal >= target || turnTotal >= (holdAt || 20);
    }

    // ---------- 保存資料檢查 ----------

    const DEFAULT_PLAYERS = [
        { name: "我", bot: false, level: 2 },
        { name: "阿福", bot: true, level: 2 },
        { name: "小布", bot: true, level: 2 }
    ];

    function cleanName(value, fallback) {
        const text = String(value || "").trim().slice(0, MAX_NAME);
        return text || fallback;
    }

    function sanitizeState(raw) {
        const data = raw && typeof raw === "object" ? raw : {};
        const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
        const startChips = clampInt(settings.startChips, 100, 100000, 5000);
        let players = Array.isArray(data.players) ? data.players.slice(0, MAX_PLAYERS) : [];
        players = players
            .filter((player) => player && typeof player === "object")
            .map((player, index) => ({
                name: cleanName(player.name, `玩家 ${index + 1}`),
                bot: Boolean(player.bot),
                level: clampInt(player.level, 1, 3, 2),
                chips: clampInt(player.chips, 0, 10000000, startChips)
            }));
        if (players.length < 2 || !players.some((player) => !player.bot)) {
            players = DEFAULT_PLAYERS.map((player) => Object.assign({ chips: startChips }, player));
        }
        const history = data.sicboHistory;
        return {
            game: GAMES.some((game) => game.id === data.game) ? data.game : "free",
            players,
            settings: {
                startChips,
                ante: clampInt(settings.ante, 10, 10000, 100),
                sound: settings.sound !== false,
                shake: Boolean(settings.shake),
                twoPairs: settings.twoPairs === "reroll" ? "reroll" : "high",
                tripleReroll: settings.tripleReroll !== false,
                liarWild: settings.liarWild !== false,
                pigTarget: clampInt(settings.pigTarget, 20, 500, 100),
                highLowDice: clampInt(settings.highLowDice, 1, 3, 2)
            },
            free: {
                count: clampInt(data.free && data.free.count, 1, MAX_FREE_DICE, 5),
                sides: SIDES.includes(data.free && data.free.sides) ? data.free.sides : 6
            },
            sicboBalance: clampInt(data.sicboBalance, 0, 100000000, 10000),
            sicboHistory: Array.isArray(history) ? history.filter((item) => ["大", "小", "圍"].includes(item)).slice(-20) : []
        };
    }

    function clampInt(value, min, max, fallback) {
        const number = Math.round(Number(value));
        if (!Number.isFinite(number)) {
            return fallback;
        }
        return Math.min(max, Math.max(min, number));
    }

    return {
        GAMES,
        SIDES,
        MAX_FREE_DICE,
        MAX_PLAYERS,
        MAX_NAME,
        rollDie,
        rollDice,
        sum,
        counts,
        settlePot,
        highLowLeaders,
        evaluateEighteen,
        SICBO_BETS,
        SICBO_ODDS,
        sicboWins,
        settleSicbo,
        sicboSummary,
        liarFaces,
        liarMinBid,
        liarValidBid,
        liarCount,
        liarNextBid,
        liarDecide,
        SCHOLAR_AWARDS,
        evaluateScholar,
        scholarStock,
        applyScholar,
        scholarFinished,
        YACHT_CATEGORIES,
        YACHT_BONUS_LINE,
        YACHT_BONUS,
        yachtScore,
        yachtTotals,
        yachtOpen,
        yachtBotKeep,
        yachtBotPick,
        pigBotHolds,
        sanitizeState,
        clampInt
    };
});
