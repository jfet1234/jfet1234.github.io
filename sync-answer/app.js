/*
 * 默契大考驗：主畫面（設定、作答中、分組中、計分、結算；編輯題庫、這題有問題、舊自訂題目匯入題庫）。
 * 規則與計分都在 core.js（SyncCore）；手機連線用 party/client.js（PartyHost），手機畫面在 phone.js。
 * 答案在揭曉（grouping）前只放在 private（每個座位只拿到自己的），public 只有誰寫好了。
 */
(function () {
    "use strict";

    const Core = window.SyncCore;
    const GAME_ID = "sync-answer";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理，答案由主持人代打。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const STORE_KEY = "sync_answer_v1";
    const PAPERS = ["yellow", "pink", "blue", "green", "cream", "orange", "lilac"];
    const TILTS = [-2.4, 1.8, -1.2, 2.6, -2, 1.2, -0.8, 2.2, -1.6, 1.4, -2.8, 0.8];
    const STATUS_TEXT = { answering: "作答中", grouping: "分組中", scored: "已揭曉", finished: "結算" };

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "setup", "game", "result", "chalk-left", "chalk-sub", "chalk-title", "status-pill", "player-list", "player-note",
        "round-list", "cat-list", "pool-note", "bank-edit", "report",
        "import-dialog", "import-text", "import-errors", "import-status", "import-ask", "import-confirm", "import-finish",
        "import-skip", "import-drop", "import-go", "import-back", "import-drop-ok", "import-done", "phone-switch", "phone-ready", "phone-off", "phone-none", "qr-box", "qr-url",
        "joined-count", "party-launch", "party-message", "setup-problem", "start", "board-note", "hint-toggle",
        "hint-box", "quit", "notes", "control-buttons", "totals", "totals-list", "control-note", "proxy", "swap", "reveal", "reset", "confirm",
        "next", "rank-list", "pair-card", "again", "to-setup", "proxy-dialog", "proxy-form", "proxy-seats", "proxy-label",
        "proxy-input", "proxy-count", "proxy-mask", "proxy-error", "proxy-clear", "reveal-dialog", "reveal-text",
        "quit-dialog", "keys-dialog", "toast"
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
        return { settings: Core.normalize(raw), custom };
    }

    const saved = load();
    let settings = STANDALONE ? { ...saved.settings, phoneMode: false } : saved.settings;
    let legacyText = saved.custom;

    function save() {
        const data = { ...settings };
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

    if (served) {
        const carry = window.PartyHost.takeCarry();
        if (carry) {
            settings = Core.normalize(carry);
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
        svg.setAttribute("aria-hidden", "true");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", `#i-${name}`);
        svg.append(use);
        return svg;
    }

    function keyHint(text) {
        return make("kbd", "key", text);
    }

    let toastTimer = 0;
    function toast(message) {
        els.toast.textContent = message;
        els.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            els.toast.hidden = true;
        }, 2600);
    }

    const chars = (text) => Array.from(text || "");
    const paperOf = (seat) => PAPERS[seat % PAPERS.length];
    const tiltOf = (index) => TILTS[index % TILTS.length];

    // 名字圓章：中文取前 2 字，英文取前 3 個字母。
    function avatar(name, seat) {
        const list = chars(name);
        const short = /^[\x20-\x7e]+$/.test(name) ? list.slice(0, 3).join("") : list.slice(0, 2).join("");
        const node = make("span", "avatar", short);
        node.dataset.c = String((seat % 8) + 1);
        node.setAttribute("aria-hidden", "true");
        return node;
    }

    function show(view) {
        document.body.dataset.view = view;
        els.setup.hidden = view !== "setup";
        els.game.hidden = view !== "game";
        els.result.hidden = view !== "result";
    }

    function setChalk(left, sub, title, status) {
        els["chalk-left"].textContent = left;
        els["chalk-sub"].textContent = sub;
        els["chalk-title"].textContent = title;
        const length = chars(title).length;
        els["chalk-title"].dataset.size = length > 20 ? "s" : length > 13 ? "m" : "l";
        els["status-pill"].textContent = status;
    }

    // ---------- 設定畫面 ----------

    function chip(label, checked, onPick, role, key) {
        const button = make("button", "chip", label);
        button.type = "button";
        button.dataset.key = key;
        button.setAttribute("role", role);
        button.setAttribute("aria-checked", String(checked));
        button.addEventListener("click", onPick);
        return button;
    }

    function renderSetup() {
        setChalk("聚會遊戲", "寫一樣就得分", "默契大考驗", "設定中");
        els["round-list"].replaceChildren(...Core.ROUND_OPTIONS.map((count) => chip(`${count} 題`, settings.rounds === count, () => {
            settings.rounds = count;
            changed();
        }, "radio", `round:${count}`)));
        const cats = Core.CATEGORIES.map((cat) => ({ id: cat.id, name: cat.name }));
        els["cat-list"].replaceChildren(...cats.map((cat) => {
            const on = settings.categories.includes(cat.id);
            const button = chip(cat.name, on, () => {
                settings.categories = on ? settings.categories.filter((id) => id !== cat.id) : settings.categories.concat(cat.id);
                changed();
            }, "checkbox", `cat:${cat.id}`);
            button.prepend(icon("check"));
            return button;
        }));
        renderPlayers();
        renderSide();
        renderProblem();
    }

    function renderPlayers(focusIndex) {
        const rows = settings.players.map((name, index) => {
            const row = make("div", "player-field");
            row.append(avatar(name || "?", index));
            const input = make("input", "player-name");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.autocomplete = "off";
            input.dataset.key = `player:${index}`;
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.addEventListener("input", () => {
                settings.players[index] = input.value;
                renderJoined();
                renderProblem();
            });
            input.addEventListener("change", () => {
                const cleaned = Core.cleanPlayers(settings.players);
                if (JSON.stringify(cleaned) === JSON.stringify(settings.players)) {
                    // 名字沒被修正就不重畫，Tab 到下一格時焦點不會跑掉。
                    save();
                    const face = avatar(input.value || "?", index);
                    row.querySelector(".avatar").replaceWith(face);
                    renderJoined();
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
            // 開了手機作答、在手機服務上才有：這個名字有沒有手機在用。
            const status = make("small", "player-status");
            status.hidden = !(served && settings.phoneMode);
            row.append(input, status, remove);
            return row;
        });
        if (settings.players.length < Core.MAX_PLAYERS) {
            const add = make("button", "player-add");
            add.type = "button";
            add.dataset.key = "player-add";
            add.append(icon("plus"), make("span", "", "新增玩家"));
            add.addEventListener("click", () => {
                settings.players = Core.cleanPlayers(settings.players).concat("");
                renderSetup();
                renderPlayers(settings.players.length - 1);
            });
            rows.push(add);
        }
        els["player-list"].replaceChildren(...rows);
        renderJoined();
        els["player-list"].dataset.count = String(settings.players.length);
        els["player-note"].textContent = `${settings.players.length} 人（${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS} 人）${settings.phoneMode ? "，名單就是手機座位" : ""}`;
        if (focusIndex !== undefined) {
            const input = els["player-list"].querySelectorAll(".player-name")[focusIndex];
            if (input) {
                input.focus();
            }
        }
    }

    function problems() {
        return Core.validate({ ...settings, players: Core.cleanPlayers(settings.players) });
    }

    function renderProblem() {
        const list = problems();
        els["setup-problem"].textContent = list.join("；");
        els.start.disabled = list.length > 0;
        const size = Core.buildPool(settings.categories).length;
        els["pool-note"].textContent = `題庫 ${size} 題；出過的題目下次會先避開`;
    }

    function renderSide() {
        const phone = settings.phoneMode;
        els["phone-switch"].setAttribute("aria-checked", String(phone));
        els["phone-switch"].querySelector(".switch-text").textContent = phone ? "開" : "關";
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

    function seatOnline(index, name) {
        const seat = party && party.seats ? party.seats[index] : null;
        return Boolean(seat && seat.online && seat.name === name);
    }

    // 名單每個名字標「已加入／未加入」，手機區只寫人數。
    function renderJoined() {
        if (!served || !settings.phoneMode) {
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
        els["joined-count"].textContent = `${count}／${Core.cleanPlayers(settings.players).length}`;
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
        changed();
        toast(`${result.name} 用手機加入了`);
        return result;
    }

    function changed() {
        // 重畫設定時保留焦點在同一個選項上。
        const active = document.activeElement;
        const focusKey = active && active.dataset ? active.dataset.key : "";
        const noCategory = settings.categories.length === 0;
        settings = Core.normalize({ ...settings, players: Core.cleanPlayers(settings.players) });
        // normalize 遇到 0 個分類會改回全選；畫面上讓使用者看到「至少選一個」而不是偷偷全選。
        if (noCategory) {
            settings.categories = [];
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

    els["phone-switch"].addEventListener("click", () => {
        settings.phoneMode = !settings.phoneMode;
        save();
        renderSetup();
        els["phone-switch"].focus();
        sync();
    });

    els["party-launch"].addEventListener("click", () => {
        const go = () => window.PartyHost.launch(els["party-launch"], GAME_ID, els["party-message"], settings);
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
            + `匯入時：類別先放「天馬行空」、常見答案先填「${Core.LEGACY_HINTS.join("、")}」（題庫規定要 3 個以上，之後可以改成真的常見答案）；`
            + "和題庫重複的題目會略過。";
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

    // ---------- 遊戲狀態 ----------

    let game = null;
    let runId = "";
    let hintsOpen = false;
    let selectedKey = "";
    let applied = {};       // 手機輸入已套用到哪一次（座位 → at），避免主持人改過又被舊輸入蓋回去
    let focusAfter = "";    // 重畫後要把焦點放回哪一疊

    const qid = () => (game ? `${runId}-${Core.qidOf(game)}` : "");

    function startGame() {
        settings.players = Core.cleanPlayers(settings.players);
        if (problems().length) {
            renderSetup();
            return;
        }
        save();
        runId = Date.now().toString(36);
        game = Core.nextQuestion(Core.createGame(settings));
        if (game.status !== "answering") {
            toast("抽不到題目，請多選幾個分類");
            game = null;
            return;
        }
        newQuestion();
        show("game");
        render();
        sync();
    }

    function newQuestion() {
        hintsOpen = false;
        selectedKey = "";
        applied = {};
        // 剛換題時，舊題留在服務上的手機輸入 qid 不同，不會被套用。
    }

    function finishGame() {
        game = Core.finish(game);
        settings.used = game.used.slice(-Core.MAX_USED);
        save();
        renderResult();
        show("result");
        sync();
        els.again.focus();
    }

    function backToSetup() {
        game = null;
        show("setup");
        renderSetup();
        sync();
    }

    // ---------- 遊戲畫面 ----------

    function render() {
        if (!game) {
            return;
        }
        const status = game.status;
        const q = game.question;
        setChalk(`第 ${game.round} 題 / ${game.rounds}`, q ? Core.categoryName(q.category) : "", q ? q.text : "", STATUS_TEXT[status] || "");
        els.game.dataset.status = status;
        els["control-buttons"].querySelectorAll("[data-for]").forEach((button) => {
            button.hidden = button.dataset.for !== status;
        });
        const canHint = status === "answering" || status === "grouping";
        els["hint-toggle"].hidden = !canHint;
        els["hint-toggle"].setAttribute("aria-expanded", String(hintsOpen && canHint));
        els["hint-toggle"].querySelector("span").textContent = hintsOpen && canHint ? "收起提示" : "看提示";
        els["hint-box"].hidden = !(hintsOpen && canHint);
        if (hintsOpen && canHint) {
            els["hint-box"].textContent = q.hints && q.hints.length
                ? `常見答案（只給主持人看）：${q.hints.join("、")}`
                : "這題沒有提示答案";
        }
        els.totals.hidden = status !== "scored";
        // 題目都來自 bank.js（有 id）；找不到的（例如題庫剛被改）不顯示「這題有問題」。
        els.report.hidden = !(q && Core.QUESTIONS.some((item) => item.id === q.id));
        if (status === "answering") {
            renderAnswering();
        } else if (status === "grouping") {
            renderGrouping();
        } else if (status === "scored") {
            renderScored();
        }
        layoutNotes();
    }

    function submittedCount() {
        return Core.submittedSeats(game).filter(Boolean).length;
    }

    function renderAnswering() {
        const done = Core.submittedSeats(game);
        const count = done.filter(Boolean).length;
        els["board-note"].textContent = count === game.players.length ? "全部寫好了，可以揭曉！" : "等大家寫完，再一起揭曉！";
        els["control-note"].textContent = `${count} / ${game.players.length} 已寫好`;
        const phone = game.phoneMode && served;
        const notes = game.players.map((name, seat) => {
            const note = make("button", `note note-back paper-${paperOf(seat)}${done[seat] ? " is-done" : ""}`);
            note.type = "button";
            note.style.setProperty("--tilt", `${tiltOf(seat)}deg`);
            note.dataset.seat = String(seat);
            note.setAttribute("aria-label", `${name}：${done[seat] ? "已寫好" : "等待中"}，按一下幫他代打`);
            const head = make("span", "note-head");
            if (seat < 10) {
                head.append(keyHint(String((seat + 1) % 10)));
            }
            if (phone && seatOnline(seat, name)) {
                const tag = make("span", "note-phone");
                tag.append(icon("phone"));
                tag.title = "手機已連線";
                head.append(tag);
            }
            const status = make("span", "note-status");
            if (done[seat]) {
                status.append(icon("check"));
            }
            status.append(make("span", "", done[seat] ? "已寫好" : "等待中"));
            note.append(head, make("span", "note-name", name), status);
            note.addEventListener("click", () => openProxy(seat));
            return note;
        });
        els.notes.dataset.kind = "back";
        els.notes.replaceChildren(...notes);
    }

    // 一疊便利貼：每個人一張，最上面那張寫答案；下面放名字標籤與這題得分。
    function stackNode(group, index, interactive) {
        const stack = make("div", "stack");
        stack.dataset.key = group.key;
        stack.style.setProperty("--tilt", `${tiltOf(index)}deg`);
        const papers = make(interactive ? "div" : "div", "stack-papers");
        const behind = group.members.slice(1, 4);
        behind.forEach((member, i) => {
            const under = make("span", `paper under paper-${paperOf(member.seat)}`);
            under.style.setProperty("--i", String(i + 1));
            papers.append(under);
        });
        const top = make("span", `paper top paper-${paperOf(group.members[0].seat)}`);
        const label = make("span", "stack-label", group.label);
        label.dataset.size = chars(group.label).length > 6 ? "s" : chars(group.label).length > 3 ? "m" : "l";
        top.append(label);
        const others = Array.from(new Set(group.members.map((m) => m.text).filter((text) => text !== group.label)));
        if (others.length) {
            top.append(make("span", "stack-also", `也有：${others.join("、")}`));
        }
        papers.append(top);
        stack.append(papers);

        const tag = make("div", "stack-tag");
        const names = make("div", "tag-names");
        const canSplit = interactive && group.members.length > 1;
        group.members.forEach((member) => {
            const name = game.players[member.seat];
            if (canSplit) {
                const button = make("button", "name-chip");
                button.type = "button";
                button.dataset.split = String(member.seat);
                button.setAttribute("aria-label", `把${name}拆出來（他寫「${member.text}」）`);
                button.title = `${name} 寫「${member.text}」，點一下拆出來`;
                button.append(make("span", "", name), icon("split"));
                button.addEventListener("click", () => splitSeat(member.seat));
                names.append(button);
            } else {
                names.append(make("span", "name-plain", name));
            }
        });
        const gain = group.members.length - 1;
        const points = make("span", `tag-points${gain > 0 ? (gain > 1 ? " is-hot" : "") : " is-zero"}`, gain > 0 ? (group.members.length > 1 ? `各 +${gain} 分` : `+${gain} 分`) : "0 分");
        tag.append(names, points);
        stack.append(tag);

        if (interactive) {
            papers.tabIndex = 0;
            papers.setAttribute("role", "button");
            const selected = selectedKey === group.key;
            papers.setAttribute("aria-pressed", String(selected));
            const who = group.members.map((m) => game.players[m.seat]).join("、");
            papers.setAttribute("aria-label", `${group.label}，${who}，${group.members.length} 人。${selectedKey && !selected ? "按 M 或 Enter 把選取的那疊併進來" : selected ? "已選取，換到另一疊按 M 合併，Esc 取消" : "按 M 選這疊"}`);
            stack.classList.toggle("is-selected", selected);
            stack.classList.toggle("can-drop", Boolean(selectedKey) && !selected);
            bindDrag(papers, group.key);
        }
        return stack;
    }

    function renderGrouping() {
        els["board-note"].textContent = selectedKey
            ? `已選「${labelOf(selectedKey)}」：點另一疊合併，Esc 取消`
            : "意思一樣的拖到一起；點名字可以拆出來";
        els["control-note"].textContent = `${game.groups.length} 組答案`;
        els.notes.dataset.kind = "stack";
        els.notes.replaceChildren(...game.groups.map((group, index) => stackNode(group, index, true)));
        if (focusAfter) {
            const target = els.notes.querySelector(`.stack[data-key="${CSS.escape(focusAfter)}"] .stack-papers`);
            focusAfter = "";
            if (target) {
                target.focus();
            }
        }
    }

    function renderScored() {
        els["board-note"].textContent = Core.isLastRound(game) ? "最後一題！這題的默契分數" : "這題的默契分數";
        els["control-note"].textContent = "";
        els.next.querySelector("span").textContent = Core.isLastRound(game) ? "看結算" : "下一題";
        els.notes.dataset.kind = "stack";
        els.notes.replaceChildren(...game.groups.map((group, index) => stackNode(group, index, false)));
        const rows = Core.standings(game).map((row) => {
            const item = make("li", "total-row");
            const gain = game.points ? game.points[row.seat] : 0;
            item.append(avatar(row.name, row.seat), make("span", "total-name", row.name), make("span", `total-gain${gain ? "" : " is-zero"}`, gain ? `+${gain}` : "+0"), make("span", "total-score", String(row.score)));
            return item;
        });
        els["totals-list"].replaceChildren(...rows);
    }

    function labelOf(key) {
        const group = game && game.groups.find((item) => item.key === key);
        return group ? group.label : "";
    }

    // 依可用空間算便利貼大小：桌機一頁放完（試每一種欄數，取最大的一張）；手機固定兩欄、整頁捲動。
    function layoutNotes() {
        const box = els.notes;
        const count = box.children.length;
        if (!count) {
            return;
        }
        const narrow = matchMedia("(max-width: 760px)").matches;
        const gap = narrow ? 14 : 26;
        const kind = box.dataset.kind;
        const extra = kind === "stack" ? (narrow ? 64 : 72) : 0;
        const ratio = kind === "stack" ? 0.66 : 0.7;
        // 扣掉 .notes 的內距（左右各 8px）與一點餘裕，否則最後一張會被擠到下一排。
        const width = box.clientWidth - 20;
        let best = 0;
        let bestCols = 1;
        if (narrow) {
            bestCols = Math.min(2, count);
            best = Math.min(220, (width - gap * (bestCols - 1)) / bestCols);
        } else {
            const height = box.clientHeight - 20;
            for (let cols = 1; cols <= count; cols += 1) {
                const rows = Math.ceil(count / cols);
                const byWidth = (width - gap * (cols - 1)) / cols;
                const byHeight = ((height - gap * (rows - 1)) / rows - extra) / ratio;
                const size = Math.min(byWidth, byHeight, kind === "stack" ? 290 : 250);
                if (size > best + 0.5) {
                    best = size;
                    bestCols = cols;
                }
            }
        }
        box.style.setProperty("--note-w", `${Math.floor(Math.max(110, best))}px`);
        box.style.setProperty("--cols", String(bestCols));
        box.style.setProperty("--gap", `${gap}px`);
    }

    window.addEventListener("resize", () => {
        if (document.body.dataset.view === "game") {
            layoutNotes();
        }
    });

    // ---------- 作答中 ----------

    function toggleHints() {
        if (!game || (game.status !== "answering" && game.status !== "grouping")) {
            return;
        }
        hintsOpen = !hintsOpen;
        render();
    }

    function askReveal() {
        if (!game || game.status !== "answering") {
            return;
        }
        const done = Core.submittedSeats(game);
        const missing = game.players.filter((_, seat) => !done[seat]);
        if (missing.length) {
            els["reveal-text"].textContent = `${missing.join("、")} 還沒寫（${missing.length} 人），揭曉後沒寫的人這題 0 分。`;
            els["reveal-dialog"].returnValue = "";
            els["reveal-dialog"].showModal();
            return;
        }
        doReveal();
    }

    let revealByKey = false;
    els["reveal-dialog"].addEventListener("close", () => {
        if (revealByKey) {
            revealByKey = false;
            return;
        }
        if (els["reveal-dialog"].returnValue === "reveal") {
            doReveal();
        }
    });

    function doReveal() {
        if (!game || game.status !== "answering") {
            return;
        }
        game = Core.closeAnswers(game);
        selectedKey = "";
        render();
        sync();
        const first = els.notes.querySelector(".stack-papers");
        if (first) {
            first.focus();
        }
    }

    function swap() {
        if (!game || game.status !== "answering") {
            return;
        }
        const next = Core.swapQuestion(game);
        if (next === game) {
            toast("沒有別的題目可以換了");
            return;
        }
        const had = submittedCount();
        game = next;
        newQuestion();
        render();
        sync();
        toast(had ? "換了一題，剛才寫的答案清掉了" : "換了一題");
    }

    // 主持人代打：一次一位，送出後換下一位沒寫的人。
    let proxySeat = 0;

    function openProxy(seat) {
        if (!game || game.status !== "answering") {
            return;
        }
        const done = Core.submittedSeats(game);
        if (!Number.isInteger(seat)) {
            seat = done.indexOf(false);
            if (seat < 0) {
                seat = 0;
            }
        }
        if (seat >= game.players.length) {
            return;
        }
        proxySeat = seat;
        renderProxy();
        if (!els["proxy-dialog"].open) {
            els["proxy-dialog"].showModal();
        }
        els["proxy-input"].focus();
    }

    function renderProxy() {
        const done = Core.submittedSeats(game);
        els["proxy-seats"].replaceChildren(...game.players.map((name, seat) => {
            const button = make("button", `proxy-seat${done[seat] ? " is-done" : ""}`);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(seat === proxySeat));
            button.append(avatar(name, seat), make("span", "", name), make("small", "", done[seat] ? "已寫好" : "未寫"));
            button.addEventListener("click", () => {
                proxySeat = seat;
                renderProxy();
                els["proxy-input"].focus();
            });
            return button;
        }));
        const name = game.players[proxySeat];
        const has = done[proxySeat];
        els["proxy-label"].textContent = has ? `${name} 已寫好；要改的話重新輸入` : `幫 ${name} 輸入答案（1～12 字）`;
        els["proxy-input"].value = "";
        els["proxy-error"].textContent = "";
        els["proxy-clear"].disabled = !has;
        updateProxyCount();
    }

    function updateProxyCount() {
        const length = chars(els["proxy-input"].value.trim()).length;
        els["proxy-count"].textContent = `${length} / ${Core.MAX_ANSWER}`;
        els["proxy-count"].classList.toggle("is-over", length > Core.MAX_ANSWER);
    }

    function applyMask() {
        els["proxy-input"].classList.toggle("is-masked", els["proxy-mask"].checked);
    }

    els["proxy-input"].addEventListener("input", updateProxyCount);
    els["proxy-mask"].addEventListener("change", applyMask);
    applyMask();

    els["proxy-close"] = $("proxy-close");
    els["proxy-close"].addEventListener("click", () => els["proxy-dialog"].close());

    els["proxy-form"].addEventListener("submit", (event) => {
        event.preventDefault();
        const next = Core.submit(game, proxySeat, els["proxy-input"].value);
        if (next === game) {
            els["proxy-error"].textContent = `答案要 ${Core.MIN_ANSWER}～${Core.MAX_ANSWER} 字，不能只有符號`;
            els["proxy-input"].focus();
            return;
        }
        const name = game.players[proxySeat];
        game = next;
        render();
        sync();
        const done = Core.submittedSeats(game);
        const after = done.findIndex((value, seat) => !value && seat > proxySeat);
        const any = after >= 0 ? after : done.indexOf(false);
        if (any < 0) {
            els["proxy-dialog"].close();
            toast(`${name} 寫好了；全部寫好，可以揭曉`);
            els.reveal.focus();
            return;
        }
        proxySeat = any;
        renderProxy();
        els["proxy-input"].focus();
        toast(`${name} 寫好了`);
    });

    els["proxy-input"].addEventListener("keydown", (event) => {
        // 注音選字時的 Enter 不要送出。
        if ((event.code === "Enter" || event.code === "NumpadEnter") && event.isComposing) {
            event.stopPropagation();
        }
    });

    els["proxy-clear"].addEventListener("click", () => {
        const next = Core.withdraw(game, proxySeat);
        if (next !== game) {
            game = next;
            render();
            sync();
            toast(`清掉了 ${game.players[proxySeat]} 的答案`);
        }
        renderProxy();
        els["proxy-input"].focus();
    });

    // ---------- 分組中：合併、拆組、拖曳 ----------

    function mergeInto(fromKey, toKey) {
        if (!game || game.status !== "grouping" || !fromKey || !toKey || fromKey === toKey) {
            return;
        }
        const from = labelOf(fromKey);
        const to = labelOf(toKey);
        game = Core.merge(game, fromKey, toKey);
        selectedKey = "";
        focusAfter = toKey;
        render();
        sync();
        toast(`「${from}」併進「${to}」`);
    }

    function pick(key) {
        if (!game || game.status !== "grouping") {
            return;
        }
        if (!selectedKey) {
            selectedKey = key;
        } else if (selectedKey === key) {
            selectedKey = "";
        } else {
            mergeInto(selectedKey, key);
            return;
        }
        focusAfter = key;
        render();
    }

    function splitSeat(seat) {
        if (!game || game.status !== "grouping") {
            return;
        }
        game = Core.split(game, seat);
        selectedKey = "";
        focusAfter = `split-${seat}`;
        render();
        sync();
        toast(`把 ${game.players[seat]} 拆出來了`);
    }

    function resetGroups() {
        if (!game || game.status !== "grouping") {
            return;
        }
        game = Core.resetGroups(game);
        selectedKey = "";
        render();
        sync();
        toast("回到自動分組");
    }

    function confirmScore() {
        if (!game || game.status !== "grouping") {
            return;
        }
        game = Core.applyRound(game);
        selectedKey = "";
        render();
        sync();
        els.next.focus();
    }

    function nextRound() {
        if (!game || game.status !== "scored") {
            return;
        }
        if (Core.isLastRound(game)) {
            finishGame();
            return;
        }
        const next = Core.nextQuestion(game);
        if (next === game) {
            toast("抽不到題目了，直接結算");
            finishGame();
            return;
        }
        game = next;
        newQuestion();
        render();
        sync();
    }

    // 滑鼠與觸控拖曳：按住一疊拖到另一疊放開＝合併；沒拖動就當成點一下（選取／合併）。
    function bindDrag(papers, key) {
        papers.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) {
                return;
            }
            const stack = papers.closest(".stack");
            const startX = event.clientX;
            const startY = event.clientY;
            let dragging = false;
            let target = null;
            try {
                papers.setPointerCapture(event.pointerId);
            } catch (error) {
                // 沒辦法捕捉（例如合成事件）時照樣可以拖，只是指標離開這疊就收不到移動。
            }
            const move = (ev) => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                if (!dragging && Math.hypot(dx, dy) > 6) {
                    dragging = true;
                    stack.classList.add("is-dragging");
                    els.notes.classList.add("is-dragging");
                }
                if (!dragging) {
                    return;
                }
                ev.preventDefault();
                stack.style.setProperty("--dx", `${dx}px`);
                stack.style.setProperty("--dy", `${dy}px`);
                // 拖著的那疊跟著指標走，找底下是哪一疊時先讓它不擋。
                stack.style.pointerEvents = "none";
                const hit = document.elementFromPoint(ev.clientX, ev.clientY);
                stack.style.pointerEvents = "";
                const over = hit && hit.closest ? hit.closest(".stack") : null;
                const next = over && over !== stack ? over : null;
                if (next !== target) {
                    if (target) {
                        target.classList.remove("is-target");
                    }
                    target = next;
                    if (target) {
                        target.classList.add("is-target");
                    }
                }
            };
            const end = (ev) => {
                papers.removeEventListener("pointermove", move);
                papers.removeEventListener("pointerup", end);
                papers.removeEventListener("pointercancel", end);
                els.notes.classList.remove("is-dragging");
                if (!dragging) {
                    if (ev.type === "pointerup") {
                        pick(key);
                    }
                    return;
                }
                stack.classList.remove("is-dragging");
                stack.style.removeProperty("--dx");
                stack.style.removeProperty("--dy");
                if (target && ev.type === "pointerup") {
                    target.classList.remove("is-target");
                    mergeInto(key, target.dataset.key);
                } else if (target) {
                    target.classList.remove("is-target");
                }
            };
            papers.addEventListener("pointermove", move);
            papers.addEventListener("pointerup", end);
            papers.addEventListener("pointercancel", end);
        });
    }

    // ---------- 結算 ----------

    function renderResult() {
        const done = game.history.length;
        setChalk("默契大考驗", `${game.players.length} 人`, done ? `${done} 題完成！` : "這局提早結束", STATUS_TEXT.finished);
        const info = Core.summary(game);
        const max = Math.max(1, ...info.standings.map((row) => row.score));
        els["rank-list"].replaceChildren(...info.standings.map((row, index) => {
            const item = make("li", `rank-row${index === 0 && row.score > 0 ? " is-top" : ""}`);
            const bar = make("span", "rank-bar");
            const fill = make("span", "rank-fill");
            fill.style.width = `${Math.max(row.score ? 6 : 0, (row.score / max) * 100)}%`;
            bar.append(fill);
            const name = make("span", "rank-name");
            name.append(make("strong", "", row.name), make("small", "", `${row.matched} 題和別人一樣`));
            item.append(make("span", "rank-no", String(row.rank)), avatar(row.name, row.seat), name, bar, make("span", "rank-score", `${row.score} 分`));
            return item;
        }));
        const card = els["pair-card"];
        const pair = info.bestPair;
        if (pair) {
            const faces = make("div", "pair-faces");
            faces.append(avatar(pair.names[0], pair.seats[0]), make("span", "pair-amp", "&"), avatar(pair.names[1], pair.seats[1]));
            card.replaceChildren(make("p", "pair-label", "最有默契的一對"), make("p", "pair-names", `${pair.names[0]} & ${pair.names[1]}`), make("p", "pair-count", `${pair.count} 題一樣`), faces);
        } else {
            card.replaceChildren(make("p", "pair-label", "最有默契的一對"), make("p", "pair-names is-none", "這局沒有人寫得一樣"), make("p", "pair-count", done ? "下次再接再厲！" : "還沒有計分的題目"));
        }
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
        const names = view === "setup" || !game ? Core.cleanPlayers(settings.players) : game.players;
        const state = { phase: "setup", qid: "", accepting: false, once: false, seats: names.map((name) => ({ name })), public: { phase: "setup" }, private: {} };
        // 開了手機作答、還在設定名單時，手機可以自己輸入名字加入。
        state.join = settings.phoneMode && view === "setup" ? { max: Core.MAX_PLAYERS } : null;
        if (game && (view === "game" || view === "result")) {
            const pub = Core.publicView(game);
            state.phase = pub.phase;
            state.qid = qid();
            state.accepting = pub.accepting;
            if (game.status === "finished") {
                const info = Core.summary(game);
                pub.bestPair = info.bestPair;
                pub.done = game.history.length;
            }
            state.public = pub;
            // 答案只放 private：每支手機只拿到自己座位那一份。
            state.private = Core.privateFor(game);
        }
        link.push(state);
    }

    function onParty() {
        if (document.body.dataset.view === "setup") {
            renderJoined();
            return;
        }
        if (!game || game.status !== "answering" || !party) {
            return;
        }
        const current = qid();
        let changedAny = false;
        if (party.inputs && party.game && party.game.qid === current) {
            for (const [seat, item] of Object.entries(party.inputs)) {
                if (!item || item.qid !== current || applied[seat] === item.at) {
                    continue;
                }
                applied[seat] = item.at;
                const next = Core.submit(game, Number(seat), item.value);
                if (next !== game) {
                    game = next;
                    changedAny = true;
                }
            }
        }
        if (changedAny) {
            sync();
        }
        if (!els["proxy-dialog"].open) {
            render();
        } else if (changedAny) {
            render();
        }
    }

    // ---------- 事件 ----------

    els.start.addEventListener("click", startGame);
    els.reveal.addEventListener("click", askReveal);
    els.swap.addEventListener("click", swap);
    els.proxy.addEventListener("click", () => openProxy());
    els["hint-toggle"].addEventListener("click", toggleHints);
    els.reset.addEventListener("click", resetGroups);
    els.confirm.addEventListener("click", confirmScore);
    els.next.addEventListener("click", nextRound);
    els.again.addEventListener("click", startGame);
    els["to-setup"].addEventListener("click", backToSetup);

    function openQuit() {
        if (!game || document.body.dataset.view !== "game") {
            return;
        }
        els["quit-dialog"].returnValue = "";
        els["quit-dialog"].showModal();
    }

    els.quit.addEventListener("click", openQuit);
    // 用鍵盤確認時在 keydown 裡直接結算並記旗標：避免 Enter 同時按到對話框裡有焦點的「繼續玩」把 returnValue 蓋掉。
    let quitByKey = false;
    els["quit-dialog"].addEventListener("close", () => {
        // 鍵盤確認時已經在 keydown 裡直接結算（不等非同步的 close 事件），這裡跳過。
        if (quitByKey) {
            quitByKey = false;
            return;
        }
        if (els["quit-dialog"].returnValue === "end") {
            finishGame();
        }
    });

    function openKeys() {
        els["keys-dialog"].showModal();
    }
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "Numpad0"];

    function moveStackFocus(step) {
        const list = Array.from(els.notes.querySelectorAll(".stack-papers"));
        if (!list.length) {
            return;
        }
        const index = list.indexOf(document.activeElement);
        const next = index < 0 ? 0 : (index + step + list.length) % list.length;
        list[next].focus();
    }

    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const enter = code === "Enter" || code === "NumpadEnter";
        if (els["keys-dialog"].open) {
            if (event.key === "?") {
                event.preventDefault();
                els["keys-dialog"].close();
            }
            return;
        }
        if (els["quit-dialog"].open) {
            if ((enter || code === "KeyQ") && !event.repeat) {
                event.preventDefault();
                quitByKey = true;
                els["quit-dialog"].close("end");
                finishGame();
            }
            return;
        }
        if (els["reveal-dialog"].open) {
            if (enter && !event.repeat && !(event.target.closest && event.target.closest("button"))) {
                event.preventDefault();
                revealByKey = true;
                els["reveal-dialog"].close("reveal");
                doReveal();
            }
            return;
        }
        if (els["proxy-dialog"].open || els["import-dialog"].open) {
            return;
        }
        const view = document.body.dataset.view;
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a");
        const onStack = target.classList && target.classList.contains("stack-papers");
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
                openQuit();
            }
            return;
        }
        if (code === "KeyH") {
            if (take()) {
                toggleHints();
            }
            return;
        }
        const status = game.status;
        if (status === "answering") {
            if (enter && !onButton) {
                if (take()) {
                    askReveal();
                }
            } else if (code === "KeyX") {
                if (take()) {
                    swap();
                }
            } else if (code === "KeyD") {
                if (take()) {
                    openProxy();
                }
            } else {
                let index = DIGITS.indexOf(code);
                if (index < 0) {
                    index = NUMPAD.indexOf(code);
                }
                if (index >= 0 && index < game.players.length && take()) {
                    openProxy(index);
                }
            }
            return;
        }
        if (status === "grouping") {
            // 在一疊上：M／空白鍵選取或合併；已選好一疊時 Enter 也是合併，沒選時 Enter＝確定計分。
            if (onStack && (code === "KeyM" || code === "Space" || (enter && selectedKey))) {
                if (take()) {
                    pick(target.closest(".stack").dataset.key);
                }
            } else if (code === "KeyM") {
                if (take()) {
                    moveStackFocus(0);
                }
            } else if (code === "Escape" && selectedKey) {
                if (take()) {
                    const key = selectedKey;
                    selectedKey = "";
                    focusAfter = key;
                    render();
                }
            } else if (code === "ArrowRight" || code === "ArrowDown") {
                if (take()) {
                    moveStackFocus(1);
                }
            } else if (code === "ArrowLeft" || code === "ArrowUp") {
                if (take()) {
                    moveStackFocus(-1);
                }
            } else if (code === "KeyZ") {
                if (take()) {
                    resetGroups();
                }
            } else if (enter && (!onButton || onStack)) {
                if (take()) {
                    confirmScore();
                }
            }
            return;
        }
        if (status === "scored") {
            if (code === "KeyN" || code === "ArrowRight" || (enter && !onButton)) {
                if (take()) {
                    nextRound();
                }
            }
        }
    });

    renderSetup();
    show("setup");
    sync();
    openImport();

    // 測試用：讀目前狀態。
    window.SyncApp = {
        get game() { return game; },
        get settings() { return settings; },
        get legacyCustom() { return legacyText; },
        get party() { return party; },
        get selected() { return selectedKey; },
        get qid() { return qid(); }
    };
})();
