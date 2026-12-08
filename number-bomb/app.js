/*
 * 數字炸彈：畫面與互動。規則全部交給 core.js（BombCore），這裡只管設定、倒數、音效、快速鍵與畫面切換。
 * 設定存 localStorage number_bomb_v1；進行中的一局只放記憶體。
 */
(function () {
    "use strict";

    const Core = window.BombCore;
    const STORE_KEY = "number_bomb_v1";
    const FROM = "數字炸彈";
    const HURRY_MS = 3000;
    const FINE_POINTER = window.matchMedia ? window.matchMedia("(pointer: fine)").matches : true;

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "setup", "play", "boom", "log",
        "min-input", "max-input", "seconds-input", "limit-toggle", "explode-toggle", "explode-note",
        "player-list", "player-count", "add-player", "setup-problem", "start-button",
        "guessed-list", "guessed-count", "guessed-empty",
        "pause-button", "quit-button", "range-low", "range-high", "turn-name", "last-move",
        "timer", "clock", "clock-unit", "fuse-path", "fuse-mask-rect", "fuse-spark",
        "guess-form", "guess-input", "guess-button", "guess-error", "pair", "pair-a", "pair-b",
        "paused", "resume-button",
        "boom-name", "boom-reason", "boom-number", "boom-detail", "boom-penalty", "boom-again", "boom-log",
        "log-summary", "log-body", "close-main", "close-diff", "stat-bomb", "stat-guesses", "stat-loser",
        "log-again", "log-penalty", "log-setup",
        "quit-dialog", "keys-dialog"
    ].forEach((id) => {
        els[id] = $(id);
    });
    const rangeEl = document.querySelector(".range");

    // ---------- 設定與儲存 ----------

    function load() {
        let raw = null;
        try {
            raw = JSON.parse(localStorage.getItem(STORE_KEY));
        } catch {
            raw = null;
        }
        const settings = Core.normalize(raw);
        const pick = raw && Number.isInteger(raw.secondsPick) && raw.secondsPick >= Core.MIN_SECONDS && raw.secondsPick <= Core.MAX_SECONDS ? raw.secondsPick : 0;
        settings.secondsPick = settings.seconds || pick || Core.DEFAULT_SECONDS;
        settings.sound = !(raw && raw.sound === false);
        return settings;
    }

    let settings = load();

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(settings));
        } catch {
            // 私密視窗或空間滿了就不存，不影響遊戲。
        }
    }

    function parseNumber(text) {
        const value = String(text).trim();
        return /^\d+$/.test(value) ? Number(value) : NaN;
    }

    function uniqueName() {
        for (let i = settings.players.length + 1; ; i += 1) {
            const name = `玩家${i}`;
            if (!settings.players.includes(name)) {
                return name;
            }
        }
    }

    function renderPlayers(focusIndex) {
        const list = els["player-list"];
        list.textContent = "";
        const count = settings.players.length;
        list.classList.toggle("is-dense", count > 8);
        settings.players.forEach((name, index) => {
            const row = document.createElement("li");
            row.className = "player-row";
            row.dataset.index = String(index);
            const num = document.createElement("span");
            num.className = "player-num";
            num.textContent = String(index + 1);
            const input = document.createElement("input");
            input.className = "player-name";
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME_LENGTH;
            input.autocomplete = "off";
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.addEventListener("input", () => {
                settings.players[index] = input.value;
                save();
                renderProblems();
            });
            row.append(num, input,
                rowButton("i-up", `${name} 往前`, index === 0, () => move(index, -1)),
                rowButton("i-down", `${name} 往後`, index === count - 1, () => move(index, 1)),
                rowButton("i-x", `刪除 ${name}`, count <= Core.MIN_PLAYERS, () => removePlayer(index)));
            list.append(row);
        });
        els["player-count"].textContent = `${count} 人（${Core.MIN_PLAYERS}～${Core.MAX_PLAYERS}）`;
        els["add-player"].disabled = count >= Core.MAX_PLAYERS;
        if (typeof focusIndex === "number") {
            const target = list.querySelectorAll(".player-name")[focusIndex];
            if (target) {
                target.focus();
                target.select();
            }
        }
    }

    function rowButton(icon, label, disabled, onClick) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "row-button";
        button.disabled = disabled;
        button.setAttribute("aria-label", label);
        button.innerHTML = `<svg class="icon"><use href="#${icon}"/></svg>`;
        button.addEventListener("click", onClick);
        return button;
    }

    function move(index, step) {
        const to = index + step;
        const list = settings.players;
        [list[index], list[to]] = [list[to], list[index]];
        save();
        renderPlayers();
        const buttons = els["player-list"].querySelectorAll(".player-row")[to].querySelectorAll(".row-button");
        const keep = buttons[step < 0 ? 0 : 1];
        (keep.disabled ? buttons[step < 0 ? 1 : 0] : keep).focus();
        renderProblems();
    }

    function removePlayer(index) {
        settings.players.splice(index, 1);
        save();
        renderPlayers();
        const rows = els["player-list"].querySelectorAll(".player-name");
        rows[Math.min(index, rows.length - 1)].focus();
        renderProblems();
    }

    els["add-player"].addEventListener("click", () => {
        if (settings.players.length >= Core.MAX_PLAYERS) {
            return;
        }
        settings.players.push(uniqueName());
        save();
        renderPlayers(settings.players.length - 1);
        renderProblems();
    });

    function renderOptions() {
        els["min-input"].value = Number.isFinite(settings.min) ? String(settings.min) : els["min-input"].value;
        els["max-input"].value = Number.isFinite(settings.max) ? String(settings.max) : els["max-input"].value;
        const limited = settings.seconds !== 0;
        els["limit-toggle"].checked = limited;
        els["seconds-input"].disabled = !limited;
        els["seconds-input"].value = limited ? (Number.isFinite(settings.seconds) ? String(settings.seconds) : els["seconds-input"].value) : String(settings.secondsPick);
        els["explode-toggle"].checked = settings.timeoutExplodes;
        els["explode-toggle"].disabled = !limited;
        els["explode-note"].textContent = !limited ? "不限時，不會超時" : settings.timeoutExplodes ? "時間到，輪到的人直接爆炸" : "時間到換下一位，範圍不變";
        document.querySelectorAll("[data-start-mode]").forEach((button) => {
            const on = button.dataset.startMode === settings.startMode;
            button.setAttribute("aria-checked", String(on));
            button.tabIndex = on ? 0 : -1;
        });
    }

    function renderProblems() {
        const problems = Core.validate(settings);
        els["setup-problem"].textContent = problems[0] || "";
        els["start-button"].disabled = problems.length > 0;
        const rangeBad = problems.some((text) => text.includes("範圍") || text.includes("最大值"));
        els["min-input"].setAttribute("aria-invalid", String(rangeBad));
        els["max-input"].setAttribute("aria-invalid", String(rangeBad));
        els["seconds-input"].setAttribute("aria-invalid", String(problems.some((text) => text.includes("秒數"))));
        const names = settings.players.map(Core.cleanName);
        els["player-list"].querySelectorAll(".player-name").forEach((input, index) => {
            const name = names[index];
            input.setAttribute("aria-invalid", String(!name || names.indexOf(name) !== index));
        });
    }

    els["min-input"].addEventListener("input", () => {
        settings.min = parseNumber(els["min-input"].value);
        save();
        renderProblems();
    });
    els["max-input"].addEventListener("input", () => {
        settings.max = parseNumber(els["max-input"].value);
        save();
        renderProblems();
    });
    els["seconds-input"].addEventListener("input", () => {
        const value = parseNumber(els["seconds-input"].value);
        settings.seconds = value;
        if (value >= Core.MIN_SECONDS && value <= Core.MAX_SECONDS) {
            settings.secondsPick = value;
        }
        save();
        renderProblems();
    });
    els["limit-toggle"].addEventListener("change", () => {
        settings.seconds = els["limit-toggle"].checked ? settings.secondsPick : 0;
        save();
        renderOptions();
        renderProblems();
    });
    els["explode-toggle"].addEventListener("change", () => {
        settings.timeoutExplodes = els["explode-toggle"].checked;
        save();
        renderOptions();
    });
    document.querySelectorAll("[data-start-mode]").forEach((button) => {
        button.addEventListener("click", () => {
            settings.startMode = button.dataset.startMode;
            save();
            renderOptions();
        });
        button.addEventListener("keydown", (event) => {
            if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
                event.preventDefault();
                settings.startMode = settings.startMode === "first" ? "random" : "first";
                save();
                renderOptions();
                document.querySelector(`[data-start-mode="${settings.startMode}"]`).focus();
            }
        });
    });

    function renderSetup() {
        renderOptions();
        renderPlayers();
        renderProblems();
        renderSound();
    }

    // ---------- 音效（Web Audio，可關） ----------

    let audio = null;

    function ctx() {
        if (!settings.sound) {
            return null;
        }
        try {
            if (!audio) {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                audio = Ctx ? new Ctx() : null;
            }
            if (audio && audio.state === "suspended") {
                audio.resume();
            }
        } catch {
            audio = null;
        }
        return audio;
    }

    function tone(freq, duration, type, volume, delay) {
        const ac = ctx();
        if (!ac) {
            return;
        }
        const start = ac.currentTime + (delay || 0);
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type || "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume || 0.15, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain).connect(ac.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
    }

    const sound = {
        tick(fast) {
            tone(fast ? 1500 : 1100, 0.05, "square", 0.08);
        },
        ok() {
            tone(660, 0.09, "triangle", 0.14);
            tone(880, 0.12, "triangle", 0.12, 0.08);
        },
        bad() {
            tone(170, 0.22, "sawtooth", 0.12);
        },
        skip() {
            tone(440, 0.12, "triangle", 0.12);
            tone(330, 0.16, "triangle", 0.12, 0.12);
        },
        boom() {
            const ac = ctx();
            if (!ac) {
                return;
            }
            const length = Math.floor(ac.sampleRate * 1.6);
            const buffer = ac.createBuffer(1, length, ac.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < length; i += 1) {
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.4);
            }
            const source = ac.createBufferSource();
            source.buffer = buffer;
            const filter = ac.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.setValueAtTime(1800, ac.currentTime);
            filter.frequency.exponentialRampToValueAtTime(90, ac.currentTime + 1.4);
            const gain = ac.createGain();
            gain.gain.setValueAtTime(0.9, ac.currentTime);
            source.connect(filter).connect(gain).connect(ac.destination);
            source.start();
            tone(70, 0.9, "sine", 0.5);
        }
    };

    function renderSound() {
        document.querySelectorAll("[data-sound]").forEach((button) => {
            button.setAttribute("aria-pressed", String(settings.sound));
            button.querySelector("span").textContent = settings.sound ? "音效" : "靜音";
            button.querySelector("use").setAttribute("href", settings.sound ? "#i-sound" : "#i-mute");
        });
    }

    function toggleSound() {
        settings.sound = !settings.sound;
        save();
        renderSound();
        if (settings.sound) {
            sound.ok();
        }
    }

    document.querySelectorAll("[data-sound]").forEach((button) => button.addEventListener("click", toggleSound));

    // ---------- 畫面切換 ----------

    let wakeLock = null;

    function keepAwake(on) {
        try {
            if (on && !wakeLock && navigator.wakeLock) {
                navigator.wakeLock.request("screen").then((lock) => {
                    wakeLock = lock;
                }).catch(() => {});
            } else if (!on && wakeLock) {
                wakeLock.release().catch(() => {});
                wakeLock = null;
            }
        } catch {
            wakeLock = null;
        }
    }

    function show(view) {
        ["setup", "play", "boom", "log"].forEach((name) => {
            els[name].hidden = name !== view;
        });
        document.body.dataset.view = view;
        keepAwake(view === "play");
        window.scrollTo(0, 0);
    }

    // ---------- 一局 ----------

    let game = null;
    let deadline = 0;
    let left = 0;
    let paused = false;
    let frame = 0;
    let lastTick = 0;
    let fuseLength = 0;

    function playerName(index) {
        return game.players[index];
    }

    function startGame() {
        if (Core.validate(settings).length) {
            show("setup");
            renderSetup();
            return;
        }
        const clean = Object.assign({}, settings, { players: settings.players.map(Core.cleanName) });
        game = Core.createGame(clean, Math.random);
        paused = false;
        els.paused.hidden = true;
        els["last-move"].textContent = "";
        els["guess-input"].value = "";
        els["guess-error"].textContent = "";
        show("play");
        renderPlay(false);
        startTurn();
        focusInput();
    }

    function focusInput() {
        if (FINE_POINTER && !els["guess-form"].hidden && !paused) {
            els["guess-input"].focus({ preventScroll: true });
        }
    }

    function renderPlay(shrink) {
        els["range-low"].textContent = String(game.low);
        els["range-high"].textContent = String(game.high);
        if (shrink) {
            rangeEl.classList.remove("is-shrink");
            void rangeEl.offsetWidth;
            rangeEl.classList.add("is-shrink");
        }
        els["turn-name"].textContent = playerName(game.turn);
        const pair = Core.forcedPair(game);
        els.pair.hidden = !pair;
        els["guess-form"].hidden = Boolean(pair);
        if (pair) {
            els["pair-a"].querySelector(".pair-number").textContent = String(pair[0]);
            els["pair-b"].querySelector(".pair-number").textContent = String(pair[1]);
            els["pair-a"].setAttribute("aria-label", `選 ${pair[0]}`);
            els["pair-b"].setAttribute("aria-label", `選 ${pair[1]}`);
        }
        els["guess-input"].placeholder = `輸入 ${game.low}～${game.high}`;
        renderGuessed();
    }

    function resultWord(entry) {
        return entry.result === "tooHigh" ? "太大" : entry.result === "tooLow" ? "太小" : entry.result === "skip" ? "超時跳過" : "";
    }

    function renderGuessed() {
        const list = els["guessed-list"];
        const entries = game.history;
        const shown = list.children.length;
        if (shown > entries.length) {
            list.textContent = "";
        }
        for (let i = list.children.length; i < entries.length; i += 1) {
            const entry = entries[i];
            if (entry.result === "bomb" || entry.result === "timeout" || entry.result === "last") {
                continue;
            }
            const row = document.createElement("li");
            row.className = `guess-row${entry.result === "skip" ? " is-skip" : ""}${shown ? " is-new" : ""}`;
            row.innerHTML = '<span class="guess-who"><strong></strong><span></span></span><span class="guess-num"></span>';
            row.querySelector("strong").textContent = playerName(entry.player);
            row.querySelector(".guess-who span").textContent = resultWord(entry);
            row.querySelector(".guess-num").textContent = entry.guess === null ? "—" : String(entry.guess);
            list.append(row);
        }
        const count = entries.filter((entry) => entry.result === "tooHigh" || entry.result === "tooLow").length;
        els["guessed-count"].textContent = count ? `${count} 次` : "";
        els["guessed-empty"].hidden = list.children.length > 0;
    }

    // ---------- 倒數與引線 ----------

    function totalMs() {
        return game.seconds * 1000;
    }

    function startTurn() {
        cancelAnimationFrame(frame);
        lastTick = 0;
        const free = game.seconds === 0;
        els.timer.classList.toggle("is-free", free);
        if (free) {
            els.clock.textContent = "不限時";
            els["clock-unit"].textContent = "";
            drawFuse(1);
            document.body.dataset.hurry = "false";
            return;
        }
        els["clock-unit"].textContent = "秒";
        left = totalMs();
        deadline = performance.now() + left;
        drawTimer();
        if (!paused) {
            frame = requestAnimationFrame(loop);
        }
    }

    function loop() {
        if (paused || !game || game.status !== "playing") {
            return;
        }
        left = deadline - performance.now();
        if (left <= 0) {
            left = 0;
            drawTimer();
            onTimeout();
            return;
        }
        drawTimer();
        frame = requestAnimationFrame(loop);
    }

    function drawTimer() {
        const secs = Math.ceil(left / 1000);
        els.clock.textContent = String(secs);
        drawFuse(left / totalMs());
        const hurry = left > 0 && left <= HURRY_MS;
        document.body.dataset.hurry = String(hurry);
        if (hurry) {
            const slot = Math.ceil(left / 500);
            if (slot !== lastTick) {
                lastTick = slot;
                sound.tick(left <= 1500);
            }
        }
    }

    function drawFuse(ratio) {
        const path = els["fuse-path"];
        if (!fuseLength) {
            try {
                fuseLength = path.getTotalLength();
            } catch {
                fuseLength = 0;
            }
        }
        const r = Math.max(0, Math.min(1, ratio));
        let point = { x: 8 + 286 * r, y: 24 };
        if (fuseLength) {
            point = path.getPointAtLength(fuseLength * r);
        }
        els["fuse-mask-rect"].setAttribute("width", String(Math.max(0, point.x)));
        els["fuse-spark"].setAttribute("transform", `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
        els.timer.style.setProperty("--fuse", r.toFixed(3));
        els.timer.dataset.fuse = r.toFixed(2);
    }

    function setPaused(on) {
        if (!game || game.status !== "playing" || document.body.dataset.view !== "play" || paused === on) {
            return;
        }
        paused = on;
        els.paused.hidden = !on;
        els["pause-button"].querySelector("span").textContent = on ? "繼續" : "暫停";
        els["pause-button"].querySelector("use").setAttribute("href", on ? "#i-play" : "#i-pause");
        if (on) {
            cancelAnimationFrame(frame);
            if (game.seconds) {
                left = Math.max(0, deadline - performance.now());
            }
            document.body.dataset.hurry = "false";
            els["resume-button"].focus();
        } else {
            if (game.seconds) {
                deadline = performance.now() + left;
                frame = requestAnimationFrame(loop);
            }
            focusInput();
        }
    }

    function togglePause() {
        setPaused(!paused);
    }

    els["pause-button"].addEventListener("click", togglePause);
    els["resume-button"].addEventListener("click", () => setPaused(false));
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            setPaused(true);
        }
    });

    // ---------- 猜數字 ----------

    function fail(message) {
        els["guess-error"].textContent = message;
        const form = els["guess-form"];
        form.classList.remove("is-shake");
        void form.offsetWidth;
        form.classList.add("is-shake");
        sound.bad();
        focusInput();
    }

    function submitGuess() {
        if (!game || game.status !== "playing" || paused) {
            return;
        }
        const text = els["guess-input"].value.trim();
        if (!text) {
            fail(`先輸入一個數字（${game.low}～${game.high}）`);
            return;
        }
        if (!/^\d+$/.test(text)) {
            fail("只能輸入整數");
            return;
        }
        const n = Number(text);
        if (game.history.some((entry) => entry.guess === n)) {
            fail(`${n} 已經有人猜過了，要輸入 ${game.low}～${game.high}`);
            els["guess-input"].value = "";
            return;
        }
        if (n < game.low || n > game.high) {
            fail(`${n} 不在範圍內，要輸入 ${game.low}～${game.high}`);
            els["guess-input"].value = "";
            return;
        }
        applyGuess(n);
    }

    function applyGuess(n) {
        if (!Core.validGuess(game, n) || paused) {
            return;
        }
        const before = game;
        game = Core.guess(game, n);
        els["guess-input"].value = "";
        els["guess-error"].textContent = "";
        if (game.status === "exploded") {
            explode();
            return;
        }
        const entry = game.history[game.history.length - 1];
        els["last-move"].textContent = `${before.players[entry.player]} 猜 ${n}：${entry.result === "tooHigh" ? "太大了" : "太小了"}`;
        sound.ok();
        renderPlay(true);
        startTurn();
        focusInput();
    }

    function onTimeout() {
        const who = playerName(game.turn);
        game = Core.timeout(game);
        if (game.status === "exploded") {
            explode();
            return;
        }
        els["last-move"].textContent = `${who} 超時，換下一位（範圍不變）`;
        els["guess-input"].value = "";
        els["guess-error"].textContent = "";
        sound.skip();
        renderPlay(false);
        startTurn();
        focusInput();
    }

    els["guess-form"].addEventListener("submit", (event) => {
        event.preventDefault();
        submitGuess();
    });

    // 手機鍵盤：只留數字。
    els["guess-input"].addEventListener("input", () => {
        const clean = els["guess-input"].value.replace(/\D/g, "").slice(0, 4);
        if (clean !== els["guess-input"].value) {
            els["guess-input"].value = clean;
        }
        if (clean) {
            els["guess-error"].textContent = "";
        }
    });

    // 桌機用實體鍵直接輸入（readonly 讓注音輸入法不介入），手機照常用數字鍵盤。
    if (FINE_POINTER) {
        els["guess-input"].readOnly = true;
    }

    function typeDigit(digit) {
        const input = els["guess-input"];
        if (input.value.length >= 4) {
            return;
        }
        input.value += digit;
        els["guess-error"].textContent = "";
    }

    function pickPair(which) {
        const pair = Core.forcedPair(game);
        if (pair) {
            applyGuess(pair[which]);
        }
    }

    els["pair-a"].addEventListener("click", () => pickPair(0));
    els["pair-b"].addEventListener("click", () => pickPair(1));

    // ---------- 爆炸與紀錄 ----------

    function penaltyUrl() {
        const s = Core.summary(game);
        const reason = s.reason === "timeout" ? "超時" : "踩到炸彈";
        if (window.PenaltyCore && typeof window.PenaltyCore.handoffUrl === "function") {
            return window.PenaltyCore.handoffUrl(s.loserName, FROM, reason);
        }
        return `../penalty-wheel/?who=${encodeURIComponent(s.loserName)}&from=${encodeURIComponent(FROM)}&reason=${encodeURIComponent(reason)}`;
    }

    function explode() {
        cancelAnimationFrame(frame);
        document.body.dataset.hurry = "false";
        const s = Core.summary(game);
        els["boom-name"].textContent = s.loserName;
        const words = { bomb: "踩到炸彈", timeout: "超時爆炸", last: "躲不掉了" };
        els["boom-reason"].textContent = words[s.reason] || "踩到炸彈";
        els["boom-number"].textContent = String(s.bomb);
        const details = {
            bomb: `${s.loserName} 猜中 ${s.bomb}`,
            timeout: `${s.loserName} 時間到還沒猜`,
            last: `範圍只剩 ${s.bomb}，輪到 ${s.loserName}`
        };
        els["boom-detail"].textContent = details[s.reason] || "";
        // 打包版是獨立網站，沒有懲罰輪盤：兩個「去懲罰輪盤」拿掉了（data-hub-link）。
        if (els["boom-penalty"]) {
            const url = penaltyUrl();
            els["boom-penalty"].href = url;
            els["log-penalty"].href = url;
        }
        show("boom");
        const boom = els.boom;
        boom.classList.remove("is-blast");
        void boom.offsetWidth;
        boom.classList.add("is-blast");
        sound.boom();
        (els["boom-penalty"] || els["boom-again"]).focus({ preventScroll: true });
    }

    els.boom.addEventListener("animationend", (event) => {
        if (event.target === els.boom) {
            els.boom.classList.remove("is-blast");
        }
    });

    function renderLog() {
        const s = Core.summary(game);
        const body = els["log-body"];
        body.textContent = "";
        let low = game.min;
        let high = game.max;
        let closestMarked = false;
        game.history.forEach((entry, index) => {
            const row = document.createElement("tr");
            const span = `${low}～${high}`;
            let number = entry.guess === null ? "—" : String(entry.guess);
            let change = "";
            if (entry.result === "tooHigh" || entry.result === "tooLow") {
                change = `${span} → <strong>${entry.low}～${entry.high}</strong>`;
            } else if (entry.result === "bomb") {
                change = `${span} → <strong>爆炸</strong>`;
                row.className = "is-boom";
            } else if (entry.result === "timeout") {
                change = `${span} → <strong>超時爆炸</strong>`;
                row.className = "is-boom";
            } else if (entry.result === "skip") {
                change = `${span} → 超時，換下一位`;
            } else if (entry.result === "last") {
                number = String(entry.guess);
                change = `只剩 ${entry.low} → <strong>直接爆炸</strong>`;
                row.className = "is-boom";
            }
            if (!closestMarked && s.closest && entry.player === s.closest.player && entry.guess === s.closest.guess && entry.result !== "bomb") {
                row.classList.add("is-close");
                closestMarked = true;
            }
            row.innerHTML = `<td>${index + 1}</td><td class="log-who"></td><td class="log-num">${number}</td><td class="log-range">${change}</td>`;
            row.querySelector(".log-who").textContent = playerName(entry.player);
            body.append(row);
            low = entry.low;
            high = entry.high;
        });
        const words = { bomb: "踩到炸彈", timeout: "超時爆炸", last: "範圍只剩炸彈" };
        els["log-summary"].textContent = `炸彈 ${s.bomb}．${s.loserName} ${words[s.reason] || ""}．範圍 ${game.min}～${game.max}`;
        if (s.closest) {
            els["close-main"].textContent = `${s.closest.name} ${s.closest.guess}`;
            els["close-diff"].textContent = `（差 ${s.closest.diff}）`;
        } else {
            els["close-main"].textContent = "沒有人";
            els["close-diff"].textContent = "這局還沒人喊過安全的數字";
        }
        els["stat-bomb"].textContent = String(s.bomb);
        els["stat-guesses"].textContent = String(s.guesses);
        els["stat-loser"].textContent = s.loserName;
    }

    function showLog() {
        if (!game || game.status !== "exploded") {
            return;
        }
        renderLog();
        show("log");
        els["log-again"].focus({ preventScroll: true });
    }

    function backToSetup() {
        cancelAnimationFrame(frame);
        game = null;
        paused = false;
        document.body.dataset.hurry = "false";
        renderSetup();
        show("setup");
        els["start-button"].focus({ preventScroll: true });
    }

    els["start-button"].addEventListener("click", startGame);
    els["boom-again"].addEventListener("click", startGame);
    els["log-again"].addEventListener("click", startGame);
    els["boom-log"].addEventListener("click", showLog);
    els["log-setup"].addEventListener("click", backToSetup);

    // ---------- 結束與快速鍵一覽 ----------

    let pausedForDialog = false;

    function openQuit() {
        if (!game || game.status !== "playing") {
            return;
        }
        pausedForDialog = !paused;
        setPaused(true);
        els["quit-dialog"].showModal();
    }

    els["quit-button"].addEventListener("click", openQuit);
    els["quit-dialog"].addEventListener("close", () => {
        if (els["quit-dialog"].returnValue === "end") {
            els["quit-dialog"].returnValue = "";
            backToSetup();
            return;
        }
        if (pausedForDialog) {
            setPaused(false);
        }
        pausedForDialog = false;
    });

    let pausedForKeys = false;

    function openKeys() {
        pausedForKeys = Boolean(game && game.status === "playing" && document.body.dataset.view === "play" && !paused);
        if (pausedForKeys) {
            setPaused(true);
        }
        els["keys-dialog"].showModal();
    }

    els["keys-dialog"].addEventListener("close", () => {
        if (pausedForKeys) {
            setPaused(false);
        }
        pausedForKeys = false;
    });
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    // ---------- 鍵盤 ----------
    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。

    function digitOf(code) {
        const match = /^(?:Digit|Numpad)(\d)$/.exec(code);
        return match ? match[1] : null;
    }

    function goPenalty() {
        if (!els["boom-penalty"]) {
            return;
        }
        window.location.href = els["boom-penalty"].href;
    }

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        const code = event.code;
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (els["keys-dialog"].open) {
            if (event.key === "?" && take()) {
                els["keys-dialog"].close();
            }
            return;
        }
        if (els["quit-dialog"].open) {
            if ((code === "Enter" || code === "NumpadEnter" || code === "KeyQ") && take()) {
                els["quit-dialog"].close("end");
            }
            return;
        }
        const view = document.body.dataset.view;
        const target = event.target;
        const inText = target.matches && target.matches("input[type=text]:not([readonly])");
        const onButton = target.closest && target.closest("button, a");
        const enter = code === "Enter" || code === "NumpadEnter";

        if (event.key === "?" && !inText) {
            if (take()) {
                openKeys();
            }
            return;
        }

        if (view === "setup") {
            if (enter && !onButton && take()) {
                if (!els["start-button"].disabled) {
                    startGame();
                }
            } else if (code === "KeyM" && !inText && take()) {
                toggleSound();
            }
            return;
        }

        if (view === "boom" || view === "log") {
            if (code === "KeyR" || (enter && !onButton)) {
                if (take()) {
                    startGame();
                }
            } else if (code === "KeyW" && take()) {
                goPenalty();
            } else if (code === "KeyL" && view === "boom" && take()) {
                showLog();
            } else if ((code === "Escape" || code === "KeyS") && take()) {
                backToSetup();
            } else if (code === "KeyM" && take()) {
                toggleSound();
            }
            return;
        }

        if (view !== "play" || !game) {
            return;
        }
        // 遊戲中：字母只當快速鍵用（輸入框只收數字）。
        if (code === "KeyP") {
            if (take()) {
                togglePause();
            }
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                openQuit();
            }
            return;
        }
        if (code === "KeyM") {
            if (take()) {
                toggleSound();
            }
            return;
        }
        if (paused || game.status !== "playing") {
            return;
        }
        const digit = digitOf(code);
        if (Core.forcedPair(game)) {
            if ((digit === "1" || code === "ArrowLeft") && take()) {
                pickPair(0);
            } else if ((digit === "2" || code === "ArrowRight") && take()) {
                pickPair(1);
            }
            return;
        }
        if (inText) {
            // 手機或觸控筆電的可打字輸入框：照常輸入，Enter 交給表單。
            return;
        }
        if (digit !== null) {
            if (take()) {
                typeDigit(digit);
            }
            if (target !== els["guess-input"]) {
                focusInput();
            }
        } else if (code === "Backspace" && !onButton) {
            event.preventDefault();
            els["guess-input"].value = els["guess-input"].value.slice(0, -1);
        } else if (code === "Escape") {
            event.preventDefault();
            els["guess-input"].value = "";
            els["guess-error"].textContent = "";
        } else if (enter && !onButton && take()) {
            submitGuess();
        }
    });

    window.addEventListener("resize", () => {
        fuseLength = 0;
    });

    renderSetup();
    show("setup");
    window.NumberBombApp = {
        get game() {
            return game;
        },
        get settings() {
            return settings;
        }
    };
})();
