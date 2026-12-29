/*
 * 工具中心共用「浮動捲軸」（規範見 docs/dev/DESIGN.md「捲軸」，決定見 D-116）。
 *
 * 頁面載入 ../../assets/scrollbar.css 與 scrollbar.js 就好（自動模式）：整頁＋自動找出頁面裡會垂直捲動的區塊
 * （overflow-y: auto／scroll），後來才畫出來的也會接上。橫向正在捲動的區塊、文字輸入框、下拉選單保留原本的捲軸。
 * <html> 不要加屬性：預覽伺服器與 Netlify 打包會比對 <html lang="zh-Hant"> 字串插入 data-standalone 等屬性（2026-12-01 踩過）。
 *   - 不想換的區塊加 data-hub-scroll="off"；整頁都不要換就 <html data-hub-scroll="off">。
 *   - <html data-hub-scroll>（沒有值）：只換整頁，頁面裡的區塊要自己加 data-hub-scroll。
 *
 * 行為（只在有滑鼠的電腦；觸控裝置用系統的捲軸）：
 *   - 平常看不到、不佔寬度。滑鼠移到區塊上、或正在捲動時，右邊浮出細捲軸；離開／停止約 0.9 秒後淡出。
 *   - 整頁、以及佔滿整個畫面的捲動區塊：捲動時、或滑鼠靠近右邊時出現（滑鼠本來就一直在「上面」，所以看右邊）。
 *   - 捲軸可以拖曳；在捲軸上用滾輪也會捲那個區塊。只處理垂直捲動。
 *   - 觸控板、滾輪、鍵盤捲動都照原本。
 *
 * 另有 ToolsHubScroll.attach(元素)、refresh()（內容變了想馬上更新位置時）、scan()（重新找捲動區塊）、thumbOf(元素)（測試用）。
 */
