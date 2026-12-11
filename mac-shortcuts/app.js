/*
 * Mac 快速鍵（主版，D-129）：查詢（指令面板）、鍵盤、闖關練習、完整說明表、新增編輯、備份。
 * 按鍵解析與比對在 core.js、內建資料在 data.js、模擬畫面在 stage.js＋demos.js＋stage.css。快速鍵資料（常用、狀態、
 * 自己新增的、路徑）存 localStorage `mac_shortcuts_data_v1`，畫面設定存 `mac_shortcuts_v2_ui_v1`（沿用改版時的名字）。
 */
(function () {
    "use strict";

    const Core = window.MacKeysCore;
    const Stage = window.MacKeysStage;
    const { APPS, ENTRIES } = window.MAC_KEYS_DATA;
    const APP_IDS = APPS.map((a) => a.id);
    const APP_NAME = Object.fromEntries(APPS.map((a) => [a.id, a.name]));
    const BUILTINS = Core.prepareBuiltins(ENTRIES, APP_IDS);
    const BUILTIN_BY_ID = new Map(BUILTINS.map((e) => [e.id, e]));
    const STORE_KEY = "mac_shortcuts_data_v1";
    const UI_KEY = "mac_shortcuts_v2_ui_v1";
    const SPECIAL = [
        { id: "all", name: "全部" },
        { id: "star", name: "常用" },
        { id: "mine", name: "我的" },
        { id: "check", name: "待確認" }
    ];
    const CAT_IDS = [...SPECIAL.map((c) => c.id), ...APP_IDS];
    const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

    function load(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || "null");
        } catch (error) {
            return null;
        }
    }

    function persist(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            // 無痕模式：照常使用，只是不保存
        }
    }

    let store = Core.normalizeStore(load(STORE_KEY), APP_IDS);
    let entries = [];
    const saved = load(UI_KEY) || {};
    const ui = {
        view: ["find", "board", "practice", "table"].includes(saved.view) ? saved.view : "find",
        tableMode: saved.tableMode === "list" ? "list" : "cards",
        prApp: typeof saved.prApp === "string" ? saved.prApp : "finder",
        cat: CAT_IDS.includes(saved.cat) ? saved.cat : "all",
        sel: typeof saved.sel === "string" ? saved.sel : null,
        layer: typeof saved.layer === "string" ? saved.layer : "cmd"
    };
    const state = { query: "", lookup: false, lookupCombos: null, lookupMods: null, timers: [], boardKey: null, boardEntry: null, boardLive: null };

    const saveUi = () => persist(UI_KEY, ui);

    function rebuild() {
        entries = Core.mergeEntries(BUILTINS, store, APP_IDS).filter((e) => !e.hidden);
    }

    function inCat(e, cat) {
        if (cat === "all") return true;
        if (cat === "star") return e.star;
        if (cat === "mine") return e.mine;
        if (cat === "check") return e.status === "check";
        return e.app === cat;
    }

    const catName = (cat) => (SPECIAL.find((c) => c.id === cat) || {}).name || APP_NAME[cat];
    const combosOf = (e) => (e.type === "key" ? Core.parseKeys(e.keys) : null);
    const findEntry = (id) => entries.find((e) => e.id === id);

    // ---------- 效果資料（demos.js） ----------

    const DEMOS = new Map();
    for (const d of window.MAC_KEYS_DEMOS || []) {
        DEMOS.set(d.cmd ? `${d.app}|cmd|${d.cmd}` : `${d.app}|key|${Core.specOf(d.keys)}`, d);
    }
    const FALLBACK_SCENE = { finder: "finder", system: "desktop", screenshot: "desktop", text: "text", chrome: "chrome", vscode: "vscode", terminal: "terminal" };

    function demoFor(e) {
        const own = DEMOS.get(Core.dupKey(e));
        if (own) return own;
        const base = e.builtin && BUILTIN_BY_ID.get(e.id);
        const fromBase = base && DEMOS.get(Core.dupKey(base));
        if (fromBase) return fromBase;
        if (e.type === "cmd") {
            const cmd = commandOf(e) || e.cmd;
            return { scene: "terminal", before: { input: cmd }, after: { lines: [...Stage.DEFAULTS.terminal.lines, { t: Stage.PROMPT + cmd, c: "cmd" }], toast: e.desc }, fallback: true };
        }
        return { scene: FALLBACK_SCENE[e.app] || "desktop", after: { toast: `→ ${e.desc}` }, fallback: true };
    }

    function sceneHtml(demo, which) {
        return Stage.render(demo.scene, Stage.resolve(demo.scene, demo.base, which === "after" ? demo.after : demo.before));
    }

    function fitScenes() {
        for (const box of $$(".scene-fit")) {
            const scene = box.querySelector(".scene");
            if (!scene || !box.clientWidth) continue;
            const s = Math.min(box.clientWidth / Stage.W, box.clientHeight / Stage.H);
            scene.style.setProperty("--s", String(Math.max(0.15, s - 0.01)));
        }
    }

    function stopTimers() {
        state.timers.forEach(clearTimeout);
        state.timers = [];
    }

    const at = (ms, fn) => state.timers.push(setTimeout(fn, ms));

    function showWaiting(box, demo) {
        box.classList.remove("is-play");
        box.classList.add("is-wait");
        box.innerHTML = `${sceneHtml(demo, "before")}<span class="wait-badge">按下去之後…</span>`;
        fitScenes();
    }

    function showAfter(box, demo) {
        box.classList.remove("is-wait", "is-play");
        box.innerHTML = sceneHtml(demo, "after") + (demo.fallback ? '<span class="demo-badge">示意</span>' : "");
        fitScenes();
        void box.offsetWidth;
        box.classList.add("is-play");
    }

    // ---------- 鍵帽 ----------

    function capsHtml(combos, big) {
        if (!combos) return "";
        const parts = Core.displayParts(combos).map((p) => `<span class="combo">${p.caps.map((c, i) => `<span class="cap${i < p.caps.length - 1 ? " cap-mod" : ""}">${esc(c)}</span>`).join("")}</span>`);
        return `<span class="caps${big ? " caps-lg" : ""}" title="${esc(Core.nameText(combos))}">${parts.join('<span class="then">然後</span>')}</span>`;
    }

    const modsText = (mods) => (mods.length ? Core.MOD_ORDER.filter((m) => mods.includes(m)).map((m) => Core.MOD_SYMBOL[m]).join("") : "無");
    const keysCell = (e) => (e.type === "key" ? capsHtml(combosOf(e)) : '<span class="cap cap-cmd">$ 指令</span>');

    function commandOf(e) {
        return Core.buildCommand(e.cmd, store.paths[e.id] ?? e.path);
    }

    // ---------- 資料寫回 ----------

    function setFields(e, patch) {
        if (!e.builtin) {
            const item = store.custom.find((c) => c.id === e.id);
            if (item) Object.assign(item, patch);
        } else {
            const base = BUILTIN_BY_ID.get(e.id);
            const next = { ...(store.edits[e.id] || {}), ...patch };
            for (const f of Object.keys(next)) {
                if (next[f] === base[f]) delete next[f];
            }
            if (Object.keys(next).length) store.edits[e.id] = next;
            else delete store.edits[e.id];
        }
        persist(STORE_KEY, store);
        rebuild();
        render();
    }

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            return false;
        }
    }

    let toastTimer = 0;
    function toast(msg, actionLabel, action) {
        const el = $("#toast");
        el.innerHTML = esc(msg) + (actionLabel ? ` <button type="button" class="toast-act">${esc(actionLabel)}</button>` : "");
        el.hidden = false;
        if (actionLabel) {
            el.querySelector(".toast-act").addEventListener("click", () => {
                el.hidden = true;
                action();
            });
        }
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.hidden = true;
        }, actionLabel ? 6000 : 2400);
    }

    async function copyEntry(e) {
        if (!e) return;
        const text = e.type === "key" ? Core.symbolText(combosOf(e)) : commandOf(e);
        if (!text) {
            toast("先填路徑");
            return;
        }
        toast((await copyText(text)) ? `已複製：${text}` : "瀏覽器不讓複製，請自己選取");
    }

    // ---------- 查詢（指令面板） ----------

    function pool() {
        if (state.lookup) {
            if (state.lookupCombos) return entries.filter((e) => combosOf(e) && Core.combosMatch(combosOf(e), state.lookupCombos));
            if (state.lookupMods) return entries.filter((e) => combosOf(e) && Core.modsMatch(combosOf(e), state.lookupMods));
            return [];
        }
        const q = state.query.trim();
        return q ? entries.filter((e) => Core.matchQuery(e, q, APP_NAME[e.app])) : entries;
    }

    function results() {
        return pool().filter((e) => inCat(e, ui.cat));
    }

    function renderChips(target, list) {
        const btn = (c) => `<button type="button" role="radio" data-cat="${c.id}" aria-checked="${ui.cat === c.id}">${esc(c.name)}<span>${list.filter((e) => inCat(e, c.id)).length}</span></button>`;
        target.innerHTML = SPECIAL.map(btn).join("") + '<i class="sep" aria-hidden="true"></i>' + APPS.map(btn).join("");
    }

    function mark(text) {
        const q = state.query.trim();
        if (!q || state.lookup || /[+⌘⌥⌃⇧]/.test(q)) return esc(text);
        const i = text.toLowerCase().indexOf(q.toLowerCase());
        if (i < 0) return esc(text);
        return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
    }

    function tagsHtml(e) {
        return (e.mine ? '<span class="tag tag-mine">我的</span>' : "") + (e.status === "check" ? '<span class="tag tag-check">待確認</span>' : "") + (e.status === "ok" ? '<span class="tag tag-ok">✓ 已試過</span>' : "");
    }

    function rowHtml(e, selected) {
        const note = e.type === "cmd" ? `<code>${esc(commandOf(e) || e.cmd)}</code>` : esc(e.note);
        return `<div class="row" role="option" id="opt-${esc(e.id)}" data-id="${esc(e.id)}" aria-selected="${selected}">
            <span>${keysCell(e)}</span>
            <span class="row-main"><span class="row-desc">${mark(e.desc)}${tagsHtml(e)}</span>${note ? `<span class="row-note">${note}</span>` : ""}</span>
            <span class="row-cat">${esc(APP_NAME[e.app])}</span>
            <button type="button" class="star" data-star aria-pressed="${e.star}" aria-label="${e.star ? "取消常用" : "加入常用"}" title="${e.star ? "取消常用" : "加入常用"}">${STAR_SVG}</button>
        </div>`;
    }

    function renderFind() {
        const all = pool();
        renderChips($("#chips"), all);
        const list = results();
        let cur = list.find((e) => e.id === ui.sel) || list[0] || null;
        if (cur) ui.sel = cur.id;
        const box = $("#results");
        if (!list.length) {
            const msg = state.lookup
                ? (state.lookupCombos || state.lookupMods ? "<b>還沒有記這組按鍵</b>可以到「說明表」按「＋ 新增」記下來。" : "<b>直接按要查的組合鍵</b>只按住 ⌘⇧ 會列出用到這組修飾鍵的全部快速鍵。")
                : `<b>${state.query.trim() ? `找不到「${esc(state.query.trim())}」` : "這裡沒有東西"}</b>換個寫法試試，cmd、⌘、command 都可以。`;
            box.innerHTML = `<div class="empty">${msg}</div>`;
        } else {
            const grouped = !APP_IDS.includes(ui.cat);
            let html = "";
            let last = null;
            for (const e of list) {
                if (grouped && e.app !== last) {
                    html += `<p class="group-title">${esc(APP_NAME[e.app])}</p>`;
                    last = e.app;
                }
                html += rowHtml(e, cur && e.id === cur.id);
            }
            box.innerHTML = html;
        }
        const scope = state.lookup ? "按鍵查詢" : state.query.trim() ? `搜尋「${state.query.trim()}」` : catName(ui.cat);
        $("#count").textContent = `${scope}・${list.length} 筆`;
        if (cur) $("#q").setAttribute("aria-activedescendant", `opt-${cur.id}`);
        renderPreview(cur);
    }

    function renderPreview(e) {
        const box = $("#preview");
        stopTimers();
        if (!e) {
            box.innerHTML = '<div class="empty"><b>選一筆看效果</b>左邊點一筆，或用 ↑ ↓ 選。</div>';
            return;
        }
        const demo = demoFor(e);
        const combos = combosOf(e);
        const steps = combos
            ? combos.map((c, i) => `${i ? "，然後 " : ""}${c.mods.length ? `按住 ${c.mods.map((m) => `<span class="cap">${Core.MOD_SYMBOL[m]}</span>`).join(" ")} 再按 ` : "按 "}<span class="cap">${esc(Core.keyLabel(c.key))}</span>`).join("")
            : "在終端機輸入，按 <span class=\"cap\">↩</span> 執行";
        const cmdLine = e.type === "cmd"
            ? `<div class="pv-cmd"><code>${esc(e.cmd.split(Core.PATH_TOKEN)[0].trim())}</code>${Core.needsPath(e.cmd) ? `<input type="text" id="pv-path" value="${esc(store.paths[e.id] ?? e.path)}" aria-label="路徑" spellcheck="false">` : ""}</div>`
            : "";
        box.innerHTML = `
            <div class="pv-meta"><span>${esc(APP_NAME[e.app])}・${esc(e.group)}</span>${tagsHtml(e)}</div>
            <h2 class="pv-title">${esc(e.desc)}</h2>
            <div class="pv-keys">${e.type === "key" ? capsHtml(combos, true) : ""}<span class="pv-steps">${steps}</span></div>
            ${cmdLine}
            ${e.note ? `<p class="pv-note">${esc(e.note)}</p>` : ""}
            <div class="pv-scenes">
                <figure class="pv-scene"><figcaption>執行前</figcaption><div class="scene-fit" id="pv-before">${sceneHtml(demo, "before")}</div></figure>
                <figure class="pv-scene"><figcaption>執行後 <span>${esc(demo.say || "")}</span></figcaption><div class="scene-fit" id="pv-after"></div></figure>
            </div>
            <div class="pv-actions">
                <button type="button" class="btn" data-pv="replay">▶ 再播一次</button>
                <button type="button" class="btn" data-pv="star" aria-pressed="${e.star}">${e.star ? "★ 常用" : "☆ 加入常用"}</button>
                <button type="button" class="btn" data-pv="status" aria-haspopup="menu">${e.status === "ok" ? "✓ 已試過" : e.status === "check" ? "待確認" : "標記狀態"}</button>
                <button type="button" class="btn" data-pv="edit">編輯</button>
                <button type="button" class="btn primary" data-pv="copy">${e.type === "key" ? "複製按鍵" : "複製指令"}</button>
            </div>`;
        playPreview(e, demo);
    }

    function playPreview(e, demo) {
        const after = $("#pv-after");
        if (!after) return;
        stopTimers();
        showWaiting(after, demo || demoFor(e));
        at(650, () => showAfter(after, demo || demoFor(e)));
    }

    function moveSel(delta) {
        const list = results();
        if (!list.length) return;
        const i = Math.max(0, list.findIndex((e) => e.id === ui.sel));
        ui.sel = list[Math.min(list.length - 1, Math.max(0, i + delta))].id;
        saveUi();
        renderFind();
        const row = document.getElementById(`opt-${ui.sel}`);
        if (row) row.scrollIntoView({ block: "nearest" });
    }

    $("#chips").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-cat]");
        if (!b) return;
        ui.cat = b.dataset.cat;
        ui.sel = null;
        saveUi();
        render();
    });

    $("#results").addEventListener("click", (ev) => {
        const row = ev.target.closest(".row");
        if (!row) return;
        const e = findEntry(row.dataset.id);
        if (ev.target.closest("[data-star]")) {
            setFields(e, { star: !e.star });
            return;
        }
        ui.sel = e.id;
        saveUi();
        renderFind();
    });

    $("#preview").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-pv]");
        const e = findEntry(ui.sel);
        if (!b || !e) return;
        const act = b.dataset.pv;
        if (act === "replay") playPreview(e);
        else if (act === "star") setFields(e, { star: !e.star });
        else if (act === "copy") copyEntry(e);
        else if (act === "edit") openEdit(e);
        else if (act === "status") {
            const item = (s, label) => ({ label, on: e.status === s, run: () => setFields(e, { status: s }) });
            window.ToolsHubMenu.open(b, [item("", "不標"), item("ok", "✓ 已試過"), item("check", "待確認")], { align: "start" });
        }
    });

    $("#preview").addEventListener("input", (ev) => {
        if (ev.target.id !== "pv-path") return;
        store.paths[ui.sel] = ev.target.value;
        persist(STORE_KEY, store);
    });

    $("#q").addEventListener("input", () => {
        state.query = $("#q").value;
        ui.sel = null;
        renderFind();
    });

    function setLookup(on) {
        state.lookup = on;
        state.lookupCombos = null;
        state.lookupMods = null;
        $("#search").hidden = on;
        $("#lookup").hidden = !on;
        $("#lookup-btn").setAttribute("aria-pressed", String(on));
        $("#lookup-keys").innerHTML = '<span class="pv-note">（等你按）</span>';
        ui.sel = null;
        if (on) $("#q").blur();
        else $("#q").focus();
        renderFind();
    }

    $("#lookup-btn").addEventListener("click", () => setLookup(true));

    function lookupKey(ev) {
        ev.preventDefault();
        const combo = Core.comboFromEvent(ev);
        if (combo.key === "esc" && !combo.mods.length) {
            setLookup(false);
            return;
        }
        if (!combo.key) {
            if (!combo.mods.length) return;
            state.lookupMods = combo.mods;
            state.lookupCombos = null;
            $("#lookup-keys").innerHTML = `<span class="caps"><span class="combo">${combo.mods.map((m) => `<span class="cap cap-mod">${Core.MOD_SYMBOL[m]}</span>`).join("")}</span></span>`;
        } else {
            state.lookupCombos = [combo];
            state.lookupMods = null;
            $("#lookup-keys").innerHTML = capsHtml([combo]);
        }
        ui.sel = null;
        renderFind();
    }

    // ---------- 鍵盤主場 ----------

    const F_KEYS = Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, `F${i + 1}`]);
    const letters = (s) => s.split("").map((ch) => [ch, ch.toUpperCase()]);
    const KBD_ROWS = [
        { cls: "fn", keys: [["esc", "esc", 1.5], ...F_KEYS, [null, "", 1]] },
        { keys: [["`", "`"], ...letters("1234567890"), ["-", "-"], ["=", "="], ["delete", "delete", 1.5]] },
        { keys: [["tab", "tab", 1.5], ...letters("qwertyuiop"), ["[", "["], ["]", "]"], ["\\", "\\"]] },
        { keys: [[null, "caps lock", 1.8], ...letters("asdfghjkl"), [";", ";"], ["'", "'"], ["return", "return", 1.7]] },
        { keys: [["mod:shift", "shift", 2.3], ...letters("zxcvbnm"), [",", ","], [".", "."], ["/", "/"], ["mod:shift", "shift", 2.2]] },
        { keys: [["mod:fn", "fn"], ["mod:ctrl", "control"], ["mod:alt", "option"], ["mod:cmd", "command", 1.25], ["space", "空白鍵", 5], ["mod:cmd", "command", 1.25], ["mod:alt", "option"], ["left", "←"], ["arrows"], ["right", "→"]] }
    ];

    const layerMods = () => (state.boardLive ? state.boardLive : ui.layer ? ui.layer.split("+") : []);
    const boardPool = () => entries.filter((e) => e.type === "key" && inCat(e, ui.cat));

    function matchesOn(list, mods, key) {
        return list.filter((e) => combosOf(e).some((c) => Core.comboMatches(c, { mods, key })));
    }

    function renderLayers(list) {
        const counts = new Map([["", 0], ["cmd", 0]]);
        for (const e of list) {
            const seen = new Set();
            for (const c of combosOf(e)) {
                const k = Core.MOD_ORDER.filter((m) => c.mods.includes(m)).join("+");
                if (!seen.has(k)) counts.set(k, (counts.get(k) || 0) + 1);
                seen.add(k);
            }
        }
        const cur = layerMods().join("+");
        const sorted = [...counts.entries()].sort((a, b) => (a[0] === "" ? -1 : b[0] === "" ? 1 : b[1] - a[1])).slice(0, 9);
        if (!sorted.some(([k]) => k === cur)) sorted.push([cur, counts.get(cur) || 0]);
        $("#layers").innerHTML = sorted.map(([k, n]) => `<button type="button" role="radio" data-layer="${k}" aria-checked="${k === cur}">${esc(modsText(k ? k.split("+") : []))}<span>${n}</span></button>`).join("");
    }

    function keyBtn(key, label, w, counts, mods) {
        if (!key) return `<button type="button" class="k" style="--w:${w || 1}" disabled tabindex="-1" aria-hidden="true"><span>${esc(label)}</span></button>`;
        if (key.startsWith("mod:")) {
            const m = key.slice(4);
            return `<button type="button" class="k${mods.includes(m) ? " mod-on" : ""}" style="--w:${w || 1}" data-mod="${m}" data-ik="${key}" aria-pressed="${mods.includes(m)}" aria-label="${esc(Core.MOD_NAME[m])}"><span>${esc(Core.MOD_SYMBOL[m])}</span>${m === "fn" ? "" : `<span class="k-sub">${esc(label)}</span>`}</button>`;
        }
        const n = counts.get(key) || 0;
        const pick = state.boardKey === key;
        return `<button type="button" class="k${n ? " has" : ""}${pick ? " pick" : ""}" style="--w:${w || 1}" data-key="${esc(key)}" data-ik="${esc(key)}" aria-label="${esc(Core.keyName(key))}，${n} 組"><span>${esc(label)}</span>${n ? `<span class="k-n">${n}</span>` : ""}</button>`;
    }

    function renderBoard() {
        renderChips($("#board-chips"), entries.filter((e) => e.type === "key"));
        const list = boardPool();
        renderLayers(list);
        const mods = layerMods();
        const counts = new Map();
        const keys = KBD_ROWS.flatMap((r) => r.keys).map((k) => k[0]).filter((k) => k && !k.startsWith("mod:") && k !== "arrows");
        for (const k of [...keys, "up", "down"]) counts.set(k, matchesOn(list, mods, k).length);
        $("#deck").innerHTML = KBD_ROWS.map((row) => `<div class="k-row ${row.cls || ""}">${row.keys.map(([k, label, w]) => (k === "arrows"
            ? `<div class="k-arrows">${keyBtn("up", "↑", 1, counts, mods)}${keyBtn("down", "↓", 1, counts, mods)}</div>`
            : keyBtn(k, label, w, counts, mods))).join("")}</div>`).join("");
        const layerTotal = list.filter((e) => Core.modsMatch(combosOf(e), mods)).length;
        $("#legend").innerHTML = `${esc(modsText(mods))} 這一層有 ${layerTotal} 組快速鍵（${esc(catName(ui.cat))}）<i class="lg-has"></i>有快速鍵（數字是幾組）<i class="lg-on"></i>按下的修飾鍵`;
        renderBubble(list, mods);
        renderFilm();
    }

    function renderBubble(list, mods) {
        const bubble = $("#bubble");
        if (!state.boardKey) {
            bubble.hidden = true;
            return;
        }
        const hits = matchesOn(list, mods, state.boardKey);
        const keyLabel = `${modsText(mods) === "無" ? "" : modsText(mods)}${Core.keyLabel(state.boardKey)}`;
        bubble.innerHTML = hits.length
            ? `<h3>${esc(keyLabel)}　${hits.length} 組</h3>${hits.map((e) => `<button type="button" data-pickentry="${esc(e.id)}" aria-pressed="${state.boardEntry && state.boardEntry.id === e.id}">${capsHtml(combosOf(e))}<span>${esc(e.desc)}</span><small>${esc(APP_NAME[e.app])}・${esc(e.group)}</small></button>`).join("")}`
            : `<h3>${esc(keyLabel)}</h3><p class="note">這一層沒有這組快速鍵。</p>`;
        bubble.hidden = false;
        const el = $(`#deck [data-key="${CSS.escape(state.boardKey)}"]`);
        const wrap = $(".deck-wrap").getBoundingClientRect();
        if (el) {
            const r = el.getBoundingClientRect();
            const left = Math.min(Math.max(8, r.left - wrap.left + r.width / 2 - 170), wrap.width - 348);
            const below = r.top - wrap.top < 180;
            bubble.style.left = `${left}px`;
            bubble.style.top = below ? `${r.bottom - wrap.top + 8}px` : "";
            bubble.style.bottom = below ? "" : `${wrap.bottom - r.top + 8}px`;
        }
    }

    function renderFilm() {
        const film = $("#film");
        const e = state.boardEntry && findEntry(state.boardEntry.id);
        if (!e) {
            film.innerHTML = '<div class="film-empty">點一個有數字的鍵（或直接在鍵盤上按），這裡會播出執行前 → 執行後</div>';
            return;
        }
        const demo = demoFor(e);
        film.innerHTML = `
            <div class="film-info">${capsHtml(combosOf(e), true)}<b>${esc(e.desc)}</b><small>${esc(APP_NAME[e.app])}・${esc(e.group)}${demo.say ? `<br>${esc(demo.say)}` : ""}</small><span><button type="button" class="btn" data-film="replay">▶ 再播一次</button></span></div>
            <figure class="film-fig"><figcaption>執行前</figcaption><div class="scene-fit" id="film-before">${sceneHtml(demo, "before")}</div></figure>
            <div class="film-arrow" id="film-arrow" aria-hidden="true">→</div>
            <figure class="film-fig"><figcaption>執行後</figcaption><div class="scene-fit" id="film-after"></div></figure>`;
        fitScenes();
        playBoard(e, demo);
    }

    // 鍵盤上依序按下要按的鍵，按到底時播出執行後
    function playBoard(e, demo) {
        stopTimers();
        const after = $("#film-after");
        showWaiting(after, demo);
        $("#film-arrow").classList.remove("go");
        const plan = Core.parseKeys(e.keys).map((c) => (/~/.test(c.key) ? { mods: c.mods, key: c.key.split("~")[0] } : c));
        const press = demo.press ? Core.parseKeys(demo.press) : plan;
        $$("#deck .lit1, #deck .lit2").forEach((k) => k.classList.remove("lit1", "lit2"));
        let t = 250;
        press.forEach((combo, i) => {
            const cls = i ? "lit2" : "lit1";
            const keys = [...combo.mods.map((m) => `mod:${m}`), combo.key];
            keys.forEach((k, j) => {
                at(t, () => $$(`#deck [data-ik="${CSS.escape(k)}"]`).forEach((el) => el.classList.add(cls, "down")));
                t += j < keys.length - 1 ? 140 : 0;
            });
            if (i === press.length - 1) {
                at(t, () => {
                    showAfter(after, demo);
                    $("#film-arrow").classList.add("go");
                });
            }
            t += 380;
            at(t, () => $$("#deck .down").forEach((el) => el.classList.remove("down")));
            t += 240;
        });
    }

    function pickKey(key, mods) {
        if (mods) ui.layer = mods.join("+");
        state.boardKey = key;
        const hits = matchesOn(boardPool(), layerMods(), key);
        state.boardEntry = hits[0] || null;
        saveUi();
        renderBoard();
    }

    $("#layers").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-layer]");
        if (!b) return;
        ui.layer = b.dataset.layer;
        state.boardKey = null;
        state.boardEntry = null;
        saveUi();
        renderBoard();
    });

    $("#board-chips").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-cat]");
        if (!b) return;
        ui.cat = b.dataset.cat;
        state.boardKey = null;
        state.boardEntry = null;
        saveUi();
        renderBoard();
    });

    $("#deck").addEventListener("click", (ev) => {
        const m = ev.target.closest("[data-mod]");
        if (m) {
            const mods = layerMods().filter((x) => x !== m.dataset.mod);
            if (!layerMods().includes(m.dataset.mod)) mods.push(m.dataset.mod);
            ui.layer = Core.MOD_ORDER.filter((x) => mods.includes(x)).join("+");
            state.boardKey = null;
            state.boardEntry = null;
            saveUi();
            renderBoard();
            return;
        }
        const k = ev.target.closest("[data-key]");
        if (k) pickKey(k.dataset.key);
    });

    $("#bubble").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-pickentry]");
        if (!b) return;
        state.boardEntry = findEntry(b.dataset.pickentry);
        renderBoard();
    });

    $("#film").addEventListener("click", (ev) => {
        if (ev.target.closest("[data-film]") && state.boardEntry) playBoard(findEntry(state.boardEntry.id), demoFor(findEntry(state.boardEntry.id)));
    });

    function boardKey(ev) {
        const combo = Core.comboFromEvent(ev);
        ev.preventDefault();
        if (!combo.key) {
            state.boardLive = combo.mods.length ? combo.mods : null;
            renderBoard();
            return;
        }
        state.boardLive = null;
        pickKey(combo.key, combo.mods);
    }

    function boardKeyUp(ev) {
        if (!state.boardLive) return;
        const mods = Core.comboFromEvent({ code: "ShiftLeft", key: "Shift", metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, shiftKey: ev.shiftKey }).mods;
        state.boardLive = mods.length ? mods : null;
        renderBoard();
    }

    // ---------- 闖關練習（小樣 D） ----------

    const STATS_KEY = "mac_shortcuts_practice_v1"; // 每筆答對答錯（格式沿用改版前）
    const LEVELS_KEY = "mac_shortcuts_v2_levels_v1"; // 每關最佳成績、每天答題數
    const PER_LEVEL = 10;
    const PASS_RATE = 0.8;
    const SECONDS = 15;
    const DAY_GOAL = 10;
    const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

    function loadStats() {
        const raw = load(STATS_KEY) || {};
        const out = {};
        for (const [id, s] of Object.entries(raw)) {
            if (s && Number.isFinite(s.right) && Number.isFinite(s.wrong)) out[id] = { right: s.right | 0, wrong: s.wrong | 0 };
        }
        return out;
    }

    function loadLevels() {
        const raw = load(LEVELS_KEY) || {};
        const best = {};
        const days = {};
        for (const [k, v] of Object.entries(raw.best || {})) if (Number.isFinite(v)) best[k] = v;
        for (const [k, v] of Object.entries(raw.days || {})) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && Number.isFinite(v.right)) days[k] = { right: v.right | 0, wrong: v.wrong | 0 };
        }
        return { best, days };
    }

    let stats = loadStats();
    let levelsData = loadLevels();
    const pr = { app: APP_IDS.includes(saved.prApp) ? saved.prApp : "finder", run: null, tick: 0 };

    const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    // 一個分類的關卡：「我的」排前面，平均切成每關約 10 題
    function levelsOf(app) {
        const list = entries.filter((e) => e.app === app && e.type === "key");
        const ordered = [...list.filter((e) => e.mine), ...list.filter((e) => !e.mine)];
        if (!ordered.length) return [];
        const count = Math.max(1, Math.round(ordered.length / PER_LEVEL));
        const size = Math.ceil(ordered.length / count);
        const out = [];
        for (let i = 0; i < count; i += 1) {
            const items = ordered.slice(i * size, (i + 1) * size);
            if (items.length) out.push({ id: `${app}-${i + 1}`, app, no: i + 1, items, pass: Math.ceil(items.length * PASS_RATE) });
        }
        return out;
    }

    const bestOf = (lv) => levelsData.best[lv.id];
    const passed = (lv) => (bestOf(lv) ?? -1) >= lv.pass;
    const unlocked = (levels, i) => i === 0 || passed(levels[i - 1]);

    // 會被系統／瀏覽器拿走的組合，或答案是單按 esc（esc 是離開關卡）：看答案自己判斷
    function selfJudge(e) {
        const combos = combosOf(e);
        return Core.reservedReason(combos) || (combos.some((c) => c.key === "esc" && !c.mods.length) ? "esc" : "");
    }

    const SELF_TEXT = {
        系統: "這組會被 macOS 先拿走（例如截圖、切換 App），按了會真的執行，所以這題不用按。",
        瀏覽器: "這組 Chrome 會先執行（例如關分頁、開新視窗），按了會真的動作，所以這題不用按。",
        fn: "網頁收不到 fn（🌐）鍵，所以這題不用按。",
        esc: "esc 在這裡是離開關卡，所以這題不用按。"
    };

    function starsHtml(n) {
        return `<span class="stars" aria-label="${n} 顆星">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < n ? "on" : ""}" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`).join("")}</span>`;
    }

    const starCount = (lv, score) => (score === undefined || score < lv.pass ? 0 : score >= lv.items.length ? 3 : score >= lv.items.length - 1 ? 2 : 1);

    // 路線：站點左右交錯，用一條彎曲的虛線串起來
    const STOP_GAP = 86;
    const stopX = (i) => (i % 2 ? 104 : 14);

    function routePath() {
        const pts = APPS.map((_, i) => [stopX(i) + 27, i * STOP_GAP + 27]);
        let d = `M${pts[0][0]} ${pts[0][1]}`;
        for (let i = 1; i < pts.length; i += 1) {
            const [x0, y0] = pts[i - 1];
            const [x1, y1] = pts[i];
            d += ` C${x0} ${y0 + 44}, ${x1} ${y1 - 44}, ${x1} ${y1}`;
        }
        return `<svg class="route-line" width="270" height="${APPS.length * STOP_GAP}" viewBox="0 0 270 ${APPS.length * STOP_GAP}" aria-hidden="true"><path d="${d}"/></svg>`;
    }

    function renderRoute() {
        $("#route").innerHTML = routePath() + APPS.map((a, i) => {
            const levels = levelsOf(a.id);
            const done = levels.filter(passed).length;
            const pct = levels.length ? done / levels.length : 0;
            const status = !levels.length ? "沒有題目" : done === levels.length ? "全部過關" : `${done} / ${levels.length} 關`;
            return `<button type="button" class="stop${pr.app === a.id ? " on" : ""}${done && done === levels.length ? " done" : ""}" data-prapp="${a.id}" style="left:${stopX(i)}px;top:${i * STOP_GAP}px" aria-pressed="${pr.app === a.id}">
                <span class="ring" style="--p:${pct}"><b>${done === levels.length && levels.length ? "✓" : i + 1}</b></span>
                <span class="stop-txt"><b>${esc(a.name)}</b><small>${status}</small></span>
            </button>`;
        }).join("");
    }

    function renderLevelPicker() {
        const levels = levelsOf(pr.app);
        const firstOpen = levels.findIndex((lv, i) => unlocked(levels, i) && !passed(lv));
        $("#pr-main").innerHTML = `
            <div class="pick-head"><p class="pr-tag">${esc(APP_NAME[pr.app])}・${levels.length} 關</p><h2>選一關開始</h2><p class="pr-sub">每關約 10 題，答對 8 成過關、解鎖下一關。直接在鍵盤上按答案，每題 ${SECONDS} 秒。</p></div>
            <div class="lv-grid">${levels.map((lv, i) => {
                const open = unlocked(levels, i);
                const best = bestOf(lv);
                return `<button type="button" class="lv${open ? "" : " locked"}${i === firstOpen ? " next" : ""}" data-level="${lv.id}" ${open ? "" : "disabled"}>
                    <span class="lv-no">第 ${lv.no} 關</span>
                    <span class="lv-keys">${lv.items.slice(0, 3).map((e) => capsHtml(combosOf(e))).join("")}</span>
                    <span class="lv-meta">${open ? (best === undefined ? `${lv.items.length} 題・還沒挑戰` : `最佳 ${best} / ${lv.items.length}`) : "上一關過了才解鎖"}</span>
                    ${open ? starsHtml(starCount(lv, best)) : '<span class="lock" aria-hidden="true"></span>'}
                </button>`;
            }).join("")}</div>
            ${firstOpen >= 0 ? `<div class="pick-go"><button type="button" class="btn primary big" data-start="${levels[firstOpen].id}">開始第 ${levels[firstOpen].no} 關（↩）</button></div>` : '<p class="pr-sub center">這個分類全部過關了，可以挑任一關再練。</p>'}`;
    }

    function renderStatsSide() {
        const today = new Date();
        const monday = new Date(today);
        monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const week = WEEKDAYS.map((w, i) => {
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            const k = dayKey(d);
            return { w, n: (levelsData.days[k] || {}).right || 0, today: k === dayKey(today) };
        });
        const max = Math.max(1, ...week.map((d) => d.n));
        let streak = 0;
        const d = new Date(today);
        if (!((levelsData.days[dayKey(d)] || {}).right > 0)) d.setDate(d.getDate() - 1);
        while ((levelsData.days[dayKey(d)] || {}).right > 0) {
            streak += 1;
            d.setDate(d.getDate() - 1);
        }
        const todayRight = (levelsData.days[dayKey(today)] || {}).right || 0;
        const weak = entries
            .map((e) => ({ e, s: stats[e.id] }))
            .filter((x) => x.e.type === "key" && x.s && x.s.wrong > 0)
            .sort((a, b) => (b.s.wrong - b.s.right) - (a.s.wrong - a.s.right))
            .slice(0, 3);
        const levels = levelsOf(pr.app);
        const nextLv = levels.find((lv, i) => unlocked(levels, i) && !passed(lv));
        $("#pr-side").innerHTML = `
            <h2>本週戰績</h2>
            <div class="streak"><b>${streak}</b>連續練習天數<small>每天答對 1 題就算</small></div>
            <div class="week" role="img" aria-label="本週每天答對題數：${week.map((x) => `週${x.w} ${x.n}`).join("、")}">
                ${week.map((x) => `<div class="wk${x.today ? " today" : ""}${x.n === max && x.n ? " best" : ""}"><span class="wk-n">${x.n}</span><i style="height:${Math.round((x.n / max) * 100)}%"></i><span class="wk-d">${x.today ? "今天" : x.w}</span></div>`).join("")}
            </div>
            <div class="goal"><h3>今日目標<span>${Math.min(todayRight, DAY_GOAL)} / ${DAY_GOAL} 題</span></h3><div class="track"><i style="width:${Math.min(100, (todayRight / DAY_GOAL) * 100)}%"></i></div></div>
            <div class="weak"><h3>最常按錯</h3>${weak.length ? weak.map((x) => `<p>${capsHtml(combosOf(x.e))}<span>${esc(x.e.desc)}</span><small>錯 ${x.s.wrong} 次</small></p>`).join("") : '<p class="pr-sub">還沒有。</p>'}</div>
            <div class="next-lv">${nextLv ? `<b>下一關：${esc(APP_NAME[pr.app])} 第 ${nextLv.no} 關</b>${nextLv.items.length} 題，答對 ${nextLv.pass} 題過關。` : `<b>${esc(APP_NAME[pr.app])} 全部過關</b>換一個分類繼續。`}</div>`;
    }

    function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    function startLevel(id) {
        const lv = levelsOf(pr.app).find((x) => x.id === id) || APP_IDS.flatMap(levelsOf).find((x) => x.id === id);
        if (!lv) return;
        pr.app = lv.app;
        pr.run = { lv, order: shuffle(lv.items), i: 0, results: [], pressed: [], phase: "ask", remain: SECONDS };
        startTick();
        renderPractice();
    }

    function startTick() {
        clearInterval(pr.tick);
        pr.tick = setInterval(() => {
            const run = pr.run;
            if (!run || run.phase !== "ask" || document.hidden || ui.view !== "practice") return;
            if (selfJudge(run.order[run.i])) return;
            run.remain = Math.max(0, run.remain - 0.1);
            const bar = $("#pr-timer i");
            if (bar) bar.style.width = `${(run.remain / SECONDS) * 100}%`;
            const txt = $("#pr-time");
            if (txt) txt.textContent = `剩下 ${Math.ceil(run.remain)} 秒`;
            if (run.remain <= 0) answer("wrong", "時間到");
        }, 100);
    }

    function record(e, result) {
        if (result === "skip") return;
        const s = stats[e.id] || { right: 0, wrong: 0 };
        s[result] += 1;
        stats[e.id] = s;
        persist(STATS_KEY, stats);
        const k = dayKey(new Date());
        const day = levelsData.days[k] || { right: 0, wrong: 0 };
        day[result] += 1;
        levelsData.days[k] = day;
        persist(LEVELS_KEY, levelsData);
    }

    function answer(result, why) {
        const run = pr.run;
        if (!run || run.phase === "done") return;
        const e = run.order[run.i];
        run.phase = "done";
        run.results[run.i] = result;
        run.why = why || "";
        record(e, result);
        renderPractice();
    }

    function nextQuestion() {
        const run = pr.run;
        if (!run) return;
        if (run.i + 1 >= run.order.length) {
            run.phase = "end";
            const score = run.results.filter((r) => r === "right").length;
            const before = levelsData.best[run.lv.id];
            run.score = score;
            run.newBest = before === undefined || score > before;
            if (run.newBest) levelsData.best[run.lv.id] = score;
            persist(LEVELS_KEY, levelsData);
            clearInterval(pr.tick);
            renderPractice();
            return;
        }
        run.i += 1;
        run.pressed = [];
        run.phase = "ask";
        run.remain = SECONDS;
        run.why = "";
        renderPractice();
    }

    function leaveLevel() {
        clearInterval(pr.tick);
        stopTimers();
        pr.run = null;
        renderPractice();
    }

    function slotsHtml(combos, pressed, reveal) {
        return combos.map((c, ci) => {
            const want = [...Core.MOD_ORDER.filter((m) => c.mods.includes(m)).map((m) => Core.MOD_SYMBOL[m]), Core.keyLabel(c.key)];
            const got = pressed[ci] ? [...Core.MOD_ORDER.filter((m) => pressed[ci].mods.includes(m)).map((m) => Core.MOD_SYMBOL[m]), Core.keyLabel(pressed[ci].key)] : [];
            const cells = want.map((w, i) => {
                const text = reveal ? w : got[i] || "";
                return `<span class="slot${text ? " filled" : ""}${reveal ? " reveal" : ""}">${esc(text)}</span>`;
            }).join("");
            return `${ci ? '<span class="then">然後</span>' : ""}<span class="slot-group">${cells}</span>`;
        }).join("");
    }

    function dotsHtml(run) {
        return run.order.map((_, i) => `<i class="dot ${run.results[i] || ""}${i === run.i && run.phase !== "end" ? " cur" : ""}" aria-hidden="true"></i>`).join("");
    }

    function renderRun() {
        const run = pr.run;
        const main = $("#pr-main");
        if (run.phase === "end") {
            const total = run.order.length;
            const ok = run.score >= run.lv.pass;
            const levels = levelsOf(run.lv.app);
            const next = levels.find((x) => x.no === run.lv.no + 1);
            main.innerHTML = `<div class="end">
                <p class="pr-tag">${esc(APP_NAME[run.lv.app])}・第 ${run.lv.no} 關</p>
                ${starsHtml(starCount(run.lv, run.score))}
                <h2>${ok ? "過關！" : "差一點"}</h2>
                <p class="end-score"><b>${run.score}</b> / ${total} 題答對${run.newBest && levelsData.best[run.lv.id] !== undefined ? "・新紀錄" : ""}</p>
                <p class="pr-sub">${ok ? (next ? `第 ${next.no} 關解鎖了。` : "這個分類全部過關了。") : `答對 ${run.lv.pass} 題才過關，再挑戰一次。`}</p>
                <div class="dots">${dotsHtml(run)}</div>
                <div class="pr-buttons">
                    <button type="button" class="btn" data-again="${run.lv.id}">再挑戰一次</button>
                    ${ok && next ? `<button type="button" class="btn primary" data-start="${next.id}">下一關（↩）</button>` : ""}
                    <button type="button" class="btn" data-leave>回到關卡</button>
                </div></div>`;
            return;
        }
        const e = run.order[run.i];
        const combos = combosOf(e);
        const why = selfJudge(e);
        const result = run.results[run.i];
        let body;
        if (run.phase === "ask" && why) {
            body = `<p class="pr-warn">${esc(SELF_TEXT[why])}</p><div class="slots">${slotsHtml(combos, [], false)}</div>
                <div class="pr-buttons"><button type="button" class="btn primary" data-pr="reveal">想好了，看答案</button><button type="button" class="btn" data-pr="skip">跳過</button></div>`;
        } else if (run.phase === "ask") {
            body = `<p class="pr-sub">在實體鍵盤按出答案</p><div class="slots">${slotsHtml(combos, run.pressed, false)}</div>
                <div class="timer" id="pr-timer"><i style="width:${(run.remain / SECONDS) * 100}%"></i></div><p class="pr-time" id="pr-time">剩下 ${Math.ceil(run.remain)} 秒</p>
                <div class="pr-buttons"><button type="button" class="btn" data-pr="giveup">看答案（算答錯）</button><button type="button" class="btn" data-pr="skip">跳過</button></div>`;
        } else if (run.phase === "self") {
            body = `<div class="slots">${slotsHtml(combos, [], true)}</div><div class="pr-buttons"><button type="button" class="btn primary" data-pr="self-right">我答對了</button><button type="button" class="btn" data-pr="self-wrong">我答錯了</button></div>`;
        } else {
            const label = result === "right" ? "✓ 答對了" : result === "skip" ? "跳過了" : `✗ 答錯了${run.why ? `（${esc(run.why)}）` : ""}`;
            const yours = result === "wrong" && run.pressed.length ? `<p class="pr-sub">你按的：${capsHtml(run.pressed)}</p>` : "";
            body = `<p class="result ${result}">${label}</p><div class="slots ${result}">${slotsHtml(combos, [], true)}</div>${yours}
                <figure class="pr-scene"><div class="scene-fit" id="pr-after"></div></figure>
                <div class="pr-buttons"><button type="button" class="btn primary" data-pr="next">${run.i + 1 >= run.order.length ? "看成績（↩）" : "下一題（↩）"}</button></div>`;
        }
        main.innerHTML = `<div class="q">
            <p class="pr-tag">${esc(APP_NAME[run.lv.app])}・第 ${run.lv.no} 關・第 ${run.i + 1} / ${run.order.length} 題</p>
            <h2 class="q-title">${esc(e.desc)}</h2>
            ${body}
            <div class="dots">${dotsHtml(run)}</div>
            <button type="button" class="leave" data-leave>離開關卡（esc）</button>
        </div>`;
        if (run.phase === "done") {
            const box = $("#pr-after");
            const demo = demoFor(e);
            stopTimers();
            showWaiting(box, demo);
            at(250, () => showAfter(box, demo));
        }
    }

    function renderPractice() {
        renderRoute();
        if (pr.run) renderRun();
        else renderLevelPicker();
        renderStatsSide();
    }

    $("#route").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-prapp]");
        if (!b) return;
        // 闖關中換分類：直接離開這一關（只差這一關沒打完的題目）
        clearInterval(pr.tick);
        pr.run = null;
        pr.app = b.dataset.prapp;
        ui.prApp = pr.app;
        saveUi();
        renderPractice();
    });

    $("#pr-main").addEventListener("click", (ev) => {
        const start = ev.target.closest("[data-start], [data-again], [data-level]");
        if (start) {
            startLevel(start.dataset.start || start.dataset.again || start.dataset.level);
            return;
        }
        if (ev.target.closest("[data-leave]")) {
            leaveLevel();
            return;
        }
        const b = ev.target.closest("[data-pr]");
        if (!b || !pr.run) return;
        const act = b.dataset.pr;
        if (act === "next") nextQuestion();
        else if (act === "skip") answer("skip");
        else if (act === "giveup") answer("wrong", "看了答案");
        else if (act === "reveal") {
            pr.run.phase = "self";
            renderPractice();
        } else if (act === "self-right") answer("right");
        else if (act === "self-wrong") answer("wrong");
    });

    function practiceKey(ev) {
        const run = pr.run;
        const combo = Core.comboFromEvent(ev);
        const bare = !combo.mods.length;
        if (!run) {
            // 選關畫面：↩ 開始下一關、↑↓ 換分類
            if (bare && combo.key === "return") {
                const go = $("#pr-main [data-start]");
                if (go) {
                    ev.preventDefault();
                    go.click();
                }
            } else if (bare && (combo.key === "up" || combo.key === "down")) {
                ev.preventDefault();
                const i = APP_IDS.indexOf(pr.app);
                pr.app = APP_IDS[(i + (combo.key === "down" ? 1 : -1) + APP_IDS.length) % APP_IDS.length];
                ui.prApp = pr.app;
                saveUi();
                renderPractice();
            }
            return;
        }
        if (bare && combo.key === "esc") {
            ev.preventDefault();
            leaveLevel();
            return;
        }
        if (run.phase === "done" || run.phase === "end") {
            if (bare && (combo.key === "return" || combo.key === "space")) {
                ev.preventDefault();
                if (run.phase === "done") nextQuestion();
                else {
                    const go = $("#pr-main [data-start]");
                    if (go) go.click();
                }
            }
            return;
        }
        if (run.phase !== "ask" || selfJudge(run.order[run.i])) return;
        ev.preventDefault();
        if (!combo.key) return;
        run.pressed = [...run.pressed, combo];
        const r = Core.judgeStep(combosOf(run.order[run.i]), run.pressed);
        if (r === "next") {
            renderPractice();
            return;
        }
        answer(r);
    }

    // ---------- 完整說明表：卡片（小樣 A）／列表（小樣 E），列印一律用列表 ----------

    const PENCIL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';
    const tb = { mode: saved.tableMode === "list" ? "list" : "cards", query: "" };

    function tableList() {
        const q = tb.query.trim();
        const list = q ? entries.filter((e) => Core.matchQuery(e, q, APP_NAME[e.app])) : entries;
        return { all: list, shown: list.filter((e) => inCat(e, ui.cat)) };
    }

    function byApp(list) {
        return APPS.map((a, i) => ({ app: a, no: String(i + 1).padStart(2, "0"), items: list.filter((e) => e.app === a.id) })).filter((g) => g.items.length);
    }

    const marksHtml = (e) => `${e.mine ? '<i class="m-mine" title="我的">●</i>' : ""}${e.status === "check" ? '<i class="m-check" title="待確認">!</i>' : ""}${e.status === "ok" ? '<i class="m-ok" title="已試過">✓</i>' : ""}`;

    function cardHtml(e) {
        const keys = e.type === "key" ? capsHtml(combosOf(e), true) : '<span class="cap cap-cmd">$ 指令</span>';
        return `<article class="tcard" data-id="${esc(e.id)}">
            <div class="tcard-top">${keys}
                <span class="tcard-act"><button type="button" class="star" data-star aria-pressed="${e.star}" aria-label="${e.star ? "取消常用" : "加入常用"}">${STAR_SVG}</button><button type="button" class="star" data-edit aria-label="編輯">${PENCIL_SVG}</button></span>
            </div>
            <button type="button" class="tcard-main" data-goto aria-label="${esc(e.desc)}：到查詢看效果">
                <b>${esc(e.desc)}</b>
                ${e.type === "cmd" ? `<code>${esc(commandOf(e) || e.cmd)}</code>` : ""}
                ${e.note ? `<small>${esc(e.note)}</small>` : ""}
            </button>
            <div class="tcard-foot"><span>${esc(APP_NAME[e.app])}・${esc(e.group)}</span>${tagsHtml(e)}</div>
        </article>`;
    }

    function listRowsHtml(groups, editable) {
        return groups.map((g) => `<section class="tsec">
            <h3><b>${g.no}</b>${esc(g.app.name)}<i>${g.items.length}</i></h3>
            ${g.items.map((e) => `<${editable ? `button type="button" data-edit` : "div"} class="trow" data-id="${esc(e.id)}">
                <span class="trow-keys">${e.type === "key" ? capsHtml(combosOf(e)) : '<span class="cap cap-cmd">指令</span>'}</span>
                <span class="trow-desc">${esc(e.desc)}${e.type === "cmd" ? `<code>${esc(commandOf(e) || e.cmd)}</code>` : ""}</span>
                <span class="trow-marks">${marksHtml(e)}</span>
            </${editable ? "button" : "div"}>`).join("")}
        </section>`).join("");
    }

    const LEGEND = '<p class="tlegend"><span><i class="m-mine">●</i>我的筆記</span><span><i class="m-check">!</i>待確認（試過再標）</span><span><i class="m-ok">✓</i>已試過</span></p>';

    function renderTable() {
        const { all, shown } = tableList();
        renderChips($("#table-chips"), all);
        $$("#table-mode [data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === tb.mode)));
        $("#table-count").textContent = `${shown.length} 筆`;
        const body = $("#table-body");
        if (!shown.length) {
            body.innerHTML = `<div class="empty"><b>${tb.query.trim() ? `找不到「${esc(tb.query.trim())}」` : "這裡沒有東西"}</b>換個分類或篩選字試試。</div>`;
        } else if (tb.mode === "cards") {
            body.innerHTML = byApp(shown).map((g) => `<h2 class="cards-title"><b>${g.no}</b>${esc(g.app.name)}<i>${g.items.length} 筆</i></h2><div class="cards">${g.items.map(cardHtml).join("")}</div>`).join("");
        } else {
            body.innerHTML = `<div class="poster">${LEGEND}<div class="tcols">${listRowsHtml(byApp(shown), true)}</div></div>`;
        }
        renderPrintSheet(shown);
    }

    function renderPrintSheet(list) {
        const now = new Date();
        const scope = tb.query.trim() ? `篩選「${tb.query.trim()}」` : catName(ui.cat);
        $("#print-sheet").innerHTML = `<header><h1>Mac <i>快速鍵</i></h1><p>${esc(scope)}・共 ${list.length} 筆・${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} 列印</p></header>${LEGEND}<div class="tcols">${listRowsHtml(byApp(list), false)}</div>`;
    }

    $("#table-mode").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-mode]");
        if (!b) return;
        tb.mode = b.dataset.mode;
        ui.tableMode = tb.mode;
        saveUi();
        renderTable();
    });

    $("#table-chips").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-cat]");
        if (!b) return;
        ui.cat = b.dataset.cat;
        saveUi();
        renderTable();
    });

    $("#tq").addEventListener("input", () => {
        tb.query = $("#tq").value;
        renderTable();
    });

    $("#tq").addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
            ev.preventDefault();
            if ($("#tq").value) {
                $("#tq").value = "";
                tb.query = "";
                renderTable();
            } else {
                $("#tq").blur();
            }
        }
    });

    $("#table-body").addEventListener("click", (ev) => {
        const host = ev.target.closest("[data-id]");
        const e = host && findEntry(host.dataset.id);
        if (!e) return;
        if (ev.target.closest("[data-star]")) setFields(e, { star: !e.star });
        else if (ev.target.closest("[data-edit]")) openEdit(e);
        else if (ev.target.closest("[data-goto]")) {
            ui.sel = e.id;
            ui.cat = "all";
            state.query = "";
            $("#q").value = "";
            setView("find");
            const row = document.getElementById(`opt-${e.id}`);
            if (row) row.scrollIntoView({ block: "center" });
        }
    });

    $("#print-btn").addEventListener("click", () => {
        renderPrintSheet(tableList().shown);
        window.print();
    });

    // ---------- 新增、編輯、貼上匯入 ----------

    const editDialog = $("#edit-dialog");
    const edit = { id: null, builtin: false, warnedDup: false, recording: null };

    function radioValue(group) {
        const on = $("[aria-checked='true']", group);
        return on ? on.dataset.value : "";
    }

    function setRadio(group, value) {
        $$("[role='radio']", group).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === value)));
    }

    function bindRadio(group, onChange) {
        group.addEventListener("click", (ev) => {
            const b = ev.target.closest("[role='radio']");
            if (!b) return;
            setRadio(group, b.dataset.value);
            if (onChange) onChange(b.dataset.value);
        });
        group.addEventListener("keydown", (ev) => {
            if (!["ArrowLeft", "ArrowRight"].includes(ev.key)) return;
            ev.preventDefault();
            const list = $$("[role='radio']", group);
            const i = list.findIndex((b) => b.getAttribute("aria-checked") === "true");
            const next = list[(i + (ev.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
            next.focus();
            next.click();
        });
    }

    const appPills = (box, selected) => {
        box.innerHTML = APPS.map((a) => `<button type="button" role="radio" data-value="${a.id}" aria-checked="${a.id === selected}">${esc(a.name)}</button>`).join("");
    };

    appPills($("#edit-app"), "finder");
    bindRadio($("#edit-type"), (t) => setEditType(t));
    bindRadio($("#edit-app"), () => renderGroupChips());
    bindRadio($("#edit-status"));

    function setEditType(type) {
        setRadio($("#edit-type"), type);
        $$("[data-for]", editDialog).forEach((el) => {
            el.hidden = el.dataset.for !== type;
        });
    }

    function renderGroupChips() {
        const app = radioValue($("#edit-app"));
        const groups = [...new Set(entries.filter((e) => e.app === app && e.group).map((e) => e.group))];
        $("#group-chips").innerHTML = groups.map((g) => `<button type="button" data-group="${esc(g)}">${esc(g)}</button>`).join("");
    }

    $("#group-chips").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-group]");
        if (b) $("#edit-group").value = b.dataset.group;
    });

    function updateKeysPreview() {
        const input = $("#edit-keys");
        const text = input.value.trim();
        const box = $("#keys-preview");
        box.classList.remove("bad");
        input.classList.remove("bad");
        if (!text) {
            box.textContent = "可以直接打，也可以按「錄按鍵」再按一次組合鍵。";
            return;
        }
        const combos = Core.parseKeys(text);
        if (!combos) {
            box.classList.add("bad");
            input.classList.add("bad");
            box.textContent = "看不懂這個寫法。例：⇧⌘.、command + shift + .、⌘K ⌘S";
            return;
        }
        box.innerHTML = `${capsHtml(combos)}　${esc(Core.nameText(combos))}`;
    }

    $("#edit-keys").addEventListener("input", updateKeysPreview);
    $("#edit-keys").addEventListener("blur", () => {
        const combos = Core.parseKeys($("#edit-keys").value);
        if (combos) $("#edit-keys").value = Core.symbolText(combos);
    });

    function startRecording(append) {
        edit.recording = { append };
        const b = $("#record-btn");
        b.classList.add("rec");
        b.textContent = "請按組合鍵…（esc 取消）";
        b.focus();
    }

    function stopRecording() {
        edit.recording = null;
        const b = $("#record-btn");
        b.classList.remove("rec");
        b.textContent = "⏺ 錄按鍵";
    }

    $("#record-btn").addEventListener("click", () => (edit.recording ? stopRecording() : startRecording(false)));
    $("#record-more").addEventListener("click", () => startRecording(true));

    // 錄按鍵要在最前面攔（capture 階段），不讓對話框、輸入欄或 ⌘S 吃掉
    window.addEventListener("keydown", (ev) => {
        if (!edit.recording || !editDialog.open) return;
        ev.preventDefault();
        ev.stopPropagation();
        const combo = Core.comboFromEvent(ev);
        if (combo.key === "esc" && !combo.mods.length) {
            stopRecording();
            return;
        }
        if (!combo.key) return;
        const before = edit.recording.append ? Core.parseKeys($("#edit-keys").value) || [] : [];
        $("#edit-keys").value = Core.symbolText([...before, combo].slice(-3));
        stopRecording();
        $("#record-more").hidden = false;
        updateKeysPreview();
    }, true);

    editDialog.addEventListener("cancel", (ev) => {
        if (edit.recording) {
            ev.preventDefault();
            stopRecording();
        }
    });

    function openEdit(entry, preset) {
        const isNew = !entry;
        const e = entry || { type: "key", keys: "", cmd: "", path: "", desc: "", note: "", group: "", status: "", star: false, app: APP_IDS.includes(ui.cat) ? ui.cat : "finder", ...(preset || {}) };
        edit.id = isNew ? null : e.id;
        edit.builtin = Boolean(entry && entry.builtin);
        edit.warnedDup = false;
        $("#edit-title").textContent = isNew ? "新增快速鍵" : entry.builtin ? "編輯內建的快速鍵" : "編輯";
        setEditType(e.type);
        $("#edit-keys").value = e.type === "key" && e.keys ? Core.symbolText(Core.parseKeys(e.keys)) : "";
        $("#edit-cmd").value = e.cmd || "";
        $("#edit-path").value = e.path || "";
        $("#edit-desc").value = e.desc || "";
        setRadio($("#edit-app"), e.app);
        $("#edit-group").value = e.group || "";
        $("#edit-note").value = e.note || "";
        setRadio($("#edit-status"), e.status || "");
        $("#edit-star").setAttribute("aria-checked", String(Boolean(e.star)));
        $("#edit-error").textContent = "";
        $("#record-more").hidden = !$("#edit-keys").value;
        stopRecording();
        renderGroupChips();
        updateKeysPreview();
        const del = $("#edit-delete");
        del.hidden = isNew;
        del.textContent = entry && entry.builtin ? "隱藏" : "刪除";
        del.title = entry && entry.builtin ? "內建的不會刪掉，只是藏起來" : "";
        $("#edit-reset").hidden = !(entry && entry.builtin && entry.edited);
        editDialog.showModal();
        (e.type === "key" && !e.keys ? $("#edit-keys") : $("#edit-desc")).focus();
    }

    $("#edit-star").addEventListener("click", () => {
        const b = $("#edit-star");
        b.setAttribute("aria-checked", String(b.getAttribute("aria-checked") !== "true"));
    });

    function readForm() {
        const type = radioValue($("#edit-type"));
        return {
            type,
            app: radioValue($("#edit-app")),
            keys: type === "key" ? Core.specOf($("#edit-keys").value) : "",
            cmd: type === "cmd" ? $("#edit-cmd").value.trim() : "",
            path: type === "cmd" ? $("#edit-path").value.trim() : "",
            desc: $("#edit-desc").value.trim(),
            group: $("#edit-group").value.trim(),
            note: $("#edit-note").value.trim(),
            status: radioValue($("#edit-status")),
            star: $("#edit-star").getAttribute("aria-checked") === "true"
        };
    }

    function saveStore(msg) {
        persist(STORE_KEY, store);
        rebuild();
        render();
        if (msg) toast(msg);
    }

    $("#edit-form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const form = readForm();
        const fail = (msg, el) => {
            $("#edit-error").textContent = msg;
            if (el) el.focus();
        };
        if (form.type === "key" && !form.keys) return fail("按鍵看不懂，請重打或按「錄按鍵」。", $("#edit-keys"));
        if (form.type === "cmd" && !form.cmd) return fail("請填指令。", $("#edit-cmd"));
        if (form.type === "cmd" && Core.needsPath(form.cmd) && !form.path) return fail("指令裡有 {路徑}，請填一個預設路徑。", $("#edit-path"));
        if (!form.desc) return fail("請寫這組按鍵做什麼。", $("#edit-desc"));
        if (!form.group) form.group = form.type === "cmd" ? "指令" : "其他";
        const key = Core.dupKey(form);
        const dup = entries.find((e) => e.id !== edit.id && Core.dupKey(e) === key);
        if (dup && !edit.warnedDup) {
            edit.warnedDup = true;
            return fail(`「${APP_NAME[form.app]}」已經有這組：${dup.desc}。再按一次「儲存」仍會存成另一筆。`);
        }
        if (edit.builtin) {
            const base = BUILTIN_BY_ID.get(edit.id);
            const next = { ...(store.edits[edit.id] || {}), ...form };
            for (const f of Object.keys(next)) if (next[f] === base[f]) delete next[f];
            if (Object.keys(next).length) store.edits[edit.id] = next;
            else delete store.edits[edit.id];
            editDialog.close();
            saveStore("已儲存（兩個版本都看得到）");
        } else if (edit.id) {
            Object.assign(store.custom.find((c) => c.id === edit.id), form);
            editDialog.close();
            saveStore("已儲存");
        } else {
            const id = Core.newId(Date.now(), Math.random());
            store.custom.push({ id, mine: true, ...form });
            ui.sel = id;
            editDialog.close();
            saveStore("已新增");
        }
    });

    $("#edit-delete").addEventListener("click", async () => {
        const e = findEntry(edit.id);
        if (!e) return;
        if (e.builtin) {
            editDialog.close();
            store.hidden.push(e.id);
            saveStore();
            toast(`已隱藏「${e.desc}」`, "復原", () => {
                store.hidden = store.hidden.filter((id) => id !== e.id);
                saveStore();
            });
            return;
        }
        if (!(await confirmAsk(`刪除「${e.desc}」？刪了就找不回來（除非有匯出備份）。`, "刪除"))) return;
        store.custom = store.custom.filter((c) => c.id !== e.id);
        delete store.paths[e.id];
        editDialog.close();
        saveStore("已刪除");
    });

    $("#edit-reset").addEventListener("click", () => {
        const patch = store.edits[edit.id] || {};
        const keep = {};
        if ("star" in patch) keep.star = patch.star;
        if ("status" in patch) keep.status = patch.status;
        if (Object.keys(keep).length) store.edits[edit.id] = keep;
        else delete store.edits[edit.id];
        editDialog.close();
        saveStore("已還原成內建的內容（常用與狀態保留）");
    });

    $("#add-btn").addEventListener("click", () => openEdit(null));

    // 對話框共用：× 與取消、點遮罩關閉
    $$(".dlg").forEach((dlg) => {
        dlg.addEventListener("click", (ev) => {
            if (ev.target.closest("[data-close]")) dlg.close();
        });
        dlg.addEventListener("mousedown", (ev) => {
            dlg.dataset.downOutside = String(ev.target === dlg);
        });
        dlg.addEventListener("mouseup", (ev) => {
            if (ev.target === dlg && dlg.dataset.downOutside === "true") dlg.close();
        });
    });

    let confirmResolve = null;
    function confirmAsk(text, okLabel) {
        $("#confirm-text").textContent = text;
        $("#confirm-ok").textContent = okLabel || "確定";
        $("#confirm-dialog").showModal();
        $("#confirm-ok").focus();
        return new Promise((resolve) => {
            confirmResolve = resolve;
        });
    }

    $("#confirm-ok").addEventListener("click", () => {
        const r = confirmResolve;
        confirmResolve = null;
        $("#confirm-dialog").close();
        if (r) r(true);
    });

    $("#confirm-dialog").addEventListener("close", () => {
        if (confirmResolve) {
            confirmResolve(false);
            confirmResolve = null;
        }
    });

    // 貼上匯入
    const importDialog = $("#import-dialog");
    const imp = { items: [], skipped: [] };
    bindRadio($("#import-app"), () => renderImport());

    function openImport() {
        appPills($("#import-app"), APP_IDS.includes(ui.cat) ? ui.cat : "finder");
        importDialog.showModal();
        $("#import-text").focus();
        parseImport();
    }

    function parseImport() {
        const { items, skipped } = Core.parseNotes($("#import-text").value);
        imp.items = items.map((it) => ({ ...it, on: true, touched: false }));
        imp.skipped = skipped;
        renderImport(true);
    }

    function renderImport(reset) {
        const app = radioValue($("#import-app"));
        const seen = new Set();
        for (const it of imp.items) {
            const key = Core.dupKey({ ...it, app });
            const existing = entries.find((e) => Core.dupKey(e) === key);
            it.dup = existing ? `已經有：${existing.desc}` : seen.has(key) ? "這批前面已經有一樣的" : "";
            seen.add(key);
            if (reset || !it.touched) it.on = !it.dup;
        }
        const rows = imp.items.map((it, i) => `<div class="imp-row${it.on ? "" : " off"}" data-i="${i}">
            <input type="checkbox" ${it.on ? "checked" : ""} aria-label="匯入這一筆">
            <div>${it.type === "key" ? capsHtml(Core.parseKeys(it.keys)) : `<code class="imp-cmd">${esc(it.cmd)}</code>`}</div>
            <input type="text" value="${esc(it.desc)}" placeholder="寫這組做什麼" aria-label="說明" class="${it.on && !it.desc ? "bad" : ""}">
            ${it.dup ? `<span class="imp-dup">${esc(it.dup)}</span>` : ""}
        </div>`).join("");
        const skipped = imp.skipped.length ? `<div class="imp-skip">沒認出來的行（不會匯入）：<ul>${imp.skipped.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
        $("#import-preview").innerHTML = rows ? rows + skipped : `<div class="empty"><b>貼上筆記後這裡會列出認出來的快速鍵</b>可以在這裡改說明、取消勾選。</div>${skipped}`;
        const on = imp.items.filter((x) => x.on).length;
        $("#import-summary").textContent = imp.items.length ? `認出 ${imp.items.length} 筆，勾了 ${on} 筆` : "預覽";
        $("#import-go").disabled = !on;
        $("#import-go").textContent = on ? `匯入 ${on} 筆` : "匯入";
    }

    $("#import-text").addEventListener("input", parseImport);
    $("#import-check").addEventListener("click", () => {
        const b = $("#import-check");
        b.setAttribute("aria-checked", String(b.getAttribute("aria-checked") !== "true"));
    });

    $("#import-preview").addEventListener("change", (ev) => {
        const row = ev.target.closest(".imp-row");
        if (!row || ev.target.type !== "checkbox") return;
        const it = imp.items[Number(row.dataset.i)];
        it.on = ev.target.checked;
        it.touched = true;
        renderImport();
    });

    $("#import-preview").addEventListener("input", (ev) => {
        const row = ev.target.closest(".imp-row");
        if (!row || ev.target.type !== "text") return;
        const it = imp.items[Number(row.dataset.i)];
        it.desc = ev.target.value;
        ev.target.classList.toggle("bad", it.on && !it.desc.trim());
    });

    $("#import-go").addEventListener("click", () => {
        const app = radioValue($("#import-app"));
        const chosen = imp.items.filter((x) => x.on);
        const missing = chosen.filter((x) => !x.desc.trim());
        if (missing.length) {
            toast(`有 ${missing.length} 筆沒有說明，請補上或取消勾選`);
            return;
        }
        const status = $("#import-check").getAttribute("aria-checked") === "true" ? "check" : "";
        const now = Date.now();
        chosen.forEach((it, i) => {
            store.custom.push({ id: Core.newId(now + i, Math.random()), mine: true, app, type: it.type, keys: it.keys, cmd: it.cmd, path: it.path, desc: it.desc.trim(), note: it.note, group: it.type === "cmd" ? "指令" : "貼上匯入", status, star: false });
        });
        $("#import-text").value = "";
        importDialog.close();
        ui.cat = app;
        saveUi();
        saveStore(`已匯入 ${chosen.length} 筆到「${APP_NAME[app]}」`);
    });

    $("#import-btn").addEventListener("click", openImport);

    // ---------- 更多選單：備份（格式沿用改版前，舊備份檔也能匯入）、還原隱藏的內建、清除練習紀錄 ----------

    $("#more-btn").addEventListener("click", () => {
        const hidden = store.hidden.length;
        const trained = Object.keys(stats).length + Object.keys(levelsData.best).length;
        const items = [
            { label: "匯出備份（JSON）", run: exportBackup },
            { label: "匯入備份…", run: () => $("#backup-file").click() }
        ];
        if (hidden) items.push({ label: `還原隱藏的內建（${hidden}）`, run: restoreHidden });
        if (trained) items.push({ sep: true }, { label: "清除練習紀錄", danger: true, run: resetStats });
        items.push({ sep: true }, { label: "這個工具的快速鍵", run: () => $("#keys-dialog").showModal() }, { label: "操作說明", run: () => window.open("help.html", "_blank") });
        window.ToolsHubMenu.open($("#more-btn"), items, { align: "end" });
    });

    function exportBackup() {
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
        const blob = new Blob([Core.backupJson(store, now.getTime())], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `Mac快速鍵備份-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast("已下載備份");
    }

    $("#backup-file").addEventListener("change", async () => {
        const file = $("#backup-file").files[0];
        $("#backup-file").value = "";
        if (!file) return;
        let next;
        try {
            next = Core.parseBackup(await file.text(), APP_IDS);
        } catch (error) {
            toast(error.message);
            return;
        }
        const ok = await confirmAsk(`用這份備份取代目前的資料？備份裡有自己新增的 ${next.custom.length} 筆、改過的內建 ${Object.keys(next.edits).length} 筆、隱藏 ${next.hidden.length} 筆。目前的資料會被蓋掉，建議先匯出一份。`, "取代");
        if (!ok) return;
        store = next;
        saveStore("已匯入備份");
    });

    function restoreHidden() {
        const n = store.hidden.length;
        store.hidden = [];
        saveStore(`已還原 ${n} 筆內建快速鍵`);
    }

    async function resetStats() {
        if (!(await confirmAsk("清除所有練習紀錄？每一筆的答對答錯、每關最佳成績、每天答題數都會清掉。", "清除"))) return;
        stats = {};
        levelsData = { best: {}, days: {} };
        persist(STATS_KEY, stats);
        persist(LEVELS_KEY, levelsData);
        render();
        toast("已清除練習紀錄");
    }

    // ⌘S／⌘Enter（Windows 用 Ctrl）：新增、編輯視窗裡儲存（DESIGN.md「儲存快速鍵」）；錄按鍵時 capture 階段已經吃掉
    document.addEventListener("keydown", (ev) => {
        if (!editDialog.open || ev.isComposing) return;
        if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.shiftKey) return;
        if (ev.code === "KeyS" || ev.key === "Enter") {
            ev.preventDefault();
            $("#edit-form").requestSubmit();
        }
    });

    // ---------- 畫面切換與按鍵 ----------

    function render() {
        $$(".tabs [data-view]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.view === ui.view)));
        $("#view-find").hidden = ui.view !== "find";
        $("#view-board").hidden = ui.view !== "board";
        $("#view-practice").hidden = ui.view !== "practice";
        $("#view-table").hidden = ui.view !== "table";
        if (ui.view === "find") renderFind();
        else if (ui.view === "board") renderBoard();
        else if (ui.view === "practice") renderPractice();
        else renderTable();
    }

    function setView(view) {
        if (ui.view === "practice" && view !== "practice" && pr.run) leaveLevel();
        ui.view = view;
        saveUi();
        stopTimers();
        if (state.lookup) setLookup(false);
        render();
        // 鍵盤、練習畫面的按鍵要交給畫面本身：焦點不要留在分頁按鈕上（不然 ↩ 會再按一次分頁）
        if (view === "find") $("#q").focus();
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }

    $(".tabs").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-view]");
        if (b) setView(b.dataset.view);
    });

    $("#keys-btn").addEventListener("click", () => $("#keys-dialog").showModal());
    $("#keys-dialog").addEventListener("click", (ev) => {
        if (ev.target.closest("[data-close]") || ev.target === $("#keys-dialog")) $("#keys-dialog").close();
    });

    const isCmdK = (ev) => (ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey && ev.code === "KeyK";

    document.addEventListener("keydown", (ev) => {
        if (ev.isComposing || $$("dialog[open]").length || (window.ToolsHubMenu && window.ToolsHubMenu.isOpen())) return;
        const target = ev.target instanceof Element ? ev.target : document.body;
        const inSearch = target.id === "q";
        const typing = !inSearch && Boolean(target.closest("input, textarea"));
        // ⌘S 擋掉瀏覽器的「儲存網頁」；按鍵查詢、鍵盤、練習時按鍵是資料，不擋
        if ((ev.metaKey || ev.ctrlKey) && ev.code === "KeyS" && (ui.view === "table" || (ui.view === "find" && !state.lookup))) {
            ev.preventDefault();
            return;
        }
        if (typing) return;
        if (ui.view === "practice") {
            const bare = !ev.metaKey && !ev.ctrlKey && !ev.altKey;
            const asking = pr.run && pr.run.phase === "ask";
            // 作答中按鍵全部當答案（含 tab）；其他時候保留 tab 與按鈕上的 ↩／空白鍵
            if (!asking && bare && ev.key === "Tab") return;
            if (!asking && target.closest("button") && bare && (ev.key === "Enter" || ev.key === " ")) return;
            practiceKey(ev);
            return;
        }
        if (ui.view === "table") {
            if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
            const k = ev.code === "KeyV" ? "v" : ev.code === "KeyN" ? "n" : ev.code === "Slash" && !ev.shiftKey ? "/" : ev.code === "Slash" ? "?" : "";
            if (k === "v") {
                ev.preventDefault();
                $(`#table-mode [data-mode="${tb.mode === "cards" ? "list" : "cards"}"]`).click();
            } else if (k === "n") {
                ev.preventDefault();
                openEdit(null);
            } else if (k === "/") {
                ev.preventDefault();
                $("#tq").focus();
            } else if (k === "?") {
                ev.preventDefault();
                $("#keys-dialog").showModal();
            }
            return;
        }
        if (ui.view === "board") {
            const bare = !ev.metaKey && !ev.ctrlKey && !ev.altKey;
            if (bare && ev.key === "Tab") return;
            if (target.closest("button") && bare && (ev.key === "Enter" || ev.key === " ")) return;
            boardKey(ev);
            return;
        }
        if (state.lookup) {
            lookupKey(ev);
            return;
        }
        if (isCmdK(ev)) {
            ev.preventDefault();
            setLookup(true);
            return;
        }
        if ((ev.metaKey || ev.ctrlKey) && ev.code === "KeyS") {
            ev.preventDefault();
            return;
        }
        if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
            ev.preventDefault();
            moveSel(ev.key === "ArrowDown" ? 1 : -1);
        } else if (ev.key === "Enter" && (inSearch || !target.closest("button"))) {
            ev.preventDefault();
            copyEntry(findEntry(ui.sel));
        } else if (ev.key === "Escape") {
            if ($("#q").value) {
                $("#q").value = "";
                state.query = "";
                ui.sel = null;
                renderFind();
            } else if (inSearch) {
                $("#q").blur();
            }
        } else if (!inSearch && ev.key === "/") {
            ev.preventDefault();
            $("#q").focus();
        } else if (!inSearch && (ev.key === "?" || (ev.code === "Slash" && ev.shiftKey))) {
            ev.preventDefault();
            $("#keys-dialog").showModal();
        }
    });

    document.addEventListener("keyup", (ev) => {
        if (ui.view === "board" && !$$("dialog[open]").length) boardKeyUp(ev);
    });

    window.addEventListener("blur", () => {
        if (state.boardLive) {
            state.boardLive = null;
            if (ui.view === "board") renderBoard();
        }
    });

    window.addEventListener("storage", (ev) => {
        if (ev.key === STORE_KEY) {
            store = Core.normalizeStore(load(STORE_KEY), APP_IDS);
            rebuild();
            render();
        }
    });

    if (window.ResizeObserver) {
        new ResizeObserver(() => {
            fitScenes();
            if (ui.view === "board" && state.boardKey) renderBubble(boardPool(), layerMods());
        }).observe(document.body);
    }

    rebuild();
    render();
    if (ui.view === "find") $("#q").focus();
})();
