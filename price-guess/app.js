/*
 * 猜價錢：主畫面（設定、估價中、揭曉、結算，主持人代打；編輯題庫、這題有問題、舊自訂題目匯入題庫）。
 * 規則與計分都在 core.js（PriceCore）；手機連線用 party/client.js（PartyHost），手機畫面在 phone.js。
 * 價格只在主畫面：揭曉前推給手機的 public 只有 publicView（沒有價格），每個人自己的估價放 private。
 */
(function () {
    "use strict";

    const Core = window.PriceCore;
    const GAME_ID = "price-guess";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理，估價由主持人代打。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const STORE_KEY = "price_guess_v1";
    const MAX_DIGITS = 7;
    // 沒有小知識的題目，揭曉時依分類顯示一句通用說明。
    const CATEGORY_TIPS = {
        snack: "小吃價格會因地點、份量與加料略有不同。",
        store: "超商與飲料店常有第二件折扣，這裡算單買原價。",
        daily: "生活用品看包裝大小與通路，量販店通常比較便宜。",
        tech: "3C 家電價格變動快，這裡是常見的入門款參考價。",
        travel: "票價以全票計，優待票、轉乘或電子票證可能有折扣。",
        classic: "郵資、規費與獎金是公告的固定金額；其他經典物價看店家。"
    };

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "setup", "game", "result", "round-pill", "player-list", "player-note", "add-player", "mode-list", "mode-note", "round-list",
        "category-list", "bank-edit", "phone-mode", "phone-ready", "phone-off", "phone-none", "qr-box", "qr-url",
        "joined-count", "party-launch", "party-message", "setup-problem", "start", "board", "item-cat", "item-name", "item-spec",
        "plate", "plate-price", "confetti", "fact", "status-bar", "reveal", "swap", "proxy", "next", "quit", "tags", "report",
        "rank-list", "best", "rule-recap", "again", "to-setup", "history-box", "history-list",
        "proxy-dialog", "proxy-players", "proxy-for", "proxy-display", "proxy-pad", "proxy-note", "proxy-withdraw", "proxy-cancel", "proxy-send",
        "import-dialog", "import-text", "import-errors", "import-status", "import-ask", "import-confirm", "import-finish",
        "import-skip", "import-drop", "import-go", "import-back", "import-drop-ok", "import-done",
        "confirm-dialog", "confirm-title", "confirm-text", "keys-dialog", "toast", "sound"
    ].forEach((id) => {
        els[id] = $(id);
    });

    // ---------- 設定與儲存 ----------

    // 舊版的自訂題目（custom 文字）已經不用來出題，但匯入題庫或使用者說要刪之前，存設定時原樣保留。
    function load() {
        let raw = null;
        try {
            raw = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch (error) {
            raw = null;
        }
        const custom = raw && typeof raw.custom === "string" && raw.custom.trim() ? raw.custom : null;
        return { settings: Core.normalize(raw), sound: !(raw && raw.sound === false), custom };
    }

    const saved = load();
    let settings = STANDALONE ? { ...saved.settings, phoneMode: false } : saved.settings;
    let sound = saved.sound;
    let legacyText = saved.custom;

    function save() {
        const data = { ...settings, sound };
        if (legacyText !== null) {
            data.custom = legacyText;
        }
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(data));
        } catch (error) {
            // 無痕模式存不了：這次照常玩，只是下次要重設。
        }
    }

    // ---------- 手機連線 ----------

    const served = Boolean(window.PartyHost && window.PartyHost.served());
    let link = null;
    let party = null;
    let qrLoaded = false;
    const applied = new Set();   // 已經收進 game 的手機輸入（qid|座位|時間），主持人清掉後不會又被收回來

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

    const money = (n) => `$${Number(n).toLocaleString("en-US")}`;
    const yuan = (n) => `${Number(n).toLocaleString("en-US")} 元`;
    const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

    let toastTimer = 0;
    function toast(message) {
        els.toast.textContent = message;
        els.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            els.toast.hidden = true;
        }, 2600);
    }

    function show(view) {
        document.body.dataset.view = view;
        els.setup.hidden = view !== "setup";
        els.game.hidden = view !== "game";
        els.result.hidden = view !== "result";
        window.scrollTo(0, 0);
    }

    // 文字越長字越小（題名、價格、名字），避免投影時被切掉。
    function sizeClass(text, steps) {
        const length = [...String(text)].length;
        const index = steps.findIndex((limit) => length <= limit);
        return index < 0 ? steps.length : index;
    }

    // ---------- 音效（Web Audio 短音） ----------

    let audio = null;
    function tone(freq, length, delay, type) {
        if (!sound) {
            return;
        }
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const start = audio.currentTime + (delay || 0);
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.type = type || "triangle";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
            osc.connect(gain).connect(audio.destination);
            osc.start(start);
            osc.stop(start + length + 0.05);
        } catch (error) {
            // 不支援音效就安靜玩。
        }
    }

    const sfx = {
        tick: () => tone(880, 0.08),
        flip: () => {
            tone(392, 0.12, 0);
            tone(523, 0.12, 0.1);
            tone(784, 0.3, 0.2);
        },
        exact: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, i * 0.11)),
        none: () => tone(160, 0.35, 0, "sawtooth")
    };

    function renderSound() {
        els.sound.setAttribute("aria-pressed", String(sound));
        els.sound.classList.toggle("is-off", !sound);
        els.sound.querySelector("span").textContent = sound ? "音效" : "靜音";
    }

    function toggleSound() {
        sound = !sound;
        save();
        renderSound();
        sfx.tick();
    }

    // ---------- 設定畫面 ----------

    function chip(label, pressed, onPick, key) {
        const button = make("button", "chip", label);
        button.type = "button";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", String(pressed));
        button.dataset.key = key;
        button.addEventListener("click", onPick);
        return button;
    }

    function renderSetup() {
        els["mode-list"].replaceChildren(...Core.MODES.map((mode) => chip(mode.name, settings.mode === mode.id, () => {
            settings.mode = mode.id;
            changed();
        }, `mode-${mode.id}`)));
        els["mode-note"].textContent = settings.mode === "under"
            ? "沒超過的人裡最接近的得 1 分，猜中再 +2；全部超過沒人得分。"
            : "最接近的得 1 分（超過也算），猜中再 +2。";
        els["round-list"].replaceChildren(...Core.ROUND_OPTIONS.map((n) => chip(`${n} 題`, settings.rounds === n, () => {
            settings.rounds = n;
            changed();
        }, `round-${n}`)));
        const categories = Core.CATEGORIES;
        els["category-list"].replaceChildren(...categories.map((category) => {
            const on = settings.categories.includes(category.id);
            const button = make("button", "check");
            button.type = "button";
            button.setAttribute("role", "checkbox");
            button.setAttribute("aria-checked", String(on));
            button.dataset.key = `cat-${category.id}`;
            button.append(icon("check"), make("span", "", category.name));
            button.addEventListener("click", () => {
                const set = new Set(settings.categories);
                if (set.has(category.id)) {
                    set.delete(category.id);
                } else {
                    set.add(category.id);
                }
                // normalize 會把空的分類補回全選，所以這裡先自己存（validate 會提醒至少選一個）。
                settings.categories = categories.map((item) => item.id).filter((id) => set.has(id));
                changed(true);
            });
            return button;
        }));
        renderPlayers();
        renderPhone();
        renderProblem();
        els["round-pill"].textContent = "設定";
    }

    function joinedSeat(index, name) {
        const seats = party && party.seats ? party.seats : [];
        const seat = seats[index];
        return Boolean(seat && seat.online && seat.name === name);
    }

    function renderPlayers(focusIndex) {
        const rows = settings.players.map((name, index) => {
            const row = make("div", "player-tag");
            const input = make("input", "player-input");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.addEventListener("input", () => {
                settings.players[index] = input.value;
                save();
                renderProblem();
            });
            input.addEventListener("change", () => {
                settings.players[index] = Core.cleanName(input.value);
                save();
                renderProblem();
                sync();
            });
            input.addEventListener("keydown", (event) => {
                if ((event.code === "Enter" || event.code === "NumpadEnter") && !event.isComposing) {
                    event.preventDefault();
                    input.blur();
                }
            });
            const status = make("small", "player-status");
            if (served && settings.phoneMode) {
                const on = joinedSeat(index, Core.cleanName(name));
                status.textContent = on ? "已加入" : "未加入";
                status.classList.toggle("is-on", on);
            } else {
                status.textContent = `第 ${index + 1} 位`;
            }
            const remove = make("button", "player-remove");
            remove.type = "button";
            remove.setAttribute("aria-label", `移除 ${name || `第 ${index + 1} 位`}`);
            remove.append(icon("x"));
            remove.disabled = settings.players.length <= Core.MIN_PLAYERS;
            remove.addEventListener("click", () => {
                settings.players.splice(index, 1);
                save();
                renderSetup();
                sync();
                const inputs = els["player-list"].querySelectorAll("input");
                if (inputs.length) {
                    inputs[Math.min(index, inputs.length - 1)].focus();
                }
            });
            row.append(input, status, remove);
            return row;
        });
        els["player-list"].replaceChildren(...rows);
        els["player-note"].textContent = `${settings.players.length} 人（${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS}）`;
        els["add-player"].disabled = settings.players.length >= Core.MAX_PLAYERS;
        if (focusIndex !== undefined) {
            const input = els["player-list"].querySelectorAll("input")[focusIndex];
            if (input) {
                input.focus();
            }
        }
    }

    function renderJoined() {
        if (!served || !settings.phoneMode) {
            return;
        }
        const names = Core.cleanPlayers(settings.players);
        const count = names.filter((name, index) => joinedSeat(index, name)).length;
        els["joined-count"].textContent = `已加入 ${count}／${names.length} 支手機`;
        els["player-list"].querySelectorAll(".player-tag").forEach((row, index) => {
            const status = row.querySelector(".player-status");
            const on = joinedSeat(index, Core.cleanName(settings.players[index] || ""));
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
        });
    }

    function renderPhone() {
        const phone = settings.phoneMode;
        els["phone-mode"].setAttribute("aria-checked", String(phone));
        els["phone-ready"].hidden = !(phone && served);
        els["phone-off"].hidden = !(phone && !served);
        els["phone-none"].hidden = phone;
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

    function problems() {
        return Core.validate({ ...settings, players: settings.players.map(Core.cleanName) });
    }

    function renderProblem() {
        const list = problems();
        els["setup-problem"].textContent = list.join("；");
        els.start.disabled = list.length > 0;
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的「玩家 N」，沒有就加在最後。
    function onPartyJoin(request) {
        if (document.body.dataset.view !== "setup" || !settings.phoneMode) {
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
        changed(true);
        toast(`${result.name} 用手機加入了`);
        return result;
    }

    function changed(keepCategories) {
        const active = document.activeElement;
        const focusKey = active && active.dataset ? active.dataset.key : "";
        const categories = settings.categories.slice();
        settings = Core.normalize({ ...settings, players: Core.cleanPlayers(settings.players) });
        if (keepCategories) {
            settings.categories = categories;
        }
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
        settings.players.push("");
        save();
        renderSetup();
        renderPlayers(settings.players.length - 1);
    });

    els["phone-mode"].addEventListener("click", () => {
        settings.phoneMode = !settings.phoneMode;
        save();
        renderPhone();
        renderPlayers();
        sync();
    });

    els["party-launch"].addEventListener("click", () => {
        const go = () => window.PartyHost.launch(els["party-launch"], GAME_ID, els["party-message"], { ...settings, phoneMode: true, sound });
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

    // ---------- 題庫管理（編輯題庫、這題有問題） ----------

    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (!window.HubBankLink) {
            toast("讀不到題庫管理的連結（link.js），請從工具中心重新開這個遊戲");
            return;
        }
        window.HubBankLink.open(GAME_ID, opts);
    }

    els["bank-edit"].addEventListener("click", () => openBank());
    els.report.addEventListener("click", () => {
        if (game && game.question) {
            openBank({ table: "questions", item: game.question.id });
        }
    });

    // ---------- 舊的自訂題目匯入題庫 ----------
    // 啟動時設定裡還有舊的 custom 就問一次：匯入（成功才移除舊資料，沒通過檢查的留著）、先不要（下次開再問）、直接刪掉（再確認一次）。

    let importBusy = false;
    let importReload = false;

    function importStage(stage) {
        els["import-ask"].hidden = stage !== "ask";
        els["import-confirm"].hidden = stage !== "confirm";
        els["import-finish"].hidden = stage !== "finish";
    }

    function importStatus(text, bad) {
        els["import-status"].textContent = text;
        els["import-status"].classList.toggle("is-bad", Boolean(bad));
    }

    function importAskText() {
        const count = Core.legacyCustom(legacyText).records.length;
        els["import-text"].textContent = `你有 ${count} 題自訂題目，要匯入題庫嗎？匯入後在「編輯題庫」裡看得到，也可以修改。`
            + `匯入時：類別先放「生活用品」、沒寫規格的填「一份」、參考區間就是價格本身（和原本自訂題一樣），小知識寫「原本的自訂題目」；`
            + "和題庫重複（名稱＋規格一樣）的會略過。";
        return count;
    }

    function openImport() {
        if (legacyText === null || !importAskText()) {
            return;
        }
        els["import-errors"].hidden = true;
        els["import-errors"].replaceChildren();
        importStatus("");
        importStage("ask");
        if (!els["import-dialog"].open) {
            els["import-dialog"].showModal();
        }
        els["import-go"].focus();
    }

    function setImportBusy(busy) {
        importBusy = busy;
        for (const id of ["import-skip", "import-drop", "import-go"]) {
            els[id].disabled = busy;
        }
    }

    async function runImport() {
        if (importBusy || legacyText === null) {
            return;
        }
        const { records, lines } = Core.legacyCustom(legacyText);
        if (!window.HubBankLink) {
            importStatus("讀不到題庫管理的連結（link.js），舊的自訂題目先保留。", true);
            return;
        }
        setImportBusy(true);
        importStatus("匯入中…");
        let result;
        try {
            result = await window.HubBankLink.importCustom(GAME_ID, "questions", records);
        } catch (error) {
            result = { ok: false, error: error.message };
        }
        setImportBusy(false);
        if (!result.ok) {
            importStatus(`沒有匯入：${result.error}`, true);
            return;
        }
        // 沒通過檢查的留在舊資料（下次開會再問剩下的），其他的移除。
        const failed = new Set(result.errors.map((item) => item.index));
        const left = lines.filter((_, index) => failed.has(index));
        legacyText = left.length ? left.join("\n") : null;
        save();
        importReload = result.added > 0;
        els["import-text"].textContent = `已加入 ${result.added} 題（${result.skipped} 題原本就有）。`
            + (importReload ? "按「知道了」重新載入，就會用新題目。" : "");
        if (result.errors.length) {
            els["import-errors"].replaceChildren(...result.errors.map((item) => {
                const row = make("li");
                row.append(make("strong", "", lines[item.index] || ""), make("span", "", item.message));
                return row;
            }));
            els["import-errors"].hidden = false;
            importStatus(`下面 ${result.errors.length} 題沒通過題庫檢查，先留在舊資料，下次開這個遊戲會再問。`, true);
        } else {
            importStatus("");
        }
        importStage("finish");
        els["import-done"].focus();
    }

    els["import-go"].addEventListener("click", runImport);
    els["import-skip"].addEventListener("click", () => els["import-dialog"].close());
    els["import-drop"].addEventListener("click", () => {
        const count = Core.legacyCustom(legacyText).records.length;
        els["import-text"].textContent = `確定刪掉 ${count} 題自訂題目？刪掉後不能復原，題庫不會有這些題目。`;
        importStatus("");
        importStage("confirm");
        els["import-back"].focus();
    });
    els["import-back"].addEventListener("click", openImport);
    els["import-drop-ok"].addEventListener("click", () => {
        legacyText = null;
        save();
        els["import-dialog"].close();
        toast("已刪掉舊的自訂題目");
    });
    els["import-done"].addEventListener("click", () => {
        els["import-dialog"].close();
        if (importReload) {
            location.reload();
        }
    });
    els["import-dialog"].addEventListener("cancel", (event) => {
        // 匯入中不能關（避免存到一半以為沒存）。
        if (importBusy) {
            event.preventDefault();
        }
    });

    // ---------- 遊戲 ----------

    let game = null;
    let shown = "";        // 已經畫過揭曉動畫的題目（qid），重畫時不再播一次
    let pendingReveal = false;

    function startGame() {
        settings.players = Core.cleanPlayers(settings.players);
        if (problems().length) {
            renderSetup();
            return;
        }
        save();
        game = Core.createGame(settings);
        applied.clear();
        shown = "";
        next();
    }

    function keepUsed() {
        // 出過的題目跨局記住，下一局先出沒出過的。
        settings.used = game.used.slice();
        save();
    }

    function next() {
        if (!game) {
            return;
        }
        const after = Core.nextQuestion(game);
        if (after === game) {
            toast("題目不夠了");
            return;
        }
        game = after;
        if (game.status === "finished") {
            renderResult();
            show("result");
            sync();
            return;
        }
        keepUsed();
        show("game");
        renderGame();
        sync();
    }

    function swap() {
        if (!game || game.status !== "guessing") {
            return;
        }
        const after = Core.swapQuestion(game);
        if (after === game) {
            toast("沒有別的題目可以換");
            return;
        }
        game = after;
        keepUsed();
        renderGame();
        sync();
        toast("換了一題，大家重新估價");
    }

    function askSwap() {
        if (!game || game.status !== "guessing") {
            return;
        }
        const count = Core.submittedSeats(game).filter(Boolean).length;
        if (!count) {
            swap();
            return;
        }
        confirmBox("換一題？", `已經有 ${count} 人送出估價，換題後要重新估。`, "換一題", swap);
    }

    function doReveal() {
        if (!game || game.status !== "guessing") {
            return;
        }
        game = Core.reveal(game);
        renderGame();
        sync();
        els.next.focus();
    }

    function askReveal() {
        if (!game || game.status !== "guessing") {
            return;
        }
        const missing = game.players.filter((_, seat) => !(String(seat) in game.guesses));
        if (!missing.length) {
            doReveal();
            return;
        }
        const text = missing.length === game.players.length
            ? "還沒有人送出估價，揭曉後這題大家都 0 分。"
            : `還有 ${missing.length} 人沒送出（${missing.join("、")}），沒送的人這題 0 分。`;
        confirmBox("現在揭曉？", text, "揭曉", doReveal);
    }

    function finishGame() {
        if (!game) {
            return;
        }
        game = Core.finish(game);
        renderResult();
        show("result");
        sync();
    }

    function askQuit() {
        if (!game) {
            return;
        }
        const text = game.status === "guessing"
            ? "這一題還沒揭曉，不算分；已經揭曉的題目照算，直接看結算。"
            : "已經揭曉的題目照算，直接看結算。";
        confirmBox("結束這一局？", text, "結束並結算", finishGame);
    }

    function backToSetup() {
        game = null;
        show("setup");
        renderSetup();
        sync();
    }

    // ---------- 遊戲畫面 ----------

    function categoryLabel(question) {
        return Core.categoryName(question.category);
    }

    function renderGame() {
        if (!game || !game.question) {
            return;
        }
        const q = game.question;
        const revealed = game.status === "revealed";
        els["round-pill"].textContent = `第 ${game.round} / ${game.rounds} 題`;
        els["item-cat"].textContent = `第 ${game.round} 題・${categoryLabel(q)}`;
        els["item-name"].textContent = q.name;
        els["item-name"].dataset.size = String(sizeClass(q.name, [6, 9, 12]));
        els["item-spec"].textContent = q.spec || "　";
        // 題目都來自 bank.js（有 id）；找不到的（例如題庫剛被改）不顯示「這題有問題」。
        els.report.hidden = !Core.QUESTIONS.some((item) => item.id === q.id);
        const qid = Core.qidOf(game);
        const fresh = revealed && shown !== qid;
        if (revealed) {
            const price = game.result.answer.price;
            els["plate-price"].textContent = money(price);
            els["plate-price"].dataset.size = String(sizeClass(money(price), [4, 6, 8]));
        } else {
            els["plate-price"].textContent = "";
        }
        els.plate.dataset.open = String(revealed);
        els.plate.classList.toggle("is-animate", fresh && !reduceMotion());
        els.board.dataset.state = game.status;

        // 控制列
        els.reveal.hidden = revealed;
        els.swap.hidden = revealed;
        els.proxy.hidden = revealed;
        els.next.hidden = !revealed;
        els.next.querySelector("span").textContent = Core.isLastRound(game) ? "看結算" : "下一題";

        renderInfo();
        renderTags(fresh);
        if (fresh) {
            shown = qid;
            celebrate();
        }
    }

    function renderInfo() {
        const q = game.question;
        if (game.status === "revealed") {
            const answer = game.result.answer;
            const range = answer.low === answer.high
                ? "固定價格"
                : `參考區間：各店約 ${answer.low.toLocaleString("en-US")}～${yuan(answer.high)}`;
            els.fact.textContent = `${range}　小知識：${answer.note || CATEGORY_TIPS[q.category] || ""}`;
            const winners = game.result.winners;
            let line;
            if (!winners.length) {
                line = game.mode === "under" && Object.keys(game.guesses).length
                    ? "全部超過，這題沒人得分"
                    : "沒有人送出，這題沒人得分";
            } else {
                const exact = game.result.rows.some((row) => row.exact);
                const names = winners.map((seat) => game.players[seat]).join("、");
                line = `${names} ${exact ? "猜中" : "最接近"}！${game.mode === "under" ? "最接近但不超過" : "最接近就贏"} +1 分，猜中再 +2 分`;
            }
            els["status-bar"].textContent = line;
            return;
        }
        els.fact.textContent = settings.phoneMode && served ? "用手機偷偷輸入估價，送出後還可以改" : "沒手機的人告訴主持人，按「主持人代打」輸入";
        const count = Core.submittedSeats(game).filter(Boolean).length;
        els["status-bar"].textContent = count === game.players.length
            ? `已送出 ${count} / ${game.players.length}・全部到齊，可以揭曉了！`
            : `已送出 ${count} / ${game.players.length}・全部送出後一起揭曉`;
    }

    function rowStatus(row) {
        if (row.guess === null) {
            return { text: "沒送出", tone: "none" };
        }
        if (row.exact) {
            return { text: "猜中！", tone: "win" };
        }
        if (row.points > 0) {
            return { text: "最接近", tone: "win" };
        }
        if (game.mode === "under") {
            return row.over ? { text: "超過", tone: "over" } : { text: "沒超過", tone: "ok" };
        }
        return { text: `差 ${yuan(row.diff)}`, tone: row.over ? "over-soft" : "ok" };
    }

    function renderTags(animate) {
        const revealed = game.status === "revealed";
        const submitted = Core.submittedSeats(game);
        els.tags.dataset.count = String(game.players.length);
        const items = game.players.map((name, seat) => {
            const item = make("li", "tag-wrap");
            const tag = make("button", "tag");
            tag.type = "button";
            tag.dataset.seat = String(seat);
            const head = make("span", "tag-head");
            const nameNode = make("span", "tag-name", name);
            nameNode.dataset.size = String(sizeClass(name, [4, 6, 8]));
            head.append(nameNode);
            tag.append(head);
            if (revealed) {
                const row = game.result.rows[seat];
                const status = rowStatus(row);
                tag.disabled = true;
                tag.dataset.tone = status.tone;
                if (row.points > 0) {
                    head.append(make("span", "tag-points", `+${row.points}`));
                }
                const price = make("span", "tag-price", row.guess === null ? "—" : money(row.guess));
                price.style.setProperty("--len", String(Math.max(4, price.textContent.length)));
                const foot = make("span", "tag-status");
                foot.append(make("span", "", status.text));
                if (status.tone === "over") {
                    foot.append(make("b", "tag-x", "✕"));
                    tag.append(make("span", "tag-cross", ""));
                }
                tag.append(price, foot);
                tag.setAttribute("aria-label", `${name}：${row.guess === null ? "沒送出" : yuan(row.guess)}，${status.text}${row.points ? `，+${row.points} 分` : ""}`);
                if (animate && !reduceMotion()) {
                    tag.classList.add("is-flip");
                    tag.style.setProperty("--delay", `${0.55 + seat * 0.09}s`);
                }
            } else {
                const done = submitted[seat];
                tag.dataset.tone = done ? "sent" : "wait";
                tag.append(make("span", "tag-price tag-mask", done ? "＄？" : "…"));
                tag.append(make("span", "tag-status", done ? "已送出" : "等待中"));
                tag.setAttribute("aria-label", `${name}：${done ? "已送出" : "等待中"}，按一下主持人代打`);
                tag.addEventListener("click", () => openProxy(seat));
            }
            const total = make("span", "tag-score", `${game.scores[seat]} 分`);
            tag.append(total);
            item.append(tag);
            return item;
        });
        els.tags.replaceChildren(...items);
    }

    function celebrate() {
        const rows = game.result.rows;
        const exact = rows.some((row) => row.exact);
        const anyWin = game.result.winners.length > 0;
        sfx.flip();
        setTimeout(() => {
            if (exact) {
                sfx.exact();
            } else if (!anyWin) {
                sfx.none();
            }
        }, 700);
        els.confetti.replaceChildren();
        if (!exact || reduceMotion()) {
            return;
        }
        const colors = ["a", "b", "c", "d"];
        for (let i = 0; i < 36; i += 1) {
            const bit = make("i", "");
            bit.dataset.c = colors[i % colors.length];
            bit.style.setProperty("--x", `${Math.round(Math.random() * 100)}%`);
            bit.style.setProperty("--dx", `${Math.round(Math.random() * 160 - 80)}px`);
            bit.style.setProperty("--r", `${Math.round(Math.random() * 720 - 360)}deg`);
            bit.style.setProperty("--d", `${(0.6 + Math.random() * 0.5).toFixed(2)}s`);
            bit.style.setProperty("--t", `${(1.4 + Math.random() * 1.1).toFixed(2)}s`);
            els.confetti.append(bit);
        }
        setTimeout(() => els.confetti.replaceChildren(), 3400);
    }

    // ---------- 主持人代打 ----------

    let proxySeat = 0;
    let proxyValue = "";

    function firstWaiting(from) {
        const submitted = Core.submittedSeats(game);
        for (let i = 0; i < game.players.length; i += 1) {
            const seat = (from + i) % game.players.length;
            if (!submitted[seat]) {
                return seat;
            }
        }
        return -1;
    }

    function buildPad() {
        const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];
        els["proxy-pad"].replaceChildren(...keys.map((key) => {
            const button = make("button", key === "clear" ? "key-btn is-clear" : "key-btn");
            button.type = "button";
            button.dataset.pad = key;
            if (key === "back") {
                button.textContent = "←";
                button.setAttribute("aria-label", "退格");
            } else {
                button.textContent = key === "clear" ? "清除" : key;
            }
            button.addEventListener("click", () => padPress(key));
            return button;
        }));
    }

    function padPress(key) {
        if (key === "clear") {
            proxyValue = "";
        } else if (key === "back") {
            proxyValue = proxyValue.slice(0, -1);
        } else if (proxyValue.length < MAX_DIGITS) {
            proxyValue = proxyValue === "0" ? key : proxyValue + key;
        }
        renderProxyValue();
    }

    function renderProxyValue() {
        els["proxy-display"].textContent = `$ ${proxyValue ? Number(proxyValue).toLocaleString("en-US") : "0"}`;
        els["proxy-send"].disabled = proxyValue === "";
    }

    function renderProxy() {
        const submitted = Core.submittedSeats(game);
        els["proxy-players"].replaceChildren(...game.players.map((name, seat) => {
            const button = make("button", "proxy-chip");
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(seat === proxySeat));
            button.dataset.seat = String(seat);
            button.append(make("span", "", name), make("small", submitted[seat] ? "is-sent" : "is-wait", submitted[seat] ? "已送出" : "等待中"));
            button.addEventListener("click", () => {
                proxySeat = seat;
                proxyValue = "";
                els["proxy-note"].textContent = "";
                renderProxy();
            });
            return button;
        }));
        const name = game.players[proxySeat];
        els["proxy-for"].textContent = submitted[proxySeat]
            ? `替 ${name} 改估價（已送出的金額不顯示，送出會蓋掉）`
            : `替 ${name} 輸入估價`;
        els["proxy-withdraw"].hidden = !submitted[proxySeat];
        renderProxyValue();
    }

    function openProxy(seat) {
        if (!game || game.status !== "guessing") {
            return;
        }
        if (seat === undefined) {
            const waiting = firstWaiting(0);
            proxySeat = waiting < 0 ? 0 : waiting;
        } else {
            proxySeat = seat;
        }
        proxyValue = "";
        els["proxy-note"].textContent = "";
        renderProxy();
        if (!els["proxy-dialog"].open) {
            els["proxy-dialog"].showModal();
        }
        els["proxy-send"].focus();
    }

    function proxySend() {
        if (proxyValue === "" || !game || game.status !== "guessing") {
            return;
        }
        const name = game.players[proxySeat];
        const after = Core.submit(game, proxySeat, proxyValue);
        if (after === game) {
            els["proxy-note"].textContent = "這個金額不能用";
            return;
        }
        game = after;
        sfx.tick();
        renderGame();
        sync();
        // 自動換到下一位還沒送出的人；全部送出就關掉。
        const nextSeat = firstWaiting(proxySeat + 1);
        if (nextSeat < 0) {
            closeProxy();
            toast(`已替 ${name} 送出，大家都送出了`);
            return;
        }
        proxySeat = nextSeat;
        proxyValue = "";
        renderProxy();
        els["proxy-note"].textContent = `已替 ${name} 送出，接著替 ${game.players[nextSeat]}`;
    }

    function proxyWithdraw() {
        game = Core.withdraw(game, proxySeat);
        renderGame();
        sync();
        els["proxy-note"].textContent = `已清掉 ${game.players[proxySeat]} 的估價`;
        renderProxy();
    }

    function proxyMove(step) {
        proxySeat = (proxySeat + step + game.players.length) % game.players.length;
        proxyValue = "";
        els["proxy-note"].textContent = "";
        renderProxy();
    }

    els["proxy-send"].addEventListener("click", proxySend);
    els["proxy-withdraw"].addEventListener("click", proxyWithdraw);
    els["proxy-cancel"].addEventListener("click", () => closeProxy());
    // 關掉代打後焦點放在「揭曉」上，Enter 就是揭曉（不會又按到「主持人代打」）。
    // 對話框關掉時瀏覽器會把焦點還給開它的按鈕，所以關掉之後再移一次。
    function focusReveal() {
        if (game && game.status === "guessing" && !els["proxy-dialog"].open) {
            els.reveal.focus();
        }
    }
    function closeProxy() {
        els["proxy-dialog"].close();
        focusReveal();
    }
    els["proxy-dialog"].addEventListener("close", () => {
        focusReveal();
        setTimeout(focusReveal, 0);
    });

    // ---------- 確認對話框 ----------

    let confirmAction = null;
    function confirmBox(title, text, okText, action) {
        els["confirm-title"].textContent = title;
        els["confirm-text"].textContent = text;
        $("confirm-ok").firstChild.textContent = okText;
        confirmAction = action;
        els["confirm-dialog"].returnValue = "";
        els["confirm-dialog"].showModal();
    }
    els["confirm-dialog"].addEventListener("close", () => {
        const action = confirmAction;
        confirmAction = null;
        if (els["confirm-dialog"].returnValue === "ok" && action) {
            action();
        }
    });

    // ---------- 結算 ----------

    function renderResult() {
        const data = Core.summary(game);
        els["round-pill"].textContent = `${game.history.length} 題完成`;
        els["rank-list"].replaceChildren(...data.standings.map((row) => {
            const item = make("li", row.rank === 1 ? "rank-row is-top" : "rank-row");
            item.append(
                make("span", "rank-no", String(row.rank)),
                make("span", "rank-name", row.name),
                make("span", "rank-meta", `贏 ${row.wins} 題${row.exacts ? `・猜中 ${row.exacts}` : ""}`),
                make("span", "rank-score", `${row.score} 分`)
            );
            return item;
        }));
        const best = data.closest;
        els.best.replaceChildren();
        if (best) {
            const verdict = best.diff === 0 ? "猜中" : `差 ${yuan(best.diff)}`;
            els.best.append(
                make("p", "best-label", "最準的一次"),
                make("p", "best-main", `${best.name}　${best.item}　${verdict}`),
                make("p", "best-sub", `第 ${best.round} 題・答案 ${yuan(best.price)}・猜 ${yuan(best.guess)}`)
            );
        } else {
            els.best.append(make("p", "best-label", "最準的一次"), make("p", "best-main", "這局沒有揭曉任何題目"));
        }
        els["rule-recap"].textContent = game.mode === "under"
            ? "規則回顧：最接近但不超過得 1 分，猜中共 3 分。"
            : "規則回顧：最接近就得 1 分（超過也算），猜中共 3 分。";
        els["history-box"].hidden = !game.history.length;
        els["history-list"].replaceChildren(...game.history.map((entry) => {
            const item = make("li", "history-row");
            const winners = entry.winners.map((seat) => game.players[seat]).join("、") || "沒人得分";
            item.append(
                make("span", "history-no", `第 ${entry.round} 題`),
                make("span", "history-name", entry.spec ? `${entry.name}（${entry.spec}）` : entry.name),
                make("span", "history-price", money(entry.price)),
                make("span", "history-win", winners)
            );
            return item;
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
        const phone = settings.phoneMode;
        if (view === "setup" || !game) {
            const names = Core.cleanPlayers(settings.players);
            // 開了手機作答、還在設定名單時，手機可以自己輸入名字加入。
            const join = phone && view === "setup" ? { max: Core.MAX_PLAYERS } : null;
            link.push({ phase: phone ? "setup" : "off", qid: "", accepting: false, once: false, seats: names.map((name) => ({ name })), public: { phase: phone ? "setup" : "off" }, join });
            return;
        }
        const pub = Core.publicView(game);
        if (!phone) {
            pub.phase = "off";
        }
        link.push({
            phase: pub.phase,
            qid: Core.qidOf(game),
            accepting: phone && game.status === "guessing",
            once: false,
            seats: game.players.map((name) => ({ name })),
            public: pub,
            private: Core.privateFor(game)
        });
    }

    function onParty() {
        if (document.body.dataset.view === "setup") {
            renderJoined();
            return;
        }
        if (!game || game.status !== "guessing" || !party || !party.inputs || !settings.phoneMode) {
            return;
        }
        const qid = Core.qidOf(game);
        let changedAny = false;
        for (const [key, item] of Object.entries(party.inputs)) {
            if (!item || item.qid !== qid) {
                continue;
            }
            const mark = `${qid}|${key}|${item.at}`;
            if (applied.has(mark)) {
                continue;
            }
            applied.add(mark);
            const after = Core.submit(game, Number(key), item.value);
            if (after !== game) {
                game = after;
                changedAny = true;
            }
        }
        if (changedAny) {
            sfx.tick();
            renderGame();
            if (els["proxy-dialog"].open) {
                renderProxy();
            }
            sync();
        }
    }

    // ---------- 事件 ----------

    els.start.addEventListener("click", startGame);
    els.reveal.addEventListener("click", askReveal);
    els.swap.addEventListener("click", askSwap);
    els.proxy.addEventListener("click", () => openProxy());
    els.next.addEventListener("click", next);
    els.quit.addEventListener("click", askQuit);
    els.again.addEventListener("click", startGame);
    els["to-setup"].addEventListener("click", backToSetup);
    els.sound.addEventListener("click", toggleSound);
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", () => els["keys-dialog"].showModal()));

    const DIGITS = ["Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
    const NUMPAD = ["Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];
    const digitOf = (code) => {
        const index = DIGITS.indexOf(code);
        return index >= 0 ? index : NUMPAD.indexOf(code);
    };

    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        const code = event.code;
        const enter = code === "Enter" || code === "NumpadEnter";
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (els["keys-dialog"].open) {
            if (event.key === "?") {
                event.preventDefault();
                els["keys-dialog"].close();
            }
            return;
        }
        if (els["import-dialog"].open) {
            return;
        }
        if (els["confirm-dialog"].open) {
            if (enter && take()) {
                els["confirm-dialog"].close("ok");
            }
            return;
        }
        if (els["proxy-dialog"].open) {
            const digit = digitOf(code);
            if (digit >= 0) {
                event.preventDefault();
                padPress(String(digit));
            } else if (code === "Backspace") {
                event.preventDefault();
                padPress("back");
            } else if (code === "Delete") {
                event.preventDefault();
                padPress("clear");
            } else if (enter) {
                event.preventDefault();
                if (!event.repeat) {
                    proxySend();
                }
            } else if (code === "ArrowLeft" || code === "ArrowRight") {
                event.preventDefault();
                proxyMove(code === "ArrowLeft" ? -1 : 1);
            }
            return;
        }
        if (event.isComposing) {
            return;
        }
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        // 焦點留在剛關掉的對話框裡的按鈕上時不算（Enter 照樣是揭曉／下一題）。
        const onButton = target.closest && target.closest("button, a") && !target.closest("dialog:not([open])");
        if (inField) {
            return;
        }
        const view = document.body.dataset.view;
        if (event.key === "?") {
            if (take()) {
                els["keys-dialog"].showModal();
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
            if (code === "KeyE") {
                if (take()) {
                    openBank();
                }
            } else if (enter && !onButton && take() && !els.start.disabled) {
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
        if (!game) {
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                askQuit();
            }
            return;
        }
        if (game.status === "guessing") {
            if (enter && !onButton) {
                if (take()) {
                    askReveal();
                }
            } else if (code === "KeyC") {
                if (take()) {
                    askSwap();
                }
            } else if (code === "KeyH") {
                if (take()) {
                    openProxy();
                }
            } else {
                const digit = digitOf(code);
                if (digit >= 1 && digit <= game.players.length && take()) {
                    openProxy(digit - 1);
                }
            }
            return;
        }
        if (game.status === "revealed" && (code === "KeyN" || code === "ArrowRight" || (enter && !onButton))) {
            if (take()) {
                next();
            }
        }
    });

    buildPad();
    renderSound();
    renderSetup();
    show("setup");
    sync();
    openImport();

    // 測試用：讀目前狀態。
    window.PriceApp = {
        get game() { return game; },
        get settings() { return settings; },
        get legacyCustom() { return legacyText; },
        get party() { return party; }
    };
})();
