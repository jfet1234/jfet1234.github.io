/* 真心話大冒險：設定（玩家、尺度、抽人方式、開關、編輯題庫）、遊戲（選牌、翻牌、完成／換題／不敢做／下一位、這題有問題）、排行、舊版自訂題目匯入、localStorage。 */
(() => {
    "use strict";

    const Core = window.TruthCore;
    const STORAGE_KEY = "truth_dare_v1";
    // 進行中的一局：跳去懲罰輪盤再回來（或重新整理）時接著玩；只存在這個分頁（sessionStorage）。
    const GAME_KEY = "truth_dare_game_v1";
    const DOT_COLORS = 8;
    const LEVEL_NOTES = {
        family: "全家都能玩",
        friends: "小尷尬、小爆料",
        coworkers: "職場安全牌",
        party: "搞笑大膽"
    };
    const PICK_NAMES = { turn: "輪流", random: "隨機" };
    const GAME_ID = "truth-or-dare";
    const BANK_TABLE = "questions";
    const BANK_IDS = new Set(Core.QUESTIONS.map((item) => item.id));
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");

    const $ = (id) => document.getElementById(id);
    const el = {
        setup: $("setup"),
        play: $("play"),
        result: $("result"),
        playerNote: $("player-note"),
        playerList: $("player-list"),
        addPlayer: $("add-player"),
        levelList: $("level-list"),
        pickList: $("pick-list"),
        noDrink: $("no-drink"),
        penaltyLink: $("penalty-link"),
        poolInfo: $("pool-info"),
        bankOpen: $("bank-open"),
        start: $("start-button"),
        setupProblem: $("setup-problem"),
        roundPill: $("round-pill"),
        turnPill: $("turn-pill"),
        seats: $("seats"),
        stage: $("stage"),
        askTitle: $("ask-title"),
        cardTitle: $("card-title"),
        deckTruth: $("deck-truth"),
        deckDare: $("deck-dare"),
        cardWrap: $("card-wrap"),
        card: $("card"),
        cardTag: $("card-tag"),
        cardText: $("card-text"),
        cardLevel: $("card-level"),
        report: $("report-button"),
        done: $("done-button"),
        swap: $("swap-button"),
        swapLabel: $("swap-label"),
        refuse: $("refuse-button"),
        refuseLabel: $("refuse-label"),
        next: $("next-button"),
        end: $("end-button"),
        resultSub: $("result-sub"),
        ranking: $("ranking"),
        refuseTop: $("refuse-top"),
        again: $("again-button"),
        backSetup: $("back-setup"),
        legacy: $("legacy-dialog"),
        legacyAsk: $("legacy-ask"),
        legacyCount: $("legacy-count"),
        legacyNote: $("legacy-note"),
        legacyImport: $("legacy-import"),
        legacyLater: $("legacy-later"),
        legacyDelete: $("legacy-delete"),
        legacyConfirm: $("legacy-confirm"),
        legacyConfirmCount: $("legacy-confirm-count"),
        legacyCancel: $("legacy-cancel"),
        legacyConfirmDelete: $("legacy-confirm-delete"),
        legacyDone: $("legacy-done"),
        legacyDoneTitle: $("legacy-done-title"),
        legacyDoneText: $("legacy-done-text"),
        legacyErrors: $("legacy-errors"),
        legacyClose: $("legacy-close"),
        legacyReload: $("legacy-reload"),
        quit: $("quit-dialog"),
        keys: $("keys-dialog"),
        toast: $("toast")
    };
    if (STANDALONE) {
        el.penaltyLink.closest(".switch-row").hidden = true;
    }

    // 舊版的自訂題目（localStorage 的 custom 原樣）：匯入題庫或刪掉之前，存設定時一律原樣寫回，不能弄丟。
    let legacyRaw = null;
    let settings = load();
    let game = null;
    let toastTimer = 0;

    /* ---------- 存取 ---------- */

    function load() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
            legacyRaw = raw && typeof raw === "object" && raw.custom !== undefined ? raw.custom : null;
            return Core.normalize(raw);
        } catch (error) {
            return Core.createSettings();
        }
    }

    function save() {
        try {
            const data = legacyRaw === null ? settings : Object.assign({}, settings, { custom: legacyRaw });
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (error) {
            showToast("瀏覽器不允許存檔，設定只在這次有效");
        }
    }

    function update(patch) {
        settings = Core.normalize(Object.assign({}, settings, patch));
        save();
        renderSetup();
    }

    // 進行中的一局：每次變動都存，跳去懲罰輪盤前也一定存好。
    function saveGame() {
        try {
            if (game) {
                sessionStorage.setItem(GAME_KEY, JSON.stringify(game));
            } else {
                sessionStorage.removeItem(GAME_KEY);
            }
        } catch (error) {
            /* 存不了就只留在記憶體，這一頁照常玩。 */
        }
    }

    // 讀回存起來的一局；欄位不對就丟掉，回到設定畫面。
    function loadGame() {
        try {
            const raw = JSON.parse(sessionStorage.getItem(GAME_KEY));
            if (!raw || !Array.isArray(raw.players) || raw.players.length < Core.MIN_PLAYERS) {
                return null;
            }
            const total = raw.players.length;
            const okList = (list) => Array.isArray(list) && list.length === total && list.every((n) => Number.isInteger(n) && n >= 0);
            if (!okList(raw.scores) || !okList(raw.refusals) || !Number.isInteger(raw.current) || raw.current < 0 || raw.current >= total) {
                return null;
            }
            if (!Core.LEVELS.some((level) => level.id === raw.level) || !Core.PICKS.includes(raw.pick)) {
                return null;
            }
            const card = raw.card && typeof raw.card.text === "string" && Core.TYPES.some((type) => type.id === raw.card.type) ? raw.card : null;
            return Object.assign({}, raw, {
                card,
                used: Array.isArray(raw.used) ? raw.used.filter((id) => typeof id === "string") : [],
                swapped: Array.isArray(raw.swapped) ? raw.swapped.filter((n) => Number.isInteger(n)) : [],
                history: Array.isArray(raw.history) ? raw.history : [],
                round: Number.isInteger(raw.round) && raw.round > 0 ? raw.round : 1,
                turns: Number.isInteger(raw.turns) && raw.turns >= 0 ? raw.turns : 0
            });
        } catch (error) {
            return null;
        }
    }

    // 抽過的題目存回設定，下一局（或關掉再開）也不會重複。
    function keepUsed() {
        if (game) {
            settings = Object.assign({}, settings, { used: game.used.slice(-Core.MAX_USED) });
            save();
        }
    }

    /* ---------- 小工具 ---------- */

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

    function show(view) {
        document.body.dataset.view = view;
        el.setup.hidden = view !== "setup";
        el.play.hidden = view !== "play";
        el.result.hidden = view !== "result";
        window.scrollTo(0, 0);
    }

    /* ---------- 設定 ---------- */

    function renderPlayers() {
        const total = settings.players.length;
        el.playerNote.textContent = `${total} 人．${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS} 人，可新增、刪除、拖曳 ⠿ 排序`;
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
        // 超過 6 人分兩欄，12 個人也能一個畫面放完。
        el.playerList.classList.toggle("is-many", total > 6);
    }

    function renderOptions() {
        el.levelList.replaceChildren(...Core.LEVELS.map((level) => {
            const button = make("button", "level-option");
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(settings.level === level.id));
            button.tabIndex = settings.level === level.id ? 0 : -1;
            button.dataset.level = level.id;
            button.append(make("span", "radio-dot"), make("strong", "", level.name), make("small", "", LEVEL_NOTES[level.id]));
            return button;
        }));
        el.pickList.replaceChildren(...Core.PICKS.map((pick) => {
            const button = make("button", "segment");
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(settings.pick === pick));
            button.tabIndex = settings.pick === pick ? 0 : -1;
            button.dataset.pick = pick;
            button.append(make("span", "radio-dot"), make("span", "", PICK_NAMES[pick]));
            return button;
        }));
        el.noDrink.checked = settings.noDrink;
        el.penaltyLink.checked = settings.penaltyLink;
    }

    function renderPool() {
        const used = new Set(settings.used);
        const parts = Core.TYPES.map((type) => {
            const pool = Core.buildPool(settings.level, type.id, settings.noDrink);
            const fresh = pool.filter((item) => !used.has(item.id)).length;
            return `${type.name} ${pool.length} 題（沒出過 ${fresh}）`;
        });
        el.poolInfo.textContent = `${Core.levelName(settings.level)}題庫：${parts.join("、")}`;
    }

    function renderSetup() {
        renderPlayers();
        renderOptions();
        renderPool();
        const problems = Core.validate(settings);
        el.setupProblem.textContent = problems.join("；");
        el.start.disabled = problems.length > 0;
    }

    function setPlayers(players) {
        // 改名時暫時少於 2 人也先記住，開始按鈕會停用並提醒。
        settings = Object.assign({}, settings, { players: Core.cleanPlayers(players) });
        save();
        renderSetup();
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
            const before = players[index];
            players[index] = event.target.value;
            const cleaned = Core.cleanPlayers(players);
            if (cleaned.length < players.length && Core.cleanName(event.target.value)) {
                showToast(`已經有「${Core.cleanName(event.target.value)}」了，換個名字吧`);
                event.target.value = before;
                return;
            }
            setPlayers(cleaned);
        }
    });

    el.playerList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove]");
        if (button && settings.players.length > Core.MIN_PLAYERS) {
            setPlayers(settings.players.filter((_, index) => index !== Number(button.dataset.remove)));
            const focus = el.playerList.querySelector(".remove:not(:disabled)") || el.addPlayer;
            focus.focus();
        }
    });

    el.playerList.addEventListener("keydown", (event) => {
        const grip = event.target.closest("[data-grip]");
        if (grip && (event.code === "ArrowUp" || event.code === "ArrowDown")) {
            event.preventDefault();
            const from = Number(grip.dataset.grip);
            const to = from + (event.code === "ArrowUp" ? -1 : 1);
            movePlayer(from, to);
            const moved = el.playerList.querySelector(`[data-grip="${Math.max(0, Math.min(settings.players.length - 1, to))}"]`);
            if (moved) {
                moved.focus();
            }
        }
        if (event.target.matches(".player-name") && (event.code === "Enter" || event.code === "NumpadEnter") && !event.isComposing) {
            event.preventDefault();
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
        const rects = rows.map((item) => item.getBoundingClientRect());
        const startX = event.clientX;
        const startY = event.clientY;
        let target = from;
        row.classList.add("dragging");
        grip.setPointerCapture(event.pointerId);
        const move = (moveEvent) => {
            const dx = moveEvent.clientX - startX;
            const dy = moveEvent.clientY - startY;
            row.style.transform = `translate(${dx}px, ${dy}px)`;
            const cx = rects[from].left + rects[from].width / 2 + dx;
            const cy = rects[from].top + rects[from].height / 2 + dy;
            // 找離拖曳中心最近的一列（兩欄時也適用）。
            let best = from;
            let bestDistance = Infinity;
            rects.forEach((rect, index) => {
                const distance = Math.hypot(rect.left + rect.width / 2 - cx, rect.top + rect.height / 2 - cy);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    best = index;
                }
            });
            target = best;
            rows.forEach((item, index) => item.classList.toggle("drop-target", index === target && index !== from));
        };
        const finish = () => {
            grip.removeEventListener("pointermove", move);
            row.classList.remove("dragging");
            row.style.transform = "";
            rows.forEach((item) => item.classList.remove("drop-target"));
            movePlayer(from, target);
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", finish, { once: true });
        grip.addEventListener("pointercancel", finish, { once: true });
    });

    el.addPlayer.addEventListener("click", () => {
        let n = settings.players.length + 1;
        while (settings.players.includes(`玩家${n}`)) {
            n += 1;
        }
        setPlayers(settings.players.concat(`玩家${n}`));
        const inputs = el.playerList.querySelectorAll(".player-name");
        const last = inputs[inputs.length - 1];
        last.focus();
        last.select();
    });

    // 單選群組：點選，或用方向鍵在選項之間移動。
    function radioKeys(container, attr, apply) {
        container.addEventListener("click", (event) => {
            const button = event.target.closest(`[data-${attr}]`);
            if (button) {
                apply(button.dataset[attr]);
                const again = container.querySelector(`[data-${attr}="${button.dataset[attr]}"]`);
                if (again) {
                    again.focus();
                }
            }
        });
        container.addEventListener("keydown", (event) => {
            const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
            if (!(event.code in keys)) {
                return;
            }
            event.preventDefault();
            const buttons = Array.from(container.querySelectorAll(`[data-${attr}]`));
            const index = buttons.indexOf(document.activeElement);
            const next = buttons[(index + keys[event.code] + buttons.length) % buttons.length];
            apply(next.dataset[attr]);
            const again = container.querySelector(`[data-${attr}="${next.dataset[attr]}"]`);
            if (again) {
                again.focus();
            }
        });
    }

    radioKeys(el.levelList, "level", (level) => update({ level }));
    radioKeys(el.pickList, "pick", (pick) => update({ pick }));
    el.noDrink.addEventListener("change", () => update({ noDrink: el.noDrink.checked }));
    el.penaltyLink.addEventListener("change", () => update({ penaltyLink: el.penaltyLink.checked }));
    // 開關上按 Enter 也切換（不要誤觸開始）。
    [el.noDrink, el.penaltyLink].forEach((input) => input.addEventListener("keydown", (event) => {
        if (event.code === "Enter" || event.code === "NumpadEnter") {
            event.preventDefault();
            input.click();
        }
    }));

    /* ---------- 遊戲 ---------- */

    function startGame() {
        const problems = Core.validate(settings);
        if (problems.length) {
            el.setupProblem.textContent = problems.join("；");
            return;
        }
        game = Core.createGame(settings);
        saveGame();
        show("play");
        renderPlay();
        focusStage();
    }

    function currentName() {
        return game.players[game.current];
    }

    // 玩家名牌沿桌邊排一圈（從左側繞過上方到右側），避開下方按鈕。
    // 依橢圓弧長平均分配，名牌間距才一致（只用角度分會在斜邊擠在一起）。
    function seatPositions(total) {
        const many = total > 8;
        const from = many ? 170 : 162;
        const to = many ? 10 : 18;
        // 人多時改用較方的「超橢圓」，上緣比較平直、可以多排幾個名牌。
        const power = many ? 2 / 3.2 : 1;
        const curve = (value) => Math.sign(value) * Math.abs(value) ** power;
        const ellipse = (deg) => {
            const rad = (deg * Math.PI) / 180;
            return { x: 50 + 43 * curve(Math.cos(rad)), y: 45 - 36 * curve(Math.sin(rad)) };
        };
        // 以實際畫面寬高比計算弧長。
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        if (total === 1) {
            return [ellipse(90)];
        }
        const steps = 360;
        const points = [];
        const lengths = [0];
        for (let i = 0; i <= steps; i += 1) {
            points.push(ellipse(from - ((from - to) * i) / steps));
            if (i > 0) {
                const dx = (points[i].x - points[i - 1].x) * aspect;
                const dy = points[i].y - points[i - 1].y;
                lengths.push(lengths[i - 1] + Math.hypot(dx, dy));
            }
        }
        const totalLength = lengths[steps];
        return Array.from({ length: total }, (_, index) => {
            const goal = (totalLength * index) / (total - 1);
            const at = lengths.findIndex((value) => value >= goal - 1e-9);
            return points[at < 0 ? steps : at];
        });
    }

    function renderSeats() {
        const total = game.players.length;
        const spots = seatPositions(total);
        el.seats.classList.toggle("is-many", total > 8);
        el.seats.replaceChildren(...game.players.map((name, index) => {
            const item = make("li", "seat");
            const spot = spots[index];
            item.style.setProperty("--x", `${spot.x.toFixed(2)}%`);
            item.style.setProperty("--y", `${spot.y.toFixed(2)}%`);
            item.classList.toggle("is-current", index === game.current);
            if (index === game.current) {
                item.setAttribute("aria-current", "true");
            }
            item.append(dot(index), make("span", "seat-name", name), make("strong", "seat-score", String(game.scores[index])));
            item.setAttribute("aria-label", `${name} 完成 ${game.scores[index]} 次`);
            return item;
        }));
    }

    function renderPlay() {
        const name = currentName();
        const card = game.card;
        el.roundPill.textContent = `第 ${game.round} 回合`;
        el.turnPill.textContent = `輪到 ${name}`;
        renderSeats();
        el.stage.dataset.phase = card ? "card" : "choose";
        document.body.dataset.phase = card ? "card" : "choose";
        el.askTitle.textContent = `${name}，真心話還是大冒險？`;
        el.deckTruth.disabled = Boolean(card);
        el.deckDare.disabled = Boolean(card);
        el.deckTruth.setAttribute("aria-label", `抽真心話（${name}）`);
        el.deckDare.setAttribute("aria-label", `抽大冒險（${name}）`);
        el.cardWrap.hidden = !card;
        if (card) {
            const typeName = Core.typeName(card.type);
            el.cardTitle.textContent = `${name} 的${typeName}`;
            el.card.dataset.type = card.type;
            el.cardTag.textContent = typeName;
            el.cardText.textContent = card.text;
            el.cardText.classList.toggle("is-long", card.text.length > 22);
            // 尺度只顯示在題卡底部這一處。
            el.cardLevel.textContent = Core.levelName(card.level);
        }
        // 「這題有問題」只給題庫（bank.js）裡的題目；舊存檔裡的自訂題沒有題庫 id，不顯示。
        el.report.hidden = !(card && BANK_IDS.has(card.id) && window.HubBankLink);
        const canSwap = Core.canSwap(game);
        const swapUsed = game.swapped.includes(game.current);
        el.done.hidden = !card;
        el.swap.hidden = !card;
        el.refuse.hidden = !card;
        el.swap.disabled = !canSwap;
        el.swap.classList.toggle("is-used", swapUsed);
        el.swapLabel.replaceChildren(...(swapUsed ? ["已用過"] : ["換一題", make("span", "label-extra", "（每人每局 1 次）")]));
        el.swap.setAttribute("aria-label", swapUsed ? `換一題：${name} 這局已用過` : "換一題（每人每局 1 次）");
        el.refuseLabel.replaceChildren(...(penaltyOn(game) ? ["不敢做", make("span", "label-extra", "（去轉懲罰輪盤）")] : ["不敢做"]));
        el.next.textContent = "";
        el.next.append(document.createTextNode(card ? "下一位" : "略過，下一位"), keyHint("N"));
    }

    function keyHint(text) {
        return make("kbd", "key", text);
    }

    function focusStage() {
        const target = game && game.card ? el.done : el.deckTruth;
        if (target && !target.hidden && !target.disabled) {
            target.focus({ preventScroll: true });
        }
    }

    // 翻牌動畫：從選的那疊牌飛到中央再翻面。
    function flip(type) {
        el.card.classList.remove("flip-from-truth", "flip-from-dare", "flip-swap");
        void el.card.offsetWidth;
        el.card.classList.add(type);
    }

    function drawCard(type) {
        if (!game || game.card) {
            return;
        }
        const result = Core.draw(game, type);
        if (!result.card) {
            showToast("這個種類沒有題目了");
            return;
        }
        game = result.game;
        keepUsed();
        saveGame();
        renderPlay();
        flip(type === "truth" ? "flip-from-truth" : "flip-from-dare");
        if (result.recycled) {
            showToast("這個題庫都出過了，重新洗牌");
        }
        focusStage();
    }

    function advance(message) {
        game = Core.nextPlayer(game);
        saveGame();
        renderPlay();
        if (message) {
            showToast(message);
        }
        focusStage();
    }

    function completeCard() {
        if (!game || !game.card) {
            return;
        }
        const name = currentName();
        game = Core.complete(game);
        advance(`${name} 完成 +1`);
    }

    function swapCard() {
        if (!game || !game.card) {
            return;
        }
        const result = Core.swap(game);
        if (result.error === "used") {
            showToast(`${currentName()} 這局已經換過題目了`);
            return;
        }
        if (result.error === "empty") {
            showToast("沒有別的題目可以換");
            return;
        }
        game = result.game;
        keepUsed();
        saveGame();
        renderPlay();
        flip("flip-swap");
        focusStage();
    }

    function refuseCard() {
        if (!game || !game.card) {
            return;
        }
        const name = currentName();
        const link = penaltyOn(game);
        game = Core.nextPlayer(Core.refuse(game));
        // 先把這局存好，從懲罰輪盤按返回或回來時接著玩。
        keepUsed();
        saveGame();
        if (link) {
            location.href = penaltyUrl(name);
            return;
        }
        renderPlay();
        showToast(`${name} 不敢做`);
        focusStage();
    }

    // 打包版（data-standalone）是獨立網站，沒有懲罰輪盤可以跳過去：開關藏起來，「不敢做」只記下來。
    function penaltyOn(state) {
        return Boolean(state.penaltyLink) && !STANDALONE;
    }

    function penaltyUrl(who) {
        const reason = "不敢做";
        if (window.PenaltyCore && typeof window.PenaltyCore.handoffUrl === "function") {
            return window.PenaltyCore.handoffUrl(who, Core.FROM_NAME, reason);
        }
        return `../penalty-wheel/?who=${encodeURIComponent(who)}&from=${encodeURIComponent(Core.FROM_NAME)}&reason=${encodeURIComponent(reason)}`;
    }

    function skipPlayer() {
        if (!game) {
            return;
        }
        advance("");
    }

    el.start.addEventListener("click", startGame);
    el.deckTruth.addEventListener("click", () => drawCard("truth"));
    el.deckDare.addEventListener("click", () => drawCard("dare"));
    el.done.addEventListener("click", completeCard);
    el.swap.addEventListener("click", swapCard);
    el.refuse.addEventListener("click", refuseCard);
    el.next.addEventListener("click", skipPlayer);
    el.end.addEventListener("click", openQuit);

    function openQuit() {
        if (game && !el.quit.open) {
            el.quit.returnValue = "";
            el.quit.showModal();
        }
    }

    el.quit.addEventListener("close", () => {
        if (el.quit.returnValue === "end") {
            finishGame();
        } else {
            focusStage();
        }
    });

    /* ---------- 排行 ---------- */

    function finishGame() {
        if (!game) {
            return;
        }
        keepUsed();
        clearTimeout(toastTimer);
        el.toast.hidden = true;
        const finished = game;
        game = null;
        saveGame();
        renderResult(finished);
        show("result");
        el.again.focus({ preventScroll: true });
    }

    function renderResult(done) {
        const stats = Core.stats(done);
        el.resultSub.textContent = `${Core.levelName(done.level)}．共 ${stats.rounds} 回合．完成 ${stats.done} 題、換題 ${stats.swapped} 次、不敢做 ${stats.refused} 次`;
        const list = Core.ranking(done);
        el.ranking.replaceChildren(...list.map((item) => {
            const row = make("li", "rank-row");
            row.classList.toggle("is-first", item.rank === 1 && item.done > 0);
            const rank = make("span", "rank-no", String(item.rank));
            const crown = make("span", "rank-crown");
            if (item.rank === 1 && item.done > 0) {
                crown.append(icon("crown"));
                crown.setAttribute("aria-label", "第一名");
            }
            const name = make("span", "rank-name", item.name);
            const refused = make("span", "rank-refused", item.refused ? `不敢做 ${item.refused}` : "");
            const score = make("strong", "rank-score", String(item.done));
            const unit = make("span", "rank-unit", "完成");
            row.append(rank, crown, dot(item.player), name, refused, score, unit);
            return row;
        }));
        const most = Math.max(0, ...done.refusals);
        if (most > 0) {
            const names = done.players.filter((_, index) => done.refusals[index] === most);
            el.refuseTop.textContent = `${names.join("、")}　${most} 次`;
        } else {
            el.refuseTop.textContent = "沒有人不敢做，全員勇者";
        }
    }

    el.again.addEventListener("click", startGame);
    el.backSetup.addEventListener("click", () => {
        renderSetup();
        show("setup");
        el.start.focus({ preventScroll: true });
    });

    /* ---------- 題庫管理 ---------- */

    function openBank() {
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, { table: BANK_TABLE });
        } else {
            showToast("讀不到題庫管理的連結，請重新整理");
        }
    }

    function reportCard() {
        if (!game || !game.card || !BANK_IDS.has(game.card.id)) {
            return;
        }
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, { table: BANK_TABLE, item: game.card.id });
            showToast("已在新分頁打開這一題；改完存檔後重新整理這一頁");
        } else {
            showToast("讀不到題庫管理的連結，請重新整理");
        }
    }

    // 打包版拿掉了編輯題庫的按鈕（data-hub-link），也不載 link.js。
    if (el.bankOpen) {
        el.bankOpen.addEventListener("click", openBank);
    }
    el.report.addEventListener("click", reportCard);

    /* ---------- 舊版自訂題目：匯入題庫 ---------- */

    function legacyItems() {
        return Core.legacyCustom({ custom: legacyRaw }).items;
    }

    // 只留下還沒處理的舊題目（原字串原樣）；都處理完就從存檔拿掉 custom。
    function keepLegacy(items) {
        if (!items.length) {
            legacyRaw = null;
        } else {
            legacyRaw = { truth: [], dare: [] };
            items.forEach((item) => legacyRaw[item.type].push(item.original));
        }
        save();
    }

    function legacyStep(step) {
        el.legacyAsk.hidden = step !== "ask";
        el.legacyConfirm.hidden = step !== "confirm";
        el.legacyDone.hidden = step !== "done";
    }

    function openLegacy() {
        // 打包版沒有題庫管理可以匯入：舊資料留著，不問。
        if (!window.HubBankLink) {
            return;
        }
        const items = legacyItems();
        if (!items.length) {
            // 舊欄位在但沒有可用的題目：直接清掉。
            if (legacyRaw !== null) {
                keepLegacy([]);
            }
            return;
        }
        el.legacyCount.textContent = String(items.length);
        el.legacyNote.hidden = true;
        el.legacyNote.textContent = "";
        legacyStep("ask");
        el.legacy.showModal();
        el.legacyImport.focus();
    }

    function legacyBusy(busy) {
        [el.legacyImport, el.legacyLater, el.legacyDelete].forEach((button) => {
            button.disabled = busy;
        });
        el.legacyImport.textContent = busy ? "匯入中…" : "匯入";
    }

    function showLegacyDone(title, text, errors, reload) {
        el.legacyDoneTitle.textContent = title;
        el.legacyDoneText.textContent = text;
        el.legacyErrors.replaceChildren(...errors.map((entry) => make("li", "", `「${entry.text}」：${entry.message}`)));
        el.legacyErrors.hidden = !errors.length;
        el.legacyReload.hidden = !reload;
        el.legacyClose.hidden = reload;
        legacyStep("done");
        (reload ? el.legacyReload : el.legacyClose).focus();
    }

    async function importLegacy() {
        const items = legacyItems();
        if (!items.length || !window.HubBankLink) {
            el.legacyNote.textContent = "讀不到題庫管理的連結，請重新整理。舊的自訂題目先保留。";
            el.legacyNote.hidden = false;
            return;
        }
        legacyBusy(true);
        let result;
        try {
            result = await window.HubBankLink.importCustom(GAME_ID, BANK_TABLE, items.map((item) => item.record));
        } catch (error) {
            result = { ok: false, error: error.message || String(error) };
        }
        legacyBusy(false);
        if (!result.ok) {
            el.legacyNote.textContent = `沒有匯入：${result.error}`;
            el.legacyNote.hidden = false;
            el.legacyImport.focus();
            return;
        }
        // 沒通過檢查的留在舊資料（下次開啟再問），其餘從存檔拿掉。
        const errors = Array.isArray(result.errors) ? result.errors : [];
        const failed = errors.map((entry) => items[entry.index]).filter(Boolean);
        keepLegacy(failed);
        const summary = `已加入 ${result.added} 題${result.skipped ? `（${result.skipped} 題原本就有）` : ""}。`;
        const list = errors.map((entry) => ({ text: items[entry.index] ? items[entry.index].original.trim() : "", message: entry.message }));
        const text = failed.length
            ? `${summary}下面 ${failed.length} 題沒有通過題庫檢查，先留著，下次打開這一頁會再問；也可以到題庫管理自己新增。`
            : `${summary}重新整理這一頁就會用新題庫。`;
        showLegacyDone(result.added ? "匯入完成" : "沒有新加的題目", text, list, result.added > 0);
    }

    el.legacyImport.addEventListener("click", importLegacy);
    el.legacyLater.addEventListener("click", () => el.legacy.close());
    el.legacyDelete.addEventListener("click", () => {
        el.legacyConfirmCount.textContent = String(legacyItems().length);
        legacyStep("confirm");
        el.legacyCancel.focus();
    });
    el.legacyCancel.addEventListener("click", () => {
        legacyStep("ask");
        el.legacyDelete.focus();
    });
    el.legacyConfirmDelete.addEventListener("click", () => {
        keepLegacy([]);
        el.legacy.close();
        showToast("舊的自訂題目已刪掉");
    });
    el.legacyClose.addEventListener("click", () => el.legacy.close());
    el.legacyReload.addEventListener("click", () => location.reload());
    // 匯入中不能用 Esc 關掉。
    el.legacy.addEventListener("cancel", (event) => {
        if (el.legacyImport.disabled) {
            event.preventDefault();
        }
    });
    el.legacy.addEventListener("close", () => {
        if (document.body.dataset.view === "play") {
            focusStage();
        } else {
            el.start.focus({ preventScroll: true });
        }
    });

    /* ---------- 快速鍵 ---------- */
    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。

    function openKeys() {
        if (!el.keys.open) {
            el.keys.showModal();
        }
    }

    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (el.keys.open) {
            if (event.key === "?" || code === "Slash") {
                if (take()) {
                    el.keys.close();
                }
            }
            return;
        }
        if (el.quit.open) {
            if ((code === "Enter" || code === "NumpadEnter" || code === "KeyQ") && take()) {
                el.quit.close("end");
            }
            return;
        }
        if (el.legacy.open) {
            return;
        }
        const target = event.target;
        const inField = target.matches && target.matches("input[type=text], textarea, select");
        const onButton = target.closest && target.closest("button, a, input");
        const enter = code === "Enter" || code === "NumpadEnter";
        if ((event.key === "?" || (code === "Slash" && event.shiftKey)) && !inField) {
            if (take()) {
                openKeys();
            }
            return;
        }
        if (inField) {
            return;
        }
        const view = document.body.dataset.view;
        if (view === "setup") {
            if (enter && !onButton && !el.start.disabled && take()) {
                startGame();
            } else if (code === "KeyE" && window.HubBankLink && take()) {
                openBank();
            }
            return;
        }
        if (view === "result") {
            if ((code === "KeyR" || (enter && !onButton)) && take()) {
                el.again.click();
            } else if ((code === "Escape" || code === "KeyS") && take()) {
                el.backSetup.click();
            }
            return;
        }
        if (view !== "play" || !game) {
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                openQuit();
            }
            return;
        }
        if (code === "KeyN") {
            if (take()) {
                skipPlayer();
            }
            return;
        }
        if (!game.card) {
            if ((code === "KeyT" || code === "ArrowLeft") && take()) {
                drawCard("truth");
            } else if ((code === "KeyD" || code === "ArrowRight") && take()) {
                drawCard("dare");
            }
            return;
        }
        if (enter && (!onButton || target === el.done) && take()) {
            completeCard();
        } else if (code === "KeyS" && take()) {
            swapCard();
        } else if (code === "KeyX" && take()) {
            refuseCard();
        }
    });

    /* ---------- 開始 ---------- */

    // 從懲罰輪盤按返回時，頁面可能是從快取還原的；重新讀存好的一局。
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) {
            resume();
        }
    });

    function resume() {
        const saved = loadGame();
        if (saved) {
            game = saved;
            settings = load();
            show("play");
            renderPlay();
            focusStage();
            return true;
        }
        return false;
    }

    renderSetup();
    if (resume()) {
        showToast(`接著玩：輪到 ${currentName()}`);
    } else {
        show("setup");
    }
    // 舊版自訂題目還在：問一次要不要匯入題庫（「先不要」就等下次開這一頁再問）。
    openLegacy();
})();
