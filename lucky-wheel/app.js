/* 隨機輪盤：畫輪盤、轉動動畫、選主題、排除項目、自訂輪盤編輯、結果紀錄、音效、localStorage。 */
(() => {
    "use strict";

    const Core = window.LuckyWheelCore;
    const STORAGE_KEY = "lucky_wheel_v1";
    const PALETTE_SIZE = 8;
    const reduceMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

    const $ = (id) => document.getElementById(id);
    const el = {
        title: $("wheel-title"),
        wrap: document.querySelector(".wheel-wrap"),
        canvas: $("wheel"),
        pointer: document.querySelector(".pointer"),
        hub: $("hub-button"),
        result: $("result"),
        spin: $("spin-button"),
        eliminate: $("eliminate-toggle"),
        sound: $("sound-toggle"),
        bank: $("bank-button"),
        presetList: $("preset-list"),
        customList: $("custom-list"),
        customEmpty: $("custom-empty"),
        newButton: $("new-button"),
        itemsTitle: $("items-title"),
        itemList: $("item-list"),
        itemsInfo: $("items-info"),
        restore: $("restore-button"),
        edit: $("edit-button"),
        editor: $("editor"),
        editorTitle: $("editor-title"),
        editorName: $("editor-name"),
        editorItems: $("editor-items"),
        editorStatus: $("editor-status"),
        deleteButton: $("delete-button"),
        cancel: $("cancel-button"),
        save: $("save-button"),
        historyList: $("history-list"),
        historyEmpty: $("history-empty"),
        clearHistory: $("clear-history"),
        toast: $("toast")
    };

    let state = load();
    // 輪盤目前的旋轉量（弧度，順時針）；只放記憶體。
    let rotation = 0;
    let spinning = false;
    // 轉完之後先停在原本的輪盤並標出抽中的那格，直到使用者改動或再轉一次。
    let shown = null;
    // 編輯器：{ mode: "new" | "copy" | "edit", id }
    let editing = null;
    let toastTimer = 0;
    let audio = null;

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
            // 無痕模式或空間不足時照常使用，只是不保存。
        }
    }

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 2600);
    }

    function currentWheel() {
        return Core.findWheel(state, state.wheel) || Core.presetWheel(Core.PRESETS[0]);
    }

    function excludedOf(id) {
        return state.excluded[id] || [];
    }

    function setExcluded(id, labels) {
        if (labels.length) {
            state.excluded[id] = labels;
        } else {
            delete state.excluded[id];
        }
    }

    function currentSlices() {
        const wheel = currentWheel();
        return Core.buildSlices(Core.activeItems(wheel.items, excludedOf(wheel.id)));
    }

    /* ---------- 音效 ---------- */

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

    function tone(frequency, start, length, volume, type = "square") {
        const context = audio;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(volume, context.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + length);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(context.currentTime + start);
        oscillator.stop(context.currentTime + start + length + 0.02);
    }

    function playTick() {
        if (state.sound && audio) {
            tone(1500, 0, 0.03, 0.05);
        }
    }

    function playWin() {
        if (state.sound && audio) {
            tone(660, 0, 0.18, 0.12, "triangle");
            tone(990, 0.12, 0.32, 0.12, "triangle");
        }
    }

    /* ---------- 畫輪盤 ---------- */

    function token(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    function fitLabel(context, label, maxWidth) {
        if (context.measureText(label).width <= maxWidth) {
            return label;
        }
        let text = label;
        while (text.length > 1 && context.measureText(`${text}…`).width > maxWidth) {
            text = text.slice(0, -1);
        }
        return `${text}…`;
    }

    function draw() {
        const view = shown || { slices: currentSlices(), highlight: -1 };
        const size = Math.max(160, Math.floor(el.wrap.clientWidth));
        const ratio = window.devicePixelRatio || 1;
        const canvas = el.canvas;
        if (canvas.width !== Math.round(size * ratio)) {
            canvas.width = Math.round(size * ratio);
            canvas.height = Math.round(size * ratio);
        }
        const context = canvas.getContext("2d");
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, size, size);

        const center = size / 2;
        const radius = center - 8;
        const colors = Array.from({ length: PALETTE_SIZE }, (_, index) => token(`--hub-wheel-${index + 1}`));
        const ink = token("--hub-wheel-ink");
        const edge = token("--hub-surface");
        const rim = token("--hub-text");
        const font = token("--hub-font-sans");

        context.beginPath();
        context.arc(center, center, radius + 5, 0, Core.TAU);
        context.fillStyle = rim;
        context.fill();

        if (!view.slices.length) {
            context.beginPath();
            context.arc(center, center, radius, 0, Core.TAU);
            context.fillStyle = token("--hub-surface-sunken");
            context.fill();
            return;
        }

        const colorIndex = Core.colorIndexes(view.slices.length, PALETTE_SIZE);
        // 角度 0 在正上方；canvas 的 0 在右邊，所以減 90 度。
        const offset = -Math.PI / 2;
        view.slices.forEach((slice, index) => {
            context.beginPath();
            context.moveTo(center, center);
            context.arc(center, center, radius, slice.start + offset, slice.end + offset);
            context.closePath();
            context.fillStyle = colors[colorIndex[index]];
            context.fill();
            // 沒抽中的格子蓋一層底色淡化，讓抽中的那格跳出來。
            if (view.highlight >= 0 && index !== view.highlight) {
                context.globalAlpha = 0.62;
                context.fillStyle = edge;
                context.fill();
                context.globalAlpha = 1;
            }
            if (view.slices.length > 1) {
                context.lineWidth = 2;
                context.strokeStyle = edge;
                context.stroke();
            }
        });
        // 文字沿半徑由外往內排，靠外緣對齊。
        view.slices.forEach((slice, index) => {
            const sweep = slice.end - slice.start;
            const middle = slice.start + sweep / 2 + offset;
            const fontSize = Math.max(10, Math.min(radius * 0.085, sweep * radius * 0.42, 22));
            const maxWidth = radius * 0.66;
            context.save();
            context.translate(center, center);
            context.rotate(middle);
            context.globalAlpha = view.highlight >= 0 && index !== view.highlight ? 0.5 : 1;
            context.fillStyle = ink;
            context.font = `${index === view.highlight ? 700 : 600} ${fontSize}px ${font}`;
            context.textAlign = "right";
            context.textBaseline = "middle";
            context.fillText(fitLabel(context, slice.label, maxWidth), radius - 14, 0);
            context.restore();
        });

        if (view.highlight >= 0) {
            const slice = view.slices[view.highlight];
            context.beginPath();
            if (view.slices.length > 1) {
                context.moveTo(center, center);
            }
            context.arc(center, center, radius - 2, slice.start + offset, slice.end + offset);
            context.closePath();
            context.lineWidth = 4;
            context.strokeStyle = rim;
            context.stroke();
        }
    }

    function applyRotation() {
        el.canvas.style.transform = `rotate(${rotation}rad)`;
    }

    /* ---------- 轉動 ---------- */

    function spin() {
        if (spinning) {
            return;
        }
        const wheel = currentWheel();
        const slices = currentSlices();
        if (!slices.length) {
            showToast("項目全部排除了，先按「全部恢復」。");
            return;
        }
        ensureAudio();
        const winner = Core.pickIndex(slices);
        const turns = 5 + Math.floor(Core.randomUnit() * 3);
        const from = rotation;
        const target = Core.targetRotation(from, slices[winner], turns);
        const quick = reduceMotion && reduceMotion.matches;
        const duration = quick ? 700 : 4600 + Core.randomUnit() * 900;

        spinning = true;
        shown = { slices, highlight: -1 };
        draw();
        renderControls();
        el.result.classList.remove("is-win");
        el.result.textContent = "轉動中…";

        let last = Core.sliceAt(from, slices);
        const startTime = performance.now();
        const step = (now) => {
            const progress = (now - startTime) / duration;
            rotation = from + (target - from) * Core.easeOut(progress);
            applyRotation();
            const under = Core.sliceAt(rotation, slices);
            if (under !== last) {
                last = under;
                playTick();
                if (!quick && el.pointer.animate) {
                    el.pointer.animate(
                        [{ transform: "rotate(-16deg)" }, { transform: "rotate(0deg)" }],
                        { duration: 110, easing: "ease-out" }
                    );
                }
            }
            if (progress < 1) {
                requestAnimationFrame(step);
            } else {
                rotation = target % Core.TAU;
                applyRotation();
                finish(wheel, slices, winner);
            }
        };
        requestAnimationFrame(step);
    }

    function finish(wheel, slices, winner) {
        const label = slices[winner].label;
        spinning = false;
        shown = { slices, highlight: winner };
        state.history = Core.addHistory(state.history, { wheel: wheel.name, label, at: Date.now() });
        if (state.eliminate && slices.length > 1) {
            setExcluded(wheel.id, [...excludedOf(wheel.id), label]);
        }
        save();
        draw();
        const prefix = document.createElement("span");
        prefix.textContent = "抽中";
        const strong = document.createElement("strong");
        strong.textContent = label;
        el.result.replaceChildren(prefix, strong);
        el.result.classList.add("is-win");
        playWin();
        render();
    }

    /* ---------- 畫面 ---------- */

    function chip(wheel, selected) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chip";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", String(selected));
        button.dataset.wheel = wheel.id;
        button.disabled = spinning;
        const name = document.createElement("span");
        name.textContent = wheel.name;
        const count = document.createElement("small");
        count.textContent = `${wheel.items.length} 項`;
        button.append(name, count);
        return button;
    }

    function renderPicker() {
        el.presetList.replaceChildren(...Core.PRESETS.map((preset) => chip(
            { id: preset.id, name: preset.name, items: preset.items },
            preset.id === state.wheel
        )));
        el.customList.replaceChildren(...state.custom.map((wheel) => chip(wheel, wheel.id === state.wheel)));
        el.customEmpty.hidden = state.custom.length > 0;
        el.newButton.disabled = spinning;
    }

    function renderItems() {
        const wheel = currentWheel();
        const excluded = new Set(excludedOf(wheel.id));
        el.itemsTitle.textContent = `項目（${wheel.items.length}）`;
        el.itemList.replaceChildren(...wheel.items.map((item) => {
            const li = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "item";
            button.dataset.label = item.label;
            button.setAttribute("aria-pressed", String(!excluded.has(item.label)));
            button.disabled = spinning;
            button.textContent = item.label;
            if (item.weight > 1) {
                const weight = document.createElement("small");
                weight.textContent = `×${item.weight}`;
                button.append(" ", weight);
            }
            li.append(button);
            return li;
        }));
        const active = wheel.items.length - excluded.size;
        el.restore.disabled = spinning || excluded.size === 0;
        el.edit.textContent = wheel.preset ? "複製後修改" : "編輯";
        el.edit.disabled = spinning;
        if (active === 0) {
            el.itemsInfo.textContent = "全部都排除了，按「全部恢復」放回輪盤。";
        } else if (excluded.size) {
            el.itemsInfo.textContent = `輪盤上 ${active} 項，排除 ${excluded.size} 項。`;
        } else {
            el.itemsInfo.textContent = "";
        }
    }

    function renderHistory() {
        el.historyList.replaceChildren(...state.history.map((entry) => {
            const li = document.createElement("li");
            const label = document.createElement("strong");
            label.textContent = entry.label;
            const meta = document.createElement("span");
            meta.className = "muted";
            const time = entry.at ? new Date(entry.at) : null;
            const clock = time
                ? `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`
                : "";
            meta.textContent = clock ? `${entry.wheel} · ${clock}` : entry.wheel;
            li.append(label, meta);
            return li;
        }));
        el.historyEmpty.hidden = state.history.length > 0;
        el.clearHistory.disabled = state.history.length === 0;
    }

    function renderControls() {
        const empty = currentSlices().length === 0;
        el.spin.disabled = spinning || empty;
        el.hub.disabled = spinning || empty;
        el.spin.textContent = spinning ? "轉動中…" : "轉一下";
        el.eliminate.checked = state.eliminate;
        el.sound.checked = state.sound;
        document.body.dataset.spinning = String(spinning);
    }

    function render() {
        const wheel = currentWheel();
        el.title.textContent = wheel.name;
        el.canvas.setAttribute("aria-label", `${wheel.name}輪盤：${Core.activeItems(wheel.items, excludedOf(wheel.id)).map((item) => item.label).join("、")}`);
        renderPicker();
        renderItems();
        renderHistory();
        renderControls();
    }

    // 使用者改了輪盤內容：放掉轉完時的畫面，重新依目前項目畫。
    function refresh() {
        shown = null;
        if (!spinning) {
            showHint();
        }
        save();
        render();
        draw();
    }

    function showHint() {
        el.result.classList.remove("is-win");
        el.result.textContent = "按「轉一下」或正中間的按鈕開始。";
    }

    /* ---------- 編輯器 ---------- */

    function openEditor(mode) {
        const wheel = currentWheel();
        editing = { mode, id: mode === "edit" ? wheel.id : null };
        if (mode === "new") {
            el.editorTitle.textContent = "新增輪盤";
            el.editorName.value = "";
            el.editorItems.value = "";
        } else if (mode === "copy") {
            el.editorTitle.textContent = `複製「${wheel.name}」`;
            el.editorName.value = Core.uniqueName(state, `${wheel.name}（我的）`);
            el.editorItems.value = Core.itemsToText(wheel.items);
        } else {
            el.editorTitle.textContent = "編輯輪盤";
            el.editorName.value = wheel.name;
            el.editorItems.value = Core.itemsToText(wheel.items);
        }
        el.deleteButton.hidden = mode !== "edit";
        el.editorStatus.textContent = "";
        el.editorStatus.classList.remove("is-error");
        el.editor.hidden = false;
        el.editor.scrollIntoView({ block: "nearest", behavior: reduceMotion && reduceMotion.matches ? "auto" : "smooth" });
        (mode === "new" ? el.editorName : el.editorItems).focus();
    }

    function closeEditor() {
        editing = null;
        el.editor.hidden = true;
    }

    function editorError(message) {
        el.editorStatus.textContent = message;
        el.editorStatus.classList.add("is-error");
    }

    function saveEditor() {
        if (!editing) {
            return;
        }
        const { items, issues } = Core.parseItems(el.editorItems.value);
        if (items.length < 2) {
            editorError("至少要有 2 個不同的項目。");
            el.editorItems.focus();
            return;
        }
        const typed = el.editorName.value.replace(/\s+/g, " ").trim();
        if (editing.mode === "edit") {
            const wheel = state.custom.find((entry) => entry.id === editing.id);
            if (!wheel) {
                closeEditor();
                return;
            }
            const others = { ...state, custom: state.custom.filter((entry) => entry.id !== wheel.id) };
            wheel.name = typed === wheel.name ? typed : Core.uniqueName(others, typed || "我的輪盤");
            wheel.items = items;
            const labels = new Set(items.map((item) => item.label));
            setExcluded(wheel.id, excludedOf(wheel.id).filter((label) => labels.has(label)));
        } else {
            if (state.custom.length >= Core.MAX_CUSTOM) {
                editorError(`自訂輪盤最多 ${Core.MAX_CUSTOM} 個，請先刪掉不用的。`);
                return;
            }
            const wheel = { id: Core.newId(), name: Core.uniqueName(state, typed || "我的輪盤"), items };
            state.custom.push(wheel);
            state.wheel = wheel.id;
        }
        closeEditor();
        refresh();
        showToast(issues.length ? `已儲存。${issues.join("；")}。` : "已儲存。");
    }

    function deleteWheel() {
        if (!editing || editing.mode !== "edit") {
            return;
        }
        const wheel = state.custom.find((entry) => entry.id === editing.id);
        if (!wheel || !window.confirm(`刪除「${wheel.name}」？刪掉就不能復原。`)) {
            return;
        }
        state.custom = state.custom.filter((entry) => entry.id !== wheel.id);
        delete state.excluded[wheel.id];
        if (state.wheel === wheel.id) {
            state.wheel = Core.PRESETS[0].id;
        }
        closeEditor();
        refresh();
        showToast(`已刪除「${wheel.name}」。`);
    }

    /* ---------- 事件 ---------- */

    function selectWheel(event) {
        const button = event.target.closest(".chip");
        if (!button || spinning || button.dataset.wheel === state.wheel) {
            return;
        }
        state.wheel = button.dataset.wheel;
        closeEditor();
        refresh();
    }

    el.presetList.addEventListener("click", selectWheel);
    el.customList.addEventListener("click", selectWheel);

    el.itemList.addEventListener("click", (event) => {
        const button = event.target.closest(".item");
        if (!button || spinning) {
            return;
        }
        const wheel = currentWheel();
        const label = button.dataset.label;
        const excluded = excludedOf(wheel.id);
        setExcluded(wheel.id, excluded.includes(label)
            ? excluded.filter((entry) => entry !== label)
            : [...excluded, label]);
        refresh();
    });

    el.restore.addEventListener("click", () => {
        setExcluded(currentWheel().id, []);
        refresh();
    });

    el.edit.addEventListener("click", () => openEditor(currentWheel().preset ? "copy" : "edit"));
    el.newButton.addEventListener("click", () => openEditor("new"));
    el.cancel.addEventListener("click", closeEditor);
    el.save.addEventListener("click", saveEditor);
    el.deleteButton.addEventListener("click", deleteWheel);
    el.editorName.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            el.editorItems.focus();
        }
    });

    // 到題庫管理改預設主題與選項（新分頁）；隨機輪盤沒有「題目」，所以只有這個入口，沒有「這題有問題」。
    function openBank() {
        if (!window.HubBankLink) {
            showToast("讀不到題庫管理的連結，請從工具中心開這一頁。");
            return;
        }
        window.HubBankLink.open("lucky-wheel", { table: "options" });
        showToast("已在新分頁開題庫管理；改完存檔後重新整理這一頁就會用新的內容。");
    }

    // 打包到 Netlify 的版本沒有題庫管理（按鈕被拿掉），這個入口就不啟用。
    if (el.bank) {
        el.bank.addEventListener("click", openBank);
    }
    el.spin.addEventListener("click", spin);
    el.hub.addEventListener("click", spin);

    el.eliminate.addEventListener("change", () => {
        state.eliminate = el.eliminate.checked;
        save();
    });

    el.sound.addEventListener("change", () => {
        state.sound = el.sound.checked;
        save();
    });

    el.clearHistory.addEventListener("click", () => {
        state.history = [];
        save();
        renderHistory();
    });

    document.addEventListener("keydown", (event) => {
        if ((event.key === "e" || event.key === "E") && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey
            && el.bank && !event.target.closest("input, textarea, select, [contenteditable]")) {
            event.preventDefault();
            openBank();
            return;
        }
        if (event.code !== "Space" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        // 焦點在按鈕、輸入框時交給瀏覽器原本的行為，避免重複觸發。
        if (event.target.closest("button, a, input, textarea, select, summary")) {
            return;
        }
        event.preventDefault();
        spin();
    });

    window.addEventListener("toolshub:themechange", draw);
    if (window.ResizeObserver) {
        new ResizeObserver(() => draw()).observe(el.wrap);
    } else {
        window.addEventListener("resize", draw);
    }

    render();
    draw();
    applyRotation();
    showHint();
})();
