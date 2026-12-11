/* 水果老虎機：畫面、動畫、鍵盤、合成音效與本機保存。 */
(() => {
    "use strict";

    const Core = window.FruitSlotCore;
    const STORAGE_KEY = "fruit_slot_machine_v1";
    const REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const REEL_DURATIONS = REDUCED_MOTION ? [40, 50, 60] : [950, 1200, 1450];
    const TRACK_PREFIX = 72;
    const TRACK_TAIL = 36;
    const $ = (id) => document.getElementById(id);
    const el = {
        balance: $("balance-value"),
        bet: $("bet-value"),
        jackpot: $("jackpot-value"),
        free: $("free-value"),
        reels: $("reels"),
        result: $("result-message"),
        paylineLights: $("payline-lights"),
        winningLines: $("winning-lines"),
        betButtons: $("bet-buttons"),
        spin: $("spin-button"),
        autoCount: $("auto-count"),
        auto: $("auto-button"),
        stop: $("stop-button"),
        sound: $("sound-toggle"),
        reset: $("reset-button"),
        doubleModal: $("double-modal"),
        doubleCard: document.querySelector(".double-card"),
        doubleAmount: $("double-amount"),
        doubleStatus: $("double-status"),
        coinBurst: $("coin-burst"),
        payout: $("payout-table"),
        history: $("history-list"),
        statSpins: $("stat-spins"),
        statRate: $("stat-rate"),
        statBiggest: $("stat-biggest"),
        statPaid: $("stat-paid"),
        toast: $("toast")
    };

    let state = load();
    let spinning = false;
    let autoRemaining = 0;
    let autoFree = false;
    let sequenceTimer = 0;
    let spinTimer = 0;
    let reelTimers = [];
    let toastTimer = 0;
    let balanceAnimation = 0;
    let resolutionTimer = 0;
    let pointsSettling = false;
    let doubleResult = null;
    let displayedBalance = state.balance;
    let audio = null;
    let shownGrid = state.last && state.last.grid ? state.last.grid : Core.gridFromStops([0, 8, 15]);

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
            // 無痕模式或可用空間不足時，遊戲仍可在目前頁面進行。
        }
    }

    function number(value) {
        return new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(value || 0);
    }

    function toast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2600);
    }

    function secureRandom() {
        if (Array.isArray(window.__FRUIT_SLOT_TEST_RANDOM__) && window.__FRUIT_SLOT_TEST_RANDOM__.length) {
            return window.__FRUIT_SLOT_TEST_RANDOM__.shift();
        }
        const values = new Uint32Array(1);
        if (window.crypto && window.crypto.getRandomValues) {
            window.crypto.getRandomValues(values);
            return values[0] / 4294967296;
        }
        return Math.random();
    }

    function nextStops() {
        if (Array.isArray(window.__FRUIT_SLOT_TEST_STOPS__) && window.__FRUIT_SLOT_TEST_STOPS__.length) {
            return window.__FRUIT_SLOT_TEST_STOPS__.shift();
        }
        return Core.randomStops(secureRandom);
    }

    function ensureAudio() {
        if (!state.sound) {
            return null;
        }
        if (!audio) {
            const Context = window.AudioContext || window.webkitAudioContext;
            if (!Context) {
                return null;
            }
            audio = new Context();
        }
        if (audio.state === "suspended") {
            audio.resume();
        }
        return audio;
    }

    function tone(frequency, delay, duration, volume, type = "square") {
        if (!audio || !state.sound) {
            return;
        }
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, audio.currentTime + delay);
        gain.gain.setValueAtTime(Math.max(.0001, volume), audio.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + delay + duration);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(audio.currentTime + delay);
        oscillator.stop(audio.currentTime + delay + duration + .03);
    }

    function playSpin() {
        if (!ensureAudio()) {
            return;
        }
        tone(132, 0, .13, .06, "sawtooth");
        tone(168, .12, .12, .05, "sawtooth");
        tone(208, .24, .1, .04, "sawtooth");
    }

    function playWin(jackpot) {
        if (!ensureAudio()) {
            return;
        }
        if (jackpot) {
            [440, 554, 659, 880, 1108].forEach((frequency, index) => tone(frequency, index * .1, .24, .10, "triangle"));
            return;
        }
        tone(659, 0, .13, .09, "triangle");
        tone(880, .11, .26, .1, "triangle");
    }

    function playLoss() {
        if (!ensureAudio()) {
            return;
        }
        tone(190, 0, .21, .08, "sine");
    }

    function symbolHtml(symbol) {
        const entry = Core.SYMBOLS[symbol] || { glyph: "?" };
        return entry.glyph;
    }

    function setDisplayedBalance(value) {
        displayedBalance = Math.max(0, Math.round(Number(value) || 0));
        el.balance.textContent = number(displayedBalance);
    }

    function clearBalanceEffects() {
        cancelAnimationFrame(balanceAnimation);
        clearTimeout(resolutionTimer);
        el.balance.closest(".meter-credit").classList.remove("is-changing", "is-gain", "is-loss");
        el.coinBurst.replaceChildren();
    }

    function launchCoinBurst(delta) {
        if (REDUCED_MOTION || !delta) {
            return;
        }
        const count = Math.min(14, Math.max(6, Math.ceil(Math.abs(delta) / 100)));
        const coins = [];
        for (let index = 0; index < count; index += 1) {
            const coin = document.createElement("span");
            coin.className = "burst-coin";
            coin.textContent = delta > 0 ? "✦" : "−";
            // 視覺粒子不參與遊戲亂數，不能影響核心停格或猜大小結果。
            coin.style.setProperty("--coin-x", `${(Math.random() - .5) * 260}px`);
            coin.style.setProperty("--coin-y", `${-80 - Math.random() * 160}px`);
            coin.style.setProperty("--coin-delay", `${index * 24}ms`);
            coins.push(coin);
        }
        el.coinBurst.replaceChildren(...coins);
    }

    function animateBalanceTo(target, options = {}) {
        const finalValue = Math.max(0, Math.round(Number(target) || 0));
        const startValue = displayedBalance;
        const delta = finalValue - startValue;
        const finish = typeof options.onComplete === "function" ? options.onComplete : () => {};
        clearBalanceEffects();
        if (!delta || REDUCED_MOTION) {
            setDisplayedBalance(finalValue);
            finish();
            return;
        }
        pointsSettling = true;
        const meter = el.balance.closest(".meter-credit");
        meter.classList.add("is-changing", delta > 0 ? "is-gain" : "is-loss");
        launchCoinBurst(delta);
        const duration = options.duration || (delta > 0 ? 820 : 300);
        const startedAt = performance.now();
        const step = (now) => {
            const progress = Math.min(1, (now - startedAt) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayedBalance(startValue + delta * eased);
            if (progress < 1) {
                balanceAnimation = requestAnimationFrame(step);
                return;
            }
            pointsSettling = false;
            meter.classList.remove("is-changing", "is-gain", "is-loss");
            finish();
        };
        balanceAnimation = requestAnimationFrame(step);
    }

    function updateGrid(grid, lineWins = []) {
        if (!grid) {
            return;
        }
        const winning = new Set();
        (lineWins || []).forEach((line) => line.rows.forEach((row, column) => winning.add(`${column}-${row}`)));
        grid.forEach((column, columnIndex) => {
            column.forEach((symbol, rowIndex) => {
                const cell = document.querySelector(`[data-cell="${columnIndex}-${rowIndex}"]`);
                if (!cell) {
                    return;
                }
                cell.textContent = symbolHtml(symbol);
                cell.className = `symbol-${symbol}${winning.has(`${columnIndex}-${rowIndex}`) ? " winning" : ""}`;
                cell.dataset.symbol = symbol;
            });
        });
    }

    function playReelStop(index) {
        if (!ensureAudio()) {
            return;
        }
        tone(310 - index * 28, 0, .07, .055, "square");
    }

    function trackSymbol(symbol) {
        const item = document.createElement("span");
        item.className = `track-symbol symbol-${symbol}`;
        item.textContent = symbolHtml(symbol);
        item.dataset.symbol = symbol;
        return item;
    }

    function prepareReelTracks(grid) {
        const reels = Array.from(el.reels.querySelectorAll(".reel"));
        reels.forEach((reel, index) => {
            const track = reel.querySelector(".reel-track");
            const strip = Core.REEL_STRIPS[index];
            const symbols = [];
            for (let offset = 0; offset < TRACK_PREFIX; offset += 1) {
                symbols.push(strip[offset % strip.length]);
            }
            symbols.push(...grid[index]);
            for (let offset = 0; offset < TRACK_TAIL; offset += 1) {
                symbols.push(strip[offset % strip.length]);
            }
            track.replaceChildren(...symbols.map(trackSymbol));
            const cellHeight = reel.querySelector(".reel-window").getBoundingClientRect().height / 3;
            const start = TRACK_PREFIX + TRACK_TAIL;
            track.style.transition = "none";
            track.style.transform = `translateY(${-start * cellHeight}px)`;
            track.dataset.cellHeight = String(cellHeight);
            reel.dataset.state = "spinning";
            reel.classList.remove("is-stopped");
            reel.classList.add("is-spinning");
        });
    }

    function animateReels() {
        const reels = Array.from(el.reels.querySelectorAll(".reel"));
        reelTimers.forEach((id) => clearTimeout(id));
        reelTimers = [];
        if (REDUCED_MOTION) {
            reels.forEach((reel) => {
                reel.classList.remove("is-spinning");
                reel.classList.add("is-stopped");
                reel.dataset.state = "stopped";
            });
            return;
        }
        requestAnimationFrame(() => requestAnimationFrame(() => {
            reels.forEach((reel, index) => {
                const track = reel.querySelector(".reel-track");
                const cellHeight = Number(track.dataset.cellHeight);
                track.style.transition = `transform ${REEL_DURATIONS[index]}ms cubic-bezier(.12, .72, .18, 1)`;
                track.style.transform = `translateY(${-TRACK_PREFIX * cellHeight}px)`;
                reelTimers.push(setTimeout(() => {
                    reel.classList.remove("is-spinning");
                    reel.classList.add("is-stopped");
                    reel.dataset.state = "stopped";
                    playReelStop(index);
                }, REEL_DURATIONS[index]));
            });
        }));
    }

    function clearReelAnimation() {
        reelTimers.forEach((id) => clearTimeout(id));
        reelTimers = [];
        el.reels.querySelectorAll(".reel").forEach((reel) => {
            reel.classList.remove("is-spinning", "is-stopped");
            reel.dataset.state = "idle";
        });
    }

    function summary(last) {
        if (!last) {
            return "按「轉一下」開始。這是只供娛樂的虛擬水果機。";
        }
        const bits = [];
        if (last.jackpotWin) {
            bits.push(`JACKPOT！贏得 ${number(last.jackpotWin)} 點虛擬大獎池`);
        }
        if (last.freeAward) {
            bits.push(`Scatter ×3，免費遊戲 +${last.freeAward} 次`);
        }
        if (last.lineWins && last.lineWins.length) {
            bits.push(`賠線獎金 ${number(last.ordinaryWin)} 點`);
        }
        if (last.double) {
            bits.push(last.double.won ? `猜中 ${last.double.roll}，一般獎金加倍！` : `猜錯 ${last.double.roll}，本次一般獎金歸零。`);
        }
        if (!bits.length) {
            return last.mode === "free" ? "免費遊戲本次沒有賠線獎金，將自動繼續。" : "這次沒有中獎，再試一次。";
        }
        return bits.join(" · ");
    }

    function renderPaylines(last) {
        el.paylineLights.innerHTML = "";
        const active = new Set((last && last.lineWins || []).map((line) => line.line));
        Core.PAYLINES.forEach((line) => {
            const item = document.createElement("span");
            item.className = `line-light${active.has(line.id) ? " active" : ""}`;
            item.textContent = line.id;
            item.title = `${line.id}：${line.name}`;
            el.paylineLights.append(item);
        });
    }

    function renderPayouts() {
        el.payout.innerHTML = "";
        ["seven", "wild", "bar", "bell", "plum", "orange", "lemon", "cherry"].forEach((symbol) => {
            const data = Core.SYMBOLS[symbol];
            const item = document.createElement("li");
            item.innerHTML = `<span>${data.glyph} ${data.name} ×3</span><strong>${data.multiplier} 倍</strong>`;
            el.payout.append(item);
        });
    }

    function renderLines(last) {
        const lines = last && last.lineWins || [];
        if (!lines.length) {
            el.winningLines.innerHTML = `<li class="muted">${last && last.freeAward ? "已觸發免費遊戲，賠線本次未命中。" : "本次沒有命中賠線。"}</li>`;
            return;
        }
        el.winningLines.innerHTML = lines.map((line) => {
            const symbol = Core.SYMBOLS[line.symbol];
            return `<li><span class="line-number">線 ${line.line}</span><strong>${symbol.glyph} ${symbol.name} ×3</strong><em>+${number(line.payout)}</em></li>`;
        }).join("");
    }

    function renderHistory() {
        if (!state.history.length) {
            el.history.innerHTML = '<li class="muted">還沒有遊玩紀錄。</li>';
            return;
        }
        el.history.innerHTML = state.history.map((record) => {
            const glyphs = record.grid && record.grid.length ? [0, 1, 2].map((row) => record.grid.map((column) => symbolHtml(column[row])).join(" ")).join("／") : "—";
            let result = record.pending ? '<strong class="pending">等待猜大小</strong>' : `<strong class="${record.payout ? "" : "loss"}">${record.payout ? `+${number(record.payout)}` : "未中獎"}</strong>`;
            if (record.double && !record.double.won) {
                result = `<strong class="loss">猜錯歸零</strong>`;
            }
            return `<li><span><b>${record.mode === "free" ? "免費" : `押 ${record.bet}`}</b> · <span class="history-grid">${glyphs}</span></span>${result}</li>`;
        }).join("");
    }

    function render() {
        const last = state.last;
        const settledLast = spinning ? null : last;
        setDisplayedBalance(displayedBalance);
        el.bet.textContent = number(state.bet);
        el.jackpot.textContent = number(state.jackpot);
        el.free.textContent = number(state.freeSpins);
        el.sound.checked = state.sound;
        el.result.textContent = spinning ? "滾輪轉動中，等待三輪依序停下。" : summary(last);
        el.result.className = `result-message${settledLast && settledLast.payout ? " win" : ""}${settledLast && settledLast.jackpotWin ? " jackpot" : ""}`;
        updateGrid(shownGrid, spinning ? [] : last && last.lineWins);
        renderPaylines(settledLast);
        if (spinning) {
            el.winningLines.innerHTML = '<li class="muted">等待三輪全部停下後結算賠線。</li>';
        } else {
            renderLines(last);
        }
        renderHistory();
        const spins = state.stats.totalSpins;
        el.statSpins.textContent = number(spins);
        el.statRate.textContent = spins ? `${Math.round(state.stats.wins / spins * 100)}%` : "—";
        el.statBiggest.textContent = number(state.stats.biggestWin);
        el.statPaid.textContent = number(state.stats.paidOut);
        const showDouble = !spinning && Boolean(state.pendingDouble || doubleResult);
        el.doubleModal.hidden = !showDouble;
        if (showDouble) {
            const amount = state.pendingDouble ? state.pendingDouble.amount : doubleResult.amount;
            el.doubleAmount.textContent = doubleResult
                ? (doubleResult.won ? `+${number(amount)} 點` : "0 點")
                : `+${number(amount)} 點`;
            el.doubleStatus.textContent = doubleResult
                ? (doubleResult.won
                    ? `開出 ${doubleResult.roll}，猜中！獎金加倍，點數正在入帳。`
                    : `開出 ${doubleResult.roll}，猜錯，本次一般獎金歸零。`)
                : `本次一般獎金 ${number(amount)} 點；猜中可加倍，猜錯則歸零。`;
            el.doubleCard.classList.toggle("is-resolved", Boolean(doubleResult));
            el.doubleModal.querySelectorAll("[data-guess]").forEach((button) => {
                button.disabled = pointsSettling || Boolean(doubleResult);
            });
        }
        el.betButtons.querySelectorAll("button").forEach((button) => {
            const selected = Number(button.dataset.bet) === state.bet;
            button.setAttribute("aria-pressed", String(selected));
            button.disabled = spinning || Boolean(state.pendingDouble);
        });
        const locked = spinning || pointsSettling || Boolean(state.pendingDouble || doubleResult);
        el.spin.disabled = locked || state.balance < state.bet && state.freeSpins === 0;
        el.auto.disabled = locked || state.balance < state.bet && state.freeSpins === 0;
        el.autoCount.disabled = locked;
        el.stop.hidden = !spinning && autoRemaining === 0 && !autoFree;
        el.reset.disabled = spinning;
    }

    function continueSequence() {
        if (state.pendingDouble || spinning || pointsSettling || doubleResult) {
            return;
        }
        if (state.freeSpins > 0 && autoFree) {
            sequenceTimer = setTimeout(() => startSpin("free"), 520);
            return;
        }
        if (autoRemaining > 0) {
            autoRemaining -= 1;
            sequenceTimer = setTimeout(() => startSpin("auto"), 420);
            return;
        }
        autoFree = false;
        render();
    }

    function startSpin(origin = "manual") {
        if (spinning || state.pendingDouble || pointsSettling || doubleResult) {
            return;
        }
        const response = Core.spin(state, { stops: nextStops(), rng: secureRandom });
        if (!response.ok) {
            toast(response.code === "INSUFFICIENT_BALANCE" ? "虛擬點數不足，請重設後再玩。" : "請先完成猜大小。" );
            autoRemaining = 0;
            autoFree = false;
            render();
            return;
        }
        const balanceBeforeSpin = state.balance;
        state = response.state;
        const balanceAfterWager = response.result.mode === "paid" ? balanceBeforeSpin - response.result.bet : balanceBeforeSpin;
        save();
        animateBalanceTo(balanceAfterWager, { duration: 300 });
        spinning = true;
        if (origin !== "auto" && origin !== "free") {
            autoFree = true;
        }
        ensureAudio();
        playSpin();
        shownGrid = response.result.grid;
        el.reels.classList.add("spinning");
        prepareReelTracks(response.result.grid);
        render();
        animateReels();
        spinTimer = setTimeout(() => {
            spinning = false;
            el.reels.classList.remove("spinning");
            clearReelAnimation();
            save();
            if (response.result.payout) {
                playWin(response.result.jackpotWin);
            } else {
                playLoss();
            }
            if (state.pendingDouble) {
                doubleResult = null;
                render();
                el.doubleCard.focus();
                return;
            }
            if (response.result.payout) {
                animateBalanceTo(state.balance, {
                    onComplete: () => {
                        render();
                        continueSequence();
                    }
                });
                render();
                return;
            }
            render();
            continueSequence();
        }, Math.max(...REEL_DURATIONS) + 24);
    }

    function startAuto() {
        if (spinning || state.pendingDouble || pointsSettling || doubleResult) {
            return;
        }
        autoRemaining = Number(el.autoCount.value);
        autoFree = true;
        continueSequence();
        render();
    }

    function stopAuto() {
        autoRemaining = 0;
        autoFree = false;
        clearTimeout(sequenceTimer);
        toast("已停止自動轉輪；目前這次轉輪完成後會停下，未完成的免費遊戲會保留。" );
        render();
    }

    function chooseDouble(guess) {
        if (spinning || !state.pendingDouble) {
            return;
        }
        const response = Core.guessDouble(state, guess, secureRandom);
        if (!response.ok) {
            toast("猜大小資料已失效，請再轉一次。" );
            return;
        }
        const awardedAmount = state.pendingDouble.amount;
        state = response.state;
        save();
        doubleResult = { won: response.won, roll: response.roll, amount: awardedAmount };
        if (response.won) {
            playWin(false);
            toast(`猜中 ${response.roll}！本次一般獎金加倍。`);
        } else {
            playLoss();
            toast(`開出 ${response.roll}，本次一般獎金歸零。`);
        }
        animateBalanceTo(state.balance, {
            duration: 900,
            onComplete: () => {
                resolutionTimer = setTimeout(() => {
                    doubleResult = null;
                    render();
                    continueSequence();
                }, REDUCED_MOTION ? 0 : 460);
            }
        });
        render();
    }

    function resetGame() {
        if (!window.confirm("要把虛擬點數、免費遊戲與所有戰績重設為初始值嗎？此操作只影響這個瀏覽器。")) {
            return;
        }
        clearTimeout(sequenceTimer);
        clearTimeout(spinTimer);
        clearBalanceEffects();
        clearReelAnimation();
        state = Core.reset();
        spinning = false;
        autoRemaining = 0;
        autoFree = false;
        pointsSettling = false;
        doubleResult = null;
        displayedBalance = state.balance;
        shownGrid = Core.gridFromStops([0, 8, 15]);
        save();
        toast("已重設為 10,000 點虛擬點數。" );
        render();
    }

    el.betButtons.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-bet]");
        if (!button) {
            return;
        }
        const response = Core.setBet(state, Number(button.dataset.bet));
        if (response.ok) {
            state = response.state;
            save();
            render();
        }
    });
    el.spin.addEventListener("click", () => startSpin("manual"));
    el.auto.addEventListener("click", startAuto);
    el.stop.addEventListener("click", stopAuto);
    el.sound.addEventListener("change", () => { state.sound = el.sound.checked; save(); render(); });
    el.reset.addEventListener("click", resetGame);
    el.doubleModal.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-guess]");
        if (button) {
            chooseDouble(button.dataset.guess);
        }
    });
    window.addEventListener("keydown", (event) => {
        if (event.code !== "Space" || event.repeat || /INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
            return;
        }
        event.preventDefault();
        startSpin("manual");
    });

    renderPayouts();
    render();
})();
