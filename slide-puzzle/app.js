// 滑塊拼圖：畫面、操作、計時、音效、紀錄。純計算在 core.js（SlideCore）。
(() => {
    "use strict";

    const C = window.SlideCore;
    const STORE_KEY = "slide_puzzle_v1";
    const PHOTO_KEY = "slide_puzzle_photo_v1";
    const PHONE_MAX = 760;
    const MODE_NAMES = { solo: "單人", battle: "雙人對戰", photo: "照片模式", daily: "每日一題", records: "紀錄" };
    const TAB_NAMES = { solo: "單人", battle: "對戰", photo: "照片", daily: "每日一題", records: "紀錄" };
    const PHOTO_NAMES = { tea: "茶園晨景", lighthouse: "海邊燈塔", nightmarket: "夜市燈籠", custom: "我的照片" };
    const STEP_NAMES = ["排好第一列", "排好左邊一行", "縮小再重複", "最後 2×2 收尾"];

    const app = document.getElementById("app");
    const fileInput = document.getElementById("photo-file");

    const S = {
        data: load(),
        customPhoto: loadPhoto(),
        layout: "desk",
        portrait: false,
        games: {},
        battle: null,
        finish: null,
        tutorial: false,
        hover: 0,
        clearArmed: false,
        toast: "",
        today: C.dateKey()
    };

    // ---------- 儲存 ----------

    function load() {
        try {
            return C.normalize(JSON.parse(localStorage.getItem(STORE_KEY) || "null"));
        } catch (error) {
            return C.emptyData();
        }
    }

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(S.data));
        } catch (error) {
            // 私密視窗或空間滿了：這次就不存，遊戲照常
        }
    }

    function loadPhoto() {
        try {
            const value = localStorage.getItem(PHOTO_KEY);
            return value && value.startsWith("data:image/") ? value : "";
        } catch (error) {
            return "";
        }
    }

    const settings = () => S.data.settings;

    // ---------- 一局 ----------

    function makeGame(kind) {
        const n = kind === "daily" ? 4 : settings().size;
        const board = kind === "daily" ? C.dailyBoard(S.today) : C.shuffle(n);
        return { kind, n, board, start: board.slice(), moves: 0, elapsed: 0, startAt: 0, running: false, done: false, hinted: false, hintOn: false, started: kind !== "daily", day: kind === "daily" ? S.today : "" };
    }

    function gameFor(kind) {
        let game = S.games[kind];
        const wantN = kind === "daily" ? 4 : settings().size;
        if (!game || game.n !== wantN || (kind === "daily" && game.day !== S.today)) {
            game = makeGame(kind);
            S.games[kind] = game;
        }
        return game;
    }

    function current() {
        const mode = settings().mode;
        return ["solo", "photo", "daily"].includes(mode) ? gameFor(mode) : null;
    }

    function elapsed(timer) {
        return timer.elapsed + (timer.running && timer.startAt ? performance.now() - timer.startAt : 0);
    }

    function startTimer(timer) {
        if (!timer.running) {
            timer.running = true;
            timer.startAt = document.hidden ? 0 : performance.now();
        }
    }

    function stopTimer(timer) {
        timer.elapsed = elapsed(timer);
        timer.running = false;
        timer.startAt = 0;
    }

    function pauseAll() {
        for (const timer of allTimers()) {
            if (timer.running && timer.startAt) {
                timer.elapsed = elapsed(timer);
                timer.startAt = 0;
            }
        }
    }

    function resumeVisible() {
        const active = activeTimer();
        if (active && active.running && !active.startAt) active.startAt = performance.now();
    }

    function allTimers() {
        return Object.values(S.games).concat(S.battle ? [S.battle] : []);
    }

    function activeTimer() {
        return settings().mode === "battle" ? S.battle : current();
    }

    function newGame() {
        const mode = settings().mode;
        S.finish = null;
        if (mode === "battle") {
            newBattle(false);
        } else if (["solo", "photo", "daily"].includes(mode)) {
            S.games[mode] = makeGame(mode);
            if (mode === "daily") S.games.daily.started = true;
        }
        render();
    }

    function applyMove(game, index) {
        if (game.done || !game.started) return false;
        const result = C.slide(game.board, index);
        if (!result) return false;
        game.board = result.board;
        game.moves += result.count;
        startTimer(game);
        sound("tick");
        if (C.isSolved(game.board)) finishGame(game);
        return true;
    }

    function finishGame(game) {
        stopTimer(game);
        game.done = true;
        game.hintOn = false;
        const entry = { at: new Date().toISOString(), size: game.n, mode: game.kind, ms: Math.round(game.elapsed), moves: game.moves, hinted: game.hinted, note: "", day: game.day };
        const result = C.addGame(S.data, entry);
        S.data = result.data;
        save();
        S.finish = { kind: game.kind, record: result.record, previous: result.previous, ms: entry.ms, moves: entry.moves, hinted: entry.hinted, n: game.n };
        sound("win");
    }

    // ---------- 對戰 ----------

    function newBattle(resetScore) {
        const n = settings().battleSize;
        const board = C.shuffle(n);
        const old = S.battle;
        S.battle = {
            n,
            boards: [board.slice(), board.slice()],
            moves: [0, 0],
            elapsed: 0,
            startAt: 0,
            running: false,
            winner: -1,
            round: old && !resetScore ? old.round + (old.winner >= 0 ? 1 : 0) : 1,
            score: old && !resetScore ? old.score.slice() : [0, 0]
        };
    }

    function battleMove(player, index) {
        const b = S.battle;
        if (!b || b.winner >= 0) return false;
        const result = C.slide(b.boards[player], index);
        if (!result) return false;
        b.boards[player] = result.board;
        b.moves[player] += result.count;
        startTimer(b);
        sound("tick");
        if (C.isSolved(result.board)) {
            stopTimer(b);
            b.winner = player;
            b.score[player] += 1;
            const entry = { at: new Date().toISOString(), size: b.n, mode: "battle", ms: Math.round(b.elapsed), moves: b.moves[player], hinted: false, note: `玩家 ${player + 1} 獲勝` };
            S.data = C.addGame(S.data, entry).data;
            save();
            sound("win");
            render();
        }
        return true;
    }

    // ---------- 音效 ----------

    let audio = null;

    function sound(kind) {
        if (!settings().sound) return;
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const now = audio.currentTime;
            const notes = kind === "win" ? [523, 659, 784, 1047] : [kind === "tick" ? 880 : 440];
            notes.forEach((freq, i) => {
                const osc = audio.createOscillator();
                const gain = audio.createGain();
                const at = now + i * 0.11;
                const length = kind === "win" ? 0.22 : 0.05;
                osc.type = kind === "win" ? "triangle" : "sine";
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(kind === "win" ? 0.14 : 0.06, at);
                gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
                osc.connect(gain).connect(audio.destination);
                osc.start(at);
                osc.stop(at + length + 0.02);
            });
        } catch (error) {
            // 不支援就安靜
        }
    }

    // ---------- 小工具 ----------

    function esc(text) {
        return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
    }

    function photoUrl() {
        const name = settings().photo;
        if (name === "custom" && S.customPhoto) return S.customPhoto;
        return `assets/photo-${name === "custom" ? "tea" : name}.jpg`;
    }

    function bestText(n) {
        const top = C.best(S.data.games, n);
        return top ? `${n}×${n} 最佳 ${C.formatWords(top.ms)}・${top.moves} 步` : `${n}×${n} 還沒有紀錄`;
    }

    const hintCache = new Map();
    function hintFor(board) {
        const key = board.join(",");
        if (!hintCache.has(key)) {
            if (hintCache.size > 400) hintCache.clear();
            hintCache.set(key, C.hint(board));
        }
        return hintCache.get(key);
    }

    const minCache = new Map();
    function minimumFor(board) {
        const key = board.join(",");
        if (!minCache.has(key)) {
            if (minCache.size > 400) minCache.clear();
            const steps = C.optimalSteps(board);
            minCache.set(key, steps ? steps.length : null);
        }
        return minCache.get(key);
    }

    function toggle(name, on, label) {
        return `<button class="switch" type="button" role="switch" aria-checked="${on}" data-act="${name}"><span>${label}</span><i class="knob" aria-hidden="true"></i></button>`;
    }

    function sizePills(selected, act) {
        return `<div class="pills" role="group" aria-label="盤面尺寸">${C.SIZES.map((n) => `<button type="button" class="pill${n === selected ? " on" : ""}" data-act="${act}" data-size="${n}" aria-pressed="${n === selected}">${n}×${n}</button>`).join("")}</div>`;
    }

    function sizeSelect(selected, act) {
        return `<label class="size-select"><span class="sr-only">盤面尺寸</span><select data-act="${act}">${C.SIZES.map((n) => `<option value="${n}"${n === selected ? " selected" : ""}>${n}×${n}</option>`).join("")}</select></label>`;
    }

    // ---------- 盤面 ----------

    function boardHTML(id, n, extra) {
        const slots = [];
        for (let i = 0; i < n * n; i += 1) slots.push(`<div class="slot" data-slot="${i}"></div>`);
        return `<div class="board ${extra || ""}" data-board="${id}" style="--n:${n}"><div class="board-in"><div class="slots">${slots.join("")}</div><div class="tiles"></div><div class="target-mark" hidden></div></div></div>`;
    }

    // 方塊依數字建立一次，之後只改位置，滑動才有動畫。
    function syncBoard(el, board, opts) {
        const n = C.sizeOf(board);
        const layer = el.querySelector(".tiles");
        if (layer.children.length !== board.length - 1) {
            layer.innerHTML = "";
            for (let v = 1; v < board.length; v += 1) {
                const tile = document.createElement("button");
                tile.type = "button";
                tile.className = "tile";
                tile.dataset.v = String(v);
                tile.innerHTML = `<span class="num">${v}</span>`;
                layer.appendChild(tile);
            }
        }
        const hint = opts.hint;
        for (const tile of layer.children) {
            const v = Number(tile.dataset.v);
            const index = board.indexOf(v);
            tile.style.setProperty("--x", index % n);
            tile.style.setProperty("--y", Math.floor(index / n));
            tile.classList.toggle("home", Boolean(opts.targets) && v === index + 1);
            tile.classList.toggle("hint", Boolean(hint) && hint.tile === v);
            tile.dataset.arrow = hint && hint.tile === v ? hint.dir : "";
            tile.classList.toggle("hovered", Boolean(opts.targets) && S.hover === v);
            tile.setAttribute("aria-label", `方塊 ${v}，第 ${Math.floor(index / n) + 1} 列第 ${(index % n) + 1} 格`);
            if (opts.photo) {
                const g = v - 1;
                tile.classList.add("photo");
                tile.style.backgroundImage = `url("${opts.photo}")`;
                tile.style.backgroundSize = `${n * 100}% ${n * 100}%`;
                tile.style.backgroundPosition = `${((g % n) / (n - 1)) * 100}% ${(Math.floor(g / n) / (n - 1)) * 100}%`;
                tile.classList.toggle("no-num", !settings().showNumbers);
            }
        }
        const mark = el.querySelector(".target-mark");
        const want = Boolean(opts.targets) && S.hover && board[S.hover - 1] !== S.hover ? S.hover : 0;
        mark.hidden = !want;
        if (want) {
            mark.style.setProperty("--x", (want - 1) % n);
            mark.style.setProperty("--y", Math.floor((want - 1) / n));
            mark.innerHTML = `<span class="target-label">${want} 要放這裡</span>`;
        }
        el.classList.toggle("solved", C.isSolved(board));
        el.classList.toggle("dim", Boolean(opts.dim));
        const size = el.getBoundingClientRect().width;
        if (size) el.style.setProperty("--cell", `${size / n}px`);
    }

    // ---------- 共用片段 ----------

    function deskNav() {
        const mode = settings().mode;
        return `<header class="top-nav">
            <div class="brand">滑塊拼圖</div>
            <nav class="tabs" aria-label="模式">${Object.keys(TAB_NAMES).map((m) => `<button type="button" class="tab${m === mode ? " on" : ""}" data-act="mode" data-mode="${m}">${TAB_NAMES[m]}</button>`).join("")}</nav>
            <div class="nav-right">
                <button type="button" class="link-btn" data-act="sound">音效 ${settings().sound ? "開" : "關"}</button>
                <a class="link-btn" href="help.html">操作說明</a>
            </div>
        </header>`;
    }

    function phoneHead(showSize) {
        const mode = settings().mode;
        return `<header class="phone-head">
            <span aria-hidden="true"></span>
            <h1>滑塊拼圖</h1>
            ${showSize ? sizeSelect(settings().size, "size") : `<a class="icon-btn help" href="help.html" aria-label="操作說明">?</a>`}
        </header>
        <nav class="phone-tabs" aria-label="模式">${Object.keys(TAB_NAMES).map((m) => `<button type="button" class="tab${m === mode ? " on" : ""}" data-act="mode" data-mode="${m}">${TAB_NAMES[m]}</button>`).join("")}</nav>`;
    }

    function howList(step) {
        return `<ol class="how">${STEP_NAMES.map((name, i) => {
            const n = i + 1;
            const cls = step > n ? "done" : step === n ? "active" : "";
            return `<li class="${cls}"><span class="no">${n}</span>${name}${step > n ? " ✓" : ""}</li>`;
        }).join("")}</ol>`;
    }

    function hintBox(game) {
        if (game.done) return "";
        if (game.hintOn) {
            return `<div class="hint-box on"><div class="hint-label">下一步提示</div><div class="hint-words" data-bind="hint"></div>
                <div class="row"><button type="button" class="btn small" data-act="do-hint">幫我推這一步</button><button type="button" class="btn small ghost" data-act="hint">關閉提示</button></div></div>`;
        }
        return `<div class="hint-box"><div class="hint-label">卡住了嗎？</div>
            <button type="button" class="btn small" data-act="hint">給我提示</button>
            <p class="note">${game.hinted ? "這局用過提示，不列入最佳紀錄" : "用了提示，這局就不列入最佳紀錄"}</p></div>`;
    }

    function finishCard(phone) {
        const f = S.finish;
        if (!f) return "";
        const prev = f.previous;
        let line = "第一次完成這個尺寸！";
        if (f.hinted) line = "這局用了提示，不列入最佳紀錄";
        else if (f.record && prev) line = `舊紀錄 ${C.formatWords(prev.ms)}，快了 ${C.formatWords(prev.ms - f.ms).replace(" 秒", "")} 秒`;
        else if (!f.record && prev) line = `最佳紀錄 ${C.formatWords(prev.ms)}・${prev.moves} 步`;
        const daily = f.kind === "daily";
        return `<section class="finish-card${phone ? " sheet" : ""}" role="dialog" aria-label="完成">
            <h2>完成！</h2>
            ${f.record ? '<span class="badge">新紀錄</span>' : f.hinted ? '<span class="badge muted">用了提示</span>' : ""}
            <div class="metric">${f.n}×${f.n}・${C.formatClock(f.ms)}・${f.moves} 步</div>
            <p>${line}</p>
            <div class="row">
                <button type="button" class="btn" data-act="again">${daily ? "再挑戰一次" : "再玩一局"}</button>
                ${daily ? '<button type="button" class="btn ghost" data-act="share">複製成績</button>' : '<button type="button" class="btn ghost" data-act="pick-size">換尺寸</button>'}
                <button type="button" class="btn ghost" data-act="mode" data-mode="records">看紀錄</button>
            </div>
        </section>`;
    }

    // ---------- 單人 ----------

    function soloDesk(game) {
        const st = C.stage(game.board);
        return `<div class="desk solo">
            <aside class="side-left">
                <h1 class="brand">滑塊拼圖</h1>
                <nav class="mode-list" aria-label="模式">${["solo", "battle", "photo", "daily", "records"].map((m) => `<button type="button" class="${m === "solo" ? "on" : ""}" data-act="mode" data-mode="${m}">${MODE_NAMES[m]}</button>`).join("")}</nav>
                <div class="label">盤面尺寸</div>
                ${sizePills(game.n, "size")}
                <div class="clock" data-bind="clock"></div>
                <div class="steps" data-bind="moves"></div>
                <div class="best" data-bind="best"></div>
            </aside>
            <main class="center">
                ${boardHTML("main", game.n)}
                ${S.finish && S.finish.kind === "solo" ? finishCard(false) : ""}
            </main>
            <aside class="panel tips">
                <h2>技巧</h2>
                <div class="stage"><span>目前階段</span><b data-bind="stage"></b></div>
                ${game.n === 3 && !game.done ? '<div class="minimum" data-bind="minimum"></div>' : ""}
                ${hintBox(game)}
                ${toggle("targets", settings().targets, "顯示目標位置")}
                ${howList(st.step)}
                <button type="button" class="btn wide" data-act="tutorial">看完整教學</button>
                <div class="row"><button type="button" class="btn" data-act="new">重新洗牌</button><button type="button" class="btn dark" data-act="sound">音效 ${settings().sound ? "開" : "關"}</button></div>
                <a class="help-link" href="help.html">操作說明</a>
            </aside>
        </div>`;
    }

    function soloPhone(game) {
        return `<div class="phone solo">
            ${phoneHead(true)}
            <div class="status"><div class="clock" data-bind="clock"></div><div class="steps" data-bind="moves"></div></div>
            ${boardHTML("main", game.n)}
            <div class="hint-line" data-bind="hint-line"></div>
            <div class="panel info">
                <b class="stage-text" data-bind="stage"></b>
                ${game.n === 3 && !game.done ? '<div class="minimum" data-bind="minimum"></div>' : ""}
                ${toggle("hint", game.hintOn, "下一步提示")}
                ${toggle("targets", settings().targets, "顯示目標位置")}
                <div class="best-row"><span>最佳紀錄</span><span data-bind="best"></span></div>
            </div>
            <div class="bottom-actions">
                <button type="button" class="btn" data-act="new">重新洗牌</button>
                <button type="button" class="btn" data-act="tutorial">教學</button>
                <button type="button" class="btn dark" data-act="sound">音效 ${settings().sound ? "開" : "關"}</button>
            </div>
            ${S.finish && S.finish.kind === "solo" ? finishCard(true) : ""}
        </div>`;
    }

    // ---------- 照片 ----------

    function photoThumbs() {
        const names = ["tea", "lighthouse", "nightmarket"].concat(S.customPhoto ? ["custom"] : []);
        return `<div class="thumbs">${names.map((name) => {
            const url = name === "custom" ? S.customPhoto : `assets/photo-${name}.jpg`;
            return `<button type="button" class="thumb${settings().photo === name ? " on" : ""}" data-act="photo" data-photo="${name}" aria-label="${PHOTO_NAMES[name]}" style="background-image:url('${esc(url)}')"></button>`;
        }).join("")}</div>`;
    }

    function dailyStatusText() {
        const today = S.data.daily[S.today];
        return today ? `今天完成 ${C.formatClock(today.ms)}・${today.moves} 步` : "今天還沒挑戰";
    }

    function photoDesk(game) {
        return `<div class="desk nav-page photo">
            ${deskNav()}
            <div class="photo-main">
                <section class="photo-left">
                    ${boardHTML("main", game.n, "framed")}
                    <div class="stats">
                        <div><span>時間</span><b data-bind="clock"></b></div>
                        <div><span>步數</span><b data-bind="moves-num"></b></div>
                        <div><span>已歸位</span><b data-bind="correct"></b></div>
                        <div class="hint-chip" data-bind="hint-line"></div>
                    </div>
                    ${S.finish && S.finish.kind === "photo" ? finishCard(false) : ""}
                </section>
                <aside class="cards">
                    <section class="panel card"><h3>原圖</h3><img class="source" src="${esc(photoUrl())}" alt="原圖"></section>
                    <section class="panel card">
                        <h3>設定</h3>
                        ${toggle("numbers", settings().showNumbers, "顯示編號")}
                        ${toggle("targets", settings().targets, "顯示目標位置")}
                        ${sizePills(game.n, "size")}
                        <div class="row"><button type="button" class="btn" data-act="new">重新洗牌</button><button type="button" class="btn dark" data-act="hint">${game.hintOn ? "關閉提示" : "給我提示"}</button></div>
                    </section>
                    <section class="panel card wide">
                        <h3>換照片</h3>
                        <div class="photo-pick"><button type="button" class="btn" data-act="upload">用自己的照片</button>${photoThumbs()}</div>
                    </section>
                    <section class="panel card wide daily-mini">
                        <div><h3>每日一題</h3><b>${C.dayLabel(S.today)}・4×4</b><span>${dailyStatusText()}</span></div>
                        <button type="button" class="btn" data-act="mode" data-mode="daily">挑戰今天的題目</button>
                    </section>
                </aside>
            </div>
        </div>`;
    }

    function photoPhone(game) {
        return `<div class="phone photo">
            ${phoneHead(true)}
            ${boardHTML("main", game.n, "framed")}
            <div class="photo-stats">
                <img class="source" src="${esc(photoUrl())}" alt="原圖">
                <div><span>時間</span><b data-bind="clock"></b></div>
                <div><span>步數</span><b data-bind="moves-num"></b></div>
                <div><span>歸位</span><b data-bind="correct"></b></div>
            </div>
            <div class="hint-line" data-bind="hint-line"></div>
            <div class="phone-cards">
                <section class="panel card">
                    <h3>設定</h3>
                    ${toggle("numbers", settings().showNumbers, "顯示編號")}
                    ${toggle("hint", game.hintOn, "下一步提示")}
                </section>
                <section class="panel card">
                    <h3>換照片</h3>
                    ${photoThumbs()}
                </section>
            </div>
            <div class="bottom-actions">
                <button type="button" class="btn" data-act="upload">我的照片</button>
                <button type="button" class="btn" data-act="new">重新洗牌</button>
                <button type="button" class="btn dark" data-act="sound">音效 ${settings().sound ? "開" : "關"}</button>
            </div>
            ${S.finish && S.finish.kind === "photo" ? finishCard(true) : ""}
        </div>`;
    }

    // ---------- 每日一題 ----------

    function weekList() {
        const days = C.lastDays(S.today, 7);
        const done = days.map((key) => S.data.daily[key]).filter(Boolean);
        const fastest = done.length > 1 ? Math.min(...done.map((d) => d.ms)) : -1;
        return `<ul class="week">${days.map((key) => {
            const d = S.data.daily[key];
            const right = d ? `${C.formatClock(d.ms)}・${d.moves} 步${d.hinted ? '<em class="tag">用了提示</em>' : ""}${d.ms === fastest ? '<em class="tag gold">這 7 天最快</em>' : ""}` : key === S.today ? "今天還沒挑戰" : '<span class="faint">沒有挑戰</span>';
            return `<li><span>${C.dayLabel(key)}</span><span>${right}</span></li>`;
        }).join("")}</ul>`;
    }

    function dailyBoardArea(game, phone) {
        if (!game.started) {
            return `<div class="lid"><div class="lid-board"><p>按開始才翻開<br>開始計時</p></div></div>
                <button type="button" class="btn wide big" data-act="daily-start">${S.data.daily[S.today] ? "再挑戰一次" : "開始挑戰"}</button>`;
        }
        return `<div class="daily-live">
            <div class="stats inline"><div><span>時間</span><b data-bind="clock"></b></div><div><span>步數</span><b data-bind="moves-num"></b></div>
            ${game.done ? "" : `<button type="button" class="btn small dark" data-act="hint">${game.hintOn ? "關閉提示" : "給我提示"}</button>`}</div>
            ${boardHTML("main", 4)}
            <div class="hint-line" data-bind="hint-line"></div>
            ${S.finish && S.finish.kind === "daily" ? finishCard(phone) : ""}
        </div>`;
    }

    function dailySide() {
        return `<section class="panel card streak"><span>連續挑戰</span><b>${C.streak(S.data.daily, S.today)} 天</b></section>
            <section class="panel card"><h3>這 7 天的成績</h3>${weekList()}</section>
            <button type="button" class="btn wide" data-act="share">複製成績分享給朋友</button>
            <p class="note">每天的題目由日期決定，同一天大家拿到同一盤。</p>`;
    }

    function dailyDesk(game) {
        return `<div class="desk nav-page daily">
            ${deskNav()}
            <div class="daily-main">
                <section class="panel challenge">
                    <h2>今天的題目</h2>
                    <div class="sub"><b>${C.dayLabel(S.today)}・4×4</b>　每天同一盤題目，可以和朋友比成績</div>
                    ${dailyBoardArea(game, false)}
                </section>
                <aside class="daily-side">${dailySide()}</aside>
            </div>
        </div>`;
    }

    function dailyPhone(game) {
        return `<div class="phone daily">
            ${phoneHead(false)}
            <section class="panel challenge">
                <h2>今天的題目</h2>
                <div class="sub"><b>${C.dayLabel(S.today)}・4×4</b></div>
                ${dailyBoardArea(game, true)}
            </section>
            ${dailySide()}
        </div>`;
    }

    function shareText() {
        const today = S.data.daily[S.today];
        const label = C.dayLabel(S.today);
        if (!today) return `滑塊拼圖 每日一題 ${label}：我還沒挑戰，一起來玩！`;
        return `滑塊拼圖 每日一題 ${label} 4×4：${C.formatClock(today.ms)}・${today.moves} 步${today.hinted ? "（用了提示）" : ""}，連續挑戰 ${C.streak(S.data.daily, S.today)} 天`;
    }

    async function share() {
        const text = shareText();
        try {
            await navigator.clipboard.writeText(text);
            showToast("已複製成績");
        } catch (error) {
            const area = document.createElement("textarea");
            area.value = text;
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand && document.execCommand("copy");
            area.remove();
            showToast(ok ? "已複製成績" : text);
        }
    }

    // ---------- 紀錄 ----------

    function recordsBody(phone) {
        const games = S.data.games;
        const latest = games.find((g) => g.mode !== "battle" && !g.hinted);
        const cards = C.SIZES.map((n) => {
            const top = C.best(games, n);
            const fresh = top && latest && top === latest;
            return `<section class="panel size-card"><h3>${n}×${n}</h3>
                <b>${top ? `最佳 ${C.formatWords(top.ms)}・${top.moves} 步` : "還沒有紀錄"}</b>
                <span>共 ${C.played(games, n)} 局</span>${fresh ? '<em class="tag gold">最新紀錄</em>' : ""}</section>`;
        }).join("");
        const rows = games.map((g, i) => {
            const at = new Date(g.at);
            const key = Number.isNaN(at.getTime()) ? "" : C.dateKey(at);
            const time = Number.isNaN(at.getTime()) ? "" : at.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Taipei" });
            const isRecord = !g.hinted && g.mode !== "battle" && C.best(games.slice(i), g.size) === g;
            const note = g.hinted ? '<em class="tag">用了提示・不列入紀錄</em>' : esc(g.note || (isRecord ? "當時最快" : ""));
            if (phone) {
                return `<li><div><b>${g.size}×${g.size}・${MODE_NAMES[g.mode]}</b><span>${key ? C.dayLabel(key) : ""} ${time}</span></div><div class="right"><b>${C.formatClock(g.ms)}</b><span>${g.moves} 步</span>${note ? `<span>${note}</span>` : ""}</div></li>`;
            }
            return `<tr><td>${key ? C.dayLabel(key) : ""} ${time}</td><td>${g.size}×${g.size}</td><td>${MODE_NAMES[g.mode]}</td><td>${C.formatClock(g.ms)}</td><td>${g.moves}</td><td>${note}</td></tr>`;
        }).join("");
        const empty = '<p class="empty">還沒有完成過任何一局，玩完會記在這裡。</p>';
        const list = !games.length ? empty : phone ? `<ul class="game-list">${rows}</ul>` : `<table class="game-table"><thead><tr><th>日期時間</th><th>尺寸</th><th>模式</th><th>時間</th><th>步數</th><th>備註</th></tr></thead><tbody>${rows}</tbody></table>`;
        return `<div class="size-cards">${cards}</div>
            <section class="panel recent">
                <div class="recent-head"><h2>最近幾局</h2>${games.length ? `<button type="button" class="btn small ${S.clearArmed ? "danger" : "dark"}" data-act="clear">${S.clearArmed ? "再按一次確定清除" : "清除紀錄"}</button>` : ""}</div>
                ${list}
                <p class="note">最佳紀錄只算單人、照片、每日一題沒用提示的局；時間一樣比步數。紀錄只存在這台裝置的瀏覽器。</p>
            </section>`;
    }

    // ---------- 對戰 ----------

    function playerBlock(i) {
        const b = S.battle;
        const name = `玩家 ${i + 1}`;
        const win = b.winner === i;
        const lost = b.winner >= 0 && !win;
        return `<section class="player p${i + 1}${win ? " win" : ""}${lost ? " lost" : ""}">
            ${win ? `<div class="win-banner">${name} 獲勝</div>` : ""}
            <div class="player-top"><b>${name}</b><span data-bind="p${i}-info"></span><div class="bar"><i data-bind="p${i}-bar"></i></div></div>
            ${boardHTML(`p${i}`, b.n, "framed")}
        </section>`;
    }

    function battleDesk() {
        const b = S.battle;
        return `<div class="desk battle">
            <header class="battle-head">
                <h1>雙人對戰</h1>
                <div class="sub">第 ${b.round} 局・比分 ${b.score[0]} : ${b.score[1]}</div>
                <div class="clock" data-bind="clock"></div>
            </header>
            <div class="arena">${playerBlock(0)}<div class="vs">VS</div>${playerBlock(1)}</div>
            <footer class="battle-foot">
                <span class="note">同一盤洗牌，比誰先完成・鍵盤：玩家 1 用 W A S D、玩家 2 用方向鍵</span>
                <button type="button" class="btn${b.winner >= 0 ? " gold" : ""}" data-act="new">再來一局</button>
                ${sizePills(b.n, "battle-size")}
                <button type="button" class="btn dark" data-act="reset-score">比分歸零</button>
                <button type="button" class="btn dark" data-act="sound">音效 ${settings().sound ? "開" : "關"}</button>
                <button type="button" class="btn dark" data-act="mode" data-mode="solo">返回</button>
            </footer>
        </div>`;
    }

    function battlePortrait() {
        const b = S.battle;
        return `<div class="battle-portrait">
            <div class="half top">${playerBlock(1)}</div>
            <div class="band">
                <b class="vs">VS</b><b class="clock" data-bind="clock"></b>
                <span class="sub">第 ${b.round} 局・${b.score[0]} : ${b.score[1]}</span>
                <button type="button" class="btn small${b.winner >= 0 ? " gold" : ""}" data-act="new">再來一局</button>
                ${sizeSelect(b.n, "battle-size")}
                <button type="button" class="btn small dark" data-act="mode" data-mode="solo">返回</button>
            </div>
            <div class="half bottom">${playerBlock(0)}</div>
        </div>`;
    }

    // ---------- 教學 ----------

    function mini(cells, cls) {
        return `<div class="mini ${cls || ""}">${cells.map((v) => v === "✓" ? '<i class="m check">✓</i>' : v ? `<i class="m">${v}</i>` : '<i class="m dim"></i>').join("")}</div>`;
    }

    function tutorialHTML(phone) {
        const e = 0;
        const a = [1, 2, 3, 4, e, e, e, e, e, e, e, e, e, e, e, e];
        const b = ["✓", "✓", "✓", "✓", 5, e, e, e, 9, e, e, e, 13, e, e, e];
        const c = [e, e, e, e, e, 6, 7, 8, e, 10, 11, 12, e, 14, 15, e];
        const d = [e, e, e, e, e, e, e, e, e, e, 12, 15, e, e, 11, e];
        return `<div class="overlay${phone ? " phone-sheet" : ""}" data-act="close-tutorial-bg">
            <section class="panel lesson" role="dialog" aria-modal="true" aria-label="怎麼解滑塊拼圖">
                <div class="lesson-head"><h2>怎麼解滑塊拼圖</h2><button type="button" class="link-btn" data-act="close-tutorial">關閉 ×</button></div>
                <div class="lesson-cards">
                    <article>${mini(a)}<h3>1. 排好第一列</h3><p>先放 1、2。3、4 要一起放：先把 4 推到 3 的位置、3 放在 4 正下方，再一起轉進去。</p></article>
                    <article>${mini(b)}<h3>2. 排好左邊一行</h3><p>先放 5。9、13 一起放：13 先推到 9 的位置、9 放在 13 右邊，再一起轉進去。</p></article>
                    <article>${mini(c, "box3")}<h3>3. 縮小成 3×3 再重複</h3><p>剩下右下 3×3，照第 1、2 步：先排 6、7、8，再排 10、14。更大的盤面就一直縮小。</p></article>
                    <article>${mini(d, "box2")}<h3>4. 最後 2×2 轉圈收尾</h3><p>最後 11、12、15 在 2×2 裡轉圈，轉到對的位置就完成。</p></article>
                </div>
                <div class="lesson-tips"><span>點同一排遠處的方塊，可以一次推一整排</span><span>手機往空格方向滑動也能推</span><span>電腦可以用方向鍵</span></div>
            </section>
        </div>`;
    }

    // ---------- 畫面 ----------

    function render() {
        const mode = settings().mode;
        const phone = S.layout === "phone";
        let html = "";
        if (mode === "battle") {
            if (!S.battle || S.battle.n !== settings().battleSize) newBattle(false);
            html = S.portrait ? battlePortrait() : battleDesk();
        } else if (mode === "records") {
            html = phone ? `<div class="phone records">${phoneHead(false)}${recordsBody(true)}</div>` : `<div class="desk nav-page records">${deskNav()}<div class="records-main">${recordsBody(false)}</div></div>`;
        } else {
            const game = current();
            if (mode === "solo") html = phone ? soloPhone(game) : soloDesk(game);
            if (mode === "photo") html = phone ? photoPhone(game) : photoDesk(game);
            if (mode === "daily") html = phone ? dailyPhone(game) : dailyDesk(game);
        }
        if (S.tutorial) html += tutorialHTML(phone);
        if (S.toast) html += `<div class="toast" role="status">${esc(S.toast)}</div>`;
        app.innerHTML = html;
        document.body.dataset.mode = mode;
        document.body.dataset.layout = phone ? "phone" : "desk";
        refresh();
    }

    // 只更新會變的部分（方塊位置、時間、步數、提示），不重畫整頁，滑動動畫才順。
    function refresh() {
        const mode = settings().mode;
        const binds = {};
        if (mode === "battle" && S.battle) {
            const b = S.battle;
            binds.clock = C.formatClock(elapsed(b));
            [0, 1].forEach((i) => {
                const total = b.n * b.n - 1;
                const correct = C.correctCount(b.boards[i]);
                binds[`p${i}-info`] = `${b.moves[i]} 步・已歸位 ${correct} / ${total}`;
                const el = app.querySelector(`[data-board="p${i}"]`);
                if (el) syncBoard(el, b.boards[i], { dim: b.winner >= 0 && b.winner !== i });
                const bar = app.querySelector(`[data-bind="p${i}-bar"]`);
                if (bar) bar.style.width = `${(correct / total) * 100}%`;
            });
        } else {
            const game = current();
            if (game) {
                const showHint = game.hintOn && !game.done && game.started ? hintFor(game.board) : null;
                const el = app.querySelector('[data-board="main"]');
                if (el) syncBoard(el, game.board, { hint: showHint, targets: settings().targets && !game.done, photo: game.kind === "photo" ? photoUrl() : "" });
                binds.clock = C.formatClock(elapsed(game));
                binds.moves = `${game.moves} 步`;
                binds["moves-num"] = String(game.moves);
                binds.best = game.kind === "daily" ? "" : bestText(game.n);
                binds.stage = C.stage(game.board).text;
                binds.correct = `${C.correctCount(game.board)} / ${game.n * game.n - 1}`;
                binds.hint = showHint ? showHint.words : "已經排好了";
                binds["hint-line"] = showHint ? `下一步提示：${showHint.words}` : game.done ? "完成！" : "";
                if (game.n === 3 && !game.done) {
                    const min = minimumFor(game.board);
                    binds.minimum = min == null ? "" : `最少還要 ${min} 步`;
                }
            }
        }
        app.querySelectorAll("[data-bind]").forEach((node) => {
            const key = node.dataset.bind;
            if (key in binds && !key.endsWith("-bar")) node.textContent = binds[key];
        });
        const solo = app.querySelector(".tips .how");
        if (solo && current()) {
            const step = C.stage(current().board).step;
            solo.outerHTML = howList(step);
        }
    }

    function tick() {
        const timer = activeTimer();
        if (timer && timer.running) {
            const text = C.formatClock(elapsed(timer));
            app.querySelectorAll('[data-bind="clock"]').forEach((node) => { node.textContent = text; });
        }
    }

    function showToast(text) {
        S.toast = text;
        render();
        clearTimeout(showToast.timer);
        showToast.timer = setTimeout(() => {
            S.toast = "";
            const node = app.querySelector(".toast");
            if (node) node.remove();
        }, 2200);
    }

    function updateLayout() {
        const phone = window.innerWidth < PHONE_MAX;
        const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 1100;
        const changed = (phone ? "phone" : "desk") !== S.layout || portrait !== S.portrait;
        S.layout = phone ? "phone" : "desk";
        S.portrait = portrait;
        return changed;
    }

    // ---------- 操作 ----------

    function setMode(mode) {
        if (!MODE_NAMES[mode]) return;
        pauseOthers(mode);
        settings().mode = mode;
        S.finish = null;
        S.clearArmed = false;
        S.hover = 0;
        save();
        render();
    }

    function pauseOthers() {
        for (const timer of allTimers()) {
            if (timer.running) stopTimer(timer);
        }
    }

    function handleAct(target) {
        const act = target.dataset.act;
        const game = current();
        switch (act) {
            case "mode":
                setMode(target.dataset.mode);
                break;
            case "size": {
                const n = Number(target.dataset.size || target.value);
                if (!C.SIZES.includes(n)) return;
                settings().size = n;
                save();
                S.finish = null;
                if (game && game.kind !== "daily") S.games[game.kind] = makeGame(game.kind);
                render();
                break;
            }
            case "battle-size": {
                const n = Number(target.dataset.size || target.value);
                if (!C.SIZES.includes(n)) return;
                settings().battleSize = n;
                save();
                newBattle(false);
                render();
                break;
            }
            case "pick-size":
                S.finish = null;
                render();
                {
                    const pills = app.querySelector(".pills, .size-select");
                    if (pills) {
                        pills.classList.add("flash");
                        const first = pills.querySelector("button, select");
                        if (first) first.focus();
                    }
                }
                break;
            case "new":
            case "again":
                newGame();
                break;
            case "reset-score":
                newBattle(true);
                render();
                break;
            case "sound":
                settings().sound = !settings().sound;
                save();
                render();
                break;
            case "targets":
                settings().targets = !settings().targets;
                save();
                render();
                break;
            case "numbers":
                settings().showNumbers = !settings().showNumbers;
                save();
                render();
                break;
            case "hint":
                if (game && !game.done && game.started) {
                    game.hintOn = !game.hintOn;
                    if (game.hintOn) game.hinted = true;
                    render();
                }
                break;
            case "do-hint":
                if (game && game.hintOn) {
                    const h = hintFor(game.board);
                    if (h && applyMove(game, h.index)) {
                        if (game.done) render();
                        else refresh();
                    }
                }
                break;
            case "tutorial":
                S.tutorial = true;
                render();
                break;
            case "close-tutorial":
                S.tutorial = false;
                render();
                break;
            case "photo":
                settings().photo = target.dataset.photo;
                save();
                render();
                break;
            case "upload":
                fileInput.click();
                break;
            case "daily-start":
                if (game) {
                    if (game.done || game.started) S.games.daily = makeGame("daily");
                    S.games.daily.started = true;
                    S.finish = null;
                    render();
                }
                break;
            case "share":
                share();
                break;
            case "clear":
                if (!S.clearArmed) {
                    S.clearArmed = true;
                    render();
                } else {
                    S.data.games = [];
                    S.data.daily = {};
                    S.clearArmed = false;
                    save();
                    render();
                    showToast("紀錄已清除");
                }
                break;
            default:
                break;
        }
    }

    app.addEventListener("click", (event) => {
        const target = event.target.closest("[data-act]");
        if (!target || target.tagName === "SELECT") return;
        if (target.dataset.act === "close-tutorial-bg" && event.target !== target) return;
        if (target.dataset.act === "close-tutorial-bg") {
            S.tutorial = false;
            render();
            return;
        }
        handleAct(target);
    });

    app.addEventListener("change", (event) => {
        const target = event.target.closest("select[data-act]");
        if (target) handleAct(target);
    });

    // 方塊：點一下推（同一排一起推），或在盤面上滑動。
    let press = null;

    app.addEventListener("pointerdown", (event) => {
        const board = event.target.closest(".board");
        if (!board || event.button > 0) return;
        press = { board: board.dataset.board, x: event.clientX, y: event.clientY, tile: event.target.closest(".tile"), rotated: Boolean(board.closest(".half.top")) };
    });

    app.addEventListener("pointerup", (event) => {
        if (!press) return;
        const p = press;
        press = null;
        const dx = event.clientX - p.x;
        const dy = event.clientY - p.y;
        const far = Math.hypot(dx, dy) > 24;
        const boardState = boardOf(p.board);
        if (!boardState) return;
        let index = -1;
        if (far) {
            let dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
            if (p.rotated) dir = { up: "down", down: "up", left: "right", right: "left" }[dir];
            index = C.tileForDir(boardState, dir);
        } else if (p.tile) {
            index = boardState.indexOf(Number(p.tile.dataset.v));
        }
        if (index >= 0) moveOn(p.board, index);
    });

    app.addEventListener("pointercancel", () => { press = null; });

    function boardOf(id) {
        if (id === "main") {
            const game = current();
            return game ? game.board : null;
        }
        if (S.battle && (id === "p0" || id === "p1")) return S.battle.boards[Number(id[1])];
        return null;
    }

    function moveOn(id, index) {
        if (id === "main") {
            const game = current();
            if (game && applyMove(game, index)) {
                if (game.done) render();
                else refresh();
            }
        } else if (battleMove(Number(id[1]), index) && S.battle.winner < 0) {
            refresh();
        }
    }

    // 顯示目標位置：滑鼠停在方塊上，標出它該去的格子。
    app.addEventListener("pointerover", (event) => {
        if (!settings().targets || event.pointerType === "touch") return;
        const tile = event.target.closest('[data-board="main"] .tile');
        const v = tile ? Number(tile.dataset.v) : 0;
        if (v !== S.hover) {
            S.hover = v;
            refresh();
        }
    });

    const KEY_DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    const WASD = { KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right" };

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.target.closest && event.target.closest("input, select, textarea")) return;
        if (event.key === "Escape") {
            if (S.tutorial) { S.tutorial = false; render(); return; }
            if (S.finish) { S.finish = null; render(); return; }
        }
        if (S.tutorial) return;
        const mode = settings().mode;
        if (mode === "battle" && S.battle) {
            const player = WASD[event.code] ? 0 : KEY_DIRS[event.key] ? 1 : -1;
            if (player < 0) return;
            event.preventDefault();
            const dir = WASD[event.code] || KEY_DIRS[event.key];
            const index = C.tileForDir(S.battle.boards[player], dir);
            if (index >= 0) moveOn(`p${player}`, index);
            return;
        }
        const dir = KEY_DIRS[event.key];
        const game = current();
        if (!dir || !game || S.finish) return;
        event.preventDefault();
        const index = C.tileForDir(game.board, dir);
        if (index >= 0) moveOn("main", index);
    });

    // 自己的照片：裁成正方形、縮到 900px 存在這台裝置。
    fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = "";
        if (!file) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const side = Math.min(img.naturalWidth, img.naturalHeight);
            const out = Math.min(900, side);
            const canvas = document.createElement("canvas");
            canvas.width = out;
            canvas.height = out;
            canvas.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
            URL.revokeObjectURL(url);
            const data = canvas.toDataURL("image/jpeg", 0.85);
            S.customPhoto = data;
            try {
                localStorage.setItem(PHOTO_KEY, data);
            } catch (error) {
                showToast("照片太大存不下，這次先用，重新整理後會不見");
            }
            settings().photo = "custom";
            save();
            if (settings().mode !== "photo") settings().mode = "photo";
            S.games.photo = makeGame("photo");
            S.finish = null;
            render();
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            showToast("這個檔案打不開，換一張照片試試");
        };
        img.src = url;
    });

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) pauseAll();
        else resumeVisible();
    });

    window.addEventListener("resize", () => {
        if (updateLayout()) render();
        else refresh();
    });

    // 跨過午夜時換成新的每日一題
    setInterval(() => {
        const key = C.dateKey();
        if (key !== S.today) {
            S.today = key;
            if (settings().mode === "daily" && !(S.games.daily && S.games.daily.running)) render();
        }
    }, 60000);

    setInterval(tick, 100);

    // 給瀏覽器驗收用：放指定盤面。
    window.SlidePuzzle = {
        state: S,
        core: C,
        setBoard(kind, board) {
            if (kind === "battle") {
                newBattle(false);
                S.battle.n = C.sizeOf(board);
                S.battle.boards = [board.slice(), board.slice()];
            } else {
                const game = makeGame(kind);
                game.n = C.sizeOf(board);
                game.board = board.slice();
                game.start = board.slice();
                game.started = true;
                S.games[kind] = game;
                if (kind !== "daily") settings().size = game.n;
            }
            S.finish = null;
            render();
        },
        render
    };

    updateLayout();
    render();
})();
