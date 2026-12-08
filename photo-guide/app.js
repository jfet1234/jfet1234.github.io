/*
 * 拍攝小抄畫面：依 scenes.js 的步驟畫出仿 iPhone 18 Pro 相機畫面，並讓這一步要按的地方發光。
 *
 * 可以發光提示的元素 id：
 *   z05／z1／z2／z4／z8   鏡頭倍率
 *   s-flash／s-live／s-night／s-ap／s-sp／s-af／s-depth  上方狀態列
 *   p-<面板項目>          控制面板按鈕（見 PANEL 的 id）
 *   box 對焦框、dial 底部轉盤、shutter 快門、macro 微距花朵、hist 色階分佈圖
 *
 * 版面依使用者提供的實機截圖：狀態列 7 個圖示、控制面板 14 顆（三欄）、對焦轉盤。
 * 夜間模式與快門速度轉盤的樣子沒有截圖，比照對焦轉盤畫。
 */
(function () {
    "use strict";

    const { BASE, SCENES } = window.PhotoGuideScenes;
    const Views = window.PhotoGuideViews;
    const STORE = "photo_guide_v1";

    const S = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
    const IC = {
        flashOff: S('<path d="M13 3 6 13h5l-1 8 7-10h-5l1-8z"/><path d="M4 4l16 16"/>'),
        flash: S('<path d="M13 3 6 13h5l-1 8 7-10h-5l1-8z" fill="currentColor"/>'),
        live: S('<circle cx="11" cy="11" r="2.4"/><circle cx="11" cy="11" r="5.5"/><circle cx="11" cy="11" r="8.5" stroke-dasharray="1 2.2"/><circle cx="18" cy="18" r="4" fill="currentColor" stroke="none"/><text x="18" y="20.3" font-size="6" text-anchor="middle" fill="#000" stroke="none" font-weight="700">A</text>'),
        liveOn: S('<circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="8.5" stroke-dasharray="1 2.2"/>'),
        ratio: S('<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><text x="12" y="15" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none">4:3</text>'),
        timer: S('<circle cx="12" cy="12" r="8"/><path d="M6 6l12 12"/>'),
        exp: S('<path d="M12 5v9M7.5 9.5h9M6 19h12"/>'),
        style: S([...Array(25)].map((_, i) => `<circle cx="${4 + (i % 5) * 4}" cy="${4 + Math.floor(i / 5) * 4}" r="${i === 12 ? 1.6 : 0.7}" fill="currentColor" stroke="none"/>`).join("")),
        depth: S('<path d="M8 20c2 0 3-2 3-5V9c0-3 1-5 3-5"/><path d="M6 12h12"/><path d="M4 4l16 16"/>'),
        night: S('<path d="M15 16.5A7 7 0 0 1 9 5a7.5 7.5 0 1 0 9.5 9.5 7 7 0 0 1-3.5 2z" fill="currentColor" stroke="none"/><text x="17" y="9" font-size="7" text-anchor="middle" fill="currentColor" stroke="none">A</text>'),
        nightMax: S('<path d="M15 16.5A7 7 0 0 1 9 5a7.5 7.5 0 1 0 9.5 9.5 7 7 0 0 1-3.5 2z" fill="currentColor" stroke="none"/>'),
        nightOff: S('<path d="M15 16.5A7 7 0 0 1 9 5a7.5 7.5 0 1 0 9.5 9.5 7 7 0 0 1-3.5 2z"/><path d="M4 4l16 16"/>'),
        aperture: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5 15 12M20.2 9.5 12 14M17.5 18.5 9 13.5M8 19.5 9.5 10M3.6 11 14 9"/>'),
        focus: S('<path d="M5 9V6a1 1 0 0 1 1-1h3M15 5h3a1 1 0 0 1 1 1v3M19 15v3a1 1 0 0 1-1 1h-3M9 19H6a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>'),
        shutterSp: S('<circle cx="12" cy="12" r="8" stroke-dasharray="1 2.6"/><path d="M12 4a8 8 0 0 1 8 8"/><path d="M12 12 12 5.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
        wb: S('<path d="M7 19h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1A4 4 0 0 0 7 19z"/><path d="M16 4v1.5M20.5 6l-1 1M22 10.5h-1.5"/>'),
        hist: S('<path d="M3 18h18M4 18c2-1 3-5 5-7s3 1 4 1 2-6 4-6 3 7 4 12"/>'),
        person: S('<circle cx="12" cy="8" r="3.6" fill="currentColor" stroke="none"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5z" fill="currentColor" stroke="none"/>'),
        mountain: S('<path d="M1 20 8 10l4 5 3-4 8 9z" fill="currentColor" stroke="none"/>'),
        flower: S('<path d="M12 21v-6M12 15c-4 0-6-2-6-5 2 0 4 1 6 3 2-2 4-3 6-3 0 3-2 5-6 5z" fill="currentColor"/><path d="M12 11c-1.5 0-2.5-1.5-2.5-3.5S12 3 12 3s2.5 2.5 2.5 4.5S13.5 11 12 11z" fill="currentColor"/>')
    };

    // 控制面板，照實機截圖的順序。
    const PANEL = [
        ["flash", "閃光燈"], ["live", "原況照片"], ["ratio", "比例"],
        ["timer", "計時器"], ["exp", "曝光"], ["style", "風格"],
        ["depth", "景深"], ["night", "夜間模式"], ["format", "格式"],
        ["ap", "鏡頭光圈"], ["focus", "對焦"], ["shutterSp", "快門速度"],
        ["wb", "白平衡"], ["hist", "色階分佈圖"]
    ];

    const ZOOMS = [["z05", ".5"], ["z1", "1"], ["z2", "2"], ["z4", "4"], ["z8", "8"]];
    const APERTURES = ["1.48", "1.8", "2.8", "4.0"];
    const SPEEDS = ["1/16000", "1/4000", "1/1000", "1/500", "1/250", "1/125", "1/60", "1/30", "1/15", "1/8", "1/4", "1/2", "最慢"];
    const SPEED_LABELS = new Set(["1/16000", "1/1000", "1/250", "1/60", "1/15", "最慢"]);

    const $ = (id) => document.getElementById(id);
    const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

    let sceneIndex = 0;
    let stepIndex = 0;

    function load() {
        const fromHash = SCENES.findIndex((s) => `#${s.id}` === location.hash);
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem(STORE) || "{}") || {};
        } catch {
            saved = {};
        }
        const savedIndex = SCENES.findIndex((s) => s.id === saved.scene);
        sceneIndex = fromHash >= 0 ? fromHash : savedIndex >= 0 ? savedIndex : 0;
        const steps = SCENES[sceneIndex].steps.length;
        stepIndex = fromHash < 0 && savedIndex === sceneIndex && Number.isInteger(saved.step) && saved.step >= 0 && saved.step < steps ? saved.step : 0;
    }

    function save() {
        try {
            localStorage.setItem(STORE, JSON.stringify({ scene: SCENES[sceneIndex].id, step: stepIndex }));
        } catch {
            // 私密瀏覽或空間滿了就不記，不影響使用。
        }
    }

    function renderChips() {
        $("scenes").innerHTML = SCENES.map((s, i) =>
            `<button class="chip${i === sceneIndex ? " on" : ""}" type="button" data-scene="${i}" aria-pressed="${i === sceneIndex}">${esc(s.name)}</button>`
        ).join("");
    }

    function statusItem(id, inner, on) {
        return `<div class="st${on ? " on" : ""}" id="s-${id}">${inner}</div>`;
    }

    function renderStatus(v) {
        const nightIcon = v.night === "off" ? IC.nightOff : v.night === "max" ? IC.nightMax : IC.night;
        $("status").innerHTML = [
            statusItem("flash", `<div class="ico">${v.flash === "on" ? IC.flash : IC.flashOff}</div>`, v.flash === "on"),
            statusItem("live", `<div class="ico">${v.live === "on" ? IC.liveOn : IC.live}</div>`, v.live === "on"),
            statusItem("night", `<div class="ico">${nightIcon}</div>`, v.night === "max"),
            statusItem("ap", `<div class="num">${esc(v.ap)}</div><div class="sub">${IC.aperture}</div>`, v.ap !== BASE.ap),
            statusItem("sp", `<div class="num${v.sp.length > 5 ? " small" : ""}">${esc(v.sp)}</div><div class="sub">${IC.shutterSp}</div>`, v.sp !== BASE.sp),
            statusItem("af", `<div class="num">${esc(v.af)}</div><div class="sub">${IC.focus}</div>`, v.af !== "AF"),
            statusItem("depth", `<div class="ico">${IC.depth}</div>`, false)
        ].join("");
    }

    function panelInner(id, v) {
        switch (id) {
            case "flash":
                return { html: `<div class="ico">${v.flash === "on" ? IC.flash : IC.flashOff}</div>`, on: v.flash === "on" };
            case "live":
                return { html: `<div class="ico">${v.live === "on" ? IC.liveOn : IC.live}</div>`, on: v.live === "on" };
            case "night":
                return { html: `<div class="ico">${v.night === "off" ? IC.nightOff : v.night === "max" ? IC.nightMax : IC.night}</div>`, on: v.night === "max" };
            case "timer":
                return v.timer ? { html: `<div class="txt" style="font-size:15px">${v.timer}s</div>`, on: true } : { html: `<div class="ico">${IC.timer}</div>`, on: false };
            case "format":
                return { html: '<div class="txt">HEIF<br>24</div>', on: false };
            case "exp":
                return { html: `<div class="ico">${IC.exp}</div>`, on: v.exp !== 0 };
            case "ap":
                return { html: `<div class="ico">${IC.aperture}</div>`, on: v.ap !== BASE.ap };
            case "focus":
                return { html: `<div class="ico">${IC.focus}</div>`, on: v.af !== "AF" };
            case "shutterSp":
                return { html: `<div class="ico">${IC.shutterSp}</div>`, on: v.sp !== BASE.sp };
            case "hist":
                return { html: `<div class="ico">${IC.hist}</div>`, on: v.hist };
            default:
                return { html: `<div class="ico">${IC[id]}</div>`, on: false };
        }
    }

    function renderSheet(v) {
        $("sheet-grid").innerHTML = PANEL.map(([id, name]) => {
            const { html, on } = panelInner(id, v);
            return `<div class="cell"><div class="btn${on ? " on" : ""}" id="p-${id}">${html}</div>${name}</div>`;
        }).join("");
        $("sheet").classList.toggle("show", v.sheet);
    }

    function dots(count, current) {
        return Array.from({ length: count }, (_, i) => `<i class="${i === current ? "on" : ""}"></i>`).join("");
    }

    function dialHead(title, auto) {
        return `<div class="dial-head"><div class="round">‹</div><div class="dial-title">${esc(title)}</div><div class="round auto${auto ? " on" : ""}">A</div></div>`;
    }

    function renderDial(v) {
        const dial = $("dial");
        let html = "";
        if (v.dial === "ap") {
            const i = APERTURES.indexOf(v.ap);
            html = dialHead("鏡頭光圈", false)
                + '<div class="ends"><span>大光圈</span><span>小光圈</span></div>'
                + `<div class="ticks">${dots(APERTURES.length, i)}</div>`
                + `<div class="tick-labels">${APERTURES.map((a) => `<span class="${a === v.ap ? "on" : ""}">ƒ${a}</span>`).join("")}</div>`;
        } else if (v.dial === "exp") {
            const pos = Math.round((v.exp + 2) * 4);
            const label = `${v.exp > 0 ? "+" : ""}${v.exp.toFixed(1)}`;
            html = dialHead(`曝光 ${label}`, false)
                + '<div class="ends"><span></span><span></span></div>'
                + `<div class="ticks">${dots(17, pos)}</div>`
                + `<div class="tick-labels">${["−2.0", "−1.0", "0", "+1.0", "+2.0"].map((t) => `<span>${t}</span>`).join("")}</div>`;
        } else if (v.dial === "sp") {
            const i = SPEEDS.indexOf(v.sp);
            html = dialHead(`快門速度 ${v.sp}`, false)
                + '<div class="ends"><span>快</span><span>慢</span></div>'
                + `<div class="ticks">${dots(SPEEDS.length, i)}</div>`
                + `<div class="tick-labels">${SPEEDS.filter((s) => SPEED_LABELS.has(s)).map((s) => `<span class="${s === v.sp ? "on" : ""}">${s}</span>`).join("")}</div>`;
        } else if (v.dial === "focus") {
            const lens = v.zoom === "z05" ? 0 : v.zoom === "z4" || v.zoom === "z8" ? 2 : 1;
            html = dialHead("對焦", false)
                + `<div class="tabs">${["超廣角相機", "主相機", "望遠相機"].map((t, i) => `<span class="${i === lens ? "on" : ""}">${t}</span>`).join("")}</div>`
                + `<div class="ends"><span class="ico">${IC.person}</span><span class="ico">${IC.mountain}</span></div>`
                + `<div class="ticks">${dots(17, v.focusPos)}</div>`;
        } else if (v.dial === "night") {
            const opts = ["關閉", "自動", "最長"];
            const i = v.night === "off" ? 0 : v.night === "max" ? 2 : 1;
            html = dialHead("夜間模式", i === 1)
                + '<div class="ends"><span></span><span></span></div>'
                + `<div class="ticks">${dots(3, i)}</div>`
                + `<div class="tick-labels">${opts.map((t, k) => `<span class="${k === i ? "on" : ""}">${t}</span>`).join("")}</div>`;
        }
        dial.innerHTML = html;
        dial.classList.toggle("show", Boolean(html));
    }

    function renderZooms(v) {
        $("zooms").innerHTML = ZOOMS.map(([id, label]) =>
            `<div class="zm${v.zoom === id ? " on" : ""}" id="${id}">${v.zoom === id ? `${label}×` : label}</div>`
        ).join("");
        $("zooms").style.visibility = v.dial ? "hidden" : "";
    }

    function renderHist(v) {
        const hist = $("hist");
        hist.classList.toggle("show", v.hist);
        if (v.hist) {
            hist.innerHTML = '<svg viewBox="0 0 100 50" preserveAspectRatio="none" style="width:100%;height:100%"><path d="M0 50 C10 48 20 40 30 42 S50 20 60 26 S80 8 90 30 L96 50Z" fill="#fff" opacity=".85"/></svg>';
        }
    }

    function render() {
        const scene = SCENES[sceneIndex];
        const step = scene.steps[stepIndex];
        const v = { ...BASE, ...step.st };

        renderChips();
        $("scene-name").textContent = scene.name;
        $("step-no").textContent = `第 ${stepIndex + 1} / ${scene.steps.length} 步`;
        $("step-title").textContent = step.title;
        $("step-body").textContent = step.body;
        $("step-tip").textContent = step.tip ? `💡 ${step.tip}` : "";
        $("dots").innerHTML = scene.steps.map((_, i) => `<i class="${i <= stepIndex ? "on" : ""}"></i>`).join("");
        $("prev").disabled = stepIndex === 0;
        $("next").textContent = stepIndex === scene.steps.length - 1 ? "完成，從頭" : "下一步";
        $("step-list").innerHTML = scene.steps.map((s, i) =>
            `<li><button type="button" data-step="${i}" class="${i === stepIndex ? "on" : ""}">${esc(s.title)}</button></li>`
        ).join("");

        $("summary").textContent = scene.summary;
        $("gear").innerHTML = scene.gear.map((g) => `<li>${esc(g)}</li>`).join("");
        $("mistakes").innerHTML = scene.mistakes.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join("");

        renderStatus(v);
        renderSheet(v);
        renderZooms(v);
        renderDial(v);
        renderHist(v);
        $("view").innerHTML = Views.render(scene.id, v);
        const box = $("box");
        box.classList.toggle("show", Boolean(v.box));
        if (v.box) {
            box.style.left = `${v.box[0]}%`;
            box.style.top = `${v.box[1]}%`;
        }
        $("lock").classList.toggle("show", v.lock);
        const macro = $("macro");
        macro.innerHTML = IC.flower;
        macro.classList.toggle("show", v.macro);

        document.querySelectorAll(".hint").forEach((el) => el.classList.remove("hint"));
        step.hint.forEach((id) => {
            const el = $(id);
            if (el) {
                el.classList.add("hint");
            }
        });

        document.title = `${scene.name}｜拍攝小抄${document.documentElement.hasAttribute("data-standalone") ? "" : "｜工具中心"}`;
        if (location.hash !== `#${scene.id}`) {
            history.replaceState(null, "", `#${scene.id}`);
        }
        save();
    }

    function go(delta) {
        const count = SCENES[sceneIndex].steps.length;
        if (delta < 0 && stepIndex > 0) {
            stepIndex -= 1;
        } else if (delta > 0) {
            stepIndex = stepIndex < count - 1 ? stepIndex + 1 : 0;
        } else {
            return;
        }
        render();
    }

    $("scenes").addEventListener("click", (event) => {
        const chip = event.target.closest("[data-scene]");
        if (chip) {
            sceneIndex = Number(chip.dataset.scene);
            stepIndex = 0;
            render();
        }
    });
    $("step-list").addEventListener("click", (event) => {
        const item = event.target.closest("[data-step]");
        if (item) {
            stepIndex = Number(item.dataset.step);
            render();
        }
    });
    $("prev").addEventListener("click", () => go(-1));
    $("next").addEventListener("click", () => go(1));
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        if (event.key === "ArrowRight") {
            go(1);
        } else if (event.key === "ArrowLeft") {
            go(-1);
        }
    });
    window.addEventListener("hashchange", () => {
        const i = SCENES.findIndex((s) => `#${s.id}` === location.hash);
        if (i >= 0 && i !== sceneIndex) {
            sceneIndex = i;
            stepIndex = 0;
            render();
        }
    });

    // 發佈到 Netlify 的版本（build_netlify.py 會加上 data-standalone）才註冊離線快取。
    if (document.documentElement.hasAttribute("data-standalone") && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    load();
    render();
})();
