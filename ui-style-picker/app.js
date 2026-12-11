"use strict";

// UI 風格挑選器：畫面與互動。風格資料與純計算在 core.js。
(function () {
    const Core = window.UiStyleCore;
    const STORAGE_KEY = "ui_style_picker_v1";
    const SWATCH_KEYS = ["bg", "surface", "field", "text", "muted", "line", "accent", "onAccent", "soft", "danger", "success", "switchOn"];
    const LABELS = Object.fromEntries(Core.COLOR_KEYS);

    const $ = (id) => document.getElementById(id);
    const els = {
        overview: $("overview"),
        grid: $("overview-grid"),
        empty: $("overview-empty"),
        detail: $("detail"),
        tabs: $("style-tabs"),
        specimen: $("specimen"),
        onlyLikes: $("only-likes"),
        miniTemplate: $("mini-template"),
        copyStatus: $("copy-status"),
        cssCode: $("css-code"),
        showCss: $("show-css")
    };

    let prefs = Core.normalizePrefs(load());

    function load() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        } catch (error) {
            return null;
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
        } catch (error) {
            // 無痕模式或儲存空間滿了：不影響使用，只是下次不會記得。
        }
    }

    // 「跟隨網站」時看工具中心目前的明暗。
    function resolvedMode() {
        if (prefs.mode !== "auto") {
            return prefs.mode;
        }
        const theme = document.documentElement.dataset.theme;
        if (theme === "dark" || theme === "light") {
            return theme;
        }
        return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }

    // 把風格的 CSS 變數與狀態套到樣本容器。
    function applyScope(scope, id) {
        const mode = resolvedMode();
        scope.classList.add("s-scope");
        scope.dataset.style = id;
        scope.dataset.mode = mode;
        scope.dataset.density = prefs.density;
        scope.dataset.state = prefs.state;
        for (const [name, value] of Object.entries(Core.tokens(id, mode))) {
            scope.style.setProperty(name, value);
        }
        const disabled = prefs.state === "disabled";
        scope.querySelectorAll("input, select, textarea, button").forEach((control) => {
            if (!control.hasAttribute("data-keep-disabled")) {
                control.disabled = disabled;
            }
        });
        scope.querySelectorAll("[data-invalid]").forEach((control) => {
            control.setAttribute("aria-invalid", prefs.state === "error" ? "true" : "false");
        });
    }

    // ---------- 全部風格 ----------

    function buildOverview() {
        els.grid.textContent = "";
        Core.STYLES.forEach((style, index) => {
            const card = document.createElement("article");
            card.className = "mini-card";
            card.dataset.card = style.id;

            const head = document.createElement("div");
            head.className = "mini-head";
            const titles = document.createElement("div");
            titles.className = "mini-titles";
            const name = document.createElement("h2");
            name.textContent = style.name;
            const zh = document.createElement("p");
            zh.className = "muted small";
            zh.textContent = `${style.zh}・${style.fit.split("、")[0]}`;
            titles.append(name, zh);
            head.append(titles, likeButton(style.id));

            const stage = document.createElement("div");
            stage.className = "mini-stage";
            const mini = els.miniTemplate.content.firstElementChild.cloneNode(true);
            // 每張卡的欄位要有自己的 id，label 才點得到。
            mini.querySelectorAll(".s-field").forEach((field, fieldIndex) => {
                const control = field.querySelector(".s-input");
                control.id = `m-${style.id}-${fieldIndex}`;
                field.querySelector("label").htmlFor = control.id;
            });
            mini.querySelector(".s-radio").name = `m-${style.id}-radio`;
            stage.append(mini);
            stage.dataset.scope = style.id;

            const open = document.createElement("button");
            open.type = "button";
            open.className = "mini-open";
            open.dataset.open = style.id;
            open.innerHTML = `看完整欄位 →<span>${index + 1}／${Core.STYLES.length}</span>`;

            card.append(head, stage, open);
            els.grid.append(card);
        });
    }

    function likeButton(id) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "like";
        button.dataset.like = id;
        return button;
    }

    // ---------- 完整欄位 ----------

    function buildTabs() {
        els.tabs.textContent = "";
        for (const style of Core.STYLES) {
            const tab = document.createElement("button");
            tab.type = "button";
            tab.className = "style-tab";
            tab.dataset.tab = style.id;
            const dot = document.createElement("i");
            dot.setAttribute("aria-hidden", "true");
            tab.append(dot, document.createTextNode(style.name));
            els.tabs.append(tab);
        }
    }

    function renderInfo() {
        const style = Core.byId(prefs.style);
        const palette = style[resolvedMode()];
        $("info-name").textContent = style.name;
        $("info-zh").textContent = style.zh;
        $("info-summary").textContent = style.summary;
        $("info-fit").textContent = style.fit;
        $("info-examples").textContent = style.examples;
        $("info-caution").textContent = style.caution;
        $("info-like").dataset.like = style.id;

        const traits = $("info-traits");
        traits.textContent = "";
        for (const trait of style.traits) {
            const item = document.createElement("li");
            item.textContent = trait;
            traits.append(item);
        }

        const swatches = $("info-swatches");
        swatches.textContent = "";
        for (const key of SWATCH_KEYS) {
            const swatch = document.createElement("div");
            swatch.className = "swatch";
            swatch.style.setProperty("--sw", palette[key]);
            swatch.title = `${LABELS[key]} ${palette[key]}`;
            const chip = document.createElement("b");
            const label = document.createElement("span");
            label.textContent = LABELS[key];
            const code = document.createElement("code");
            code.textContent = palette[key];
            swatch.append(chip, label, code);
            swatches.append(swatch);
        }

        const parts = [];
        const body = Core.contrast(palette.text, palette.surface);
        const button = Core.contrast(palette.onAccent, palette.accent);
        if (body !== null) {
            parts.push(`內文對比 ${body.toFixed(1)}`);
        }
        if (button !== null) {
            parts.push(`主要按鈕對比 ${button.toFixed(1)}${button < 4.5 ? "（低於 4.5，小字不易讀）" : ""}`);
        }
        $("info-contrast").textContent = parts.length ? `${parts.join("・")}（${resolvedMode() === "dark" ? "深色" : "淺色"}）` : "半透明底色的對比會隨背景變化，請以實際畫面為準。";

        els.cssCode.textContent = Core.cssExport(style.id);
        els.copyStatus.textContent = "";
    }

    // ---------- 整體更新 ----------

    function render() {
        const isDetail = prefs.view === "detail";
        els.overview.hidden = isDetail;
        els.detail.hidden = !isDetail;

        markRadios("[data-view]", "view", prefs.view);
        markRadios("[data-mode]", "mode", prefs.mode);
        markRadios("[data-density]", "density", prefs.density);
        markRadios("[data-state]", "state", prefs.state);
        els.onlyLikes.checked = prefs.onlyLikes;

        let shown = 0;
        els.grid.querySelectorAll(".mini-card").forEach((card) => {
            const visible = !prefs.onlyLikes || prefs.likes.includes(card.dataset.card);
            card.hidden = !visible;
            shown += visible ? 1 : 0;
            applyScope(card.querySelector(".mini-stage"), card.dataset.card);
        });
        els.empty.hidden = shown > 0;

        const mode = resolvedMode();
        els.tabs.querySelectorAll(".style-tab").forEach((tab) => {
            const current = tab.dataset.tab === prefs.style;
            tab.setAttribute("aria-current", current ? "true" : "false");
            tab.querySelector("i").style.setProperty("--dot", Core.byId(tab.dataset.tab)[mode].accent);
            tab.classList.toggle("is-liked", prefs.likes.includes(tab.dataset.tab));
        });
        applyScope(els.specimen, prefs.style);
        syncSpecimen(els.specimen);
        renderInfo();

        document.querySelectorAll("[data-like]").forEach((button) => {
            const liked = prefs.likes.includes(button.dataset.like);
            button.setAttribute("aria-pressed", liked ? "true" : "false");
            button.textContent = liked ? "♥" : "♡";
            const name = Core.byId(button.dataset.like).name;
            button.title = liked ? `取消喜歡 ${name}` : `喜歡 ${name}`;
            button.setAttribute("aria-label", button.title);
        });
        save();
    }

    function markRadios(selector, key, value) {
        document.querySelectorAll(`.toolbar ${selector}`).forEach((button) => {
            button.setAttribute("aria-checked", button.dataset[key] === value ? "true" : "false");
        });
    }

    // 停用狀態切回來後，有些顯示（滑桿填色、全選的半勾）要重新算。
    function syncSpecimen(scope) {
        scope.querySelectorAll(".s-slider").forEach(updateSlider);
        updateSelectAll(scope);
        scope.querySelectorAll(".s-rating").forEach((rating) => setRating(rating, Number(rating.dataset.value)));
    }

    function openDetail(id) {
        prefs.style = id;
        prefs.view = "detail";
        render();
        window.scrollTo({ top: 0 });
    }

    // ---------- 樣本裡的欄位互動 ----------

    function updateSlider(slider) {
        const min = Number(slider.min || 0);
        const max = Number(slider.max || 100);
        const percent = ((Number(slider.value) - min) / (max - min)) * 100;
        slider.style.setProperty("--fill", `${percent}%`);
        const output = slider.id ? document.querySelector(`output[for="${slider.id}"]`) : null;
        if (output) {
            output.textContent = slider.value;
        }
    }

    function updateSelectAll(scope) {
        const all = scope.querySelector("#f-all");
        if (!all) {
            return;
        }
        const items = [...scope.querySelectorAll('[data-group="notify"]')];
        const checked = items.filter((item) => item.checked).length;
        all.checked = checked === items.length;
        all.indeterminate = checked > 0 && checked < items.length;
    }

    function setRating(rating, value) {
        rating.dataset.value = String(value);
        rating.querySelectorAll("button").forEach((star, index) => {
            star.classList.toggle("is-on", index < value);
            star.setAttribute("aria-checked", index + 1 === value ? "true" : "false");
        });
    }

    function pickInGroup(button, attribute) {
        button.parentElement.querySelectorAll(`[${attribute}]`).forEach((item) => {
            item.setAttribute(attribute, item === button ? "true" : "false");
        });
    }

    function onSpecimenClick(event) {
        const target = event.target.closest("button");
        if (!target || target.disabled) {
            return;
        }
        if (target.dataset.reveal) {
            const input = $(target.dataset.reveal);
            const show = input.type === "password";
            input.type = show ? "text" : "password";
            target.textContent = show ? "隱藏" : "顯示";
            target.setAttribute("aria-label", show ? "隱藏密碼" : "顯示密碼");
        } else if (target.dataset.clear) {
            const input = $(target.dataset.clear);
            input.value = "";
            input.focus();
        } else if (target.dataset.step) {
            const input = target.parentElement.querySelector("input");
            const next = Number(input.value || 0) + Number(target.dataset.step);
            input.value = String(Math.min(Number(input.max), Math.max(Number(input.min), next)));
        } else if (target.classList.contains("s-chip")) {
            target.setAttribute("aria-pressed", target.getAttribute("aria-pressed") === "true" ? "false" : "true");
        } else if (target.parentElement.classList.contains("s-segmented")) {
            pickInGroup(target, "aria-checked");
        } else if (target.parentElement.classList.contains("s-rating")) {
            setRating(target.parentElement, [...target.parentElement.children].indexOf(target) + 1);
        } else if (target.getAttribute("role") === "tab") {
            pickInGroup(target, "aria-selected");
            const panel = target.closest("[data-field]").querySelector(".s-tab-panel");
            panel.textContent = `這是「${target.textContent}」分頁的內容。`;
        }
    }

    function onSpecimenInput(event) {
        const target = event.target;
        if (target.classList.contains("s-slider")) {
            updateSlider(target);
        } else if (target.id === "f-note") {
            document.querySelector('[data-count-for="f-note"]').textContent = String(target.value.length);
        } else if (target.classList.contains("s-color-input")) {
            target.parentElement.querySelector(".s-color-value").textContent = target.value;
        } else if (target.parentElement.classList.contains("s-otp")) {
            target.value = target.value.replace(/\D/g, "").slice(-1);
            if (target.value && target.nextElementSibling) {
                target.nextElementSibling.focus();
            }
        }
    }

    function onSpecimenChange(event) {
        const target = event.target;
        const scope = target.closest(".s-scope");
        if (target.id === "f-all") {
            scope.querySelectorAll('[data-group="notify"]').forEach((item) => {
                item.checked = target.checked;
            });
            updateSelectAll(scope);
        } else if (target.dataset.group === "notify") {
            updateSelectAll(scope);
        } else if (target.classList.contains("s-file")) {
            showFiles(target);
        }
    }

    function showFiles(input) {
        const list = input.closest("[data-field]").querySelector(".s-files");
        list.textContent = "";
        for (const file of input.files) {
            const item = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = file.name;
            const size = document.createElement("span");
            size.className = "s-help";
            size.textContent = file.size >= 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;
            item.append(name, size);
            list.append(item);
        }
    }

    function onSpecimenKeydown(event) {
        const target = event.target;
        if (event.key === "Backspace" && target.parentElement.classList.contains("s-otp") && !target.value && target.previousElementSibling) {
            target.previousElementSibling.focus();
        }
    }

    function bindDrop(drop) {
        const input = drop.querySelector(".s-file");
        drop.addEventListener("dragover", (event) => {
            event.preventDefault();
            drop.classList.add("is-over");
        });
        drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
        drop.addEventListener("drop", (event) => {
            event.preventDefault();
            drop.classList.remove("is-over");
            if (!input.disabled && event.dataTransfer.files.length) {
                input.files = event.dataTransfer.files;
                showFiles(input);
            }
        });
    }

    // ---------- 匯出 ----------

    async function copyCss() {
        const text = Core.cssExport(prefs.style);
        let ok = false;
        try {
            await navigator.clipboard.writeText(text);
            ok = true;
        } catch (error) {
            // 剪貼簿權限被擋時改用舊方法。
            const area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.append(area);
            area.select();
            ok = document.execCommand("copy");
            area.remove();
        }
        els.copyStatus.textContent = ok ? `已複製 ${Core.byId(prefs.style).name} 的 CSS 變數（淺色＋深色）。` : "沒辦法自動複製，請按「看程式碼」手動選取。";
    }

    // ---------- 事件 ----------

    document.addEventListener("click", (event) => {
        const view = event.target.closest(".toolbar [data-view]");
        const mode = event.target.closest(".toolbar [data-mode]");
        const density = event.target.closest(".toolbar [data-density]");
        const state = event.target.closest(".toolbar [data-state]");
        const like = event.target.closest("[data-like]");
        const open = event.target.closest("[data-open]");
        const tab = event.target.closest("[data-tab]");
        if (view) {
            prefs.view = view.dataset.view;
        } else if (mode) {
            prefs.mode = mode.dataset.mode;
        } else if (density) {
            prefs.density = density.dataset.density;
        } else if (state) {
            prefs.state = state.dataset.state;
        } else if (like) {
            const id = like.dataset.like;
            prefs.likes = prefs.likes.includes(id) ? prefs.likes.filter((item) => item !== id) : [...prefs.likes, id];
        } else if (open) {
            openDetail(open.dataset.open);
            return;
        } else if (tab) {
            prefs.style = tab.dataset.tab;
        } else {
            return;
        }
        render();
    });

    els.onlyLikes.addEventListener("change", () => {
        prefs.onlyLikes = els.onlyLikes.checked;
        render();
    });

    $("copy-css").addEventListener("click", copyCss);
    els.showCss.addEventListener("click", () => {
        const show = els.cssCode.hidden;
        els.cssCode.hidden = !show;
        els.showCss.setAttribute("aria-expanded", show ? "true" : "false");
        els.showCss.textContent = show ? "收起程式碼" : "看程式碼";
    });

    for (const root of [els.specimen, els.grid]) {
        root.addEventListener("click", onSpecimenClick);
        root.addEventListener("input", onSpecimenInput);
        root.addEventListener("change", onSpecimenChange);
        root.addEventListener("keydown", onSpecimenKeydown);
    }
    els.specimen.querySelectorAll(".s-drop").forEach(bindDrop);

    // 完整欄位頁：在欄位以外按 ← → 切換風格。
    document.addEventListener("keydown", (event) => {
        if (prefs.view !== "detail" || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        if (event.target.closest("input, select, textarea, [role='radiogroup'], [role='tablist']")) {
            return;
        }
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) {
            return;
        }
        const ids = Core.STYLES.map((style) => style.id);
        prefs.style = ids[(ids.indexOf(prefs.style) + step + ids.length) % ids.length];
        render();
        els.tabs.querySelector('[aria-current="true"]').scrollIntoView({ block: "nearest", inline: "nearest" });
    });

    // 工具中心切換明暗或系統改變時，「跟隨網站」的樣本跟著變。
    window.addEventListener("toolshub:themechange", render);
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);

    buildOverview();
    buildTabs();
    render();
}());
