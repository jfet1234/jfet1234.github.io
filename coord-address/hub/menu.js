/*
 * 工具中心共用「選單」（規範見 docs/dev/DESIGN.md「下拉選單與日期欄」，決定見 D-105、D-107）。
 *
 * 頁面載入 ../../assets/menu.css 與 menu.js。兩種用法：
 *
 * 1. 按鈕＋選單（排序、⋯ 更多、計時「其他…」）：
 *
 *     ToolsHubMenu.open(按鈕, [
 *         { label: "最近新增", on: true, run: () => … },   // on 給 true/false 就是單選項目（選中的打勾）
 *         { label: "編輯", icon: "<svg …>", run: () => … },
 *         { sep: true },                                      // 分隔線
 *         { head: "分組標題" },                               // 不能選的小標題
 *         { label: "A7", note: "40 天前", tone: "warn" },      // note：右邊的灰色小字；tone "warn"／"accent" 換顏色
 *         { label: "刪除", danger: true, run: () => … }
 *     ], { dark: false, align: "end" });
 *
 *    - 再按一次同一顆按鈕就收起。選了項目先收起選單（焦點回按鈕）再執行 run。
 *    - 選項：dark（深色畫面裡的深色版）、align（"end" 右邊對齊按鈕，預設；"start" 左邊對齊）、
 *      width（"anchor" 至少和按鈕一樣寬）、box（改對齊這個元素，例如按鈕外面的框）、label（選單的 aria-label）、onClose。
 *
 * 2. 換掉瀏覽器內建的下拉：<select data-hub-select> 會自動藏起來，旁邊換成 .hub-select-btn 按鈕＋自己的選單。
 *    <optgroup label> 變成分組標題；<option data-note="…" data-note-tone="warn|accent"> 在項目右邊加小字。
 *    值還是存在原本的 <select>，選了送出 input／change 事件；程式改 select.value、selectedIndex、
 *    重畫 <option>、disabled、form.reset() 時按鈕文字自動跟著換，工具其他程式不用改。
 *    後來才畫出來的 <select data-hub-select> 也會自動換；沒有加標記的可以呼叫 ToolsHubMenu.enhance(select 或外框)。
 *
 * 共通行為：打開時焦點在目前選中的那項；↑ ↓ 換項目（到頭繞回）、Home／End、Enter 或空白鍵選、
 * Esc 收起並回到按鈕（不會關掉對話框）、Tab 收起；點外面、捲動、改視窗大小、對話框關閉時收起；
 * 選單開著時按鍵不會傳到工具自己的快速鍵。
 * 選單是 #hub-menu，class 都用 hub-menu／hub-select 開頭；顏色用 --hub-menu-* 變數（見 menu.css）。
 */
