/*
 * 牌局記分板的純邏輯。牌局只存「開局設定＋每一把的結果」，莊家、連莊、圈風、輸贏都由 replay 重新算出，
 * 所以修改或刪除中間任何一把，後面都會跟著更正。Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./core.js"));
    } else {
        root.MahjongTwGame = factory(root.MahjongTwCore);
    }
})(typeof self !== "undefined" ? self : this, function (Core) {
    "use strict";

    const WINDS = Core.WINDS;

    // 開局時把家規裡跟記分有關的數字存一份，之後改家規不會改到打過的牌局
    function createGame({ players, firstDealer = 0, money, tai, options, now = new Date() }) {
        const table = Core.normalizeTai(tai);
        const rules = Core.normalizeOptions(options);
        return {
            version: 1,
            createdAt: now.toISOString(),
            players: [0, 1, 2, 3].map((index) => String((players || [])[index] || "").trim() || `玩家${index + 1}`),
            firstDealer: [0, 1, 2, 3].includes(firstDealer) ? firstDealer : 0,
            money: Core.normalizeMoney(money),
            dealerTai: table.dealer,
            streakTai: table.streak,
            dealerOnSelfDraw: rules.dealerOnSelfDraw,
            drawKeepsDealer: rules.drawKeepsDealer,
            hands: []
        };
    }

    // 讀存檔時過濾壞資料；不合法的整局回傳 null
    function normalizeGame(saved) {
        if (!saved || typeof saved !== "object" || !Array.isArray(saved.players) || saved.players.length !== 4) return null;
        const game = createGame({
            players: saved.players,
            firstDealer: saved.firstDealer,
            money: saved.money,
            tai: { dealer: saved.dealerTai, streak: saved.streakTai },
            options: { dealerOnSelfDraw: saved.dealerOnSelfDraw, drawKeepsDealer: saved.drawKeepsDealer }
        });
        if (typeof saved.createdAt === "string") game.createdAt = saved.createdAt;
        game.hands = (Array.isArray(saved.hands) ? saved.hands : []).map(normalizeHand).filter(Boolean);
        return game;
    }

    function normalizeHand(hand) {
        if (!hand || typeof hand !== "object") return null;
        const id = typeof hand.id === "string" && hand.id ? hand.id : `h${Math.random().toString(36).slice(2, 9)}`;
        const note = typeof hand.note === "string" ? hand.note.slice(0, 200) : "";
        if (hand.result === "draw") return { id, result: "draw", note };
        const winner = Number(hand.winner);
        if (hand.result !== "win" || ![0, 1, 2, 3].includes(winner)) return null;
        const winType = hand.winType === "self" ? "self" : "discard";
        const discarder = Number(hand.discarder);
        if (winType === "discard" && (![0, 1, 2, 3].includes(discarder) || discarder === winner)) return null;
        const baseTai = Math.max(0, Math.min(999, Math.floor(Number(hand.baseTai) || 0)));
        return { id, result: "win", winner, winType, discarder: winType === "discard" ? discarder : null, baseTai, note };
    }

    // 莊家台（含連莊）：莊家 1 台＋每連一次的台數
    function dealerExtra(game, streak) {
        return game.dealerTai + game.streakTai * streak;
    }

    function seatWind(player, dealer) {
        return WINDS[(player - dealer + 4) % 4];
    }

    // 從頭重播：每一把附上當時的圈風、莊家、連莊，以及四家的輸贏
    function replay(game) {
        const state = { wind: 0, dealer: game.firstDealer, streak: 0 };
        const totals = [0, 0, 0, 0];
        const hands = game.hands.map((hand, index) => {
            const before = { no: index + 1, wind: state.wind, dealer: state.dealer, streak: state.streak };
            const deltas = [0, 0, 0, 0];
            const lines = [];
            let keepDealer;
            if (hand.result === "draw") {
                keepDealer = game.drawKeepsDealer;
            } else {
                const winnerIsDealer = hand.winner === state.dealer;
                const extra = dealerExtra(game, state.streak);
                const payers = hand.winType === "self" ? [0, 1, 2, 3].filter((player) => player !== hand.winner) : [hand.discarder];
                for (const payer of payers) {
                    const involved = winnerIsDealer || (payer === state.dealer && (hand.winType === "discard" || game.dealerOnSelfDraw));
                    const tai = hand.baseTai + (involved ? extra : 0);
                    const amount = game.money.base + tai * game.money.perTai;
                    deltas[payer] -= amount;
                    deltas[hand.winner] += amount;
                    lines.push({ payer, tai, amount });
                }
                keepDealer = winnerIsDealer;
            }
            deltas.forEach((delta, player) => { totals[player] += delta; });
            if (keepDealer) {
                state.streak += 1;
            } else {
                state.dealer = (state.dealer + 1) % 4;
                state.streak = 0;
                if (state.dealer === game.firstDealer) state.wind += 1;
            }
            return { ...hand, ...before, deltas, lines };
        });
        return {
            hands,
            totals,
            state: {
                wind: state.wind % 4,
                round: Math.floor(state.wind / 4) + 1,
                // 四圈打完（北風圈結束）就是一將
                finishedRounds: Math.floor(state.wind / 4),
                dealer: state.dealer,
                streak: state.streak,
                seats: [0, 1, 2, 3].map((player) => seatWind(player, state.dealer))
            }
        };
    }

    // 結算：讓輸的人付給贏的人，筆數盡量少
    function settle(totals) {
        const creditors = totals.map((amount, player) => ({ player, amount })).filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
        const debtors = totals.map((amount, player) => ({ player, amount: -amount })).filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
        const transfers = [];
        let c = 0;
        let d = 0;
        while (c < creditors.length && d < debtors.length) {
            const amount = Math.min(creditors[c].amount, debtors[d].amount);
            if (amount > 0) transfers.push({ from: debtors[d].player, to: creditors[c].player, amount });
            creditors[c].amount -= amount;
            debtors[d].amount -= amount;
            if (creditors[c].amount === 0) c += 1;
            if (debtors[d].amount === 0) d += 1;
        }
        return transfers;
    }

    function signed(amount) {
        return amount > 0 ? `+${amount}` : String(amount);
    }

    function describeHand(game, hand) {
        const name = (player) => game.players[player];
        if (hand.result === "draw") return "流局";
        const how = hand.winType === "self" ? "自摸" : `胡 ${name(hand.discarder)} 放槍`;
        return `${name(hand.winner)} ${how} ${hand.baseTai} 台`;
    }

    // 匯出成可以貼到聊天軟體的文字
    function exportText(game, replayed, date = new Date(game.createdAt)) {
        const name = (player) => game.players[player];
        const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        const lines = [`台灣麻將記分（${day}）`, `${game.money.base} 底 ${game.money.perTai} 台，共 ${replayed.hands.length} 把`, ""];
        replayed.hands.forEach((hand) => {
            const streak = hand.streak ? ` 連${hand.streak}` : "";
            lines.push(`${hand.no}. ${WINDS[hand.wind % 4]}風圈 莊 ${name(hand.dealer)}${streak}｜${describeHand(game, hand)}${hand.note ? `（${hand.note}）` : ""}`);
        });
        lines.push("", "結算：");
        replayed.totals.forEach((amount, player) => lines.push(`${name(player)} ${signed(amount)}`));
        const transfers = settle(replayed.totals);
        if (transfers.length) {
            lines.push("", "怎麼付：");
            transfers.forEach((item) => lines.push(`${name(item.from)} → ${name(item.to)} ${item.amount}`));
        }
        return lines.join("\n");
    }

    function csvCell(value) {
        const text = String(value);
        return /[",\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
    }

    function exportCsv(game, replayed) {
        const header = ["把", "圈風", "莊家", "連莊", "結果", "備註", ...game.players];
        const rows = replayed.hands.map((hand) => [hand.no, WINDS[hand.wind % 4], game.players[hand.dealer], hand.streak, describeHand(game, hand), hand.note || "", ...hand.deltas]);
        rows.push(["合計", "", "", "", "", "", ...replayed.totals]);
        return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    }

    return { createGame, normalizeGame, normalizeHand, replay, settle, seatWind, dealerExtra, describeHand, exportText, exportCsv };
});
