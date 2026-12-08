/*
 * 碼表介面：五種外觀、鍵盤操作、計圈表與本機保存。
 * 計算都在 core.js；這裡只負責畫面與事件。
 */
(function () {
    "use strict";

    const Core = window.StopwatchCore;
    const STATE_KEY = "stopwatch_state_v1";
    const UI_KEY = "stopwatch_ui_v1";
    const SKINS = [
        { id: "minimal", name: "極簡" },
        { id: "lcd", name: "液晶" },
        { id: "analog", name: "指針" },
        { id: "flip", name: "翻牌" },
        { id: "neon", name: "霓虹" }
    ];
    // 七段顯示器每個數字亮哪幾段。
    const SEGMENTS = {
        0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg",
        5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg"
    };

    const stage = document.getElementById("stage");
    const primaryButton = document.getElementById("primary-button");
    const secondaryButton = document.getElementById("secondary-button");
    const skinList = document.getElementById("skin-list");
    const lapBody = document.getElementById("lap-body");
    const lapCount = document.getElementById("lap-count");
    const live = document.getElementById("status-live");

    let state = Core.normalize(readJson(STATE_KEY));
    let skin = (readJson(UI_KEY) || {}).skin;
    let frame = 0;
    let lastTitleSecond = -1;
    let lcdPattern = "";
    let flipPattern = "";
    let flipCards = [];
    let currentLapCells = null;

    function readJson(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || "null");
        } catch (error) {
            return null;
        }
    }

    function writeJson(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            // 無痕模式或儲存空間被封鎖時仍可使用，只是不會保存。
        }
    }

    function svg(tag, attributes) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
        Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
        return node;
    }

    // ---------- 外觀 ----------

    function buildSkinButtons() {
        SKINS.forEach((item, index) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "skin-button";
            button.dataset.skin = item.id;
            button.setAttribute("role", "radio");
            button.innerHTML = `<span class="skin-key">${index + 1}</span>${item.name}`;
            button.addEventListener("click", () => setSkin(item.id));
            skinList.append(button);
        });
    }

    function setSkin(id) {
        skin = SKINS.some((item) => item.id === id) ? id : SKINS[0].id;
        stage.dataset.skin = skin;
        skinList.querySelectorAll(".skin-button").forEach((button) => {
            const active = button.dataset.skin === skin;
            button.setAttribute("aria-checked", String(active));
            button.tabIndex = active ? 0 : -1;
        });
        writeJson(UI_KEY, { skin });
        // 換外觀時翻牌不要整排一起翻。
        flipPattern = "";
        render(Date.now());
    }

    function buildAnalogDial() {
        const ticks = stage.querySelector("[data-analog-ticks]");
        for (let i = 0; i < 60; i += 1) {
            const major = i % 5 === 0;
            const angle = (i / 60) * Math.PI * 2;
            const x = (r) => (100 + Math.sin(angle) * r).toFixed(2);
            const y = (r) => (100 - Math.cos(angle) * r).toFixed(2);
            ticks.append(svg("line", {
                class: major ? "tick major" : "tick",
                x1: x(90), y1: y(90), x2: x(major ? 80 : 85), y2: y(major ? 80 : 85)
            }));
            if (major) {
                const label = svg("text", {
                    class: "tick-label", x: x(69), y: y(69), "text-anchor": "middle", "dominant-baseline": "central"
                });
                label.textContent = i === 0 ? "60" : String(i);
                ticks.append(label);
            }
        }
        const subticks = stage.querySelector("[data-analog-subticks]");
        for (let i = 0; i < 30; i += 1) {
            const angle = (i / 30) * Math.PI * 2;
            const inner = i % 5 === 0 ? 15 : 18;
            subticks.append(svg("line", {
                class: "subtick",
                x1: (100 + Math.sin(angle) * 21).toFixed(2), y1: (134 - Math.cos(angle) * 21).toFixed(2),
                x2: (100 + Math.sin(angle) * inner).toFixed(2), y2: (134 - Math.cos(angle) * inner).toFixed(2)
            }));
        }
    }

    // 依字元樣式（例如 88:88.88）重建液晶數字；只有出現小時位數時才會重建。
    function buildLcd(text) {
        const holder = stage.querySelector("[data-lcd-digits]");
        holder.textContent = "";
        for (const char of text) {
            if (char === ":" || char === ".") {
                const mark = document.createElement("span");
                mark.className = char === ":" ? "lcd-colon" : "lcd-dot";
                holder.append(mark);
                continue;
            }
            const digit = document.createElement("span");
            digit.className = "lcd-digit";
            for (const name of "abcdefg") {
                const segment = document.createElement("i");
                segment.className = `seg seg-${name}`;
                segment.dataset.seg = name;
                digit.append(segment);
            }
            holder.append(digit);
        }
    }

    function renderLcd(text) {
        const pattern = text.replace(/\d/g, "8");
        if (pattern !== lcdPattern) {
            buildLcd(text);
            lcdPattern = pattern;
        }
        const digits = stage.querySelectorAll(".lcd-digit");
        const values = text.replace(/\D/g, "");
        digits.forEach((digit, index) => {
            const lit = SEGMENTS[values[index]] || "";
            if (digit.dataset.value === values[index]) {
                return;
            }
            digit.dataset.value = values[index];
            digit.querySelectorAll(".seg").forEach((segment) => {
                segment.classList.toggle("on", lit.includes(segment.dataset.seg));
            });
        });
        stage.querySelector("[data-lcd-lap]").textContent = `LAP ${String(state.laps.length).padStart(2, "0")}`;
    }

    function renderFlip(clock) {
        const pattern = clock.replace(/\d/g, "8");
        const row = stage.querySelector("[data-flip-row]");
        if (pattern !== flipPattern) {
            row.textContent = "";
            flipCards = [];
            for (const char of clock) {
                if (char === ":") {
                    const colon = document.createElement("span");
                    colon.className = "flip-colon";
                    row.append(colon);
                    continue;
                }
                const card = document.createElement("span");
                card.className = "flip-card";
                card.innerHTML = "<span class=\"flip-value\"></span>";
                row.append(card);
                flipCards.push(card);
            }
            flipPattern = pattern;
            clock.replace(/\D/g, "").split("").forEach((value, index) => {
                flipCards[index].dataset.value = value;
                flipCards[index].firstChild.textContent = value;
            });
            return;
        }
        clock.replace(/\D/g, "").split("").forEach((value, index) => {
            const card = flipCards[index];
            if (card.dataset.value === value) {
                return;
            }
            card.dataset.value = value;
            card.firstChild.textContent = value;
            // 重新觸發翻牌動畫。
            card.classList.remove("flipping");
            void card.offsetWidth;
            card.classList.add("flipping");
        });
    }

    function renderAnalog(ms, text) {
        const secondAngle = ((ms % 60000) / 60000) * 360;
        const minuteAngle = ((ms % 1800000) / 1800000) * 360;
        stage.querySelector("[data-second-hand]").setAttribute("transform", `rotate(${secondAngle.toFixed(2)} 100 100)`);
        stage.querySelector("[data-minute-hand]").setAttribute("transform", `rotate(${minuteAngle.toFixed(2)} 100 134)`);
        stage.querySelector("[data-analog-readout]").textContent = text;
    }

    function renderNeon(ms) {
        const progress = (ms % 60000) / 60000;
        stage.querySelector("[data-neon-progress]").style.strokeDashoffset = String(1000 - progress * 1000);
    }

    // ---------- 主要畫面 ----------

    function currentLapMs(ms) {
        return ms - (state.laps[state.laps.length - 1] || 0);
    }

    function render(now) {
        const ms = Core.elapsed(state, now);
        const time = Core.format(ms);
        const face = stage.querySelector(`[data-face="${skin}"]`);
        face.querySelectorAll("[data-clock]").forEach((node) => { node.textContent = time.clock; });
        face.querySelectorAll("[data-centis]").forEach((node) => { node.textContent = time.centis; });
        if (skin === "minimal") {
            face.querySelector("[data-current-lap]").textContent = Core.format(currentLapMs(ms)).text;
        } else if (skin === "lcd") {
            renderLcd(time.text);
        } else if (skin === "analog") {
            renderAnalog(ms, time.text);
        } else if (skin === "flip") {
            renderFlip(time.clock);
        } else if (skin === "neon") {
            renderNeon(ms);
        }
        if (currentLapCells) {
            currentLapCells.split.textContent = Core.format(currentLapMs(ms)).text;
            currentLapCells.total.textContent = time.text;
        }
        const second = Math.floor(ms / 1000);
        if (second !== lastTitleSecond) {
            lastTitleSecond = second;
            document.title = state.running || ms > 0 ? `${time.clock}｜碼表` : "碼表｜工具中心";
        }
    }

    function tick() {
        render(Date.now());
        frame = state.running ? requestAnimationFrame(tick) : 0;
    }

    function renderControls(now) {
        const ms = Core.elapsed(state, now);
        stage.dataset.running = String(state.running);
        primaryButton.textContent = state.running ? "停止" : ms > 0 ? "繼續" : "開始";
        primaryButton.classList.toggle("is-stop", state.running);
        if (state.running) {
            secondaryButton.textContent = "計圈";
            secondaryButton.disabled = false;
        } else {
            secondaryButton.textContent = ms > 0 ? "重設" : "計圈";
            secondaryButton.disabled = ms === 0;
        }
    }

    function renderLaps(now) {
        const rows = Core.lapRows(state.laps);
        const ms = Core.elapsed(state, now);
        lapBody.textContent = "";
        currentLapCells = null;
        lapCount.textContent = rows.length ? `共 ${rows.length} 圈` : "尚無紀錄";
        // 有計圈或正在計時，就在最上面顯示進行中的這一圈。
        if (rows.length || ms > 0) {
            const tr = document.createElement("tr");
            tr.className = "lap-current";
            tr.innerHTML = `<td>${rows.length + 1}</td><td></td><td></td>`;
            currentLapCells = { split: tr.children[1], total: tr.children[2] };
            lapBody.append(tr);
        }
        rows.forEach((row) => {
            const tr = document.createElement("tr");
            if (row.mark) {
                tr.className = `lap-${row.mark}`;
                tr.title = row.mark === "fastest" ? "最快的一圈" : "最慢的一圈";
            }
            const tag = row.mark === "fastest" ? "<em>最快</em>" : row.mark === "slowest" ? "<em>最慢</em>" : "";
            tr.innerHTML = `<td>${row.index}</td><td>${Core.format(row.split).text}${tag}</td><td>${Core.format(row.total).text}</td>`;
            lapBody.append(tr);
        });
    }

    function commit(next, message) {
        if (next === state) {
            return;
        }
        state = next;
        writeJson(STATE_KEY, state);
        const now = Date.now();
        renderControls(now);
        renderLaps(now);
        render(now);
        if (message) {
            live.textContent = message;
        }
        cancelAnimationFrame(frame);
        frame = state.running ? requestAnimationFrame(tick) : 0;
    }

    // ---------- 操作 ----------

    function toggle() {
        const now = Date.now();
        const next = Core.toggle(state, now);
        commit(next, next.running ? "開始計時" : `已停止，${Core.format(Core.elapsed(next, now)).text}`);
    }

    function lap() {
        const next = Core.lap(state, Date.now());
        if (next !== state) {
            const rows = Core.lapRows(next.laps);
            commit(next, `第 ${rows[0].index} 圈 ${Core.format(rows[0].split).text}`);
        }
    }

    function reset() {
        commit(Core.reset(state), "已重設");
    }

    primaryButton.addEventListener("click", toggle);
    secondaryButton.addEventListener("click", () => (state.running ? lap() : reset()));

    // 空白鍵一律交給碼表，即使焦點停在按鈕上也不會重複觸發。
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        if (event.code === "Space") {
            event.preventDefault();
            if (!event.repeat) {
                toggle();
            }
            return;
        }
        if (event.repeat) {
            return;
        }
        if (event.code === "KeyL") {
            lap();
        } else if (event.code === "KeyR") {
            reset();
        } else if (/^Digit[1-5]$/.test(event.code)) {
            setSkin(SKINS[Number(event.code.slice(5)) - 1].id);
        }
    });
    document.addEventListener("keyup", (event) => {
        if (event.code === "Space") {
            event.preventDefault();
        }
    });

    // 外觀列用方向鍵切換，符合單選群組的鍵盤慣例。
    skinList.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) {
            return;
        }
        event.preventDefault();
        const index = SKINS.findIndex((item) => item.id === skin);
        setSkin(SKINS[(index + step + SKINS.length) % SKINS.length].id);
        skinList.querySelector(`[data-skin="${skin}"]`).focus();
    });

    buildSkinButtons();
    buildAnalogDial();
    setSkin(skin);
    renderControls(Date.now());
    renderLaps(Date.now());
    if (state.running) {
        frame = requestAnimationFrame(tick);
    }
})();
