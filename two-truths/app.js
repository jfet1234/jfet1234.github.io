/*
 * 兩真一假主畫面：設定、準備（建檔＋主持人代打）、投票（主持人代投）、揭曉動畫（蓋章、紅線、得分）、結算、手機連線；
 * 編輯題庫（靈感題）與代打框靈感提示旁的「這題有問題」。
 * 規則在 core.js（TruthsCore）；這裡只管畫面、儲存與連線。
 */
(() => {
    "use strict";

    const Core = window.TruthsCore;
    const STORE_KEY = "two_truths_v1";
    const GAME_ID = "two-truths";
    // 打包成獨立網站（build_netlify.py 加 data-standalone）時只在大螢幕玩：沒有手機連線、題庫管理，主持人代打、代投。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    const DOT_COUNT = 6;
    const $ = (id) => document.getElementById(id);

    const el = {};
    [
        "eyebrow", "title", "end-button", "status-pill", "setup", "writing", "case", "finished",
        "player-list", "player-count", "add-player", "order-list", "rounds-list", "option-note",
        "setup-qr", "phone-status", "phone-url", "phone-start", "phone-message", "setup-problem", "start-button",
        "writing-sub", "folders", "writing-phone", "writing-qr", "writing-phone-text", "begin-problem", "begin-button", "proxy-button",
        "case-title", "evidence", "strings", "cards", "groups", "voters-block", "voters", "case-bar",
        "author-dot", "author-name", "author-text", "author-points", "case-phone", "case-qr", "case-phone-text",
        "vote-button", "reveal-button", "next-button", "next-label", "case-hint",
        "ranking", "award-liar", "award-detective", "again-button", "back-button",
        "proxy-dialog", "proxy-form", "proxy-title", "proxy-who", "proxy-warn", "proxy-rows", "proxy-prompt", "proxy-prompt-next", "proxy-prompt-report", "bank-edit",
        "proxy-problem", "proxy-clear", "vote-dialog", "vote-who", "vote-choices", "quit-dialog", "keys-dialog", "toast"
    ].forEach((id) => {
        el[id] = $(id);
    });

    // ---------- 設定與儲存 ----------

    function served() {
        return Boolean(window.PartyHost) && (PartyHost.served() || location.pathname.startsWith(`/${GAME_ID}/`));
    }

    function load() {
        const carry = served() ? PartyHost.takeCarry() : null;
        if (carry) {
            return { settings: Core.normalize(carry), draft: null };
        }
        try {
            const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
            // 編輯中的名單照原樣存（可能有空白），讀回時名單有效就用整理過的。
            return { settings: Core.normalize(raw), draft: null };
        } catch (error) {
            return { settings: Core.createSettings(), draft: null };
        }
    }

    let settings = load().settings;
    // 聚會手機服務最近一次的狀態（名單標「已加入」也要用，所以放在最前面）。
    let partyState = null;
    let draft = settings.players.slice();

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ ...settings, players: draft }));
        } catch (error) {
            // 無痕模式存不了，只是下次要重設。
        }
    }
    save();

    // ---------- 遊戲狀態（只放記憶體） ----------

    let game = null;
    let revealPlayed = "";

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

    function dot(seat, big) {
        const node = make("span", `dot dot-${seat % DOT_COUNT}${big ? " dot-big" : ""}`);
        node.setAttribute("aria-hidden", "true");
        return node;
    }

    function key(text) {
        return make("kbd", "key", text);
    }

    function names(seats) {
        return seats.map((seat) => game.players[seat]).join("、");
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

    function view() {
        if (!game) {
            return "setup";
        }
        if (game.phase === "writing") {
            return "writing";
        }
        return game.phase === "finished" ? "finished" : "case";
    }

    function show() {
        const current = view();
        document.body.dataset.view = current;
        document.body.dataset.phase = game ? game.phase : "setup";
        ["setup", "writing", "case", "finished"].forEach((id) => {
            el[id].hidden = id !== current;
        });
        el["end-button"].hidden = current === "setup";
    }

    function setHeader(eyebrow, title, pill) {
        el.eyebrow.textContent = `兩真一假 · ${eyebrow}`;
        el.title.textContent = title;
        el["status-pill"].textContent = pill || "";
        el["status-pill"].hidden = !pill;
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

    function segmented(box, items, current, onPick) {
        const buttons = items.map((item) => {
            const button = make("button", "segment", item.label);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(current === item.value));
            button.addEventListener("click", () => onPick(item.value));
            return button;
        });
        box.replaceChildren(...buttons);
    }

    function renderOptions() {
        segmented(el["order-list"], [{ value: "seat", label: "座位順序" }, { value: "random", label: "隨機" }], settings.order, (value) => {
            settings.order = value;
            save();
            renderOptions();
        });
        segmented(el["rounds-list"], [{ value: 1, label: "1 輪" }, { value: 2, label: "2 輪" }], settings.rounds, (value) => {
            settings.rounds = value;
            save();
            renderOptions();
        });
        el["option-note"].textContent = settings.rounds === 2
            ? "2 輪：每個人出完一次題後，大家重新寫三件事再出一輪。"
            : "1 輪：寫好的人每人出一次題。";
    }

    function renderSetupStatus() {
        const problems = Core.validate({ players: draft, order: settings.order, rounds: settings.rounds });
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

    // ---------- 流程 ----------

    function startGame() {
        if (Core.validate({ players: draft, order: settings.order, rounds: settings.rounds }).length) {
            return;
        }
        draft = Core.cleanPlayers(draft);
        settings.players = draft.slice();
        save();
        game = Core.createGame(settings);
        processed = {};
        render();
    }

    function beginTurns() {
        if (!game || !Core.canStart(game)) {
            return;
        }
        game = Core.startTurn(game);
        render();
    }

    function revealNow() {
        if (!game || game.phase !== "voting") {
            return;
        }
        game = Core.applyReveal(game);
        render();
    }

    function nextTurn() {
        if (!game || game.phase !== "revealed") {
            return;
        }
        game = Core.nextTurn(game);
        render();
    }

    function playAgain() {
        if (!game || game.phase !== "finished") {
            return;
        }
        game = Core.createGame(settings);
        processed = {};
        render();
    }

    function backToSetup() {
        game = null;
        closeDialogs();
        renderPlayers();
        renderOptions();
        render();
    }

    function closeDialogs() {
        [el["proxy-dialog"], el["vote-dialog"]].forEach((dialog) => {
            if (dialog.open) {
                dialog.close();
            }
        });
    }

    // ---------- 畫面 ----------

    function render() {
        show();
        if (!game) {
            setHeader("設定", "案件設定", "");
        } else if (game.phase === "writing") {
            renderWriting();
        } else if (game.phase === "finished") {
            renderFinished();
        } else {
            renderCase();
        }
        renderPhone();
        pushParty();
    }

    function roundPrefix() {
        return game.rounds > 1 ? `第 ${game.round} 輪・` : "";
    }

    function renderWriting() {
        const ready = Core.readyCount(game);
        setHeader(game.round > 1 ? `第 ${game.round} 輪準備` : "準備", game.round > 1 ? "重新建立每個人的檔案" : "建立每個人的檔案", `${ready} / ${game.players.length} 已寫好`);
        el["writing-sub"].textContent = game.round > 1
            ? `第 ${game.round} 輪：大家重新寫三件事（不能用上一輪的）。至少 ${Core.MIN_READY} 人寫好才能開始。`
            : `至少 ${Core.MIN_READY} 人寫好才能開始；開始後還沒寫的人這一輪不出題，但可以投票。`;
        const online = onlineSeats();
        const folders = Core.readyList(game).map((item) => {
            const li = make("li", `folder-item${item.ready ? " is-ready" : ""}`);
            const button = make("button", "folder");
            button.type = "button";
            button.dataset.seat = String(item.seat);
            button.setAttribute("aria-label", `${item.name}：${item.ready ? "已建檔" : "還沒寫"}，點一下由主持人代打`);
            button.append(make("span", "folder-tab"), make("span", "folder-name", item.name), make("span", "folder-sub", online.has(item.seat) ? "手機已連線" : "個人檔案"));
            if (item.ready) {
                button.append(make("span", "stamp-done", "已建檔"));
            }
            if (item.seat < 9) {
                button.append(make("kbd", "key folder-key", String(item.seat + 1)));
            }
            button.addEventListener("click", () => openProxy(item.seat));
            li.append(button);
            return li;
        });
        el.folders.replaceChildren(...folders);
        el.folders.classList.toggle("is-many", game.players.length > 6);
        el.folders.classList.toggle("is-crowd", game.players.length > 8);
        const can = Core.canStart(game);
        el["begin-button"].disabled = !can;
        el["begin-problem"].textContent = can
            ? `${ready} 人會出題${ready < game.players.length ? "；其他人還可以繼續寫" : ""}`
            : `還要 ${Core.MIN_READY - ready} 人寫好才能開始`;
    }

    function statementSize(text) {
        const length = Array.from(text).length;
        if (length > 28) {
            return "is-long";
        }
        return length > 16 ? "is-mid" : "";
    }

    function renderCase() {
        const author = Core.currentAuthor(game);
        const entry = game.entries[author];
        const revealed = game.phase === "revealed";
        const result = revealed ? game.lastReveal : null;
        const authorName = game.players[author];
        setHeader(revealed ? "揭曉" : "投票中", "偵探辦案板", `${roundPrefix()}第 ${game.turn + 1} 位（共 ${game.queue.length} 位）`);
        el["case-title"].textContent = `${authorName} 的三份證詞`;
        el.case.classList.toggle("is-revealed", revealed);

        const cards = entry.statements.map((text, index) => {
            const isFalse = revealed && index === result.falseIndex;
            const li = make("li", `card${isFalse ? " is-false" : ""}${revealed && !isFalse ? " is-true" : ""}`);
            li.dataset.index = String(index);
            li.append(make("span", "card-letter", Core.LETTERS[index]), make("p", `card-text ${statementSize(text)}`, text));
            if (isFalse) {
                li.append(make("span", "stamp-false", "假"));
            }
            if (revealed) {
                li.append(make("span", "pin"));
            }
            return li;
        });
        el.cards.replaceChildren(...cards);

        el["author-dot"].className = `dot dot-big dot-${author % DOT_COUNT}`;
        el["author-name"].textContent = authorName;
        el["author-name"].classList.toggle("is-long", Array.from(authorName).length > 5);

        const status = Core.voteStatus(game);
        const votedCount = status.filter((item) => item.voted).length;
        el["vote-button"].hidden = revealed;
        el["reveal-button"].hidden = revealed;
        el["next-button"].hidden = !revealed;
        el["voters-block"].hidden = revealed;
        el.groups.hidden = !revealed;

        if (!revealed) {
            const voters = status.map((item) => {
                const li = make("li", `voter${item.voted ? " is-voted" : ""}`);
                const chip = make("span", `chip chip-${item.seat % DOT_COUNT}`);
                chip.append(dot(item.seat), make("span", "chip-name", item.name));
                li.append(chip, make("span", "voter-state", item.voted ? "已投" : "未投"));
                return li;
            });
            el.voters.replaceChildren(...voters);
            el["case-bar"].textContent = `${votedCount} / ${status.length} 已投　·　出題者不能投票　·　揭曉前可改`;
            el["author-text"].textContent = votedCount < status.length ? "請靜候偵探們的投票" : "大家都投好了，可以揭曉";
            el["author-points"].hidden = true;
            el["reveal-button"].disabled = false;
            el["case-hint"].textContent = votedCount ? "主持人確認後才揭曉" : "還沒有人投票：可以先等一下，或主持人代投";
            el.groups.replaceChildren();
            el.strings.replaceChildren();
            revealPlayed = "";
            return;
        }

        renderGroups(result);
        const fooled = result.fooled;
        const correct = result.correct;
        const parts = [`投票：${Core.LETTERS[result.falseIndex]} ${correct.length} 票`];
        parts.push(correct.length ? `${names(correct)}各 +1` : "沒有人猜中");
        parts.push(fooled.length ? `${authorName} 騙到${names(fooled)} +${fooled.length}` : `${authorName} 沒騙到人`);
        const missing = status.filter((item) => !item.voted).map((item) => item.seat);
        if (missing.length) {
            parts.push(`沒投：${names(missing)}`);
        }
        el["case-bar"].textContent = parts.join("　|　");
        el["author-text"].textContent = fooled.length ? `騙到${names(fooled)}` : "這次沒騙到人";
        el["author-points"].textContent = `+${fooled.length}`;
        el["author-points"].hidden = false;
        let label = "看結算";
        if (game.turn + 1 < game.queue.length) {
            label = "下一位";
        } else if (game.round < game.rounds) {
            label = `第 ${game.round + 1} 輪：重新建檔`;
        }
        el["next-label"].textContent = label;
        el["case-hint"].textContent = "";
    }

    // 揭曉：投票者依選的那件分成三群，排在各自證詞的正下方；紅線從證詞下緣的圖釘拉到每個人，不會交叉。
    function renderGroups(result) {
        const key = `${game.round}-${game.turn}`;
        const animate = revealPlayed !== key;
        revealPlayed = key;
        el.case.classList.toggle("is-animating", animate);
        let order = 0;
        const groups = Core.LETTERS.map((letter, index) => {
            const group = make("ol", "group");
            group.dataset.index = String(index);
            const count = Object.values(result.votes).filter((choice) => choice === index).length;
            group.dataset.label = `投 ${letter}（${count} 人）`;
            Object.keys(result.votes).map(Number).filter((seat) => result.votes[String(seat)] === index).forEach((seat) => {
                const hit = index === result.falseIndex;
                const li = make("li", `tag chip chip-${seat % DOT_COUNT}${hit ? " is-hit" : ""}`);
                li.style.setProperty("--d", `${0.7 + order * 0.28}s`);
                li.dataset.seat = String(seat);
                li.append(dot(seat), make("span", "chip-name", game.players[seat]), make("span", "tag-letter", letter));
                if (hit) {
                    li.append(make("span", "tag-point", "+1"));
                }
                group.append(li);
                order += 1;
            });
            return group;
        });
        el.groups.replaceChildren(...groups);
        el.groups.style.setProperty("--end", `${0.7 + order * 0.28 + 0.2}s`);
        requestAnimationFrame(drawStrings);
    }

    function drawStrings() {
        const svg = el.strings;
        if (!game || game.phase !== "revealed") {
            svg.replaceChildren();
            return;
        }
        const box = el.evidence.getBoundingClientRect();
        svg.setAttribute("viewBox", `0 0 ${Math.max(1, box.width)} ${Math.max(1, box.height)}`);
        svg.setAttribute("width", String(box.width));
        svg.setAttribute("height", String(box.height));
        const ns = "http://www.w3.org/2000/svg";
        const lines = [];
        el.groups.querySelectorAll(".tag").forEach((tag) => {
            const index = Number(tag.parentElement.dataset.index);
            const pin = el.cards.children[index].querySelector(".pin");
            if (!pin) {
                return;
            }
            const p = pin.getBoundingClientRect();
            const t = tag.getBoundingClientRect();
            const line = document.createElementNS(ns, "line");
            line.setAttribute("x1", String(p.left + p.width / 2 - box.left));
            line.setAttribute("y1", String(p.top + p.height / 2 - box.top));
            line.setAttribute("x2", String(t.left + t.width / 2 - box.left));
            line.setAttribute("y2", String(t.top - box.top + 2));
            line.setAttribute("pathLength", "1");
            line.setAttribute("class", "string");
            line.style.setProperty("--d", tag.style.getPropertyValue("--d"));
            lines.push(line);
        });
        svg.replaceChildren(...lines);
    }

    window.addEventListener("resize", () => {
        if (game && game.phase === "revealed") {
            el.case.classList.remove("is-animating");
            drawStrings();
        }
    });

    // 結算的兩個獎：從 history 算（騙到幾人、猜中幾次），同分一起列。
    function awards() {
        const fooled = game.players.map(() => 0);
        const correct = game.players.map(() => 0);
        game.history.forEach((item) => {
            fooled[item.author] += item.fooled.length;
            item.correct.forEach((seat) => {
                correct[seat] += 1;
            });
        });
        const best = (list) => {
            const top = Math.max(0, ...list);
            return { top, seats: top > 0 ? list.map((value, seat) => (value === top ? seat : -1)).filter((seat) => seat >= 0) : [] };
        };
        return { liar: best(fooled), detective: best(correct) };
    }

    function renderFinished() {
        setHeader("結算", "案件結案", "全部完成");
        const list = Core.standings(game);
        const rows = list.map((item) => {
            const li = make("li", `rank-row${item.rank <= 3 ? ` is-top is-rank-${item.rank}` : ""}`);
            li.append(make("span", "rank-no", String(item.rank)), dot(item.seat), make("span", "rank-name", item.name), make("span", "rank-score", `${item.score} 分`));
            return li;
        });
        el.ranking.replaceChildren(...rows);
        el.ranking.classList.toggle("is-many", list.length > 8);
        const prize = awards();
        el["award-liar"].textContent = prize.liar.seats.length ? `${names(prize.liar.seats)}（騙到 ${prize.liar.top} 人）` : "這場沒有人騙到人";
        el["award-detective"].textContent = prize.detective.seats.length ? `${names(prize.detective.seats)}（猜中 ${prize.detective.top} 次）` : "這場沒有人猜中";
    }

    // ---------- 主持人代打 ----------

    let proxySeat = -1;
    let proxyFalse = null;
    let proxyPrompt = "";

    function openProxy(seat) {
        if (!game || game.phase !== "writing") {
            return;
        }
        let target = seat;
        if (!Number.isInteger(target) || target < 0 || target >= game.players.length) {
            const first = game.entries.findIndex((entry) => !entry);
            target = first >= 0 ? first : 0;
        }
        pickProxy(target);
        showPrompt(Core.randomPrompt(Math.random, proxyPrompt));
        el["proxy-problem"].textContent = "";
        el["proxy-dialog"].showModal();
        const first = el["proxy-rows"].querySelector("input");
        if (first) {
            first.focus();
        }
    }

    function pickProxy(seat) {
        proxySeat = seat;
        proxyFalse = null;
        const name = game.players[seat];
        el["proxy-title"].textContent = `替${name}輸入三件事`;
        const ready = Boolean(game.entries[seat]);
        el["proxy-warn"].hidden = !ready;
        el["proxy-warn"].textContent = ready ? `${name}已經建檔（內容保密不顯示）。重新輸入並儲存會蓋掉原本的三件事。` : "";
        el["proxy-clear"].hidden = !ready;
        const who = game.players.map((player, index) => {
            const button = make("button", `who${game.entries[index] ? " is-ready" : ""}`, player);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(index === seat));
            if (game.entries[index]) {
                button.append(make("small", "", "已建檔"));
            }
            button.addEventListener("click", () => {
                pickProxy(index);
                el["proxy-problem"].textContent = "";
            });
            return button;
        });
        el["proxy-who"].replaceChildren(...who);
        const rows = Core.LETTERS.map((letter, index) => {
            const row = make("div", "proxy-row");
            const id = `proxy-text-${index}`;
            const label = make("label", "proxy-letter", letter);
            label.htmlFor = id;
            const input = make("input", "proxy-input");
            input.id = id;
            input.type = "text";
            input.maxLength = Core.MAX_STATEMENT;
            input.autocomplete = "off";
            input.placeholder = ["例如：我曾經在日本迷路三小時", "例如：我會用左手寫字", "例如：我國小當過班長"][index];
            input.setAttribute("aria-label", `第 ${letter} 件事`);
            const pick = make("button", "false-pick");
            pick.type = "button";
            pick.setAttribute("role", "radio");
            pick.setAttribute("aria-checked", "false");
            pick.setAttribute("aria-label", `${letter} 這件是假的`);
            pick.append(make("span", "false-ring"), make("span", "false-text", "這件是假的"));
            pick.addEventListener("click", () => {
                proxyFalse = index;
                el["proxy-rows"].querySelectorAll(".proxy-row").forEach((node, i) => {
                    node.classList.toggle("is-false", i === index);
                    node.querySelector(".false-pick").setAttribute("aria-checked", String(i === index));
                });
            });
            row.append(label, input, pick);
            return row;
        });
        el["proxy-rows"].replaceChildren(...rows);
    }

    function saveProxy() {
        const texts = [...el["proxy-rows"].querySelectorAll(".proxy-input")].map((input) => input.value);
        const problems = Core.statementProblems(texts, proxyFalse);
        if (problems.length) {
            el["proxy-problem"].textContent = problems.join("；");
            return false;
        }
        const next = Core.submitStatements(game, proxySeat, { statements: texts, falseIndex: proxyFalse });
        if (next === game) {
            el["proxy-problem"].textContent = "存不進去，請再檢查一次";
            return false;
        }
        game = next;
        toast(`已替${game.players[proxySeat]}建檔`);
        render();
        return true;
    }

    el["proxy-form"].addEventListener("submit", (event) => {
        event.preventDefault();
        if (saveProxy()) {
            el["proxy-dialog"].close();
            focusFolder(proxySeat);
        }
    });

    el["proxy-clear"].addEventListener("click", () => {
        game = Core.clearStatements(game, proxySeat);
        toast(`已清掉${game.players[proxySeat]}的檔案`);
        render();
        pickProxy(proxySeat);
    });

    // 靈感提示：題庫裡的（有 id）才顯示「這題有問題」。
    function showPrompt(text) {
        proxyPrompt = text || "";
        el["proxy-prompt"].textContent = proxyPrompt;
        el["proxy-prompt-report"].hidden = !Core.promptId(proxyPrompt);
    }

    el["proxy-prompt-next"].addEventListener("click", () => {
        showPrompt(Core.randomPrompt(Math.random, proxyPrompt));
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

    el["bank-edit"].addEventListener("click", () => openBank());
    el["proxy-prompt-report"].addEventListener("click", () => {
        const id = Core.promptId(proxyPrompt);
        if (id) {
            openBank({ table: "prompts", item: id });
        }
    });

    function focusFolder(seat) {
        const button = el.folders.querySelector(`[data-seat="${seat}"]`);
        if (button) {
            button.focus();
        }
    }

    document.querySelectorAll("[data-close]").forEach((button) => {
        button.addEventListener("click", () => button.closest("dialog").close());
    });

    // ---------- 主持人代投 ----------

    let voteSeat = -1;

    function openVote() {
        if (!game || game.phase !== "voting") {
            return;
        }
        const status = Core.voteStatus(game);
        const offline = onlineSeats();
        const first = status.find((item) => !item.voted && !offline.has(item.seat)) || status.find((item) => !item.voted) || status[0];
        renderVoteDialog(first ? first.seat : -1);
        el["vote-dialog"].showModal();
        const focus = el["vote-who"].querySelector('[aria-checked="true"]');
        if (focus) {
            focus.focus();
        }
    }

    function renderVoteDialog(seat) {
        voteSeat = seat;
        const online = onlineSeats();
        const who = Core.voteStatus(game).map((item) => {
            const button = make("button", `who${item.voted ? " is-ready" : ""}`, item.name);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.setAttribute("aria-checked", String(item.seat === seat));
            button.append(make("small", "", `${item.voted ? "已投" : "未投"}${online.has(item.seat) ? "・有手機" : ""}`));
            button.addEventListener("click", () => {
                renderVoteDialog(item.seat);
                el["vote-who"].querySelector('[aria-checked="true"]').focus();
            });
            return button;
        });
        el["vote-who"].replaceChildren(...who);
        const entry = game.entries[Core.currentAuthor(game)];
        const choices = entry.statements.map((text, index) => {
            const button = make("button", "vote-choice");
            button.type = "button";
            button.disabled = seat < 0;
            button.append(make("span", "card-letter", Core.LETTERS[index]), make("span", "vote-text", text), key(Core.LETTERS[index]));
            button.addEventListener("click", () => proxyVote(index));
            return button;
        });
        el["vote-choices"].replaceChildren(...choices);
    }

    function proxyVote(index) {
        if (voteSeat < 0 || !game || game.phase !== "voting") {
            return;
        }
        const name = game.players[voteSeat];
        game = Core.vote(game, voteSeat, index);
        // 代投蓋過手機之前送的票：記下時間，舊的手機票不會再套用。
        processed[`${qidOf()}:${voteSeat}`] = Date.now() / 1000;
        toast(`已替${name}投票`);
        render();
        const status = Core.voteStatus(game);
        const next = status.find((item) => !item.voted);
        renderVoteDialog(next ? next.seat : voteSeat);
    }

    // ---------- 結束 ----------

    function openQuit() {
        if (!game) {
            return;
        }
        el["quit-dialog"].returnValue = "";
        el["quit-dialog"].showModal();
    }

    el["quit-dialog"].addEventListener("close", () => {
        if (el["quit-dialog"].returnValue === "end") {
            backToSetup();
        }
    });

    el["start-button"].addEventListener("click", startGame);
    el["begin-button"].addEventListener("click", beginTurns);
    el["proxy-button"].addEventListener("click", () => openProxy(-1));
    el["vote-button"].addEventListener("click", openVote);
    el["reveal-button"].addEventListener("click", revealNow);
    el["next-button"].addEventListener("click", nextTurn);
    el["again-button"].addEventListener("click", playAgain);
    el["back-button"].addEventListener("click", backToSetup);
    el["end-button"].addEventListener("click", openQuit);

    // ---------- 手機連線 ----------

    let link = null;
    let partyError = false;
    let qr = null;
    // 已經套用過的手機輸入：`${qid}:${座位}` → 伺服器記的時間，比它新的才套用（可以改）。
    let processed = {};

    function qidOf() {
        if (!game) {
            return "";
        }
        if (game.phase === "writing") {
            return `w${game.round}`;
        }
        if (game.phase === "finished") {
            return "end";
        }
        return `v${game.round}-${game.turn}`;
    }

    function onlineSeats() {
        const set = new Set();
        if (partyState && game) {
            partyState.seats.forEach((seat, index) => {
                if (seat.online && index < game.players.length && seat.name === game.players[index]) {
                    set.add(index);
                }
            });
        }
        return set;
    }

    function pushParty() {
        if (!link) {
            return;
        }
        const players = game ? game.players : Core.cleanPlayers(draft);
        const state = {
            phase: game ? game.phase : "idle",
            qid: qidOf(),
            accepting: Boolean(game) && (game.phase === "writing" || game.phase === "voting"),
            once: false,
            seats: players.map((name) => ({ name })),
            // 假的是哪一件只在 private（出題者自己）；揭曉後 publicView 才放 result。
            public: game ? Core.publicView(game) : { phase: "idle", players },
            private: game ? Core.privateAll(game) : {},
            // 還在設定名單時，手機可以自己輸入名字加入。
            join: game ? null : { max: Core.MAX_PLAYERS }
        };
        link.push(state);
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的空格或「玩家 N」，沒有就加在最後。
    function onPartyJoin(request) {
        if (game) {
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

    function applyInputs(state) {
        if (!game || !state.inputs) {
            return false;
        }
        const qid = qidOf();
        let changed = false;
        Object.entries(state.inputs).forEach(([seatText, input]) => {
            const seat = Number(seatText);
            const mark = `${qid}:${seat}`;
            if (!input || input.qid !== qid || !(input.at > (processed[mark] || 0))) {
                return;
            }
            processed[mark] = input.at;
            const value = input.value || {};
            let next = game;
            if (game.phase === "writing" && Array.isArray(value.statements)) {
                next = Core.submitStatements(game, seat, value);
            } else if (game.phase === "voting" && value.choice !== undefined) {
                next = Core.vote(game, seat, value);
            }
            if (next !== game) {
                game = next;
                changed = true;
            }
        });
        return changed;
    }

    let lastOnline = "";
    function onParty(state, error) {
        partyError = Boolean(error);
        if (state) {
            partyState = state;
            renderJoined();
            const changed = applyInputs(state);
            const online = [...onlineSeats()].join(",");
            if (changed || online !== lastOnline) {
                lastOnline = online;
                if (changed) {
                    render();
                    return;
                }
                if (game && game.phase === "writing") {
                    renderWriting();
                }
                if (el["vote-dialog"].open) {
                    renderVoteDialog(voteSeat);
                }
            }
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
        [el["setup-qr"], el["writing-qr"], el["case-qr"]].forEach(fillQr);
        el["writing-phone"].classList.toggle("is-off", !on);
        el["case-phone"].hidden = !on;
        if (!on) {
            [el["setup-qr"], el["writing-qr"], el["case-qr"]].forEach((box) => {
                box.hidden = true;
            });
            if (STANDALONE) {
                el["phone-status"].textContent = "每個人的三件事由主持人代打（請本人小聲告訴主持人），投票由主持人代投。";
                el["writing-phone-text"].textContent = "點每個人的檔案夾，由主持人代打。";
                return;
            }
            el["phone-status"].textContent = "手機連線還沒啟動：按下面的按鈕，畫面會換到可以讓手機加入的網址。沒有手機也能玩，主持人可以代打、代投。";
            el["phone-url"].textContent = "";
            el["writing-phone-text"].textContent = "沒開手機連線：點每個人的檔案夾，由主持人代打。";
            return;
        }
        if (partyError) {
            el["phone-status"].textContent = "聚會手機服務沒有回應，重新連線中…";
            el["writing-phone-text"].textContent = "手機服務沒有回應，重新連線中…";
            el["case-phone-text"].textContent = "重新連線中…";
            return;
        }
        if (qr && !qr.qr.length) {
            el["phone-status"].textContent = "找不到區網位址：請確認電腦連上 Wi-Fi。";
            el["writing-phone-text"].textContent = "找不到區網位址";
            el["case-phone-text"].textContent = "找不到區網位址";
            return;
        }
        el["phone-status"].textContent = count ? `手機加入後，即可寫下三件事・已連上 ${count} 支` : "手機加入後，即可寫下三件事";
        el["phone-url"].textContent = qr ? qr.urls[0] : "";
        el["writing-phone-text"].textContent = `掃 QR code 加入，選自己的名字${count ? `・已連上 ${count} 支` : ""}`;
        el["case-phone-text"].textContent = `掃碼用手機投票${count ? `・${count} 支在線` : ""}`;
    }

    el["phone-start"].addEventListener("click", (event) => {
        PartyHost.launch(event.currentTarget, GAME_ID, el["phone-message"], { ...settings, players: draft });
    });

    function initParty() {
        if (STANDALONE) {
            // 打包版沒有聚會手機服務：標題改成不提手機。
            $("phone-title").textContent = "主持人代打";
            $("writing-title").textContent = "寫下三件事，標出假的那件";
            return;
        }
        if (!served()) {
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

    // ---------- 快速鍵（event.code 實體鍵位，注音輸入法也能用） ----------

    function openKeys() {
        el["keys-dialog"].showModal();
    }
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];
    const LETTER_KEYS = ["KeyA", "KeyB", "KeyC"];

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        const code = event.code;
        const enter = code === "Enter" || code === "NumpadEnter";
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a, label");
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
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
        if (el["proxy-dialog"].open) {
            return;
        }
        if (el["vote-dialog"].open) {
            const letter = LETTER_KEYS.indexOf(code);
            if (letter >= 0 && take()) {
                proxyVote(letter);
            } else if (code === "KeyV" && take()) {
                el["vote-dialog"].close();
            }
            return;
        }
        if (event.key === "?" && !inField) {
            if (take()) {
                openKeys();
            }
            return;
        }
        const current = view();
        if (current === "setup") {
            if (code === "KeyE" && !inField) {
                if (take()) {
                    openBank();
                }
                return;
            }
            if (enter && !onButton && !el["start-button"].disabled && (!inField || target.type === "text") && take()) {
                startGame();
            }
            return;
        }
        if (inField) {
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                openQuit();
            }
            return;
        }
        if (current === "writing") {
            const digit = Math.max(DIGITS.indexOf(code), NUMPAD.indexOf(code));
            if (code === "KeyH" && take()) {
                openProxy(-1);
            } else if (enter && !onButton && take()) {
                beginTurns();
            } else if (digit >= 0 && digit < game.players.length && take()) {
                openProxy(digit);
            }
        } else if (current === "case") {
            if (game.phase === "voting") {
                if (code === "KeyV" && take()) {
                    openVote();
                } else if (enter && !onButton && take()) {
                    revealNow();
                }
            } else if ((code === "KeyN" || (enter && !onButton)) && take()) {
                nextTurn();
            }
        } else if (current === "finished") {
            if (code === "KeyR" && take()) {
                playAgain();
            } else if ((code === "KeyS" || code === "Escape") && take()) {
                backToSetup();
            }
        }
    });

    // ---------- 開始 ----------

    renderPlayers();
    renderOptions();
    initParty();
    render();
})();
