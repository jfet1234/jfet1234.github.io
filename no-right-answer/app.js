/* 不能答對：設定畫面、遊戲（倒數、判定、投票、復原、暫停）、結算、音效、localStorage、
   題庫管理連結（編輯題庫、這題有問題、舊自訂題目匯入題庫）。 */
(() => {
    "use strict";

    const Core = window.NoRightCore;
    const STORAGE_KEY = "noright_v1";
    const GAME = "no-right-answer";
    // 匯入成功後重新載入頁面時，這一次不要再問剩下沒通過檢查的舊題目（sessionStorage，只用一次）。
    const LEGACY_SKIP_KEY = "noright_legacy_skip";
    const DOT_COLORS = 8;
    const RING_LENGTH = 2 * Math.PI * 54;

    const $ = (id) => document.getElementById(id);
    const el = {
        setup: $("setup"),
        play: $("play"),
        result: $("result"),
        sound: $("sound-toggle"),
        playerCount: $("player-count"),
        playerList: $("player-list"),
        addPlayer: $("add-player"),
        levelList: $("level-list"),
        categoryList: $("category-list"),
        secondsList: $("seconds-list"),
        editBank: $("edit-bank"),
        poolInfo: $("pool-info"),
        roundRule: $("round-rule"),
        setupProblem: $("setup-problem"),
        start: $("start-button"),
        roundLabel: $("round-label"),
        levelTag: $("level-tag"),
        topicNumber: $("topic-number"),
        report: $("report-button"),
        question: $("question"),
        topicTitle: $("topic-title"),
        ring: $("ring"),
        ringBar: $("ring-bar"),
        clock: $("clock"),
        turnLabel: $("turn-label"),
        turnName: $("turn-name"),
        turnStatus: $("turn-status"),
        answer: $("answer-input"),
        duplicate: $("duplicate-note"),
        outcome: $("outcome"),
        outcomeTitle: $("outcome-title"),
        outcomeName: $("outcome-name"),
        outcomeDetail: $("outcome-detail"),
        outcomeMeta: $("outcome-meta"),
        outcomeNext: $("outcome-next"),
        paused: $("paused"),
        resume: $("resume-button"),
        aliveCount: $("alive-count"),
        roster: $("roster"),
        answersBox: $("answers-box"),
        answerCount: $("answer-count"),
        notes: $("notes"),
        notesEmpty: $("notes-empty"),
        pause: $("pause-button"),
        refs: $("refs-button"),
        undo: $("undo-button"),
        end: $("end-button"),
        judgeActions: $("judge-actions"),
        safe: $("safe-button"),
        right: $("right-button"),
        rightLabel: $("right-label"),
        vote: $("vote-button"),
        readyActions: $("ready-actions"),
        shuffle: $("shuffle-button"),
        go: $("go-button"),
        goLabel: $("go-label"),
        winnerTitle: $("winner-title"),
        resultTopic: $("result-topic"),
        ranking: $("ranking"),
        statRounds: $("stat-rounds"),
        statAnswers: $("stat-answers"),
        statSeconds: $("stat-seconds"),
        allAnswers: $("all-answers"),
        nextTopic: $("next-topic"),
        sameTopic: $("same-topic"),
        backSetup: $("back-setup"),
        voteDialog: $("vote-dialog"),
        voteForm: $("vote-form"),
        voteRound: $("vote-round"),
        voteWho: $("vote-who"),
        voteInput: $("vote-input"),
        voteVoters: $("vote-voters"),
        voteOutLabel: $("vote-out-label"),
        voteSafeLabel: $("vote-safe-label"),
        voteOut: $("vote-out"),
        voteSafe: $("vote-safe"),
        voteCancel: $("vote-cancel"),
        refsDialog: $("refs-dialog"),
        refsTitle: $("refs-title"),
        refsExtra: $("refs-extra"),
        refsList: $("refs-list"),
        refsClose: $("refs-close"),
        legacyDialog: $("legacy-dialog"),
        legacyMessage: $("legacy-message"),
        legacyNote: $("legacy-note"),
        legacyErrors: $("legacy-errors"),
        legacyActions: $("legacy-actions"),
        toast: $("toast")
    };

    // 舊版的自訂題目：keep 是要原樣存回 localStorage 的 custom（匯入或刪除之前不能弄丟）；
    // topics 是可以匯入的題目；selected 是舊設定有沒有勾「自訂」類別（匯入後改勾「生活」與「普通」）。
    const legacy = { keep: undefined, topics: [], selected: false };
    // 打包版（Netlify／GitHub Pages）沒有題庫管理：不載 link.js，編輯題庫、這題有問題、匯入舊題目都不出現。
    const hasBank = Boolean(window.HubBankLink);
    if (!hasBank) {
        el.editBank.closest(".option-row").hidden = true;
    }
    let settings = load();
    // 進行中的一局只放記憶體；重新整理頁面就回到設定畫面。
    let topic = null;
    let topicNumber = 0;
    let game = null;
    let history = [];
    // ready：等主持人按開始；running：倒數中；answered：已作答、停表等判定；out：顯示出局；done：結束。
    let phase = "ready";
    let pausedFrom = "";
    let remaining = 0;
    let deadline = 0;
    let lastWhole = 0;
    let frame = 0;
    let votes = { out: 0, safe: 0 };
    let voteFrom = "";
    let refsFrom = "";
    let toastTimer = 0;
    let wakeLock = null;
    let audio = null;

    function load() {
        let raw = null;
        try {
            raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch (error) {
            raw = null;
        }
        const old = Core.legacyCustom(raw);
        // 沒有可以匯入的題目（空清單或格式不對）就不再保留。
        if (old.topics.length > 0) {
            legacy.keep = raw.custom;
            legacy.topics = old.topics;
            legacy.selected = Array.isArray(raw.categories) && raw.categories.includes("custom");
        }
        return Core.normalize(raw);
    }

    function save() {
        try {
            const data = Object.assign({}, settings);
            if (legacy.keep !== undefined) {
                data.custom = legacy.keep;
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (error) {
            showToast("瀏覽器不允許存檔，設定只在這次有效");
        }
    }

    function update(next) {
        settings = next;
        save();
        renderSetup();
    }

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2600);
    }

    function icon(name) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "icon");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", `#i-${name}`);
        svg.append(use);
        return svg;
    }

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function dot(index) {
        return make("span", `dot dot-${index % DOT_COLORS}`);
    }

    /* ---------- 設定 ---------- */

    function currentPool() {
        return Core.buildPool(settings.categories, settings.levels);
    }

    function renderPlayers() {
        const total = settings.players.length;
        el.playerCount.textContent = `${total} 人．2～10 人，拖曳 ⠿ 調整順序`;
        el.playerList.replaceChildren(...settings.players.map((name, index) => {
            const row = make("li", "player-row");
            row.dataset.index = String(index);
            const grip = make("button", "grip");
            grip.type = "button";
            grip.setAttribute("aria-label", `移動 ${name}（可用上下鍵）`);
            grip.dataset.grip = String(index);
            grip.append(icon("grip"));
            const input = make("input", "player-name");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家名字`);
            input.dataset.player = String(index);
            const remove = make("button", "remove");
            remove.type = "button";
            remove.disabled = total <= Core.MIN_PLAYERS;
            remove.setAttribute("aria-label", `刪除 ${name}`);
            remove.dataset.remove = String(index);
            remove.append(icon("x"));
            row.append(grip, dot(index), input, remove);
            return row;
        }));
        el.addPlayer.disabled = total >= Core.MAX_PLAYERS;
        // 超過 6 人分兩欄，十個人也能一個畫面放完。
        el.playerList.classList.toggle("is-many", total > 6);
    }

    function chip(label, pressed, data) {
        const button = make("button", "chip");
        button.type = "button";
        button.setAttribute("aria-pressed", String(pressed));
        Object.assign(button.dataset, data);
        button.append(icon("check"), make("span", "", label));
        return button;
    }

    function renderOptions() {
        el.levelList.replaceChildren(...Core.LEVELS.map((level) => (
            chip(level.name, settings.levels.includes(level.id), { level: String(level.id) })
        )));
        el.categoryList.replaceChildren(...Core.CATEGORIES.map((category) => (
            chip(category.name, settings.categories.includes(category.id), { category: category.id })
        )));
        el.secondsList.replaceChildren(...Core.SECONDS.map((seconds) => {
            const button = make("button", "chip chip-round", `${seconds} 秒`);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(settings.seconds === seconds));
            button.dataset.seconds = String(seconds);
            return button;
        }));
        el.sound.checked = settings.sound;
    }

    function renderSetup() {
        renderPlayers();
        renderOptions();
        const pool = currentPool();
        const fresh = pool.filter((item) => !settings.used.includes(Core.keyOf(item))).length;
        el.poolInfo.textContent = pool.length ? `題庫 ${pool.length} 題，還沒出過 ${fresh} 題` : "";
        const start = settings.seconds;
        const steps = [];
        for (let round = 1; Core.secondsForRound(start, round) > Core.MIN_SECONDS; round += 1) {
            steps.push(`第 ${round} 輪 ${Core.secondsForRound(start, round)} 秒`);
        }
        steps.push(`第 ${steps.length + 1} 輪起 ${Core.MIN_SECONDS} 秒`);
        el.roundRule.textContent = steps.join("．");
        const problems = Core.validate(settings);
        el.setupProblem.textContent = problems.join("；");
        el.start.disabled = problems.length > 0;
    }

    function setPlayers(players) {
        update(Object.assign({}, settings, { players }));
    }

    function movePlayer(from, to) {
        if (to < 0 || to >= settings.players.length || from === to) {
            return;
        }
        const players = settings.players.slice();
        const [name] = players.splice(from, 1);
        players.splice(to, 0, name);
        setPlayers(players);
    }

    el.playerList.addEventListener("change", (event) => {
        const index = Number(event.target.dataset.player);
        if (Number.isInteger(index)) {
            const players = settings.players.slice();
            players[index] = event.target.value;
            setPlayers(Core.cleanPlayers(players));
        }
    });

    el.playerList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove]");
        if (button && settings.players.length > Core.MIN_PLAYERS) {
            setPlayers(settings.players.filter((_, index) => index !== Number(button.dataset.remove)));
        }
    });

    el.playerList.addEventListener("keydown", (event) => {
        const grip = event.target.closest("[data-grip]");
        if (grip && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            event.preventDefault();
            const from = Number(grip.dataset.grip);
            const to = from + (event.key === "ArrowUp" ? -1 : 1);
            movePlayer(from, to);
            const moved = el.playerList.querySelector(`[data-grip="${Math.max(0, Math.min(settings.players.length - 1, to))}"]`);
            if (moved) {
                moved.focus();
            }
        }
        if (event.target.matches(".player-name") && event.key === "Enter") {
            event.target.blur();
        }
    });

    // 拖曳把手排順序：用 pointer 事件，滑鼠與觸控都能用。
    el.playerList.addEventListener("pointerdown", (event) => {
        const grip = event.target.closest("[data-grip]");
        if (!grip) {
            return;
        }
        event.preventDefault();
        const from = Number(grip.dataset.grip);
        const row = grip.closest(".player-row");
        const rows = Array.from(el.playerList.children);
        const tops = rows.map((item) => item.getBoundingClientRect());
        const startY = event.clientY;
        let target = from;
        row.classList.add("dragging");
        grip.setPointerCapture(event.pointerId);
        const move = (moveEvent) => {
            const offset = moveEvent.clientY - startY;
            row.style.transform = `translateY(${offset}px)`;
            const center = tops[from].top + tops[from].height / 2 + offset;
            target = tops.findIndex((rect) => center < rect.bottom);
            if (target < 0) {
                target = rows.length - 1;
            }
            rows.forEach((item, index) => item.classList.toggle("drop-target", index === target && index !== from));
        };
        const finish = () => {
            grip.removeEventListener("pointermove", move);
            row.classList.remove("dragging");
            row.style.transform = "";
            movePlayer(from, target);
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", finish, { once: true });
        grip.addEventListener("pointercancel", finish, { once: true });
    });

    el.addPlayer.addEventListener("click", () => {
        setPlayers(Core.cleanPlayers(settings.players.concat("")));
        const inputs = el.playerList.querySelectorAll(".player-name");
        const last = inputs[inputs.length - 1];
        last.focus();
        last.select();
    });

    function toggle(list, value) {
        return list.includes(value) ? list.filter((item) => item !== value) : list.concat(value);
    }

    el.levelList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-level]");
        if (button) {
            update(Object.assign({}, settings, { levels: toggle(settings.levels, Number(button.dataset.level)).sort() }));
        }
    });

    el.categoryList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-category]");
        if (button) {
            update(Object.assign({}, settings, { categories: toggle(settings.categories, button.dataset.category) }));
        }
    });

    el.secondsList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-seconds]");
        if (button) {
            update(Object.assign({}, settings, { seconds: Number(button.dataset.seconds) }));
        }
    });

    el.sound.addEventListener("change", () => {
        update(Object.assign({}, settings, { sound: el.sound.checked }));
    });

    el.editBank.addEventListener("click", () => {
        window.HubBankLink.open(GAME);
    });

    /* ---------- 音效與螢幕常亮 ---------- */

    function beep(frequency, duration, volume, type) {
        if (!settings.sound) {
            return;
        }
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) {
                return;
            }
            audio = audio || new AudioContext();
            if (audio.state === "suspended") {
                audio.resume();
            }
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            const now = audio.currentTime;
            osc.type = type || "sine";
            osc.frequency.value = frequency;
            gain.gain.setValueAtTime(volume || 0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
            osc.connect(gain).connect(audio.destination);
            osc.start(now);
            osc.stop(now + duration);
        } catch (error) {
            // 不支援音效就安靜進行。
        }
    }

    const sounds = {
        tick: () => beep(760, 0.08, 0.09),
        go: () => beep(990, 0.18, 0.13),
        safe: () => {
            beep(880, 0.1, 0.12);
            setTimeout(() => beep(1320, 0.14, 0.12), 80);
        },
        out: () => {
            beep(200, 0.5, 0.2, "sawtooth");
            setTimeout(() => beep(150, 0.6, 0.18, "sawtooth"), 180);
        },
        win: () => [523, 659, 784, 1047].forEach((freq, index) => setTimeout(() => beep(freq, 0.25, 0.14), index * 140))
    };

    async function keepAwake(on) {
        try {
            if (on && !wakeLock && navigator.wakeLock) {
                wakeLock = await navigator.wakeLock.request("screen");
                wakeLock.addEventListener("release", () => {
                    wakeLock = null;
                });
            } else if (!on && wakeLock) {
                await wakeLock.release();
                wakeLock = null;
            }
        } catch (error) {
            wakeLock = null;
        }
    }

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && document.body.dataset.view === "play") {
            keepAwake(true);
        }
    });

    /* ---------- 遊戲 ---------- */

    function showView(view) {
        document.body.dataset.view = view;
        el.setup.hidden = view !== "setup";
        el.play.hidden = view !== "play";
        el.result.hidden = view !== "result";
        keepAwake(view === "play");
        window.scrollTo(0, 0);
    }

    function drawTopic(skip) {
        const result = Core.drawTopic(currentPool(), settings.used, Math.random, skip);
        if (!result.topic) {
            return null;
        }
        settings = Object.assign({}, settings, { used: result.used });
        save();
        if (result.recycled) {
            showToast("這些題目都出過了，重新開始抽");
        }
        return result.topic;
    }

    function startGame(nextTopic) {
        if (!nextTopic) {
            showToast("沒有可以出的題目");
            return;
        }
        topic = nextTopic;
        game = Core.createGame(settings.players, topic, settings.seconds);
        history = [];
        setPhase("ready");
        showView("play");
        render();
    }

    function roundSeconds() {
        return Core.secondsForRound(game.start, game.round);
    }

    function currentName() {
        return game.players[game.turn].name;
    }

    function stopTimer() {
        cancelAnimationFrame(frame);
        frame = 0;
    }

    function setPhase(next) {
        phase = next;
        document.body.dataset.phase = next;
    }

    function beginTurn() {
        remaining = roundSeconds() * 1000;
        resumeTimer();
        sounds.go();
    }

    function resumeTimer() {
        setPhase("running");
        deadline = performance.now() + remaining;
        lastWhole = Math.ceil(remaining / 1000);
        stopTimer();
        render();
        el.answer.focus();
        frame = requestAnimationFrame(tick);
    }

    function tick(now) {
        remaining = Math.max(0, deadline - now);
        const whole = Math.ceil(remaining / 1000);
        if (whole < lastWhole) {
            lastWhole = whole;
            if (whole > 0 && whole <= 3) {
                sounds.tick();
            }
        }
        renderClock();
        if (remaining <= 0) {
            frame = 0;
            judge("timeout");
            return;
        }
        frame = requestAnimationFrame(tick);
    }

    function renderClock() {
        const total = roundSeconds() * 1000;
        const value = phase === "ready" || phase === "out" ? total : remaining;
        el.clock.textContent = (Math.ceil(value / 100) / 10).toFixed(1);
        el.ringBar.style.strokeDasharray = `${RING_LENGTH}`;
        el.ringBar.style.strokeDashoffset = `${RING_LENGTH * (1 - value / total)}`;
        el.ring.classList.toggle("is-hurry", phase === "running" && value <= 1500);
    }

    // 主持人開始幫忙打字，表示玩家已經回答了：停表，等判定。
    el.answer.addEventListener("input", () => {
        if (phase === "running" && el.answer.value.trim()) {
            stopTimer();
            setPhase("answered");
        }
        renderTurn();
    });

    el.answer.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            if (phase === "running" || phase === "answered") {
                judge("safe");
            }
        }
    });

    function duplicateOf(text) {
        return text.trim() ? Core.findDuplicate(game, text) : null;
    }

    function judge(verdict, text, voteResult) {
        if (!game || game.winner >= 0) {
            return;
        }
        stopTimer();
        const answer = text === undefined ? el.answer.value : text;
        const before = game;
        history.push(before);
        game = Core.judge(game, verdict, answer, voteResult);
        el.answer.value = "";
        const entry = game.log[game.log.length - 1];
        if (verdict === "safe") {
            sounds.safe();
            if (voteResult) {
                showToast(`投票 ${voteResult.out}：${voteResult.safe}，算安全`);
                setPhase("ready");
                render();
            } else {
                beginTurn();
            }
            return;
        }
        sounds.out();
        showOutcome(before, entry);
    }

    const OUT_TITLES = { right: "答對了！", vote: "投票：答對了！", duplicate: "重複了！", timeout: "時間到！" };

    function showOutcome(before, entry) {
        setPhase("out");
        const name = game.players[entry.player].name;
        el.outcomeTitle.textContent = OUT_TITLES[entry.verdict];
        el.outcomeName.textContent = `${name}　出局`;
        let detail = "";
        if (entry.verdict === "timeout") {
            detail = `沒在 ${Core.secondsForRound(before.start, before.round)} 秒內說出答案`;
        } else if (entry.verdict === "duplicate") {
            detail = entry.text ? `「${entry.text}」已經有人講過了` : "講了別人講過的答案";
        } else if (entry.text) {
            detail = `${entry.text} —— 真的屬於「${topic.title}」`;
        } else {
            detail = `說出了屬於「${topic.title}」的東西`;
        }
        el.outcomeDetail.textContent = detail;
        el.outcomeMeta.textContent = entry.votes ? `第 ${entry.round} 輪．投票 ${entry.votes.out}：${entry.votes.safe}` : `第 ${entry.round} 輪`;
        el.outcomeNext.textContent = game.winner >= 0 ? `只剩 ${game.players[game.winner].name}，遊戲結束！` : `還有 ${Core.alive(game).length} 人存活`;
        render();
    }

    function continueGame() {
        if (game.winner >= 0) {
            finish();
            return;
        }
        beginTurn();
    }

    function pauseGame() {
        if (phase !== "running" && phase !== "answered") {
            return false;
        }
        stopTimer();
        if (phase === "running") {
            remaining = Math.max(0, deadline - performance.now());
        }
        pausedFrom = phase;
        setPhase("paused");
        render();
        return true;
    }

    function resumeGame() {
        if (phase !== "paused") {
            return;
        }
        if (pausedFrom === "running") {
            resumeTimer();
        } else {
            setPhase(pausedFrom);
            render();
        }
    }

    function undo() {
        if (!history.length) {
            return;
        }
        stopTimer();
        game = history.pop();
        el.answer.value = "";
        setPhase("ready");
        render();
        showToast(`已復原，重新輪到 ${currentName()}`);
    }

    function finish() {
        stopTimer();
        setPhase("done");
        renderResult();
        showView("result");
        if (game.winner >= 0) {
            sounds.win();
        }
    }

    /* ---------- 遊戲畫面 ---------- */

    function render() {
        if (!game) {
            return;
        }
        const level = Core.levelName(topic.level);
        el.roundLabel.textContent = `第 ${game.round} 輪．每人 ${roundSeconds()} 秒`;
        el.levelTag.textContent = level;
        el.topicNumber.textContent = `第 ${topicNumber} 題`;
        el.topicTitle.textContent = topic.title;
        // 題目都來自 bank.js；萬一沒有 id 就不顯示「這題有問題」。
        el.report.hidden = !topic.id || !hasBank;
        el.question.hidden = phase === "out";
        el.outcome.hidden = phase !== "out";
        el.paused.hidden = phase !== "paused";
        renderTurn();
        renderClock();
        renderRoster();
        renderNotes();
        renderTray();
    }

    function renderTurn() {
        const name = currentName();
        el.turnName.textContent = name;
        const text = el.answer.value;
        const duplicate = duplicateOf(text);
        if (phase === "ready") {
            el.turnLabel.textContent = game.log.length ? "下一位" : "第一位";
            el.turnStatus.textContent = `準備好就按「開始」，每人 ${roundSeconds()} 秒`;
        } else if (phase === "answered") {
            el.turnLabel.textContent = "輪到";
            el.turnStatus.textContent = "已作答，停表，請判定";
        } else {
            el.turnLabel.textContent = "輪到";
            el.turnStatus.textContent = "快說！";
        }
        el.answer.disabled = phase !== "running" && phase !== "answered";
        el.duplicate.hidden = !duplicate;
        if (duplicate) {
            const index = Core.spoken(game).indexOf(duplicate) + 1;
            el.duplicate.textContent = `重複！第 ${index} 個「${duplicate.text}」${game.players[duplicate.player].name}講過了`;
        }
        el.rightLabel.textContent = duplicate ? "重複了" : "答對了";
        el.right.dataset.verdict = duplicate ? "duplicate" : "right";
    }

    const STATUS = { right: "出局", vote: "出局", duplicate: "出局．重複", timeout: "出局．超時" };

    function renderRoster() {
        const left = Core.alive(game).length;
        el.aliveCount.textContent = `${game.players.length} 人．${left} 人存活`;
        el.roster.replaceChildren(...game.players.map((player, index) => {
            const row = make("li", "roster-row");
            const current = index === game.turn && game.winner < 0 && !player.out;
            row.classList.toggle("is-current", current);
            row.classList.toggle("is-out", player.out);
            row.classList.toggle("is-winner", index === game.winner);
            const status = player.out
                ? (player.answer && (player.reason === "right" || player.reason === "vote") ? `出局．${player.answer}` : STATUS[player.reason])
                : (index === game.winner ? "獲勝" : (current ? "輪到他" : "存活"));
            const mark = make("span", `dot dot-${index % DOT_COLORS}`);
            if (player.out) {
                mark.append(icon("x"));
            }
            row.append(mark, make("span", "roster-name", player.name), make("span", "roster-status", status));
            return row;
        }));
    }

    function renderNotes() {
        const list = Core.spoken(game);
        el.answerCount.textContent = `${list.length} 個`;
        el.notesEmpty.hidden = list.length > 0;
        el.notes.replaceChildren(...list.map((entry, index) => {
            const out = entry.verdict !== "safe";
            const note = make("li", `note${out ? " is-out" : ""}`);
            note.title = `${game.players[entry.player].name}．第 ${entry.round} 輪`;
            note.append(make("span", "note-no", String(index + 1)), make("span", "note-text", entry.text));
            if (out) {
                note.append(make("span", "note-tag", entry.verdict === "duplicate" ? "重複" : "出局"));
            }
            return note;
        }));
    }

    function renderTray() {
        const judging = phase === "running" || phase === "answered";
        el.judgeActions.hidden = !(judging || phase === "paused");
        el.readyActions.hidden = !el.judgeActions.hidden;
        for (const button of [el.safe, el.right, el.vote]) {
            button.disabled = !judging;
        }
        el.shuffle.hidden = !(phase === "ready" && game.log.length === 0);
        if (phase === "out") {
            el.goLabel.textContent = game.winner >= 0 ? "看結果" : `下一位：${currentName()}`;
        } else {
            el.goLabel.textContent = game.log.length ? `開始：${currentName()}` : `開始：${currentName()} 先答`;
        }
        el.go.disabled = phase === "paused";
        el.pause.disabled = !judging;
        el.undo.disabled = !history.length || phase === "paused";
    }

    el.go.addEventListener("click", () => {
        if (phase === "out") {
            continueGame();
        } else if (phase === "ready") {
            beginTurn();
        }
    });

    el.shuffle.addEventListener("click", () => {
        const next = drawTopic(topic.title);
        if (next) {
            topic = next;
            game = Object.assign({}, game, { topic });
            render();
        }
    });

    el.safe.addEventListener("click", () => judge("safe"));
    el.right.addEventListener("click", () => judge(el.right.dataset.verdict || "right"));
    el.pause.addEventListener("click", pauseGame);
    // 開題庫管理的新分頁前先暫停倒數，回來再按「繼續」。
    el.report.addEventListener("click", () => {
        if (topic && topic.id) {
            pauseGame();
            window.HubBankLink.open(GAME, { table: "topics", item: topic.id });
        }
    });
    el.resume.addEventListener("click", resumeGame);
    el.undo.addEventListener("click", undo);

    el.end.addEventListener("click", () => {
        const wasRunning = pauseGame();
        if (window.confirm("結束這一局，直接看結果？")) {
            finish();
        } else if (wasRunning) {
            resumeGame();
        }
    });

    // 桌機的已講答案一直展開；手機才能收合。
    el.answersBox.querySelector("summary").addEventListener("click", (event) => {
        if (window.matchMedia("(min-width: 901px)").matches) {
            event.preventDefault();
        }
    });

    /* ---------- 投票 ---------- */

    el.vote.addEventListener("click", () => {
        if (phase !== "running" && phase !== "answered") {
            return;
        }
        stopTimer();
        if (phase === "running") {
            remaining = Math.max(0, deadline - performance.now());
        }
        voteFrom = phase;
        setPhase("answered");
        votes = { out: 0, safe: 0 };
        const name = currentName();
        const list = Core.voters(game).map((index) => game.players[index].name);
        el.voteRound.textContent = `第 ${game.round} 輪．${roundSeconds()} 秒`;
        el.voteWho.textContent = `${name}說的答案`;
        el.voteInput.value = el.answer.value;
        el.voteVoters.textContent = `投票人：${list.join("、")}（${name}本人不投）`;
        el.voteOutLabel.textContent = "屬於範圍（出局）";
        el.voteSafeLabel.textContent = "不屬於（安全）";
        renderVotes();
        el.voteDialog.showModal();
    });

    function renderVotes() {
        const max = Core.voters(game).length;
        el.voteOut.textContent = String(votes.out);
        el.voteSafe.textContent = String(votes.safe);
        el.voteDialog.querySelectorAll("[data-vote]").forEach((button) => {
            const value = votes[button.dataset.vote];
            const step = Number(button.dataset.step);
            button.disabled = step < 0 ? value <= 0 : votes.out + votes.safe >= max;
        });
    }

    el.voteDialog.addEventListener("click", (event) => {
        const button = event.target.closest("[data-vote]");
        if (button) {
            votes[button.dataset.vote] += Number(button.dataset.step);
            renderVotes();
        }
    });

    el.voteCancel.addEventListener("click", () => el.voteDialog.close("cancel"));

    el.voteDialog.addEventListener("close", () => {
        if (el.voteDialog.returnValue === "confirm") {
            const result = { out: votes.out, safe: votes.safe };
            judge(Core.voteVerdict(result.out, result.safe), el.voteInput.value, result);
        } else if (voteFrom === "running") {
            resumeTimer();
        } else {
            render();
        }
        el.voteDialog.returnValue = "";
    });

    /* ---------- 常識參考答案 ---------- */

    el.refs.addEventListener("click", () => {
        refsFrom = pauseGame() ? "paused" : "";
        el.refsTitle.textContent = `${topic.title}．常識參考答案`;
        el.refsExtra.hidden = !topic.note;
        el.refsExtra.textContent = topic.note;
        if (topic.refs.length) {
            el.refsList.replaceChildren(...topic.refs.map((word) => make("li", "", word)));
        } else {
            el.refsList.replaceChildren(make("li", "refs-empty", "這題沒有寫參考答案"));
        }
        el.refsDialog.showModal();
    });

    el.refsClose.addEventListener("click", () => el.refsDialog.close());

    el.refsDialog.addEventListener("click", (event) => {
        if (event.target === el.refsDialog) {
            el.refsDialog.close();
        }
    });

    el.refsDialog.addEventListener("close", () => {
        if (refsFrom === "paused") {
            resumeGame();
        }
        refsFrom = "";
    });

    /* ---------- 結算 ---------- */

    function renderResult() {
        const ranking = Core.ranking(game);
        // 提前結束時還沒出局的人並列在最前面。
        const standing = game.winner >= 0 ? [] : Core.alive(game).map((index) => ({ player: index, name: game.players[index].name, verdict: "alive" }));
        const level = Core.levelName(topic.level);
        el.winnerTitle.textContent = game.winner >= 0 ? `${game.players[game.winner].name} 撐到最後！` : "這局提前結束";
        el.resultTopic.textContent = `${topic.title}．${level}．第 ${topicNumber} 題`;
        el.ranking.replaceChildren(...standing.concat(ranking).map((item, index) => {
            const place = item.verdict === "alive" ? 1 : index + 1;
            const row = make("li", `rank-row${place === 1 ? " is-top" : ""}`);
            const badge = make("span", `rank-no dot-${item.player % DOT_COLORS}`, String(place));
            const detail = item.verdict === "alive" ? "還沒出局" : Core.describeOut(item);
            row.append(badge, make("span", "rank-name", item.name), make("span", "rank-detail", detail));
            return row;
        }));
        const stats = Core.stats(game);
        el.statRounds.textContent = String(stats.rounds);
        el.statAnswers.textContent = String(stats.answers);
        el.statSeconds.textContent = `起始 ${game.start} 秒．最少 ${Core.MIN_SECONDS} 秒`;
        const list = Core.spoken(game);
        el.allAnswers.replaceChildren(...(list.length ? list.map((entry) => {
            const out = entry.verdict !== "safe";
            const item = make("li", `note${out ? " is-out" : ""}`);
            item.append(make("span", "note-text", entry.text), make("span", "note-who", game.players[entry.player].name));
            return item;
        }) : [make("li", "notes-empty", "這局沒有記下答案")]));
    }

    el.nextTopic.addEventListener("click", () => {
        topicNumber += 1;
        startGame(drawTopic(topic && topic.title));
    });

    el.sameTopic.addEventListener("click", () => startGame(topic));

    el.backSetup.addEventListener("click", () => {
        game = null;
        renderSetup();
        showView("setup");
    });

    el.start.addEventListener("click", () => {
        if (Core.validate(settings).length) {
            return;
        }
        topicNumber += 1;
        startGame(drawTopic());
    });

    /* ---------- 鍵盤 ---------- */

    document.addEventListener("keydown", (event) => {
        if (document.querySelector("dialog[open]") || event.isComposing) {
            return;
        }
        if (document.body.dataset.view === "setup") {
            // 設定畫面：E 開題庫管理（輸入框裡不算）。
            const target = event.target;
            const typing = target.isContentEditable || target.matches("textarea, select, input:not([type=checkbox]):not([type=radio])");
            if (hasBank && event.code === "KeyE" && !event.repeat && !typing && !event.altKey && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                window.HubBankLink.open(GAME);
            }
            return;
        }
        if (document.body.dataset.view !== "play") {
            return;
        }
        const typing = event.target.matches("input, textarea");
        const onButton = event.target.matches("button");
        if (event.key === "Escape") {
            if (phase === "paused") {
                resumeGame();
            } else {
                pauseGame();
            }
            return;
        }
        if (typing || onButton) {
            return;
        }
        if ((event.key === " " || event.key === "Enter") && (phase === "ready" || phase === "out")) {
            event.preventDefault();
            el.go.click();
        }
    });

    // 黑板固定一個視窗高（扣掉粉筆槽），已講答案很多時只有軟木板往下長。
    const tray = document.querySelector(".tray");
    if (window.ResizeObserver) {
        new ResizeObserver(() => {
            document.documentElement.style.setProperty("--noright-tray", `${tray.offsetHeight}px`);
        }).observe(tray);
    }

    /* ---------- 舊的自訂題目匯入題庫 ---------- */

    function button(className, text, onClick) {
        const node = make("button", className, text);
        node.type = "button";
        node.addEventListener("click", onClick);
        return node;
    }

    function legacyState(message, note, actions, errors) {
        el.legacyMessage.textContent = message;
        el.legacyNote.textContent = note || "";
        el.legacyNote.hidden = !note;
        const list = errors || [];
        el.legacyErrors.replaceChildren(...list.map((item) => {
            const li = make("li");
            li.append(make("span", "legacy-word", item.title), make("span", "legacy-reason", item.message));
            return li;
        }));
        el.legacyErrors.hidden = list.length === 0;
        el.legacyActions.replaceChildren(...actions);
        if (!el.legacyDialog.open) {
            el.legacyDialog.showModal();
        }
        const last = actions[actions.length - 1];
        if (last) {
            last.focus();
        }
    }

    function closeLegacy() {
        if (el.legacyDialog.open) {
            el.legacyDialog.close();
        }
    }

    function askLegacy() {
        const count = legacy.topics.length;
        const empty = legacy.topics.filter((topic) => !topic.refs.length).length;
        legacyState(
            `你有 ${count} 題自訂題目，要匯入題庫嗎？`,
            `自訂題目改成放在題庫裡，可以在題庫管理看到、修改。匯入時類別設成「生活」、難度「普通」${empty ? `；沒寫參考答案的 ${empty} 題補上「待補」` : ""}${legacy.selected ? "；會自動勾選「生活」與「普通」" : ""}。題庫裡已經有的範圍會略過。`,
            [
                button("small-button legacy-delete", "不要匯入，直接刪掉", confirmDeleteLegacy),
                button("small-button", "先不要", closeLegacy),
                button("confirm-button", "匯入", runImport)
            ]
        );
    }

    function confirmDeleteLegacy() {
        legacyState(
            `確定刪掉這 ${legacy.topics.length} 題自訂題目？`,
            "刪掉後就找不回來，題庫也不會加入這些題目。",
            [
                button("small-button", "返回", askLegacy),
                button("confirm-button", "確定刪掉", () => {
                    legacy.keep = undefined;
                    legacy.topics = [];
                    save();
                    closeLegacy();
                    showToast("已刪掉舊的自訂題目");
                })
            ]
        );
    }

    async function runImport() {
        const topics = legacy.topics.slice();
        const busy = button("confirm-button", "匯入中…", () => {});
        busy.disabled = true;
        legacyState("匯入中…", "", [busy]);
        let result;
        try {
            result = await window.HubBankLink.importCustom(GAME, "topics", Core.legacyRecords(topics));
        } catch (error) {
            result = { ok: false, error: error.message };
        }
        if (!result.ok) {
            legacyState("沒有匯入。", `${result.error || "不明原因"}　自訂題目先保留，下次開啟會再問。`, [button("confirm-button", "關閉", closeLegacy)]);
            return;
        }
        // 沒通過檢查的留在舊資料（整理過的 { title, refs }），其他的（已加入或原本就有）從設定移除。
        const failed = (result.errors || []).map((item) => ({ title: item.record && item.record.title, message: item.message }));
        const left = topics.filter((topic) => failed.some((item) => item.title === topic.title));
        legacy.keep = left.length > 0 ? left : undefined;
        legacy.topics = left;
        if (legacy.selected) {
            const categories = settings.categories.includes(Core.LEGACY_DEFAULTS.category) ? settings.categories : settings.categories.concat(Core.LEGACY_DEFAULTS.category);
            const levels = settings.levels.includes(Core.LEGACY_DEFAULTS.level) ? settings.levels : settings.levels.concat(Core.LEGACY_DEFAULTS.level).sort();
            settings = Object.assign({}, settings, { categories, levels });
        }
        save();
        const message = `已加入 ${result.added} 題${result.skipped ? `（${result.skipped} 題原本就有）` : ""}。`;
        const note = failed.length
            ? `下面 ${failed.length} 題沒通過題庫檢查，先留在原本的自訂題目，下次開啟會再問：`
            : "按「好」重新載入這一頁，就會用新題庫出題。";
        legacyState(message, note, [button("confirm-button", "好", () => {
            try {
                sessionStorage.setItem(LEGACY_SKIP_KEY, "1");
            } catch (error) {
                // 存不了也沒關係，只是重新載入後會再問一次剩下的。
            }
            location.reload();
        })], failed);
    }

    el.legacyDialog.addEventListener("cancel", (event) => {
        // Esc 等於「先不要」；匯入中不能關。
        if (el.legacyActions.querySelector("button:disabled")) {
            event.preventDefault();
        }
    });

    function maybeAskLegacy() {
        let skip = false;
        try {
            skip = sessionStorage.getItem(LEGACY_SKIP_KEY) === "1";
            sessionStorage.removeItem(LEGACY_SKIP_KEY);
        } catch (error) {
            skip = false;
        }
        if (hasBank && legacy.topics.length > 0 && !skip) {
            askLegacy();
        }
    }

    renderSetup();
    showView("setup");
    maybeAskLegacy();
})();
