/* 聚會懲罰輪盤：設定、三軸拉霸動畫、重抽、完成記錄、紀錄面板、其他遊戲交接、快速鍵、音效、localStorage。 */
(function () {
    "use strict";

    const Core = window.PenaltyCore;
    const STORAGE_KEY = "penalty_v1";
    const REELS = ["actions", "amounts", "targets"];
    // 三軸依序停下的時間（毫秒）；系統設定「減少動態」時縮短。
    const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DURATIONS = reduceMotion ? [260, 420, 580] : [1500, 2250, 3000];
    const CN = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

    const $ = (id) => document.getElementById(id);
    const el = {
        status: $("status"),
        toSetup: $("to-setup"),
        backFrom: $("back-from"),
        topLevels: $("top-levels"),
        topDrink: $("top-drink"),
        sound: $("sound"),
        levelList: $("level-list"),
        drinkToggle: $("drink-toggle"),
        playerList: $("player-list"),
        editPlayers: $("edit-players"),
        whoInput: $("who-input"),
        fromNote: $("from-note"),
        rerollNote: $("reroll-note"),
        setupProblem: $("setup-problem"),
        start: $("start"),
        reelSummary: $("reel-summary"),
        lever: $("lever"),
        leverButton: $("lever-button"),
        marquee: document.querySelector(".marquee"),
        marqueeText: $("marquee-text"),
        receipt: $("receipt"),
        receiptText: $("receipt-text"),
        receiptMeta: $("receipt-meta"),
        receiptStamp: $("receipt-stamp"),
        logMini: $("log-mini"),
        openLog: $("open-log"),
        rerollHint: $("reroll-hint"),
        spin: $("spin"),
        reroll: $("reroll"),
        done: $("done"),
        logBack: $("log-back"),
        clearLog: $("clear-log"),
        logSub: $("log-sub"),
        logBody: $("log-body"),
        logEmpty: $("log-empty"),
        playersDialog: $("players-dialog"),
        playersText: $("players-text"),
        playersProblem: $("players-problem"),
        playersSave: $("players-save"),
        clearDialog: $("clear-dialog"),
        clearNote: $("clear-note"),
        quitDialog: $("quit-dialog"),
        editBank: $("edit-bank"),
        report: $("report"),
        legacyDialog: $("legacy-dialog"),
        legacyNote: $("legacy-note"),
        legacyResult: $("legacy-result"),
        legacyImport: $("legacy-import"),
        legacyDelete: $("legacy-delete"),
        legacyOk: $("legacy-ok"),
        legacyDropDialog: $("legacy-drop-dialog"),
        legacyDropNote: $("legacy-drop-note"),
        keysDialog: $("keys-dialog"),
        toast: $("toast")
    };

    /* ---------- 狀態 ---------- */

    const stored = readStored();
    let settings = Core.normalize(stored);
    let sound = !(stored && stored.sound === false);
    // 舊版的自訂滾輪清單（custom）已併進題庫：不再用來出題，但匯入或刪除前存設定時原樣保留，不弄丟使用者的資料。
    let legacy = stored && typeof stored === "object" && stored.custom !== undefined ? stored.custom : undefined;
    const GAME = "penalty-wheel";
    const handoff = Core.parseHandoff(location.search);
    const rng = seededRandom(new URLSearchParams(location.search).get("seed"));

    let view = "setup";
    let logReturn = "setup";
    // ready：等拉桿；spinning：轉動中；result：三軸停下、等完成或重抽。
    let phase = "ready";
    let who = "";
    let from = "";
    let reason = "";
    let result = null;
    let finished = false;
    let rerolledNow = false;
    // 這一局（只在記憶體）：重抽紀錄與每人完成次數；重新整理或按「開新的一局」就歸零。
    let session = Core.createSession(settings.players);
    let doneCount = new Map();
    let toastTimer = 0;
    let audio = null;
    let tickTimer = 0;
    const reelState = {};
    // 設定頁的內建項目預覽：預設只列前幾項，展開後整頁往下長。
    const BUILTIN_PREVIEW = 24;
    const expanded = new Set();

    function readStored() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch (error) {
            return null;
        }
    }

    function save() {
        try {
            const extra = legacy !== undefined ? { custom: legacy } : {};
            localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign({}, settings, extra, { sound })));
        } catch (error) {
            showToast("瀏覽器不允許存檔，設定只在這次有效");
        }
    }

    function update(patch) {
        settings = Object.assign({}, settings, patch);
        save();
        renderAll();
    }

    // 網址有 ?seed= 時用固定亂數（測試用），否則用 Math.random。
    function seededRandom(seed) {
        if (seed === null || seed === "" || !Number.isFinite(Number(seed))) {
            return Math.random;
        }
        let a = Number(seed) >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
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

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2400);
    }

    function cnNumber(n) {
        return n >= 1 && n <= 10 ? CN[n] : String(n);
    }

    /* ---------- 滾輪上的字 ---------- */

    function amountLabel(item) {
        const text = item ? item.text.replace(/^[，,]\s*/, "") : "";
        return text || "一次";
    }

    // 對象片語在滾輪上只顯示「誰」：「和右手邊的人一起」→「右手邊的人」；空字串是自己。
    function targetLabel(item) {
        const text = item ? item.text : "";
        if (!text) {
            return "自己";
        }
        return text.replace(/^(和|跟)/, "").replace(/一起$/, "") || text;
    }

    function labelOf(part, item) {
        if (part === "actions") {
            return item ? item.text : "";
        }
        return part === "amounts" ? amountLabel(item) : targetLabel(item);
    }

    function lengthClass(text) {
        const n = [...text].length;
        if (n <= 4) {
            return "";
        }
        if (n <= 6) {
            return "len-m";
        }
        return n <= 9 ? "len-l" : "len-xl";
    }

    function randomLabel(part, avoid) {
        const list = Core.reelItems(settings)[part];
        for (let i = 0; i < 6; i += 1) {
            const label = labelOf(part, list[Math.floor(Math.random() * list.length)]);
            if (label !== avoid) {
                return label;
            }
        }
        return labelOf(part, list[0]);
    }

    /* ---------- 三軸 ---------- */

    function reelParts(part) {
        const reel = document.querySelector(`.reel[data-reel="${part}"]`);
        return { reel, view: reel.querySelector(".reel-view"), strip: reel.querySelector(".reel-strip") };
    }

    function metrics(view) {
        const height = view.clientHeight;
        const slot = height * 0.42;
        // 中間那格往下讓一點，避開上方的類別標籤。
        return { slot, offset: (height - slot) / 2 + height * 0.05 };
    }

    function fillStrip(strip, labels) {
        strip.replaceChildren(...labels.map((label) => {
            const item = make("div", "reel-item");
            const card = make("div", `reel-card ${lengthClass(label)}`.trim(), label);
            item.append(card);
            return item;
        }));
    }

    function placeStrip(part) {
        const state = reelState[part];
        const { view, strip } = reelParts(part);
        const { slot, offset } = metrics(view);
        strip.querySelectorAll(".reel-item").forEach((item) => {
            item.style.height = `${slot}px`;
        });
        strip.style.transform = `translateY(${offset - state.index * slot}px)`;
    }

    // 靜止時：上一格、目前、下一格。
    function setStatic(part, label) {
        const labels = [randomLabel(part, label), label, randomLabel(part, label)];
        reelState[part] = { labels, index: 1, current: label };
        fillStrip(reelParts(part).strip, labels);
        placeStrip(part);
    }

    function layoutReels() {
        if (phase === "spinning" || view !== "play") {
            return;
        }
        REELS.forEach((part) => {
            if (reelState[part]) {
                placeStrip(part);
            }
        });
    }

    // 轉一軸：捲過隨機項目，最後停在結果。項目由上往下捲。
    function spinReel(part, finalLabel, duration, order) {
        const { reel, view, strip } = reelParts(part);
        const current = reelState[part] ? reelState[part].current : randomLabel(part);
        const fillers = [];
        const count = 14 + order * 6;
        for (let i = 0; i < count; i += 1) {
            fillers.push(randomLabel(part, fillers[i - 1]));
        }
        // 由上到下：[下一格, 結果, …捲過的…, 目前, 上一格]
        const labels = [randomLabel(part, finalLabel), finalLabel, ...fillers, current, randomLabel(part, current)];
        const startIndex = labels.length - 2;
        reelState[part] = { labels, index: 1, current: finalLabel };
        fillStrip(strip, labels);
        const { slot, offset } = metrics(view);
        strip.querySelectorAll(".reel-item").forEach((item) => {
            item.style.height = `${slot}px`;
        });
        const y = (index) => `translateY(${offset - index * slot}px)`;
        const endY = offset - slot;
        reel.classList.remove("is-stopped");
        reel.classList.add("is-fast");
        const blurTimer = setTimeout(() => reel.classList.remove("is-fast"), duration * 0.72);
        return new Promise((resolve) => {
            const finish = () => {
                clearTimeout(blurTimer);
                reel.classList.remove("is-fast");
                strip.style.transform = y(1);
                reel.classList.add("is-stopped");
                resolve();
            };
            if (!strip.animate) {
                finish();
                return;
            }
            const animation = strip.animate([
                { transform: y(startIndex), easing: "cubic-bezier(0.3, 0.05, 0.25, 1)" },
                { transform: `translateY(${endY + slot * 0.14}px)`, offset: 0.9, easing: "ease-in-out" },
                { transform: y(1) }
            ], { duration, fill: "forwards" });
            animation.finished.then(() => {
                strip.style.transform = y(1);
                animation.cancel();
                finish();
            }, finish);
        });
    }

    /* ---------- 音效 ---------- */

    function beep(frequency, duration, volume, type) {
        if (!sound) {
            return;
        }
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            const now = audio.currentTime;
            osc.type = type || "square";
            osc.frequency.value = frequency;
            gain.gain.setValueAtTime(volume, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain).connect(audio.destination);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        } catch (error) {
            /* 不能播放就安靜進行 */
        }
    }

    function startTicks() {
        stopTicks();
        tickTimer = setInterval(() => beep(1200 + Math.random() * 200, 0.03, 0.025, "square"), 85);
    }

    function stopTicks() {
        clearInterval(tickTimer);
        tickTimer = 0;
    }

    function chime() {
        [660, 880, 1320].forEach((f, i) => setTimeout(() => beep(f, 0.22, 0.06, "triangle"), i * 110));
    }

    /* ---------- 受罰人與來源 ---------- */

    function setWho(name) {
        who = Core.cleanName(name || "");
        if (who && who === handoff.who) {
            from = handoff.from;
            reason = handoff.reason;
        } else {
            from = "";
            reason = "";
        }
    }

    function nthFor(name) {
        return (doneCount.get(name) || 0) + 1;
    }

    function stripWho(sentence, name) {
        return name && sentence.startsWith(name) && sentence.length > name.length ? sentence.slice(name.length) : sentence;
    }

    function statusText() {
        if (view === "setup") {
            return "設定本局的懲罰內容與受罰者";
        }
        if (view === "log") {
            return settings.history.length ? `目前共有 ${settings.history.length} 筆懲罰紀錄` : "還沒有懲罰紀錄";
        }
        if (!who) {
            return "還沒選受罰人";
        }
        let detail = "";
        if (from || reason) {
            detail = `（${[from, reason].filter(Boolean).join(" ")}）`;
        } else if (nthFor(who) >= 2 && !(finished && phase === "ready")) {
            detail = `（第${cnNumber(nthFor(who))}次受罰）`;
        }
        return `受罰：${who}${detail}`;
    }

    /* ---------- 畫面 ---------- */

    function levelButtons(container) {
        container.replaceChildren(...Core.LEVELS.map((level) => {
            const button = make("button", "pill", level.name);
            button.type = "button";
            button.dataset.level = String(level.id);
            button.setAttribute("aria-pressed", String(settings.level === level.id));
            button.disabled = phase === "spinning";
            button.addEventListener("click", () => update({ level: level.id }));
            return button;
        }));
    }

    function renderTopbar() {
        el.status.textContent = statusText();
        levelButtons(el.topLevels);
        el.topDrink.setAttribute("aria-pressed", String(settings.noDrink));
        el.topDrink.textContent = settings.noDrink ? "不含喝酒" : "含喝酒";
        el.topDrink.disabled = phase === "spinning";
        el.toSetup.disabled = phase === "spinning";
        el.backFrom.hidden = !handoff.from;
        el.backFrom.querySelector("span").textContent = `回到 ${handoff.from}`;
        el.sound.setAttribute("aria-pressed", String(sound));
        el.sound.querySelector("span").textContent = sound ? "音效" : "靜音";
    }

    function renderSetup() {
        levelButtons(el.levelList);
        el.drinkToggle.setAttribute("aria-pressed", String(settings.noDrink));
        el.drinkToggle.textContent = `不含喝酒　${settings.noDrink ? "開" : "關"}`;

        el.playerList.replaceChildren(...settings.players.map((name) => {
            const button = make("button", "pill", name);
            button.type = "button";
            button.setAttribute("aria-pressed", String(name === who));
            button.addEventListener("click", () => {
                setWho(name);
                el.whoInput.value = "";
                el.setupProblem.hidden = true;
                renderAll();
            });
            return button;
        }));
        if (who && !settings.players.includes(who) && document.activeElement !== el.whoInput) {
            el.whoInput.value = who;
        }

        el.fromNote.hidden = !(from || reason);
        el.fromNote.textContent = `來源：${[from, reason].filter(Boolean).join(" ")}`;

        el.rerollNote.replaceChildren();
        if (session.rerolled.length) {
            el.rerollNote.append(`本局已用重抽：${session.rerolled.join("、")}`);
            const reset = make("button", "mini-link", "開新的一局");
            reset.type = "button";
            reset.addEventListener("click", () => {
                session = Core.createSession(settings.players);
                doneCount = new Map();
                showToast("已開新的一局：每人的重抽次數歸零");
                renderAll();
            });
            el.rerollNote.append(reset);
        } else {
            el.rerollNote.textContent = "每人每局可重抽 1 次";
        }

        const reels = Core.reelItems(settings);
        const level = Core.levelName(settings.level);
        el.reelSummary.textContent = `目前滾輪：動作 ${reels.actions.length} 項・次數／時間 ${reels.amounts.length} 項・對象 ${reels.targets.length} 項（${level}${settings.noDrink ? "、不含喝酒" : "、含喝酒"}）`;

        document.querySelectorAll(".custom-col").forEach((col) => {
            const part = col.dataset.part;
            col.querySelector("[data-count]").textContent = `（${reels[part].length}）`;
            const box = col.querySelector("[data-builtin]");
            const labels = [...new Set(reels[part].map((item) => labelOf(part, item)))];
            const open = expanded.has(part) || labels.length <= BUILTIN_PREVIEW;
            const shown = open ? labels : labels.slice(0, BUILTIN_PREVIEW);
            box.replaceChildren(make("p", "builtin-title", `題庫 ${reels[part].length} 項（${level}${settings.noDrink ? "、不含喝酒" : ""}）`), ...shown.map((label) => make("span", "builtin-chip", label)));
            if (labels.length > BUILTIN_PREVIEW) {
                const more = make("button", "mini-link builtin-more", open ? "收起" : `全部顯示（還有 ${labels.length - BUILTIN_PREVIEW} 項）`);
                more.type = "button";
                more.setAttribute("aria-expanded", String(open));
                more.addEventListener("click", () => {
                    if (expanded.has(part)) {
                        expanded.delete(part);
                    } else {
                        expanded.add(part);
                    }
                    renderSetup();
                    col.querySelector(".builtin-more").focus();
                });
                box.append(more);
            }
        });
    }

    function renderPlay() {
        const nth = nthFor(who);
        let marquee = "";
        if (phase === "spinning") {
            marquee = `${who} 受罰中…`;
        } else if (phase === "result") {
            marquee = nth >= 2 ? `${who}的第${cnNumber(nth)}次受罰` : "三軸已停下";
        } else if (finished) {
            marquee = `${who} 完成了！`;
        } else {
            marquee = nth >= 2 ? `${who}的第${cnNumber(nth)}次受罰` : `${who} 請拉桿！`;
        }
        el.marqueeText.textContent = marquee;
        el.marquee.classList.toggle("is-running", phase === "spinning");

        if (result && phase !== "spinning") {
            el.receipt.dataset.empty = "false";
            el.receiptText.textContent = result.sentence;
            el.receiptMeta.textContent = `${who} 的懲罰單${rerolledNow ? "・重抽過" : ""}`;
        } else if (phase === "spinning") {
            el.receipt.dataset.empty = "true";
            el.receiptText.textContent = "列印中…";
            el.receiptMeta.textContent = "";
        } else {
            el.receipt.dataset.empty = "true";
            el.receiptText.textContent = `拉下拉桿，看看${who}要做什麼`;
            el.receiptMeta.textContent = "";
        }
        el.receiptStamp.hidden = !(finished && phase === "ready" && result);
        // 「這題有問題」：結果出來後才有，跳到題庫管理的那個動作（動作都來自 bank.js，有 id）。
        el.report.hidden = !(result && phase !== "spinning" && result.action && result.action.id && window.HubBankLink);

        const canReroll = Core.canReroll(session, who);
        el.spin.disabled = phase !== "ready";
        el.leverButton.disabled = phase !== "ready";
        el.done.disabled = phase !== "result";
        el.reroll.disabled = phase !== "result" || !canReroll;
        el.reroll.classList.toggle("is-used", !canReroll);
        el.reroll.querySelector("span").textContent = canReroll ? "重抽（每人 1 次）" : "已用過";
        el.rerollHint.textContent = canReroll ? "每人每局可重抽 1 次" : `${who} 這局的重抽已用過`;

        const recent = settings.history.slice(0, 3);
        if (!recent.length) {
            el.logMini.replaceChildren(make("li", "muted", "還沒有紀錄"));
        } else {
            el.logMini.replaceChildren(...recent.map((entry) => {
                const li = make("li");
                li.append(make("b", "", entry.who || "—"), make("span", "", stripWho(entry.sentence, entry.who)));
                return li;
            }));
        }
    }

    function timeLabel(at) {
        if (!at) {
            return "—";
        }
        const date = new Date(at);
        const pad = (n) => String(n).padStart(2, "0");
        const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
        return date.toDateString() === new Date().toDateString() ? hm : `${date.getMonth() + 1}/${date.getDate()} ${hm}`;
    }

    function renderLog() {
        const list = settings.history;
        el.logSub.textContent = `完成後會自動記錄；共 ${list.length} 筆（最多保留 ${Core.MAX_HISTORY} 筆）`;
        el.logEmpty.hidden = list.length > 0;
        el.clearLog.disabled = list.length === 0;
        el.logBody.replaceChildren(...list.map((entry) => {
            const tr = make("tr");
            tr.append(
                make("td", "", timeLabel(entry.at)),
                make("td", "", entry.who || "—"),
                make("td", "", entry.from || "自由抽選"),
                make("td", "", stripWho(entry.sentence, entry.who))
            );
            return tr;
        }));
    }

    function renderAll() {
        renderTopbar();
        if (view === "setup") {
            renderSetup();
        } else if (view === "play") {
            renderPlay();
        } else {
            renderLog();
        }
    }

    function showView(next) {
        view = next;
        document.body.dataset.view = next;
        $("setup").hidden = next !== "setup";
        $("play").hidden = next !== "play";
        $("log").hidden = next !== "log";
        if (next === "play") {
            REELS.forEach((part) => {
                const state = reelState[part];
                const known = state && Core.reelItems(settings)[part].some((item) => labelOf(part, item) === state.current);
                if (!state || (!result && !known)) {
                    setStatic(part, randomLabel(part));
                }
            });
            layoutReels();
        }
        renderAll();
        window.scrollTo(0, 0);
    }

    /* ---------- 流程 ---------- */

    function startPlay() {
        const problems = Core.validate(settings);
        if (!who) {
            problems.push("先點選或輸入受罰人");
        }
        if (problems.length) {
            el.setupProblem.textContent = problems.join("；");
            el.setupProblem.hidden = false;
            return;
        }
        el.setupProblem.hidden = true;
        if (!result || result.who !== who) {
            result = null;
            finished = false;
        }
        phase = result && !finished ? "result" : "ready";
        showView("play");
        el.spin.focus({ preventScroll: true });
    }

    function pullLever() {
        el.lever.classList.add("is-pulled");
        setTimeout(() => el.lever.classList.remove("is-pulled"), reduceMotion ? 80 : 260);
    }

    async function spin(isReroll) {
        if (phase === "spinning" || !who) {
            return;
        }
        if (isReroll) {
            if (phase !== "result" || !Core.canReroll(session, who)) {
                return;
            }
            session = Core.useReroll(session, who);
            rerolledNow = true;
        } else {
            if (phase !== "ready") {
                return;
            }
            rerolledNow = false;
        }
        const next = Core.spin(settings, who, rng);
        next.who = who;
        result = next;
        finished = false;
        phase = "spinning";
        document.body.dataset.phase = phase;
        pullLever();
        beep(220, 0.12, 0.08, "sawtooth");
        startTicks();
        renderAll();
        const finals = [labelOf("actions", next.action), labelOf("amounts", next.amount), labelOf("targets", next.target)];
        await Promise.all(REELS.map((part, i) => spinReel(part, finals[i], DURATIONS[i], i).then(() => beep(320 - i * 40, 0.09, 0.08, "square"))));
        stopTicks();
        phase = "result";
        document.body.dataset.phase = phase;
        chime();
        renderAll();
        el.receipt.classList.remove("is-printing");
        void el.receipt.offsetWidth;
        el.receipt.classList.add("is-printing");
        const active = document.activeElement;
        if (view === "play" && (!active || active === document.body || active === el.spin || active === el.leverButton || active === el.reroll)) {
            el.done.focus({ preventScroll: true });
        }
    }

    function finish() {
        if (phase !== "result" || !result) {
            return;
        }
        settings = Core.addHistory(settings, { who, from, sentence: result.sentence });
        save();
        doneCount.set(who, nthFor(who));
        finished = true;
        phase = "ready";
        document.body.dataset.phase = phase;
        beep(990, 0.18, 0.06, "triangle");
        showToast("已記入懲罰紀錄");
        renderAll();
        el.spin.focus({ preventScroll: true });
    }

    function leavePlay() {
        if (phase === "spinning") {
            return;
        }
        if (phase === "result" && !finished) {
            // 從 Esc 開的時候，延到下一輪再開，免得同一次 Esc 把剛開的對話框關掉。
            setTimeout(() => {
                if (!el.quitDialog.open) {
                    el.quitDialog.showModal();
                }
            }, 0);
            return;
        }
        showView("setup");
    }

    el.quitDialog.addEventListener("close", () => {
        if (el.quitDialog.returnValue === "leave") {
            result = null;
            phase = "ready";
            document.body.dataset.phase = phase;
            showView("setup");
        }
        el.quitDialog.returnValue = "";
    });

    // 從其他遊戲同分頁跳過來（有上一頁、也有來源網址）時回上一頁，回去時那邊的狀態還在；否則回首頁。
    function goBackFrom() {
        if (history.length > 1 && document.referrer) {
            history.back();
        } else {
            // 打包版（data-standalone）沒有工具中心首頁，回到自己的設定畫面。
            location.href = document.documentElement.hasAttribute("data-standalone") ? "./" : "../../";
        }
    }

    function openLog() {
        if (phase === "spinning") {
            return;
        }
        logReturn = view === "log" ? logReturn : view;
        showView("log");
        el.logBack.focus({ preventScroll: true });
    }

    function closeLog() {
        showView(logReturn === "play" && who ? "play" : "setup");
    }

    function toggleSound() {
        sound = !sound;
        save();
        renderTopbar();
        if (sound) {
            beep(880, 0.08, 0.05, "triangle");
        }
    }

    /* ---------- 事件 ---------- */

    el.drinkToggle.addEventListener("click", () => update({ noDrink: !settings.noDrink }));
    el.topDrink.addEventListener("click", () => update({ noDrink: !settings.noDrink }));
    el.sound.addEventListener("click", toggleSound);
    el.toSetup.addEventListener("click", leavePlay);
    el.backFrom.addEventListener("click", goBackFrom);
    el.start.addEventListener("click", startPlay);
    el.spin.addEventListener("click", () => spin(false));
    el.leverButton.addEventListener("click", () => spin(false));
    el.reroll.addEventListener("click", () => spin(true));
    el.done.addEventListener("click", finish);
    el.openLog.addEventListener("click", openLog);
    el.logBack.addEventListener("click", closeLog);

    el.whoInput.addEventListener("input", () => {
        setWho(el.whoInput.value);
        el.setupProblem.hidden = true;
        renderSetup();
        renderTopbar();
    });

    el.whoInput.addEventListener("keydown", (event) => {
        if ((event.code === "Enter" || event.code === "NumpadEnter") && !event.isComposing) {
            event.preventDefault();
            startPlay();
        }
    });

    /* ---------- 題庫管理 ---------- */

    function openBank(opts) {
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME, opts);
        } else {
            showToast("讀不到題庫管理的連結（../party-banks/link.js）");
        }
    }

    // 打包版拿掉了編輯題庫的按鈕（data-hub-link），也不載 link.js。
    if (el.editBank) {
        el.editBank.addEventListener("click", () => openBank());
    }
    document.querySelectorAll("[data-edit-table]").forEach((button) => {
        button.addEventListener("click", () => openBank({ table: button.dataset.editTable }));
    });
    el.report.addEventListener("click", () => {
        if (result && result.action && result.action.id) {
            openBank({ table: "actions", item: result.action.id });
        }
    });

    /* ---------- 舊的自訂滾輪項目：匯入題庫或刪掉 ---------- */

    const PART_NAMES = { actions: "動作", amounts: "次數／時間", targets: "對象" };
    let pending = Core.legacyCustom(legacy !== undefined ? { custom: legacy } : null);

    function setLegacy(next) {
        legacy = next;
        save();
    }

    function legacySummary() {
        return Object.keys(pending.tables)
            .filter((part) => pending.tables[part].length)
            .map((part) => `${PART_NAMES[part]} ${pending.tables[part].length} 項`)
            .join("、");
    }

    function askLegacy() {
        el.legacyDialog.querySelector("h3").textContent = `你有 ${pending.count} 項自訂滾輪項目，要匯入題庫嗎？`;
        el.legacyNote.textContent = `${legacySummary()}。`;
        el.legacyResult.hidden = true;
        el.legacyDialog.querySelector("[data-legacy-ask]").hidden = false;
        el.legacyDialog.querySelector("[data-legacy-done]").hidden = true;
        el.legacyImport.disabled = false;
        el.legacyDelete.disabled = false;
        el.legacyDialog.returnValue = "";
        el.legacyDialog.showModal();
        el.legacyImport.focus();
    }

    let reloadAfter = false;

    async function importLegacy() {
        if (!window.HubBankLink) {
            showLegacyResult(["讀不到題庫管理的連結（../party-banks/link.js），舊的自訂項目先保留。"]);
            return;
        }
        el.legacyImport.disabled = true;
        el.legacyDelete.disabled = true;
        el.legacyResult.hidden = false;
        el.legacyResult.textContent = "匯入中…";
        const raw = legacy && typeof legacy === "object" ? legacy : {};
        const next = {};
        const lines = [];
        let added = 0;
        let skipped = 0;
        let failed = false;
        // 三張表各存一次；有一張存不進去（ok=false）就停下，那張和後面的都留在舊資料。
        for (const part of Object.keys(pending.tables)) {
            const list = pending.tables[part];
            const original = Array.isArray(raw[part]) ? raw[part] : [];
            if (!list.length) {
                continue;
            }
            let keep = [];
            const result = failed ? null : await window.HubBankLink.importCustom(GAME, part, list.map((entry) => entry.record));
            if (!result) {
                keep = list.map((entry) => entry.index);
            } else if (result.ok) {
                added += result.added;
                skipped += result.skipped;
                keep = result.errors.map((problem) => list[problem.index].index);
                result.errors.forEach((problem) => {
                    lines.push(`${PART_NAMES[part]}「${list[problem.index].record.text}」沒加進去：${problem.message}`);
                });
            } else {
                failed = true;
                keep = list.map((entry) => entry.index);
                lines.push(`${PART_NAMES[part]}沒有匯入：${result.error}`);
            }
            if (keep.length) {
                next[part] = keep.map((index) => original[index]);
            }
        }
        setLegacy(Object.keys(next).length ? next : undefined);
        pending = Core.legacyCustom(legacy !== undefined ? { custom: legacy } : null);
        reloadAfter = added > 0;
        const head = added || skipped || !lines.length ? [`已加入 ${added} 項（${skipped} 項原本就有）。${pending.count ? `剩下 ${pending.count} 項先留著，下次開這個遊戲會再問。` : ""}`] : [];
        showLegacyResult(head.concat(lines));
    }

    function showLegacyResult(lines) {
        el.legacyResult.hidden = false;
        el.legacyResult.replaceChildren(...lines.map((line) => make("span", "", line)));
        el.legacyDialog.querySelector("[data-legacy-ask]").hidden = true;
        el.legacyDialog.querySelector("[data-legacy-done]").hidden = false;
        el.legacyOk.textContent = reloadAfter ? "好，重新整理" : "好";
        el.legacyOk.focus();
    }

    el.legacyImport.addEventListener("click", importLegacy);
    el.legacyOk.addEventListener("click", () => {
        el.legacyDialog.close();
        if (reloadAfter) {
            location.reload();
        }
    });
    el.legacyDelete.addEventListener("click", () => {
        el.legacyDropNote.textContent = `${legacySummary()}，共 ${pending.count} 項。刪掉後無法復原，也不會加進題庫。`;
        el.legacyDropDialog.returnValue = "";
        el.legacyDropDialog.showModal();
    });
    el.legacyDropDialog.addEventListener("close", () => {
        if (el.legacyDropDialog.returnValue === "drop") {
            setLegacy(undefined);
            pending = Core.legacyCustom(null);
            el.legacyDialog.close();
            showToast("已刪掉舊的自訂滾輪項目");
        }
    });

    el.editPlayers.addEventListener("click", () => {
        el.playersText.value = settings.players.join("\n");
        el.playersProblem.hidden = true;
        el.playersDialog.showModal();
        el.playersText.focus();
    });

    el.playersSave.addEventListener("click", (event) => {
        const players = Core.cleanPlayers(el.playersText.value.split(/[\n\r]+/));
        if (players.length < Core.MIN_PLAYERS) {
            event.preventDefault();
            el.playersProblem.textContent = `至少要 ${Core.MIN_PLAYERS} 位玩家`;
            el.playersProblem.hidden = false;
            return;
        }
        update({ players });
        session = Object.assign({}, session, { players: players.slice() });
    });

    el.clearLog.addEventListener("click", () => {
        el.clearNote.textContent = `共 ${settings.history.length} 筆，清除後無法復原。`;
        el.clearDialog.returnValue = "";
        el.clearDialog.showModal();
    });

    el.clearDialog.addEventListener("close", () => {
        if (el.clearDialog.returnValue === "clear") {
            settings = Core.clearHistory(settings);
            save();
            renderAll();
            showToast("紀錄已清除");
        }
    });

    document.querySelectorAll("[data-keys-open]").forEach((button) => {
        button.addEventListener("click", () => el.keysDialog.showModal());
    });

    window.addEventListener("resize", layoutReels);

    /* ---------- 快速鍵 ---------- */
    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const enter = code === "Enter" || code === "NumpadEnter";
        if (el.keysDialog.open) {
            if (event.key === "?") {
                event.preventDefault();
                el.keysDialog.close();
            }
            return;
        }
        if (el.quitDialog.open) {
            if (enter && !event.repeat) {
                event.preventDefault();
                el.quitDialog.close("leave");
            }
            return;
        }
        if (document.querySelector("dialog[open]")) {
            return;
        }
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a");
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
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
                toggleSound();
            }
            return;
        }
        if (code === "KeyB" && handoff.from) {
            if (take()) {
                goBackFrom();
            }
            return;
        }
        if (view === "setup") {
            if (code === "KeyE" && window.HubBankLink) {
                if (take()) {
                    openBank();
                }
                return;
            }
            if (enter && !onButton && take()) {
                startPlay();
            }
            return;
        }
        if (view === "log") {
            if ((code === "Escape" || code === "KeyS") && take()) {
                closeLog();
            }
            return;
        }
        // 遊戲畫面
        if (code === "Space" && !onButton) {
            if (take() && phase === "ready") {
                spin(false);
            }
        } else if (enter && !onButton) {
            if (take()) {
                if (phase === "result") {
                    finish();
                } else if (phase === "ready") {
                    spin(false);
                }
            }
        } else if (code === "KeyR") {
            if (take()) {
                spin(true);
            }
        } else if (code === "KeyL") {
            if (take()) {
                openLog();
            }
        } else if (code === "Escape" || code === "KeyS" || code === "KeyQ") {
            if (take()) {
                leavePlay();
            }
        }
    });

    /* ---------- 開始 ---------- */

    if (handoff.who) {
        setWho(handoff.who);
        if (!settings.players.includes(who)) {
            el.whoInput.value = who;
        }
        renderSetup();
        startPlay();
    } else {
        showView("setup");
    }

    if (pending.count) {
        // 打包版沒有題庫管理可以匯入：舊資料留著，不問。
        if (window.HubBankLink) {
            askLegacy();
        }
    } else if (legacy !== undefined) {
        // 舊欄位裡沒有能匯入的項目（空清單或壞資料）：直接拿掉。
        setLegacy(undefined);
    }

    window.PenaltyApp = {
        get state() {
            return { view, phase, who, from, reason, result, finished, rerolledNow };
        },
        get settings() {
            return settings;
        },
        get session() {
            return session;
        }
    };
})();
