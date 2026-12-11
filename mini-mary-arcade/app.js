/* 小瑪莉麻仔台：畫面、跑燈動畫、音效與本機儲存。 */
(function () {
    "use strict";

    const Core = window.MiniMaryCore;
    const STORAGE_KEY = "mini_mary_arcade_v1";
    const board = document.getElementById("game-board");
    const betDeck = document.getElementById("bet-deck");
    const template = document.getElementById("field-template");
    const betButtonTemplate = document.getElementById("bet-button-template");
    const fieldElements = new Map();
    const betButtons = new Map();
    const holdTimers = new Map();
    const nodes = {
        credit: document.getElementById("credit-meter"),
        win: document.getElementById("win-meter"),
        betTotal: document.getElementById("bet-total"),
        expected: document.getElementById("expected-meter"),
        replay: document.getElementById("replay-meter"),
        biggest: document.getElementById("biggest-meter"),
        message: document.getElementById("message"),
        start: document.getElementById("start-button"),
        clear: document.getElementById("clear-button"),
        repeat: document.getElementById("repeat-button"),
        reset: document.getElementById("reset-button"),
        sound: document.getElementById("sound-button"),
        paytable: document.getElementById("paytable"),
        history: document.getElementById("history"),
        rounds: document.getElementById("round-count"),
        cabinet: document.getElementById("cabinet")
    };
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let state = load();
    let running = false;
    let lastPayout = 0;
    let audioContext = null;

    function load() {
        try {
            return Core.normalize(JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch (error) {
            return Core.createState();
        }
    }

    function persist() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function format(value) {
        return new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(value || 0);
    }

    function decimal(value) {
        return new Intl.NumberFormat("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0);
    }

    function testRandom() {
        if (Array.isArray(window.__MINI_MARY_TEST_RANDOM__) && window.__MINI_MARY_TEST_RANDOM__.length) {
            return () => window.__MINI_MARY_TEST_RANDOM__.shift();
        }
        return Core.randomUnit;
    }

    function beep(frequency, duration, volume) {
        if (!state.sound || !window.AudioContext && !window.webkitAudioContext) {
            return;
        }
        try {
            audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();
            oscillator.frequency.value = frequency;
            oscillator.type = "square";
            gain.gain.setValueAtTime(volume, audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
            oscillator.connect(gain).connect(audioContext.destination);
            oscillator.start();
            oscillator.stop(audioContext.currentTime + duration);
        } catch (error) {
            // 瀏覽器禁止音效時保持靜默，不影響遊戲。
        }
    }

    function renderBoard() {
        Core.FIELDS.forEach((field) => {
            const fragment = template.content.cloneNode(true);
            const element = fragment.querySelector(".field");
            element.dataset.field = field.id;
            element.style.gridRow = String(field.row);
            element.style.gridColumn = String(field.column);
            element.classList.add(`type-${field.type}`);
            element.querySelector(".field-icon").textContent = field.icon;
            element.querySelector(".field-name").textContent = field.name;
            element.querySelector(".field-payout").textContent = field.type === "normal" ? `×${field.multiplier}` : field.type === "bonus" ? "倍率燈" : "免費";
            board.appendChild(fragment);
            fieldElements.set(field.id, element);

            const buttonFragment = betButtonTemplate.content.cloneNode(true);
            const button = buttonFragment.querySelector(".bet-button");
            button.dataset.field = field.id;
            button.setAttribute("aria-label", `為${field.name}加注 1 點；長按可連續加注`);
            button.querySelector(".bet-button-icon").textContent = field.icon;
            button.querySelector(".bet-button-name").textContent = field.name;
            bindBetButton(button, field.id);
            betDeck.appendChild(buttonFragment);
            betButtons.set(field.id, button);
        });
        const center = document.createElement("section");
        center.className = "center-stage";
        center.innerHTML = `
            <p class="center-kicker">BONUS · WIN</p>
            <div id="center-display" class="center-display"><span>READY</span></div>
            <div class="center-figure" aria-hidden="true"><span>✦</span><b>LUCKY<br>LIGHTS</b><span>✦</span></div>
            <p id="center-caption">選格下注，讓燈光決定結果</p>
        `;
        board.appendChild(center);
    }

    function readBets() {
        return Core.normalizeBets(state.bets);
    }

    function addBet(fieldId) {
        if (running || state.pendingReplay) {
            return false;
        }
        const bets = readBets();
        if (Core.betTotal(bets) >= state.credits) {
            setMessage("本局下注已達目前可用點數，不能再加注。", "lost");
            stopHold(fieldId);
            return false;
        }
        bets[fieldId] = (bets[fieldId] || 0) + 1;
        state = Core.saveBets(state, bets);
        persist();
        render();
        return true;
    }

    function stopHold(fieldId) {
        const timer = holdTimers.get(fieldId);
        if (timer) {
            window.clearTimeout(timer);
            holdTimers.delete(fieldId);
        }
    }

    function bindBetButton(button, fieldId) {
        const release = () => stopHold(fieldId);
        button.addEventListener("pointerdown", (event) => {
            if (event.button !== 0 || running || state.pendingReplay) {
                return;
            }
            event.preventDefault();
            addBet(fieldId);
            const repeat = () => {
                if (!addBet(fieldId)) {
                    return;
                }
                holdTimers.set(fieldId, window.setTimeout(repeat, 100));
            };
            holdTimers.set(fieldId, window.setTimeout(repeat, 360));
        });
        ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"].forEach((eventName) => {
            button.addEventListener(eventName, release);
        });
        button.addEventListener("contextmenu", (event) => event.preventDefault());
        button.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                addBet(fieldId);
            }
        });
    }

    function renderPaytable() {
        const rows = Core.FIELDS.map((field) => {
            const payout = field.type === "normal" ? `×${field.multiplier}` : field.type === "bonus" ? `平均 ×${Core.BONUS_AVERAGE}` : "免費重跑";
            const note = field.type === "bonus" ? "三段倍率燈" : field.type === "once" ? "鎖定原下注重跑" : "命中該格才派彩";
            return `<tr><td>${field.icon} ${field.name}</td><td>${payout}</td><td>${(field.probability * 100).toFixed(2)}%</td><td>${note}</td></tr>`;
        });
        rows.push(`<tr class="miss-row"><td>— 未中獎</td><td>×0</td><td>${((1 - Core.FIELDS.reduce((sum, field) => sum + field.probability, 0)) * 100).toFixed(2)}%</td><td>本局不派彩</td></tr>`);
        nodes.paytable.innerHTML = rows.join("");
    }

    function renderHistory() {
        nodes.rounds.textContent = `${state.stats.rounds} 局`;
        if (!state.history.length) {
            nodes.history.innerHTML = "<li class=\"empty\">尚無紀錄，先選擇格位並下注。</li>";
            return;
        }
        nodes.history.innerHTML = state.history.map((entry) => {
            const sign = entry.payout > 0 ? `+${format(entry.payout)}` : "—";
            const cost = entry.free ? "免費重跑" : `下注 ${format(entry.total)}`;
            return `<li><div><strong>${entry.label}</strong><span>${cost}</span></div><b class="${entry.payout > 0 ? "win" : ""}">${sign}</b></li>`;
        }).join("");
    }

    function render() {
        const total = Core.betTotal(state.bets);
        nodes.credit.textContent = format(state.credits);
        nodes.win.textContent = format(lastPayout);
        nodes.betTotal.textContent = format(total);
        nodes.expected.textContent = decimal(Core.theoreticalReturn(state.bets));
        nodes.replay.textContent = state.pendingReplay ? "準備中" : "否";
        nodes.biggest.textContent = format(state.stats.biggest);
        nodes.sound.textContent = state.sound ? "🔊 音效" : "🔇 靜音";
        nodes.sound.setAttribute("aria-pressed", String(state.sound));
        fieldElements.forEach((element, id) => {
            const amount = state.bets[id] || 0;
            element.querySelector(".field-bet").textContent = amount > 0 ? `押 ${format(amount)}` : "未押";
            element.classList.toggle("has-bet", amount > 0);
        });
        betButtons.forEach((button, id) => {
            const amount = state.bets[id] || 0;
            button.querySelector(".bet-button-value").textContent = format(amount);
            button.classList.toggle("has-bet", amount > 0);
            button.disabled = running || state.pendingReplay || Core.betTotal(state.bets) >= state.credits;
        });
        [nodes.start, nodes.clear, nodes.repeat, nodes.reset].forEach((button) => {
            button.disabled = running || state.pendingReplay;
        });
        nodes.start.innerHTML = state.pendingReplay ? "<span>●</span> 免費重跑中" : "<span>●</span> 開始跑燈";
        renderHistory();
    }

    function setMessage(message, tone) {
        nodes.message.textContent = message;
        nodes.message.dataset.tone = tone || "";
    }

    function clearLights() {
        fieldElements.forEach((element) => element.classList.remove("is-running", "is-result", "is-win", "is-lost"));
        nodes.cabinet.classList.remove("is-bonus", "is-once", "is-miss", "is-win");
    }

    function animateNumber(node, from, to, duration = 620) {
        if (prefersReducedMotion || from === to) {
            node.textContent = format(to);
            return Promise.resolve();
        }
        const start = performance.now();
        return new Promise((resolve) => {
            function frame(now) {
                const progress = Math.min(1, (now - start) / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                node.textContent = format(Math.round(from + (to - from) * eased));
                if (progress < 1) {
                    requestAnimationFrame(frame);
                } else {
                    resolve();
                }
            }
            requestAnimationFrame(frame);
        });
    }

    function animateLamps(result) {
        const ordered = Core.FIELDS;
        if (prefersReducedMotion) {
            if (result.field) {
                fieldElements.get(result.field.id).classList.add("is-result");
            }
            return Promise.resolve();
        }
        const target = result.field ? result.field.index : ordered.length - 1;
        const steps = ordered.length * 2 + target + 1;
        let step = 0;
        return new Promise((resolve) => {
            function tick() {
                clearLights();
                const index = step % ordered.length;
                fieldElements.get(ordered[index].id).classList.add("is-running");
                beep(170 + (index % 5) * 25, 0.025, 0.025);
                step += 1;
                if (step < steps) {
                    const remaining = steps - step;
                    window.setTimeout(tick, remaining < 9 ? 105 : remaining < 19 ? 65 : 36);
                    return;
                }
                clearLights();
                if (result.field) {
                    fieldElements.get(result.field.id).classList.add("is-result");
                }
                resolve();
            }
            tick();
        });
    }

    function animateBonus(multiplier) {
        const display = document.getElementById("center-display");
        nodes.cabinet.classList.add("is-bonus");
        const values = ["?", "?", "?"];
        let step = 0;
        return new Promise((resolve) => {
            function tick() {
                values[step] = step === 2 ? `×${multiplier}` : ["40", "60", "100", "200"][Math.floor((step * 7 + multiplier) % 4)];
                display.innerHTML = values.map((value, index) => `<b class="${index <= step ? "locked" : ""}">${value}</b>`).join("");
                beep(380 + step * 120, 0.11, 0.05);
                step += 1;
                if (step < 3) {
                    window.setTimeout(tick, prefersReducedMotion ? 0 : 440);
                } else {
                    window.setTimeout(resolve, prefersReducedMotion ? 0 : 450);
                }
            }
            tick();
        });
    }

    async function finish(result, beforeCredits) {
        const display = document.getElementById("center-display");
        if (result.type === "bonus") {
            await animateBonus(result.bonusMultiplier);
        } else if (result.type === "once") {
            nodes.cabinet.classList.add("is-once");
            display.innerHTML = "<span>ONCE<br>MORE</span>";
            beep(620, 0.16, 0.06);
        } else if (result.type === "miss") {
            nodes.cabinet.classList.add("is-miss");
            display.innerHTML = "<span>TRY<br>AGAIN</span>";
            beep(95, 0.12, 0.04);
        } else {
            display.innerHTML = `<span>${result.field.icon}<br>×${result.multiplier}</span>`;
        }
        if (result.payout > 0) {
            fieldElements.get(result.field.id).classList.add("is-win");
            nodes.cabinet.classList.add("is-win");
            lastPayout = result.payout;
            await animateNumber(nodes.credit, beforeCredits - (result.free ? 0 : result.total), state.credits);
            beep(760, 0.18, 0.07);
            setMessage(`${result.label}，命中格下注 ${format(result.fieldBet)} 點，派彩 +${format(result.payout)} 點。`, "win");
        } else if (result.type === "once") {
            lastPayout = 0;
            setMessage("ONCE MORE！原下注已鎖定，免費再跑一局。", "bonus");
        } else if (result.field) {
            lastPayout = 0;
            fieldElements.get(result.field.id).classList.add("is-lost");
            setMessage(`${result.field.name} 跑出，但此格未下注，所以沒有派彩。`, "lost");
        } else {
            lastPayout = 0;
            setMessage("本局未中獎，請調整下注後再試一次。", "lost");
        }
        render();
    }

    async function run() {
        if (running) {
            return;
        }
        let outcome;
        const beforeCredits = state.credits;
        try {
            outcome = Core.playRound(state, readBets(), testRandom());
        } catch (error) {
            setMessage(error.message, "lost");
            return;
        }
        running = true;
        state = outcome.state;
        persist();
        clearLights();
        document.getElementById("center-display").innerHTML = `<span>${outcome.result.free ? "FREE" : "RUN"}<br>LIGHT</span>`;
        setMessage(outcome.result.free ? "免費重跑中，原下注維持不變。" : "跑馬燈啟動中……", "");
        render();
        await animateLamps(outcome.result);
        await finish(outcome.result, beforeCredits);
        running = false;
        render();
        if (state.pendingReplay) {
            window.setTimeout(run, prefersReducedMotion ? 0 : 950);
        }
    }

    function repeatBets() {
        if (running || state.pendingReplay || !state.history.length) {
            return;
        }
        render();
        setMessage("已保留目前畫面上的上一局下注，可直接開始跑燈。", "");
    }

    nodes.start.addEventListener("click", run);
    nodes.clear.addEventListener("click", () => {
        if (running || state.pendingReplay) {
            return;
        }
        state = Core.saveBets(state, {});
        persist();
        render();
        setMessage("已清除所有格位下注。", "");
    });
    nodes.repeat.addEventListener("click", repeatBets);
    nodes.reset.addEventListener("click", () => {
        if (running || !window.confirm("確定要清除本機點數、下注與最近紀錄，重新從 10,000 點開始？")) {
            return;
        }
        state = Core.reset();
        lastPayout = 0;
        persist();
        clearLights();
        document.getElementById("center-display").innerHTML = "<span>READY</span>";
        render();
        setMessage("已重設為 10,000 點虛擬點數。", "");
    });
    nodes.sound.addEventListener("click", () => {
        state.sound = !state.sound;
        persist();
        render();
    });
    window.addEventListener("keydown", (event) => {
        if (event.code === "Space" && !["INPUT", "TEXTAREA", "BUTTON"].includes(document.activeElement.tagName)) {
            event.preventDefault();
            run();
        }
    });

    renderBoard();
    renderPaytable();
    render();
})();
