/*
 * 骰子遊戲（3D，2026-11-16 起是主版）：從平面版 tools/dice-games/app.js 複製，只改擲骰動畫（6 面骰改用 dice3d.js 的 3D 物理）、
 * 撞擊音效與儲存鍵；規則與 8 個遊戲共用原版的 core.js、games.js（只讀不改）。
 */
(function () {
    "use strict";

    const Core = window.DiceCore;
    const STORAGE_KEY = "dice_games_3d_v1";
    const LEGACY_KEY = "dice_games_v1"; // 平面版（舊版）的資料
    const MIGRATED_KEY = "dice_games_3d_migrated";
    const ICONS = { free: "⚄", highlow: "↕", eighteen: "⚅", sicbo: "◆", liar: "◎", scholar: "◐", yacht: "⛵", pig: "✦" };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const els = {
        shell: document.getElementById("shell"),
        menu: document.getElementById("menu"),
        menuButton: document.getElementById("menu-button"),
        mobileTitle: document.getElementById("mobile-title"),
        gameList: document.getElementById("game-list"),
        table: document.getElementById("table"),
        seats: document.getElementById("seats"),
        banner: document.getElementById("banner"),
        felt: document.getElementById("felt"),
        side: document.getElementById("side"),
        settings: document.getElementById("settings"),
        soundButton: document.getElementById("sound-button")
    };

    const games = {};
    let state = load();
    let epoch = 0;
    let rolling = false;

    // ---------- 工具 ----------

    function rng() {
        const values = new Uint32Array(1);
        crypto.getRandomValues(values);
        return values[0] / 4294967296;
    }

    function esc(text) {
        return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch]);
    }

    function money(value) {
        return Number(value).toLocaleString("zh-TW");
    }

    function signed(value) {
        if (value > 0) {
            return `+${money(value)}`;
        }
        return value < 0 ? `−${money(-value)}` : "±0";
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, reducedMotion.matches ? Math.min(ms, 120) : ms));
    }

    // 2026-11-16 3D 版取代平面版（D-092）：第一次開時把平面版（LEGACY_KEY）的玩家、籌碼、設定、骰寶餘額
    // 複製過來一次（蓋掉試玩 3D 版時的資料），平面版的資料不動；做過就記在 MIGRATED_KEY，不再搬。
    function migrateOnce() {
        try {
            if (localStorage.getItem(MIGRATED_KEY)) {
                return;
            }
            const legacy = localStorage.getItem(LEGACY_KEY);
            if (legacy !== null) {
                JSON.parse(legacy);
                localStorage.setItem(STORAGE_KEY, legacy);
            }
            localStorage.setItem(MIGRATED_KEY, new Date().toISOString());
        } catch (error) {
            // 讀不到或格式壞掉就不搬，照常用 3D 版自己的資料。
        }
    }

    function load() {
        migrateOnce();
        try {
            return Core.sanitizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch (error) {
            return Core.sanitizeState(null);
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (error) {
            // 無痕模式或空間不足時就只放記憶體。
        }
    }

    // ---------- 骰子 ----------

    // 6 面骰用 image_gen 的立體骰子圖；其他面數畫成多邊形牌。
    // roll：這顆要播擲骰動畫；held：快艇保留；hit：吹牛骰／骰寶命中標示。
    function die(value, options) {
        const opts = options || {};
        const sides = opts.sides || 6;
        const tilt = typeof opts.tilt === "number" ? opts.tilt : 0;
        const classes = ["die"];
        if (opts.size) {
            classes.push(`die-${opts.size}`);
        }
        if (opts.held) {
            classes.push("is-held");
        }
        if (opts.hit) {
            classes.push("is-hit");
        }
        if (opts.dim) {
            classes.push("is-dim");
        }
        const attrs = [
            `class="${classes.join(" ")}"`,
            `style="--tilt:${tilt}deg"`,
            `data-value="${value}"`,
            `data-sides="${sides}"`
        ];
        if (opts.roll) {
            attrs.push("data-roll");
        }
        if (opts.act) {
            attrs.push(`data-act="${opts.act}"`, `data-index="${opts.index}"`, "role=\"button\"", "tabindex=\"0\"");
            attrs.push(`aria-pressed="${opts.held ? "true" : "false"}"`);
        }
        const label = `${value} 點`;
        if (sides === 6) {
            return `<span ${attrs.join(" ")}><img src="assets/die-${value}.png" alt="${label}" draggable="false"></span>`;
        }
        return `<span ${attrs.join(" ")}><span class="poly poly-d${sides}" role="img" aria-label="d${sides} ${label}"><b>${value}</b></span></span>`;
    }

    function tilt() {
        return Math.round((rng() - 0.5) * 36);
    }

    function dieFace(node, value) {
        const img = node.querySelector("img");
        if (img) {
            img.src = `assets/die-${value}.png`;
        } else {
            const label = node.querySelector("b");
            if (label) {
                label.textContent = value;
            }
        }
    }

    // 6 面骰都用 3D 物理滾（WebGL 可用、沒有要求減少動態時）；有其他面數時整批用原本的動畫。
    function can3d(nodes) {
        return Boolean(window.Dice3D && window.Dice3D.ready) && !reducedMotion.matches
            && nodes.every((node) => (Number(node.dataset.sides) || 6) === 6);
    }

    async function roll3d(nodes) {
        els.shell.classList.add("is-3d");
        try {
            await window.Dice3D.roll(nodes, els.table, { onImpact: (strength) => sound.hit(strength) });
        } catch (error) {
            console.warn("3D 擲骰失敗，直接顯示結果", error);
        }
        for (const node of nodes) {
            node.removeAttribute("data-roll");
        }
        els.shell.classList.remove("is-3d");
        sync3d();
    }

    // 牌桌上的 6 面骰一律畫成 3D（停下後也是），原本的骰子圖只藏圖。
    function sync3d() {
        if (window.Dice3D && window.Dice3D.ready) {
            try {
                window.Dice3D.sync(els.table);
            } catch (error) {
                console.warn("3D 骰子畫不出來，改顯示原本的骰子圖", error);
                document.querySelectorAll(".die.is-3d-shown").forEach((node) => node.classList.remove("is-3d-shown"));
            }
        }
    }

    // 擲骰動畫：標了 data-roll 的骰子先亂跳點數再停在結果；動畫中 .reveal 的文字先藏起來。
    async function animateRoll() {
        const nodes = Array.from(document.querySelectorAll(".die[data-roll]"));
        if (!nodes.length) {
            return;
        }
        rolling = true;
        els.shell.classList.add("is-rolling");
        if (can3d(nodes)) {
            await roll3d(nodes);
            els.shell.classList.remove("is-rolling");
            rolling = false;
            return;
        }
        sound.roll(nodes.length);
        const duration = reducedMotion.matches ? 0 : 640;
        const start = performance.now();
        while (performance.now() - start < duration) {
            for (const node of nodes) {
                const sides = Number(node.dataset.sides) || 6;
                dieFace(node, Core.rollDie(rng, sides));
            }
            await new Promise((resolve) => setTimeout(resolve, 70));
        }
        for (const node of nodes) {
            dieFace(node, node.dataset.value);
            node.removeAttribute("data-roll");
        }
        sync3d();
        els.shell.classList.remove("is-rolling");
        rolling = false;
    }

    // ---------- 座位 ----------

    // 玩家沿著桌緣排一圈，第一位（通常是自己）在正下方。
    function seats(list) {
        const count = list.length;
        return list.map((seat, index) => {
            const angle = (90 + (index * 360) / count) * (Math.PI / 180);
            const x = 50 + 44 * Math.cos(angle);
            const y = 47 + 41 * Math.sin(angle);
            const classes = ["seat"];
            if (seat.active) {
                classes.push("is-active");
            }
            if (seat.out) {
                classes.push("is-out");
            }
            if (seat.win) {
                classes.push("is-win");
            }
            return `<div class="${classes.join(" ")}" style="--x:${x.toFixed(1)}%;--y:${y.toFixed(1)}%">
                <span class="avatar" style="--hue:${seat.hue}" aria-hidden="true">${esc(seat.name.slice(0, 1))}</span>
                <span class="seat-text"><strong>${esc(seat.name)}</strong><small>${seat.sub || ""}</small></span>
                ${seat.tag ? `<em class="seat-tag">${seat.tag}</em>` : ""}
                ${seat.extra ? `<div class="seat-extra">${seat.extra}</div>` : ""}
            </div>`;
        }).join("");
    }

    function hue(index) {
        return [8, 200, 42, 140, 280, 330][index % 6];
    }

    function playerName(index) {
        const player = state.players[index];
        return player ? (player.bot ? `電腦・${player.name}` : player.name) : "";
    }

    // ---------- 音效 ----------

    const sound = (() => {
        let context = null;
        function ctx() {
            if (!state.settings.sound) {
                return null;
            }
            if (!context) {
                const Ctor = window.AudioContext || window.webkitAudioContext;
                if (!Ctor) {
                    return null;
                }
                context = new Ctor();
            }
            if (context.state === "suspended") {
                context.resume();
            }
            return context;
        }
        // 一聲短促的「喀」：濾過的雜訊。
        function click(audio, at, gain, pitch) {
            const length = Math.floor(audio.sampleRate * 0.035);
            const buffer = audio.createBuffer(1, length, audio.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < length; i += 1) {
                data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
            }
            const source = audio.createBufferSource();
            source.buffer = buffer;
            const filter = audio.createBiquadFilter();
            filter.type = "bandpass";
            filter.frequency.value = pitch;
            filter.Q.value = 4;
            const volume = audio.createGain();
            volume.gain.value = gain;
            source.connect(filter).connect(volume).connect(audio.destination);
            source.start(at);
        }
        return {
            roll(count) {
                const audio = ctx();
                if (!audio) {
                    return;
                }
                const hits = Math.min(14, 5 + count * 2);
                for (let i = 0; i < hits; i += 1) {
                    click(audio, audio.currentTime + i * 0.045 + Math.random() * 0.03, 0.5 - i * 0.025, 1800 + Math.random() * 1600);
                }
            },
            // 3D 骰子撞到桌面或彼此：力道越大越響、音調越低。
            hit(strength) {
                const audio = ctx();
                if (audio) {
                    click(audio, audio.currentTime, 0.12 + strength * 0.5, 2600 - strength * 1200 + Math.random() * 500);
                }
            },
            chip() {
                const audio = ctx();
                if (audio) {
                    click(audio, audio.currentTime, 0.4, 3600);
                    click(audio, audio.currentTime + 0.05, 0.25, 4200);
                }
            },
            win() {
                const audio = ctx();
                if (!audio) {
                    return;
                }
                [660, 880, 1320].forEach((freq, i) => {
                    const osc = audio.createOscillator();
                    const volume = audio.createGain();
                    osc.type = "triangle";
                    osc.frequency.value = freq;
                    const at = audio.currentTime + i * 0.09;
                    volume.gain.setValueAtTime(0.0001, at);
                    volume.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
                    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
                    osc.connect(volume).connect(audio.destination);
                    osc.start(at);
                    osc.stop(at + 0.32);
                });
            }
        };
    })();

    // ---------- 搖手機擲骰 ----------

    let lastShake = 0;
    function onMotion(event) {
        const a = event.accelerationIncludingGravity || event.acceleration;
        if (!a) {
            return;
        }
        const force = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
        const now = Date.now();
        if (force > 24 && now - lastShake > 1500) {
            lastShake = now;
            primary();
        }
    }

    async function setShake(on) {
        if (on && typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
            try {
                if ((await DeviceMotionEvent.requestPermission()) !== "granted") {
                    on = false;
                }
            } catch (error) {
                on = false;
            }
        }
        state.settings.shake = on;
        window.removeEventListener("devicemotion", onMotion);
        if (on) {
            window.addEventListener("devicemotion", onMotion);
        }
        save();
    }

    // ---------- 遊戲切換 ----------

    function current() {
        return games[state.game];
    }

    function register(id, impl) {
        games[id] = impl;
    }

    function switchGame(id) {
        if (!games[id]) {
            return;
        }
        state.game = id;
        epoch += 1;
        save();
        closeMenu();
        showView("game");
        render();
    }

    // 玩家或規則改了：所有遊戲重來。
    function resetGames() {
        epoch += 1;
        for (const impl of Object.values(games)) {
            impl.reset();
        }
    }

    function render() {
        const impl = current();
        const meta = Core.GAMES.find((game) => game.id === state.game);
        els.shell.dataset.game = state.game;
        els.mobileTitle.textContent = meta.name;
        // 打包版（data-standalone）不是工具中心，標題不寫「工具中心」
        document.title = `${meta.name}｜骰子遊戲${document.documentElement.hasAttribute("data-standalone") ? "" : "｜工具中心"}`;
        renderMenu();
        if (els.shell.dataset.view === "settings") {
            renderSettings();
            return Promise.resolve();
        }
        const view = impl.render();
        els.banner.innerHTML = view.banner || "";
        els.banner.hidden = !view.banner;
        els.felt.innerHTML = view.felt || "";
        els.seats.innerHTML = view.seats || "";
        els.side.innerHTML = view.side || "";
        sync3d();
        const done = animateRoll();
        // 輪到電腦時由遊戲自己接手（impl.after 會檢查是不是已經在跑）。
        if (impl.after) {
            done.then(() => {
                if (current() === impl && els.shell.dataset.view === "game") {
                    impl.after();
                }
            });
        }
        return done;
    }

    function renderMenu() {
        els.gameList.innerHTML = Core.GAMES.map((game) => {
            const on = game.id === state.game && els.shell.dataset.view === "game";
            return `<li><button type="button" class="game-item${on ? " is-current" : ""}" data-act="switch-game" data-game="${game.id}"${on ? " aria-current=\"page\"" : ""}>
                <span class="game-icon" aria-hidden="true">${ICONS[game.id]}</span>${game.name}${on ? "<em>進行中</em>" : ""}
            </button></li>`;
        }).join("");
        els.soundButton.innerHTML = `<span aria-hidden="true">♪</span> 音效：${state.settings.sound ? "開" : "關"}`;
        els.soundButton.setAttribute("aria-pressed", String(state.settings.sound));
    }

    function primary() {
        if (rolling || els.shell.dataset.view !== "game") {
            return;
        }
        const button = els.shell.querySelector("[data-primary]:not(:disabled)");
        if (button) {
            button.click();
        }
    }

    // ---------- 選單（手機） ----------

    function closeMenu() {
        els.shell.classList.remove("menu-open");
        els.menuButton.setAttribute("aria-expanded", "false");
    }

    // ---------- 設定頁 ----------

    function showView(view) {
        els.shell.dataset.view = view;
        els.settings.hidden = view !== "settings";
        if (view === "game") {
            els.settings.innerHTML = "";
        }
    }

    function toggle(id, on, label) {
        return `<button type="button" class="toggle" data-act="setting-toggle" data-key="${id}" aria-pressed="${on}">${label || (on ? "開" : "關")}</button>`;
    }

    function renderSettings() {
        const s = state.settings;
        const rows = state.players.map((player, index) => `<li class="player-row">
            <span class="avatar" style="--hue:${hue(index)}" aria-hidden="true">${esc(player.name.slice(0, 1))}</span>
            <input type="text" value="${esc(player.name)}" maxlength="${Core.MAX_NAME}" data-act="player-name" data-index="${index}" aria-label="第 ${index + 1} 位玩家名字">
            <select data-act="player-type" data-index="${index}" aria-label="${esc(player.name)} 是本機還是電腦">
                <option value="human"${player.bot ? "" : " selected"}>本機玩家</option>
                <option value="bot"${player.bot ? " selected" : ""}>電腦</option>
            </select>
            <select data-act="player-level" data-index="${index}" aria-label="${esc(player.name)} 的難度"${player.bot ? "" : " disabled"}>
                ${[[1, "簡單"], [2, "普通"], [3, "困難"]].map(([value, label]) => `<option value="${value}"${player.level === value ? " selected" : ""}>${label}</option>`).join("")}
            </select>
            <span class="chips-cell">籌碼 ${money(player.chips)}</span>
            <button type="button" class="link-button" data-act="player-remove" data-index="${index}"${state.players.length <= 2 ? " disabled" : ""} aria-label="刪除 ${esc(player.name)}">刪除</button>
        </li>`).join("");
        els.settings.innerHTML = `<div class="settings-panel">
            <header class="settings-head">
                <div>
                    <h2 id="settings-title">設定</h2>
                    <p>調整玩家、籌碼與遊戲規則。改玩家或規則後，進行中的遊戲會重新開始。</p>
                </div>
                <button type="button" class="primary-button" data-act="close-settings">完成，回到遊戲</button>
            </header>
            <div class="settings-grid">
                <section class="card players-card" aria-labelledby="players-title">
                    <h3 id="players-title">玩家（${state.players.length} / ${Core.MAX_PLAYERS}）</h3>
                    <ul class="player-list">${rows}</ul>
                    <div class="row-actions">
                        <button type="button" class="ghost-button" data-act="player-add"${state.players.length >= Core.MAX_PLAYERS ? " disabled" : ""}>＋ 新增玩家</button>
                        <button type="button" class="ghost-button" data-act="chips-reset">全部籌碼重設為 ${money(s.startChips)}</button>
                    </div>
                    <p class="note">吹牛骰只有第一位本機玩家對所有電腦（骰子要藏起來）；其他遊戲大家輪流用同一台裝置。</p>
                </section>
                <section class="card" aria-labelledby="general-title">
                    <h3 id="general-title">一般設定</h3>
                    <label class="field"><span>籌碼起始值</span><input type="number" min="100" max="100000" step="100" value="${s.startChips}" data-act="setting-number" data-key="startChips"></label>
                    <label class="field"><span>每局底注（比大小、十八仔）</span><input type="number" min="10" max="10000" step="10" value="${s.ante}" data-act="setting-number" data-key="ante"></label>
                    <div class="field"><span>音效</span>${toggle("sound", s.sound)}</div>
                    <div class="field"><span>搖手機擲骰</span>${toggle("shake", s.shake)}</div>
                </section>
                <section class="card rules-card" aria-labelledby="rules-title">
                    <h3 id="rules-title">遊戲規則開關</h3>
                    <div class="field"><span>十八仔・兩對<small>取大的那對算點，或當無點重擲</small></span>
                        <span class="seg">${toggle("twoPairsHigh", s.twoPairs === "high", "取大的那對")}${toggle("twoPairsReroll", s.twoPairs === "reroll", "重擲")}</span></div>
                    <div class="field"><span>十八仔・三顆一樣<small>開：無點重擲；關：當一對，剩下兩顆算點</small></span>${toggle("tripleReroll", s.tripleReroll)}</div>
                    <div class="field"><span>吹牛骰・1 當萬用<small>開的時候只能喊 2～6</small></span>${toggle("liarWild", s.liarWild)}</div>
                    <label class="field"><span>比大小・每人幾顆</span><select data-act="setting-select" data-key="highLowDice">${[1, 2, 3].map((n) => `<option value="${n}"${s.highLowDice === n ? " selected" : ""}>${n} 顆</option>`).join("")}</select></label>
                    <label class="field"><span>豬骰・目標分</span><input type="number" min="20" max="500" step="10" value="${s.pigTarget}" data-act="setting-number" data-key="pigTarget"></label>
                </section>
            </div>
        </div>`;
    }

    function changed(resetAll) {
        save();
        if (resetAll) {
            resetGames();
        }
        renderSettings();
        renderMenu();
    }

    // ---------- 事件 ----------

    const appActions = {
        "switch-game": (el) => switchGame(el.dataset.game),
        "open-settings": () => {
            epoch += 1;
            closeMenu();
            showView("settings");
            render();
            els.settings.querySelector("h2").focus?.();
        },
        "close-settings": () => {
            showView("game");
            render();
        },
        "toggle-sound": () => {
            state.settings.sound = !state.settings.sound;
            save();
            renderMenu();
            if (els.shell.dataset.view === "settings") {
                renderSettings();
            }
        },
        "setting-toggle": (el) => {
            const key = el.dataset.key;
            const s = state.settings;
            if (key === "shake") {
                setShake(!s.shake).then(() => renderSettings());
                return;
            }
            if (key === "twoPairsHigh" || key === "twoPairsReroll") {
                s.twoPairs = key === "twoPairsHigh" ? "high" : "reroll";
            } else {
                s[key] = !s[key];
            }
            changed(key !== "sound");
        },
        "player-add": () => {
            if (state.players.length >= Core.MAX_PLAYERS) {
                return;
            }
            const used = new Set(state.players.map((player) => player.name));
            const name = ["阿吉", "阿嬤", "小美", "阿哲", "小安", "阿福", "小布"].find((n) => !used.has(n)) || `玩家 ${state.players.length + 1}`;
            state.players.push({ name, bot: true, level: 2, chips: state.settings.startChips });
            changed(true);
        },
        "player-remove": (el) => {
            const index = Number(el.dataset.index);
            if (state.players.length <= 2) {
                return;
            }
            const next = state.players.filter((_, i) => i !== index);
            if (!next.some((player) => !player.bot)) {
                next[0].bot = false;
            }
            state.players = next;
            changed(true);
        },
        "chips-reset": () => {
            for (const player of state.players) {
                player.chips = state.settings.startChips;
            }
            changed(true);
        }
    };

    document.addEventListener("click", (event) => {
        const el = event.target.closest("[data-act]");
        if (!el || el.disabled || el.matches("input, select")) {
            return;
        }
        const act = el.dataset.act;
        if (appActions[act]) {
            appActions[act](el);
            return;
        }
        const impl = current();
        if (impl.actions && impl.actions[act] && !rolling) {
            impl.actions[act](el);
        }
    });

    // 骰子可以用鍵盤點（快艇保留）。
    document.addEventListener("keydown", (event) => {
        const el = event.target.closest && event.target.closest(".die[data-act]");
        if (el && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            el.click();
            return;
        }
        if (event.key === " " && (event.target === document.body || event.target === els.table)) {
            event.preventDefault();
            primary();
        }
        if (event.key === "Escape" && els.shell.classList.contains("menu-open")) {
            closeMenu();
            els.menuButton.focus();
        }
    });

    document.addEventListener("change", (event) => {
        const el = event.target;
        const act = el.dataset.act;
        const s = state.settings;
        if (act === "player-name") {
            const player = state.players[Number(el.dataset.index)];
            player.name = el.value.trim().slice(0, Core.MAX_NAME) || player.name;
            changed(false);
        } else if (act === "player-type") {
            const player = state.players[Number(el.dataset.index)];
            player.bot = el.value === "bot";
            if (!state.players.some((p) => !p.bot)) {
                player.bot = false;
            }
            changed(true);
        } else if (act === "player-level") {
            state.players[Number(el.dataset.index)].level = Number(el.value);
            changed(false);
        } else if (act === "setting-number") {
            const limits = { startChips: [100, 100000], ante: [10, 10000], pigTarget: [20, 500] }[el.dataset.key];
            s[el.dataset.key] = Core.clampInt(el.value, limits[0], limits[1], s[el.dataset.key]);
            changed(el.dataset.key !== "startChips");
        } else if (act === "setting-select") {
            s[el.dataset.key] = Number(el.value);
            changed(true);
        }
    });

    els.menuButton.addEventListener("click", () => {
        const open = !els.shell.classList.contains("menu-open");
        els.shell.classList.toggle("menu-open", open);
        els.menuButton.setAttribute("aria-expanded", String(open));
    });

    if (state.settings.shake) {
        // iOS 要使用者手勢才能開；重新整理後在 Android／桌機直接恢復。
        if (typeof DeviceMotionEvent === "undefined" || typeof DeviceMotionEvent.requestPermission !== "function") {
            window.addEventListener("devicemotion", onMotion);
        }
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (!rolling) {
                sync3d();
            }
        }, 120);
    });

    window.DiceApp = {
        Core,
        get state() {
            return state;
        },
        get epoch() {
            return epoch;
        },
        get rolling() {
            return rolling;
        },
        rng,
        esc,
        money,
        signed,
        sleep,
        save,
        die,
        tilt,
        seats,
        hue,
        playerName,
        sound,
        register,
        render,
        start() {
            showView("game");
            render();
        }
    };
})();
