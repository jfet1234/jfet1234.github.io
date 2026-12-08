/*
 * 國王遊戲主畫面：設定、編輯題庫、抽國王動畫、下指令（這題有問題）、電腦按住看號碼、揭曉、手機連線（聚會手機服務）、舊版自訂指令匯入題庫。
 * 規則與題庫在 core.js（KingCore）；這裡只管畫面、儲存與連線。
 */
(() => {
    "use strict";

    const Core = window.KingCore;
    const STORE_KEY = "king_game_v1";
    const GAME_ID = "king-game";
    const DRAW_MS = 1700;
    const BANK_TABLE = "commands";
    // 打包版（build_netlify.py 加上 data-standalone，D-150）：沒有題庫管理與聚會手機服務。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const BANK_IDS = new Set(Core.COMMANDS.map((item) => item.id));
    const $ = (id) => document.getElementById(id);

    const el = {};
    [
        "setup", "play", "player-list", "player-count", "add-player", "level-list", "no-drink", "avoid-repeat",
        "bank-open", "pool-info", "setup-qr", "phone-status", "phone-url", "phone-start",
        "phone-message", "setup-problem", "start-button", "round-label", "king-label", "king-name", "shaker",
        "pop-face", "shaker-status", "play-phone", "play-qr", "play-phone-text", "command-text", "command-hint", "report-button",
        "lots-title", "lots", "end-button", "draw-button", "draw-label", "reveal-button", "next-button",
        "peek-dialog", "peek-title", "peek-number", "peek-hold", "quit-dialog", "keys-dialog", "toast",
        "legacy-dialog", "legacy-ask", "legacy-count", "legacy-note", "legacy-import", "legacy-later", "legacy-delete",
        "legacy-confirm", "legacy-confirm-count", "legacy-cancel", "legacy-confirm-delete", "legacy-done",
        "legacy-done-title", "legacy-done-text", "legacy-errors", "legacy-close", "legacy-reload"
    ].forEach((id) => {
        el[id] = $(id);
    });

    // ---------- 設定與儲存 ----------

    function served() {
        // 由聚會手機服務提供的主畫面（正式 8769；自動測試會另開連接埠，所以也看路徑）。
        return Boolean(window.PartyHost) && (PartyHost.served() || location.pathname.startsWith(`/${GAME_ID}/`));
    }

    // 舊版的自訂指令（localStorage 的 custom 原樣）：匯入題庫或刪掉之前，存設定時一律原樣寫回，不能弄丟。
    let legacyRaw = null;

    function load() {
        let stored = null;
        try {
            stored = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
        } catch (error) {
            stored = null;
        }
        legacyRaw = stored && typeof stored === "object" && stored.custom !== undefined ? stored.custom : null;
        const carry = served() ? PartyHost.takeCarry() : null;
        if (carry) {
            return Core.normalize(carry);
        }
        return Core.normalize(stored);
    }

    let settings = load();
    // 聚會手機服務最近一次的狀態（名單標「已加入」也要用，所以放在最前面）。
    let partyState = null;
    // 編輯中的名單保留原樣（可能有空白或重複），開始時才整理。
    let draft = settings.players.slice();

    function save() {
        try {
            const data = { ...settings, players: draft };
            if (legacyRaw !== null) {
                data.custom = legacyRaw;
            }
            localStorage.setItem(STORE_KEY, JSON.stringify(data));
        } catch (error) {
            // 無痕模式存不了，只是下次要重設。
        }
    }
    save();

    // ---------- 遊戲狀態（只放記憶體） ----------

    let game = null;
    let phase = "setup"; // setup｜drawing｜command｜reveal
    let seen = new Set();
    let drawTimer = 0;
    let lastPhoneDraw = 0;
    let peekSeat = -1;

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

    let toastTimer = 0;
    function toast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2800);
    }

    function show(view) {
        document.body.dataset.view = view;
        el.setup.hidden = view !== "setup";
        el.play.hidden = view !== "play";
    }

    // ---------- 設定畫面 ----------

    function renderPlayers() {
        const rows = draft.map((name, index) => {
            const row = make("li", "player-row");
            const number = make("span", "player-index", String(index + 1));
            const input = make("input", "player-input");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.autocomplete = "off";
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.addEventListener("input", () => {
                draft[index] = input.value;
                save();
                renderJoined();
                renderSetupStatus();
            });
            const remove = make("button", "icon-button");
            remove.type = "button";
            remove.setAttribute("aria-label", `移除 ${name || `第 ${index + 1} 位`}`);
            remove.innerHTML = '<svg class="icon"><use href="#i-x"/></svg>';
            remove.disabled = draft.length <= Core.MIN_PLAYERS;
            remove.addEventListener("click", () => {
                draft.splice(index, 1);
                save();
                renderPlayers();
            });
            // 手機服務上才有：這個名字有沒有手機在用。
            const status = make("small", "player-status");
            status.hidden = !served();
            row.append(number, input, status, remove);
            return row;
        });
        el["player-list"].replaceChildren(...rows);
        el["player-list"].classList.toggle("is-many", draft.length > 8);
        el["add-player"].disabled = draft.length >= Core.MAX_PLAYERS;
        renderJoined();
        renderSetupStatus();
    }

    function renderJoined() {
        if (!served()) {
            return;
        }
        const joined = PartyHost.joined(partyState);
        el["player-list"].querySelectorAll(".player-row").forEach((row, index) => {
            const on = joined.has(Core.cleanName(draft[index] || ""));
            const status = row.querySelector(".player-status");
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
        });
    }

    function renderOptions() {
        const buttons = Core.LEVELS.map((level) => {
            const button = make("button", "segment", level.name);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(settings.level === level.id));
            button.addEventListener("click", () => {
                settings.level = level.id;
                save();
                renderOptions();
            });
            return button;
        });
        el["level-list"].replaceChildren(...buttons);
        const family = settings.level === "family";
        el["no-drink"].checked = family || settings.noDrink;
        el["no-drink"].disabled = family;
        el["no-drink"].closest("label").title = family ? "家庭尺度本來就沒有喝酒指令" : "";
        el["avoid-repeat"].checked = settings.avoidRepeatKing;
        const pool = Core.buildPool(settings).length;
        el["pool-info"].textContent = `${Core.levelName(settings.level)}尺度可以抽 ${pool} 個指令。出過的指令全部抽完才會重複。`;
    }

    function renderSetupStatus() {
        const problems = Core.validate({ players: draft });
        el["player-count"].textContent = `${draft.length} 人（${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS} 人）`;
        el["setup-problem"].textContent = problems.join("；");
        el["start-button"].disabled = problems.length > 0;
        pushParty();
    }

    el["add-player"].addEventListener("click", () => {
        if (draft.length >= Core.MAX_PLAYERS) {
            return;
        }
        draft.push("");
        save();
        renderPlayers();
        const inputs = el["player-list"].querySelectorAll("input");
        inputs[inputs.length - 1].focus();
    });

    el["no-drink"].addEventListener("change", () => {
        settings.noDrink = el["no-drink"].checked;
        save();
        renderOptions();
    });

    el["avoid-repeat"].addEventListener("change", () => {
        settings.avoidRepeatKing = el["avoid-repeat"].checked;
        save();
    });

    // ---------- 題庫管理 ----------

    function openBank() {
        if (STANDALONE) {
            return;
        }
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, { table: BANK_TABLE });
        } else {
            toast("讀不到題庫管理的連結，請重新整理");
        }
    }

    function reportCommand() {
        const id = game && game.command ? game.command.id : null;
        if (!id || !BANK_IDS.has(id)) {
            return;
        }
        if (window.HubBankLink) {
            window.HubBankLink.open(GAME_ID, { table: BANK_TABLE, item: id });
            toast("已在新分頁打開這個指令；改完存檔後重新整理這一頁");
        } else {
            toast("讀不到題庫管理的連結，請重新整理");
        }
    }

    if (el["bank-open"]) {
        el["bank-open"].addEventListener("click", openBank);
    }
    el["report-button"].addEventListener("click", reportCommand);

    // ---------- 開始、回合 ----------

    function startGame() {
        if (Core.validate({ players: draft }).length) {
            return;
        }
        draft = Core.cleanPlayers(draft);
        settings.players = draft.slice();
        save();
        game = null;
        show("play");
        startRound();
    }

    function startRound() {
        clearTimeout(drawTimer);
        game = game ? Core.nextRound(game, settings) : Core.deal(settings.players, settings, []);
        phase = "drawing";
        seen = new Set();
        lastPhoneDraw = Date.now() / 1000;
        render();
        pushParty();
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        drawTimer = setTimeout(() => {
            phase = "command";
            markOnlineSeen();
            render();
            pushParty();
        }, reduce ? 300 : DRAW_MS);
    }

    function drawCommand() {
        if (phase !== "command") {
            return;
        }
        const result = Core.drawCommand(game, settings);
        if (!result.id) {
            toast("沒有可以抽的指令：請換尺度、取消「不含喝酒」或到題庫管理加指令");
            return;
        }
        settings.used = result.used;
        save();
        game = Core.setCommand(game, result);
        if (result.recycled) {
            toast("這個尺度的指令都出過了，重新洗牌");
        }
        render();
        pushParty();
    }

    function revealRound() {
        if (phase !== "command") {
            return;
        }
        phase = "reveal";
        render();
        pushParty();
    }

    function nextRound() {
        if (phase !== "command" && phase !== "reveal") {
            return;
        }
        startRound();
    }

    function endGame() {
        clearTimeout(drawTimer);
        game = null;
        phase = "setup";
        show("setup");
        renderPlayers();
        renderOptions();
        renderPhone();
        pushParty();
    }

    // ---------- 遊戲畫面 ----------

    function render() {
        if (!game) {
            return;
        }
        const king = game.players[game.king];
        document.body.dataset.phase = phase;
        el["round-label"].textContent = `第 ${game.round} 回合${phase === "reveal" ? "・揭曉" : ""}`;
        const drawing = phase === "drawing";
        el["king-label"].textContent = drawing ? "抽國王" : "今日國王";
        el["king-name"].textContent = drawing ? "" : king;
        el.shaker.classList.toggle("is-shaking", drawing);
        el["pop-face"].textContent = drawing ? "？" : "王";
        el["shaker-status"].textContent = drawing ? "籤筒搖動中…" : `${king} 抽到國王籤！`;

        const command = game.command;
        let text = "";
        let hint = "";
        if (drawing) {
            text = "等待國王…";
            hint = "抽到國王後才可以下指令";
        } else if (phase === "command") {
            text = command ? command.text : "國王請下指令";
            hint = command ? "國王不知道誰是幾號，指令只能叫號碼" : "可以自己口頭說（只能叫號碼），或按「抽指令」由系統出題";
        } else {
            text = command ? command.text : "國王口頭下的指令";
            hint = command ? "被點到的號碼發亮了" : "看看被叫到的號碼是誰";
        }
        el["command-text"].textContent = text;
        el["command-text"].classList.toggle("is-waiting", !command);
        el["command-text"].classList.toggle("is-long", text.length > 22);
        el["command-hint"].textContent = hint;
        // 「這題有問題」只給題庫（bank.js）裡抽出來的指令；國王口頭說的沒有。
        el["report-button"].hidden = STANDALONE || !(command && command.id && BANK_IDS.has(command.id));

        el["draw-label"].textContent = command ? "換指令" : "抽指令";
        el["draw-button"].disabled = phase !== "command";
        el["reveal-button"].disabled = phase !== "command";
        el["next-button"].disabled = drawing;
        renderLots();
        renderPhone();
    }

    function lotFace(content, called) {
        const lot = make("span", `lot${called ? " is-called" : ""}`);
        lot.append(make("span", "lot-face", content));
        return lot;
    }

    function renderLots() {
        if (!game) {
            return;
        }
        const items = [];
        if (phase === "reveal") {
            const called = game.command ? game.command.numbers : [];
            el["lots-title"].textContent = "揭曉：每個號碼是誰";
            Core.reveal(game).forEach((entry) => {
                const hit = called.includes(entry.number);
                const li = make("li", `lot-item is-open${hit ? " is-called" : ""}`);
                li.append(lotFace(String(entry.number), hit), make("span", "lot-name", entry.name));
                if (hit) {
                    li.append(make("span", "chip chip-called", "被點名"));
                }
                items.push(li);
            });
        } else {
            const others = game.players.map((name, index) => ({ name, index })).filter((item) => item.index !== game.king);
            const count = others.filter((item) => seen.has(item.index)).length;
            el["lots-title"].textContent = phase === "drawing"
                ? "發號碼籤中…"
                : `號碼籤：沒手機的人點自己的名字看號碼（已看 ${count}／${others.length}）`;
            if (phase === "drawing") {
                // 抽國王時還不知道國王是誰：只放空白籤，不列名字（列了就看得出誰沒籤）。
                others.forEach(() => {
                    const li = make("li", "lot-item");
                    li.append(lotFace("？", false));
                    items.push(li);
                });
                others.length = 0;
            }
            others.forEach((item, order) => {
                const li = make("li", "lot-item");
                const button = make("button", "lot-button");
                button.type = "button";
                button.disabled = phase !== "command";
                button.dataset.seat = String(item.index);
                const looked = seen.has(item.index);
                button.setAttribute("aria-label", `${item.name}：在電腦上看號碼（${looked ? "已看" : "未看"}）`);
                button.append(lotFace("？", false), make("span", "lot-name", item.name));
                if (order < 9) {
                    button.append(make("kbd", "key lot-key", String(order + 1)));
                }
                button.addEventListener("click", () => openPeek(item.index));
                li.append(button, make("span", `chip ${looked ? "chip-seen" : "chip-unseen"}`, looked ? "已看" : "未看"));
                items.push(li);
            });
        }
        el.lots.replaceChildren(...items);
        el.lots.style.setProperty("--lot-count", String(Math.max(items.length, 1)));
    }

    // ---------- 電腦按住看號碼 ----------

    function openPeek(seat) {
        if (phase !== "command" || !game || seat === game.king) {
            return;
        }
        peekSeat = seat;
        el["peek-title"].textContent = `${game.players[seat]}，按住下面的按鈕看你的號碼`;
        coverPeek();
        el["peek-dialog"].showModal();
        el["peek-hold"].focus();
    }

    function showPeek() {
        if (peekSeat < 0) {
            return;
        }
        const secret = Core.secretOf(game, peekSeat);
        el["peek-number"].textContent = `${secret.number} 號`;
        el["peek-dialog"].classList.add("is-showing");
        if (!seen.has(peekSeat)) {
            seen.add(peekSeat);
            renderLots();
        }
    }

    function coverPeek() {
        el["peek-number"].textContent = "？";
        el["peek-dialog"].classList.remove("is-showing");
    }

    const hold = el["peek-hold"];
    hold.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        hold.setPointerCapture(event.pointerId);
        showPeek();
    });
    ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach((name) => hold.addEventListener(name, coverPeek));
    hold.addEventListener("contextmenu", (event) => event.preventDefault());
    el["peek-dialog"].addEventListener("close", () => {
        // close 事件是非同步的：如果已經馬上又開給下一個人看，就不要清掉。
        if (el["peek-dialog"].open) {
            return;
        }
        coverPeek();
        const seat = peekSeat;
        peekSeat = -1;
        const button = el.lots.querySelector(`[data-seat="${seat}"]`);
        if (button) {
            button.focus();
        }
    });

    // ---------- 結束 ----------

    function openQuit() {
        el["quit-dialog"].returnValue = "";
        el["quit-dialog"].showModal();
    }

    el["quit-dialog"].addEventListener("close", () => {
        if (el["quit-dialog"].returnValue === "end") {
            endGame();
        }
    });

    el["start-button"].addEventListener("click", startGame);
    el["draw-button"].addEventListener("click", drawCommand);
    el["reveal-button"].addEventListener("click", revealRound);
    el["next-button"].addEventListener("click", nextRound);
    el["end-button"].addEventListener("click", openQuit);

    // ---------- 手機連線 ----------

    let link = null;
    let partyError = false;
    let qr = null;

    function markOnlineSeen() {
        if (!partyState || !game || (phase !== "command" && phase !== "reveal")) {
            return false;
        }
        let changed = false;
        partyState.seats.forEach((seat, index) => {
            if (seat.online && index !== game.king && index < game.players.length && seat.name === game.players[index] && !seen.has(index)) {
                seen.add(index);
                changed = true;
            }
        });
        return changed;
    }

    function pushParty() {
        if (!link) {
            return;
        }
        const players = game ? game.players : Core.cleanPlayers(draft);
        const state = {
            phase: phase === "setup" ? "idle" : phase,
            qid: game ? `r${game.round}` : "",
            accepting: phase === "command",
            once: false,
            seats: players.map((name) => ({ name })),
            public: { level: Core.levelName(settings.level) },
            private: {},
            // 還在設定名單時，手機可以自己輸入名字加入。
            join: phase === "setup" ? { max: Core.MAX_PLAYERS } : null
        };
        if (game) {
            state.public.round = game.round;
            if (phase !== "drawing") {
                state.public.king = game.players[game.king];
                state.public.kingSeat = game.king;
                state.public.command = game.command ? game.command.text : "";
                state.public.called = game.command ? game.command.numbers : [];
                // 號碼只放各自的私密資料；揭曉後才公開對照表。
                state.private = Core.privateFor(game);
            }
            if (phase === "reveal") {
                state.public.reveal = Core.reveal(game).map((entry) => ({ number: entry.number, name: entry.name }));
            }
        }
        link.push(state);
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的空格或「玩家 N」，沒有就加在最後。
    function onPartyJoin(request) {
        if (phase !== "setup") {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const result = PartyHost.checkJoin(Core.cleanName(request.name), Core.cleanPlayers(draft), Core.MAX_PLAYERS);
        if (result.error) {
            return result;
        }
        const name = result.name;
        const empty = PartyHost.freeSlot(draft, partyState);
        if (empty >= 0) {
            draft[empty] = name;
        } else {
            draft.push(name);
        }
        save();
        renderPlayers();
        toast(`${name} 用手機加入了`);
        return { name };
    }

    function onParty(state, error) {
        partyError = Boolean(error);
        if (state) {
            partyState = state;
            // 國王的手機按「抽指令」：送 { draw: 時間 }，比上次新的才算。
            if (game && phase === "command" && state.inputs) {
                const input = state.inputs[String(game.king)];
                if (input && input.qid === `r${game.round}` && input.value && input.value.draw && input.at > lastPhoneDraw) {
                    lastPhoneDraw = input.at;
                    drawCommand();
                }
            }
            if (markOnlineSeen()) {
                renderLots();
            }
            renderJoined();
        }
        renderPhone();
    }

    function onlineCount() {
        return partyState ? partyState.seats.filter((seat) => seat.online).length : 0;
    }

    function fillQr(box) {
        if (!qr || !qr.qr || !qr.qr.length) {
            box.hidden = true;
            return;
        }
        if (box.dataset.key !== qr.key) {
            // SVG 由本機聚會手機服務產生。
            box.innerHTML = qr.qr[0];
            box.dataset.key = qr.key;
            box.setAttribute("role", "img");
            box.setAttribute("aria-label", `QR code：${qr.urls[0]}`);
        }
        box.hidden = false;
    }

    function renderPhone() {
        const on = Boolean(link);
        const count = onlineCount();
        el["phone-start"].hidden = on;
        fillQr(el["setup-qr"]);
        fillQr(el["play-qr"]);
        if (!on) {
            el["setup-qr"].hidden = true;
            el["play-qr"].hidden = true;
            el["phone-status"].textContent = "手機連線還沒啟動：按下面的按鈕，畫面會換到可以讓手機加入的網址。";
            el["phone-url"].textContent = "";
            el["play-phone-text"].textContent = STANDALONE ? "點籤下方的名字，在電腦上按住看號碼。" : "沒開手機連線：點籤下方的名字，在電腦上按住看號碼。";
            el["play-phone"].classList.add("is-off");
            return;
        }
        el["play-phone"].classList.remove("is-off");
        if (partyError) {
            el["phone-status"].textContent = "聚會手機服務沒有回應，重新連線中…";
            el["play-phone-text"].textContent = "手機服務沒有回應，重新連線中…";
            return;
        }
        if (qr && !qr.qr.length) {
            el["phone-status"].textContent = "找不到區網位址：請確認電腦連上 Wi-Fi。";
            el["phone-url"].textContent = "";
            el["play-phone-text"].textContent = "找不到區網位址";
            return;
        }
        el["phone-status"].textContent = count ? `已連上 ${count} 支手機。掃 QR code 加入，再選自己的名字。` : "掃 QR code 加入，再選自己的名字；手機只顯示自己的號碼。";
        el["phone-url"].textContent = qr ? qr.urls[0] : "";
        el["play-phone-text"].textContent = `掃 QR code 加入看號碼${count ? `・已連上 ${count} 支` : ""}`;
    }

    el["phone-start"].addEventListener("click", (event) => {
        PartyHost.launch(event.currentTarget, GAME_ID, el["phone-message"], { ...settings, players: draft });
    });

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
        link = PartyHost.connect(GAME_ID, onParty, onPartyJoin);
        link.info().then((info) => {
            qr = info;
            renderPhone();
        }).catch((error) => {
            el["phone-message"].textContent = error.message;
        });
        pushParty();
    }

    // ---------- 快速鍵 ----------
    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。

    function openKeys() {
        el["keys-dialog"].showModal();
    }
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const enter = code === "Enter" || code === "NumpadEnter";
        if (el["keys-dialog"].open) {
            if (event.key === "?") {
                event.preventDefault();
                el["keys-dialog"].close();
            }
            return;
        }
        if (el["quit-dialog"].open) {
            if ((enter || code === "KeyQ") && !event.repeat) {
                event.preventDefault();
                el["quit-dialog"].close("end");
            }
            return;
        }
        if (el["peek-dialog"].open) {
            if (code === "Space") {
                event.preventDefault();
                showPeek();
            }
            return;
        }
        if (el["legacy-dialog"].open) {
            return;
        }
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a, label");
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (event.key === "?" && !inField) {
            if (take()) {
                openKeys();
            }
            return;
        }
        const view = document.body.dataset.view;
        if (view === "setup") {
            if (enter && !onButton && !el["start-button"].disabled && (!inField || target.type === "text") && take()) {
                startGame();
            } else if (code === "KeyE" && !inField && take()) {
                openBank();
            }
            return;
        }
        if (inField) {
            return;
        }
        if (code === "KeyD" && take()) {
            drawCommand();
        } else if (code === "KeyN" && take()) {
            nextRound();
        } else if (code === "KeyQ" && take()) {
            openQuit();
        } else if (enter && !onButton && take()) {
            if (phase === "command") {
                revealRound();
            } else if (phase === "reveal") {
                nextRound();
            }
        } else if (phase === "command") {
            const digit = Math.max(DIGITS.indexOf(code), NUMPAD.indexOf(code));
            if (digit >= 0 && take()) {
                const button = el.lots.querySelectorAll(".lot-button")[digit];
                if (button) {
                    openPeek(Number(button.dataset.seat));
                }
            }
        }
    });

    document.addEventListener("keyup", (event) => {
        if (event.code === "Space" && el["peek-dialog"].open) {
            event.preventDefault();
            coverPeek();
        }
    });

    // 切到別的視窗時一定蓋回去。
    window.addEventListener("blur", coverPeek);

    // ---------- 舊版自訂指令：匯入題庫 ----------

    function legacyItems() {
        return Core.legacyCustom({ custom: legacyRaw }).items;
    }

    // 只留下還沒處理的舊指令（那一行原樣）；都處理完就從存檔拿掉 custom。
    function keepLegacy(items) {
        legacyRaw = items.length ? items.map((item) => item.original).join("\n") : null;
        save();
    }

    function legacyStep(step) {
        el["legacy-ask"].hidden = step !== "ask";
        el["legacy-confirm"].hidden = step !== "confirm";
        el["legacy-done"].hidden = step !== "done";
    }

    function openLegacy() {
        const items = legacyItems();
        if (!items.length) {
            // 舊欄位在但沒有內容（舊版預設是空字串）：直接清掉。
            if (legacyRaw !== null) {
                keepLegacy([]);
            }
            return;
        }
        el["legacy-count"].textContent = String(items.length);
        el["legacy-note"].hidden = true;
        el["legacy-note"].textContent = "";
        legacyStep("ask");
        el["legacy-dialog"].showModal();
        el["legacy-import"].focus();
    }

    function legacyBusy(busy) {
        ["legacy-import", "legacy-later", "legacy-delete"].forEach((id) => {
            el[id].disabled = busy;
        });
        el["legacy-import"].textContent = busy ? "匯入中…" : "匯入";
    }

    function legacyFail(message) {
        el["legacy-note"].textContent = message;
        el["legacy-note"].hidden = false;
        el["legacy-import"].focus();
    }

    async function importLegacy() {
        const items = legacyItems();
        if (!items.length || !window.HubBankLink) {
            legacyFail("讀不到題庫管理的連結，請重新整理。舊的自訂指令先保留。");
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
            legacyFail(`沒有匯入：${result.error}`);
            return;
        }
        // 沒通過檢查的留在舊資料（下次開啟再問），其餘從存檔拿掉。
        const errors = Array.isArray(result.errors) ? result.errors : [];
        const failed = errors.map((entry) => items[entry.index]).filter(Boolean);
        keepLegacy(failed);
        const summary = `已加入 ${result.added} 個${result.skipped ? `（${result.skipped} 個原本就有）` : ""}。`;
        el["legacy-done-title"].textContent = result.added ? "匯入完成" : "沒有新加的指令";
        el["legacy-done-text"].textContent = failed.length
            ? `${summary}下面 ${failed.length} 個沒有通過題庫檢查，先留著，下次打開這一頁會再問；可以到題庫管理改寫後新增，或選「直接刪掉」。`
            : `${summary}重新整理這一頁就會用新題庫。`;
        el["legacy-errors"].replaceChildren(...errors.map((entry) => make("li", "", `「${items[entry.index] ? items[entry.index].record.text : ""}」：${entry.message}`)));
        el["legacy-errors"].hidden = !errors.length;
        const reload = result.added > 0;
        el["legacy-reload"].hidden = !reload;
        el["legacy-close"].hidden = reload;
        legacyStep("done");
        el[reload ? "legacy-reload" : "legacy-close"].focus();
    }

    el["legacy-import"].addEventListener("click", importLegacy);
    el["legacy-later"].addEventListener("click", () => el["legacy-dialog"].close());
    el["legacy-delete"].addEventListener("click", () => {
        el["legacy-confirm-count"].textContent = String(legacyItems().length);
        legacyStep("confirm");
        el["legacy-cancel"].focus();
    });
    el["legacy-cancel"].addEventListener("click", () => {
        legacyStep("ask");
        el["legacy-delete"].focus();
    });
    el["legacy-confirm-delete"].addEventListener("click", () => {
        keepLegacy([]);
        el["legacy-dialog"].close();
        toast("舊的自訂指令已刪掉");
    });
    el["legacy-close"].addEventListener("click", () => el["legacy-dialog"].close());
    el["legacy-reload"].addEventListener("click", () => location.reload());
    // 匯入中不能用 Esc 關掉。
    el["legacy-dialog"].addEventListener("cancel", (event) => {
        if (el["legacy-import"].disabled) {
            event.preventDefault();
        }
    });

    // ---------- 開始 ----------

    show("setup");
    renderPlayers();
    renderOptions();
    initParty();
    renderPhone();
    // 舊版自訂指令還在：問一次要不要匯入題庫（「先不要」就等下次開這一頁再問）。
    // 聚會手機服務（8769）上存不了題庫，不問；舊資料照樣原樣保留。
    if (!served() && !STANDALONE) {
        openLegacy();
    }
})();
