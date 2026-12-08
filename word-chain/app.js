/* 詞語接龍限時賽：設定（玩家、模式、同音、聲調、秒數、命數、手機連線）、遊戲中（倒數、火車、主持人輸入、
   接錯／辭典沒收／提示抽屜／換詞重來）、結算、音效、手機連線、localStorage。規則全部在 core.js（ChainCore）。 */
(() => {
    "use strict";

    const Core = window.ChainCore;
    const GAME_ID = "word-chain";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理，主持人輸入。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const STORAGE_KEY = "word_chain_v1";
    const RING_LENGTH = 2 * Math.PI * 54;
    const WARN_SECONDS = 3;
    const HINT_LIMIT = 12;
    const HOMOPHONE_SHOW = 6;

    const $ = (id) => document.getElementById(id);
    const el = {
        roundInfo: $("round-info"),
        soundButton: $("sound-button"),
        soundLabel: $("sound-label"),
        views: { setup: $("setup"), play: $("play"), result: $("result") },
        playerList: $("player-list"),
        playersCount: $("players-count"),
        addForm: $("add-player"),
        addInput: $("add-input"),
        modeList: $("mode-list"),
        livesList: $("lives-list"),
        homophoneSwitch: $("homophone-switch"),
        tonelessSwitch: $("toneless-switch"),
        steppers: document.querySelectorAll(".stepper"),
        preview: $("setup-preview"),
        phoneSwitch: $("phone-switch"),
        phoneOff: $("phone-off"),
        phoneLaunch: $("phone-launch"),
        launchButton: $("launch-button"),
        launchMessage: $("launch-message"),
        phoneLive: $("phone-live"),
        qrBox: $("qr-box"),
        phoneUrl: $("phone-url"),
        seatCount: $("seat-count"),
        setupProblem: $("setup-problem"),
        start: $("start-button"),
        lifeList: $("life-list"),
        turnName: $("turn-name"),
        needChar: $("need-char"),
        needTail: $("need-tail"),
        needReading: $("need-reading"),
        homophones: $("homophones"),
        ring: $("ring"),
        ringBar: $("ring-bar"),
        clock: $("clock"),
        chainCount: $("chain-count"),
        notice: $("notice"),
        prevWord: $("prev-word"),
        flag: $("flag-button"),
        bank: $("bank-button"),
        dictAdd: $("dict-add-button"),
        train: $("train"),
        inputPanel: $("input-panel"),
        wordForm: $("word-form"),
        wordInput: $("word-input"),
        inputHelp: $("input-help"),
        skip: $("skip-button"),
        errorPanel: $("error-panel"),
        errorTitle: $("error-title"),
        errorDetail: $("error-detail"),
        errorHint: $("error-hint"),
        retry: $("retry-button"),
        dictPanel: $("dict-panel"),
        dictTitle: $("dict-title"),
        dictDetail: $("dict-detail"),
        force: $("force-button"),
        reject: $("reject-button"),
        hint: $("hint-button"),
        hintLabel: $("hint-label"),
        restart: $("restart-button"),
        pause: $("pause-button"),
        pauseLabel: $("pause-label"),
        quit: $("quit-button"),
        drawer: $("drawer"),
        hintList: $("hint-list"),
        hintEmpty: $("hint-empty"),
        drawerClose: $("drawer-close"),
        paused: $("paused"),
        resume: $("resume-button"),
        winner: $("winner"),
        resultTotal: $("result-total"),
        rankList: $("rank-list"),
        longest: $("longest"),
        longestNote: $("longest-note"),
        again: $("again-button"),
        backSetup: $("setup-button"),
        quitDialog: $("quit-dialog"),
        keysDialog: $("keys-dialog"),
        toast: $("toast")
    };

    const STEPPERS = {
        seconds: { range: Core.SECONDS_RANGE, unit: "秒", step: 1 },
        step: { range: Core.STEP_RANGE, unit: "秒", step: 1 },
        min: { range: Core.MIN_RANGE, unit: "秒", step: 1 }
    };

    const MESSAGES = {
        used: (word) => [`${word} 這局用過了`, "重複的詞不能接"],
        noLink: (word, char) => [`「${word}」接不上「${char}」`, "開頭要是要接的字"],
        length: (word, char, mode) => [mode === "idiom" ? `「${word}」不是四字成語` : `「${word}」字數不對`, mode === "idiom" ? "只接成語模式要 4 個字" : "要 2～4 個字的詞"],
        bad: () => ["請輸入中文詞語", "只能是 1～4 個中文字"]
    };

    // 這一頁是聚會手機服務提供的（正式 8769，測試時用別的埠，路徑都是 /word-chain/）才能連手機。
    const served = Boolean(window.PartyHost) && window.PartyHost.served();

    let settings = Core.createSettings();
    let sound = true;
    let phoneOn = false;
    let view = "setup";
    let game = null;
    let endedEarly = false;
    let turnSerial = 0;
    let deadline = 0;
    let remainingMs = 0;
    let paused = false;
    let lastWhole = -1;
    let ticker = 0;
    let panel = "input";
    let pending = null;
    let drawerOpen = false;
    let composing = false;
    let typingBeforePause = false;
    let lastChainLength = 0;
    let feedback = null;
    let feedbackSerial = 0;
    let toastTimer = 0;
    let audio = null;
    let wakeLock = null;
    let link = null;
    let party = null;
    let partyInfo = null;
    const handled = new Set();

    /* ---------- 儲存 ---------- */

    function readRaw() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch (error) {
            return null;
        }
    }

    function load() {
        // 從工具中心按「啟動手機連線」換過來時，設定放在網址 #carry= 帶過來（兩邊 localStorage 不共用）。
        const carry = window.PartyHost ? window.PartyHost.takeCarry() : null;
        const raw = carry || readRaw();
        settings = Core.normalize(raw);
        sound = !(raw && raw.sound === false);
        phoneOn = !STANDALONE && Boolean(raw && raw.phone === true);
        if (carry) {
            save();
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, sound, phone: phoneOn }));
        } catch (error) {
            showToast("瀏覽器不允許存檔，設定只在這次有效");
        }
    }

    function update(next) {
        settings = Core.normalize(next);
        save();
        renderSetup();
        sync();
    }

    /* ---------- 小工具 ---------- */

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

    function icon(name) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "icon");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", `#i-${name}`);
        svg.append(use);
        return svg;
    }

    function kbd(label) {
        return make("kbd", "key", label);
    }

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2800);
    }

    function hearts(count) {
        return "♥".repeat(Math.max(0, count));
    }

    function isTouch() {
        return window.matchMedia("(hover: none), (pointer: coarse)").matches;
    }

    function show(name) {
        view = name;
        document.body.dataset.view = name;
        for (const [key, node] of Object.entries(el.views)) {
            node.hidden = key !== name;
        }
        window.scrollTo(0, 0);
        renderRoundInfo();
        keepAwake(name === "play");
        sync();
    }

    function renderRoundInfo() {
        if (view === "setup" || !game) {
            el.roundInfo.textContent = "設定";
        } else if (view === "result") {
            el.roundInfo.textContent = "本站終點";
        } else {
            el.roundInfo.textContent = `第 ${game.round} 輪・每人 ${game.seconds} 秒`;
        }
    }

    /* ---------- 音效 ---------- */

    function tone(freq, length, type, volume) {
        if (!sound) {
            return;
        }
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) {
                return;
            }
            audio = audio || new AudioContext();
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.type = type || "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(volume || 0.18, audio.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + length);
            osc.connect(gain).connect(audio.destination);
            osc.start();
            osc.stop(audio.currentTime + length);
        } catch (error) {
            // 沒有音效也能玩。
        }
    }

    const sfx = {
        tick: () => tone(880, 0.12, "square", 0.08),
        correct: () => {
            tone(660, 0.12);
            setTimeout(() => tone(990, 0.18), 90);
        },
        wrong: () => tone(170, 0.32, "sawtooth", 0.14),
        lose: () => tone(220, 0.7, "square", 0.14),
        horn: () => {
            tone(392, 0.25, "triangle");
            setTimeout(() => tone(523, 0.4, "triangle"), 200);
        }
    };

    function setSound(on) {
        sound = on;
        save();
        el.soundButton.setAttribute("aria-pressed", String(on));
        el.soundButton.classList.toggle("is-off", !on);
        el.soundLabel.textContent = on ? "音效開" : "音效關";
    }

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

    /* ---------- 設定畫面 ---------- */

    function renderPlayers() {
        const players = settings.players;
        el.playersCount.textContent = `${players.length}／${Core.MAX_PLAYERS} 人`;
        el.playerList.replaceChildren(...players.map((name, index) => {
            const item = make("li", "player-chip");
            item.append(make("span", "chip-no", String(index + 1)), make("span", "chip-name", name));
            // 開了手機、在手機服務上才有：這個名字有沒有手機在用。
            const status = make("small", "chip-status");
            status.hidden = !(served && phoneOn);
            item.append(status);
            const remove = make("button", "chip-remove");
            remove.type = "button";
            remove.dataset.remove = String(index);
            remove.setAttribute("aria-label", `移除 ${name}`);
            remove.disabled = players.length <= Core.MIN_PLAYERS;
            remove.append(icon("x"));
            item.append(remove);
            return item;
        }));
        const full = players.length >= Core.MAX_PLAYERS;
        el.addInput.disabled = full;
        el.addInput.placeholder = full ? `最多 ${Core.MAX_PLAYERS} 人` : "新增玩家（Enter 加入）";
        renderJoined();
    }

    // 名單每個名字標「已加入／未加入」，手機區只寫人數。
    function renderJoined() {
        if (!served || !phoneOn) {
            return;
        }
        const joined = window.PartyHost.joined(party);
        let count = 0;
        el.playerList.querySelectorAll(".player-chip").forEach((item, index) => {
            const on = joined.has(settings.players[index]);
            const status = item.querySelector(".chip-status");
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
            count += on ? 1 : 0;
        });
        el.seatCount.textContent = `已加入 ${count}／${settings.players.length} 支手機`;
    }

    function renderStepper(node) {
        const field = node.dataset.field;
        const spec = STEPPERS[field];
        const value = settings[field];
        let low = spec.range[0];
        let high = spec.range[1];
        if (field === "min") {
            high = Math.min(high, settings.seconds);
        }
        if (field === "seconds") {
            low = Math.max(low, settings.min);
        }
        const minus = make("button", "step-button");
        minus.type = "button";
        minus.dataset.delta = "-1";
        minus.setAttribute("aria-label", "減少");
        minus.disabled = value <= low;
        minus.append(icon("minus"));
        const output = make("output", "step-value", `${value} ${spec.unit}`);
        output.setAttribute("aria-live", "polite");
        const plus = make("button", "step-button");
        plus.type = "button";
        plus.dataset.delta = "1";
        plus.setAttribute("aria-label", "增加");
        plus.disabled = value >= high;
        plus.append(icon("plus"));
        node.replaceChildren(minus, output, plus);
    }

    function renderOptions() {
        for (const button of el.modeList.querySelectorAll("[data-mode]")) {
            button.setAttribute("aria-checked", String(button.dataset.mode === settings.mode));
        }
        for (const button of el.livesList.querySelectorAll("[data-lives]")) {
            button.setAttribute("aria-checked", String(Number(button.dataset.lives) === settings.lives));
        }
        setSwitch(el.homophoneSwitch, settings.homophone);
        setSwitch(el.tonelessSwitch, settings.toneless);
        el.tonelessSwitch.disabled = !settings.homophone;
        el.steppers.forEach(renderStepper);
        const rounds = [1, 2, 3, 4].map((round) => Core.secondsFor(round, settings));
        el.preview.textContent = `每輪限時：${rounds.join("、")}… 秒，最少 ${settings.min} 秒。${settings.players.length === 1 ? "1 位玩家是單人挑戰：看能接幾個。" : "命用完出局，剩最後一人獲勝。"}`;
    }

    function setSwitch(button, on) {
        button.setAttribute("aria-checked", String(on));
        const label = button.querySelector(".switch-text");
        if (label) {
            label.textContent = on ? "開" : "關";
        }
    }

    function renderPhone() {
        el.phoneSwitch.setAttribute("aria-checked", String(phoneOn));
        el.phoneOff.hidden = phoneOn;
        el.phoneLaunch.hidden = !phoneOn || served;
        el.phoneLive.hidden = !phoneOn || !served;
        if (phoneOn && served) {
            renderSeats();
        }
    }

    function seatOnline(index, name) {
        const seat = party && party.seats ? party.seats[index] : null;
        return Boolean(seat && seat.name === name && seat.online);
    }

    function renderSeats() {
        renderJoined();
        if (partyInfo) {
            if (partyInfo.qr && partyInfo.qr[0]) {
                el.qrBox.innerHTML = partyInfo.qr[0];
                el.phoneUrl.textContent = partyInfo.urls[0];
            } else {
                el.qrBox.textContent = "找不到區網";
                el.phoneUrl.textContent = "這台電腦沒有連上 Wi-Fi，手機連不進來。";
            }
        }
    }

    function renderProblems() {
        const problems = Core.validate(settings);
        if (phoneOn && !served && !problems.length) {
            el.setupProblem.textContent = "還沒啟動手機連線：照樣可以開始，由主持人輸入。";
            el.setupProblem.classList.add("is-soft");
        } else {
            el.setupProblem.textContent = problems.join("；");
            el.setupProblem.classList.remove("is-soft");
        }
        el.start.disabled = problems.length > 0;
    }

    function renderSetup() {
        renderPlayers();
        renderOptions();
        renderPhone();
        renderProblems();
    }

    el.addForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const name = Core.cleanName(el.addInput.value);
        if (!name) {
            return;
        }
        if (settings.players.includes(name)) {
            showToast(`已經有「${name}」了`);
            return;
        }
        if (settings.players.length >= Core.MAX_PLAYERS) {
            showToast(`最多 ${Core.MAX_PLAYERS} 位玩家`);
            return;
        }
        el.addInput.value = "";
        update({ ...settings, players: settings.players.concat(name) });
        el.addInput.focus();
    });

    el.playerList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove]");
        if (!button) {
            return;
        }
        const index = Number(button.dataset.remove);
        const players = settings.players.filter((_, i) => i !== index);
        update({ ...settings, players });
        const next = el.playerList.querySelector(`[data-remove="${Math.min(index, players.length - 1)}"]`);
        (next || el.addInput).focus();
    });

    el.modeList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-mode]");
        if (button) {
            update({ ...settings, mode: button.dataset.mode });
        }
    });

    el.livesList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-lives]");
        if (button) {
            update({ ...settings, lives: Number(button.dataset.lives) });
        }
    });

    // 單選鈕群組：左右方向鍵換選項。
    for (const group of [el.modeList, el.livesList]) {
        group.addEventListener("keydown", (event) => {
            if (event.code !== "ArrowLeft" && event.code !== "ArrowRight") {
                return;
            }
            const buttons = [...group.querySelectorAll("button")];
            const index = buttons.indexOf(document.activeElement);
            const next = buttons[(index + (event.code === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length];
            event.preventDefault();
            next.click();
            group.querySelectorAll("button")[buttons.indexOf(next)].focus();
        });
    }

    el.homophoneSwitch.addEventListener("click", () => update({ ...settings, homophone: !settings.homophone }));
    el.tonelessSwitch.addEventListener("click", () => update({ ...settings, toneless: !settings.toneless }));

    el.steppers.forEach((node) => {
        node.addEventListener("click", (event) => {
            const button = event.target.closest("[data-delta]");
            if (!button || button.disabled) {
                return;
            }
            const field = node.dataset.field;
            const delta = Number(button.dataset.delta) * STEPPERS[field].step;
            update({ ...settings, [field]: settings[field] + delta });
            const again = node.querySelector(`[data-delta="${button.dataset.delta}"]`);
            (again && !again.disabled ? again : node.querySelector("[data-delta]:not(:disabled)") || node).focus();
        });
    });

    el.phoneSwitch.addEventListener("click", () => {
        phoneOn = !phoneOn;
        save();
        renderSetup();
        if (phoneOn && served) {
            connectParty();
        }
        sync();
    });

    el.launchButton.addEventListener("click", () => {
        window.PartyHost.launch(el.launchButton, GAME_ID, el.launchMessage, { ...settings, sound, phone: true });
    });

    /* ---------- 遊戲流程 ---------- */

    function startGame() {
        const problems = Core.validate(settings);
        if (problems.length) {
            renderProblems();
            return;
        }
        game = Core.createGame(settings);
        endedEarly = false;
        paused = false;
        drawerOpen = false;
        feedback = null;
        lastChainLength = 0;
        el.notice.textContent = "";
        sfx.horn();
        show("play");
        newTurn(`第一個詞「${Core.currentWord(game)}」，${game.players[game.turn]} 先接`, true);
    }

    // 換人（或換詞）：重設倒數、清掉輸入與訊息。
    // focus 為 true（開局）或焦點原本就在輸入／訊息框時，才把焦點放回輸入框；用快速鍵操作時不搶焦點。
    function newTurn(notice, focus) {
        const active = document.activeElement;
        const wantFocus = Boolean(focus) || [el.inputPanel, el.errorPanel, el.dictPanel].some((node) => node.contains(active));
        turnSerial += 1;
        remainingMs = game.seconds * 1000;
        deadline = Date.now() + remainingMs;
        lastWhole = -1;
        panel = "input";
        pending = null;
        el.wordInput.value = "";
        if (notice !== undefined) {
            el.notice.textContent = notice;
        }
        renderPlay();
        clearInterval(ticker);
        ticker = setInterval(tick, 100);
        tick();
        if (wantFocus) {
            focusInput();
        }
        sync();
    }

    function focusInput() {
        if (view === "play" && panel === "input" && !paused && !isTouch()) {
            el.wordInput.focus();
        }
    }

    function tick() {
        if (view !== "play" || paused || !game) {
            return;
        }
        remainingMs = Math.max(0, deadline - Date.now());
        const whole = Math.ceil(remainingMs / 1000);
        if (whole !== lastWhole) {
            lastWhole = whole;
            renderClock();
            if (whole > 0 && whole <= WARN_SECONDS) {
                sfx.tick();
            }
            sync();
        }
        if (remainingMs <= 0) {
            failTurn("timeout");
        }
    }

    function renderClock() {
        const whole = Math.ceil(remainingMs / 1000);
        el.clock.textContent = String(whole);
        const fraction = game.seconds ? remainingMs / (game.seconds * 1000) : 0;
        el.ringBar.style.strokeDasharray = `${RING_LENGTH}`;
        el.ringBar.style.strokeDashoffset = `${RING_LENGTH * (1 - fraction)}`;
        el.views.play.classList.toggle("is-urgent", whole <= WARN_SECONDS);
        el.ring.setAttribute("aria-label", `剩 ${whole} 秒`);
    }

    function failTurn(reason) {
        if (!game || Core.isOver(game)) {
            return;
        }
        const name = game.players[game.turn];
        game = Core.fail(game, reason);
        const last = game.history[game.history.length - 1];
        const what = reason === "timeout" ? "超時" : reason === "pass" ? "跳過" : "接錯";
        const text = `${name} ${what}，扣一條命${last.eliminated ? "，出局！" : ""}`;
        sfx.lose();
        setFeedback("fail", text, last.player);
        if (Core.isOver(game)) {
            finish();
            return;
        }
        newTurn(text);
    }

    function setFeedback(kind, text, seat) {
        feedbackSerial += 1;
        feedback = { serial: feedbackSerial, kind, text, seat };
    }

    function linkable(char) {
        if (!game || !game.settings.homophone) {
            return [];
        }
        const firsts = [];
        for (const word of Core.nextCandidates(char, game.used, game.settings)) {
            if (word[0] !== char && !firsts.includes(word[0])) {
                firsts.push(word[0]);
            }
        }
        return firsts;
    }

    // 主持人或手機送來的詞：用 core 的 check 判定。接錯不扣命、時間繼續跑；辭典沒收時等主持人判定。
    function submitWord(raw, source) {
        if (view !== "play" || !game || paused || Core.isOver(game)) {
            return;
        }
        const name = game.players[game.turn];
        const result = Core.check(game, raw);
        if (result.ok) {
            acceptWord(result.word, false);
            return;
        }
        if (result.reason === "notPlaying") {
            return;
        }
        const word = result.word || String(raw || "").trim();
        const who = source === "phone" ? `${name}用手機送出` : `${name}`;
        if (Core.FORCEABLE.includes(result.reason)) {
            pending = { word: result.word, reason: result.reason, source };
            panel = "dict";
            el.dictTitle.textContent = result.reason === "notIdiom" ? `「${result.word}」不在成語典裡` : `辭典查不到「${result.word}」`;
            el.dictDetail.textContent = `${who}「${result.word}」・主持人可以依現場約定判定，時間繼續跑。`;
            el.dictAdd.title = `到題庫管理把「${result.word}」加入詞表，以後不用再判定（新分頁）`;
            el.dictAdd.setAttribute("aria-label", el.dictAdd.title);
            el.dictAdd.hidden = !window.HubBankLink;
            setFeedback("judge", `等主持人判定「${result.word}」`, game.turn);
            renderPanels();
            el.force.focus();
            sync();
            return;
        }
        const message = (MESSAGES[result.reason] || MESSAGES.bad)(word, Core.requiredChar(game), game.settings.mode);
        panel = "error";
        el.errorTitle.textContent = message[0];
        el.errorDetail.textContent = `${who}${word ? `「${word}」` : ""}；車廂晃動，時間不停。`;
        el.errorHint.textContent = `${message[1]}，請換一個「${Core.requiredChar(game)}」${game.settings.homophone ? "或同音字" : ""}開頭的${game.settings.mode === "idiom" ? "成語" : "詞"}。`;
        setFeedback("wrong", message[0], game.turn);
        sfx.wrong();
        shakeTrain();
        renderPanels();
        if (source === "phone") {
            el.wordInput.value = "";
        }
        el.retry.focus();
        sync();
    }

    function acceptWord(word, force) {
        const name = game.players[game.turn];
        const before = game.history.length;
        game = Core.accept(game, word, { force });
        const added = game.history.slice(before);
        const accepted = added.find((item) => item.type === "accept");
        if (!accepted) {
            return;
        }
        const restarted = added.find((item) => item.type === "restart");
        let notice = `${name} 接「${accepted.word}」${force ? "（主持人判定算對）" : accepted.matchedBy === "homophone" ? "（同音）" : ""}`;
        if (restarted) {
            notice = `「${restarted.deadChar}」後面已經接不下去了，換新詞「${restarted.word}」重新開始（不扣命）`;
            showToast(notice);
        }
        setFeedback("ok", notice, accepted.player);
        sfx.correct();
        newTurn(notice);
    }

    function restartWord() {
        if (!game || Core.isOver(game) || paused) {
            return;
        }
        const old = Core.currentWord(game);
        const next = Core.restart(game);
        if (next.chain.length === game.chain.length) {
            showToast("找不到可以重新開始的新詞");
            return;
        }
        game = next;
        const notice = `換詞重來：「${old}」換成「${Core.currentWord(game)}」，${game.players[game.turn]} 接（不扣命）`;
        setFeedback("ok", notice, game.turn);
        newTurn(notice);
    }

    function backToInput() {
        panel = "input";
        pending = null;
        renderPanels();
        el.wordInput.select();
        focusInput();
        sync();
    }

    function setPaused(on) {
        if (view !== "play" || !game) {
            return;
        }
        if (on === paused) {
            return;
        }
        paused = on;
        if (on) {
            typingBeforePause = document.activeElement === el.wordInput;
            remainingMs = Math.max(0, deadline - Date.now());
        } else {
            deadline = Date.now() + remainingMs;
        }
        el.paused.hidden = !on;
        el.pauseLabel.textContent = on ? "繼續" : "暫停";
        if (on) {
            el.resume.focus();
        } else if (typingBeforePause) {
            focusInput();
        } else {
            el.resume.blur();
        }
        sync();
    }

    function finish() {
        clearInterval(ticker);
        paused = false;
        el.paused.hidden = true;
        drawerOpen = false;
        renderResult();
        show("result");
        el.again.focus();
    }

    function backToSetup() {
        clearInterval(ticker);
        game = null;
        renderSetup();
        show("setup");
    }

    function openQuit() {
        if (view !== "play") {
            return;
        }
        const wasPaused = paused;
        setPaused(true);
        el.quitDialog.returnValue = "";
        el.quitDialog.showModal();
        el.quitDialog.addEventListener("close", () => {
            if (el.quitDialog.returnValue === "end") {
                endedEarly = true;
                finish();
            } else if (!wasPaused) {
                setPaused(false);
            }
        }, { once: true });
    }

    function toggleDrawer(open) {
        if (view !== "play") {
            return;
        }
        drawerOpen = open === undefined ? !drawerOpen : open;
        renderDrawer();
        layoutTrain();
        if (!drawerOpen) {
            focusInput();
        }
    }

    /* ---------- 遊戲畫面 ---------- */

    function renderPlay() {
        renderRoundInfo();
        renderLives();
        renderPrompt();
        renderTrain();
        renderPanels();
        renderDrawer();
        renderClock();
        el.paused.hidden = !paused;
        el.pauseLabel.textContent = paused ? "繼續" : "暫停";
    }

    function renderLives() {
        const many = game.players.length > 8;
        el.lifeList.classList.toggle("is-compact", many);
        el.lifeList.replaceChildren(...game.players.map((name, index) => {
            const out = game.lives[index] === 0;
            const item = make("li", `life-row${index === game.turn ? " is-turn" : ""}${out ? " is-out" : ""}`);
            const who = make("span", "life-name", name);
            if (phoneOn && served && seatOnline(index, name)) {
                const dot = make("span", "life-phone");
                dot.title = "手機已連線";
                dot.append(icon("phone"));
                who.append(dot);
            }
            item.append(who, make("span", "life-words", `${game.words[index]} 詞`));
            const lives = make("span", "life-hearts", out ? "出局" : hearts(game.lives[index]));
            lives.setAttribute("aria-label", out ? "出局" : `剩 ${game.lives[index]} 條命`);
            item.append(lives);
            return item;
        }));
    }

    function renderPrompt() {
        const char = Core.requiredChar(game);
        el.turnName.textContent = game.solo ? "挑戰中" : `輪到${game.players[game.turn]}`;
        el.needChar.textContent = char;
        el.needTail.textContent = game.settings.mode === "idiom" ? "」開頭的成語" : "」開頭";
        el.needReading.textContent = game.settings.homophone ? Core.readingsOf(char).join("／") : "";
        const list = linkable(char);
        if (!game.settings.homophone) {
            el.homophones.textContent = "同音字不算";
        } else if (!list.length) {
            el.homophones.textContent = "沒有同音字可接";
        } else {
            const more = list.length > HOMOPHONE_SHOW ? `… 等 ${list.length} 字` : "";
            el.homophones.textContent = `同音可接：${list.slice(0, HOMOPHONE_SHOW).join("、")}${more}`;
        }
        const total = game.words.reduce((sum, n) => sum + n, 0);
        el.chainCount.textContent = `已接 ${total} 個詞`;
        const last = game.chain[game.chain.length - 1];
        el.prevWord.textContent = last.player >= 0 ? `上一詞：${last.word}（${game.players[last.player]}）` : `起點：${last.word}`;
        renderFlag(last);
        el.inputHelp.textContent = phoneOn && served
            ? `${game.players[game.turn]}可以用手機打字，或口頭說、主持人輸入。`
            : `${game.players[game.turn]}口頭說、主持人輸入；接錯不扣命，時間繼續跑。`;
    }

    /* ---------- 題庫管理（HubBankLink，tools/party-banks/link.js） ---------- */

    // 「這題有問題」對應目前的詞：一般的詞到題庫管理「禁用的詞」預先新增這個詞；
    // 主持人判定算對的詞（辭典沒收）改成「自訂加入的詞」，以後就不用再判定。
    function flagTarget(item) {
        if (!item || !item.word) {
            return null;
        }
        if (item.forced) {
            return { table: "extra", prefill: extraPrefill(item.word), text: `把「${item.word}」加入詞表` };
        }
        return { table: "blocked", prefill: { word: item.word }, text: `禁用「${item.word}」` };
    }

    // 成語模式判定算對的四字詞當成成語加入，其他只當一般詞。
    function extraPrefill(word) {
        return game && game.settings.mode === "idiom" && word.length === 4 ? { word, idiom: true } : { word };
    }

    function renderFlag(item) {
        const target = flagTarget(item);
        el.flag.hidden = !target || !window.HubBankLink;
        if (target) {
            const label = `這題有問題：到題庫管理${target.text}（新分頁）`;
            el.flag.title = label;
            el.flag.setAttribute("aria-label", label);
        }
    }

    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (!window.HubBankLink) {
            showToast("讀不到題庫管理的連結（link.js）");
            return;
        }
        window.HubBankLink.open(GAME_ID, opts);
    }

    el.bank.addEventListener("click", () => openBank());
    el.flag.addEventListener("click", () => {
        const target = game && flagTarget(game.chain[game.chain.length - 1]);
        if (target) {
            // 主持人要切到別的分頁，先暫停免得有人超時。
            if (!paused && !Core.isOver(game)) {
                setPaused(true);
            }
            openBank({ table: target.table, prefill: target.prefill });
        }
    });
    el.dictAdd.addEventListener("click", () => {
        if (pending && pending.word) {
            if (!paused) {
                setPaused(true);
            }
            openBank({ table: "extra", prefill: extraPrefill(pending.word) });
        }
    });

    function carNode(item, index, isLast) {
        const car = make("div", "car");
        if (isLast) {
            car.classList.add("is-current");
        }
        if (item.matchedBy === "start") {
            car.classList.add("is-start");
            car.append(make("span", "car-tag", index === 0 ? "起點" : "換詞"));
        } else if (item.forced) {
            car.append(make("span", "car-tag is-forced", "判定"));
        }
        const word = make("span", "car-word", item.word);
        word.dataset.len = String(item.word.length);
        car.append(word);
        if (item.player >= 0) {
            car.title = `${item.word}（${game.players[item.player]}）`;
        }
        return car;
    }

    // 火車：最新的在右邊，放不下時只顯示最近幾節，左邊標「前面還有 N 節」。
    function renderTrain() {
        lastChainLength = Math.min(lastChainLength, game.chain.length);
        layoutTrain();
        lastChainLength = game.chain.length;
    }

    function layoutTrain() {
        if (!game) {
            return;
        }
        const style = getComputedStyle(el.train);
        const car = parseFloat(style.getPropertyValue("--car")) || 140;
        const gap = parseFloat(style.columnGap) || 10;
        const width = el.train.clientWidth - 20 || 900;
        const chain = game.chain;
        let slots = Math.max(2, Math.floor((width + gap) / (car + gap)));
        let hidden = 0;
        if (chain.length + 1 > slots) {
            slots = Math.max(2, Math.floor((width - 76 + gap) / (car + gap)));
            hidden = chain.length - (slots - 1);
        }
        const nodes = [];
        if (hidden > 0) {
            const more = make("div", "train-more");
            more.append(make("strong", "", `+${hidden}`), make("span", "", "節"));
            more.setAttribute("aria-label", `前面還有 ${hidden} 節`);
            nodes.push(more);
        }
        chain.slice(hidden).forEach((item, offset) => {
            const index = hidden + offset;
            const node = carNode(item, index, index === chain.length - 1);
            if (index >= lastChainLength && lastChainLength > 0) {
                node.classList.add("is-new");
            }
            nodes.push(node);
        });
        const ghost = make("div", "car is-ghost");
        const word = make("span", "car-word");
        word.append(document.createTextNode(Core.requiredChar(game)), make("span", "ghost-box"));
        ghost.append(word);
        ghost.setAttribute("aria-label", `下一節：${Core.requiredChar(game)} 開頭`);
        nodes.push(ghost);
        el.train.replaceChildren(...nodes);
    }

    function shakeTrain() {
        el.train.classList.remove("is-shake");
        void el.train.offsetWidth;
        el.train.classList.add("is-shake");
    }

    el.train.addEventListener("animationend", (event) => {
        if (event.animationName === "chain-shake") {
            el.train.classList.remove("is-shake");
        }
    });

    function renderPanels() {
        el.inputPanel.hidden = panel !== "input";
        el.errorPanel.hidden = panel !== "error";
        el.dictPanel.hidden = panel !== "dict";
    }

    function renderDrawer() {
        el.drawer.hidden = !drawerOpen;
        el.views.play.classList.toggle("has-drawer", drawerOpen);
        el.hint.setAttribute("aria-expanded", String(drawerOpen));
        el.hintLabel.textContent = drawerOpen ? "收起提示" : "提示";
        if (!drawerOpen || !game) {
            return;
        }
        const char = Core.requiredChar(game);
        const words = Core.nextCandidates(char, game.used, game.settings, HINT_LIMIT);
        el.hintEmpty.hidden = words.length > 0;
        el.hintEmpty.textContent = "這個字已經接不下去了，按「換詞重來」。";
        el.hintList.replaceChildren(...words.map((word) => {
            const item = make("li");
            const button = make("button", "hint-item");
            button.type = "button";
            button.dataset.word = word;
            button.append(make("span", "hint-word", word), make("span", `hint-char${word[0] === char ? "" : " is-homophone"}`, word[0]));
            button.title = "填進輸入框";
            item.append(button);
            return item;
        }));
    }

    el.hintList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-word]");
        if (!button) {
            return;
        }
        if (panel !== "input") {
            backToInput();
        }
        el.wordInput.value = button.dataset.word;
        el.wordInput.focus();
    });

    /* ---------- 結算 ---------- */

    function longestSegment() {
        const segments = [];
        for (const item of game.chain) {
            if (item.matchedBy === "start" || !segments.length) {
                segments.push([]);
            }
            segments[segments.length - 1].push(item);
        }
        return segments.reduce((best, seg) => (seg.length > best.length ? seg : best), []);
    }

    function renderResult() {
        const list = Core.standings(game);
        const total = game.words.reduce((sum, n) => sum + n, 0);
        if (game.solo) {
            el.winner.textContent = `${game.players[0]} 接了 ${total} 個詞！`;
        } else if (game.winner >= 0) {
            el.winner.textContent = `${game.players[game.winner]}贏！`;
        } else if (endedEarly && list.length) {
            el.winner.textContent = `提前結束：${list[0].name} 領先`;
        } else {
            el.winner.textContent = "沒有人留到最後";
        }
        el.resultTotal.textContent = `整局接了 ${total} 個詞${game.restarts ? `・換詞 ${game.restarts} 次` : ""}`;
        el.rankList.replaceChildren(...list.map((row) => {
            const item = make("li", `rank-row${row.winner ? " is-winner" : ""}${row.out ? " is-out" : ""}`);
            item.append(
                make("span", "rank-no", String(row.rank)),
                make("span", "rank-name", row.name),
                make("span", "rank-hearts", row.out ? "出局" : hearts(row.lives)),
                make("span", "rank-words", `接 ${row.words} 個`),
                make("span", "rank-tag", row.winner ? "贏" : "")
            );
            return item;
        }));
        const seg = longestSegment();
        const linked = Math.max(0, seg.length - 1);
        el.longestNote.textContent = `從「${seg[0].word}」開始連續接了 ${linked} 個詞`;
        el.longest.replaceChildren(...seg.map((item, index) => {
            const car = make("div", `mini-car${index === seg.length - 1 ? " is-current" : ""}`);
            car.append(make("span", "", item.word));
            return car;
        }));
    }

    /* ---------- 手機連線 ---------- */

    function connectParty() {
        if (!served || link) {
            return;
        }
        link = window.PartyHost.connect(GAME_ID, onParty, onPartyJoin);
        link.info().then((info) => {
            partyInfo = info;
            renderSeats();
        }).catch((error) => {
            el.phoneUrl.textContent = error.message;
        });
        sync();
    }

    function onParty(state) {
        if (!state) {
            return;
        }
        party = state;
        if (view === "setup") {
            renderSeats();
        }
        if (view === "play" && game) {
            renderLives();
            takeInput(state);
        }
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的「玩家 N」，沒有就加在最後。
    function onPartyJoin(request) {
        if (view !== "setup" || game || !phoneOn) {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const players = settings.players.slice();
        const result = window.PartyHost.checkJoin(Core.cleanName(request.name), players, Core.MAX_PLAYERS);
        if (result.error) {
            return result;
        }
        const slot = window.PartyHost.freeSlot(players, party);
        if (slot >= 0) {
            players[slot] = result.name;
        } else {
            players.push(result.name);
        }
        update({ ...settings, players });
        showToast(`${result.name} 用手機加入了`);
        return result;
    }

    function currentQid() {
        return view === "play" && game ? `t${turnSerial}` : `${view}-${turnSerial}`;
    }

    // 輪到的人的手機送來的詞：只收這一棒（qid）、同一筆只處理一次，之後走和主持人輸入一樣的 check 流程。
    function takeInput(state) {
        if (!phoneOn || paused || !state.inputs || Core.isOver(game)) {
            return;
        }
        const input = state.inputs[String(game.turn)];
        if (!input || input.qid !== currentQid()) {
            return;
        }
        const key = `${input.qid}@${input.at}`;
        if (handled.has(key)) {
            return;
        }
        handled.add(key);
        const word = Core.cleanInput(input.value);
        if (!word) {
            setFeedback("wrong", "請輸入 2～4 個中文字", game.turn);
            sync();
            return;
        }
        el.wordInput.value = word;
        submitWord(word, "phone");
    }

    function sync() {
        if (!link) {
            return;
        }
        const players = game ? game.players : settings.players;
        const seats = players.map((name) => ({ name }));
        let publicState = { view, phone: phoneOn };
        let privateState = {};
        if (game) {
            const pv = Core.publicView(game);
            const char = pv.char;
            publicState = {
                view,
                phone: phoneOn,
                status: pv.status,
                mode: pv.mode,
                homophone: pv.homophone,
                solo: pv.solo,
                turn: pv.turn,
                name: pv.name,
                round: pv.round,
                seconds: pv.seconds,
                remaining: Math.ceil(remainingMs / 1000),
                paused,
                word: pv.word,
                wordBy: (() => {
                    const last = game.chain[game.chain.length - 1];
                    return last.player >= 0 ? game.players[last.player] : "";
                })(),
                char,
                readings: pv.readings,
                linkable: view === "play" ? linkable(char).slice(0, HOMOPHONE_SHOW) : [],
                judging: panel === "dict" && pending ? pending.word : "",
                lives: pv.lives,
                total: game.words.reduce((sum, n) => sum + n, 0),
                feedback
            };
            if (view === "result") {
                publicState.winner = game.winner >= 0 ? game.players[game.winner] : "";
                publicState.standings = Core.standings(game).map((row) => ({ rank: row.rank, name: row.name, words: row.words, out: row.out }));
            }
            privateState = Core.privateAll(game);
        }
        link.push({
            phase: view,
            qid: currentQid(),
            accepting: view === "play" && phoneOn && !paused,
            once: false,
            seats,
            public: publicState,
            private: privateState,
            // 開了手機、還在設定名單時，手機可以自己輸入名字加入。
            join: view === "setup" && !game && phoneOn ? { max: Core.MAX_PLAYERS } : null
        });
    }

    /* ---------- 按鈕與輸入 ---------- */

    el.wordInput.addEventListener("compositionstart", () => {
        composing = true;
    });
    el.wordInput.addEventListener("compositionend", () => {
        composing = false;
    });
    el.wordInput.addEventListener("keydown", (event) => {
        // 注音輸入法組字中按 Enter 是選字，不送出（Safari 組字結束的 Enter 是 keyCode 229）。
        if (event.key === "Enter" || event.code === "Enter" || event.code === "NumpadEnter") {
            if (composing || event.isComposing || event.keyCode === 229) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
        }
        if (event.code === "Escape" && !composing && !event.isComposing) {
            event.preventDefault();
            el.wordInput.blur();
        }
    });
    el.wordForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (composing) {
            return;
        }
        const value = el.wordInput.value.trim();
        if (value) {
            submitWord(value, "host");
        } else {
            el.wordInput.focus();
        }
    });

    el.soundButton.addEventListener("click", () => setSound(!sound));
    el.start.addEventListener("click", startGame);
    el.skip.addEventListener("click", () => {
        if (!paused) {
            failTurn("pass");
        }
    });
    el.retry.addEventListener("click", backToInput);
    el.force.addEventListener("click", () => {
        if (pending && !paused) {
            acceptWord(pending.word, true);
        }
    });
    el.reject.addEventListener("click", () => {
        setFeedback("wrong", pending ? `「${pending.word}」不算，再想一個` : "不算", game ? game.turn : -1);
        backToInput();
    });
    el.hint.addEventListener("click", () => toggleDrawer());
    el.drawerClose.addEventListener("click", () => toggleDrawer(false));
    el.restart.addEventListener("click", restartWord);
    el.pause.addEventListener("click", () => setPaused(!paused));
    el.resume.addEventListener("click", () => setPaused(false));
    el.quit.addEventListener("click", openQuit);
    el.again.addEventListener("click", startGame);
    el.backSetup.addEventListener("click", backToSetup);
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", () => el.keysDialog.showModal()));
    window.addEventListener("resize", () => {
        if (view === "play") {
            layoutTrain();
        }
    });

    /* ---------- 快速鍵（用 event.code，注音輸入法開著也能用） ---------- */

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (el.keysDialog.open) {
            if (event.key === "?" && take()) {
                el.keysDialog.close();
            }
            return;
        }
        if (el.quitDialog.open) {
            if ((code === "Enter" || code === "NumpadEnter" || code === "KeyQ") && take()) {
                el.quitDialog.close("end");
            }
            return;
        }
        const target = event.target;
        const inField = target.matches && target.matches("input, textarea, select");
        const onButton = target.closest && target.closest("button, a");
        const enter = code === "Enter" || code === "NumpadEnter";
        if (inField) {
            return;
        }
        if (event.key === "?") {
            if (take()) {
                el.keysDialog.showModal();
            }
            return;
        }
        if (code === "KeyM") {
            if (take()) {
                setSound(!sound);
            }
            return;
        }
        if (view === "setup") {
            if (enter && !onButton && !el.start.disabled && take()) {
                startGame();
            } else if (code === "KeyE" && take()) {
                el.bank.click();
            }
        } else if (view === "play") {
            if (code === "KeyQ") {
                if (take()) {
                    openQuit();
                }
                return;
            }
            if (code === "KeyP") {
                if (take()) {
                    setPaused(!paused);
                }
                return;
            }
            if (paused) {
                return;
            }
            if (code === "KeyH" && take()) {
                toggleDrawer();
            } else if (code === "KeyN" && take()) {
                restartWord();
            } else if (code === "KeyS" && take()) {
                failTurn("pass");
            } else if (code === "KeyF" && panel === "dict" && take()) {
                el.force.click();
            } else if (code === "Escape") {
                if (panel === "dict" && take()) {
                    el.reject.click();
                } else if (panel === "error" && take()) {
                    backToInput();
                } else if (drawerOpen && take()) {
                    toggleDrawer(false);
                }
            } else if (enter && !onButton) {
                if (take()) {
                    if (panel === "dict") {
                        el.force.click();
                    } else if (panel === "error") {
                        backToInput();
                    } else {
                        el.wordInput.focus();
                    }
                }
            } else if (code === "Slash" && !event.shiftKey && take()) {
                if (panel !== "input") {
                    backToInput();
                }
                el.wordInput.focus();
            }
        } else if (view === "result") {
            if ((code === "KeyR" || (enter && !onButton)) && take()) {
                startGame();
            } else if ((code === "KeyS" || code === "Escape") && take()) {
                backToSetup();
            }
        }
    });

    /* ---------- 開始 ---------- */

    load();
    setSound(sound);
    renderSetup();
    show("setup");
    if (served && phoneOn) {
        connectParty();
    }
    window.ChainApp = {
        get game() { return game; },
        get settings() { return settings; },
        get view() { return view; },
        get panel() { return panel; },
        submit: (word) => submitWord(word, "host"),
        // 測試用：換成指定的一局（例如安排好的死路），從這一棒重新計時。
        setGame(next) {
            game = next;
            newTurn("");
        }
    };
})();
