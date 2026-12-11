/*
 * 大家來找碴：主畫面（設定、兩張圖並排找不同、點錯扣秒、提示、暫停、結算）。
 * 規則都在 core.js（SpotCore）；畫圈與座標換算在 marks.js（SpotMarks，手機也用）；
 * 精緻插畫題庫清單在 assets/puzzles/index.js（window.SpotPuzzles）；手機連線用 party/client.js（PartyHost），手機畫面在 phone.js。
 */
(function () {
    "use strict";

    const Core = window.SpotCore;
    const Marks = window.SpotMarks;
    const GAME_ID = "spot-diff";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理，主持人在大螢幕點。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const STORE_KEY = "spot_diff_v1";
    const SECONDS = [60, 90, 120, 180, 0];
    const HINTS = [0, 1, 2, 3];
    const PENALTIES = [0, 3, 5];
    const HINT_STAY = 4500;
    const EVENT_KEEP = 8;
    const TEAM_NAME = { red: "紅隊", blue: "藍隊" };
    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "setup", "game", "result", "top-sub", "top-status", "time-fill", "time-badge", "top-time", "mode-list", "source-list",
        "theme-box", "count-list", "seconds-list", "hints-list", "penalty-list", "rules-text", "rosters", "phone-ready", "phone-off",
        "qr-box", "qr-url", "joined", "party-launch", "party-message", "setup-problem", "start", "col-left", "col-right", "stage",
        "stage-tag", "pics", "pic-a", "pic-b", "paused", "resume", "armed", "penalty-note", "hint", "pause", "quit", "result-title",
        "result-score", "result-pics", "res-a", "res-b", "result-people", "result-total", "again", "to-setup", "who-menu", "who-list",
        "who-cancel", "quit-dialog", "keys-dialog", "toast", "sound", "bank-button", "flag-button"
    ].forEach((id) => {
        els[id] = $(id);
    });

    // ---------- 精緻插畫題庫 ----------

    // 清單裡每一題先整理（不同處 id 轉成字串）再用 checkPuzzle 檢查；圖片路徑只收 assets/ 底下的圖。
    // bank.js 停用的題目（Core.enabledPuzzles）不收。
    function loadLibrary() {
        const raw = Core.enabledPuzzles(window.SpotPuzzles);
        const list = [];
        for (const item of raw) {
            if (!item || typeof item !== "object") {
                continue;
            }
            const puzzle = {
                id: String(item.id || ""),
                title: String(item.title || item.id || "").slice(0, 20),
                kind: "image",
                width: Number(item.width),
                height: Number(item.height),
                base: item.base,
                changed: item.changed,
                diffs: (Array.isArray(item.diffs) ? item.diffs : []).map((d) => ({
                    id: String(d && d.id),
                    x: Number(d && d.x),
                    y: Number(d && d.y),
                    r: Number(d && d.r),
                    label: String((d && d.label) || "")
                }))
            };
            if (!Core.checkPuzzle(puzzle).length && Marks.safeImage(puzzle.base) && Marks.safeImage(puzzle.changed) && !list.some((p) => p.id === puzzle.id)) {
                list.push(puzzle);
            }
        }
        return list;
    }

    const library = loadLibrary();

    // ---------- 設定與儲存 ----------

    // core 的設定再加兩欄：source（scene 程式產生／image 精緻題庫）、pick（精緻題庫選哪一題，random 隨機）。
    function normalizeAll(raw) {
        const settings = Core.normalize(raw);
        settings.source = raw && raw.source === "image" && library.length ? "image" : "scene";
        settings.pick = raw && library.some((p) => p.id === raw.pick) ? raw.pick : "random";
        return settings;
    }

    function load() {
        let raw = null;
        try {
            raw = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (error) {
            raw = null;
        }
        return { settings: normalizeAll(raw), sound: !(raw && raw.sound === false) };
    }

    const saved = load();
    let settings = saved.settings;
    let sound = saved.sound;

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ ...settings, sound }));
        } catch (error) {
            // 無痕模式存不了：這次照常玩，只是下次要重設。
        }
    }

    // ---------- 手機連線 ----------

    const served = Boolean(window.PartyHost && window.PartyHost.served());
    let link = null;
    let party = null;
    let qrLoaded = false;

    if (served) {
        const carry = window.PartyHost.takeCarry();
        if (carry) {
            settings = normalizeAll(carry);
            if (typeof carry.sound === "boolean") {
                sound = carry.sound;
            }
            save();
        }
        link = window.PartyHost.connect(GAME_ID, (state) => {
            party = state;
            onParty();
        }, (request) => onPartyJoin(request));
    }

    // ---------- 小工具 ----------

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

    function keyTag(text) {
        return make("kbd", "key", text);
    }

    let toastTimer = 0;
    function toast(message) {
        els.toast.textContent = message;
        els.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            els.toast.hidden = true;
        }, 2400);
    }

    function show(view) {
        document.body.dataset.view = view;
        els.setup.hidden = view !== "setup";
        els.game.hidden = view !== "game";
        els.result.hidden = view !== "result";
    }

    // ---------- 音效（Web Audio 短音） ----------

    let audio = null;
    function tone(freqs, length) {
        if (!sound) {
            return;
        }
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const start = audio.currentTime;
            freqs.forEach((freq, index) => {
                const osc = audio.createOscillator();
                const gain = audio.createGain();
                osc.type = "triangle";
                osc.frequency.value = freq;
                const t = start + index * length;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
                osc.connect(gain).connect(audio.destination);
                osc.start(t);
                osc.stop(t + length + 0.02);
            });
        } catch (error) {
            // 沒有音效裝置就不出聲。
        }
    }

    function renderSound() {
        els.sound.setAttribute("aria-pressed", String(sound));
        els.sound.querySelector("span").textContent = sound ? "音效開" : "音效關";
    }

    function toggleSound() {
        sound = !sound;
        save();
        renderSound();
    }

    // ---------- 設定畫面 ----------

    function chips(box, options, current, onPick, keyPrefix) {
        box.setAttribute("role", "radiogroup");
        box.replaceChildren(...options.map((option) => {
            const button = make("button", "chip", option.label);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(option.value === current));
            button.dataset.key = `${keyPrefix}-${option.value}`;
            if (option.disabled) {
                button.disabled = true;
            }
            button.addEventListener("click", () => onPick(option.value));
            return button;
        }));
    }

    function noteAfter(box, text) {
        if (text) {
            box.append(make("span", "row-note", text));
        }
    }

    function puzzleSeconds(value) {
        return value === 0 ? "不限時" : `${value} 秒`;
    }

    function renderSetup() {
        document.body.dataset.mode = settings.mode;
        chips(els["mode-list"], [{ value: "solo", label: "自己玩" }, { value: "teams", label: "分隊" }], settings.mode, (value) => {
            settings.mode = value;
            changed();
        }, "mode");
        chips(els["source-list"], [
            { value: "scene", label: "程式產生" },
            { value: "image", label: "精緻題庫", disabled: !library.length }
        ], settings.source, (value) => {
            settings.source = value;
            changed();
        }, "source");
        noteAfter(els["source-list"], library.length ? `精緻題庫 ${library.length} 題` : "精緻題庫準備中");

        if (settings.source === "image") {
            const select = make("select", "theme-select");
            select.id = "pick-select";
            select.setAttribute("aria-labelledby", "l-theme");
            select.dataset.key = "pick";
            [{ id: "random", title: "隨機（不重複）" }].concat(library).forEach((p) => {
                const option = make("option", "", p.title);
                option.value = p.id;
                option.selected = p.id === settings.pick;
                select.append(option);
            });
            select.addEventListener("change", () => {
                settings.pick = select.value;
                changed();
            });
            els["theme-box"].removeAttribute("role");
            els["theme-box"].replaceChildren(select);
        } else {
            chips(els["theme-box"], [{ value: "random", label: "隨機" }].concat(Core.THEME_IDS.map((id) => ({ value: id, label: Core.themeTitle(id).replace("小吃攤", "") }))),
                settings.theme, (value) => {
                    settings.theme = value;
                    changed();
                }, "theme");
            els["theme-box"].setAttribute("aria-labelledby", "l-theme");
        }

        const image = settings.source === "image";
        chips(els["count-list"], Core.COUNTS.map((n) => ({ value: n, label: `${n} 處`, disabled: image })), image ? -1 : settings.count, (value) => {
            settings.count = value;
            changed();
        }, "count");
        noteAfter(els["count-list"], image ? "精緻題依題目而定" : "");
        chips(els["seconds-list"], SECONDS.map((n) => ({ value: n, label: puzzleSeconds(n) })), settings.seconds, (value) => {
            settings.seconds = value;
            changed();
        }, "seconds");
        chips(els["hints-list"], HINTS.map((n) => ({ value: n, label: `${n} 次` })), settings.hints, (value) => {
            settings.hints = value;
            changed();
        }, "hints");
        chips(els["penalty-list"], PENALTIES.map((n) => ({ value: n, label: n ? `${n} 秒` : "不扣" })), settings.penalty, (value) => {
            settings.penalty = value;
            changed();
        }, "penalty");

        const team = settings.mode === "teams";
        els["rules-text"].textContent = team
            ? "紅藍兩隊搶著找：誰先點到就算那一隊。大家用手機看圖點，主持人也能在大螢幕代點（先按數字選人）。"
            : "大家一起找，點左右任一張圖都算。點錯會扣秒，提示會用黃色虛線圈出大概的位置。";
        renderRosters();
        renderTopForSetup();
        renderSide();
        renderProblems();
    }

    function renderTopForSetup() {
        els["top-sub"].textContent = "建立一局新的找碴遊戲";
        els["top-time"].textContent = puzzleSeconds(settings.seconds);
        els["time-fill"].style.width = "100%";
        els["time-fill"].dataset.tone = "";
    }

    function problems() {
        const list = Core.validate(settings);
        if (settings.source === "image" && !library.length) {
            list.push("精緻題庫準備中，請改選程式產生");
        }
        return list;
    }

    function renderProblems() {
        const list = problems();
        els["setup-problem"].textContent = list.join("；");
        els.start.disabled = list.length > 0;
        els["top-status"].textContent = list.length ? "還差一點" : "設定完成";
    }

    // 名單：分隊時紅藍兩欄（拖曳或按「換隊」移到另一隊）；自己玩時一欄玩家。
    function rosterList(kind) {
        return kind === "players" ? settings.players : settings.teams[kind];
    }

    function rosterMax(kind) {
        return kind === "players" ? Core.MAX_PLAYERS : Core.MAX_TEAM;
    }

    function renderRosters(focus) {
        const kinds = settings.mode === "teams" ? ["red", "blue"] : ["players"];
        els.rosters.dataset.count = kinds.length;
        els.rosters.replaceChildren(...kinds.map((kind) => {
            const box = make("section", `roster roster-${kind}`);
            box.dataset.team = kind;
            const list = rosterList(kind);
            const head = make("h3", "roster-title", kind === "players" ? "玩家名單" : `${TEAM_NAME[kind]}名單`);
            head.append(make("small", "", `${list.length}／${rosterMax(kind)}`));
            const ul = make("ul", "mates");
            list.forEach((name, index) => {
                const li = make("li", "mate");
                li.dataset.team = kind;
                li.dataset.index = index;
                if (kind !== "players") {
                    li.draggable = true;
                    const grip = make("span", "grip");
                    grip.title = "拖曳到另一隊";
                    grip.append(icon("grip"));
                    li.append(grip);
                    li.addEventListener("dragstart", (event) => {
                        event.dataTransfer.setData("text/plain", `${kind}:${index}`);
                        event.dataTransfer.effectAllowed = "move";
                        li.classList.add("is-dragging");
                    });
                    li.addEventListener("dragend", () => li.classList.remove("is-dragging"));
                }
                const input = make("input", "mate-name");
                input.value = name;
                input.maxLength = Core.MAX_NAME_LENGTH;
                input.setAttribute("aria-label", `${kind === "players" ? "玩家" : TEAM_NAME[kind]}第 ${index + 1} 位`);
                input.dataset.key = `name-${kind}-${index}`;
                input.addEventListener("input", () => {
                    list[index] = input.value;
                    save();
                    renderJoined();
                    renderProblems();
                    sync();
                });
                input.addEventListener("keydown", (event) => {
                    if ((event.code === "Enter" || event.code === "NumpadEnter") && !event.isComposing) {
                        event.preventDefault();
                        input.blur();
                    }
                });
                li.append(input);
                // 在手機服務上才有：這個名字有沒有手機在用。
                const status = make("small", "mate-status");
                status.hidden = !served;
                li.append(status);
                if (kind !== "players") {
                    const other = kind === "red" ? "blue" : "red";
                    const swap = make("button", `mini mini-${other}`);
                    swap.type = "button";
                    swap.title = `換到${TEAM_NAME[other]}`;
                    swap.setAttribute("aria-label", `${name || "這位"}換到${TEAM_NAME[other]}`);
                    swap.dataset.key = `swap-${kind}-${index}`;
                    swap.append(icon("swap"), make("span", "", other === "blue" ? "藍" : "紅"));
                    swap.addEventListener("click", () => moveMate(kind, index, other));
                    li.append(swap);
                }
                const remove = make("button", "mini mini-x");
                remove.type = "button";
                remove.setAttribute("aria-label", `刪除${name || "這位"}`);
                remove.append(icon("x"));
                remove.disabled = list.length <= 1;
                remove.addEventListener("click", () => {
                    list.splice(index, 1);
                    rosterChanged();
                });
                li.append(remove);
                ul.append(li);
            });
            const add = make("button", "add-mate");
            add.type = "button";
            add.dataset.key = `add-${kind}`;
            add.append(icon("plus"), document.createTextNode(kind === "players" ? "新增玩家" : `新增${TEAM_NAME[kind]}`));
            add.disabled = list.length >= rosterMax(kind);
            add.addEventListener("click", () => {
                list.push("");
                rosterChanged(`name-${kind}-${list.length - 1}`);
            });
            if (kind !== "players") {
                box.addEventListener("dragover", (event) => {
                    event.preventDefault();
                    box.classList.add("is-over");
                });
                box.addEventListener("dragleave", () => box.classList.remove("is-over"));
                box.addEventListener("drop", (event) => {
                    event.preventDefault();
                    box.classList.remove("is-over");
                    const [from, at] = String(event.dataTransfer.getData("text/plain")).split(":");
                    if ((from === "red" || from === "blue") && from !== kind) {
                        moveMate(from, Number(at), kind);
                    }
                });
            }
            box.append(head, ul, add);
            return box;
        }));
        renderJoined();
        if (focus) {
            const again = els.rosters.querySelector(`[data-key="${focus}"]`);
            if (again) {
                again.focus();
            }
        }
    }

    function moveMate(from, index, to) {
        const source = settings.teams[from];
        const target = settings.teams[to];
        if (!Number.isInteger(index) || index < 0 || index >= source.length) {
            return;
        }
        if (target.length >= Core.MAX_TEAM) {
            toast(`${TEAM_NAME[to]}最多 ${Core.MAX_TEAM} 人`);
            return;
        }
        if (source.length <= 1) {
            toast(`${TEAM_NAME[from]}至少要留 1 人`);
            return;
        }
        target.push(source.splice(index, 1)[0]);
        rosterChanged(`swap-${to}-${target.length - 1}`);
    }

    function rosterChanged(focus) {
        save();
        renderRosters(focus);
        renderProblems();
        sync();
    }

    function changed() {
        // 重畫設定時保留焦點在同一個選項上。
        const active = document.activeElement;
        const focusKey = active && active.dataset ? active.dataset.key : "";
        save();
        renderSetup();
        if (focusKey) {
            const again = els.setup.querySelector(`[data-key="${focusKey}"]`);
            if (again) {
                again.focus();
            }
        }
        sync();
    }

    function renderSide() {
        els["phone-ready"].hidden = !served;
        els["phone-off"].hidden = served;
        if (served) {
            loadQr();
            renderJoined();
        }
    }

    async function loadQr() {
        if (qrLoaded || !link) {
            return;
        }
        qrLoaded = true;
        try {
            const info = await link.info();
            if (info.qr && info.qr.length) {
                els["qr-box"].innerHTML = info.qr[0];
                els["qr-url"].textContent = info.urls[0];
            } else {
                els["qr-box"].textContent = "找不到區網位址，請確認電腦有連 Wi-Fi";
            }
        } catch (error) {
            qrLoaded = false;
            els["qr-box"].textContent = error.message;
        }
    }

    // 名單每個名字標「已加入／未加入」，手機區只寫人數。
    function renderJoined() {
        if (!served) {
            return;
        }
        const joined = window.PartyHost.joined(party);
        let count = 0;
        let total = 0;
        els.rosters.querySelectorAll(".mate").forEach((li) => {
            const name = Core.cleanName(rosterList(li.dataset.team)[Number(li.dataset.index)] || "");
            const on = Boolean(name) && joined.has(name);
            const status = li.querySelector(".mate-status");
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
            count += on ? 1 : 0;
            total += name ? 1 : 0;
        });
        els.joined.textContent = `已加入 ${count}／${total} 支手機・掃 QR code 選自己的名字`;
    }

    els["party-launch"].addEventListener("click", () => {
        const go = () => window.PartyHost.launch(els["party-launch"], GAME_ID, els["party-message"], { ...settings, sound });
        if (window.HubServices) {
            go();
            return;
        }
        // 工具中心的服務開關（services.js）只在 8765 有，用到時才載入。
        const script = document.createElement("script");
        script.src = "../../assets/services.js";
        script.onload = go;
        script.onerror = go;
        document.head.append(script);
    });

    // ---------- 遊戲 ----------

    let game = null;
    let round = 0;
    let runId = Date.now().toString(36);
    let paused = false;
    let armed = null; // 主持人先選好「下一下算誰的」（座位）
    let pending = null; // 分隊模式點完還沒選人的位置
    let events = []; // 最近幾次點擊結果（給手機顯示自己點錯、找到）
    let eventSeq = 0;
    let lastTick = 0;
    let timer = 0;
    let lastShownSecond = null;
    const usedImages = new Set();
    let totals = null; // 這次回設定前累計：{ rounds, red, blue }
    const handled = {}; // 每個座位處理過的手機輸入

    function pickPuzzle() {
        if (settings.source === "image" && library.length) {
            let puzzle = library.find((p) => p.id === settings.pick);
            if (!puzzle) {
                let pool = library.filter((p) => !usedImages.has(p.id));
                if (!pool.length) {
                    usedImages.clear();
                    pool = library.slice();
                }
                puzzle = pool[Math.floor(Math.random() * pool.length)];
            }
            usedImages.add(puzzle.id);
            return JSON.parse(JSON.stringify(puzzle));
        }
        return Core.randomPuzzle(settings, Math.random);
    }

    function artFor(puzzle, side) {
        if (puzzle.kind === "image") {
            return { kind: "image", src: side === "a" ? puzzle.base : puzzle.changed };
        }
        return { kind: "scene", svg: Core.sceneToSvg(side === "a" ? puzzle.base : puzzle.changed) };
    }

    const overlays = { a: null, b: null };

    function startGame() {
        if (problems().length) {
            renderProblems();
            return;
        }
        const clean = Core.normalize(settings);
        const puzzle = pickPuzzle();
        if (!puzzle) {
            toast("題目產生失敗，請再按一次");
            return;
        }
        if (!totals) {
            totals = { rounds: 0, red: 0, blue: 0 };
        }
        round += 1;
        game = Core.createGame(clean, puzzle);
        paused = false;
        armed = null;
        pending = null;
        events = [];
        eventSeq = 0;
        lastShownSecond = null;
        Object.keys(handled).forEach((key) => delete handled[key]);
        // 換題時把已經在手機服務裡的舊輸入當作處理過。
        if (party && party.inputs) {
            Object.entries(party.inputs).forEach(([seat, item]) => {
                handled[seat] = inputKey(item);
            });
        }
        const label = puzzle.title || "找碴";
        overlays.a = Marks.build(els["pic-a"], artFor(puzzle, "a"), puzzle.width, puzzle.height, `${label}（原圖）`);
        overlays.b = Marks.build(els["pic-b"], artFor(puzzle, "b"), puzzle.width, puzzle.height, `${label}（找不同）`);
        els["stage-tag"].hidden = puzzle.kind === "image";
        renderFlag();
        els["penalty-note"].textContent = game.penalty ? `點錯扣 ${game.penalty} 秒` : "點錯不扣秒";
        show("game");
        els.paused.hidden = true;
        renderGame();
        layoutPics();
        lastTick = performance.now();
        clearInterval(timer);
        timer = setInterval(loop, 100);
        sync();
    }

    function loop() {
        const now = performance.now();
        const dt = (now - lastTick) / 1000;
        lastTick = now;
        if (!game || paused || Core.finished(game)) {
            return;
        }
        game = Core.tick(game, dt);
        renderClock();
        if (Core.finished(game)) {
            finish();
            return;
        }
        const second = game.timeLeft === null ? Math.floor(game.elapsed) : Math.ceil(game.timeLeft);
        if (second !== lastShownSecond) {
            lastShownSecond = second;
            sync();
        }
    }

    function subtitle() {
        const mode = game.mode === "teams" ? "分隊模式" : "自己玩";
        const kind = game.puzzle.kind === "image" ? game.puzzle.title : `練習題・程式產生・${game.puzzle.title}`;
        return `${mode}・第 ${round} 題・${kind}`;
    }

    function renderClock() {
        const total = game.seconds;
        if (game.timeLeft === null) {
            els["top-time"].textContent = `${Math.floor(game.elapsed)} 秒`;
            els["time-fill"].style.width = "100%";
        } else {
            els["top-time"].textContent = `${String(Math.ceil(game.timeLeft)).padStart(2, "0")} 秒`;
            els["time-fill"].style.width = `${Math.max(0, Math.min(100, (game.timeLeft / total) * 100))}%`;
            els["time-fill"].dataset.low = String(game.timeLeft <= 10);
        }
    }

    function seatName(seat) {
        return seat >= 0 && game.seats[seat] ? game.seats[seat].name : "主持人";
    }

    function foundItems() {
        return game.found.map((item) => {
            const diff = game.puzzle.diffs.find((d) => d.id === item.id);
            return { x: diff.x, y: diff.y, r: diff.r, tone: item.team || "solo", name: seatName(item.by) };
        });
    }

    function renderMarks() {
        const items = foundItems();
        Marks.drawMarks(overlays.a, items);
        Marks.drawMarks(overlays.b, items);
    }

    function renderGame() {
        els["top-sub"].textContent = subtitle();
        els["top-status"].textContent = `已找到 ${game.found.length} / ${game.puzzle.diffs.length}`;
        renderClock();
        renderMarks();
        renderCols();
        renderButtons();
    }

    function renderButtons() {
        els.hint.querySelector("span").textContent = `提示 ${game.hintsLeft} 次`;
        els.hint.disabled = game.hintsLeft <= 0 || paused;
        els.pause.querySelector("span").textContent = paused ? "繼續" : "暫停";
        els.pause.querySelector("use").setAttribute("href", paused ? "#i-play" : "#i-pause");
        if (armed !== null) {
            els.armed.textContent = `下一下算：${seatName(armed)}${game.mode === "teams" ? `（${TEAM_NAME[game.seats[armed].team]}）` : ""}`;
        } else {
            els.armed.textContent = game.mode === "teams" ? "主持人代點：先按數字鍵選人，或點完再選" : "";
        }
    }

    // 左右兩欄：分隊時紅隊在左、藍隊在右；自己玩只有左欄。名字是按鈕，按了就是「下一下算他的」。
    function renderCols() {
        const teams = game.mode === "teams";
        const column = (box, team) => {
            const head = make("div", "col-head");
            head.append(make("p", "col-name", team ? TEAM_NAME[team] : "自己玩"));
            head.append(make("p", "col-score", String(team ? game.scores[team] : game.found.length)));
            const list = make("div", "col-people");
            list.append(make("p", "col-label", "找到的人"));
            game.seats.forEach((seat, index) => {
                if (team && seat.team !== team) {
                    return;
                }
                const count = game.found.filter((item) => item.by === index).length;
                const button = make("button", "person");
                button.type = "button";
                button.dataset.seat = index;
                button.setAttribute("aria-pressed", String(armed === index));
                if (index < 9) {
                    button.append(keyTag(String(index + 1)));
                }
                button.append(make("span", "person-name", seat.name), make("span", "person-count", String(count)));
                button.addEventListener("click", () => arm(index));
                list.append(button);
            });
            const hostCount = game.found.filter((item) => item.by === -1).length;
            if (!team && hostCount) {
                const row = make("p", "person person-host");
                row.append(make("span", "person-name", "主持人"), make("span", "person-count", String(hostCount)));
                list.append(row);
            }
            box.dataset.team = team || "solo";
            box.replaceChildren(head, list);
        };
        column(els["col-left"], teams ? "red" : null);
        if (teams) {
            column(els["col-right"], "blue");
        }
        els["col-right"].hidden = !teams;
        document.body.dataset.mode = game.mode;
    }

    function arm(seat) {
        if (!game || Core.finished(game)) {
            return;
        }
        if (pending) {
            choose(seat);
            return;
        }
        armed = armed === seat ? null : seat;
        renderCols();
        renderButtons();
    }

    // 兩張圖越大越好：等比例縮放，取「舞台寬一半」與「舞台高」裡比較小的那個。
    function layoutPics() {
        if (!game) {
            return;
        }
        const fit = (box, gap, pics) => {
            const rect = box.getBoundingClientRect();
            const ratio = game.puzzle.width / game.puzzle.height;
            const stacked = getComputedStyle(box).flexDirection === "column";
            const frame = 6; // 外框 3px × 2（.pic 是 content-box）
            let w;
            if (stacked) {
                // 窄螢幕上下兩張，整頁捲動，只看寬度。
                w = rect.width - frame;
            } else {
                w = Math.min((rect.width - gap) / 2 - frame, (rect.height - frame) * ratio);
            }
            w = Math.max(80, Math.floor(w));
            pics.forEach((pic) => {
                pic.style.width = `${w}px`;
                pic.style.height = `${Math.floor(w / ratio)}px`;
            });
        };
        if (!els.game.hidden) {
            fit(els.pics, 18, [els["pic-a"], els["pic-b"]]);
        }
        if (!els.result.hidden) {
            fit(els["result-pics"], 18, [els["res-a"], els["res-b"]]);
        }
    }

    window.addEventListener("resize", layoutPics);

    // ---------- 點圖 ----------

    function pointFrom(event, box) {
        return Marks.toPoint(event, box, game.puzzle.width, game.puzzle.height);
    }

    function onPicClick(event) {
        if (!game || paused || Core.finished(game)) {
            return;
        }
        const point = pointFrom(event, event.currentTarget);
        if (!point) {
            return;
        }
        if (game.mode === "teams" && armed === null) {
            openWho(point, event.clientX, event.clientY);
            return;
        }
        const seat = armed === null ? -1 : armed;
        armed = null;
        apply(seat, point);
    }

    els["pic-a"].addEventListener("click", onPicClick);
    els["pic-b"].addEventListener("click", onPicClick);

    function openWho(point, clientX, clientY) {
        pending = point;
        els["who-list"].replaceChildren(...game.seats.map((seat, index) => {
            const button = make("button", `who who-${seat.team}`);
            button.type = "button";
            if (index < 9) {
                button.append(keyTag(String(index + 1)));
            }
            button.append(make("span", "", seat.name));
            button.addEventListener("click", () => choose(index));
            return button;
        }));
        const menu = els["who-menu"];
        menu.hidden = false;
        const rect = menu.getBoundingClientRect();
        const x = Math.min(Math.max(8, clientX + 14), window.innerWidth - rect.width - 8);
        const y = Math.min(Math.max(8, clientY - rect.height / 2), window.innerHeight - rect.height - 8);
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
        const first = menu.querySelector(".who");
        if (first) {
            first.focus();
        }
    }

    function closeWho() {
        pending = null;
        els["who-menu"].hidden = true;
    }

    function choose(seat) {
        const point = pending;
        closeWho();
        if (point && game && !Core.finished(game) && !paused) {
            apply(seat, point);
        }
    }

    els["who-cancel"].addEventListener("click", closeWho);

    // 套用一次點擊（主持人或手機）：命中畫圈、點錯紅叉扣秒、點到找過的地方提醒一下。
    function apply(seat, point) {
        const before = game;
        game = Core.click(game, seat, point);
        if (game === before || !game.last) {
            return;
        }
        const last = game.last;
        eventSeq += 1;
        events.push({ n: eventSeq, seat, result: last.result, x: last.x, y: last.y });
        events = events.slice(-EVENT_KEEP);
        if (last.result === "hit") {
            tone([660, 880], 0.12);
        } else if (last.result === "miss") {
            tone([220], 0.22);
            Marks.flashMiss(overlays.a, last.x, last.y);
            Marks.flashMiss(overlays.b, last.x, last.y);
            flashPenalty();
        } else if (last.result === "again") {
            toast("這裡已經找到了");
        }
        renderGame();
        if (Core.finished(game)) {
            finish();
            return;
        }
        sync();
    }

    let badgeTimer = 0;
    function flashPenalty() {
        if (!game.penalty) {
            return;
        }
        els["time-badge"].textContent = `−${game.penalty} 秒`;
        els["time-badge"].hidden = false;
        els["time-fill"].dataset.tone = "miss";
        clearTimeout(badgeTimer);
        badgeTimer = setTimeout(() => {
            els["time-badge"].hidden = true;
            els["time-fill"].dataset.tone = "";
        }, 1200);
    }

    function useHint() {
        if (!game || paused || Core.finished(game) || game.hintsLeft <= 0) {
            return;
        }
        const before = game.hints.length;
        game = Core.hint(game);
        if (game.hints.length === before) {
            return;
        }
        const hint = game.hints[game.hints.length - 1];
        Marks.flashHint(overlays.a, hint, HINT_STAY);
        Marks.flashHint(overlays.b, hint, HINT_STAY);
        tone([520, 620, 720], 0.08);
        renderButtons();
        sync();
    }

    function togglePause() {
        if (!game || Core.finished(game)) {
            return;
        }
        paused = !paused;
        closeWho();
        els.paused.hidden = !paused;
        lastTick = performance.now();
        renderButtons();
        if (!paused) {
            els.pause.focus();
        }
        sync();
    }

    // ---------- 結算 ----------

    function finish() {
        clearInterval(timer);
        clearTimeout(badgeTimer);
        els["time-badge"].hidden = true;
        els["time-fill"].dataset.tone = "";
        closeWho();
        paused = false;
        const stand = Core.standings(game);
        totals.rounds += 1;
        if (game.mode === "teams") {
            totals.red += game.scores.red;
            totals.blue += game.scores.blue;
        }
        tone(game.status === "cleared" ? [523, 659, 784, 1046] : [392, 330, 262], 0.14);
        renderResult(stand);
        show("result");
        layoutPics();
        sync();
    }

    function renderResult(stand) {
        const total = game.puzzle.diffs.length;
        const found = game.found.length;
        const cleared = game.status === "cleared";
        els["top-status"].textContent = `${cleared ? "全部找到" : "時間到"}・找到 ${found} / ${total}`;
        renderClock();
        if (game.mode === "teams") {
            const red = game.scores.red;
            const blue = game.scores.blue;
            els["result-title"].textContent = stand.winner === "tie" ? "平手！" : `${TEAM_NAME[stand.winner]}勝！`;
            els["result-title"].dataset.team = stand.winner;
            els["result-score"].replaceChildren(
                make("span", "score-red", `紅隊 ${red}`), make("span", "score-colon", "："), make("span", "score-blue", `${blue} 藍隊`),
                make("span", "score-sub", `找到 ${found}／${total} 處`)
            );
        } else {
            const used = Math.round(stand.timeUsed);
            els["result-title"].textContent = cleared ? "全部找到！" : found ? `找到 ${found} 處！` : "時間到！";
            els["result-title"].dataset.team = "solo";
            els["result-score"].replaceChildren(make("span", "score-solo", cleared ? `${total} 處全部找到，用了 ${used} 秒` : `找到 ${found}／${total} 處，還有 ${total - found} 處沒找到`));
        }
        const label = game.puzzle.title || "找碴";
        const a = Marks.build(els["res-a"], artFor(game.puzzle, "a"), game.puzzle.width, game.puzzle.height, `${label}（原圖）`);
        const b = Marks.build(els["res-b"], artFor(game.puzzle, "b"), game.puzzle.width, game.puzzle.height, `${label}（答案）`);
        const foundIds = new Set(game.found.map((item) => item.id));
        const items = foundItems().concat(game.puzzle.diffs.filter((d) => !foundIds.has(d.id)).map((d) => ({ x: d.x, y: d.y, r: d.r, tone: "answer", name: "沒找到", dashed: true })));
        Marks.drawMarks(a, items);
        Marks.drawMarks(b, items);
        const people = stand.players.map((p) => `${p.name} ${p.found}`);
        const host = game.found.filter((item) => item.by === -1).length;
        if (host) {
            people.push(`主持人 ${host}`);
        }
        els["result-people"].replaceChildren(make("strong", "", "個人紀錄"), ...people.map((text) => make("span", "", text)));
        if (game.mode === "teams" && totals.rounds > 1) {
            els["result-total"].textContent = `${totals.rounds} 題累計：紅隊 ${totals.red}・藍隊 ${totals.blue}`;
        } else {
            els["result-total"].textContent = totals.rounds > 1 ? `已經玩了 ${totals.rounds} 題` : "";
        }
    }

    function backToSetup() {
        clearInterval(timer);
        game = null;
        totals = null;
        round = 0;
        runId = Date.now().toString(36);
        closeWho();
        show("setup");
        els["top-status"].textContent = "設定完成";
        renderSetup();
        sync();
    }

    // ---------- 推狀態給手機 ----------

    let syncTimer = 0;
    function sync() {
        if (!link) {
            return;
        }
        clearTimeout(syncTimer);
        syncTimer = setTimeout(pushNow, 0);
    }

    function partySeats(list) {
        return list.map((seat) => ({ name: seat.name, team: seat.team ? TEAM_NAME[seat.team] : "" }));
    }

    function pushNow() {
        const view = document.body.dataset.view;
        if (view === "setup" || !game) {
            const clean = Core.normalize(settings);
            // 還在設定名單時，手機可以自己輸入名字加入（分隊時要選隊伍）。
            const join = view === "setup" ? joinRule(clean) : null;
            link.push({ phase: "setup", qid: "", accepting: false, once: false, seats: partySeats(Core.seatsFor(clean)), public: { mode: clean.mode, colors: Core.seatsFor(clean).map((s) => s.team) }, private: {}, join });
            return;
        }
        const pub = Core.publicView(game);
        pub.round = round;
        pub.events = events;
        pub.paused = paused;
        pub.colors = game.seats.map((s) => s.team);
        pub.names = game.found.map((item) => seatName(item.by));
        const priv = {};
        game.seats.forEach((seat, index) => {
            priv[String(index)] = Core.privateFor(game, index);
        });
        const playing = view === "game" && !Core.finished(game);
        link.push({
            phase: playing ? (paused ? "paused" : "playing") : "result",
            qid: `${runId}-${round}`,
            accepting: playing && !paused,
            once: false,
            seats: partySeats(game.seats),
            public: pub,
            private: priv
        });
    }

    function joinRule(clean) {
        if (clean.mode === "teams") {
            return { max: Core.MAX_TEAM * 2, teams: Object.keys(TEAM_NAME).map((id) => ({ id, name: TEAM_NAME[id] })) };
        }
        return { max: Core.MAX_PLAYERS };
    }

    // 手機自己輸入名字加入：自己玩時頂替沒人用的「玩家 N」，分隊時補進那一隊的空格或加在最後。
    function onPartyJoin(request) {
        if (document.body.dataset.view !== "setup") {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const clean = Core.normalize(settings);
        const teams = clean.mode === "teams";
        if (teams && !TEAM_NAME[request.team]) {
            return { error: "請選擇隊伍" };
        }
        const result = window.PartyHost.checkJoin(Core.cleanName(request.name), Core.seatsFor(clean).map((seat) => seat.name), joinRule(clean).max);
        if (result.error) {
            return result;
        }
        const kind = teams ? request.team : "players";
        const list = rosterList(kind);
        if (list.filter((name) => Core.cleanName(name)).length >= rosterMax(kind)) {
            return { error: teams ? `${TEAM_NAME[kind]}已滿（每隊最多 ${Core.MAX_TEAM} 人），請選另一隊` : `人數已滿（最多 ${Core.MAX_PLAYERS} 人）` };
        }
        const slot = teams ? list.findIndex((name) => !Core.cleanName(name)) : window.PartyHost.freeSlot(list, party);
        if (slot >= 0) {
            list[slot] = result.name;
        } else {
            list.push(result.name);
        }
        rosterChanged();
        toast(teams ? `${result.name} 用手機加入${TEAM_NAME[kind]}` : `${result.name} 用手機加入了`);
        return result;
    }

    function inputKey(item) {
        return item ? `${item.at}|${item.value && item.value.n}` : "";
    }

    function onParty() {
        if (document.body.dataset.view === "setup") {
            renderJoined();
            return;
        }
        if (!game || !party || !party.inputs || Core.finished(game) || paused || !party.game || party.game.qid !== `${runId}-${round}`) {
            return;
        }
        Object.entries(party.inputs).forEach(([seat, item]) => {
            const key = inputKey(item);
            if (handled[seat] === key) {
                return;
            }
            handled[seat] = key;
            const index = Number(seat);
            const point = Core.cleanInput(item.value, game.puzzle);
            if (point && game && !Core.finished(game) && index >= 0 && index < game.seats.length) {
                apply(index, point);
            }
        });
    }

    // ---------- 事件 ----------

    els.start.addEventListener("click", startGame);
    els.hint.addEventListener("click", useHint);
    els.pause.addEventListener("click", togglePause);
    els.resume.addEventListener("click", togglePause);
    els.sound.addEventListener("click", toggleSound);
    els.again.addEventListener("click", startGame);
    els["to-setup"].addEventListener("click", backToSetup);

    let quitPaused = false;
    function openQuit() {
        if (!game || Core.finished(game)) {
            return;
        }
        quitPaused = !paused;
        if (quitPaused) {
            togglePause();
        }
        els["quit-dialog"].returnValue = "";
        els["quit-dialog"].showModal();
    }

    els.quit.addEventListener("click", openQuit);
    els["quit-dialog"].addEventListener("close", () => {
        if (els["quit-dialog"].returnValue === "end" && game && !Core.finished(game)) {
            paused = false;
            els.paused.hidden = true;
            game = Core.giveUp(game);
            finish();
        } else if (quitPaused && paused) {
            togglePause();
        }
        quitPaused = false;
    });

    let keysPaused = false;
    function openKeys() {
        keysPaused = document.body.dataset.view === "game" && game && !paused && !Core.finished(game);
        if (keysPaused) {
            togglePause();
        }
        els["keys-dialog"].showModal();
    }
    els["keys-dialog"].addEventListener("close", () => {
        if (keysPaused && paused) {
            togglePause();
        }
        keysPaused = false;
    });
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        if (els["keys-dialog"].open) {
            if (event.key === "?") {
                event.preventDefault();
                els["keys-dialog"].close();
            }
            return;
        }
        if (els["quit-dialog"].open) {
            if ((event.code === "Enter" || event.code === "NumpadEnter" || event.code === "KeyQ") && !event.repeat) {
                event.preventDefault();
                els["quit-dialog"].close("end");
            }
            return;
        }
        const code = event.code;
        const view = document.body.dataset.view;
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a");
        const enter = code === "Enter" || code === "NumpadEnter";
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (inField) {
            return;
        }
        if (event.key === "?") {
            if (take()) {
                openKeys();
            }
            return;
        }
        if (code === "KeyM") {
            if (take()) {
                toggleSound();
            }
            return;
        }
        if (view === "setup") {
            if (enter && !onButton && take() && !els.start.disabled) {
                startGame();
            } else if (code === "KeyE" && take()) {
                els["bank-button"].click();
            }
            return;
        }
        if (view === "result") {
            if (code === "KeyR" || code === "KeyN" || (enter && !onButton)) {
                if (take()) {
                    startGame();
                }
            } else if ((code === "Escape" || code === "KeyS") && take()) {
                backToSetup();
            }
            return;
        }
        if (code === "Escape") {
            if (pending || armed !== null) {
                event.preventDefault();
                closeWho();
                armed = null;
                renderCols();
                renderButtons();
            }
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                openQuit();
            }
            return;
        }
        if (code === "KeyP") {
            if (take()) {
                togglePause();
            }
            return;
        }
        if (code === "KeyH") {
            if (take()) {
                useHint();
            }
            return;
        }
        let index = DIGITS.indexOf(code);
        if (index < 0) {
            index = NUMPAD.indexOf(code);
        }
        if (index >= 0 && game && index < game.seats.length && take() && !paused) {
            arm(index);
        }
    });

    // ---------- 題庫管理（HubBankLink，tools/party-banks/link.js） ----------

    // 「這題有問題」只給精緻題（assets/puzzles/index.js 的 id），程式產生的練習題不顯示。
    function renderFlag() {
        const puzzle = game && game.puzzle;
        const show = Boolean(window.HubBankLink && puzzle && puzzle.kind === "image" && puzzle.id);
        els["flag-button"].hidden = !show;
        if (show) {
            const label = `這題有問題：到題庫管理停用「${puzzle.title}」（新分頁）`;
            els["flag-button"].title = label;
            els["flag-button"].setAttribute("aria-label", label);
        }
    }

    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (!window.HubBankLink) {
            toast("讀不到題庫管理的連結（link.js）");
            return;
        }
        window.HubBankLink.open(GAME_ID, opts);
    }

    els["bank-button"].addEventListener("click", () => openBank());
    els["flag-button"].addEventListener("click", () => {
        if (game && game.puzzle && game.puzzle.kind === "image") {
            // 主持人要切到別的分頁，先暫停。
            if (!paused && !Core.finished(game)) {
                togglePause();
            }
            openBank({ item: game.puzzle.id });
        }
    });

    renderSound();
    renderSetup();
    show("setup");
    sync();

    // 測試用：讀目前狀態。
    window.SpotApp = {
        get game() { return game; },
        get settings() { return settings; },
        get library() { return library; },
        get party() { return party; },
        get paused() { return paused; },
        // 原圖座標 → 畫面座標（測試照答案點用）。
        screenPoint(side, x, y) {
            const pic = side === "b" ? els["pic-b"] : els["pic-a"];
            const box = (pic.querySelector(".pic-art") || pic).getBoundingClientRect();
            return { x: box.left + (x / game.puzzle.width) * box.width, y: box.top + (y / game.puzzle.height) * box.height };
        }
    };
})();