(function () {
    "use strict";

    const CHECK = '<svg class="hub-menu-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    const CHEV = '<svg class="hub-select-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    let menu = null;
    let cur = null; // { anchor, items, opts }

    function esc(text) {
        return String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    }

    function build() {
        menu = document.createElement("div");
        menu.id = "hub-menu";
        menu.className = "hub-menu";
        menu.setAttribute("role", "menu");
        menu.hidden = true;
        menu.addEventListener("click", (event) => {
            const b = event.target.closest("[data-hub-menu]");
            event.stopPropagation();
            if (!b || !cur || b.disabled) return;
            const it = cur.items[Number(b.dataset.hubMenu)];
            close(true);
            if (it && typeof it.run === "function") it.run();
        });
    }

    function buttons() {
        return Array.from(menu.querySelectorAll("button:not([disabled])"));
    }

    function open(anchor, items, options) {
        const o = options || {};
        if (!menu) build();
        if (cur && cur.anchor === anchor) {
            close(true);
            return;
        }
        close(false);
        const list = (items || []).filter(Boolean);
        cur = { anchor, items: list, opts: o, at: performance.now() };
        menu.innerHTML = list.map((it, i) => {
            if (it.sep) return '<hr role="separator">';
            if (it.head) return `<div class="hub-menu-head" role="presentation">${esc(it.head)}</div>`;
            const radio = it.on !== undefined;
            const cls = ["hub-menu-item", it.danger ? "hub-menu-danger" : "", it.on ? "hub-menu-on" : ""].filter(Boolean).join(" ");
            return `<button type="button" role="menuitem${radio ? "radio" : ""}" class="${cls}" data-hub-menu="${i}"${radio ? ` aria-checked="${Boolean(it.on)}"` : ""}${it.disabled ? " disabled" : ""}>${it.icon ? `<span class="hub-menu-icon">${it.icon}</span>` : ""}<span class="hub-menu-label">${esc(it.label)}</span>${it.note ? `<span class="hub-menu-note${it.tone ? ` hub-menu-note-${esc(it.tone)}` : ""}">${esc(it.note)}</span>` : ""}${it.on ? CHECK : ""}</button>`;
        }).join("");
        menu.classList.toggle("hub-menu-dark", Boolean(o.dark));
        if (o.label) menu.setAttribute("aria-label", o.label);
        else menu.removeAttribute("aria-label");
        // 放進同一個對話框（才會在最上層）。
        const host = anchor.closest("dialog[open]") || document.body;
        if (menu.parentElement !== host) host.appendChild(menu);
        anchor.setAttribute("aria-haspopup", "menu");
        anchor.setAttribute("aria-expanded", "true");
        menu.hidden = false;
        place();
        const first = menu.querySelector('[aria-checked="true"]:not([disabled])') || buttons()[0];
        if (first) {
            first.focus({ preventScroll: true });
            first.scrollIntoView({ block: "nearest" });
        }
    }

    function place() {
        const box = (cur.opts.box || cur.anchor).getBoundingClientRect();
        const margin = 8;
        const gap = 6;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        menu.style.minWidth = cur.opts.width === "anchor" ? `${Math.min(box.width, vw - margin * 2)}px` : "";
        menu.style.maxHeight = "";
        menu.style.top = "0px";
        menu.style.left = "0px";
        const width = menu.offsetWidth;
        const left = cur.opts.align === "start" ? box.left : box.right - width;
        menu.style.left = `${Math.max(margin, Math.min(vw - width - margin, left))}px`;
        const below = vh - box.bottom - gap - margin;
        const above = box.top - gap - margin;
        const h = menu.offsetHeight;
        if (h <= below || below >= above) {
            menu.style.maxHeight = `${Math.max(120, below)}px`;
            menu.style.top = `${box.bottom + gap}px`;
        } else {
            menu.style.maxHeight = `${above}px`;
            menu.style.top = `${Math.max(margin, box.top - gap - Math.min(h, above))}px`;
        }
    }

    /** 收起選單；refocus 為 true 時焦點回到按鈕。 */
    function close(refocus) {
        if (!cur) return;
        const { anchor, opts } = cur;
        cur = null;
        menu.hidden = true;
        anchor.setAttribute("aria-expanded", "false");
        if (refocus && anchor.isConnected) anchor.focus({ preventScroll: true });
        if (typeof opts.onClose === "function") opts.onClose();
    }

    function isOpen() {
        return Boolean(cur);
    }

    // ---------- 全頁事件 ----------

    // 用 window 的捕獲階段：比工具自己的快速鍵先收到；選單開著時按鍵都不往外傳。
    window.addEventListener("keydown", (event) => {
        if (!cur) return;
        const list = buttons();
        const i = list.indexOf(document.activeElement);
        const key = event.key;
        if (key === "Escape") {
            event.preventDefault();
            close(true);
        } else if (key === "ArrowDown" || key === "ArrowUp") {
            event.preventDefault();
            if (list.length) list[(i + (key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
        } else if (key === "Home" || key === "End") {
            event.preventDefault();
            if (list.length) list[key === "Home" ? 0 : list.length - 1].focus();
        } else if (key === "Tab") {
            close(false);
            return;
        } else if ((key === "Enter" || key === " ") && i >= 0) {
            event.preventDefault();
            list[i].click();
        }
        event.stopImmediatePropagation();
    }, true);

    document.addEventListener("pointerdown", (event) => {
        if (!cur || menu.contains(event.target)) return;
        if (cur.anchor.contains(event.target)) return; // 交給按鈕的 click（再按一次收起）
        close(false);
    }, true);

    window.addEventListener("scroll", (event) => {
        // 剛打開時（捲到選中的項目）不算。
        if (cur && performance.now() - cur.at > 200 && !(event.target instanceof Node && menu.contains(event.target))) close(false);
    }, true);
    window.addEventListener("resize", () => close(false));
    document.addEventListener("close", (event) => {
        if (cur && (event.target.contains(menu) || event.target.contains(cur.anchor))) close(false);
    }, true);

    // ---------- 換掉內建下拉 ----------

    const enhanced = new WeakSet();
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");

    function labelOf(select) {
        const own = select.getAttribute("aria-label");
        if (own) return own;
        const label = select.labels && select.labels[0];
        if (!label) return select.title || "";
        const span = label.querySelector("span");
        return (span || label).textContent.trim();
    }

    function sync(select) {
        const button = select.hubSelectButton;
        if (!button) return;
        const option = select.options[select.selectedIndex];
        button.querySelector(".hub-select-text").textContent = option ? option.textContent : "";
        button.disabled = select.disabled;
    }

    function choose(select, index) {
        if (select.selectedIndex === index) return;
        indexDesc.set.call(select, index);
        sync(select);
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function openSelect(select) {
        // <optgroup> 變成分組標題；<option data-note="…" data-note-tone="warn|accent"> 在右邊加一段小字。
        const item = (o) => ({
            label: o.textContent,
            note: o.dataset.note,
            tone: o.dataset.noteTone,
            on: o.index === select.selectedIndex,
            disabled: o.disabled,
            run: () => choose(select, o.index)
        });
        const items = [];
        Array.from(select.children).forEach((child) => {
            if (child.tagName === "OPTGROUP") {
                if (child.label) items.push({ head: child.label });
                Array.from(child.children).forEach((o) => items.push(item(o)));
            } else if (child.tagName === "OPTION") {
                items.push(item(child));
            }
        });
        // 對齊外面的 <label>（例如膠囊外框），沒有就對齊按鈕。
        const box = select.closest("label") || select.hubSelectButton;
        open(select.hubSelectButton, items, { align: "start", width: "anchor", box, label: labelOf(select), dark: select.hasAttribute("data-hub-dark") });
    }

    function enhanceOne(select) {
        if (enhanced.has(select) || select.multiple) {
            sync(select);
            return;
        }
        enhanced.add(select);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "hub-select-btn";
        button.setAttribute("aria-haspopup", "menu");
        button.setAttribute("aria-expanded", "false");
        const label = labelOf(select);
        if (label) button.setAttribute("aria-label", label);
        if (select.id) button.dataset.for = select.id;
        button.innerHTML = `<span class="hub-select-text"></span>${CHEV}`;
        button.addEventListener("click", (event) => {
            event.preventDefault();
            openSelect(select);
        });
        select.classList.add("hub-select-native");
        select.tabIndex = -1;
        select.setAttribute("aria-hidden", "true");
        select.after(button);
        select.hubSelectButton = button;
        // 點外面的 <label>：瀏覽器會對 select 送 click，改成打開自己的選單。
        select.addEventListener("click", (event) => {
            event.preventDefault();
            if (!cur) openSelect(select);
        });
        // 程式直接改值、重畫選項、停用、表單重設時，按鈕文字跟著換。
        Object.defineProperty(select, "value", {
            configurable: true,
            get() {
                return valueDesc.get.call(this);
            },
            set(v) {
                valueDesc.set.call(this, v);
                sync(this);
            }
        });
        Object.defineProperty(select, "selectedIndex", {
            configurable: true,
            get() {
                return indexDesc.get.call(this);
            },
            set(v) {
                indexDesc.set.call(this, v);
                sync(this);
            }
        });
        new MutationObserver(() => sync(select)).observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "selected", "label"] });
        select.addEventListener("change", () => sync(select));
        if (select.form) select.form.addEventListener("reset", () => setTimeout(() => sync(select), 0));
        sync(select);
    }

    /** 把 select（或外框裡全部的 select[data-hub-select]）換成自己的下拉；已換過的只更新按鈕文字。 */
    function enhance(target) {
        const root = target || document;
        if (root instanceof HTMLSelectElement) enhanceOne(root);
        else root.querySelectorAll("select[data-hub-select]").forEach(enhanceOne);
    }

    function watch() {
        enhance(document);
        new MutationObserver((records) => {
            for (const r of records) {
                r.addedNodes.forEach((n) => {
                    if (n.nodeType !== 1) return;
                    if (n.matches("select[data-hub-select]")) enhanceOne(n);
                    else if (n.querySelector("select[data-hub-select]")) enhance(n);
                });
            }
        }).observe(document.documentElement, { childList: true, subtree: true });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
    else watch();

    window.ToolsHubMenu = { open, close: () => close(false), isOpen, enhance, sync };
})();
