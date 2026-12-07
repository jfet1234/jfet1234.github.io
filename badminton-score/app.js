/*
 * 羽球計分畫面：點左右半邊加分、復原、換邊、語音報分、新比賽設定、結果與紀錄。
 * 規則與比分全部由 core.js 從「每一球誰得分」推算，這裡只負責畫面與儲存。
 */
(function () {
    "use strict";

    const Core = window.BadmintonCore;
    const KEYS = {
        match: "badminton_score_match_v1",
        ui: "badminton_score_ui_v1",
        history: "badminton_score_history_v1"
    };
    const HISTORY_LIMIT = 30;
    // 連點保護：一球結束後短時間內的點擊不算分，一局結束後等久一點。
    const TAP_GUARD_MS = 350;
    const GAME_END_GUARD_MS = 1500;

    const $ = (selector) => document.querySelector(selector);
    const sides = { left: $('[data-side="left"]'), right: $('[data-side="right"]') };
    const setupDialog = $("#setup-dialog");
    const setupForm = $("#setup-form");
    const resultDialog = $("#result-dialog");
    const menuDialog = $("#menu-dialog");
    const historyDialog = $("#history-dialog");
    const banner = $("#banner");

    let match = null;
    let ui = { firstLeft: "a", voice: true, lastSettings: null };
    let guardUntil = 0;
    let bannerTimer = 0;
    let wakeLock = null;

    function readJson(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || "null");
        } catch {
            return null;
        }
    }

    function writeJson(key, value) {
        try {
            if (value === null) {
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, JSON.stringify(value));
            }
        } catch { /* 無法儲存時仍可計分，只是重新整理後不會保留。 */ }
    }

    function loadState() {
        const rawUi = readJson(KEYS.ui);
        if (rawUi && typeof rawUi === "object") {
            ui.firstLeft = Core.TEAMS.includes(rawUi.firstLeft) ? rawUi.firstLeft : "a";
            ui.voice = rawUi.voice !== false;
            ui.lastSettings = rawUi.lastSettings ? Core.normalizeSettings(rawUi.lastSettings) : null;
        }
        match = Core.normalizeMatch(readJson(KEYS.match));
    }

    const saveUi = () => writeJson(KEYS.ui, ui);
    const saveMatch = () => writeJson(KEYS.match, match);

    function readHistory() {
        const list = readJson(KEYS.history);
        return Array.isArray(list) ? list.filter((item) => item && Array.isArray(item.games)).slice(0, HISTORY_LIMIT) : [];
    }

    // 同一場比賽以開始時間當作編號：結束後復原再打完，只會留下最新的結果。
    function recordHistory(summary) {
        const list = readHistory().filter((item) => item.id !== match.startedAt);
        list.unshift({
            id: match.startedAt,
            mode: match.settings.mode,
            names: { a: Core.teamName(match.settings, "a"), b: Core.teamName(match.settings, "b") },
            winner: summary.winner,
            games: summary.games.map((game) => [game.a, game.b]),
            startedAt: match.startedAt,
            finishedAt: match.finishedAt
        });
        writeJson(KEYS.history, list.slice(0, HISTORY_LIMIT));
    }

    function forgetHistory(id) {
        writeJson(KEYS.history, readHistory().filter((item) => item.id !== id));
    }

    // ---------- 語音與提示 ----------

    function speak(text) {
        if (!ui.voice || !("speechSynthesis" in window)) {
            return;
        }
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text.replace(/／/g, " 和 "));
        const voices = synth.getVoices();
        const voice = voices.find((item) => item.lang === "zh-TW") || voices.find((item) => /^zh/i.test(item.lang));
        utterance.lang = voice ? voice.lang : "zh-TW";
        if (voice) {
            utterance.voice = voice;
        }
        utterance.rate = 1.05;
        synth.speak(utterance);
    }

    function showBanner(text, ms = 2600) {
        clearTimeout(bannerTimer);
        banner.textContent = text;
        banner.hidden = false;
        bannerTimer = setTimeout(() => {
            banner.hidden = true;
        }, ms);
    }

    // ---------- 畫面 ----------

    function render() {
        const summary = Core.summarize(match);
        const settings = match.settings;
        const left = Core.leftTeam(summary, ui.firstLeft);
        const live = summary.games[summary.current];
        const finished = Boolean(summary.winner);

        for (const [side, el] of Object.entries(sides)) {
            const team = side === "left" ? left : Core.other(left);
            const name = Core.teamName(settings, team);
            el.dataset.team = team;
            el.querySelector("[data-name]").textContent = name;
            el.querySelector("[data-score]").textContent = String(live[team]);
            el.dataset.serving = String(!finished && summary.server === team);
            el.querySelector("[data-serve-text]").textContent = summary.serveCourt === "right" ? "發球・右區" : "發球・左區";
            const status = Core.pointStatus(summary, settings, team);
            el.querySelector("[data-flag]").textContent = status === "match" ? "賽點" : status === "game" ? "局點" : "";
            const dots = el.querySelector("[data-games]");
            dots.replaceChildren();
            if (settings.games > 1) {
                for (let i = 0; i < Core.gamesToWin(settings); i += 1) {
                    const dot = document.createElement("i");
                    dot.dataset.won = String(i < summary.won[team]);
                    dots.append(dot);
                }
            }
            el.disabled = finished;
            el.setAttribute("aria-label", `${name} ${live[team]} 分${el.dataset.serving === "true" ? "，發球" : ""}。點一下加 1 分`);
        }

        const strip = $("#game-strip");
        strip.replaceChildren();
        summary.games.forEach((game, index) => {
            const chip = document.createElement("li");
            chip.className = "game-chip";
            chip.dataset.live = String(index === summary.current && !finished);
            const label = document.createElement("span");
            label.className = "label";
            label.textContent = Core.gameLabel(index, settings);
            chip.append(label);
            for (const team of [left, Core.other(left)]) {
                const score = document.createElement("b");
                score.dataset.team = team;
                score.dataset.lost = String(Boolean(game.winner) && game.winner !== team);
                score.textContent = String(game[team]);
                chip.append(score);
                if (team === left) {
                    chip.append(":");
                }
            }
            strip.append(chip);
        });

        $("#undo-button").disabled = match.rallies.length === 0;
        $("#voice-button").setAttribute("aria-pressed", String(ui.voice));
        renderClock();
    }

    function renderClock() {
        const end = match.finishedAt || Date.now();
        $("#clock").textContent = Core.formatDuration(end - match.startedAt);
    }

    function bump(side) {
        const el = sides[side];
        el.dataset.bump = "false";
        void el.offsetWidth;
        el.dataset.bump = "true";
    }

    // ---------- 計分 ----------

    function score(side) {
        if (!match || performance.now() < guardUntil) {
            return;
        }
        const team = sides[side].dataset.team;
        const before = Core.summarize(match);
        if (before.winner) {
            return;
        }
        match = Core.addRally(match, team, Date.now());
        const after = Core.summarize(match);
        const events = Core.eventsAfter(before, after, match.settings);
        saveMatch();
        guardUntil = performance.now() + (events.includes("gameEnd") ? GAME_END_GUARD_MS : TAP_GUARD_MS);
        if (navigator.vibrate) {
            navigator.vibrate(events.length ? [40, 60, 40] : 30);
        }
        render();
        bump(side);
        speak(Core.announce(events, after, match.settings));

        if (events.includes("matchEnd")) {
            recordHistory(after);
            setTimeout(openResult, 700);
        } else if (events.includes("gameEnd")) {
            const ended = after.games[after.current - 1];
            const w = ended.winner;
            showBanner(`${Core.gameLabel(after.current - 1, match.settings)} ${Core.teamName(match.settings, w)} ${ended[w]}:${ended[Core.other(w)]} 獲勝・交換場地`, 4000);
        } else if (events.includes("changeEnds")) {
            showBanner(events.includes("interval") ? "局中休息・交換場地" : "交換場地", 3500);
        } else if (events.includes("interval")) {
            showBanner("局中休息", 3500);
        }
    }

    function undoLast() {
        if (!match || match.rallies.length === 0) {
            return;
        }
        if (match.finishedAt) {
            forgetHistory(match.startedAt);
        }
        match = Core.undo(match);
        saveMatch();
        guardUntil = 0;
        render();
        const text = Core.callScore(Core.summarize(match), match.settings);
        showBanner(`已復原・${text}`, 1800);
        speak(text);
    }

    // ---------- 新比賽 ----------

    function fillSetup(settings) {
        const form = setupForm.elements;
        form.mode.value = settings.mode;
        form.points.value = String(settings.points);
        form.games.value = String(settings.games);
        form.firstServer.value = settings.firstServer;
        form.deuce.checked = settings.deuce;
        form.voice.checked = ui.voice;
        for (const team of Core.TEAMS) {
            form[`${team}0`].value = settings.names[team][0];
            form[`${team}1`].value = settings.names[team][1];
        }
        syncSetup();
    }

    function syncSetup() {
        const form = setupForm.elements;
        setupForm.dataset.mode = form.mode.value;
        const points = Number(form.points.value);
        const cap = Core.capOf({ points, deuce: true });
        setupForm.querySelector("[data-deuce-text]").textContent = `${points - 1} 平要領先 2 分，最多到 ${cap} 分`;
    }

    function readSetup() {
        const form = setupForm.elements;
        return Core.normalizeSettings({
            mode: form.mode.value,
            points: Number(form.points.value),
            games: Number(form.games.value),
            deuce: form.deuce.checked,
            firstServer: form.firstServer.value,
            names: {
                a: [form.a0.value, form.a1.value],
                b: [form.b0.value, form.b1.value]
            }
        });
    }

    function openSetup() {
        fillSetup(match ? match.settings : ui.lastSettings || Core.defaultSettings());
        closeDialogs();
        setupDialog.showModal();
    }

    function startMatch(settings) {
        match = Core.createMatch(settings, Date.now());
        ui.firstLeft = "a";
        ui.lastSettings = match.settings;
        saveUi();
        saveMatch();
        guardUntil = 0;
        render();
        requestWakeLock();
        const server = Core.teamName(match.settings, match.settings.firstServer);
        showBanner(`比賽開始・${server}發球`, 2200);
        speak(`比賽開始，${server}發球`);
    }

    function inProgress() {
        return match && match.rallies.length > 0 && !match.finishedAt;
    }

    // ---------- 對話框 ----------

    function closeDialogs() {
        for (const dialog of [setupDialog, resultDialog, menuDialog, historyDialog]) {
            if (dialog.open) {
                dialog.close();
            }
        }
    }

    function openResult() {
        const summary = Core.summarize(match);
        if (!summary.winner) {
            return;
        }
        const settings = match.settings;
        const w = summary.winner;
        $("#result-winner").textContent = `${Core.teamName(settings, w)} 獲勝`;
        $("#result-winner").style.color = `var(--hub-bm-${w})`;
        for (const team of Core.TEAMS) {
            resultDialog.querySelector(`[data-result-name="${team}"]`).textContent = Core.teamName(settings, team);
        }
        const body = $("#result-body");
        body.replaceChildren();
        summary.games.forEach((game, index) => {
            const row = document.createElement("tr");
            const label = document.createElement("td");
            label.textContent = Core.gameLabel(index, settings);
            row.append(label);
            for (const team of Core.TEAMS) {
                const cell = document.createElement("td");
                cell.dataset.team = team;
                cell.dataset.won = String(game.winner === team);
                cell.textContent = String(game[team]);
                row.append(cell);
            }
            const time = document.createElement("td");
            time.textContent = Core.formatDuration(game.endedAt - game.startedAt);
            row.append(time);
            body.append(row);
        });
        const rallies = match.rallies.length;
        $("#result-meta").textContent = `總時間 ${Core.formatDuration(match.finishedAt - match.startedAt)}・共 ${rallies} 球`;
        closeDialogs();
        resultDialog.showModal();
    }

    function renderHistory() {
        const list = $("#history-list");
        list.replaceChildren();
        const items = readHistory();
        if (items.length === 0) {
            const empty = document.createElement("li");
            empty.className = "muted";
            empty.textContent = "還沒有打完的比賽。";
            list.append(empty);
        }
        for (const item of items) {
            const li = document.createElement("li");
            const names = item.names || { a: "A 隊", b: "B 隊" };
            const who = document.createElement("div");
            who.className = "who";
            who.textContent = `${names[item.winner] || ""} 勝　${names.a} vs ${names.b}`;
            const scores = document.createElement("div");
            scores.className = "scores";
            scores.textContent = item.games.map((game) => `${game[0]}:${game[1]}`).join("、");
            const when = document.createElement("div");
            when.className = "when";
            const date = new Date(item.startedAt);
            const duration = Core.formatDuration((item.finishedAt || item.startedAt) - item.startedAt);
            when.textContent = `${date.toLocaleDateString("zh-TW")} ${date.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" })}・${item.mode === "doubles" ? "雙打" : "單打"}・${duration}`;
            li.append(who, scores, when);
            list.append(li);
        }
        $("#history-clear").disabled = items.length === 0;
    }

    // ---------- 螢幕常亮 ----------

    async function requestWakeLock() {
        if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || wakeLock) {
            return;
        }
        try {
            wakeLock = await navigator.wakeLock.request("screen");
            wakeLock.addEventListener("release", () => {
                wakeLock = null;
            });
        } catch { /* 省電模式或瀏覽器不支援時略過。 */ }
    }

    // ---------- 事件 ----------

    for (const [side, el] of Object.entries(sides)) {
        el.addEventListener("click", () => score(side));
    }

    $("#undo-button").addEventListener("click", undoLast);
    $("#swap-button").addEventListener("click", () => {
        ui.firstLeft = Core.other(ui.firstLeft);
        saveUi();
        render();
    });
    $("#voice-button").addEventListener("click", () => {
        ui.voice = !ui.voice;
        saveUi();
        render();
        if (ui.voice) {
            speak(Core.callScore(Core.summarize(match), match.settings));
        } else if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
    });
    $("#menu-button").addEventListener("click", () => menuDialog.showModal());
    $("#menu-new").addEventListener("click", openSetup);
    $("#menu-history").addEventListener("click", () => {
        renderHistory();
        menuDialog.close();
        historyDialog.showModal();
    });
    menuDialog.querySelector("[data-theme-toggle]").addEventListener("click", () => menuDialog.close());
    $("#history-clear").addEventListener("click", () => {
        if (confirm("確定要清除全部比賽紀錄？")) {
            writeJson(KEYS.history, null);
            renderHistory();
        }
    });

    $("#undo-last").addEventListener("click", () => {
        resultDialog.close();
        undoLast();
    });
    $("#new-from-result").addEventListener("click", openSetup);
    $("#rematch").addEventListener("click", () => {
        resultDialog.close();
        startMatch(match.settings);
    });

    setupForm.addEventListener("change", syncSetup);
    setupForm.addEventListener("submit", (event) => {
        if (inProgress() && !confirm("目前的比賽還沒打完，確定要開新比賽？")) {
            event.preventDefault();
            return;
        }
        ui.voice = setupForm.elements.voice.checked;
        startMatch(readSetup());
    });
    // 第一次開啟就關掉設定時，用預設值開一場，畫面才有東西可以點。
    setupDialog.addEventListener("close", () => {
        if (!match) {
            startMatch(ui.lastSettings || Core.defaultSettings());
        }
    });

    for (const button of document.querySelectorAll("[data-close]")) {
        button.addEventListener("click", () => button.closest("dialog").close());
    }

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) {
            return;
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
            event.preventDefault();
            score("left");
        } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
            event.preventDefault();
            score("right");
        } else if (event.key === "Backspace" || event.key === "z" || event.key === "Z") {
            event.preventDefault();
            undoLast();
        }
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            requestWakeLock();
        }
    });

    // 語音清單在部分瀏覽器是非同步載入，先觸發一次讓第一次報分就有中文語音。
    if ("speechSynthesis" in window) {
        window.speechSynthesis.getVoices();
    }

    // 發佈到 Netlify 的版本（build_netlify.py 會加上 data-standalone）才註冊離線快取。
    if (document.documentElement.hasAttribute("data-standalone") && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    loadState();
    if (match) {
        render();
        requestWakeLock();
        if (match.finishedAt) {
            openResult();
        }
    } else {
        openSetup();
    }
    setInterval(() => {
        if (match && !match.finishedAt) {
            renderClock();
        }
    }, 1000);
})();
