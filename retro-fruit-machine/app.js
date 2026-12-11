/*
 * 復古水果機：畫面、轉輪動畫、拉桿、音效與本機保存。
 * 規則與亂數結算都在 core.js，這裡只負責呈現與操作。
 */
(function () {
    "use strict";

    const Core = window.RetroFruitCore;
    const STORAGE_KEY = "retro_fruit_machine_v1";
    const REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
    const SUITS = [["♠", false], ["♥", true], ["♦", true], ["♣", false]];
    // 前兩輪中線相同且是這些圖案時，第三輪多轉一會兒
    const TEASE = ["seven", "bar", "melon", "bell"];
    const BULBS = 15;

    const $ = (id) => document.getElementById(id);
    const els = {
        cabinet: $("cabinet"),
        bulbs: $("bulbs"),
        paytable: $("paytable"),
        reels: $("reels"),
        reelButtons: Array.from(document.querySelectorAll("#reel-buttons .lamp")),
        message: $("message"),
        credit: $("credit-meter"),
        bet: $("bet-meter"),
        win: $("win-meter"),
        betButton: $("bet-button"),
        gambleButton: $("gamble-button"),
        collectButton: $("collect-button"),
        startButton: $("start-button"),
        refillButton: $("refill-button"),
        lever: $("lever"),
        gamble: $("gamble"),
        gambleTitle: $("gamble-title"),
        gambleCard: $("gamble-card"),
        gamblePrev: $("gamble-prev"),
        gambleBank: $("gamble-bank"),
        guessLow: $("guess-low"),
        guessHigh: $("guess-high"),
        sound: $("sound-toggle"),
        reset: $("reset-button"),
        stats: {
            spins: $("stat-spins"),
            hit: $("stat-hit"),
            ret: $("stat-return"),
            biggest: $("stat-biggest"),
            refills: $("stat-refills")
        }
    };

    let state = load();
    let busy = false;
    let spinHeld = [false, false, false];
    let creditTween = null;
    let suits = { card: SUITS[0], prev: SUITS[0] };
    const reelEls = [];

    // 測試可注入固定亂數序列；正式遊玩用 crypto
    function rng() {
        const queue = window.__RETRO_FRUIT_TEST_RANDOM__;
        if (Array.isArray(queue) && queue.length) {
            return queue.shift();
        }
        return Core.randomUnit();
    }

    function load() {
        try {
            return Core.normalize(JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch (error) {
            return Core.createState();
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (error) {
            // 無痕或封鎖儲存時照樣能玩，只是不保存
        }
    }

    // ---------- 音效：Web Audio 即時合成 ----------

    const audio = (function () {
        let ctx = null;

        function context() {
            if (!state.sound) {
                return null;
            }
            if (!ctx) {
                const AudioContext = window.AudioContext || window.webkitAudioContext;
                if (!AudioContext) {
                    return null;
                }
                ctx = new AudioContext();
            }
            if (ctx.state === "suspended") {
                ctx.resume();
            }
            return ctx;
        }

        function tone(freq, duration, options = {}) {
            const c = context();
            if (!c) {
                return;
            }
            const start = c.currentTime + (options.at || 0);
            const osc = c.createOscillator();
            const gain = c.createGain();
            osc.type = options.type || "square";
            osc.frequency.setValueAtTime(freq, start);
            if (options.slide) {
                osc.frequency.exponentialRampToValueAtTime(options.slide, start + duration);
            }
            gain.gain.setValueAtTime(options.gain || 0.05, start);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
            osc.connect(gain).connect(c.destination);
            osc.start(start);
            osc.stop(start + duration + 0.02);
        }

        function noise(duration, level) {
            const c = context();
            if (!c) {
                return;
            }
            const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * duration), c.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < data.length; i += 1) {
                data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
            }
            const source = c.createBufferSource();
            const gain = c.createGain();
            gain.gain.value = level;
            source.buffer = buffer;
            source.connect(gain).connect(c.destination);
            source.start();
        }

        function melody(notes, step, length, gain) {
            notes.forEach((freq, i) => tone(freq, length, { type: "triangle", gain, at: i * step }));
        }

        return {
            tick: () => tone(1400, 0.015, { gain: 0.018 }),
            thunk: () => {
                tone(150, 0.14, { type: "sine", gain: 0.3, slide: 55 });
                noise(0.05, 0.08);
            },
            click: () => tone(720, 0.03, { gain: 0.04 }),
            ratchet: () => noise(0.025, 0.07),
            coin: () => tone(1900, 0.045, { gain: 0.025 }),
            tease: () => melody([392, 440, 494, 523, 587], 0.11, 0.1, 0.05),
            feature: (kind) => melody(kind === "hold" ? [880, 660, 880, 660] : [523, 784, 523, 784], 0.08, 0.07, 0.06),
            up: () => melody([523, 659, 784], 0.07, 0.12, 0.08),
            lose: () => tone(330, 0.4, { type: "sawtooth", gain: 0.05, slide: 100 }),
            win: (ratio) => {
                if (ratio >= 50) {
                    melody([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.1, 0.18, 0.09);
                } else if (ratio >= 10) {
                    melody([523, 659, 784, 1047], 0.09, 0.16, 0.09);
                } else {
                    melody([659, 880], 0.08, 0.12, 0.08);
                }
            }
        };
    })();

    // ---------- 畫面骨架 ----------

    function symbolSvg(symbol) {
        return `<svg viewBox="0 0 64 64" role="img" aria-label="${Core.SYMBOLS[symbol].name}"><use href="#sym-${symbol}"></use></svg>`;
    }

    function cellsHtml(symbols) {
        return symbols.map((symbol) => `<div class="cell" data-symbol="${symbol}">${symbolSvg(symbol)}</div>`).join("");
    }

    function buildMachine() {
        els.bulbs.innerHTML = Array.from({ length: BULBS }, (_, i) => `<i style="--i:${i}"></i>`).join("");
        els.paytable.innerHTML = Core.PAYTABLE.map((entry) => {
            const icons = entry.symbols.map((symbol) => (symbol ? symbolSvg(symbol) : '<span class="any" aria-hidden="true">–</span>')).join("");
            return `<li data-combo="${entry.id}"><span class="icons" aria-label="${entry.label}">${icons}</span><strong></strong></li>`;
        }).join("");
        for (let reel = 0; reel < 3; reel += 1) {
            const el = document.createElement("div");
            el.className = "reel";
            el.dataset.reel = String(reel);
            const track = document.createElement("div");
            track.className = "track";
            el.appendChild(track);
            els.reels.appendChild(el);
            reelEls.push({ el, track });
        }
        drawReels();
    }

    function drawReel(reel) {
        reelEls[reel].track.innerHTML = cellsHtml(Core.windowSymbols(state.stops)[reel]);
    }

    function drawReels() {
        [0, 1, 2].forEach(drawReel);
    }

    // ---------- 轉輪動畫 ----------

    function cellHeight() {
        return reelEls[0].el.getBoundingClientRect().height / 3;
    }

    // 由上往下排出 to-1 … from+1 的實際輪帶格子，整條往下捲到 to 停在中線。
    function rollReel(reel, from, to, loops, duration, spinning) {
        const strip = Core.REEL_STRIPS[reel];
        const steps = Core.wrap(from - to, strip.length) + loops * strip.length;
        const { track } = reelEls[reel];
        if (REDUCED_MOTION || steps === 0) {
            drawReel(reel);
            return Promise.resolve();
        }
        const symbols = Array.from({ length: steps + 3 }, (_, k) => strip[Core.wrap(to - 1 + k, strip.length)]);
        track.innerHTML = cellsHtml(symbols);
        const cell = cellHeight();
        const top = -steps * cell;
        const frames = spinning
            ? [
                { transform: `translateY(${top}px)`, filter: "blur(0)", offset: 0, easing: "ease-out" },
                { transform: `translateY(${top - cell * 0.18}px)`, filter: "blur(0)", offset: 0.07, easing: "cubic-bezier(.4,.05,.3,1)" },
                { transform: `translateY(${top * 0.75}px)`, filter: "blur(2px)", offset: 0.3 },
                { transform: `translateY(${cell * 0.14}px)`, filter: "blur(0)", offset: 0.9, easing: "ease-in-out" },
                { transform: "translateY(0)", filter: "blur(0)", offset: 1 }
            ]
            : [
                { transform: `translateY(${top}px)`, easing: "cubic-bezier(.3,.1,.4,1)" },
                { transform: `translateY(${cell * 0.1}px)`, offset: 0.75 },
                { transform: "translateY(0)" }
            ];
        return track.animate(frames, { duration }).finished.then(() => drawReel(reel));
    }

    async function animateSpin(result) {
        const line = Core.lineSymbols(result.stops);
        const tease = !result.held[2] && line[0] === line[1] && TEASE.includes(line[0]);
        const ticker = REDUCED_MOTION ? null : setInterval(audio.tick, 80);
        const jobs = [0, 1, 2].map((reel) => {
            if (result.held[reel]) {
                return Promise.resolve();
            }
            const extra = reel === 2 && tease ? 1 : 0;
            const duration = 950 + reel * 380 + extra * 1300;
            return rollReel(reel, result.from[reel], result.stops[reel], 2 + reel + extra * 2, duration, true).then(() => {
                if (!REDUCED_MOTION) {
                    audio.thunk();
                }
                if (reel === 1 && tease) {
                    els.cabinet.classList.add("is-tease");
                    setMessage("聽牌！第三輪……");
                    audio.tease();
                }
            });
        });
        await Promise.all(jobs);
        clearInterval(ticker);
        els.cabinet.classList.remove("is-tease");
    }

    // ---------- 計分器 ----------

    function tweenCredits(from, to) {
        if (creditTween) {
            cancelAnimationFrame(creditTween);
            creditTween = null;
        }
        if (REDUCED_MOTION || to <= from) {
            els.credit.textContent = String(to);
            return;
        }
        const duration = Math.min(1600, 300 + (to - from) * 12);
        const started = performance.now();
        let lastBlip = 0;
        const frame = (now) => {
            const t = Math.min(1, (now - started) / duration);
            els.credit.textContent = String(Math.round(from + (to - from) * t));
            if (now - lastBlip > 70) {
                audio.coin();
                lastBlip = now;
            }
            creditTween = t < 1 ? requestAnimationFrame(frame) : null;
        };
        creditTween = requestAnimationFrame(frame);
    }

    function setMessage(text) {
        els.message.textContent = text;
    }

    // ---------- 狀態呈現 ----------

    function canStart() {
        return !busy && !state.gamble && Core.canSpin(state);
    }

    function render() {
        const feature = state.feature;
        const holding = feature && feature.type === "hold";
        const nudging = feature && feature.type === "nudge";
        const pending = state.pendingWin > 0;

        if (!creditTween) {
            els.credit.textContent = String(state.credits);
        }
        els.bet.textContent = String(state.bet);
        els.win.textContent = String(state.pendingWin);

        els.paytable.querySelectorAll("li").forEach((li, index) => {
            li.querySelector("strong").textContent = String(Core.PAYTABLE[index].multiplier * state.bet);
        });

        els.reelButtons.forEach((button, reel) => {
            const held = holding && feature.held[reel];
            button.classList.toggle("is-hold", Boolean(holding && !held));
            button.classList.toggle("is-held", Boolean(held));
            button.classList.toggle("is-nudge", Boolean(nudging));
            button.disabled = busy || Boolean(state.gamble) || !(holding || nudging);
            button.firstElementChild.textContent = nudging ? "推 ▼" : held ? "保留中" : "HOLD";
            button.setAttribute("aria-label", nudging ? `把第 ${reel + 1} 輪往下推一格` : held ? `取消保留第 ${reel + 1} 輪` : `保留第 ${reel + 1} 輪`);
            button.setAttribute("aria-pressed", held ? "true" : "false");
            reelEls[reel].el.classList.toggle("is-held", Boolean(held || (busy && spinHeld[reel])));
        });

        const broke = !Core.canSpin(state) && !pending;
        els.startButton.hidden = broke;
        els.refillButton.hidden = !broke;
        els.refillButton.disabled = busy;
        els.startButton.disabled = !canStart();
        els.startButton.classList.toggle("is-ready", canStart() && !pending && !feature);
        els.lever.disabled = !canStart();
        els.betButton.disabled = busy || pending || Boolean(nudging) || Boolean(state.gamble);
        els.gambleButton.disabled = busy || !pending || Boolean(state.gamble);
        els.gambleButton.classList.toggle("is-ready", !els.gambleButton.disabled);
        els.collectButton.disabled = busy || !pending;
        els.collectButton.classList.toggle("is-ready", !els.collectButton.disabled);

        const stats = state.stats;
        els.stats.spins.textContent = String(stats.spins);
        els.stats.hit.textContent = stats.spins ? `${Math.round((stats.wins / stats.spins) * 100)}%` : "—";
        els.stats.ret.textContent = stats.paid ? `${Math.round((stats.won / stats.paid) * 100)}%` : "—";
        els.stats.biggest.textContent = String(stats.biggest);
        els.stats.refills.textContent = String(stats.refills);
        els.sound.checked = state.sound;

        renderGamble();
    }

    function clearWin() {
        els.cabinet.classList.remove("is-win");
        els.paytable.querySelectorAll(".is-lit").forEach((li) => li.classList.remove("is-lit"));
        reelEls.forEach(({ el }) => el.classList.remove("is-win"));
    }

    function showWin(combo, amount) {
        els.cabinet.classList.add("is-win");
        const li = els.paytable.querySelector(`[data-combo="${combo.id}"]`);
        if (li) {
            li.classList.add("is-lit");
        }
        combo.symbols.forEach((symbol, reel) => {
            if (symbol) {
                reelEls[reel].el.classList.add("is-win");
            }
        });
        audio.win(amount / state.bet);
        setMessage(`${combo.label}！贏得 ${amount} 點。收下，或按「比大小」加倍。`);
    }

    // ---------- 操作 ----------

    async function spin() {
        if (!canStart()) {
            return;
        }
        const before = state;
        const outcome = Core.spin(state, rng);
        state = outcome.state;
        save();
        busy = true;
        spinHeld = outcome.result.held;
        clearWin();
        if (outcome.result.collected) {
            tweenCredits(before.credits, before.credits + outcome.result.collected - before.bet);
        }
        setMessage(spinHeld.some(Boolean) ? "保留的輪不動，其他輪轉……" : "轉動中……");
        render();
        await animateSpin(outcome.result);
        busy = false;
        spinHeld = [false, false, false];
        afterSpin(outcome.result);
        render();
    }

    function afterSpin(result) {
        if (result.win) {
            showWin(result.combo, result.win);
            return;
        }
        const feature = state.feature;
        if (feature && feature.type === "hold") {
            audio.feature("hold");
            setMessage("HOLD 亮了！最多保留兩輪，再按開始。");
            return;
        }
        if (feature && feature.type === "nudge") {
            audio.feature("nudge");
            setMessage(`推輪 ×${feature.left}：按藍燈把該輪往下推一格，上面那格會進中線。`);
            return;
        }
        const line = Core.lineSymbols(result.stops);
        setMessage(line[0] === line[1] || line[1] === line[2] ? "差一點！再來一次。" : "沒中，再來一次。");
    }

    async function reelButton(reel) {
        if (busy || state.gamble || !state.feature) {
            return;
        }
        if (state.feature.type === "hold") {
            const next = Core.toggleHold(state, reel);
            if (next === state) {
                setMessage("最多只能保留兩輪。");
                return;
            }
            state = next;
            audio.click();
            const count = state.feature.held.filter(Boolean).length;
            setMessage(count ? `已保留 ${count} 輪，按開始轉其他輪。` : "HOLD 亮了！最多保留兩輪，再按開始。");
            render();
            return;
        }
        const from = state.stops[reel];
        const outcome = Core.nudge(state, reel);
        state = outcome.state;
        save();
        busy = true;
        render();
        await rollReel(reel, from, state.stops[reel], 0, 320, false);
        audio.thunk();
        busy = false;
        if (outcome.win) {
            showWin(outcome.combo, outcome.win);
        } else if (state.feature) {
            setMessage(`還可以推 ${state.feature.left} 次。`);
        } else {
            setMessage("推輪用完了，沒推中。");
        }
        render();
    }

    function collect() {
        if (busy || state.pendingWin <= 0) {
            return;
        }
        const from = state.credits;
        const outcome = Core.collect(state);
        state = outcome.state;
        save();
        clearWin();
        tweenCredits(from, state.credits);
        setMessage(`收下 ${outcome.amount} 點。`);
        render();
    }

    function cycleBet() {
        const next = Core.BETS[(Core.BETS.indexOf(state.bet) + 1) % Core.BETS.length];
        const updated = Core.setBet(state, next);
        if (updated === state || busy || state.gamble) {
            return;
        }
        state = updated;
        save();
        audio.click();
        setMessage(`押注 ${state.bet} 點，賠率表已換成這個押注能拿的點數。`);
        render();
    }

    function refill() {
        if (busy) {
            return;
        }
        const from = state.credits;
        state = Core.refill(state);
        save();
        tweenCredits(from, state.credits);
        setMessage(`補回 ${Core.START_CREDITS} 點虛擬點數，不用錢。`);
        render();
    }

    // ---------- 比大小 ----------

    function paintCard(el, rank, suit) {
        el.innerHTML = `${RANKS[rank]}<small>${suit[0]}</small>`;
        el.classList.toggle("is-red", suit[1]);
        el.setAttribute("aria-label", `${RANKS[rank]}`);
    }

    function randomSuit() {
        return SUITS[Math.floor(Math.random() * SUITS.length)];
    }

    function renderGamble() {
        const gamble = state.gamble;
        els.gamble.hidden = !gamble;
        if (!gamble) {
            return;
        }
        const live = state.pendingWin > 0;
        els.gambleTitle.textContent = live ? `比大小 · 第 ${gamble.round + 1}／${Core.GAMBLE_ROUNDS} 回 · 同點算輸` : "比大小";
        paintCard(els.gambleCard, gamble.card, suits.card);
        if (gamble.last) {
            paintCard(els.gamblePrev, gamble.last.from, suits.prev);
        } else {
            els.gamblePrev.innerHTML = "";
        }
        els.gambleBank.textContent = String(state.pendingWin);
        const odds = Core.gambleOdds(gamble.card, state.pendingWin);
        [["low", els.guessLow, "猜小 ▼"], ["high", els.guessHigh, "猜大 ▲"]].forEach(([side, button, label]) => {
            const option = odds[side];
            const pct = Math.round(option.chance * 100);
            button.innerHTML = option.available
                ? `${label}<small>${pct}% 機會 · 拿 ${option.amount}</small>`
                : `${label}<small>${pct ? "不划算" : "不可能"}</small>`;
            button.disabled = busy || !live || !option.available;
        });
    }

    function startGamble() {
        if (busy || state.pendingWin <= 0 || state.gamble) {
            return;
        }
        state = Core.startGamble(state, rng);
        suits = { card: randomSuit(), prev: suits.card };
        clearWin();
        audio.click();
        setMessage("下一張比這張大還是小？按鈕上寫了機會和能拿的點數。");
        render();
    }

    function wait(ms) {
        return new Promise((resolve) => setTimeout(resolve, REDUCED_MOTION ? 0 : ms));
    }

    async function guess(side) {
        if (busy || !state.gamble || state.pendingWin <= 0) {
            return;
        }
        const before = state;
        const outcome = Core.guess(state, side, rng);
        if (outcome.state === before) {
            return;
        }
        busy = true;
        render();
        els.gambleCard.classList.remove("is-flip");
        void els.gambleCard.offsetWidth;
        els.gambleCard.classList.add("is-flip");
        await wait(180);
        state = outcome.state;
        suits = { card: randomSuit(), prev: suits.card };
        save();
        if (!state.gamble) {
            // 第五回或到上限，自動收下
            busy = false;
            audio.up();
            tweenCredits(before.credits, state.credits);
            setMessage(`翻到 ${RANKS[outcome.card]}，猜中！自動收下 ${outcome.collected} 點。`);
            render();
            return;
        }
        render();
        await wait(180);
        if (outcome.won) {
            busy = false;
            audio.up();
            setMessage(`翻到 ${RANKS[outcome.card]}，猜中！獎金變成 ${state.pendingWin}。繼續猜或收下。`);
            render();
            return;
        }
        audio.lose();
        setMessage(`翻到 ${RANKS[outcome.card]}，沒猜中，獎金歸零。`);
        await wait(1300);
        state = Core.closeGamble(state);
        busy = false;
        render();
    }

    // ---------- 拉桿 ----------

    const lever = { dragging: false, startY: 0, pull: 0, moved: false, notch: 0, suppressClick: false };

    function setPull(pull) {
        lever.pull = pull;
        const angle = pull * (Math.PI * 0.82);
        const rod = els.lever.querySelector(".lever-rod").offsetHeight;
        els.lever.style.setProperty("--cos", Math.cos(angle).toFixed(3));
        els.lever.style.setProperty("--drop", `${(rod * (1 - Math.cos(angle))).toFixed(1)}px`);
        els.lever.style.setProperty("--grow", (1 + 0.28 * Math.sin(angle)).toFixed(3));
    }

    function releaseLever() {
        els.lever.classList.add("is-return");
        setPull(0);
    }

    // 鍵盤或點一下：自動拉到底再放開
    function pullAndSpin() {
        if (!canStart()) {
            return;
        }
        if (REDUCED_MOTION || els.lever.offsetParent === null) {
            spin();
            return;
        }
        els.lever.classList.remove("is-return");
        const started = performance.now();
        const frame = (now) => {
            const t = Math.min(1, (now - started) / 170);
            setPull(t);
            if (t < 1) {
                requestAnimationFrame(frame);
            } else {
                audio.ratchet();
                releaseLever();
                spin();
            }
        };
        requestAnimationFrame(frame);
    }

    function bindLever() {
        els.lever.addEventListener("pointerdown", (event) => {
            if (!canStart()) {
                return;
            }
            lever.dragging = true;
            lever.moved = false;
            lever.notch = 0;
            lever.startY = event.clientY;
            els.lever.setPointerCapture(event.pointerId);
            els.lever.classList.remove("is-return");
            els.lever.classList.add("is-dragging");
        });
        els.lever.addEventListener("pointermove", (event) => {
            if (!lever.dragging) {
                return;
            }
            const dy = event.clientY - lever.startY;
            if (Math.abs(dy) > 4) {
                lever.moved = true;
            }
            const rod = els.lever.querySelector(".lever-rod").offsetHeight;
            const pull = Math.max(0, Math.min(1, dy / (rod * 1.6)));
            setPull(pull);
            const notch = Math.floor(pull * 5);
            if (notch > lever.notch) {
                audio.ratchet();
            }
            lever.notch = notch;
        });
        const end = () => {
            if (!lever.dragging) {
                return;
            }
            lever.dragging = false;
            lever.suppressClick = true;
            els.lever.classList.remove("is-dragging");
            const fire = lever.pull >= 0.7;
            const tapped = !lever.moved;
            releaseLever();
            if (fire) {
                spin();
            } else if (tapped) {
                pullAndSpin();
            }
        };
        els.lever.addEventListener("pointerup", end);
        els.lever.addEventListener("pointercancel", end);
        els.lever.addEventListener("click", () => {
            // 滑鼠操作已在 pointerup 處理；這裡只接鍵盤的 Enter
            if (lever.suppressClick) {
                lever.suppressClick = false;
                return;
            }
            pullAndSpin();
        });
    }

    // ---------- 綁定 ----------

    function bind() {
        els.startButton.addEventListener("click", pullAndSpin);
        els.betButton.addEventListener("click", cycleBet);
        els.gambleButton.addEventListener("click", startGamble);
        els.collectButton.addEventListener("click", collect);
        els.refillButton.addEventListener("click", refill);
        els.reelButtons.forEach((button, reel) => button.addEventListener("click", () => reelButton(reel)));
        els.guessLow.addEventListener("click", () => guess("low"));
        els.guessHigh.addEventListener("click", () => guess("high"));
        els.sound.addEventListener("change", () => {
            state.sound = els.sound.checked;
            save();
        });
        els.reset.addEventListener("click", () => {
            if (busy || !window.confirm("重設會把點數回到 100，並清除這台機器的戰績。確定嗎？")) {
                return;
            }
            state = Core.reset(state);
            save();
            clearWin();
            drawReels();
            setMessage("已重設，點數回到 100。");
            render();
        });
        bindLever();

        document.addEventListener("keydown", (event) => {
            if (event.target.closest("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) {
                return;
            }
            const key = event.key;
            if (key === " ") {
                event.preventDefault();
                if (!event.repeat) {
                    pullAndSpin();
                }
                return;
            }
            if (key === "1" || key === "2" || key === "3") {
                reelButton(Number(key) - 1);
            } else if (key === "g" || key === "G") {
                startGamble();
            } else if (key === "c" || key === "C") {
                collect();
            } else if (key === "b" || key === "B") {
                cycleBet();
            } else if (state.gamble && (key === "ArrowLeft" || key === "ArrowDown")) {
                event.preventDefault();
                guess("low");
            } else if (state.gamble && (key === "ArrowRight" || key === "ArrowUp")) {
                event.preventDefault();
                guess("high");
            }
        });
    }

    buildMachine();
    bind();
    render();
})();
