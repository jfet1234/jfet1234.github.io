/*
 * 記分板分頁：開局、記每一把（可從計算機帶入台數）、修改刪除、結算與匯出。
 * 牌局存在 mahjong_tw_game_v1；莊家、連莊、圈風每次都由 game.js 從頭重播算出。
 */
(function () {
    "use strict";

    const UI = window.MahjongTwUI;
    const Game = window.MahjongTwGame;
    const { Core, $, escapeHtml, money, icon } = UI;
    const GAME_KEY = "mahjong_tw_game_v1";

    let game = Game.normalizeGame(UI.load(GAME_KEY));
    let draft = emptyDraft();
    let editingId = null;
    let armedDelete = null;
    let endArmed = false;

    function emptyDraft() {
        return { result: "win", winner: null, winType: "self", discarder: null, baseTai: 0, note: "" };
    }

    function saveGame() {
        UI.save(GAME_KEY, game);
    }

    function name(player) {
        return escapeHtml(game.players[player]);
    }

    function signed(amount) {
        const text = money(Math.abs(amount));
        if (amount > 0) return `<b class="pos">+${text}</b>`;
        if (amount < 0) return `<b class="neg">−${text}</b>`;
        return "<b>0</b>";
    }

    function seatTile(wind, extra = "") {
        return `<span class="seat-tile ${extra}">${wind}</span>`;
    }

    // 正在記（或修改）的這一把，當時的莊家、連莊、圈風
    function situation(replayed) {
        if (editingId) {
            const hand = replayed.hands.find((item) => item.id === editingId);
            return { no: hand.no, wind: hand.wind, dealer: hand.dealer, streak: hand.streak };
        }
        return { no: replayed.hands.length + 1, wind: replayed.state.wind, dealer: replayed.state.dealer, streak: replayed.state.streak };
    }

    function draftHand() {
        return Game.normalizeHand({ ...draft, id: editingId || "draft" });
    }

    function handsWithDraft() {
        const hand = draftHand();
        if (!hand) return null;
        if (editingId) return game.hands.map((item) => (item.id === editingId ? hand : item));
        return [...game.hands, hand];
    }

    function draftError() {
        if (draft.result === "draw") return "";
        if (draft.winner === null) return "請選誰胡。";
        if (draft.winType === "discard" && draft.discarder === null) return "請選誰放槍。";
        return "";
    }

    function seg(container, items, value) {
        $(container).innerHTML = items.map((item) => `<button type="button" data-value="${item.value}" class="${item.value === value ? "active" : ""}" aria-pressed="${item.value === value}"${item.disabled ? " disabled" : ""}>${item.label}</button>`).join("");
    }

    function renderSetup() {
        const profile = UI.profile();
        const rules = profile.options;
        if (document.activeElement !== $("setup-base")) $("setup-base").value = UI.settings.money.base;
        if (document.activeElement !== $("setup-tai")) $("setup-tai").value = UI.settings.money.perTai;
        $("setup-rules").textContent = `家規「${profile.name}」：莊家 ${profile.tai.dealer} 台、連莊每次 ${profile.tai.streak} 台；閒家自摸時莊家${rules.dealerOnSelfDraw ? "多付莊家台" : "不多付"}；流局${rules.drawKeepsDealer ? "莊家連莊" : "換下一家當莊"}。`;
    }

    function renderForm(replayed) {
        const now = situation(replayed);
        const dealerName = name(now.dealer);
        const seats = [0, 1, 2, 3].map((player) => Game.seatWind(player, now.dealer));
        $("hand-form-title").textContent = editingId ? `修改第 ${now.no} 把` : `記第 ${now.no} 把`;
        seg("hand-result", [{ value: "win", label: "有人胡" }, { value: "draw", label: "流局" }], draft.result);
        document.querySelectorAll("[data-win-only]").forEach((row) => { row.hidden = draft.result !== "win"; });
        seg("hand-winner", game.players.map((_, player) => ({ value: player, label: `${seatTile(seats[player], `small${draft.winner === player ? " red" : ""}`)}${name(player)}${player === now.dealer ? "<span class=\"dealer-badge\">莊</span>" : ""}` })), draft.winner);
        seg("hand-type", [{ value: "self", label: "自摸" }, { value: "discard", label: "別人放槍" }], draft.winType);
        $("hand-discarder-field").hidden = draft.result !== "win" || draft.winType !== "discard";
        seg("hand-discarder", game.players.map((_, player) => ({ value: player, label: `${seatTile(seats[player], "small")}${name(player)}`, disabled: player === draft.winner })), draft.discarder);
        if (document.activeElement !== $("hand-tai")) $("hand-tai").value = draft.baseTai;
        if (document.activeElement !== $("hand-note")) $("hand-note").value = draft.note;
        $("hand-note-count").textContent = `${draft.note.length} / 200`;
        const extra = Game.dealerExtra(game, now.streak);
        $("hand-tai-hint").textContent = `不含莊家台：莊家 ${game.players[now.dealer]}${now.streak ? ` 連${now.streak}` : ""} 的莊家台 ${extra} 台會自動加。`;
        $("hand-cancel").hidden = !editingId;
        $("hand-save-text").textContent = editingId ? "儲存修改" : "記下這一把";

        const error = draftError();
        $("hand-error").textContent = "";
        const hands = error ? null : handsWithDraft();
        if (!hands) {
            $("hand-preview").innerHTML = "";
            return;
        }
        const preview = Game.replay({ ...game, hands }).hands[now.no - 1];
        const lines = preview.result === "draw"
            ? `流局，${game.drawKeepsDealer ? `莊家 ${dealerName} 連莊` : "換下一家當莊"}。`
            : `${preview.lines.map((line) => `${name(line.payer)} → ${name(preview.winner)} <b>${money(line.amount)}</b> 元`).join("；")}`;
        $("hand-preview").innerHTML = `${icon("bulb")}<span><b class="preview-label">即時預覽：</b>${lines}</span>`;
    }

    function render() {
        $("game-setup").hidden = Boolean(game);
        $("game-board").hidden = !game;
        if (!game) {
            renderSetup();
            return;
        }
        const replayed = Game.replay(game);
        const { state } = replayed;
        $("game-state").textContent = `${Core.WINDS[state.wind]}風圈 · 第 ${replayed.hands.length + 1} 把 · 莊家 ${game.players[state.dealer]}${state.streak ? ` 連 ${state.streak}` : ""}`;
        $("game-meta").textContent = `${money(game.money.base)} 底 ${money(game.money.perTai)} 台 · 第 ${state.round} 將${state.finishedRounds ? `（已打完 ${state.finishedRounds} 將）` : ""} · 莊家 ${game.dealerTai} 台、連莊每次 ${game.streakTai} 台`;
        $("game-players").innerHTML = game.players.map((_, player) => `<div class="player-card${player === state.dealer ? " dealer" : ""}">${seatTile(state.seats[player], replayed.totals[player] > 0 ? "red" : "")}<span class="player-name">${name(player)}${player === state.dealer ? "<span class=\"dealer-badge\">莊</span>" : ""}</span><span class="player-total">${signed(replayed.totals[player])}</span></div>`).join("");
        renderForm(replayed);

        const transfers = Game.settle(replayed.totals);
        const rows = game.players.map((_, player) => `<tr><td>${seatTile(state.seats[player], "small")}${name(player)}${player === state.dealer ? "（莊家）" : ""}</td><td>${signed(replayed.totals[player])} 元</td></tr>`).join("");
        const ways = transfers.length ? `怎麼付：${transfers.map((item) => `${name(item.from)} → ${name(item.to)} ${money(item.amount)} 元`).join("；")}` : "目前大家打平。";
        $("game-settle").innerHTML = `<table class="mj-table settle-table"><thead><tr><th>本局收付（共 ${replayed.hands.length} 把）</th><th>累計</th></tr></thead><tbody>${rows}</tbody></table><p class="settle-ways">${ways}</p>`;
        $("history-count").textContent = `共 ${replayed.hands.length} 把`;
        $("game-history").innerHTML = replayed.hands.slice().reverse().map((hand) => {
            const armed = armedDelete === hand.id;
            const what = hand.result === "draw" ? "—" : `${name(hand.winner)} ${hand.winType === "self" ? "自摸" : `胡（${name(hand.discarder)}放槍）`}`;
            const situationText = `${Core.WINDS[hand.wind % 4]}風圈 · 莊 ${name(hand.dealer)}${hand.streak ? ` 連${hand.streak}` : ""}`;
            return `<tr class="${hand.id === editingId ? "editing" : ""}"><td>第 ${hand.no} 把<small>${situationText}</small></td><td><span class="result-badge${hand.result === "draw" ? " draw" : ""}">${hand.result === "draw" ? "流局" : "有人胡"}</span></td><td>${what}${hand.note ? `<small>${escapeHtml(hand.note)}</small>` : ""}</td><td>${hand.result === "draw" ? "—" : `${hand.baseTai} 台`}</td><td class="actions"><button type="button" data-edit="${hand.id}">修改</button><button type="button" data-delete="${hand.id}">${armed ? "確定刪除？" : "刪除"}</button></td></tr>`;
        }).join("") || "<tr><td colspan=\"5\" class=\"hint\">還沒有記錄。</td></tr>";
        $("game-end").textContent = endArmed ? "再按一次確定結束（記錄會清掉）" : "結束這局，重新開始";
    }

    $("game-setup").addEventListener("submit", (event) => {
        event.preventDefault();
        const players = [...document.querySelectorAll("[data-player]")].map((field) => field.value);
        const profile = UI.profile();
        game = Game.createGame({
            players,
            firstDealer: 0,
            money: { base: $("setup-base").value, perTai: $("setup-tai").value },
            tai: profile.tai,
            options: profile.options
        });
        draft = emptyDraft();
        editingId = null;
        saveGame();
        render();
    });

    $("hand-form").addEventListener("click", (event) => {
        const button = event.target.closest(".seg button");
        if (button) {
            const group = button.parentElement.id;
            const value = button.dataset.value;
            if (group === "hand-result") draft.result = value;
            if (group === "hand-winner") {
                draft.winner = Number(value);
                if (draft.discarder === draft.winner) draft.discarder = null;
            }
            if (group === "hand-type") draft.winType = value;
            if (group === "hand-discarder") draft.discarder = Number(value);
            render();
            return;
        }
        const step = event.target.closest("#hand-tai-stepper button");
        if (step) {
            draft.baseTai = Math.max(0, Math.min(999, (Number(draft.baseTai) || 0) + Number(step.dataset.step)));
            render();
        }
    });
    $("hand-tai").addEventListener("input", (event) => {
        draft.baseTai = Math.max(0, Math.min(999, Math.floor(Number(event.target.value) || 0)));
        render();
    });
    $("hand-note").addEventListener("input", (event) => {
        draft.note = event.target.value;
        render();
    });
    $("hand-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const error = draftError();
        if (error) {
            $("hand-error").textContent = error;
            return;
        }
        game.hands = handsWithDraft().map((hand) => (hand.id === "draft" ? { ...hand, id: `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` } : hand));
        draft = emptyDraft();
        editingId = null;
        armedDelete = null;
        saveGame();
        render();
    });
    $("hand-cancel").addEventListener("click", () => {
        draft = emptyDraft();
        editingId = null;
        render();
    });
    $("hand-calc").addEventListener("click", () => {
        const error = draftError();
        if (error) {
            $("hand-error").textContent = error;
            return;
        }
        const now = situation(Game.replay(game));
        const winnerName = game.players[draft.winner];
        const how = draft.winType === "self" ? "自摸" : `胡 ${game.players[draft.discarder]} 放槍`;
        UI.calc.link({
            title: `幫記分板第 ${now.no} 把算台`,
            text: `${winnerName} ${how}。算好按「記到牌局」，只帶回不含莊家台的台數。`,
            context: {
                winnerIsDealer: draft.winner === now.dealer,
                seatWind: Game.seatWind(draft.winner, now.dealer),
                roundWind: Core.WINDS[now.wind % 4],
                streak: now.streak,
                winType: draft.winType,
                discarderIsDealer: draft.winType === "discard" && draft.discarder === now.dealer
            },
            onRecord: ({ baseTai, summary }) => {
                draft.baseTai = baseTai;
                if (!draft.note) draft.note = summary;
                UI.go("game");
                render();
            }
        });
        UI.go("calc");
    });

    $("game-history").addEventListener("click", (event) => {
        const edit = event.target.closest("[data-edit]");
        if (edit) {
            const hand = game.hands.find((item) => item.id === edit.dataset.edit);
            editingId = hand.id;
            draft = { ...emptyDraft(), ...hand, winner: hand.winner ?? null, discarder: hand.discarder ?? null };
            armedDelete = null;
            render();
            $("hand-form").scrollIntoView({ block: "start" });
            return;
        }
        const remove = event.target.closest("[data-delete]");
        if (remove) {
            if (armedDelete !== remove.dataset.delete) {
                armedDelete = remove.dataset.delete;
                render();
                return;
            }
            game.hands = game.hands.filter((hand) => hand.id !== armedDelete);
            if (editingId === armedDelete) {
                editingId = null;
                draft = emptyDraft();
            }
            armedDelete = null;
            saveGame();
            render();
        }
    });

    $("game-copy").addEventListener("click", async () => {
        const text = Game.exportText(game, Game.replay(game));
        try {
            await navigator.clipboard.writeText(text);
            $("game-copy-msg").textContent = "已複製結算文字，可以貼到 LINE。";
        } catch {
            $("game-copy-msg").innerHTML = `瀏覽器不讓自動複製，請手動複製：<textarea class="export-text" rows="8" readonly>${escapeHtml(text)}</textarea>`;
        }
    });
    $("game-csv").addEventListener("click", () => {
        const csv = Game.exportCsv(game, Game.replay(game));
        const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
        const date = new Date(game.createdAt);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `麻將記分-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        $("game-copy-msg").textContent = "已下載 CSV。";
    });
    $("game-end").addEventListener("click", () => {
        if (!endArmed) {
            endArmed = true;
            render();
            return;
        }
        const names = game.players;
        endArmed = false;
        game = null;
        draft = emptyDraft();
        editingId = null;
        saveGame();
        document.querySelectorAll("[data-player]").forEach((field, index) => { field.value = /^玩家\d$/.test(names[index]) ? "" : names[index]; });
        render();
    });

    UI.on("settings", () => { if (!game) renderSetup(); });
    render();
})();