(function () {
    "use strict";

    const FINE = window.matchMedia("(hover: hover) and (pointer: fine)");
    const PAD = 3;
    const MIN = 28;
    const HIDE_MS = 900;
    const EDGE = 56;
    const SKIP = new Set(["TEXTAREA", "SELECT", "INPUT", "IFRAME", "CANVAS", "VIDEO", "AUDIO", "SCRIPT", "STYLE", "SVG", "IMG", "BUTTON", "OPTION", "HEAD", "META", "LINK"]);
    const ATTR = "data-hub-scroll";
    const items = new Map();
    const root = document.documentElement;
    // <html> 沒有屬性或是 "auto" 都是自動模式
    const auto = () => {
        const v = root.getAttribute(ATTR);
        return v === null || v === "auto";
    };

    const isPage = (el) => el === root;
    const isOff = (el) => el.getAttribute(ATTR) === "off";

    function metrics(el) {
        if (isPage(el)) {
            const sh = Math.max(el.scrollHeight, document.body ? document.body.scrollHeight : 0);
            return { sh, ch: window.innerHeight, st: window.scrollY, top: 0, bottom: window.innerHeight, right: el.clientWidth };
        }
        const r = el.getBoundingClientRect();
        const top = r.top + el.clientTop;
        return { sh: el.scrollHeight, ch: el.clientHeight, st: el.scrollTop, top, bottom: top + el.clientHeight, right: r.left + el.clientLeft + el.clientWidth };
    }

    function isShown(el) {
        if (isPage(el)) return true;
        if (!el.isConnected) return false;
        const dialog = el.closest("dialog");
        if (dialog && !dialog.open) return false;
        return el.getClientRects().length > 0;
    }

    // 佔滿畫面的捲動區塊（例如 body 自己捲）跟整頁一樣，靠近右邊才出現
    function coversViewport(el) {
        if (isPage(el) || el === document.body) return true;
        const r = el.getBoundingClientRect();
        return r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.85;
    }

    function place(el, s) {
        const m = metrics(el);
        const range = m.sh - m.ch;
        const trackH = m.bottom - m.top - PAD * 2;
        if (range <= 1 || trackH < MIN || !isShown(el)) {
            s.scrollable = false;
            s.thumb.classList.remove("is-on");
            return;
        }
        s.scrollable = true;
        const h = Math.max(MIN, Math.round((trackH * m.ch) / m.sh));
        const y = m.top + PAD + (trackH - h) * Math.min(1, Math.max(0, m.st / range));
        s.thumb.style.height = `${h}px`;
        s.thumb.style.top = `${Math.round(y)}px`;
        s.thumb.style.left = `${Math.round(m.right - PAD)}px`;
        s.geom = { range, trackH, h };
    }

    function show(el, s) {
        place(el, s);
        if (!s.scrollable) return;
        clearTimeout(s.timer);
        s.thumb.classList.add("is-on");
    }

    function hideLater(el, s) {
        clearTimeout(s.timer);
        s.timer = setTimeout(() => {
            if (!s.hover && !s.drag && !s.onThumb) s.thumb.classList.remove("is-on");
        }, HIDE_MS);
    }

    function scrollTo(el, top) {
        if (isPage(el)) window.scrollTo(window.scrollX, top);
        else el.scrollTop = top;
    }

    function attach(el) {
        if (!FINE.matches || !el || items.has(el) || isOff(el)) return;
        if (!isPage(el) && !el.hasAttribute(ATTR)) el.setAttribute(ATTR, "");
        const thumb = document.createElement("div");
        thumb.className = "hub-scroll-thumb";
        thumb.setAttribute("aria-hidden", "true");
        const host = isPage(el) ? document.body : el.closest("dialog") || document.body;
        host.appendChild(thumb);
        const s = { thumb, hover: false, onThumb: false, drag: null, timer: 0, scrollable: false, geom: null, raf: 0, edge: coversViewport(el) };
        items.set(el, s);

        const onScroll = () => {
            show(el, s);
            if (!s.hover && !s.drag && !s.onThumb) hideLater(el, s);
        };
        (isPage(el) ? window : el).addEventListener("scroll", onScroll, { passive: true });

        if (!isPage(el)) {
            el.addEventListener("pointerenter", (ev) => {
                if (ev.pointerType !== "mouse" || s.edge) return;
                s.hover = true;
                show(el, s);
            });
            el.addEventListener("pointerleave", () => {
                if (s.edge) return;
                s.hover = false;
                hideLater(el, s);
            });
            // 內容在滑鼠停留時變長變短，順手更新位置
            el.addEventListener("pointermove", () => {
                if (s.raf || !s.thumb.classList.contains("is-on")) return;
                s.raf = requestAnimationFrame(() => {
                    s.raf = 0;
                    place(el, s);
                });
            }, { passive: true });
        }

        thumb.addEventListener("pointerenter", () => {
            s.onThumb = true;
            show(el, s);
        });
        thumb.addEventListener("pointerleave", () => {
            s.onThumb = false;
            hideLater(el, s);
        });
        thumb.addEventListener("pointerdown", (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            thumb.setPointerCapture(ev.pointerId);
            place(el, s);
            s.drag = { y: ev.clientY, st: metrics(el).st };
            thumb.classList.add("is-drag");
            root.classList.add("hub-scroll-dragging");
        });
        thumb.addEventListener("pointermove", (ev) => {
            if (!s.drag || !s.geom) return;
            const ratio = s.geom.range / Math.max(1, s.geom.trackH - s.geom.h);
            scrollTo(el, s.drag.st + (ev.clientY - s.drag.y) * ratio);
        });
        const endDrag = () => {
            if (!s.drag) return;
            s.drag = null;
            thumb.classList.remove("is-drag");
            root.classList.remove("hub-scroll-dragging");
            hideLater(el, s);
        };
        thumb.addEventListener("pointerup", endDrag);
        thumb.addEventListener("pointercancel", endDrag);
        thumb.addEventListener("lostpointercapture", endDrag);
        thumb.addEventListener("click", (ev) => ev.stopPropagation());
        // 捲軸是掛在 body 上的，滾輪要轉給它代表的區塊
        thumb.addEventListener("wheel", (ev) => {
            ev.preventDefault();
            scrollTo(el, metrics(el).st + ev.deltaY);
        }, { passive: false });
    }

    function detach(el) {
        const s = items.get(el);
        if (!s) return;
        clearTimeout(s.timer);
        s.thumb.remove();
        items.delete(el);
    }

    // 自動模式：這個元素是不是「會垂直捲動、而且不是正在橫向捲動」的區塊
    function wantsAuto(el, cs) {
        if (SKIP.has(el.tagName.toUpperCase()) || el.classList.contains("hub-scroll-thumb") || isOff(el)) return false;
        if (el === document.body && !cs) cs = getComputedStyle(el);
        const style = cs || getComputedStyle(el);
        const y = style.overflowY;
        if (y !== "auto" && y !== "scroll") return false;
        const x = style.overflowX;
        const sideways = (x === "auto" || x === "scroll") && el.scrollWidth > el.clientWidth + 1;
        return !sideways;
    }

    function checkAuto(el) {
        if (el.nodeType !== 1 || el === root) return;
        if (items.has(el)) {
            // 自動接上的區塊後來變成橫向捲動（或不再捲動）：還給瀏覽器原本的捲軸
            if (items.get(el).autoMarked && !wantsAuto(el)) {
                detach(el);
                el.removeAttribute(ATTR);
            }
            return;
        }
        if (el.hasAttribute(ATTR)) {
            attach(el);
            return;
        }
        if (!el.firstChild || !wantsAuto(el)) return;
        attach(el);
        const s = items.get(el);
        if (s) s.autoMarked = true;
    }

    // 大頁面分段檢查，不卡住畫面
    let queue = [];
    let busy = false;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 16));

    function enqueue(node) {
        if (!node || node.nodeType !== 1) return;
        queue.push(node);
        if (!busy) {
            busy = true;
            idle(drain);
        }
    }

    function drain(deadline) {
        let budget = 0;
        while (queue.length && (deadline.timeRemaining() > 1 || budget < 300)) {
            const node = queue.shift();
            checkAuto(node);
            if (auto()) {
                for (let c = node.firstElementChild; c; c = c.nextElementSibling) queue.push(c);
            } else {
                node.querySelectorAll(`[${ATTR}]`).forEach(attach);
            }
            budget += 1;
        }
        if (queue.length) idle(drain);
        else busy = false;
    }

    function scan(node) {
        const start = node || root;
        if (start === root && !isOff(root)) attach(root);
        if (start === root) {
            if (document.body) enqueue(document.body);
        } else {
            enqueue(start);
        }
    }

    function refresh() {
        for (const [el, s] of items) {
            if (!el.isConnected) {
                detach(el);
                continue;
            }
            s.edge = coversViewport(el);
            if (s.thumb.classList.contains("is-on")) place(el, s);
        }
    }

    function init() {
        if (!FINE.matches) return;
        scan();
        // 整頁與佔滿畫面的區塊：滑鼠靠近右邊時出現
        document.addEventListener("pointermove", (ev) => {
            if (ev.pointerType !== "mouse") return;
            for (const [el, s] of items) {
                if (!s.edge) continue;
                const m = metrics(el);
                const near = ev.clientX >= m.right - EDGE && ev.clientX <= m.right && ev.clientY >= m.top && ev.clientY <= m.bottom;
                if (near === s.hover) continue;
                s.hover = near;
                if (near) show(el, s);
                else hideLater(el, s);
            }
        }, { passive: true });
        root.addEventListener("pointerleave", () => {
            for (const [el, s] of items) {
                if (!s.edge || !s.hover) continue;
                s.hover = false;
                hideLater(el, s);
            }
        });
        let resizeTimer = 0;
        window.addEventListener("resize", () => {
            refresh();
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                if (auto()) scan();
            }, 300);
        });
        window.addEventListener("load", () => {
            if (auto()) scan();
        });
        new MutationObserver((records) => {
            let removed = false;
            for (const r of records) {
                if (r.type === "attributes") {
                    const el = r.target;
                    if (r.attributeName === ATTR) {
                        if (el === root) {
                            if (isOff(root)) detach(root);
                            else scan();
                        } else if (el.hasAttribute(ATTR) && !isOff(el)) {
                            attach(el);
                        } else {
                            detach(el);
                        }
                    } else if (auto()) {
                        checkAuto(el);
                    }
                    continue;
                }
                r.addedNodes.forEach((n) => {
                    if (n.nodeType === 1 && !n.classList.contains("hub-scroll-thumb")) enqueue(n);
                });
                if (r.removedNodes.length) removed = true;
            }
            if (removed) refresh();
        }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: [ATTR, "class", "hidden", "open"] });
    }

    window.ToolsHubScroll = {
        attach,
        refresh,
        scan: () => scan(),
        thumbOf: (el) => (items.get(el) || {}).thumb || null
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
