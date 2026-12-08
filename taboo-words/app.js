/* 關鍵字禁語：設定（兩隊名單、秒數、跳過上限、輪數、類別、自訂題卡、描述者手機）、回合開始、
   遊戲中（倒數、答對／犯規／跳過、防偷看）、回合結束、結算、音效、手機連線、localStorage。 */
(() => {
    "use strict";

    const Core = window.TabooCore;
    const GAME_ID = "taboo-words";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const STORAGE_KEY = "taboo_v1";
    const SECONDS = [30, 60, 90, 120];
    const RING_LENGTH = 2 * Math.PI * 54;
    const WARN_SECONDS = 10;

    const $ = (id) => document.getElementById(id);
    const el = {
        roundPill: $("round-pill"),
        soundButton: $("sound-button"),
        soundLabel: $("sound-label"),
        views: { setup: $("setup"), ready: $("ready"), play: $("play"), turn: $("turn"), result: $("result") },
        lists: { red: $("red-list"), blue: $("blue-list") },
        counts: { red: $("red-count"), blue: $("blue-count") },
        secondsList: $("seconds-list"),
        skipList: $("skip-list"),
        roundsList: $("rounds-list"),
        categoryList: $("category-list"),
        poolNote: $("pool-note"),
        editBank: $("edit-bank"),
        report: $("report"),
        phoneSwitch: $("phone-switch"),
        phoneArea: $("phone-area"),
        phoneLaunch: $("phone-launch"),
        launchButton: $("launch-button"),
        launchMessage: $("launch-message"),
        phoneLive: $("phone-live"),
        qrBox: $("qr-box"),
        phoneUrl: $("phone-url"),
        seatCount: $("seat-count"),
        setupProblem: $("setup-problem"),
        start: $("start-button"),
        readyRound: $("ready-round"),
        readyTeam: $("ready-team"),
        readyName: $("ready-name"),
        readyNote: $("ready-note"),
        go: $("go-button"),
        goLabel: $("go-label"),
        playStage: document.querySelector(".play-stage"),
        playWho: $("play-who"),
        ring: $("ring"),
        ringBar: $("ring-bar"),
        clock: $("clock"),
        card: $("card"),
        cardWord: $("card-word"),
        cardBanned: $("card-banned"),
        cardHidden: $("card-hidden"),
        hiddenTitle: $("hidden-title"),
        hiddenDetail: $("hidden-detail"),
        reveal: $("reveal-button"),
        peek: $("peek"),
        peekClock: $("peek-clock"),
        peekCorrect: $("peek-correct"),
        peekSkip: $("peek-skip"),
        peekFoul: $("peek-foul"),
        peekWords: $("peek-words"),
        peekPhoneTitle: $("peek-phone-title"),
        peekWho: $("peek-who"),
        skipNote: $("skip-note"),
        pause: $("pause-button"),
        pauseLabel: $("pause-label"),
        correct: $("correct-button"),
        foul: $("foul-button"),
        skip: $("skip-button"),
        skipLabel: $("skip-label"),
        skipCount: $("skip-count"),
        quit: $("quit-button"),
        paused: $("paused"),
        resume: $("resume-button"),
        turnSub: $("turn-sub"),
        turnList: $("turn-list"),
        turnEmpty: $("turn-empty"),
        turnTeam: $("turn-team"),
        turnGain: $("turn-gain"),
        turnMath: $("turn-math"),
        turnCounts: $("turn-counts"),
        next: $("next-button"),
        nextLabel: $("next-label"),
        winner: $("winner"),
        finalRed: $("final-red"),
        finalBlue: $("final-blue"),
        roundRows: $("round-rows"),
        bestName: $("best-name"),
        bestDetail: $("best-detail"),
        again: $("again-button"),
        backSetup: $("setup-button"),
        legacyDialog: $("legacy-dialog"),
        legacyTitle: $("legacy-title"),
        legacyStatus: $("legacy-status"),
        legacyErrors: $("legacy-errors"),
        legacyImport: $("legacy-import"),
        legacyDelete: $("legacy-delete"),
        legacyOk: $("legacy-ok"),
        legacyDropDialog: $("legacy-drop-dialog"),
        legacyDropNote: $("legacy-drop-note"),
        quitDialog: $("quit-dialog"),
        keysDialog: $("keys-dialog"),
        toast: $("toast")
    };

    // 這一頁是聚會手機服務提供的（正式 8769，測試時用別的埠，路徑都是 /taboo-words/）才能連手機。
    const served = Boolean(window.PartyHost) && (window.PartyHost.served()
        || (["localhost", "127.0.0.1"].includes(location.hostname) && location.pathname.startsWith(`/${GAME_ID}/`)));

    // 舊版的自訂題卡（custom）已併進題庫：不再用來出題，但匯入或刪除前存設定時原樣保留，不弄丟使用者的資料。
    const rawAtStart = readRaw();
    let legacy = rawAtStart && typeof rawAtStart === "object" && rawAtStart.custom !== undefined ? rawAtStart.custom : undefined;
    // 舊設定有勾「自訂」類別：匯入後補勾「生活」（匯入的題卡放在生活），免得匯入的題卡抽不到。
    const hadCustomCategory = Boolean(rawAtStart && Array.isArray(rawAtStart.categories) && rawAtStart.categories.includes("custom"));
    let settings = load();
    let sound = loadSound();
    let view = "setup";
    let game = null;
    let lastTurn = null;
    let turnNo = 0;
    let cardSerial = 0;
    let revealed = false;
    let paused = false;
    let deadline = 0;
    let remainingMs = 0;
    let lastWhole = -1;
    let ticker = 0;
    let toastTimer = 0;
    let audio = null;
    let wakeLock = null;
    let link = null;
    let party = null;
    let partyInfo = null;
    const handled = new Set();
    let drag = null;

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
        if (carry) {
            const next = Core.normalize(carry);
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, ...legacyField(next.categories), sound: carry.sound !== false }));
            } catch (error) {
                // 存不了也沒關係，這次照樣用。
            }
            return next;
        }
        const loaded = Core.normalize(readRaw());
        return STANDALONE ? { ...loaded, phoneMode: false } : loaded;
    }

    // 舊資料還沒處理完時，存檔照樣寫回 custom；原本有勾「自訂」類別的也把 custom 留在 categories 裡（normalize 會略過），
    // 下次啟動匯入時才知道要補勾「生活」。
    function legacyField(categories) {
        if (legacy === undefined) {
            return {};
        }
        return hadCustomCategory ? { categories: categories.concat("custom"), custom: legacy } : { custom: legacy };
    }

    function loadSound() {
        const raw = readRaw();
        return !(raw && raw.sound === false);
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, ...legacyField(settings.categories), sound }));
        } catch (error) {
            showToast("瀏覽器不允許存檔，設定只在這次有效");
        }
    }

    function update(next) {
        settings = next;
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

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2600);
    }

    function teamName(id) {
        return Core.teamName(id);
    }

    function show(name) {
        view = name;
        document.body.dataset.view = name;
        for (const [key, node] of Object.entries(el.views)) {
            node.hidden = key !== name;
        }
        if (name !== "play") {
            document.body.classList.remove("is-neon");
        }
        window.scrollTo(0, 0);
        renderPill();
        keepAwake(name === "play" || name === "ready");
        sync();
    }

    function renderPill() {
        if (view === "setup") {
            el.roundPill.textContent = "設定";
        } else if (view === "result") {
            el.roundPill.textContent = `${game ? game.rounds : settings.rounds} 輪結束`;
        } else if (game) {
            el.roundPill.textContent = `第 ${game.round} 輪`;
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
        foul: () => tone(150, 0.4, "sawtooth", 0.16),
        skip: () => tone(420, 0.14, "triangle"),
        end: () => tone(220, 0.8, "square", 0.14)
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

    function chip(label, pressed, onClick, role) {
        const button = make("button", "chip", label);
        button.type = "button";
        if (role === "radio") {
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(pressed));
        } else {
            button.setAttribute("aria-pressed", String(pressed));
        }
        button.addEventListener("click", onClick);
        return button;
    }

    function renderTeams() {
        for (const team of Core.TEAMS) {
            const list = settings.teams[team.id];
            const other = team.id === "red" ? "blue" : "red";
            el.counts[team.id].textContent = `${list.length} 人`;
            el.lists[team.id].replaceChildren(...list.map((name, index) => {
                const row = make("li", "member");
                row.dataset.team = team.id;
                row.dataset.index = String(index);
                const grip = make("button", "grip");
                grip.type = "button";
                grip.dataset.grip = `${team.id}-${index}`;
                grip.setAttribute("aria-label", `拖曳 ${name} 換隊或排順序`);
                grip.append(icon("grip"));
                const input = make("input", "member-name");
                input.type = "text";
                input.value = name;
                input.maxLength = Core.MAX_NAME_LENGTH;
                input.dataset.team = team.id;
                input.dataset.index = String(index);
                input.setAttribute("aria-label", `${team.name}第 ${index + 1} 位`);
                const swap = make("button", "row-button swap");
                swap.type = "button";
                swap.dataset.swap = `${team.id}-${index}`;
                swap.title = `移到${teamName(other)}`;
                swap.setAttribute("aria-label", `${name} 移到${teamName(other)}`);
                swap.append(icon("swap"));
                const remove = make("button", "row-button remove");
                remove.type = "button";
                remove.dataset.remove = `${team.id}-${index}`;
                remove.setAttribute("aria-label", `刪除 ${name}`);
                remove.disabled = list.length <= Core.MIN_TEAM;
                remove.append(icon("x"));
                // 開了手機、在手機服務上才有：這個名字有沒有手機在用。
                const status = make("small", "member-status");
                status.hidden = !(served && settings.phoneMode);
                row.classList.toggle("has-status", !status.hidden);
                row.append(grip, input, status, swap, remove);
                return row;
            }));
        }
        renderJoined();
    }

    // 名單每個名字標「已加入／未加入」，手機區只寫人數。
    function renderJoined() {
        if (!served || !settings.phoneMode) {
            return;
        }
        const joined = window.PartyHost.joined(party);
        let count = 0;
        let total = 0;
        for (const team of Core.TEAMS) {
            el.lists[team.id].querySelectorAll(".member").forEach((row, index) => {
                const on = joined.has(Core.cleanName(settings.teams[team.id][index] || ""));
                const status = row.querySelector(".member-status");
                status.textContent = on ? "已加入" : "未加入";
                status.classList.toggle("is-on", on);
                count += on ? 1 : 0;
                total += 1;
            });
        }
        el.seatCount.textContent = `已加入 ${count}／${total} 支手機`;
    }

    function renderOptions() {
        el.secondsList.replaceChildren(...SECONDS.map((value) => chip(`${value} 秒`, settings.seconds === value, () => update({ ...settings, seconds: value }), "radio")));
        const skips = [];
        for (let value = 0; value <= Core.MAX_SKIP; value += 1) {
            skips.push(chip(value === 0 ? "不能跳" : `${value} 次`, settings.skipLimit === value, () => update({ ...settings, skipLimit: value }), "radio"));
        }
        el.skipList.replaceChildren(...skips);
        const rounds = [];
        for (let value = Core.MIN_ROUNDS; value <= Core.MAX_ROUNDS; value += 1) {
            rounds.push(chip(`${value} 輪`, settings.rounds === value, () => update({ ...settings, rounds: value }), "radio"));
        }
        el.roundsList.replaceChildren(...rounds);
    }

    function renderCategories() {
        el.categoryList.replaceChildren(...Core.CATEGORIES.map((category) => {
            const on = settings.categories.includes(category.id);
            const count = Core.CARDS.filter((card) => card.category === category.id).length;
            const button = chip("", on, () => toggleCategory(category.id));
            button.classList.add("cat-chip");
            button.dataset.category = category.id;
            button.append(icon("check"), make("span", "", category.name), make("small", "", String(count)));
            return button;
        }));
        const pool = Core.buildPool(settings.categories);
        el.poolNote.textContent = `可複選・共 ${pool.length} 張`;
    }

    function toggleCategory(id) {
        const categories = settings.categories.includes(id)
            ? settings.categories.filter((item) => item !== id)
            : settings.categories.concat(id);
        update({ ...settings, categories });
    }

    function renderPhone() {
        el.phoneSwitch.setAttribute("aria-checked", String(settings.phoneMode));
        el.phoneArea.hidden = !settings.phoneMode;
        el.phoneLaunch.hidden = served;
        el.phoneLive.hidden = !served;
        if (served) {
            renderSeats();
        }
    }

    function allPlayers(teams) {
        return Core.TEAMS.flatMap((team) => teams[team.id].map((name) => ({ name, team: team.id })));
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
        } else if (!link) {
            el.qrBox.textContent = "";
        }
    }

    function renderSetup() {
        renderTeams();
        renderOptions();
        renderCategories();
        renderPhone();
        const problems = Core.validate(settings);
        el.setupProblem.textContent = problems.join("；");
        if (!problems.length && settings.phoneMode && !served) {
            el.setupProblem.textContent = "還沒啟動手機連線：題卡會顯示在大螢幕。";
            el.setupProblem.classList.add("is-note");
        } else {
            el.setupProblem.classList.remove("is-note");
        }
        el.start.disabled = problems.length > 0;
    }

    function setTeams(teams) {
        update({ ...settings, teams: Core.cleanTeams(teams) });
    }

    function copyTeams() {
        return { red: settings.teams.red.slice(), blue: settings.teams.blue.slice() };
    }

    function movePlayer(fromTeam, fromIndex, toTeam, toIndex) {
        const teams = copyTeams();
        if (fromTeam !== toTeam && teams[toTeam].length >= Core.MAX_TEAM) {
            showToast(`${teamName(toTeam)}最多 ${Core.MAX_TEAM} 人`);
            return;
        }
        if (fromTeam !== toTeam && teams[fromTeam].length <= Core.MIN_TEAM) {
            showToast(`${teamName(fromTeam)}至少要留 ${Core.MIN_TEAM} 人`);
            return;
        }
        const [name] = teams[fromTeam].splice(fromIndex, 1);
        let index = Math.max(0, Math.min(toIndex, teams[toTeam].length));
        teams[toTeam].splice(index, 0, name);
        setTeams(teams);
    }

    function parseRef(value) {
        const [team, index] = value.split("-");
        return { team, index: Number(index) };
    }

    document.querySelector(".team-boxes").addEventListener("click", (event) => {
        const swap = event.target.closest("[data-swap]");
        const remove = event.target.closest("[data-remove]");
        if (swap) {
            const ref = parseRef(swap.dataset.swap);
            const other = ref.team === "red" ? "blue" : "red";
            movePlayer(ref.team, ref.index, other, settings.teams[other].length);
            const moved = el.lists[other].querySelector(`[data-swap="${other}-${settings.teams[other].length - 1}"]`);
            if (moved) {
                moved.focus();
            }
        } else if (remove) {
            const ref = parseRef(remove.dataset.remove);
            const teams = copyTeams();
            teams[ref.team].splice(ref.index, 1);
            setTeams(teams);
        }
    });

    document.querySelector(".team-boxes").addEventListener("change", (event) => {
        const input = event.target.closest(".member-name");
        if (!input) {
            return;
        }
        const teams = copyTeams();
        const name = Core.cleanName(input.value);
        if (!name) {
            if (teams[input.dataset.team].length <= Core.MIN_TEAM) {
                input.value = teams[input.dataset.team][Number(input.dataset.index)];
                showToast("名字不能空白");
                return;
            }
            teams[input.dataset.team].splice(Number(input.dataset.index), 1);
        } else {
            teams[input.dataset.team][Number(input.dataset.index)] = name;
        }
        setTeams(teams);
    });

    document.querySelectorAll(".add-row").forEach((form) => {
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const input = form.querySelector("input");
            const name = Core.cleanName(input.value);
            const team = form.dataset.team;
            if (!name) {
                input.focus();
                return;
            }
            if (settings.teams[team].length >= Core.MAX_TEAM) {
                showToast(`${teamName(team)}最多 ${Core.MAX_TEAM} 人`);
                return;
            }
            const teams = copyTeams();
            teams[team].push(name);
            input.value = "";
            setTeams(teams);
            form.querySelector("input").focus();
        });
    });

    // 拖曳 ⠿：放到另一隊就換隊，放到同隊別人身上就換順序。用 pointer 事件，滑鼠與觸控都能用。
    document.querySelector(".team-boxes").addEventListener("pointerdown", (event) => {
        const grip = event.target.closest("[data-grip]");
        if (!grip || event.button > 0) {
            return;
        }
        event.preventDefault();
        drag = { ...parseRef(grip.dataset.grip), row: grip.closest(".member") };
        drag.row.classList.add("is-dragging");
        grip.setPointerCapture(event.pointerId);
    });

    function dropTarget(x, y) {
        const hit = document.elementFromPoint(x, y);
        if (!hit) {
            return null;
        }
        const row = hit.closest(".member");
        if (row) {
            const rect = row.getBoundingClientRect();
            const index = Number(row.dataset.index) + (y > rect.top + rect.height / 2 ? 1 : 0);
            return { team: row.dataset.team, index, node: row.closest(".team-box") };
        }
        const box = hit.closest(".team-box");
        return box ? { team: box.dataset.team, index: settings.teams[box.dataset.team].length, node: box } : null;
    }

    document.addEventListener("pointermove", (event) => {
        if (!drag) {
            return;
        }
        const target = dropTarget(event.clientX, event.clientY);
        document.querySelectorAll(".team-box").forEach((box) => box.classList.toggle("is-target", Boolean(target && target.node === box)));
    });

    document.addEventListener("pointerup", (event) => {
        if (!drag) {
            return;
        }
        const target = dropTarget(event.clientX, event.clientY);
        drag.row.classList.remove("is-dragging");
        document.querySelectorAll(".team-box").forEach((box) => box.classList.remove("is-target"));
        const from = drag;
        drag = null;
        if (!target) {
            return;
        }
        let index = target.index;
        if (target.team === from.team) {
            if (index > from.index) {
                index -= 1;
            }
            if (index === from.index) {
                return;
            }
        }
        movePlayer(from.team, from.index, target.team, index);
    });

    // 鍵盤：焦點在 ⠿ 上按 ← → 換隊、↑ ↓ 調整順序。
    document.querySelector(".team-boxes").addEventListener("keydown", (event) => {
        const grip = event.target.closest("[data-grip]");
        if (!grip) {
            return;
        }
        const ref = parseRef(grip.dataset.grip);
        let target = null;
        if (event.code === "ArrowUp" && ref.index > 0) {
            target = { team: ref.team, index: ref.index - 1 };
        } else if (event.code === "ArrowDown" && ref.index < settings.teams[ref.team].length - 1) {
            target = { team: ref.team, index: ref.index + 1 };
        } else if ((event.code === "ArrowRight" && ref.team === "red") || (event.code === "ArrowLeft" && ref.team === "blue")) {
            const other = ref.team === "red" ? "blue" : "red";
            target = { team: other, index: Math.min(ref.index, settings.teams[other].length) };
        }
        if (!target) {
            return;
        }
        event.preventDefault();
        movePlayer(ref.team, ref.index, target.team, target.index);
        const moved = document.querySelector(`[data-grip="${target.team}-${target.index}"]`);
        if (moved) {
            moved.focus();
        }
    });

    el.phoneSwitch.addEventListener("click", () => {
        update({ ...settings, phoneMode: !settings.phoneMode });
        if (settings.phoneMode && served) {
            connectParty();
        }
    });

    el.launchButton.addEventListener("click", () => {
        window.PartyHost.launch(el.launchButton, GAME_ID, el.launchMessage, { ...settings, sound });
    });

    /* ---------- 題庫管理 ---------- */

    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, opts);
        } else {
            showToast("讀不到題庫管理的連結（../party-banks/link.js）");
        }
    }

    el.editBank.addEventListener("click", () => openBank());
    // 「這題有問題」：先暫停倒數（主持人要去別的分頁看），再開題庫管理定位到這張題卡。
    el.report.addEventListener("click", () => {
        const card = game && game.turn ? game.turn.card : null;
        if (!card || !card.id) {
            return;
        }
        setPaused(true);
        openBank({ table: "cards", item: card.id });
    });

    /* ---------- 舊的自訂題卡：匯入題庫或刪掉 ---------- */

    let pending = Core.legacyCustom({ custom: legacy });
    let reloadAfter = false;

    function setLegacy(next) {
        legacy = next;
        save();
        pending = Core.legacyCustom({ custom: legacy });
    }

    function askLegacy() {
        el.legacyTitle.textContent = `你有 ${pending.count} 張自訂題卡，要匯入題庫嗎？`;
        el.legacyStatus.hidden = true;
        el.legacyErrors.replaceChildren();
        el.legacyDialog.querySelector("[data-legacy-ask]").hidden = false;
        el.legacyDialog.querySelector("[data-legacy-done]").hidden = true;
        el.legacyImport.disabled = false;
        el.legacyDelete.disabled = false;
        el.legacyDialog.returnValue = "";
        el.legacyDialog.showModal();
        el.legacyImport.focus();
    }

    function showLegacyResult(message, problems, isError) {
        el.legacyStatus.hidden = false;
        el.legacyStatus.textContent = message;
        el.legacyStatus.classList.toggle("has-error", Boolean(isError));
        el.legacyErrors.replaceChildren(...problems.map((problem) => {
            const item = make("li");
            item.append(make("strong", "", `「${problem.word}」`), make("span", "", problem.message));
            return item;
        }));
        el.legacyDialog.querySelector("[data-legacy-ask]").hidden = true;
        el.legacyDialog.querySelector("[data-legacy-done]").hidden = false;
        el.legacyOk.textContent = reloadAfter ? "好，重新整理" : "好";
        el.legacyOk.focus();
    }

    async function importLegacy() {
        if (!window.HubBankLink) {
            showLegacyResult("讀不到題庫管理的連結（../party-banks/link.js），自訂題卡先保留。", [], true);
            return;
        }
        el.legacyImport.disabled = true;
        el.legacyDelete.disabled = true;
        el.legacyStatus.hidden = false;
        el.legacyStatus.classList.remove("has-error");
        el.legacyStatus.textContent = "匯入中…";
        const list = pending.records;
        const result = await window.HubBankLink.importCustom(GAME_ID, "cards", list.map((entry) => entry.record));
        if (!result.ok) {
            showLegacyResult(`沒有匯入，自訂題卡先保留：${result.error}`, [], true);
            return;
        }
        // 沒通過檢查的留在舊資料（依原本位置取回原樣），下次開再問。
        const original = Array.isArray(legacy) ? legacy : [];
        const keep = result.errors.map((problem) => original[list[problem.index].index]);
        if (result.added && hadCustomCategory && !settings.categories.includes(Core.LEGACY_CATEGORY)) {
            settings = { ...settings, categories: settings.categories.concat(Core.LEGACY_CATEGORY) };
        }
        setLegacy(keep.length ? keep : undefined);
        reloadAfter = result.added > 0;
        const rest = keep.length ? `剩下 ${keep.length} 張沒通過檢查，先留著，下次開這個遊戲會再問：` : "";
        showLegacyResult(`已加入 ${result.added} 張（${result.skipped} 張原本就有）。${rest}`, result.errors.map((problem) => ({ word: list[problem.index].record.word, message: problem.message })), keep.length > 0);
    }

    el.legacyImport.addEventListener("click", importLegacy);
    el.legacyOk.addEventListener("click", () => {
        el.legacyDialog.close();
        if (reloadAfter) {
            location.reload();
        }
    });
    el.legacyDelete.addEventListener("click", () => {
        el.legacyDropNote.textContent = `共 ${pending.count} 張。刪掉後無法復原，也不會加進題庫。`;
        el.legacyDropDialog.returnValue = "";
        el.legacyDropDialog.showModal();
    });
    el.legacyDropDialog.addEventListener("close", () => {
        if (el.legacyDropDialog.returnValue === "drop") {
            setLegacy(undefined);
            el.legacyDialog.close();
            showToast("已刪掉舊的自訂題卡");
        }
    });

    /* ---------- 比分柱 ---------- */

    function renderScores() {
        if (!game) {
            return;
        }
        document.querySelectorAll("[data-score]").forEach((node) => {
            const id = node.dataset.score;
            const team = game.teams[id];
            const active = (game.turn ? game.turn.team : game.current) === id;
            node.classList.toggle("is-active", active);
            node.replaceChildren(
                make("span", "score-bar"),
                make("span", "score-name", teamName(id)),
                make("strong", "score-num", String(team.score)),
                make("span", "score-unit", "分"),
                make("span", "score-players", team.players.join("・"))
            );
        });
        document.querySelectorAll("[data-peek-score]").forEach((node) => {
            node.textContent = String(game.teams[node.dataset.peekScore].score);
        });
    }

    /* ---------- 回合開始 ---------- */

    function usePhone() {
        return Boolean(game && game.phoneMode && served);
    }

    function describerSeat() {
        if (!game) {
            return -1;
        }
        const team = game.turn ? game.turn.team : game.current;
        const name = Core.currentDescriber(game);
        const index = game.teams[team].players.indexOf(name);
        return team === "red" ? index : game.teams.red.players.length + index;
    }

    function describerOnline() {
        if (!usePhone() || !party) {
            return false;
        }
        const seat = party.seats[describerSeat()];
        return Boolean(seat && seat.name === Core.currentDescriber(game) && seat.online);
    }

    function startGame() {
        if (Core.validate(settings).length) {
            return;
        }
        game = Core.createGame(settings);
        lastTurn = null;
        turnNo = 0;
        showReady();
    }

    function showReady() {
        const name = Core.currentDescriber(game);
        el.readyRound.textContent = `第 ${game.round} 輪`;
        el.readyTeam.textContent = teamName(game.current);
        el.readyTeam.dataset.team = game.current;
        el.readyName.textContent = name;
        el.goLabel.textContent = `開始 ${game.seconds} 秒`;
        renderReadyNote();
        renderScores();
        show("ready");
        el.go.focus();
    }

    function renderReadyNote() {
        const name = Core.currentDescriber(game);
        if (!usePhone()) {
            el.readyNote.textContent = "題卡會顯示在大螢幕：只有描述者和對手隊看，猜的隊友別看。";
        } else if (describerOnline()) {
            el.readyNote.textContent = `題目與禁語會顯示在 ${name} 的手機。`;
        } else {
            el.readyNote.textContent = `${name} 的手機還沒連上：掃設定頁的 QR code 點自己的名字。`;
        }
    }

    function startTurn() {
        game = Core.startTurn(game);
        turnNo += 1;
        cardSerial = 1;
        revealed = false;
        paused = false;
        handled.clear();
        remainingMs = game.seconds * 1000;
        deadline = Date.now() + remainingMs;
        lastWhole = game.seconds;
        el.paused.hidden = true;
        el.pauseLabel.textContent = "暫停";
        el.skipNote.hidden = true;
        renderPlay();
        show("play");
        clearInterval(ticker);
        ticker = setInterval(tick, 100);
        tick();
    }

    /* ---------- 遊戲中 ---------- */

    function tick() {
        if (view !== "play" || paused) {
            return;
        }
        remainingMs = Math.max(0, deadline - Date.now());
        const whole = Math.ceil(remainingMs / 1000);
        renderClock();
        if (whole !== lastWhole) {
            lastWhole = whole;
            if (whole > 0 && whole <= WARN_SECONDS) {
                sfx.tick();
            }
            sync();
        }
        if (remainingMs <= 0) {
            timeUp();
        }
    }

    function renderClock() {
        const whole = Math.ceil(remainingMs / 1000);
        el.clock.textContent = String(whole);
        el.peekClock.textContent = String(whole);
        const urgent = whole <= WARN_SECONDS;
        el.views.play.classList.toggle("is-urgent", urgent);
        const ratio = game ? remainingMs / (game.seconds * 1000) : 1;
        el.ringBar.style.strokeDasharray = String(RING_LENGTH);
        el.ringBar.style.strokeDashoffset = String(RING_LENGTH * (1 - ratio));
    }

    function counts(results) {
        const count = (kind) => results.filter((item) => item.result === kind).length;
        return { correct: count("correct"), skip: count("skip"), foul: count("foul") };
    }

    function renderPlay() {
        if (!game || !game.turn) {
            return;
        }
        const turn = game.turn;
        const phoneOnline = describerOnline();
        const peekMode = usePhone() && phoneOnline && !revealed;
        const hideCard = usePhone() && !phoneOnline && !revealed;
        el.playWho.textContent = `第 ${game.round} 輪・${teamName(turn.team)} ${turn.describer} 描述`;
        el.playStage.hidden = peekMode;
        el.peek.hidden = !peekMode;
        el.views.play.classList.toggle("is-peek", peekMode);
        document.body.classList.toggle("is-neon", peekMode);
        el.card.hidden = hideCard;
        el.cardHidden.hidden = !hideCard;
        if (hideCard) {
            el.hiddenTitle.textContent = `${turn.describer} 的手機還沒連上`;
            el.hiddenDetail.textContent = "請描述者掃 QR code 點自己的名字；或改在大螢幕顯示題卡（猜的隊友別看）。";
        }
        // 「這題有問題」：只在大螢幕看得到題卡時顯示（題卡都來自 bank.js，有 id）。
        el.report.hidden = !(turn.card && turn.card.id && window.HubBankLink);
        if (turn.card) {
            el.cardWord.textContent = turn.card.word;
            el.cardWord.classList.toggle("is-long", turn.card.word.length > 5);
            el.cardBanned.replaceChildren(...turn.card.banned.map((word) => {
                const item = make("li");
                item.append(icon("ban"), make("span", "", word));
                return item;
            }));
        }
        const c = counts(turn.results);
        el.peekCorrect.textContent = String(c.correct);
        el.peekSkip.textContent = String(c.skip);
        el.peekFoul.textContent = String(c.foul);
        el.peekWords.textContent = turn.results.filter((item) => item.result === "correct").map((item) => item.word).join("・") || "還沒有答對的題目";
        el.peekPhoneTitle.textContent = `描述者手機已連線：${turn.describer}`;
        el.peekWho.textContent = `${teamName(turn.team)} ${turn.describer} 描述中`;
        const left = Core.skipsLeft(game);
        el.skipLabel.textContent = game.skipLimit === 0 ? "不能跳過" : "跳過";
        el.skipCount.textContent = game.skipLimit === 0 ? "" : `剩 ${left} 次`;
        el.skip.disabled = left <= 0;
        el.skip.classList.toggle("is-empty", left <= 0);
        if (turn.skipBlocked) {
            el.skipNote.textContent = "這回合的跳過次數用完了";
            el.skipNote.hidden = false;
        }
        renderScores();
        renderClock();
    }

    function act(kind) {
        if (view !== "play" || paused || !game || !game.turn) {
            return;
        }
        const before = game;
        game = Core[kind](game);
        if (game === before) {
            return;
        }
        // 每記一筆結果就換一張卡；qid 用卡片序號，手機對舊卡送的輸入就不會被誤收。
        if (game.turn.results.length !== before.turn.results.length) {
            cardSerial += 1;
        }
        el.skipNote.hidden = !game.turn.skipBlocked;
        if (kind === "skip" && game.turn.skipBlocked) {
            el.skipNote.textContent = "這回合的跳過次數用完了";
            showToast("跳過次數用完了");
        } else {
            sfx[kind]();
            flash(kind);
        }
        renderPlay();
        sync();
    }

    function flash(kind) {
        const node = el.views.play;
        node.dataset.flash = kind;
        clearTimeout(flash.timer);
        flash.timer = setTimeout(() => {
            delete node.dataset.flash;
        }, 450);
    }

    function setPaused(on) {
        if (view !== "play") {
            return;
        }
        if (on && !paused) {
            remainingMs = Math.max(0, deadline - Date.now());
            paused = true;
        } else if (!on && paused) {
            deadline = Date.now() + remainingMs;
            paused = false;
        }
        el.paused.hidden = !paused;
        el.pauseLabel.textContent = paused ? "繼續" : "暫停";
        if (paused) {
            el.resume.focus();
        }
        sync();
    }

    function timeUp() {
        clearInterval(ticker);
        sfx.end();
        finishTurn();
    }

    function finishTurn() {
        clearInterval(ticker);
        paused = false;
        el.paused.hidden = true;
        game = Core.endTurn(game);
        lastTurn = game.history[game.history.length - 1];
        showTurn();
    }

    /* ---------- 回合結束 ---------- */

    const RESULT_TEXT = { correct: "答對", skip: "跳過", foul: "犯規" };

    function showTurn() {
        const entry = lastTurn;
        el.turnSub.textContent = `第 ${entry.round} 輪・${teamName(entry.team)} ${entry.describer} 描述的結果`;
        el.turnList.replaceChildren(...entry.results.map((item) => {
            const row = make("li", `turn-row is-${item.result}`);
            const mark = make("span", "turn-mark");
            mark.append(icon(item.result === "correct" ? "check" : item.result === "foul" ? "ban" : "skip"));
            row.append(mark, make("span", "turn-word", item.word), make("span", "turn-kind", RESULT_TEXT[item.result]));
            return row;
        }));
        el.turnList.classList.toggle("is-many", entry.results.length > 6);
        el.turnEmpty.hidden = entry.results.length > 0;
        const total = game.teams[entry.team].score;
        const before = total - entry.gained;
        const sign = entry.gained >= 0 ? "+" : "−";
        el.turnTeam.textContent = teamName(entry.team);
        el.turnTeam.dataset.team = entry.team;
        el.turnGain.textContent = `${sign}${Math.abs(entry.gained)}`;
        el.turnMath.textContent = `${before} ${sign} ${Math.abs(entry.gained)} → ${total} 分`;
        const c = counts(entry.results);
        el.turnCounts.textContent = `答對 ${c.correct}・跳過 ${c.skip}・犯規 ${c.foul}`;
        if (game.status === "finished") {
            el.nextLabel.textContent = "看結算";
        } else {
            el.nextLabel.textContent = `換${teamName(game.current)}：${Core.currentDescriber(game)} 描述`;
        }
        renderScores();
        show("turn");
        el.next.focus();
    }

    function nextFromTurn() {
        if (game.status === "finished") {
            showResult();
        } else {
            showReady();
        }
    }

    /* ---------- 結算 ---------- */

    function cell(entry) {
        const td = make("td");
        if (!entry) {
            td.textContent = "—";
            return td;
        }
        const sign = entry.gained > 0 ? "+" : entry.gained < 0 ? "−" : "";
        td.append(make("strong", "", `${sign}${Math.abs(entry.gained)}`), make("small", "", `${entry.describer}・答對 ${entry.correct}・跳過 ${entry.skip}・犯規 ${entry.foul}`));
        return td;
    }

    function showResult() {
        clearInterval(ticker);
        settings = { ...settings, used: game.used.slice() };
        save();
        const result = Core.summary(game);
        el.winner.textContent = result.winner === "tie" ? "平手！" : `${teamName(result.winner)}獲勝`;
        el.winner.dataset.team = result.winner;
        el.finalRed.textContent = String(result.scores.red);
        el.finalBlue.textContent = String(result.scores.blue);
        el.roundRows.replaceChildren(...result.perRound.map((row) => {
            const tr = make("tr");
            tr.append(make("th", "", `第 ${row.round} 輪`));
            const red = cell(row.red);
            red.className = "cell-red";
            const blue = cell(row.blue);
            blue.className = "cell-blue";
            tr.append(red, blue);
            tr.firstChild.setAttribute("scope", "row");
            return tr;
        }));
        if (result.best) {
            el.bestName.textContent = result.best.describer;
            el.bestDetail.textContent = `${teamName(result.best.team)}・一回合答對 ${result.best.correct} 題`;
        } else {
            el.bestName.textContent = "從缺";
            el.bestDetail.textContent = "這局沒有人答對題目";
        }
        show("result");
        el.again.focus();
    }

    function backToSetup() {
        clearInterval(ticker);
        game = null;
        show("setup");
        renderSetup();
    }

    function quitGame() {
        if (game && game.status === "playing") {
            game = Core.endTurn(game);
        }
        // 提前結束：沒打的輪數留白，比分照目前算。
        if (game) {
            game = { ...game, status: "finished" };
            showResult();
        }
    }

    function openQuit() {
        if (view === "play") {
            setPaused(true);
        }
        el.quitDialog.returnValue = "";
        el.quitDialog.showModal();
    }

    el.quitDialog.addEventListener("close", () => {
        if (el.quitDialog.returnValue === "end") {
            quitGame();
        } else if (view === "play") {
            setPaused(false);
        }
    });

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
        const wasOnline = describerOnline();
        party = state;
        if (view === "setup") {
            renderSeats();
        }
        if (view === "ready") {
            renderReadyNote();
        }
        if (view === "play") {
            takeInput(state);
            if (describerOnline() !== wasOnline) {
                renderPlay();
            }
        }
    }

    function currentQid() {
        return view === "play" && game && game.turn ? `t${turnNo}-c${cardSerial}` : `${view}-${turnNo}`;
    }

    // 描述者手機按「答對」「跳過」：只收這張卡（qid）的輸入，同一筆只處理一次。
    function takeInput(state) {
        if (!usePhone() || paused || !state.inputs) {
            return;
        }
        const input = state.inputs[String(describerSeat())];
        if (!input || input.qid !== currentQid()) {
            return;
        }
        const key = `${input.qid}@${input.at}`;
        if (handled.has(key)) {
            return;
        }
        handled.add(key);
        const action = input.value && input.value.action;
        if (action === "correct" || action === "skip") {
            act(action);
        }
    }

    function sync() {
        if (!link) {
            return;
        }
        const teams = game ? { red: game.teams.red.players, blue: game.teams.blue.players } : settings.teams;
        const players = allPlayers(teams);
        const seats = players.map((player) => ({ name: player.name, team: teamName(player.team) }));
        const publicState = { view, phoneMode: game ? usePhone() : settings.phoneMode };
        const privateState = {};
        if (game) {
            const turn = game.turn;
            const team = turn ? turn.team : game.current;
            publicState.round = game.round;
            publicState.rounds = game.rounds;
            publicState.team = team;
            publicState.describer = Core.currentDescriber(game);
            publicState.describerSeat = describerSeat();
            publicState.scores = { red: game.teams.red.score, blue: game.teams.blue.score };
            publicState.seconds = game.seconds;
            publicState.remaining = Math.ceil(remainingMs / 1000);
            publicState.paused = paused;
            publicState.skipLimit = game.skipLimit;
            publicState.skipsLeft = Core.skipsLeft(game);
            if (turn) {
                publicState.counts = counts(turn.results);
            }
            if (view === "turn" && lastTurn) {
                publicState.last = { team: lastTurn.team, describer: lastTurn.describer, gained: lastTurn.gained };
            }
            if (view === "result") {
                publicState.winner = Core.summary(game).winner;
            }
            // 題卡只放描述者的私密資料，不放 public。
            if (view === "play" && turn && turn.card && usePhone()) {
                privateState[String(describerSeat())] = { word: turn.card.word, banned: turn.card.banned, skipsLeft: Core.skipsLeft(game) };
            }
        }
        link.push({
            phase: view,
            qid: currentQid(),
            accepting: view === "play" && usePhone() && !paused,
            once: false,
            seats,
            public: publicState,
            private: privateState,
            // 開了手機、還在設定名單時，手機可以自己輸入名字、選隊伍加入。
            join: view === "setup" && !game && settings.phoneMode ? { max: Core.MAX_TEAM * Core.TEAMS.length, teams: Core.TEAMS } : null
        });
    }

    // 手機自己輸入名字加入：加在選的那一隊最後面。
    function onPartyJoin(request) {
        if (view !== "setup" || game || !settings.phoneMode) {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const team = Core.TEAMS.find((item) => item.id === request.team);
        if (!team) {
            return { error: "請選擇隊伍" };
        }
        const teams = copyTeams();
        const everyone = Core.TEAMS.flatMap((item) => teams[item.id]);
        const result = window.PartyHost.checkJoin(Core.cleanName(request.name), everyone, Core.MAX_TEAM * Core.TEAMS.length);
        if (result.error) {
            return result;
        }
        if (teams[team.id].length >= Core.MAX_TEAM) {
            return { error: `${team.name}已滿（每隊最多 ${Core.MAX_TEAM} 人），請選另一隊` };
        }
        teams[team.id].push(result.name);
        setTeams(teams);
        showToast(`${result.name} 用手機加入${team.name}`);
        return result;
    }

    /* ---------- 按鈕 ---------- */

    el.soundButton.addEventListener("click", () => setSound(!sound));
    el.start.addEventListener("click", startGame);
    el.go.addEventListener("click", startTurn);
    el.correct.addEventListener("click", () => act("correct"));
    el.foul.addEventListener("click", () => act("foul"));
    el.skip.addEventListener("click", () => act("skip"));
    el.pause.addEventListener("click", () => setPaused(!paused));
    el.resume.addEventListener("click", () => setPaused(false));
    el.quit.addEventListener("click", openQuit);
    el.reveal.addEventListener("click", () => {
        revealed = true;
        renderPlay();
    });
    el.next.addEventListener("click", nextFromTurn);
    el.again.addEventListener("click", startGame);
    el.backSetup.addEventListener("click", backToSetup);
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", () => el.keysDialog.showModal()));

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
        if (document.querySelector("dialog[open]")) {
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
            if (code === "KeyE" && take()) {
                openBank();
            } else if (enter && !onButton && !el.start.disabled && take()) {
                startGame();
            }
        } else if (view === "ready") {
            if (((enter || code === "Space") && !onButton) && take()) {
                startTurn();
            } else if (code === "KeyQ" && take()) {
                openQuit();
            }
        } else if (view === "play") {
            if (code === "KeyP") {
                if (take()) {
                    setPaused(!paused);
                }
                return;
            }
            if (code === "KeyQ") {
                if (take()) {
                    openQuit();
                }
                return;
            }
            if (paused) {
                return;
            }
            if ((code === "ArrowRight" || (code === "Space" && !onButton)) && take()) {
                act("correct");
            } else if (code === "KeyX" && take()) {
                act("foul");
            } else if (code === "KeyS" && take()) {
                act("skip");
            } else if (code === "KeyV" && !el.cardHidden.hidden && take()) {
                el.reveal.click();
            }
        } else if (view === "turn") {
            if ((((enter || code === "Space") && !onButton) || code === "ArrowRight") && take()) {
                nextFromTurn();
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

    setSound(sound);
    renderSetup();
    show("setup");
    if (served && settings.phoneMode) {
        connectParty();
    }
    if (pending.count) {
        askLegacy();
    } else if (legacy !== undefined) {
        // 舊欄位裡沒有能匯入的題卡（空清單或壞資料）：直接拿掉。
        setLegacy(undefined);
    }
    window.TabooApp = {
        get game() { return game; },
        get settings() { return settings; },
        get view() { return view; }
    };
})();
