/*
 * 一秒反應王：主畫面（設定、準備→出題→公布、現場動作扣心、結算）。
 * 規則與計分都在 core.js（ReflexCore）；手機連線用 party/client.js（PartyHost），手機畫面在 phone.js。
 */
(function () {
    "use strict";

    const Core = window.ReflexCore;
    const GAME_ID = "reflex-king";
    const STORE_KEY = "reflex_v1";
    // 手機作答時間：出題後最多等這麼久就公布（全部手機都送出時提早公布）。
    const ANSWER_WINDOW = 3000;
    // 起跑燈逐一亮起的間隔（毫秒）；亮完後再隨機等到出題。
    const LIGHT_STEP = 220;
    const PLAYER_COLORS = ["yellow", "cyan", "orange", "purple", "pink", "green"];
    const NEED_PARTY = "手機搶按要從聚會手機服務（8769）開";
    const STATUS_TEXT = { early: "太早按", wrong: "按錯", none: "沒按", held: "忍住了" };

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "setup", "game", "result", "mode-list", "count-list", "types-box", "type-list", "hearts-box", "heart-list", "simon-list",
        "player-list", "player-note", "add-player", "side-title", "phone-ready", "phone-off", "live-info", "qr-box", "qr-url",
        "joined-count", "party-launch", "party-message", "setup-problem", "start", "stage-tag", "lights",
        "board", "board-top", "board-main", "board-sub", "paused", "resume", "cards", "totals", "undo", "pause", "quit", "next",
        "result-tag", "result-sub", "podium", "others", "fastest", "again", "to-setup", "scores-open", "scores-dialog",
        "scores-body", "scores-col", "quit-dialog", "keys-dialog", "toast", "sound", "edit-bank", "report"
    ].forEach((id) => {
        els[id] = $(id);
    });

    // ---------- 設定與儲存 ----------

    function load() {
        let raw = null;
        try {
            raw = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (error) {
            raw = null;
        }
        return { settings: Core.normalize(raw), sound: !(raw && raw.sound === false) };
    }

    const saved = load();
    let settings = saved.settings;
    // 打包版（build_netlify.py 加上 data-standalone，D-150）：沒有聚會手機服務與題庫管理，只能玩「現場動作」。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    if (STANDALONE) {
        settings.mode = "live";
    }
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
            settings = Core.normalize(carry);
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

    // ---------- 共用小工具 ----------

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

    const coarse = () => matchMedia("(hover: none), (pointer: coarse)").matches;

    let toastTimer = 0;
    function toast(message) {
        els.toast.textContent = message;
        els.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            els.toast.hidden = true;
        }, 2600);
    }

    const seconds = (ms) => `${(ms / 1000).toFixed(3)} 秒`;
    const playerColor = (index) => PLAYER_COLORS[index % PLAYER_COLORS.length];

    function show(view) {
        document.body.dataset.view = view;
        els.setup.hidden = view !== "setup";
        els.game.hidden = view !== "game";
        els.result.hidden = view !== "result";
    }

    // ---------- 音效（Web Audio 短嗶聲） ----------

    let audio = null;
    function beep(freq, length) {
        if (!sound) {
            return;
        }
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.frequency.value = freq;
            osc.type = "square";
            gain.gain.setValueAtTime(0.08, audio.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + length);
            osc.connect(gain).connect(audio.destination);
            osc.start();
            osc.stop(audio.currentTime + length);
        } catch (error) {
            // 沒有音效也能玩。
        }
    }

    function renderSound() {
        els.sound.setAttribute("aria-pressed", String(sound));
        els.sound.querySelector("span").textContent = sound ? "音效" : "靜音";
        els.sound.classList.toggle("is-off", !sound);
    }

    function toggleSound() {
        sound = !sound;
        renderSound();
        save();
    }

    // ---------- 設定畫面 ----------

    function chip(label, pressed, onPick, role) {
        const button = make("button", "chip", label);
        button.dataset.key = `chip:${label}`;
        button.type = "button";
        button.setAttribute("role", role || "radio");
        button.setAttribute("aria-checked", String(pressed));
        button.addEventListener("click", onPick);
        return button;
    }

    function renderSetup() {
        const phone = settings.mode === "phone";
        els["mode-list"].replaceChildren(...Core.MODES.filter((mode) => !STANDALONE || mode.id === "live").map((mode) => chip(mode.name, settings.mode === mode.id, () => {
            settings.mode = mode.id;
            changed();
        })));
        els["count-list"].replaceChildren(...Core.QUESTIONS.map((count) => chip(String(count), settings.questions === count, () => {
            settings.questions = count;
            changed();
        })));
        els["types-box"].hidden = !phone;
        els["hearts-box"].hidden = phone;
        els["type-list"].replaceChildren(...Core.TYPES.map((type) => {
            const on = settings.types.includes(type.id);
            const button = make("button", "check");
            button.dataset.key = `type:${type.id}`;
            button.type = "button";
            button.setAttribute("role", "checkbox");
            button.setAttribute("aria-checked", String(on));
            button.append(make("span", "check-box"), make("span", "", type.name));
            button.querySelector(".check-box").append(icon("check"));
            button.addEventListener("click", () => {
                settings.types = on ? settings.types.filter((id) => id !== type.id) : Core.TYPES.map((t) => t.id).filter((id) => id === type.id || settings.types.includes(id));
                changed();
            });
            return button;
        }));
        const hearts = [];
        for (let n = Core.MIN_HEARTS; n <= Core.MAX_HEARTS; n += 1) {
            hearts.push(chip(`${n} 顆`, settings.hearts === n, () => {
                settings.hearts = n;
                changed();
            }));
        }
        els["heart-list"].replaceChildren(...hearts);
        const simon = make("button", "check");
        simon.dataset.key = "simon";
        simon.type = "button";
        simon.setAttribute("role", "checkbox");
        simon.setAttribute("aria-checked", String(settings.simon));
        simon.append(make("span", "check-box"), make("span", "", "老師說（約三成指令沒說＝不准動）"));
        simon.querySelector(".check-box").append(icon("check"));
        simon.addEventListener("click", () => {
            settings.simon = !settings.simon;
            changed();
        });
        els["simon-list"].replaceChildren(simon);
        $("rules-text").textContent = phone
            ? `每題第 1～4 名 ${Core.RANK_POINTS.join("／")} 分，之後 ${Core.LATE_POINTS} 分；按錯、太早按 0 分；紅燈或假綠燈按了 ${Core.RED_PENALTY} 分。題目規則會換，看清楚再按。`
            : `每人 ${settings.hearts} 顆心。指令出現後最慢或做錯的人扣一顆心${settings.simon ? "；沒有「老師說」卻動了也扣" : ""}，心沒了出局；剩一人或 ${settings.questions} 個指令做完就結束。`;
        renderPlayers();
        renderSide();
        renderProblem();
    }

    function renderPlayers(focusIndex) {
        const rows = settings.players.map((name, index) => {
            const row = make("div", "player-field");
            row.dataset.color = playerColor(index);
            const input = make("input", "player-name");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.autocomplete = "off";
            input.addEventListener("input", () => {
                settings.players[index] = input.value;
                renderJoined();
                renderProblem();
            });
            input.dataset.key = `player:${index}`;
            input.addEventListener("change", () => {
                const cleaned = Core.cleanPlayers(settings.players);
                if (JSON.stringify(cleaned) === JSON.stringify(settings.players)) {
                    // 名字沒被修正就不重畫，Tab 到下一格時焦點不會跑掉。
                    save();
                    renderSide();
                    sync();
                    return;
                }
                settings.players = cleaned;
                changed();
            });
            input.addEventListener("keydown", (event) => {
                if ((event.code === "Enter" || event.code === "NumpadEnter") && !event.isComposing) {
                    event.preventDefault();
                    input.blur();
                }
            });
            const remove = make("button", "player-remove");
            remove.type = "button";
            remove.setAttribute("aria-label", `移除${name}`);
            remove.append(icon("x"));
            remove.disabled = settings.players.length <= Core.MIN_PLAYERS;
            remove.addEventListener("click", () => {
                settings.players.splice(index, 1);
                changed();
            });
            // 手機搶按、在手機服務上才有：這個名字有沒有手機在用。
            const status = make("small", "player-status");
            status.hidden = !(served && settings.mode === "phone");
            row.append(input, status, remove);
            return row;
        });
        els["player-list"].replaceChildren(...rows);
        renderJoined();
        els["player-note"].textContent = `${settings.players.length} 人（${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS} 人）${settings.mode === "phone" ? "，名單就是手機座位" : ""}`;
        els["add-player"].disabled = settings.players.length >= Core.MAX_PLAYERS;
        if (focusIndex !== undefined) {
            const input = els["player-list"].querySelectorAll(".player-name")[focusIndex];
            if (input) {
                input.focus();
                input.select();
            }
        }
    }

    function problems() {
        const list = Core.validate({ ...settings, players: Core.cleanPlayers(settings.players) });
        if (settings.mode === "phone" && !served) {
            list.unshift(NEED_PARTY);
        }
        return list;
    }

    function renderProblem() {
        const list = problems();
        // 沒開手機服務的提示已經寫在右邊面板，不重複。
        els["setup-problem"].textContent = list.filter((item) => item !== NEED_PARTY).join("；");
        els.start.disabled = list.length > 0;
    }

    function renderSide() {
        const phone = settings.mode === "phone";
        els["side-title"].textContent = phone ? "手機搶按" : "現場動作";
        els["phone-ready"].hidden = !(phone && served);
        els["phone-off"].hidden = !(phone && !served);
        els["live-info"].hidden = phone;
        if (phone && served) {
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
        if (!served || settings.mode !== "phone") {
            return;
        }
        const joined = window.PartyHost.joined(party);
        let count = 0;
        els["player-list"].querySelectorAll(".player-field").forEach((row, index) => {
            const on = joined.has(Core.cleanName(settings.players[index] || ""));
            const status = row.querySelector(".player-status");
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
            count += on ? 1 : 0;
        });
        els["joined-count"].textContent = `${count}／${settings.players.length}`;
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的「玩家 N」，沒有就加在最後。
    function onPartyJoin(request) {
        if (document.body.dataset.view !== "setup") {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const players = Core.cleanPlayers(settings.players);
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
        settings.players = players;
        changed();
        toast(`${result.name} 用手機加入了`);
        return result;
    }

    function changed() {
        // 重畫設定時保留焦點在同一個選項上。
        const active = document.activeElement;
        const focusKey = active && active.dataset ? active.dataset.key : "";
        settings = Core.normalize({ ...settings, players: Core.cleanPlayers(settings.players) });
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

    els["add-player"].addEventListener("click", () => {
        if (settings.players.length >= Core.MAX_PLAYERS) {
            return;
        }
        settings.players = Core.cleanPlayers([...settings.players, ""]);
        save();
        renderSetup();
        sync();
        renderPlayers(settings.players.length - 1);
    });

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

    // ---------- 遊戲狀態 ----------

    let game = null;
    let task = null;
    let phase = "";          // ready、go、reveal
    let paused = false;
    let results = null;
    let history = [];        // 現場模式扣心前的狀態，給「復原」用
    let attempt = 0;
    let runId = "";
    let lit = 0;
    const timers = [];

    function clearTimers() {
        while (timers.length) {
            clearTimeout(timers.pop());
        }
    }

    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const isPhone = () => game && game.mode === "phone";
    const qidText = () => (task ? `${runId}-${task.qid}-${attempt}` : "");

    function startGame() {
        settings.players = Core.cleanPlayers(settings.players);
        if (problems().length) {
            renderSetup();
            return;
        }
        save();
        game = Core.createGame(settings);
        runId = Math.random().toString(36).slice(2, 7);
        show("game");
        nextRound();
    }

    function nextRound() {
        clearTimers();
        if (game.status === "finished" || Core.isOver(game)) {
            finish();
            return;
        }
        task = Core.nextTask(game);
        results = null;
        history = [];
        startReady();
    }

    function startReady() {
        clearTimers();
        paused = false;
        attempt += 1;
        phase = "ready";
        lit = 0;
        for (let i = 1; i <= 5; i += 1) {
            later(() => {
                lit = i;
                beep(440, 0.08);
                renderLights();
            }, Math.min(LIGHT_STEP, task.delay / 6) * i);
        }
        later(showGo, task.delay);
        render();
        sync();
    }

    function showGo() {
        clearTimers();
        phase = "go";
        lit = 5;
        beep(isPhone() && task.type === "go" && task.display.light === "red" ? 220 : 880, 0.18);
        if (isPhone()) {
            later(reveal, ANSWER_WINDOW);
        }
        render();
        sync();
    }

    function currentInputs() {
        if (!party || !party.inputs || !party.game || party.game.qid !== qidText()) {
            return [];
        }
        return Object.entries(party.inputs).map(([seat, item]) => {
            const value = item && item.value && typeof item.value === "object" ? item.value : {};
            return {
                seat: Number(seat),
                value: typeof value.value === "string" ? value.value : "",
                ms: Number.isFinite(value.ms) && value.ms >= 0 && value.ms < 60000 ? value.ms : null,
                early: value.early === true
            };
        });
    }

    function reveal() {
        if (phase !== "go" || !isPhone()) {
            return;
        }
        clearTimers();
        results = Core.scoreTask(task, currentInputs(), game.players.length);
        game = Core.applyScores(game, results, task);
        phase = "reveal";
        beep(660, 0.12);
        render();
        sync();
    }

    function next() {
        if (!game || paused) {
            return;
        }
        if (isPhone()) {
            if (phase === "go") {
                reveal();
            } else if (phase === "reveal") {
                nextRound();
            }
            return;
        }
        if (phase === "go") {
            if (game.status !== "finished") {
                game = Core.applyScores(game, [], task);
            }
            nextRound();
        }
    }

    function hit(index) {
        if (!game || isPhone() || phase !== "go" || paused || game.status === "finished") {
            return;
        }
        const player = game.players[index];
        if (!player || player.out) {
            return;
        }
        history.push(game);
        game = Core.loseHeart(game, index);
        beep(180, 0.15);
        const after = game.players[index];
        toast(after.out ? `${after.name} 出局！` : `${after.name} 扣一顆心`);
        render();
        sync();
    }

    function undo() {
        if (!history.length || phase !== "go") {
            return;
        }
        game = history.pop();
        render();
        sync();
    }

    function togglePause() {
        if (!game || els.game.hidden) {
            return;
        }
        if (paused) {
            paused = false;
            // 準備中或手機作答中暫停：這題重來一次（重新亮燈、清掉已送出的按鍵）。
            if (phase === "ready" || (phase === "go" && isPhone())) {
                startReady();
                return;
            }
            render();
            sync();
            return;
        }
        paused = true;
        if (phase === "ready" || (phase === "go" && isPhone())) {
            clearTimers();
        }
        render();
        sync();
    }

    function finish() {
        clearTimers();
        phase = "";
        paused = false;
        show("result");
        renderResult();
        sync();
    }

    // ---------- 遊戲畫面 ----------

    function renderLights() {
        [...els.lights.children].forEach((lamp, index) => lamp.classList.toggle("on", index < lit));
    }

    function stageTag() {
        if (!isPhone()) {
            return `現場動作・第 ${game.asked + 1} 個指令`;
        }
        const label = phase === "ready" ? "準備" : phase === "reveal" ? "公布結果" : Core.typeName(task.type);
        return `第 ${task.qid} 題／${game.questions}　${label}`;
    }

    function renderBoard() {
        const main = els["board-main"];
        let tone = "";
        let top = "";
        let sub = "";
        main.replaceChildren();
        main.className = "board-main";
        delete els.board.dataset.flash;
        delete els.board.dataset.rule;
        if (phase === "ready") {
            main.append(make("p", "big-word", "準備…"));
            sub = `隨機 ${(game.delayMin / 1000).toFixed(0)}～${(game.delayMax / 1000).toFixed(0)} 秒後跳出指令${isPhone() ? "，太早按算犯規" : ""}`;
        } else if (task.type === "live") {
            main.append(make("p", "big-word big-gold", `${Core.liveText(task.display)}！`));
            if (task.display.simon === undefined) {
                top = task.display.kind === "speak" ? "說出來" : "做動作";
                sub = "主持人點最慢或做錯的人扣一顆心";
            } else {
                top = "有「老師說」才做";
                sub = "沒有「老師說」就不准動；主持人點做錯或最慢的人扣心";
            }
            if (game.status === "finished") {
                sub = "只剩一位玩家，按「看結算」";
            }
        } else if (task.type === "go") {
            // 每種燈都寫「按！」，只能看顏色判斷。
            const light = task.display.light;
            tone = light;
            main.append(make("p", "big-word", "按！"));
            sub = "只有綠燈才按";
            if (task.display.flash && phase === "go") {
                els.board.dataset.flash = "1";
            }
            if (phase === "reveal") {
                sub = light === "green" ? "綠燈：越快越好" : `${Core.lightName(light)}：按了扣 ${-Core.RED_PENALTY} 分`;
            }
        } else if (task.type === "color") {
            const byColor = task.display.rule === "color";
            top = byColor ? "點出字的「顏色」" : "點出字的「意思」";
            const word = make("p", "big-word color-word", task.display.word);
            word.dataset.color = task.display.color;
            main.append(word);
            sub = phase === "reveal" ? `正確答案　${Core.colorWord(task.answer)}` : byColor ? "看顏色，不是看字" : "看字，不是看顏色";
            els.board.dataset.rule = task.display.rule;
        } else if (task.type === "arrow") {
            top = "按「相反」方向";
            const arrow = Core.ARROWS.find((item) => item.id === task.display.dir);
            main.append(make("p", "big-word big-arrow", arrow.mark));
            const answer = Core.ARROWS.find((item) => item.id === task.answer);
            sub = phase === "reveal" ? `正確答案　${answer.mark}` : "箭頭往哪，就按反過來";
        } else if (task.type === "odd") {
            top = "哪一格不一樣？";
            const grid = make("div", "odd-grid");
            task.display.cells.forEach((cell, index) => {
                const box = make("span", "odd-cell", cell);
                if (phase === "reveal" && String(index) === task.answer) {
                    box.classList.add("is-answer");
                }
                grid.append(box);
            });
            main.append(grid);
            sub = phase === "reveal" ? `正確答案　第 ${Number(task.answer) + 1} 格` : "九宮格裡找出不同的那一個";
        } else if (task.type === "count") {
            top = "有幾個點？";
            const field = make("div", "dot-field");
            task.display.dots.forEach((dot) => {
                const node = make("i", "dot-mark");
                node.style.left = `${dot.x}%`;
                node.style.top = `${dot.y}%`;
                field.append(node);
            });
            main.append(field);
            sub = phase === "reveal" ? `正確答案　${task.answer} 個` : `${Core.COUNT_MIN}～${Core.COUNT_MAX} 個，一眼數出來`;
        } else if (task.type === "math") {
            top = "這個算式對不對？";
            const { a, op, b, shown } = task.display;
            main.append(make("p", "big-word big-math", `${a} ${op} ${b} = ${shown}`));
            sub = phase === "reveal" ? `正確答案　${task.answer === "yes" ? "對" : "錯"}` : "對還是錯？";
        } else {
            const big = task.display.rule !== "small";
            top = big ? "點比較「大」的數字" : "點比較「小」的數字";
            main.classList.add("pair");
            ["left", "right"].forEach((side) => {
                const box = make("p", "big-number", String(task.display[side]));
                if (task.display.loud === side) {
                    box.classList.add("is-loud");
                }
                if (phase === "reveal" && task.answer === side) {
                    box.classList.add("is-answer");
                }
                main.append(box);
            });
            sub = phase === "reveal" ? `正確答案　${task.answer === "left" ? "左邊" : "右邊"} ${task.display[task.answer]}` : "左邊還是右邊？";
        }
        main.querySelectorAll(".big-word").forEach((node) => node.style.setProperty("--len", String(Math.max(2, [...node.textContent].length))));
        els.board.dataset.tone = phase === "ready" ? "" : tone;
        // 「這題有問題」只給現場指令（bank.js 來的）；手機題型是程式產生的，不顯示。
        els.report.hidden = !(task && task.type === "live" && task.bankId && phase !== "ready" && window.HubBankLink);
        els.board.dataset.phase = phase;
        els["board-top"].textContent = top;
        els["board-sub"].textContent = sub;
        els.paused.hidden = !paused;
    }

    function cardStatus(index) {
        const player = game.players[index];
        if (!isPhone()) {
            if (player.out) {
                return { text: "出局", tone: "out" };
            }
            return { hearts: player.hearts };
        }
        if (phase === "reveal" && results) {
            const item = results.find((r) => r.seat === index);
            if (item.status === "correct") {
                return { text: seconds(item.ms), rank: `第 ${item.rank} 名`, tone: "time" };
            }
            if (item.status === "wrong" && task.type === "go") {
                return { text: `${Core.lightName(task.display.light)}按了 ${item.points}`, tone: "bad" };
            }
            return { text: STATUS_TEXT[item.status], tone: item.status === "held" ? "good" : item.status === "none" ? "muted" : "bad" };
        }
        const seat = party && party.seats ? party.seats[index] : null;
        const input = currentInputs().find((item) => item.seat === index);
        if (input) {
            return input.early ? { text: "太早按", tone: "bad" } : { text: "✓ 已按", tone: "good" };
        }
        if (!seat || !seat.online) {
            return { text: "手機未連線", tone: "muted" };
        }
        return { text: "等待", tone: "muted" };
    }

    function renderCards() {
        const live = !isPhone();
        const canHit = live && phase === "go" && !paused && game.status !== "finished";
        const cards = game.players.map((player, index) => {
            const card = make(live ? "button" : "div", "card");
            card.dataset.color = playerColor(index);
            if (live) {
                card.type = "button";
                card.disabled = !canHit || player.out;
                card.setAttribute("aria-label", `${player.name}，剩 ${player.hearts} 顆心${canHit && !player.out ? "，點一下扣一顆心" : ""}`);
            }
            if (player.out) {
                card.classList.add("is-out");
            }
            const head = make("p", "card-head");
            head.append(make("span", "dot"), make("span", "card-name", player.name));
            const status = cardStatus(index);
            if (status.rank) {
                head.append(make("span", "card-rank", status.rank));
            } else if (live && index < 10 && canHit && !player.out && !coarse()) {
                head.append(make("kbd", "key", String((index + 1) % 10)));
            }
            const body = make("p", `card-body tone-${status.tone || "hearts"}`);
            if (status.hearts !== undefined) {
                body.append(make("span", "hearts", "♥".repeat(status.hearts)));
                const lost = game.hearts - status.hearts;
                if (lost > 0) {
                    body.append(make("span", "hearts lost", "♥".repeat(lost)));
                }
            } else {
                body.textContent = status.text;
            }
            card.append(head, body);
            if (live) {
                card.addEventListener("click", () => hit(index));
            }
            return card;
        });
        els.cards.replaceChildren(...cards);
        els.cards.dataset.count = String(cards.length);
    }

    function renderControls() {
        const live = !isPhone();
        let label = "下一題";
        if (live) {
            label = game.status === "finished" || game.asked + 1 >= game.questions ? "看結算" : "下一個指令";
        } else if (phase === "go") {
            label = "馬上公布";
        } else if (phase === "reveal" && game.status === "finished") {
            label = "看結算";
        }
        els.next.querySelector("span").textContent = label;
        els.next.disabled = paused || phase === "ready";
        els.pause.querySelector("span").textContent = paused ? "繼續" : "暫停";
        els.undo.hidden = !live;
        els.undo.disabled = !history.length || phase !== "go";
        if (isPhone() && phase === "reveal") {
            const rows = Core.standings(game);
            els.totals.hidden = false;
            els.totals.replaceChildren(make("strong", "", "總分"), ...rows.map((row) => make("span", "", `${row.name} ${row.score}`)));
        } else {
            els.totals.hidden = true;
        }
    }

    function render() {
        if (!game || els.game.hidden) {
            return;
        }
        els["stage-tag"].textContent = stageTag();
        renderLights();
        renderBoard();
        renderCards();
        renderControls();
    }

    // ---------- 結算 ----------

    function renderResult() {
        const rows = Core.standings(game);
        const live = game.mode === "live";
        els["result-tag"].textContent = live ? "現場動作結束" : `${game.asked} 題結束`;
        els["result-sub"].textContent = live ? `${game.asked} 個指令・最後留下的人贏` : `${game.asked} 題結束`;
        const valueOf = (row) => (live ? (row.out ? "出局" : `♥ ${row.hearts}`) : String(row.score));
        const top = rows.filter((row) => row.rank <= 3).slice(0, 3);
        // 頒獎台排法：第 2 名左、第 1 名中、第 3 名右。
        const order = [top[1], top[0], top[2]].filter(Boolean);
        els.podium.replaceChildren(...order.map((row) => {
            const step = make("div", "step");
            step.dataset.place = String(Math.min(row.rank, 3));
            const medal = make("span", "medal", String(row.rank));
            const block = make("div", "step-block");
            block.append(make("span", "step-name", row.name), make("span", "step-score", valueOf(row)));
            step.append(medal, block);
            return step;
        }));
        const rest = rows.slice(order.length);
        els.others.replaceChildren(...rest.map((row) => {
            const item = make("li");
            item.append(make("span", "o-rank", String(row.rank)), make("span", "o-name", row.name), make("span", "o-score", valueOf(row)));
            return item;
        }));
        els.others.parentElement.hidden = !rest.length;
        if (live) {
            const alive = rows.filter((row) => !row.out);
            els.fastest.textContent = alive.length === 1 ? `最後留下：${alive[0].name}` : `還沒出局：${alive.map((row) => row.name).join("、") || "無"}`;
        } else {
            const best = Core.fastest(game);
            els.fastest.textContent = best ? `最快一次：${game.players[best.seat].name} ${seconds(best.ms)}（第 ${best.qid} 題）` : "這局沒有人答對";
        }
    }

    function renderScores() {
        const rows = game ? Core.standings(game) : [];
        const live = game && game.mode === "live";
        els["scores-col"].textContent = live ? "剩幾顆心" : "總分";
        if (!rows.length) {
            const tr = make("tr");
            const td = make("td", "", "還沒開始玩");
            td.colSpan = 5;
            tr.append(td);
            els["scores-body"].replaceChildren(tr);
            return;
        }
        els["scores-body"].replaceChildren(...rows.map((row) => {
            const tr = make("tr");
            tr.append(
                make("td", "", String(row.rank)),
                make("td", "", row.name),
                make("td", "", live ? (row.out ? "出局" : `♥ ${row.hearts}`) : String(row.score)),
                make("td", "", live ? "—" : String(row.correct)),
                make("td", "", row.best === null ? "—" : seconds(row.best))
            );
            return tr;
        }));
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

    function pushNow() {
        const view = document.body.dataset.view;
        const names = view === "setup" || !game ? Core.cleanPlayers(settings.players) : game.players.map((p) => p.name);
        const state = { phase: "setup", qid: "", accepting: false, once: true, seats: names.map((name) => ({ name })), public: {} };
        // 還在設定名單時，手機可以自己輸入名字加入。
        state.join = view === "setup" ? { max: Core.MAX_PLAYERS } : null;
        if (view === "game" && game) {
            const pub = { mode: game.mode, total: game.questions, asked: game.asked };
            state.public = pub;
            if (game.mode === "live") {
                state.phase = "live";
                pub.text = phase === "go" ? Core.liveText(task.display) : "";
                pub.hearts = game.players.map((p) => p.hearts);
            } else if (paused) {
                state.phase = "paused";
                state.qid = qidText();
            } else {
                state.phase = phase;
                state.qid = qidText();
                pub.qid = task.qid;
                state.accepting = phase === "ready" || phase === "go";
                if (phase !== "ready") {
                    pub.task = Core.publicTask(task);
                }
                if (phase === "reveal") {
                    pub.results = results.map((r) => ({ seat: r.seat, status: r.status, ms: r.ms, rank: r.rank, points: r.points }));
                    pub.scores = game.players.map((p) => p.score);
                }
            }
        } else if (view === "result" && game) {
            state.phase = "result";
            state.qid = `${runId}-end`;
            state.public = {
                mode: game.mode,
                standings: Core.standings(game).map((row) => ({ seat: row.seat, rank: row.rank, score: row.score, hearts: row.hearts, out: row.out }))
            };
        }
        link.push(state);
    }

    function onParty() {
        if (document.body.dataset.view === "setup") {
            renderJoined();
            return;
        }
        if (!game || !isPhone() || els.game.hidden) {
            return;
        }
        if (phase === "go" && !paused && party && party.game && party.game.qid === qidText()) {
            // 在線的手機全部送出就提早公布。
            const online = party.seats.map((seat, index) => (seat.online ? index : -1)).filter((i) => i >= 0);
            if (online.length && online.every((i) => party.submitted.includes(i))) {
                reveal();
                return;
            }
        }
        if (phase === "ready" || phase === "go") {
            renderCards();
        }
    }

    // ---------- 事件 ----------

    els.start.addEventListener("click", startGame);
    els.next.addEventListener("click", next);
    els.pause.addEventListener("click", togglePause);
    els.resume.addEventListener("click", togglePause);
    els.undo.addEventListener("click", undo);
    els.sound.addEventListener("click", toggleSound);
    els.again.addEventListener("click", startGame);
    els["to-setup"].addEventListener("click", backToSetup);

    function backToSetup() {
        clearTimers();
        game = null;
        show("setup");
        renderSetup();
        sync();
    }

    let quitPaused = false;
    function openQuit() {
        quitPaused = !paused && (phase === "ready" || phase === "go");
        if (quitPaused) {
            togglePause();
        }
        els["quit-dialog"].returnValue = "";
        els["quit-dialog"].showModal();
    }

    els.quit.addEventListener("click", openQuit);
    els["quit-dialog"].addEventListener("close", () => {
        if (els["quit-dialog"].returnValue === "end") {
            finish();
        } else if (quitPaused && paused) {
            togglePause();
        }
        quitPaused = false;
    });

    function openScores() {
        renderScores();
        els["scores-dialog"].showModal();
    }
    els["scores-open"].addEventListener("click", openScores);

    let keysPaused = false;
    function openKeys() {
        keysPaused = document.body.dataset.view === "game" && !paused && (phase === "ready" || phase === "go");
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

    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "Numpad0"];

    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。
    // ---------- 題庫管理 ----------

    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, Object.assign({ table: "live" }, opts || {}));
        } else {
            toast("讀不到題庫管理的連結（../party-banks/link.js）");
        }
    }

    if (els["edit-bank"]) {
        els["edit-bank"].addEventListener("click", () => openBank());
    }
    els.report.addEventListener("click", () => {
        if (task && task.type === "live" && task.bankId) {
            openBank({ item: task.bankId });
        }
    });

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
        if (els["scores-dialog"].open) {
            if (event.code === "KeyT" && !event.repeat) {
                event.preventDefault();
                els["scores-dialog"].close();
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
        if (code === "KeyT") {
            if (take()) {
                openScores();
            }
            return;
        }
        if (view === "setup") {
            if (code === "KeyE" && settings.mode === "live") {
                if (take()) {
                    openBank();
                }
                return;
            }
            if (enter && !onButton && take() && !els.start.disabled) {
                startGame();
            }
            return;
        }
        if (view === "result") {
            if (code === "KeyR" || (enter && !onButton)) {
                if (take()) {
                    startGame();
                }
            } else if ((code === "Escape" || code === "KeyS") && take()) {
                backToSetup();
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
        if (code === "KeyN" || code === "ArrowRight" || (enter && !onButton)) {
            if (take()) {
                next();
            }
            return;
        }
        if (code === "KeyZ") {
            if (take()) {
                undo();
            }
            return;
        }
        let index = DIGITS.indexOf(code);
        if (index < 0) {
            index = NUMPAD.indexOf(code);
        }
        if (index >= 0 && take()) {
            hit(index);
        }
    });

    renderSound();
    renderSetup();
    show("setup");
    sync();

    // 測試用：讀目前狀態。
    window.ReflexApp = {
        get game() { return game; },
        get task() { return task; },
        get phase() { return phase; },
        get settings() { return settings; },
        get party() { return party; },
        goNow() {
            if (phase === "ready") {
                showGo();
            }
        }
    };
})();
