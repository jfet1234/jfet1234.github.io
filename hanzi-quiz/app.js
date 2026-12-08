/* 字字千金：設定畫面、出題（倒數、作答、刪去法、搶答、暫停）、寫字題（手寫板、主持人判定）、公布答案與計分、結算、音效、localStorage。 */
(() => {
    "use strict";

    const Core = window.HanziQuizCore;
    const STORAGE_KEY = "hanzi_quiz_v1";
    const WARN_SECONDS = 5;
    const STROKE_URL = "https://stroke-order.learningweb.moe.edu.tw/searchW.jsp?WORD=";
    // 打包版（build_netlify.py 加上 data-standalone，D-150）：沒有題庫管理與聚會手機服務。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");

    const $ = (id) => document.getElementById(id);
    const el = {
        setup: $("setup"),
        play: $("play"),
        result: $("result"),
        typeList: $("type-list"),
        allTypes: $("all-types"),
        teamCount: $("team-count"),
        teamList: $("team-list"),
        rulesNote: $("rules-note"),
        stealSwitch: $("steal-switch"),
        doubleText: $("double-text"),
        partyLevel: $("party-level"),
        partyLevelList: $("party-level-list"),
        roundsTitle: $("rounds-title"),
        poolInfo: $("pool-info"),
        roundList: $("round-list"),
        secondsList: $("seconds-list"),
        layoutList: $("layout-list"),
        setupTabs: $("setup-tabs"),
        setupSummary: $("setup-summary"),
        answerModes: $("answer-modes"),
        linkMode: $("link-mode"),
        linkModeList: $("link-mode-list"),
        fourMode: $("four-mode"),
        fourModeList: $("four-mode-list"),
        steal: $("steal-toggle"),
        double: $("double-toggle"),
        sound: $("sound-toggle"),
        start: $("start-button"),
        playRound: $("play-round"),
        playFinal: $("play-final"),
        playTimer: $("play-timer"),
        ringArc: $("ring-arc"),
        readyPoints: $("ready-points"),
        stand: $("stand"),
        scoreboard: $("scoreboard"),
        ready: $("ready"),
        readyTeam: $("ready-team"),
        readyLevel: $("ready-level"),
        readyButton: $("ready-button"),
        card: $("card"),
        cardType: $("card-type"),
        bankButton: $("bank-button"),
        reportButton: $("report-button"),
        cardLevel: $("card-level"),
        cardTurn: $("card-turn"),
        cardAsk: $("card-ask"),
        prompt: $("prompt"),
        choices: $("choices"),
        open: $("open"),
        openTip: $("open-tip"),
        openHint: $("open-hint"),
        openDone: $("open-done"),
        write: $("write"),
        writeSentence: $("write-sentence"),
        writeTip: $("write-tip"),
        writeHint: $("write-hint"),
        writeDone: $("write-done"),
        writePad: $("write-pad"),
        writeCanvas: $("write-canvas"),
        writeClear: $("write-clear"),
        writeAnswer: $("write-answer"),
        writeChar: $("write-char"),
        writeStroke: $("write-stroke"),
        judge: $("judge"),
        judgeTitle: $("judge-title"),
        judgeRight: $("judge-right"),
        judgeWrong: $("judge-wrong"),
        judgeScore: $("judge-score"),
        judgeConfirm: $("judge-confirm"),
        paused: $("paused"),
        resume: $("resume-button"),
        party: $("party"),
        partyTitle: $("party-title"),
        partyReveal: $("party-reveal"),
        wall: $("wall"),
        wallAnswer: $("wall-answer"),
        wallTeams: $("wall-teams"),
        phoneMode: $("phone-mode"),
        phoneToggle: $("phone-toggle"),
        phoneQrButton: $("phone-qr-button"),
        phoneOnline: $("phone-online"),
        phoneOff: $("phone-off"),
        playQr: $("play-qr-button"),
        phoneDialog: $("phone-dialog"),
        phoneQr: $("phone-qr"),
        phoneUrl: $("phone-url"),
        phoneTeams: $("phone-teams"),
        phoneDialogClose: $("phone-dialog-close"),
        stealPanel: $("steal"),
        stealTitle: $("steal-title"),
        stealTeams: $("steal-teams"),
        stealNone: $("steal-none"),
        feedback: $("feedback"),
        feedbackResult: $("feedback-result"),
        feedbackSolution: $("feedback-solution"),
        feedbackNote: $("feedback-note"),
        next: $("next-button"),
        nextLabel: $("next-label"),
        keysButton: $("keys-button"),
        keysDialog: $("keys-dialog"),
        keysDialogClose: $("keys-dialog-close"),
        hint: $("hint-button"),
        pause: $("pause-button"),
        quit: $("quit-button"),
        resultTitle: $("result-title"),
        resultSummary: $("result-summary"),
        podium: $("podium"),
        historyList: $("history-list"),
        setupButton: $("setup-button"),
        again: $("again-button"),
        toast: $("toast")
    };

    let settings = load();
    // 從工具中心按「啟動手機作答」換過來時，網址帶著原本的設定。
    const carried = window.PartyHost && window.PartyHost.served() ? window.PartyHost.takeCarry() : null;
    if (carried) {
        settings = Core.normalize(carried);
        save();
    }
    // 進行中的比賽只放記憶體；重新整理頁面就回到設定畫面。
    let game = null;
    let decks = {};
    let turn = null;
    let frame = 0;
    let toastTimer = 0;
    let wakeLock = null;
    let audio = null;
    let lastPad = null;

    function load() {
        try {
            return Core.normalize(JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch (error) {
            return Core.createSettings();
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch (error) {
            // 無痕模式或空間不足時照常遊戲，只是不保存。
        }
    }

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2600);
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

    function radio(label, data, checked) {
        const button = make("button", "", label);
        button.type = "button";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", String(checked));
        Object.assign(button.dataset, data);
        return button;
    }

    /* ---------- 設定畫面 ---------- */

    // 題型分三組（三步驟版型顯示組名，其他版型排在同一個格子裡）；每種題型一個代表字當題型牌的裝飾。
    const TYPE_GROUPS = [
        { name: "選擇題", types: ["typo", "sound", "idiom", "clue", "radical", "riddle", "antonym"] },
        { name: "格子與組字", types: ["link", "cross", "mix", "four"] },
        { name: "要紙筆", types: ["jyu", "write"] }
    ];
    const TYPE_GLYPHS = {
        typo: "錯", sound: "音", idiom: "成", clue: "詞", radical: "部", riddle: "謎", antonym: "反",
        link: "珠", cross: "填", mix: "字", four: "四", jyu: "舉", write: "筆"
    };
    // 設定頁版型的名稱（寬螢幕才看得到差別）。
    const LAYOUT_NAMES = { a: "控制台", b: "三步驟", c: "海報" };
    // 海報版型目前顯示哪一頁（不存檔，每次打開都從題型開始）。
    let setupTab = "types";

    function renderTypes() {
        el.typeList.replaceChildren(...TYPE_GROUPS.map((group) => {
            const box = make("div", "type-group");
            box.append(make("h3", "type-group-title", group.name));
            box.append(...group.types.map((id) => {
                const type = Core.TYPES.find((item) => item.id === id);
                const button = make("button", "type-card");
                button.type = "button";
                button.dataset.type = type.id;
                button.setAttribute("aria-pressed", String(settings.types.includes(type.id)));
                // 寫字題要準備紙筆（自己玩用螢幕手寫板），在題數旁提醒。
                const count = make("small", "type-count", `${Core.BANK[type.id].length} 題`);
                if (Core.OPT_IN_TYPES.includes(type.id)) {
                    count.append(make("span", "type-extra", "要紙筆"));
                }
                const glyph = make("span", "type-glyph", TYPE_GLYPHS[type.id]);
                glyph.setAttribute("aria-hidden", "true");
                button.append(glyph, make("span", "type-name", type.name), count);
                return button;
            }));
            return box;
        }));
    }

    function renderLayout() {
        document.body.dataset.layout = settings.layout;
        document.body.dataset.tab = setupTab;
        el.layoutList.replaceChildren(...Core.LAYOUTS.map((id) => radio(LAYOUT_NAMES[id], { layout: id }, settings.layout === id)));
        el.setupTabs.querySelectorAll("[role=tab]").forEach((tab) => {
            const on = tab.dataset.tab === setupTab;
            tab.setAttribute("aria-selected", String(on));
            tab.tabIndex = on ? 0 : -1;
        });
    }

    // 海報版型：分頁上方摘要目前的設定，不用切頁也知道大概。
    function renderSummary() {
        const on = (value) => (value ? "開" : "關");
        const teams = phoneOn()
            ? `${settings.teams.map((team) => team.name).join("、")}・全場${settings.partyLevel ? Core.levelName(settings.partyLevel) : "混合"}`
            : settings.teams.map((team) => `${team.name} ${Core.levelName(team.level)}`).join("、");
        const count = phoneOn() ? `共 ${settings.partyCount} 題` : `每隊 ${settings.rounds} 題`;
        const modes = [
            settings.types.includes("link") ? `字字珠璣${settings.linkMode === "open" ? "只出題" : "四選一"}` : "",
            settings.types.includes("four") ? `四說新語${settings.fourMode === "pick" ? "點字作答" : "只出題"}` : ""
        ].filter(Boolean);
        const rows = [
            ["題型", `已選 ${settings.types.length}／${Core.TYPES.length} 種`],
            ["隊伍", `${settings.teams.length === 1 ? "自己玩" : `${settings.teams.length} 隊`}：${teams}`],
            ["題數", `${count}・${settings.seconds === 0 ? "不限時" : `每題 ${settings.seconds} 秒`}`],
            ["規則", `搶答 ${on(settings.steal && settings.teams.length > 1 && !phoneOn())}・千金題加倍 ${on(settings.double)}・音效 ${on(settings.sound)}`]
        ];
        if (modes.length > 0) {
            rows.push(["作答", modes.join("・")]);
        }
        if (party.available) {
            rows.push(["手機", settings.phone ? `用手機作答・${party.online.length} 支手機已連線` : "不用手機"]);
        }
        el.setupSummary.replaceChildren(...rows.flatMap(([label, value]) => [make("dt", "", label), make("dd", "", value)]));
    }

    function renderTeams() {
        el.teamCount.replaceChildren(...Array.from({ length: Core.MAX_TEAMS }, (_, index) => (
            radio(index === 0 ? "自己玩" : `${index + 1} 隊`, { count: String(index + 1) }, settings.teams.length === index + 1)
        )));
        el.teamList.replaceChildren(...settings.teams.map((team, index) => {
            const item = make("li", "team-row");
            const input = document.createElement("input");
            input.type = "text";
            input.value = team.name;
            input.maxLength = 12;
            input.dataset.team = String(index);
            input.setAttribute("aria-label", `第 ${index + 1} 隊名稱`);
            const levels = make("div", "segmented segmented-small");
            levels.setAttribute("role", "radiogroup");
            levels.setAttribute("aria-label", `${team.name}的難度`);
            levels.append(...Core.LEVELS.map((level) => (
                radio(level.name, { team: String(index), level: String(level.id) }, team.level === level.id)
            )));
            // 手機作答時：這一隊有沒有手機在用（renderTeamStatus 填字）。
            const status = make("small", "team-status");
            status.hidden = true;
            item.append(input, status, levels);
            return item;
        }));
        // 手機作答：所有隊伍同時答同一題，難度改成全場一個。
        const partyOn = phoneOn();
        el.teamList.classList.toggle("is-party", partyOn);
        // 「各隊難度不同」「每隊一次刪去法」在手機作答時不適用。
        el.rulesNote.hidden = partyOn;
        // 手機作答不搶答；千金題是最後一題。
        el.stealSwitch.hidden = partyOn;
        el.doubleText.textContent = partyOn ? "最後一題「千金題」分數加倍" : "最後一輪「千金題」分數加倍";
        el.partyLevel.hidden = !partyOn;
        el.partyLevelList.replaceChildren(...Core.PARTY_LEVELS.map((level) => (
            radio(level ? Core.levelName(level) : "混合", { partyLevel: String(level) }, settings.partyLevel === level)
        )));
        el.partyLevelList.title = "混合：簡單、中等、困難輪流出";
    }

    // 設定頁是不是手機作答（要從手機作答服務開主畫面）。
    function phoneOn() {
        return party.available && settings.phone;
    }

    function renderPoolInfo() {
        let levels = [...new Set(settings.teams.map((team) => team.level))].sort();
        if (phoneOn()) {
            levels = settings.partyLevel ? [settings.partyLevel] : [1, 2, 3];
        }
        const parts = levels.map((level) => `${Core.levelName(level)} ${Core.buildPool(settings.types, level).length} 題`);
        if (settings.types.length === 0) {
            el.poolInfo.textContent = "至少選一種題型才能開始。";
        } else {
            el.poolInfo.textContent = `題庫：${parts.join("、")}。出過的題目會先避開。`;
        }
        el.start.disabled = settings.types.length === 0;
    }

    function renderOptions() {
        // 手機作答是全場共幾題；平常是每隊幾題。
        if (phoneOn()) {
            el.roundsTitle.textContent = "共幾題（大家一起答）";
            el.roundList.replaceChildren(...Core.PARTY_COUNTS.map((count) => (
                radio(`${count} 題`, { partyCount: String(count) }, settings.partyCount === count)
            )));
        } else {
            el.roundsTitle.textContent = "每隊幾題";
            el.roundList.replaceChildren(...Core.ROUNDS.map((rounds) => (
                radio(`${rounds} 題`, { rounds: String(rounds) }, settings.rounds === rounds)
            )));
        }
        el.secondsList.replaceChildren(...Core.SECONDS.map((seconds) => (
            radio(seconds === 0 ? "不限時" : `${seconds} 秒`, { seconds: String(seconds) }, settings.seconds === seconds)
        )));
        el.linkMode.hidden = !settings.types.includes("link");
        el.linkModeList.replaceChildren(
            radio("四選一", { linkMode: "choice" }, settings.linkMode === "choice"),
            radio("只出題", { linkMode: "open" }, settings.linkMode === "open")
        );
        // 版面放不下說明文字，放在滑鼠提示；細節在說明頁。
        el.linkModeList.title = settings.linkMode === "open"
            ? "畫面只出提示字，口頭說答案；按「公布答案」後由主持人判定對錯，不開放搶答。"
            : "和其他題型一樣四選一，可以搶答、用刪去法。";
        el.fourMode.hidden = !settings.types.includes("four");
        el.answerModes.hidden = el.linkMode.hidden && el.fourMode.hidden;
        el.fourModeList.replaceChildren(
            radio("只出題", { fourMode: "open" }, settings.fourMode === "open"),
            radio("點字作答", { fourMode: "pick" }, settings.fourMode === "pick")
        );
        el.fourModeList.title = settings.fourMode === "pick"
            ? "每句點一個字，點的順序就是詞語的順序；點滿四個字自動對答案，可以搶答。"
            : "寫或說出答案，按「公布答案」後由主持人判定對錯，不開放搶答。";
        el.steal.checked = settings.steal;
        el.steal.disabled = settings.teams.length === 1;
        el.double.checked = settings.double;
        el.sound.checked = settings.sound;
    }

    function renderSetup() {
        renderLayout();
        renderTypes();
        renderTeams();
        renderPoolInfo();
        renderOptions();
        renderPhoneStatus();
        renderSummary();
        pushIdleSoon();
    }

    function update(changes) {
        settings = Object.assign({}, settings, changes);
        save();
        renderSetup();
    }

    el.typeList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-type]");
        if (!button) {
            return;
        }
        const id = button.dataset.type;
        const types = settings.types.includes(id) ? settings.types.filter((item) => item !== id) : settings.types.concat(id);
        update({ types: Core.TYPES.map((type) => type.id).filter((item) => types.includes(item)) });
    });

    el.allTypes.addEventListener("click", () => update({ types: Core.TYPES.map((type) => type.id) }));

    el.layoutList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-layout]");
        if (button) {
            update({ layout: button.dataset.layout });
        }
    });

    function showSetupTab(tab, focus) {
        setupTab = tab;
        renderLayout();
        if (focus) {
            el.setupTabs.querySelector(`[data-tab="${tab}"]`).focus();
        }
    }

    el.setupTabs.addEventListener("click", (event) => {
        const tab = event.target.closest("[role=tab]");
        if (tab) {
            showSetupTab(tab.dataset.tab);
        }
    });

    // 分頁用左右鍵切換（分頁的標準操作）。
    el.setupTabs.addEventListener("keydown", (event) => {
        const order = ["types", "teams", "rules"];
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (step) {
            event.preventDefault();
            showSetupTab(order[(order.indexOf(setupTab) + step + order.length) % order.length], true);
        }
    });

    el.teamCount.addEventListener("click", (event) => {
        const button = event.target.closest("[data-count]");
        if (button) {
            update({ teams: Core.makeTeams(Number(button.dataset.count), settings.teams) });
        }
    });

    el.teamList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-level]");
        if (!button) {
            return;
        }
        const index = Number(button.dataset.team);
        const teams = settings.teams.map((team, i) => (i === index ? { name: team.name, level: Number(button.dataset.level) } : team));
        update({ teams });
    });

    // 隊名打字時只存檔不重畫，避免輸入框失去焦點；離開輸入框再重畫。
    el.teamList.addEventListener("input", (event) => {
        const index = Number(event.target.dataset.team);
        if (!Number.isInteger(index)) {
            return;
        }
        const teams = settings.teams.map((team, i) => (i === index ? { name: event.target.value, level: team.level } : team));
        settings = Object.assign({}, settings, { teams: Core.makeTeams(teams.length, teams) });
        save();
    });

    // 離開輸入框只補回空白的隊名，不重畫整列，才不會搶走下一個輸入框的焦點。
    el.teamList.addEventListener("focusout", (event) => {
        const index = Number(event.target.dataset.team);
        if (event.target.matches("input") && Number.isInteger(index)) {
            event.target.value = settings.teams[index].name;
            event.target.nextElementSibling.setAttribute("aria-label", `${settings.teams[index].name}的難度`);
        }
    });

    el.roundList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-rounds]");
        const count = event.target.closest("[data-party-count]");
        if (button) {
            update({ rounds: Number(button.dataset.rounds) });
        } else if (count) {
            update({ partyCount: Number(count.dataset.partyCount) });
        }
    });

    el.partyLevelList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-party-level]");
        if (button) {
            update({ partyLevel: Number(button.dataset.partyLevel) });
        }
    });

    el.secondsList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-seconds]");
        if (button) {
            update({ seconds: Number(button.dataset.seconds) });
        }
    });

    el.linkModeList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-link-mode]");
        if (button) {
            update({ linkMode: button.dataset.linkMode });
        }
    });

    el.fourModeList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-four-mode]");
        if (button) {
            update({ fourMode: button.dataset.fourMode });
        }
    });

    el.steal.addEventListener("change", () => update({ steal: el.steal.checked }));
    el.double.addEventListener("change", () => update({ double: el.double.checked }));
    el.sound.addEventListener("change", () => update({ sound: el.sound.checked }));

    /* ---------- 音效與螢幕常亮 ---------- */

    function beep(frequency, duration, volume) {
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
        show: () => beep(990, 0.2, 0.12),
        correct: () => {
            beep(880, 0.12, 0.14);
            setTimeout(() => beep(1175, 0.12, 0.14), 90);
            setTimeout(() => beep(1568, 0.22, 0.14), 180);
        },
        wrong: () => beep(196, 0.45, 0.18),
        warn: () => beep(760, 0.08, 0.08),
        end: () => {
            beep(784, 0.18, 0.14);
            setTimeout(() => beep(988, 0.18, 0.14), 160);
            setTimeout(() => beep(1319, 0.4, 0.14), 320);
        }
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

    /* ---------- 抽題 ---------- */

    function prepareDecks() {
        decks = {};
        const levels = Core.levelsUsed(game);
        const recycled = [];
        for (const level of levels) {
            const pool = Core.buildPool(settings.types, level);
            const made = Core.createDeck(pool, settings.used);
            if (made.recycled) {
                settings = Object.assign({}, settings, { used: Core.forgetPool(settings.used, pool) });
                recycled.push(Core.levelName(level));
            }
            decks[level] = { pool, deck: made.deck, index: 0 };
        }
        save();
        if (recycled.length > 0) {
            showToast(`${recycled.join("、")}的題目都出過一輪了，重新洗牌。`);
        }
    }

    function drawQuestion(level) {
        const holder = decks[level];
        if (holder.index >= holder.deck.length) {
            // 比賽中題目出完：清掉這個題庫的紀錄，重新洗牌接著出，避免下一題剛好和上一題一樣。
            const last = holder.deck[holder.deck.length - 1];
            settings = Object.assign({}, settings, { used: Core.forgetPool(settings.used, holder.pool) });
            holder.deck = Core.shuffle(holder.pool);
            holder.index = 0;
            if (holder.deck.length > 1 && last && holder.deck[0].key === last.key) {
                holder.deck.push(holder.deck.shift());
            }
            showToast(`${Core.levelName(level)}的題目都出過一輪了，重新洗牌。`);
        }
        const item = holder.deck[holder.index];
        holder.index += 1;
        settings = Object.assign({}, settings, { used: Core.markUsed(settings.used, item.key) });
        save();
        return Core.makeQuestion(item.type, item.raw);
    }

    /* ---------- 比賽 ---------- */

    function showView(view) {
        document.body.dataset.view = view;
        el.setup.hidden = view !== "setup";
        el.play.hidden = view !== "play";
        el.result.hidden = view !== "result";
        window.scrollTo(0, 0);
    }

    function startGame() {
        if (settings.types.length === 0) {
            return;
        }
        // 手機作答只有從手機作答服務開主畫面才能用。
        game = Core.createGame(Object.assign({}, settings, { phone: settings.phone && party.available }));
        prepareDecks();
        showView("play");
        keepAwake(true);
        prepareTurn();
    }

    function teamLabel(index) {
        return game.teams.length > 1 ? game.teams[index].name : "你";
    }

    function renderScoreboard() {
        // 手機作答大家同時答，不亮單一隊伍。
        const active = turn && !phoneGame() ? turn.answering : -1;
        el.scoreboard.replaceChildren(...game.teams.map((team, index) => {
            const item = make("li", "score-item");
            item.classList.toggle("is-active", index === active);
            item.dataset.team = String(index);
            const name = make("span", "score-name", team.name);
            const level = make("small", "score-level", Core.levelName(team.level));
            level.hidden = phoneGame();
            const score = make("span", "score-coins");
            score.append(make("strong", "score-value", String(team.score)), make("small", "score-unit", "金幣"));
            item.append(name, level, score);
            if (phoneGame()) {
                // 手機作答：出題時只顯示送出了沒，公布才看得到內容。
                const asking = turn && turn.phase === "asking";
                const sent = asking && party.submitted.includes(index);
                const online = party.online.includes(index);
                const badge = make("small", "score-phone", asking ? (sent ? "已送出" : online ? "作答中…" : "手機未連線") : online ? "手機已連線" : "手機未連線");
                badge.classList.toggle("is-sent", sent);
                name.append(badge);
            }
            return item;
        }));
    }

    function renderRoundInfo() {
        const round = Core.roundOf(game);
        el.playRound.textContent = phoneGame()
            ? `第 ${game.step + 1}／${Core.totalSteps(game)} 題`
            : `第 ${round + 1}／${game.rounds} 輪`;
        el.playFinal.hidden = !Core.isFinalRound(game);
        el.play.dataset.final = String(Core.isFinalRound(game));
    }

    function prepareTurn() {
        stopTimer();
        if (Core.isFinished(game)) {
            showResult();
            return;
        }
        const team = Core.turnTeam(game);
        turn = { phase: "ready", owner: team, answering: team, question: null, blocked: new Set(), wrong: [], paused: false };
        renderRoundInfo();
        renderScoreboard();
        if (phoneGame()) {
            el.readyTeam.replaceChildren(make("span", "ready-kicker", "大家一起答"), document.createTextNode(" "), make("span", "ready-name", `第 ${game.step + 1}／${Core.totalSteps(game)} 題`));
            el.readyLevel.textContent = `${Core.levelName(Core.levelNow(game))}難度・${game.teams.length > 1 ? "各隊同時用手機作答" : "用手機作答"}`;
        } else if (game.teams.length > 1) {
            el.readyTeam.replaceChildren(make("span", "ready-kicker", "輪到"), document.createTextNode(" "), make("span", "ready-name", game.teams[team].name));
            el.readyLevel.textContent = `${Core.levelName(game.teams[team].level)}難度・第 ${Core.roundOf(game) + 1}／${game.rounds} 輪`;
        } else {
            el.readyTeam.replaceChildren(make("span", "ready-name", `第 ${Core.roundOf(game) + 1} 題`));
            el.readyLevel.textContent = `${Core.levelName(game.teams[team].level)}難度・第 ${Core.roundOf(game) + 1}／${game.rounds} 輪`;
        }
        el.readyPoints.textContent = String(Core.pointsNow(game));
        el.ready.hidden = false;
        el.card.hidden = true;
        el.paused.hidden = true;
        el.stealPanel.hidden = true;
        el.judge.hidden = true;
        el.party.hidden = true;
        el.wall.hidden = true;
        el.feedback.hidden = true;
        if (phoneGame()) {
            pushParty("ready", { round: el.readyTeam.textContent.replace(/\s+/g, " ") });
        }
        // 還沒出題：圓環顯示這題有幾秒。
        el.playTimer.textContent = settings.seconds === 0 ? "不限時" : String(settings.seconds);
        el.play.dataset.untimed = String(settings.seconds === 0);
        setRing(1);
        el.play.dataset.warn = "false";
        updateTools();
        el.readyButton.focus();
    }

    function showQuestion() {
        if (!turn || turn.phase !== "ready") {
            return;
        }
        turn.question = drawQuestion(Core.levelNow(game));
        turn.seconds = Core.questionSeconds(settings.seconds, turn.question);
        turn.phase = "asking";
        el.ready.hidden = true;
        el.card.hidden = false;
        delete el.prompt.dataset.key;
        renderCard();
        if (isSoloWrite()) {
            resetPad(el.writeCanvas);
        }
        el.prompt.querySelectorAll(".jyu-pad canvas").forEach((canvas) => resetPad(canvas));
        el.card.classList.remove("is-new");
        void el.card.offsetWidth;
        el.card.classList.add("is-new");
        if (phoneGame()) {
            turn.qid = `${Date.now().toString(36)}-${game.step}`;
            party.submitted = [];
            pushParty("asking", { task: partyTask(turn.question) });
            renderScoreboard();
            renderPartyPanel();
        }
        sounds.show();
        startTimer();
        updateTools();
    }

    function renderCard() {
        const question = turn.question;
        el.cardType.textContent = Core.typeName(question.type);
        el.cardLevel.textContent = Core.levelName(question.level);
        // 等待搶答或沒人答對時沒有作答隊伍；自己玩時不顯示。
        const who = turn.answering >= 0 && game.teams.length > 1 ? game.teams[turn.answering].name : "";
        const action = turn.phase === "stealing" || (turn.phase === "reveal" && turn.answering !== turn.owner) ? "搶答" : "作答";
        el.cardTurn.textContent = phoneGame() ? "各隊用手機作答" : who ? `${who} ${action}` : "";
        el.cardTurn.hidden = !el.cardTurn.textContent;
        // 題庫來的題目才有 id，可以到題庫管理找到它。
        el.reportButton.hidden = !question.id || !window.HubBankLink;
        // 手機作答公布後：選項與作答區換成答案牆。
        el.card.dataset.party = phoneGame() && (turn.phase === "judge" || turn.phase === "reveal") ? "1" : "";
        el.cardAsk.textContent = isJudged(question) && question.type === "link"
            ? "哪一個字能和所有提示字組成詞？請說出答案"
            : Core.TYPES.find((type) => type.id === question.type).ask;
        if (question.type === "mix" || question.type === "four") {
            el.cardAsk.append(make("small", "card-ask-note", "（以教育部重編國語辭典修訂本為依據）"));
        }
        el.card.dataset.type = question.type;
        el.prompt.dataset.type = question.type;
        el.prompt.style.setProperty("--chars", String(Math.max(4, question.chars.length)));
        renderPrompt();
        renderChoices();
        renderOpen();
        renderWrite();
        // 每次重畫都決定答案牆要不要出現，上一場手機作答的答案牆才不會留在一般模式的畫面上。
        renderWall();
    }

    function renderPrompt() {
        const question = turn.question;
        const revealed = turn.phase === "reveal" || turn.phase === "judge";
        if (question.type === "jyu") {
            renderJyu(revealed);
            return;
        }
        if (question.type === "cross") {
            renderCross(revealed);
            return;
        }
        if (question.type === "mix") {
            renderMix(revealed);
            return;
        }
        if (question.type === "four") {
            renderFour(revealed);
            return;
        }
        if (question.type === "write") {
            // 每個字上方標注音，要寫的字是空格；公布時用標準楷書填回去。
            el.prompt.replaceChildren(...question.chars.map((char, index) => {
                const cell = make("span", "write-cell");
                const blank = index === question.mark;
                const glyph = make("span", blank ? "char blank" : "char", blank && !revealed ? "" : char);
                glyph.classList.toggle("is-answer", blank && revealed);
                if (blank) {
                    glyph.setAttribute("aria-label", revealed ? char : "要寫的字");
                }
                cell.classList.toggle("is-target", blank);
                cell.append(make("span", "write-zhuyin", question.zhuyin[index]), glyph);
                return cell;
            }));
            return;
        }
        if (question.type === "link") {
            // 九宮格：正中間是關鍵字，提示字依序放上、右、下、左，其他格是裝飾空格；公布時填入答案並標出組成的詞。
            const slots = [1, 5, 7, 3];
            const answer = question.choices[question.answer];
            const cells = Array.from({ length: 9 }, () => make("span", "link-cell is-blank"));
            question.chars.forEach((char, index) => {
                const cell = make("span", "link-cell");
                cell.dataset.index = String(index);
                cell.append(make("span", "link-char", char));
                if (revealed) {
                    cell.append(make("small", "link-word", question.words[index]));
                }
                cells[slots[index]] = cell;
            });
            const key = make("span", "link-cell is-key");
            key.append(make("span", "link-char", revealed ? answer : "？"));
            key.classList.toggle("is-answer", revealed);
            key.setAttribute("aria-label", revealed ? `關鍵字「${answer}」` : "要找的關鍵字");
            cells[4] = key;
            el.prompt.replaceChildren(...cells);
            return;
        }
        if (Core.SENTENCE_TYPES.includes(question.type)) {
            el.prompt.replaceChildren(make("span", "clue", question.prompt));
            return;
        }
        el.prompt.replaceChildren(...question.chars.map((char, index) => {
            if (question.type === "typo") {
                if (!question.selectable.includes(index)) {
                    return make("span", "char punct", char);
                }
                const button = make("button", "char", char);
                button.type = "button";
                button.dataset.index = String(index);
                button.disabled = revealed || turn.blocked.has(index) || !isAnswering() || phoneGame();
                button.classList.toggle("is-out", turn.blocked.has(index) && !turn.wrong.includes(index));
                button.classList.toggle("is-wrong", turn.wrong.includes(index));
                button.classList.toggle("is-answer", revealed && index === question.answer);
                if (revealed && index === question.answer) {
                    // 公布時在錯字上方標出正確的字。
                    button.dataset.fix = Array.from(question.solution)[index];
                }
                button.setAttribute("aria-label", `第 ${index + 1} 個字「${char}」`);
                return button;
            }
            if (question.type === "idiom" && index === question.mark) {
                const blank = make("span", "char blank", revealed ? char : "");
                blank.classList.toggle("is-answer", revealed);
                blank.setAttribute("aria-label", revealed ? char : "空格");
                return blank;
            }
            const span = make("span", "char", char);
            span.classList.toggle("is-mark", question.type === "sound" && index === question.mark);
            return span;
        }));
    }

    function renderChoices() {
        const question = turn.question;
        if (question.type === "typo" || question.type === "cross" || question.type === "four" || isJudged(question)) {
            el.choices.replaceChildren();
            el.choices.hidden = true;
            return;
        }
        el.choices.hidden = false;
        el.choices.dataset.type = question.type;
        const revealed = turn.phase === "reveal";
        el.choices.replaceChildren(...question.choices.map((choice, index) => {
            const button = make("button", "choice");
            button.type = "button";
            button.dataset.index = String(index);
            button.disabled = revealed || turn.blocked.has(index) || !isAnswering() || phoneGame();
            button.classList.toggle("is-out", turn.blocked.has(index) && !turn.wrong.includes(index));
            button.classList.toggle("is-wrong", turn.wrong.includes(index));
            button.classList.toggle("is-answer", revealed && index === question.answer);
            button.append(make("span", "choice-key", Core.LETTERS[index]), make("span", "choice-text", choice));
            return button;
        }));
    }

    // 不用選項、公布後由主持人判定對錯的題目：提筆寫字、舉一反三、去無成字，以及「只出題」的字字珠璣、四說新語。
    // 手機作答時四說新語一律手寫，也由主持人判定。
    function isJudged(question) {
        return question.type === "write" || question.type === "jyu" || question.type === "mix"
            || (question.type === "link" && game.linkMode === "open")
            || (question.type === "four" && (game.fourMode === "open" || game.phone));
    }

    /* ---------- 四說新語：左邊直書標題，四列綠框成語；公布時每句被挑的字亮起、組成答案 ---------- */

    function buildFour(question) {
        const title = make("span", "four-title", "四說新語");
        title.setAttribute("aria-hidden", "true");
        const rows = make("div", "four-rows");
        question.rows.forEach((row, rowIndex) => {
            const line = make("div", "four-row");
            line.setAttribute("aria-label", `第 ${rowIndex + 1} 句「${row.word}」`);
            row.chars.forEach((char, col) => {
                const cell = make("button", "four-char", char);
                cell.type = "button";
                cell.dataset.row = String(rowIndex);
                cell.dataset.col = String(col);
                line.append(cell);
            });
            rows.append(line);
        });
        const slots = make("div", "four-slots");
        for (let i = 0; i < 4; i += 1) {
            const slot = make("span", "four-slot");
            slot.style.setProperty("--i", String(i));
            slot.append(make("span", "four-slot-char"), make("small", "four-slot-from"));
            slots.append(slot);
        }
        el.prompt.replaceChildren(title, rows, slots);
        el.prompt.dataset.key = question.key;
    }

    function renderFour(revealed) {
        const question = turn.question;
        if (el.prompt.dataset.key !== question.key || !el.prompt.querySelector(".four-rows")) {
            buildFour(question);
        }
        const picking = game.fourMode === "pick" && !phoneGame();
        const picks = turn.picks || [];
        const rows = el.prompt.querySelector(".four-rows");
        rows.classList.toggle("is-revealed", revealed);
        rows.classList.toggle("is-picking", picking && isAnswering());
        rows.querySelectorAll(".four-char").forEach((cell) => {
            const row = Number(cell.dataset.row);
            const col = Number(cell.dataset.col);
            const answer = question.rows[row].pick === col;
            const order = picks.findIndex((item) => item.row === row && item.col === col);
            cell.disabled = !picking || !isAnswering();
            cell.classList.toggle("is-answer", revealed && answer);
            cell.classList.toggle("is-hint", Boolean(turn.hintShown) && turn.hintRow === row && answer && !revealed);
            cell.classList.toggle("is-picked", order >= 0 && !revealed);
            cell.dataset.order = order >= 0 ? String(order + 1) : "";
            cell.setAttribute("aria-pressed", String(order >= 0));
        });
        // 下方四格：點字作答時放點了的字；公布時依序放答案，下面標出是哪一句的字。
        const slots = el.prompt.querySelector(".four-slots");
        slots.hidden = !revealed && !picking;
        slots.classList.toggle("is-revealed", revealed);
        const byOrder = question.rows.slice().sort((a, b) => a.order - b.order);
        slots.querySelectorAll(".four-slot").forEach((slot, index) => {
            const pick = picks[index];
            slot.querySelector(".four-slot-char").textContent = revealed
                ? byOrder[index].chars[byOrder[index].pick]
                : pick ? question.rows[pick.row].chars[pick.col] : "";
            slot.querySelector(".four-slot-from").textContent = revealed ? byOrder[index].word : "";
        });
        slots.setAttribute("aria-label", revealed ? `答案「${question.answer}」` : `已點：${Core.fourWord(question, picks) || "還沒點"}`);
    }

    // 點字作答：每句只能點一個字（再點同一句換字，點同一個字取消）；點滿四個字自動對答案。
    function pickFour(row, col) {
        if (!isAnswering() || phoneGame() || game.fourMode !== "pick" || turn.question.type !== "four") {
            return;
        }
        const picks = turn.picks || [];
        const same = picks.some((item) => item.row === row && item.col === col);
        turn.picks = picks.filter((item) => item.row !== row);
        if (!same) {
            turn.picks.push({ row, col });
        }
        renderFour(false);
        if (turn.picks.length < turn.question.rows.length) {
            return;
        }
        const word = Core.fourWord(turn.question, turn.picks);
        turn.picks = [];
        if (word === turn.question.answer) {
            finishTurn(turn.answering, turn.phase === "stealing");
            return;
        }
        missed(`${teamLabel(turn.answering) === "你" ? "" : teamLabel(turn.answering)}答錯了（${word}）`);
    }

    /* ---------- 去無成字：左邊方框四個部件各自旋轉，右上「？」框；公布時去掉多餘部件、其他三個合成答案 ---------- */

    // 四個部件放在方框四角，位置稍微錯開；難度越高轉得越快。
    const MIX_SPOTS = [[25, 27], [74, 25], [27, 73], [73, 71]];
    const MIX_SPEED = { 1: [16, 22], 2: [9, 13], 3: [4.5, 7] };

    function buildMix(question) {
        const board = make("div", "mix-board");
        const [slow, fast] = MIX_SPEED[question.level] || MIX_SPEED[2];
        question.parts.forEach((part, index) => {
            const spot = make("span", "mix-part");
            spot.classList.toggle("is-extra", part === question.extra);
            spot.style.left = `${MIX_SPOTS[index][0] + (Math.random() * 6 - 3)}%`;
            spot.style.top = `${MIX_SPOTS[index][1] + (Math.random() * 6 - 3)}%`;
            spot.style.setProperty("--float", `${3 + Math.random() * 2}s`);
            const glyph = make("span", "mix-glyph", part);
            const seconds = slow + Math.random() * (fast - slow);
            glyph.style.animationName = index % 2 === 0 ? "mix-spin" : "mix-spin-back";
            glyph.style.animationDuration = `${seconds}s`;
            // 負的延遲讓每個部件一開始就停在隨機角度；不轉動時（減少動態）用 --start。
            glyph.style.animationDelay = `${-Math.random() * seconds}s`;
            glyph.style.setProperty("--start", `${Math.round(Math.random() * 300 + 30)}deg`);
            spot.append(glyph);
            board.append(spot);
        });
        board.append(make("span", "mix-answer", question.answer));
        const key = make("div", "mix-key");
        key.append(make("span", "mix-key-char", "？"), make("small", "mix-key-parts", ""));
        el.prompt.replaceChildren(board, key);
        el.prompt.dataset.key = question.key;
    }

    function renderMix(revealed) {
        const question = turn.question;
        if (el.prompt.dataset.key !== question.key || !el.prompt.querySelector(".mix-board")) {
            buildMix(question);
        }
        const board = el.prompt.querySelector(".mix-board");
        board.classList.toggle("is-hinted", Boolean(turn.hintShown));
        board.setAttribute("aria-label", `四個部件：${question.parts.join("、")}`);
        const key = el.prompt.querySelector(".mix-key");
        if (!revealed || board.classList.contains("is-revealed")) {
            return;
        }
        // 公布：每個部件從目前的角度轉回正的，接著多餘的變淡劃掉，其他三個飛到中間合成答案（時間差寫在 CSS）。
        board.querySelectorAll(".mix-glyph").forEach((glyph) => {
            const matrix = new DOMMatrixReadOnly(getComputedStyle(glyph).transform);
            const angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
            glyph.style.animation = "none";
            glyph.style.transform = `rotate(${angle}deg)`;
            void glyph.offsetWidth;
            glyph.style.transform = "rotate(0deg)";
        });
        board.classList.add("is-revealed");
        key.classList.add("is-revealed");
        key.querySelector(".mix-key-char").textContent = question.answer;
        key.querySelector(".mix-key-parts").textContent = question.formula;
        key.setAttribute("aria-label", `答案「${question.answer}」`);
    }

    /* ---------- 舉一反三：左邊注音大字卡，括號分成三列「部件＝？」 ---------- */

    // 換題時才重建格子（自己玩的手寫格不能因為重畫而被清掉）。
    function buildJyu(question) {
        const solo = game.teams.length === 1 && !game.phone;
        const sound = make("span", "jyu-sound");
        sound.append(make("span", "", question.sound));
        const rows = make("div", "jyu-rows");
        question.rows.forEach((row, index) => {
            const line = make("div", "jyu-row");
            line.dataset.index = String(index);
            const part = make("span", "jyu-cell jyu-part");
            part.dataset.pos = row.pos;
            part.setAttribute("aria-label", `部件「${row.part}」`);
            part.append(make("span", "", row.part));
            line.append(part, make("span", "jyu-eq", "＝"));
            if (solo) {
                const box = make("span", "jyu-cell jyu-pad");
                const canvas = document.createElement("canvas");
                canvas.setAttribute("aria-label", `第 ${index + 1} 列的手寫格`);
                attachPad(canvas, () => isAnswering() && turn.question === question);
                // 記住最後寫的是哪一格，按 C 清除這一格。
                canvas.addEventListener("pointerdown", () => {
                    lastPad = canvas;
                });
                box.append(canvas);
                line.append(box);
            }
            const answer = make("span", "jyu-cell jyu-answer");
            answer.append(make("span", "jyu-char"), make("small", "jyu-also"));
            const mark = make("button", "jyu-mark");
            mark.type = "button";
            mark.dataset.index = String(index);
            line.append(answer, mark, make("small", "jyu-hint", `提示：${row.hint}`));
            rows.append(line);
        });
        el.prompt.dataset.key = question.key;
        el.prompt.replaceChildren(sound, rows);
    }

    function renderJyu(revealed) {
        const question = turn.question;
        if (el.prompt.dataset.key !== question.key || !el.prompt.querySelector(".jyu-rows")) {
            buildJyu(question);
        }
        el.prompt.querySelectorAll(".jyu-row").forEach((line, index) => {
            const row = question.rows[index];
            line.querySelector(".jyu-answer").classList.toggle("is-revealed", revealed);
            line.querySelector(".jyu-char").textContent = revealed ? row.answers[0] : "？";
            line.querySelector(".jyu-also").textContent = revealed && row.answers.length > 1 ? `也可：${row.answers.slice(1).join("、")}` : "";
            const right = Boolean(turn.marks && turn.marks[index]);
            const mark = line.querySelector(".jyu-mark");
            mark.hidden = !revealed;
            mark.disabled = turn.phase !== "judge";
            mark.textContent = right ? "✓" : "✗";
            mark.classList.toggle("is-right", right);
            mark.setAttribute("aria-label", `第 ${index + 1} 列${right ? "寫對" : "寫錯"}${turn.phase === "judge" ? "，點一下切換" : ""}`);
            line.querySelector(".jyu-hint").hidden = !turn.hintShown;
            const pad = line.querySelector(".jyu-pad");
            if (pad) {
                pad.classList.toggle("is-locked", revealed);
            }
        });
    }

    function jyuCount() {
        return (turn.marks || []).filter(Boolean).length;
    }

    function updateJyuScore() {
        const count = jyuCount();
        el.judgeScore.textContent = `${count}／${turn.question.rows.length} 個字　＋${Core.jyuPoints(game, count)} 金幣`;
    }

    function toggleMark(index) {
        // 手機作答時改在答案牆上判定各隊（turn.marks 是每隊一組）。
        if (phoneGame() || !turn || turn.phase !== "judge" || turn.question.type !== "jyu" || index < 0 || index >= turn.question.rows.length) {
            return;
        }
        turn.marks[index] = !turn.marks[index];
        renderJyu(true);
        updateJyuScore();
    }

    function confirmJyu() {
        if (!turn || turn.phase !== "judge" || turn.question.type !== "jyu") {
            return;
        }
        const count = jyuCount();
        el.judge.hidden = true;
        finishTurn(count > 0 ? turn.owner : -1, false, "一個字都沒寫對", Core.jyuPoints(game, count), count);
    }

    /* ---------- 成語填字：縱橫交錯的格子，直接打字填入，公布時自動對答案 ---------- */

    const HAN = /\p{Script=Han}/u;

    function crossCellAt(r, c) {
        return el.prompt.querySelector(`.cross-input[data-key="${r},${c}"]`);
    }

    // 換題時才重建格子（重畫時保留已經填的字）。
    function buildCross(question) {
        const byKey = new Map(question.cells.map((cell) => [cell.key, cell]));
        const nodes = [];
        for (let r = 0; r < question.rows; r += 1) {
            for (let c = 0; c < question.cols; c += 1) {
                const cell = byKey.get(`${r},${c}`);
                if (!cell) {
                    nodes.push(make("span", "cross-cell is-void"));
                    continue;
                }
                const box = make("span", "cross-cell");
                box.dataset.key = cell.key;
                if (cell.given) {
                    box.classList.add("is-given");
                    box.append(make("span", "cross-char", cell.char));
                } else {
                    if (cell.part) {
                        const part = make("span", "cross-part", cell.part);
                        part.dataset.pos = cell.pos;
                        part.dataset.hidden = String(cell.partHidden);
                        box.append(part);
                    }
                    const input = document.createElement("input");
                    input.className = "cross-input";
                    input.dataset.key = cell.key;
                    input.dataset.r = String(r);
                    input.dataset.c = String(c);
                    input.setAttribute("aria-label", `第 ${r + 1} 列第 ${c + 1} 格${cell.part ? `，部件「${cell.part}」` : ""}`);
                    input.autocomplete = "off";
                    // 空白 placeholder 讓 CSS 判斷格子有沒有填字（填了就藏起部件）。
                    input.placeholder = " ";
                    box.append(input);
                }
                nodes.push(box);
            }
        }
        el.prompt.dataset.key = question.key;
        el.prompt.style.setProperty("--cols", String(question.cols));
        el.prompt.style.setProperty("--rows", String(question.rows));
        el.prompt.replaceChildren(...nodes);
    }

    function renderCross(revealed) {
        const question = turn.question;
        if (el.prompt.dataset.key !== question.key || !el.prompt.querySelector(".cross-cell")) {
            buildCross(question);
        }
        const fills = turn.fills || {};
        for (const cell of question.cells) {
            const box = el.prompt.querySelector(`.cross-cell[data-key="${cell.key}"]`);
            const part = box.querySelector(".cross-part");
            if (part) {
                part.hidden = (cell.partHidden && !turn.hintShown) || revealed;
            }
            const input = box.querySelector(".cross-input");
            if (!input) {
                continue;
            }
            input.disabled = !isAnswering() || phoneGame();
            const right = fills[cell.key] === cell.char;
            // 手機作答時主畫面的格子沒人填，公布時只填上正確答案（各隊對錯看答案牆的小格子）。
            const party = phoneGame();
            box.classList.toggle("is-right", revealed && right && !party);
            box.classList.toggle("is-wrong", revealed && !right && !party);
            box.classList.toggle("is-solution", revealed && party);
            // 公布時顯示正確的字；填錯的格子另外標出原本填的字。
            input.value = revealed ? cell.char : fills[cell.key] || "";
            box.dataset.was = revealed && !right && !party && fills[cell.key] ? fills[cell.key] : "";
        }
    }

    // 輸入框只留最後一個中文字（注音輸入法組字中不處理）。
    function takeCrossInput(input) {
        const chars = Array.from(input.value).filter((char) => HAN.test(char));
        const char = chars.length > 0 ? chars[chars.length - 1] : "";
        // 有的瀏覽器組字結束會再送一次 input，同一個字不重複往前跳。
        const before = (turn.fills || {})[input.dataset.key] || "";
        input.value = char;
        turn.fills = Object.assign({}, turn.fills, { [input.dataset.key]: char });
        if (char && char !== before) {
            moveCross(input, 1);
        }
    }

    // 沿著目前的方向移到下一個（或上一個）要填的格子。
    function moveCross(input, step, dir) {
        const way = dir || turn.crossDir || "h";
        let r = Number(input.dataset.r);
        let c = Number(input.dataset.c);
        const question = turn.question;
        for (let i = 0; i < Math.max(question.rows, question.cols); i += 1) {
            r += way === "v" ? step : 0;
            c += way === "h" ? step : 0;
            const box = el.prompt.querySelector(`.cross-cell[data-key="${r},${c}"]`);
            if (!box) {
                return;
            }
            const next = crossCellAt(r, c);
            if (next) {
                next.focus();
                return;
            }
        }
    }

    // 點到的格子只屬於一個方向的成語時，打字就沿著那個方向前進。
    function setCrossDir(input) {
        const key = input.dataset.key;
        const dirs = turn.question.words.filter((item) => item.keys.includes(key)).map((item) => item.dir);
        if (!dirs.includes(turn.crossDir)) {
            turn.crossDir = dirs[0] || "h";
        }
    }

    function revealCross(reason) {
        if (!turn || turn.phase !== "asking" || turn.question.type !== "cross") {
            return;
        }
        el.prompt.querySelectorAll(".cross-input").forEach((input) => {
            if (input.value && !turn.fills[input.dataset.key]) {
                takeCrossInput(input);
            }
        });
        const total = turn.question.words.length;
        const count = Core.crossCorrect(turn.question, turn.fills);
        finishTurn(count > 0 ? turn.owner : -1, false, `${reason ? `${reason}！` : ""}一個成語都沒填對`, Core.crossPoints(game, count, total), count);
    }

    function renderOpen() {
        const question = turn.question;
        const jyu = question.type === "jyu";
        const cross = question.type === "cross";
        const four = question.type === "four";
        const show = jyu || cross || four || question.type === "mix" || (question.type === "link" && isJudged(question));
        el.open.hidden = !show;
        if (!show) {
            return;
        }
        const revealed = turn.phase === "judge" || turn.phase === "reveal";
        const name = game.teams.length > 1 ? game.teams[turn.owner].name : "";
        if (phoneGame()) {
            el.openTip.textContent = "各隊在手機上作答，送出後按「公布答案」";
        } else if (cross) {
            el.openTip.textContent = name ? `${name}說出答案，由主持人點格子打字填入；填好按「公布答案」` : "點格子打字填入，填好按「公布答案」";
        } else if (jyu) {
            el.openTip.textContent = name ? `${name}在紙上依序寫出三個字，寫好按「公布答案」` : "在每一列的格子寫字，寫好按「公布答案」";
        } else if (question.type === "mix") {
            el.openTip.textContent = name ? `${name}寫出或說出答案後，按「公布答案」` : "想好是哪個字後，按「公布答案」對照";
        } else if (four && !isJudged(question)) {
            el.openTip.textContent = `${name ? `${name}：` : ""}每句點一個字，依詞語的順序點；點滿四個字自動對答案`;
        } else if (four) {
            el.openTip.textContent = name ? `${name}寫出或說出答案後，按「公布答案」` : "想好是哪四個字後，按「公布答案」對照";
        } else {
            el.openTip.textContent = name ? `${name}說出答案後，按「公布答案」` : "想好答案後，按「公布答案」對照";
        }
        el.openTip.hidden = revealed;
        el.openHint.textContent = turn.hintText || "";
        el.openHint.hidden = !turn.hintText;
        el.openDone.hidden = revealed || phoneGame() || (four && !isJudged(question));
        el.openDone.disabled = !isAnswering();
    }

    function isSoloWrite() {
        return Boolean(turn && turn.question) && turn.question.type === "write" && game.teams.length === 1 && !game.phone;
    }

    function renderWrite() {
        const question = turn.question;
        el.write.hidden = question.type !== "write";
        if (question.type !== "write") {
            return;
        }
        const solo = game.teams.length === 1 && !game.phone;
        const revealed = turn.phase === "judge" || turn.phase === "reveal";
        el.writeSentence.textContent = `用法：${question.sentence}`;
        if (game.phone) {
            el.writeTip.textContent = "各隊在手機上寫出「○」的字，送出後按「公布答案」";
        } else {
            el.writeTip.textContent = solo
                ? "在田字格裡寫出「○」的字"
                : `${game.teams[turn.owner].name}請在紙上寫出「○」的字`;
        }
        el.writeTip.hidden = revealed;
        el.writeHint.textContent = `提示：部首是「${question.radical}」部`;
        el.writeHint.hidden = !turn.hintShown;
        el.writeDone.hidden = revealed || game.phone;
        el.writeDone.disabled = !isAnswering();
        el.writePad.hidden = !solo;
        el.writePad.classList.toggle("is-locked", revealed);
        el.writeClear.disabled = !isAnswering();
        el.writeAnswer.hidden = !revealed;
        el.writeChar.textContent = question.answer;
        el.writeStroke.href = STROKE_URL + encodeURIComponent(question.answer);
    }

    // 寫好了、說出答案或時間到：公布答案，由主持人（自己玩時由自己）判定對錯。這類題目不開放搶答。
    function startJudge(reason) {
        if (!turn || turn.phase !== "asking" || !isJudged(turn.question)) {
            return;
        }
        const verb = turn.question.type === "link" || turn.question.type === "mix" || turn.question.type === "four" ? "答" : "寫";
        const jyu = turn.question.type === "jyu";
        stopTimer();
        turn.phase = "judge";
        turn.paused = false;
        turn.marks = jyu ? turn.question.rows.map(() => false) : null;
        renderCard();
        el.judgeRight.hidden = jyu;
        el.judgeWrong.hidden = jyu;
        el.judgeScore.hidden = !jyu;
        el.judgeConfirm.hidden = !jyu;
        if (jyu) {
            el.judgeTitle.textContent = `${reason ? `${reason}！` : ""}${game.teams.length > 1 ? `${game.teams[turn.owner].name}寫對幾個？` : "對照參考答案，你寫對幾個？"}點每一列的 ✓／✗ 切換`;
            updateJyuScore();
            el.judge.hidden = false;
            el.playTimer.textContent = "";
            updateTools();
            el.judgeConfirm.focus();
            return;
        }
        const solo = turn.question.type === "write" ? "對照標準字，你寫對了嗎？" : "你答對了嗎？";
        el.judgeTitle.textContent = `${reason ? `${reason}！` : ""}${game.teams.length > 1 ? `${game.teams[turn.owner].name}${verb}對了嗎？` : solo}`;
        el.judgeRight.replaceChildren(make("kbd", "", "Y"), document.createTextNode(` ${verb}對了`));
        el.judgeWrong.replaceChildren(make("kbd", "", "N"), document.createTextNode(` ${verb}錯了`));
        el.judge.hidden = false;
        el.playTimer.textContent = "";
        updateTools();
        el.judgeRight.focus();
    }

    function judge(right) {
        if (!turn || turn.phase !== "judge") {
            return;
        }
        el.judge.hidden = true;
        finishTurn(right ? turn.owner : -1, false, right ? undefined : (turn.question.type === "write" ? "寫錯了" : "答錯了"));
    }

    /* ---------- 手寫板（自己玩的寫字題、舉一反三；程式在 pad.js） ---------- */

    const resetPad = (canvas, keep) => window.HanziPad.reset(canvas, keep);
    const attachPad = (canvas, canDraw) => window.HanziPad.attach(canvas, canDraw);

    attachPad(el.writeCanvas, () => isAnswering() && isSoloWrite());

    window.addEventListener("resize", () => {
        if (!turn || !turn.question || el.card.hidden) {
            return;
        }
        if (isSoloWrite() && !el.writePad.hidden) {
            resetPad(el.writeCanvas, true);
        }
        el.prompt.querySelectorAll(".jyu-pad canvas").forEach((canvas) => resetPad(canvas, true));
    });

    function isAnswering() {
        return Boolean(turn) && !turn.paused && (turn.phase === "asking" || turn.phase === "stealing");
    }

    function choose(index) {
        if (!isAnswering() || turn.blocked.has(index) || phoneGame()) {
            return;
        }
        const question = turn.question;
        if (question.type === "typo" ? !question.selectable.includes(index) : index < 0 || index >= question.choices.length) {
            return;
        }
        if (index === question.answer) {
            finishTurn(turn.answering, turn.phase === "stealing");
            return;
        }
        turn.wrong.push(index);
        turn.blocked.add(index);
        missed(`${teamLabel(turn.answering) === "你" ? "" : teamLabel(turn.answering)}答錯了`);
    }

    // 答錯或時間到：第一次可以開放別隊搶答，否則直接公布答案。
    function missed(reason) {
        if (phoneGame()) {
            startPartyJudge(reason);
            return;
        }
        if (turn.question.type === "cross") {
            revealCross(reason);
            return;
        }
        if (isJudged(turn.question)) {
            startJudge(reason);
            return;
        }
        stopTimer();
        sounds.wrong();
        if (turn.phase === "asking" && game.steal) {
            turn.phase = "steal-pick";
            turn.answering = -1;
            renderCard();
            renderScoreboard();
            el.stealTitle.textContent = `${reason}！其他隊要搶答嗎？`;
            el.stealTeams.replaceChildren(...game.teams.map((team, index) => {
                if (index === turn.owner) {
                    return null;
                }
                const button = make("button", "steal-button");
                button.type = "button";
                button.dataset.team = String(index);
                button.append(make("kbd", "", String(index + 1)), document.createTextNode(` ${team.name}搶答`));
                return button;
            }).filter(Boolean));
            el.stealPanel.hidden = false;
            el.playTimer.textContent = "";
            updateTools();
            el.stealTeams.querySelector("button").focus();
            return;
        }
        finishTurn(-1, false, reason);
    }

    function startSteal(index) {
        if (!turn || turn.phase !== "steal-pick" || index === turn.owner || index < 0 || index >= game.teams.length) {
            return;
        }
        turn.phase = "stealing";
        turn.answering = index;
        turn.picks = [];
        el.stealPanel.hidden = true;
        renderCard();
        renderScoreboard();
        sounds.show();
        startTimer();
        updateTools();
    }

    // custom、count：舉一反三依寫對幾個字給的分數與字數。
    function finishTurn(winner, stolen, reason, custom, count) {
        stopTimer();
        turn.phase = "reveal";
        const question = turn.question;
        const points = typeof custom === "number" ? custom : Core.pointsNow(game);
        game = Core.recordTurn(game, question, winner, stolen, custom);
        turn.answering = winner;
        renderCard();
        renderScoreboard();
        if (winner >= 0) {
            // 加分的隊伍燈箱亮一下，飄出「＋金幣」。
            const box = el.scoreboard.querySelector(`[data-team="${winner}"]`);
            box.dataset.gain = `＋${points}`;
            box.classList.add("is-gain");
        }
        el.stealPanel.hidden = true;
        el.feedback.hidden = false;
        el.feedback.dataset.result = winner >= 0 ? "correct" : "wrong";
        if (winner >= 0) {
            sounds.correct();
            const name = game.teams.length > 1 ? game.teams[winner].name : "";
            let who = `${name}${stolen ? "搶答" : ""}答對`;
            if (question.type === "jyu") {
                who = `${name}寫對 ${count} 個字`;
            } else if (question.type === "cross") {
                who = `${name}填對 ${count}／${question.words.length} 個成語`;
            }
            el.feedbackResult.textContent = `${who}！＋${points} 金幣`;
        } else {
            el.feedbackResult.textContent = reason || "沒有人答對";
        }
        renderSolution(question);
        el.feedbackNote.textContent = question.note;
        el.feedbackNote.hidden = !question.note;
        el.nextLabel.textContent = Core.isFinished(game) ? "看比賽結果" : "下一題";
        updateTools();
        el.next.focus();
    }

    function renderSolution(question) {
        if (question.type === "jyu") {
            el.feedbackSolution.textContent = `參考答案：${question.solution}`;
            return;
        }
        if (question.type === "cross") {
            el.feedbackSolution.textContent = `答案：${question.solution}`;
            return;
        }
        if (question.type === "typo") {
            const right = Array.from(question.solution);
            el.feedbackSolution.replaceChildren(document.createTextNode("正確寫法："), ...right.map((char, index) => (
                index === question.answer ? make("mark", "", char) : document.createTextNode(char)
            )));
            return;
        }
        if (question.type === "idiom" || question.type === "write") {
            el.feedbackSolution.replaceChildren(document.createTextNode("答案："), ...question.chars.map((char, index) => (
                index === question.mark ? make("mark", "", char) : document.createTextNode(char)
            )));
            return;
        }
        el.feedbackSolution.replaceChildren(document.createTextNode("答案："), make("mark", "", question.type === "sound" ? question.choices[question.answer] : question.solution));
    }

    function updateTools() {
        const answering = isAnswering();
        const team = answering ? game.teams[turn.answering] : null;
        // 寫字題沒有選項可刪，改成提示部首；和刪去法共用每隊一次。
        // 只出題的字字珠璣也沒有選項，改成提示二選一；舉一反三提示每一列的詞語。
        const question = turn && turn.question;
        const type = question ? question.type : "";
        const open = type === "link" && isJudged(question);
        const mix = type === "mix";
        const four = type === "four";
        const hidden = type === "cross" && !question.cells.some((cell) => cell.partHidden);
        // 手機作答時各隊同時作答，不用提示與刪去法。
        el.hint.disabled = !answering || team.hintUsed || hidden || phoneGame();
        if (team && team.hintUsed) {
            el.hint.textContent = type === "write" || type === "jyu" || type === "cross" || open || mix || four ? "提示已用過" : "刪去法已用過";
        } else {
            el.hint.textContent = type === "write" ? "提示部首" : type === "jyu" ? "提示詞語" : type === "cross" ? "提示部件" : open ? "提示二選一" : mix ? "提示多餘部件" : four ? "提示一個字" : "刪去法";
        }
        el.pause.disabled = !answering && !(turn && turn.paused);
        el.pause.textContent = turn && turn.paused ? "繼續" : "暫停";
    }

    function useHint() {
        if (!isAnswering() || game.teams[turn.answering].hintUsed) {
            return;
        }
        if (turn.question.type === "write" || turn.question.type === "jyu" || turn.question.type === "cross") {
            turn.hintShown = true;
            game = Core.useHint(game, turn.answering);
            renderWrite();
            renderPrompt();
            updateTools();
            return;
        }
        if (turn.question.type === "mix") {
            // 去無成字：多餘的部件變淡。
            turn.hintShown = true;
            turn.hintText = "提示：變淡的部件用不到";
            game = Core.useHint(game, turn.answering);
            renderPrompt();
            renderOpen();
            updateTools();
            return;
        }
        if (turn.question.type === "four") {
            // 四說新語：隨機亮出其中一句要挑的字。
            const row = Math.floor(Math.random() * turn.question.rows.length);
            const item = turn.question.rows[row];
            turn.hintShown = true;
            turn.hintRow = row;
            turn.hintText = `提示：「${item.word}」要挑「${item.chars[item.pick]}」`;
            game = Core.useHint(game, turn.answering);
            renderPrompt();
            renderOpen();
            updateTools();
            return;
        }
        if (isJudged(turn.question)) {
            // 只出題的字字珠璣：用刪去法留下的兩個字當提示。
            const removed = Core.eliminate(turn.question, []);
            const left = turn.question.choices.filter((_, index) => !removed.includes(index));
            turn.hintText = `提示：答案是「${left[0]}」或「${left[1]}」`;
            game = Core.useHint(game, turn.answering);
            renderOpen();
            updateTools();
            return;
        }
        const removed = Core.eliminate(turn.question, [...turn.blocked]);
        removed.forEach((index) => turn.blocked.add(index));
        game = Core.useHint(game, turn.answering);
        renderCard();
        updateTools();
        showToast(`${teamLabel(turn.answering) === "你" ? "" : game.teams[turn.answering].name}用了刪去法`);
    }

    /* ---------- 倒數 ---------- */

    // 倒數圓環：fraction 是剩下的比例（1 是滿圈）。
    function setRing(fraction) {
        el.ringArc.style.setProperty("--ring", String(Math.max(0, Math.min(1, fraction))));
    }

    function startTimer() {
        turn.remaining = turn.seconds * 1000;
        turn.lastSecond = -1;
        el.play.dataset.warn = "false";
        el.play.dataset.untimed = String(turn.seconds === 0);
        setRing(1);
        if (turn.seconds === 0) {
            el.playTimer.textContent = "不限時";
            return;
        }
        turn.deadline = performance.now() + turn.remaining;
        tick();
    }

    function stopTimer() {
        cancelAnimationFrame(frame);
        el.play.dataset.warn = "false";
    }

    function tick() {
        cancelAnimationFrame(frame);
        if (!isAnswering() || turn.seconds === 0) {
            return;
        }
        const remaining = Math.max(0, turn.deadline - performance.now());
        const seconds = Math.ceil(remaining / 1000);
        el.playTimer.textContent = Core.formatClock(remaining / 1000);
        setRing(remaining / (turn.seconds * 1000));
        el.play.dataset.warn = String(seconds <= WARN_SECONDS);
        if (seconds !== turn.lastSecond) {
            if (seconds <= WARN_SECONDS && seconds > 0 && turn.lastSecond !== -1) {
                sounds.warn();
            }
            turn.lastSecond = seconds;
        }
        if (remaining <= 0) {
            missed("時間到");
            return;
        }
        frame = requestAnimationFrame(tick);
    }

    function pauseGame() {
        if (!isAnswering()) {
            return;
        }
        turn.paused = true;
        if (turn.seconds > 0) {
            turn.remaining = Math.max(0, turn.deadline - performance.now());
            el.playTimer.textContent = Core.formatClock(turn.remaining / 1000);
        }
        cancelAnimationFrame(frame);
        el.paused.hidden = false;
        el.card.hidden = true;
        if (phoneGame()) {
            pushParty("paused");
            renderPartyPanel();
        }
        updateTools();
        el.resume.focus();
    }

    function resumeGame() {
        if (!turn || !turn.paused) {
            return;
        }
        turn.paused = false;
        el.paused.hidden = true;
        el.card.hidden = false;
        renderCard();
        if (phoneGame()) {
            pushParty("asking", { task: partyTask(turn.question) });
            renderPartyPanel();
        }
        updateTools();
        if (turn.seconds > 0) {
            turn.deadline = performance.now() + turn.remaining;
            tick();
        }
    }

    /* ---------- 結算 ---------- */

    function showResult() {
        stopTimer();
        keepAwake(false);
        turn = null;
        el.party.hidden = true;
        pushParty("idle");
        const ranks = Core.ranking(game.teams);
        const top = ranks.filter((item) => item.rank === 1);
        const multi = game.teams.length > 1;
        if (!multi) {
            const team = game.teams[0];
            el.resultTitle.textContent = "挑戰結束";
            el.resultSummary.textContent = `答對 ${team.correct}／${game.history.length} 題，共 ${team.score} 金幣`;
        } else if (game.teams.every((team) => team.score === 0)) {
            el.resultTitle.textContent = "比賽結束";
            el.resultSummary.textContent = "這局沒有隊伍拿到金幣，再接再厲！";
        } else if (top.length > 1) {
            el.resultTitle.textContent = "平手！";
            el.resultSummary.textContent = `${top.map((item) => game.teams[item.index].name).join("、")} 同分，各 ${game.teams[top[0].index].score} 金幣`;
        } else {
            el.resultTitle.textContent = `${game.teams[top[0].index].name} 獲勝！`;
            el.resultSummary.textContent = `共 ${game.teams[top[0].index].score} 金幣`;
        }
        const anyScore = game.teams.some((team) => team.score > 0);
        el.podium.replaceChildren(...ranks.map((item) => {
            const team = game.teams[item.index];
            const li = make("li", "podium-item");
            // 全部 0 分時不排名次，也不標冠軍色。
            li.dataset.rank = anyScore ? String(item.rank) : "";
            // 手機作答難度是全場一個，不列各隊難度。
            const detail = `答對 ${team.correct} 題${team.stolen > 0 ? `（搶答 ${team.stolen}）` : ""}${game.phone ? "" : `・${Core.levelName(team.level)}`}`;
            li.append(
                make("span", "podium-rank", multi && anyScore ? `第 ${item.rank} 名` : ""),
                make("span", "podium-name", team.name),
                make("small", "podium-detail", detail),
                make("strong", "podium-score", `${team.score}`)
            );
            return li;
        }));
        el.historyList.replaceChildren(...game.history.map((item) => {
            const li = make("li", "history-item");
            const scored = item.party ? item.results.some((got) => got > 0) : item.winner >= 0;
            li.dataset.result = scored ? "correct" : "wrong";
            const who = multi && !item.party ? `${game.teams[item.team].name}・` : "";
            let result = "沒人答對";
            if (item.party) {
                const list = item.results.map((got, index) => (got > 0 ? `${multi ? game.teams[index].name : ""}+${got}` : "")).filter(Boolean);
                result = list.length > 0 ? list.join("、") : "沒人答對";
            } else if (item.winner >= 0) {
                result = `${multi ? game.teams[item.winner].name : ""}${item.stolen ? "搶答" : ""}答對 +${item.points}`;
            }
            li.append(
                make("small", "history-meta", `${who}${Core.typeName(item.type)}・${Core.levelName(item.level)}`),
                make("span", "history-prompt", item.prompt),
                make("span", "history-solution", `→ ${item.solution}`),
                make("small", "history-result", result)
            );
            return li;
        }));
        renderStand(ranks, multi && anyScore);
        if (game.history.length > 0) {
            sounds.end();
        }
        showView("result");
        el.again.focus();
    }

    // 頒獎台：前三名依 2、1、3 的順序排，同分同名次；自己玩或全部 0 分時不顯示。
    function renderStand(ranks, show) {
        el.stand.hidden = !show;
        if (!show) {
            el.stand.replaceChildren();
            return;
        }
        const top = ranks.slice(0, 3);
        const order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
        el.stand.replaceChildren(...order.map((item) => {
            const team = game.teams[item.index];
            const li = make("li", "stand-item");
            // 台子高低看名次，同分的隊伍站一樣高。
            li.dataset.place = String(Math.min(item.rank, 3));
            li.append(
                make("span", "stand-rank", `第 ${item.rank} 名`),
                make("span", "stand-name", team.name),
                make("span", "stand-score", `${team.score} 金幣`)
            );
            return li;
        }));
    }

    function quitGame() {
        if (!game) {
            return;
        }
        if (!window.confirm("結束這場比賽，直接看目前的結果？")) {
            return;
        }
        stopTimer();
        showResult();
    }


    /* ---------- 手機作答（從聚會手機服務 8769 開主畫面才有，見 party/README.md） ---------- */

    const GAME_ID = "hanzi-quiz";
    // online、submitted 是隊伍的編號；answers 是各隊這一題檢查過的答案 { "0": { qid, answer, at } }。
    const party = { available: false, link: null, state: null, task: null, urls: [], qr: [], online: [], submitted: [], answers: {}, idleTimer: 0 };

    // 這一頁是不是聚會手機服務開的（正式 8769；自動測試另開連接埠，所以也看路徑）。
    function served() {
        return Boolean(window.PartyHost) && (PartyHost.served() || location.pathname.startsWith(`/${GAME_ID}/`));
    }

    function phoneGame() {
        return Boolean(game && game.phone);
    }

    // 還沒開始、開了手機作答才收新隊伍；可以給手機頂替的「第 N 隊」也算空位，上限要把它們加回來。
    function joinRule() {
        if (game || !settings.phone) {
            return null;
        }
        const names = settings.teams.map((team) => team.name);
        return { max: Core.MAX_TEAMS + PartyHost.freeSlots(names, party.state).length };
    }

    // 告訴手機目前的狀態；共用服務會依序送出，晚送的不會蓋掉新的。
    function pushParty(phase, extra) {
        if (!party.link) {
            return;
        }
        const teams = (game ? game.teams : settings.teams).map((team) => team.name);
        const info = Object.assign({ task: null, reveal: null, round: "" }, extra);
        // 成語填字：手機用「列,欄」找格子。
        if (info.task && info.task.kind === "cross") {
            info.task = Object.assign({}, info.task, { cells: info.task.cells.map((cell) => Object.assign({ key: `${cell.r},${cell.c}` }, cell)) });
        }
        if (phase === "asking") {
            party.task = info.task;
        }
        party.link.push({
            phase,
            qid: (turn && turn.qid) || "",
            accepting: phase === "asking",
            once: false,
            seats: teams.map((name) => ({ name })),
            public: { phase, task: info.task, reveal: info.reveal, round: info.round || "" },
            private: {},
            join: joinRule()
        });
    }

    // 設定畫面改隊伍時，讓手機的隊伍清單跟著更新。
    function pushIdleSoon() {
        clearTimeout(party.idleTimer);
        party.idleTimer = setTimeout(() => {
            if (!game) {
                pushParty("idle");
            }
        }, 300);
    }

    const HAN_CHAR = /^[㐀-鿿豈-﫿\u{20000}-\u{3134f}]$/u;
    const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

    // 手機送來的答案依題型檢查（共用服務不懂遊戲規則，原本 8768 服務做的檢查搬到這裡）；不對就回傳 null 當沒送。
    function cleanAnswer(task, answer) {
        if (!task) {
            return null;
        }
        if (task.kind === "choice") {
            return Number.isInteger(answer) && answer >= 0 && answer < task.choices.length ? answer : null;
        }
        if (task.kind === "typo") {
            return Number.isInteger(answer) && task.selectable.includes(answer) ? answer : null;
        }
        if (task.kind === "pads") {
            return Array.isArray(answer) && answer.length === task.labels.length
                && answer.every((image) => typeof image === "string" && image.length <= 300000 && PNG.test(image)) ? answer : null;
        }
        const editable = new Set(task.cells.filter((cell) => !cell.given).map((cell) => `${cell.r},${cell.c}`));
        if (!answer || typeof answer !== "object" || Array.isArray(answer)) {
            return null;
        }
        const out = {};
        for (const [key, value] of Object.entries(answer)) {
            if (!editable.has(key) || typeof value !== "string" || (value && !HAN_CHAR.test(value))) {
                return null;
            }
            out[key] = value;
        }
        return out;
    }

    function onParty(state) {
        if (!state) {
            return;
        }
        party.state = state;
        party.online = state.seats.map((seat, index) => (seat.online ? index : -1)).filter((index) => index >= 0);
        const qid = turn && turn.qid;
        const answers = {};
        for (const [key, item] of Object.entries(state.inputs || {})) {
            if (!item || item.qid !== qid) {
                continue;
            }
            const answer = cleanAnswer(party.task, item.value);
            if (answer !== null) {
                answers[key] = { qid: item.qid, answer, at: item.at };
            }
        }
        party.answers = answers;
        party.submitted = Object.keys(answers).map(Number);
        renderPhoneStatus();
        if (!game) {
            renderSummary();
        }
        if (phoneGame() && turn) {
            renderScoreboard();
            renderPartyPanel();
        }
    }

    // 手機自己輸入隊名加入：頂替還沒有手機的「第 N 隊」，沒有就多開一隊（最多 4 隊）。
    function onPartyJoin(request) {
        if (game) {
            return { error: "比賽已經開始，請等下一場再加入" };
        }
        if (!settings.phone) {
            return { error: "主持人沒有開「用手機作答」" };
        }
        const names = settings.teams.map((team) => team.name);
        const result = PartyHost.checkJoin(request.name.trim().slice(0, 12), names, Infinity);
        if (result.error) {
            return result;
        }
        const slot = PartyHost.freeSlot(names, party.state);
        let teams;
        if (slot >= 0) {
            teams = settings.teams.map((team, index) => (index === slot ? { name: result.name, level: team.level } : team));
        } else if (names.length >= Core.MAX_TEAMS) {
            return { error: `隊伍已滿（最多 ${Core.MAX_TEAMS} 隊）` };
        } else {
            teams = settings.teams.concat({ name: result.name, level: settings.teams[settings.teams.length - 1].level });
        }
        update({ teams: Core.makeTeams(teams.length, teams) });
        showToast(`「${result.name}」用手機加入了`);
        return result;
    }

    function renderPhoneStatus() {
        el.phoneMode.hidden = !party.available;
        el.phoneOff.hidden = party.available;
        el.playQr.hidden = !party.available;
        if (!party.available) {
            return;
        }
        el.phoneToggle.checked = settings.phone;
        const teams = game ? game.teams : settings.teams;
        const joined = PartyHost.joined(party.state);
        const count = teams.filter((team) => joined.has(team.name)).length;
        el.phoneOnline.textContent = `已加入 ${count}／${teams.length} 隊`;
        el.phoneTeams.replaceChildren(...teams.map((team) => {
            const on = joined.has(team.name);
            const item = make("li", "", team.name);
            item.classList.toggle("is-online", on);
            item.append(make("small", "", on ? "已加入" : "未加入"));
            return item;
        }));
        renderTeamStatus();
    }

    // 設定頁的隊名旁標「已加入／未加入」（和其他聚會遊戲一樣）。
    function renderTeamStatus() {
        const show = party.available && settings.phone;
        const joined = PartyHost.joined(party.state);
        el.teamList.querySelectorAll(".team-row").forEach((row, index) => {
            const status = row.querySelector(".team-status");
            if (!status) {
                return;
            }
            const team = settings.teams[index];
            const on = Boolean(team) && joined.has(team.name);
            status.hidden = !show;
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
        });
    }

    function openPhoneDialog() {
        if (!party.available) {
            return;
        }
        // QR code 是服務自己產生的 SVG（只有本機主畫面拿得到）。
        el.phoneQr.innerHTML = party.qr[0] || "";
        el.phoneUrl.textContent = party.urls[0] || "找不到區網位址，請確認電腦已連上 Wi-Fi。";
        renderPhoneStatus();
        el.phoneDialog.hidden = false;
        el.phoneDialogClose.focus();
    }

    // 快速鍵一覽：正在作答時先暫停，免得看說明時倒數還在跑。
    function openKeysDialog() {
        if (isAnswering()) {
            pauseGame();
        }
        el.keysDialog.hidden = false;
        el.keysDialogClose.focus();
    }

    function closeKeysDialog() {
        el.keysDialog.hidden = true;
        // 暫停中就把焦點放回「繼續」，空白鍵可以直接接著玩。
        if (turn && turn.paused) {
            el.resume.focus();
        }
    }

    // 自己玩的手寫格：提筆寫字清整格，舉一反三清最後寫的那一列。
    function clearPad() {
        if (!isAnswering()) {
            return;
        }
        if (isSoloWrite()) {
            resetPad(el.writeCanvas);
        } else if (turn.question.type === "jyu" && lastPad && el.prompt.contains(lastPad)) {
            resetPad(lastPad);
        }
    }

    function toggleSound() {
        update({ sound: !settings.sound });
        showToast(settings.sound ? "音效：開" : "音效：關");
    }

    // 四說新語點字作答：方向鍵在 4×4 的字之間移動（還沒選到字時先停在第一個字）。
    function moveFour(dr, dc) {
        const current = document.activeElement && document.activeElement.matches("#prompt .four-char") ? document.activeElement : null;
        let row = current ? Number(current.dataset.row) + dr : 0;
        let col = current ? Number(current.dataset.col) + dc : 0;
        const rows = turn.question.rows.length;
        row = (row + rows) % rows;
        col = (col + 4) % 4;
        const next = el.prompt.querySelector(`.four-char[data-row="${row}"][data-col="${col}"]`);
        if (next) {
            next.focus();
        }
    }

    // 取消最後點的那個字。
    function undoFour() {
        if (!isAnswering() || !turn.picks || turn.picks.length === 0) {
            return;
        }
        turn.picks = turn.picks.slice(0, -1);
        renderFour(false);
    }

    function closePhoneDialog() {
        el.phoneDialog.hidden = true;
    }

    // 題目轉成手機作答用的格式：只給作答需要的內容，不給答案。
    function partyTask(question) {
        const info = Core.TYPES.find((type) => type.id === question.type);
        const task = { type: question.type, name: info.name, ask: info.ask, prompt: question.prompt, note: "" };
        if (question.type === "typo") {
            return Object.assign(task, { kind: "typo", chars: question.chars, selectable: question.selectable });
        }
        if (question.type === "write") {
            return Object.assign(task, { kind: "pads", labels: ["○"], note: `用法：${question.sentence}` });
        }
        if (question.type === "jyu") {
            return Object.assign(task, {
                kind: "pads",
                ask: "每一格寫一個字：讀音有這個注音，字裡也有上面的部件",
                prompt: `注音「${question.sound}」`,
                labels: question.rows.map((row) => row.part)
            });
        }
        if (question.type === "cross") {
            return Object.assign(task, {
                kind: "cross",
                ask: "看大螢幕，把每一格填滿（每一橫排、直排都是一個成語）",
                prompt: "",
                rows: question.rows,
                cols: question.cols,
                cells: question.cells.map((cell) => ({
                    r: cell.r,
                    c: cell.c,
                    given: cell.given ? cell.char : "",
                    part: !cell.given && !cell.partHidden ? cell.part : "",
                    pos: cell.pos
                }))
            });
        }
        if (question.type === "mix") {
            return Object.assign(task, { kind: "pads", ask: "去掉一個用不到的部件，用其他三個寫出一個字", prompt: question.parts.join("　"), labels: ["？"] });
        }
        if (question.type === "four") {
            return Object.assign(task, { kind: "pads", ask: "每句挑一字，依序寫出新的四字詞語", prompt: question.rows.map((row) => row.word).join("　"), labels: ["？", "？", "？", "？"] });
        }
        if (question.type === "link") {
            task.prompt = question.chars.join("、");
            if (isJudged(question)) {
                return Object.assign(task, { kind: "pads", ask: "寫出能和所有提示字組成詞的字", labels: ["？"] });
            }
        } else if (question.type === "idiom") {
            task.prompt = question.chars.map((char, index) => (index === question.mark ? "○" : char)).join("");
        } else if (question.type === "sound") {
            task.prompt = `${question.prompt}（考「${question.chars[question.mark]}」）`;
        }
        return Object.assign(task, { kind: "choice", choices: question.choices });
    }

    function partyAnswer(index) {
        const entry = party.answers[String(index)];
        return entry && entry.qid === turn.qid ? entry.answer : null;
    }

    function handwritten(question) {
        return question.type === "write" || question.type === "jyu" || question.type === "mix" || question.type === "four" || (question.type === "link" && isJudged(question));
    }

    // 公布時先自動對好選擇題、錯字題；手寫的預設為錯，由主持人點。
    function autoMark(question, index) {
        const answer = partyAnswer(index);
        if (question.type === "jyu") {
            return question.rows.map(() => false);
        }
        if (question.type === "cross" || handwritten(question)) {
            return false;
        }
        return answer !== null && answer === question.answer;
    }

    function partyPoints(index) {
        const question = turn.question;
        if (question.type === "jyu") {
            return Core.jyuPoints(game, turn.marks[index].filter(Boolean).length);
        }
        if (question.type === "cross") {
            const answer = partyAnswer(index);
            return answer ? Core.crossPoints(game, Core.crossCorrect(question, answer), question.words.length) : 0;
        }
        return turn.marks[index] ? Core.pointsNow(game) : 0;
    }

    function answerText(question) {
        if (question.type === "typo") {
            return `答案：${question.note}`;
        }
        if (question.type === "write") {
            return `答案：${question.solution}（${question.answer}）　用法：${question.sentence.replace("○", question.answer)}`;
        }
        if (question.type === "jyu") {
            return `參考答案：${question.solution}`;
        }
        if (question.type === "cross" || question.type === "link" || question.type === "four") {
            return `答案：${question.solution}`;
        }
        if (question.type === "mix") {
            return `答案：${question.answer}（去掉「${question.extra}」，${question.formula}）`;
        }
        return `答案：${Core.LETTERS[question.answer]} ${question.choices[question.answer]}`;
    }

    // 這一隊的答案寫成文字（手機看結果、選擇題答案牆用）。
    function resultText(index) {
        const question = turn.question;
        const answer = partyAnswer(index);
        if (answer === null) {
            return "沒有送出答案";
        }
        if (question.type === "typo") {
            return `點了「${question.chars[answer]}」`;
        }
        if (question.type === "cross") {
            return `填對 ${Core.crossCorrect(question, answer)}／${question.words.length} 個成語`;
        }
        if (question.type === "jyu") {
            return `寫對 ${turn.marks[index].filter(Boolean).length} 個字`;
        }
        if (handwritten(question)) {
            return turn.marks[index] ? "寫對了" : "寫錯了";
        }
        return `選了 ${Core.LETTERS[answer]} ${question.choices[answer]}`;
    }

    function crossMini(question, fills) {
        const grid = make("div", "wall-cross");
        grid.style.setProperty("--cols", String(question.cols));
        grid.style.setProperty("--rows", String(question.rows));
        const cells = new Map(question.cells.map((cell) => [cell.key, cell]));
        for (let r = 0; r < question.rows; r += 1) {
            for (let c = 0; c < question.cols; c += 1) {
                const cell = cells.get(`${r},${c}`);
                if (!cell) {
                    grid.append(make("span", "wall-cross-cell is-void"));
                    continue;
                }
                const value = cell.given ? cell.char : fills[cell.key] || "";
                const box = make("span", "wall-cross-cell", value);
                box.dataset.key = cell.key;
                if (cell.given) {
                    box.classList.add("is-given");
                } else if (!value) {
                    box.classList.add("is-empty");
                } else {
                    box.classList.add(value === cell.char ? "is-right" : "is-wrong");
                }
                grid.append(box);
            }
        }
        return grid;
    }

    function renderPartyPanel() {
        const show = phoneGame() && turn && turn.phase === "asking" && !turn.paused;
        el.party.hidden = !show;
        if (!show) {
            return;
        }
        const count = party.submitted.length;
        const total = game.teams.length;
        el.partyTitle.textContent = count >= total
            ? `${total} 隊都送出了，按「公布答案」一起看`
            : `各隊在手機上作答：已送出 ${count}／${total} 隊`;
    }

    // 答案牆：公布後每一隊的答案一起亮出來；手寫的由主持人點 ✓／✗。
    function renderWall() {
        const question = turn.question;
        const show = phoneGame() && turn && (turn.phase === "judge" || turn.phase === "reveal");
        el.wall.hidden = !show;
        if (!show) {
            return;
        }
        const judging = turn.phase === "judge";
        el.wallAnswer.textContent = answerText(question);
        el.wallTeams.dataset.count = String(game.teams.length);
        el.wallTeams.replaceChildren(...game.teams.map((team, index) => {
            const item = make("li", "wall-team");
            item.dataset.team = String(index);
            const answer = partyAnswer(index);
            const points = partyPoints(index);
            const head = make("div", "wall-head");
            head.append(make("span", "wall-name", team.name), make("strong", "wall-points", `＋${points}`));
            item.append(head);
            item.classList.toggle("is-right", points > 0);
            if (answer === null) {
                item.append(make("p", "wall-text is-empty", "沒有送出答案"));
                return item;
            }
            if (question.type === "jyu") {
                const rows = make("div", "wall-images");
                question.rows.forEach((row, rowIndex) => {
                    const cell = make("figure", "wall-figure");
                    const image = document.createElement("img");
                    image.src = answer[rowIndex];
                    image.alt = `${team.name}寫的第 ${rowIndex + 1} 個字`;
                    const mark = make("button", "wall-mark", turn.marks[index][rowIndex] ? "✓" : "✗");
                    mark.type = "button";
                    mark.dataset.team = String(index);
                    mark.dataset.row = String(rowIndex);
                    mark.disabled = !judging;
                    mark.classList.toggle("is-right", turn.marks[index][rowIndex]);
                    cell.append(make("figcaption", "", row.part), image, mark);
                    rows.append(cell);
                });
                item.append(rows);
                return item;
            }
            if (question.type === "four") {
                // 四說新語：四格手寫排成一列，整題一起判定。
                const images = make("div", "wall-images wall-images-four");
                answer.forEach((src, order) => {
                    const image = document.createElement("img");
                    image.src = src;
                    image.alt = `${team.name}寫的第 ${order + 1} 個字`;
                    images.append(image);
                });
                item.append(images);
            } else if (handwritten(question)) {
                const image = document.createElement("img");
                image.className = "wall-image";
                image.src = answer[0];
                image.alt = `${team.name}寫的字`;
                item.append(image);
            } else if (question.type === "cross") {
                // 成語填字：這一隊填的格子，對的綠、錯的紅、沒填的空白，和左邊的答案格對照。
                item.append(crossMini(question, answer), make("p", "wall-text wall-cross-count", resultText(index)));
            } else {
                item.append(make("p", "wall-text", resultText(index)));
            }
            if (question.type !== "cross") {
                const mark = make("button", "wall-mark wall-mark-wide", turn.marks[index] ? "✓ 對" : "✗ 錯");
                mark.type = "button";
                mark.dataset.team = String(index);
                mark.disabled = !judging;
                mark.classList.toggle("is-right", Boolean(turn.marks[index]));
                item.append(mark);
            }
            return item;
        }));
    }

    function updatePartyScore() {
        el.judgeScore.textContent = game.teams.map((team, index) => `${game.teams.length > 1 ? team.name : ""} ＋${partyPoints(index)}`).join("　");
    }

    function togglePartyMark(index, row) {
        if (!phoneGame() || !turn || turn.phase !== "judge" || index < 0 || index >= game.teams.length) {
            return;
        }
        const question = turn.question;
        if (question.type === "cross" || partyAnswer(index) === null) {
            return;
        }
        if (question.type === "jyu") {
            if (row === undefined) {
                return;
            }
            turn.marks[index][row] = !turn.marks[index][row];
        } else {
            turn.marks[index] = !turn.marks[index];
        }
        renderWall();
        updatePartyScore();
    }

    // 寫好了或時間到：一起公布各隊的答案，主持人確認對錯後計分。不開放搶答。
    function startPartyJudge(reason) {
        if (!phoneGame() || !turn || turn.phase !== "asking") {
            return;
        }
        stopTimer();
        turn.phase = "judge";
        turn.paused = false;
        const question = turn.question;
        turn.marks = game.teams.map((_, index) => autoMark(question, index));
        el.party.hidden = true;
        renderCard();
        renderWall();
        el.judgeRight.hidden = true;
        el.judgeWrong.hidden = true;
        el.judgeScore.hidden = false;
        el.judgeConfirm.hidden = false;
        let how = handwritten(question) ? "點 ✓／✗ 判定手寫的字" : "已經自動對好，需要時可以點一下改判";
        if (question.type === "cross") {
            how = "已經自動對好：左邊是答案，右邊是各隊填的格子（紅色是填錯）";
        }
        el.judgeTitle.textContent = `${reason ? `${reason}！` : ""}${how}，再按「確定計分」`;
        updatePartyScore();
        el.judge.hidden = false;
        el.playTimer.textContent = "";
        pushParty("judge");
        sounds.show();
        updateTools();
        el.judgeConfirm.focus();
    }

    function confirmParty() {
        if (!phoneGame() || !turn || turn.phase !== "judge") {
            return;
        }
        const question = turn.question;
        const points = game.teams.map((_, index) => partyPoints(index));
        const texts = game.teams.map((_, index) => resultText(index));
        el.judge.hidden = true;
        game = Core.recordParty(game, question, points);
        turn.phase = "reveal";
        turn.answering = -1;
        renderCard();
        renderWall();
        renderScoreboard();
        points.forEach((got, index) => {
            if (got > 0) {
                const box = el.scoreboard.querySelector(`[data-team="${index}"]`);
                box.dataset.gain = `＋${got}`;
                box.classList.add("is-gain");
            }
        });
        const scored = points.some((got) => got > 0);
        el.feedback.hidden = false;
        el.feedback.dataset.result = scored ? "correct" : "wrong";
        if (game.teams.length === 1) {
            el.feedbackResult.textContent = scored ? `答對！＋${points[0]} 金幣` : "這題沒有答對";
        } else {
            const names = points.map((got, index) => (got > 0 ? `${game.teams[index].name} ＋${got}` : "")).filter(Boolean);
            el.feedbackResult.textContent = names.length > 0 ? `${names.join("、")}！` : "這題沒有隊伍答對";
        }
        if (scored) {
            sounds.correct();
        } else {
            sounds.wrong();
        }
        renderSolution(question);
        el.feedbackNote.textContent = question.note;
        el.feedbackNote.hidden = !question.note;
        el.nextLabel.textContent = Core.isFinished(game) ? "看比賽結果" : "下一題";
        pushParty("reveal", { reveal: { answer: answerText(question), results: points.map((got, index) => ({ points: got, text: texts[index] })) } });
        updateTools();
        el.next.focus();
    }

    function initParty() {
        if (!served()) {
            if (STANDALONE) {
                return;
            }
            // 工具中心（8765）才有 HubServices（啟動聚會手機服務用）；聚會手機服務上沒有這個檔。
            const script = document.createElement("script");
            script.src = "../../assets/services.js";
            document.head.append(script);
            return;
        }
        party.available = true;
        party.link = PartyHost.connect(GAME_ID, onParty, onPartyJoin);
        party.link.info().then((info) => {
            party.urls = info.urls;
            party.qr = info.qr;
        }).catch(() => {});
        renderSetup();
    }

    /* ---------- 按鈕與鍵盤 ---------- */

    el.start.addEventListener("click", startGame);
    el.readyButton.addEventListener("click", showQuestion);
    el.next.addEventListener("click", () => {
        if (turn && turn.phase === "reveal") {
            prepareTurn();
        }
    });
    el.hint.addEventListener("click", useHint);
    el.writeDone.addEventListener("click", () => startJudge());
    el.openDone.addEventListener("click", () => (turn && turn.question && turn.question.type === "cross" ? revealCross() : startJudge()));
    el.prompt.addEventListener("input", (event) => {
        if (event.target.matches(".cross-input") && !event.isComposing) {
            takeCrossInput(event.target);
        }
    });
    el.prompt.addEventListener("compositionend", (event) => {
        if (event.target.matches(".cross-input")) {
            takeCrossInput(event.target);
        }
    });
    el.prompt.addEventListener("focusin", (event) => {
        if (event.target.matches(".cross-input")) {
            setCrossDir(event.target);
            event.target.select();
        }
    });
    // 方向鍵在格子之間移動；空格按刪除鍵退回上一格。
    el.prompt.addEventListener("keydown", (event) => {
        const input = event.target;
        if (!input.matches(".cross-input") || event.isComposing) {
            return;
        }
        const moves = { ArrowRight: [1, "h"], ArrowLeft: [-1, "h"], ArrowDown: [1, "v"], ArrowUp: [-1, "v"] };
        if (moves[event.key]) {
            event.preventDefault();
            turn.crossDir = moves[event.key][1];
            moveCross(input, moves[event.key][0], moves[event.key][1]);
        } else if (event.key === "Backspace" && !input.value) {
            event.preventDefault();
            moveCross(input, -1);
        } else if (event.key === "Enter") {
            event.preventDefault();
            revealCross();
        }
    });
    el.writeClear.addEventListener("click", () => {
        if (isAnswering() && isSoloWrite()) {
            resetPad(el.writeCanvas);
        }
    });
    el.judgeRight.addEventListener("click", () => judge(true));
    el.judgeConfirm.addEventListener("click", () => (phoneGame() ? confirmParty() : confirmJyu()));
    el.partyReveal.addEventListener("click", () => startPartyJudge());
    el.wallTeams.addEventListener("click", (event) => {
        const mark = event.target.closest(".wall-mark");
        if (mark) {
            togglePartyMark(Number(mark.dataset.team), mark.dataset.row === undefined ? undefined : Number(mark.dataset.row));
        }
    });
    el.phoneToggle.addEventListener("change", () => update({ phone: el.phoneToggle.checked }));
    el.phoneQrButton.addEventListener("click", openPhoneDialog);
    // 工具中心開的頁面：按鈕請工具中心啟動手機作答服務，再換到服務的主畫面（D-062）。
    // 目前的設定放在網址帶過去（兩邊網址不同、localStorage 不共用）。
    $("phone-start").addEventListener("click", (event) => {
        PartyHost.launch(event.currentTarget, GAME_ID, $("phone-start-message"), settings);
    });
    el.playQr.addEventListener("click", openPhoneDialog);
    el.phoneDialogClose.addEventListener("click", closePhoneDialog);
    el.phoneDialog.addEventListener("click", (event) => {
        if (event.target === el.phoneDialog) {
            closePhoneDialog();
        }
    });
    el.judgeWrong.addEventListener("click", () => judge(false));
    el.pause.addEventListener("click", () => (turn && turn.paused ? resumeGame() : pauseGame()));
    el.resume.addEventListener("click", resumeGame);
    el.quit.addEventListener("click", quitGame);
    el.stealNone.addEventListener("click", () => {
        if (turn && turn.phase === "steal-pick") {
            finishTurn(-1, false);
        }
    });
    el.stealTeams.addEventListener("click", (event) => {
        const button = event.target.closest("[data-team]");
        if (button) {
            startSteal(Number(button.dataset.team));
        }
    });
    el.prompt.addEventListener("click", (event) => {
        const mark = event.target.closest("button.jyu-mark");
        if (mark) {
            toggleMark(Number(mark.dataset.index));
            return;
        }
        const four = event.target.closest("button.four-char");
        if (four) {
            pickFour(Number(four.dataset.row), Number(four.dataset.col));
            return;
        }
        const button = event.target.closest("button.char");
        if (button) {
            choose(Number(button.dataset.index));
        }
    });
    el.choices.addEventListener("click", (event) => {
        const button = event.target.closest(".choice");
        if (button) {
            choose(Number(button.dataset.index));
        }
    });
    el.setupButton.addEventListener("click", backToSetup);
    el.again.addEventListener("click", startGame);
    el.keysButton.addEventListener("click", openKeysDialog);
    el.keysDialogClose.addEventListener("click", closeKeysDialog);
    el.keysDialog.addEventListener("click", (event) => {
        if (event.target === el.keysDialog) {
            closeKeysDialog();
        }
    });

    function choiceKey(code) {
        const digit = /^(?:Digit|Numpad)([1-4])$/.exec(code);
        if (digit) {
            return Number(digit[1]) - 1;
        }
        const letter = /^Key([A-D])$/.exec(code);
        return letter ? letter[1].charCodeAt(0) - 65 : -1;
    }

    // 錯字題用左右鍵在字之間移動焦點。
    function moveCharFocus(step) {
        const buttons = [...el.prompt.querySelectorAll("button.char:not(:disabled)")];
        if (buttons.length === 0) {
            return;
        }
        const current = buttons.indexOf(document.activeElement);
        const next = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
        buttons[next].focus();
    }

    function backToSetup() {
        game = null;
        renderSetup();
        showView("setup");
        el.start.focus();
    }

    // 題庫管理（D-066）：設定頁「編輯題庫」、比賽中「這題有問題」，都用新分頁開工具中心 8765 的題庫管理。
    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (!window.HubBankLink) {
            showToast("讀不到題庫管理的連結（party-banks/link.js），請重新整理");
            return;
        }
        window.HubBankLink.open("hanzi-quiz", opts);
    }

    function reportQuestion() {
        const question = turn && turn.question;
        if (question && question.id) {
            // 字字千金的分頁就是題型代號；固定題型（link、cross…）會切到唯讀分頁，可以停用。
            openBank({ table: question.type, item: question.id });
        }
    }

    if (el.bankButton) {
        el.bankButton.addEventListener("click", () => openBank());
    }
    el.reportButton.addEventListener("click", reportQuestion);

    document.addEventListener("keydown", (event) => {
        if (!el.keysDialog.hidden) {
            if (event.code === "Escape" || event.key === "?") {
                event.preventDefault();
                closeKeysDialog();
            }
            return;
        }
        if (!el.phoneDialog.hidden) {
            if (event.code === "Escape") {
                event.preventDefault();
                closePhoneDialog();
            }
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input, textarea")) {
            return;
        }
        const code = event.code;
        const go = code === "Space" || code === "Enter" || code === "NumpadEnter";
        const handled = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (event.key === "?") {
            if (handled()) {
                openKeysDialog();
            }
            return;
        }
        const view = document.body.dataset.view;
        // 焦點在按鈕或連結上時，Enter 就是按那個按鈕（例如結算頁的「回設定」），不另外處理。
        const enter = (code === "Enter" || code === "NumpadEnter") && !event.target.closest("button, a, summary");
        if (view === "setup") {
            if (enter && handled()) {
                startGame();
            } else if (code === "KeyE" && !event.shiftKey && handled()) {
                openBank();
            }
            return;
        }
        if (view === "result") {
            if ((enter || code === "KeyR") && handled()) {
                startGame();
            } else if ((code === "Escape" || code === "KeyS") && handled()) {
                backToSetup();
            }
            return;
        }
        if (!game || !turn) {
            return;
        }
        if (code === "KeyQ") {
            if (handled()) {
                quitGame();
            }
            return;
        }
        if (code === "KeyM") {
            if (handled()) {
                toggleSound();
            }
            return;
        }
        if (code === "KeyJ") {
            if (party.available && handled()) {
                openPhoneDialog();
            }
            return;
        }
        if (turn.paused) {
            if ((code === "KeyP" || code === "Escape" || go) && handled()) {
                resumeGame();
            }
            return;
        }
        if (turn.phase === "ready" && go) {
            if (handled()) {
                showQuestion();
            }
        } else if (turn.phase === "reveal" && (go || code === "ArrowRight")) {
            if (handled()) {
                prepareTurn();
            }
        } else if (turn.phase === "judge" && phoneGame()) {
            // 手機作答：數字鍵切換那一隊對錯，Enter、空白鍵或 Y 確定計分。
            const digit = /^(?:Digit|Numpad)([1-4])$/.exec(code);
            if (digit && handled()) {
                togglePartyMark(Number(digit[1]) - 1);
            } else if ((go || code === "KeyY") && handled()) {
                confirmParty();
            }
        } else if (turn.phase === "judge") {
            if (turn.question.type === "jyu") {
                // 舉一反三：數字鍵切換每一列對錯，Enter、空白鍵或 Y 確定計分。
                const digit = /^(?:Digit|Numpad)([1-3])$/.exec(code);
                if (digit && handled()) {
                    toggleMark(Number(digit[1]) - 1);
                } else if ((go || code === "KeyY") && handled()) {
                    confirmJyu();
                }
            } else if ((code === "KeyY" || code === "KeyN") && handled()) {
                judge(code === "KeyY");
            }
        } else if (turn.phase === "steal-pick") {
            const digit = /^(?:Digit|Numpad)([1-4])$/.exec(code);
            if (digit && handled()) {
                startSteal(Number(digit[1]) - 1);
            } else if (code === "KeyN" && handled()) {
                finishTurn(-1, false);
            }
        } else if (isAnswering()) {
            if (code === "KeyP" || code === "Escape") {
                if (handled()) {
                    pauseGame();
                }
            } else if (phoneGame()) {
                // 手機作答：主畫面只負責公布。
                if (go && handled()) {
                    startPartyJudge();
                }
            } else if (code === "KeyH") {
                if (handled()) {
                    useHint();
                }
            } else if (code === "KeyC") {
                if (handled()) {
                    clearPad();
                }
            } else if (turn.question.type === "cross") {
                if (go && handled()) {
                    revealCross();
                }
            } else if (isJudged(turn.question)) {
                if (go && handled()) {
                    startJudge();
                }
            } else if (turn.question.type === "four") {
                // 四說新語點字作答：方向鍵移動、空白鍵或 Enter 點目前的字、刪除鍵取消上一個。
                const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
                const focused = document.activeElement && document.activeElement.matches("#prompt .four-char") ? document.activeElement : null;
                if (moves[code]) {
                    event.preventDefault();
                    moveFour(...moves[code]);
                } else if (go && focused && handled()) {
                    pickFour(Number(focused.dataset.row), Number(focused.dataset.col));
                } else if (code === "Backspace" && handled()) {
                    undoFour();
                }
            } else if (turn.question.type === "typo") {
                if ((code === "ArrowRight" || code === "ArrowLeft") && handled()) {
                    moveCharFocus(code === "ArrowRight" ? 1 : -1);
                }
            } else if (choiceKey(code) >= 0 && handled()) {
                choose(choiceKey(code));
            }
        }
    });

    // 切到別的 App 或分頁時自動暫停，回來時要重新取得螢幕常亮。
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            pauseGame();
        } else if (game && turn) {
            keepAwake(true);
        }
    });

    renderSetup();
    showView("setup");
    initParty();
    // 第一次畫好之後才開啟開關動畫，避免一打開頁面就看到開關滑動。
    requestAnimationFrame(() => document.body.classList.add("is-ready"));
})();
