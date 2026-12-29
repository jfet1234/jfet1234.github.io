/*
 * 工具中心共用「日期欄＋日曆」（規範見 docs/dev/DESIGN.md「下拉選單與日期欄」，決定見 D-105、D-106）。
 *
 * 用法（頁面載入 ../../assets/datefield.css 與 datefield.js）：欄位照下面寫，其他都自動接好。
 *
 *     <div class="hub-date-row">
 *         <input type="text" data-date inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="例：2026/11/26" aria-label="日期">
 *         <button type="button" class="hub-cal-button" data-cal-open aria-label="開啟日曆" aria-expanded="false"></button>
 *     </div>
 *
 * - 認得 2026/11/26、2026-11-26、2026.11.26、2026 11 26、20261126、2026年11月26日、11/26（今年）、全形數字，
 *   後面帶「（四）」也可以。看不懂的欄位加 .is-bad 標紅；離開欄位或按 Enter 時整理成 2026/11/26。
 * - 日曆鈕開關日曆：點標題一層層換成選月份、選年份，有「今天」「收起日曆」。日曆浮在欄位下方（放不下就放上方），
 *   點日曆以外的地方、Esc（焦點回日曆鈕）、對話框關閉時收起。Esc 不會傳到工具自己的快速鍵、也不會關掉對話框。
 * - 從日曆選的日期會寫進欄位，並送出 input 與 change 事件（工具照平常聽欄位的 input 就好）。
 * - 欄位上的選項：
 *     data-date-clear                      日曆下方多一個「清除」
 *     data-date-weekday                    欄位顯示成 2026/11/26（四）
 *     data-date-anchor=".date-time"        浮動日曆對齊這個外框（寬度跟著它），預設對齊 .hub-date-row、最寬 320px
 *     data-date-panel="#price-cal-panel"   日曆畫在這個元素裡（嵌在版面上），不浮動
 *     data-date-pinned="(min-width: 900px)" 搭配 data-date-panel：符合時日曆一直開著（不能收起）；打開表單時呼叫 sync()
 * - 程式介面 window.ToolsHubDate：
 *     parse(text) → "2026-11-26" 或 ""      format(iso, weekday) → "2026/11/26"     today() → 臺灣今天
 *     value(input) → 欄位的日期或 ""         set(input, iso) 填入欄位（不送事件）     isBad(input) 看不懂時標紅並回 true
 *     open(input)、close()、isOpen()、sync(input)
 * - 元件的 class 都用 hub-cal 開頭，不會和工具自己的樣式撞名；顏色用 --hub-cal-* 變數（見 datefield.css）。
 */
(function () {
    "use strict";

    const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
    const ICONS = {
        left: '<path d="m15 6-6 6 6 6"/>',
        right: '<path d="m9 6 6 6-6 6"/>',
        down: '<path d="m6 9 6 6 6-6"/>',
        calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'
    };
    const states = new WeakMap();
    const openPanels = new Set();
    const pinnedInputs = new Set();
    let floating = null;

    function svg(name) {
        return `<svg class="hub-cal-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
    }

    const pad2 = (n) => String(n).padStart(2, "0");

    function validIso(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
        if (!m) return false;
        const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
    }

    function today() {
        const parts = {};
        new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" })
            .formatToParts(new Date())
            .forEach((p) => {
                parts[p.type] = p.value;
            });
        return `${parts.year}-${parts.month}-${parts.day}`;
    }

    function parse(text) {
        const s = String(text || "")
            .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
            .replace(/[／－．]/g, "/")
            .replace(/　/g, " ")
            .replace(/（.*$|\(.*$/, "")
            .replace(/[年月]/g, "/")
            .replace(/日/g, "")
            .trim();
        let m = s.match(/^(\d{4})[/\-.\s]+(\d{1,2})[/\-.\s]+(\d{1,2})$/);
        if (!m) m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
        if (!m) {
            const short = s.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
            if (short) m = [s, today().slice(0, 4), short[1], short[2]];
        }
        if (!m) return "";
        const iso = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
        return validIso(iso) ? iso : "";
    }

    function format(iso, weekday) {
        if (!validIso(iso)) return "";
        const text = iso.replace(/-/g, "/");
        if (!weekday) return text;
        const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
        return `${text}（${WEEK[day]}）`;
    }

    // ---------- 欄位 ----------

    function isField(el) {
        return Boolean(el && el.matches && el.matches("input[data-date]"));
    }

    function rowOf(el) {
        return el.closest(".hub-date-row") || el.parentElement;
    }

    function inputOf(button) {
        return rowOf(button).querySelector("input[data-date]");
    }

    function buttonOf(input) {
        const row = rowOf(input);
        return row ? row.querySelector("[data-cal-open]") : null;
    }

    function showText(input, iso) {
        return format(iso, "dateWeekday" in input.dataset);
    }

    function value(input) {
        return parse(input.value);
    }

    function set(input, iso) {
        input.value = showText(input, iso);
        input.classList.remove("is-bad");
        const panel = panelOpenFor(input);
        if (panel && validIso(iso)) {
            Object.assign(states.get(panel), { view: "day", y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
            render(panel);
        } else if (panel) {
            render(panel);
        }
    }

    function isBad(input) {
        const bad = Boolean(input.value.trim()) && !parse(input.value);
        input.classList.toggle("is-bad", bad);
        return bad;
    }

    // 從日曆選的：寫進欄位，送出 input／change 讓工具照平常的方式接。
    function pick(input, iso) {
        input.value = showText(input, iso);
        input.classList.remove("is-bad");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function typed(input) {
        const iso = parse(input.value);
        input.classList.toggle("is-bad", Boolean(input.value.trim()) && !iso);
        const panel = panelOpenFor(input);
        if (iso && panel) {
            Object.assign(states.get(panel), { view: "day", y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
            render(panel);
            place(panel, false);
        }
    }

    // ---------- 日曆面板 ----------

    function pinnedNow(input) {
        const q = input.dataset.datePinned;
        return Boolean(q && input.dataset.datePanel && window.matchMedia(q).matches);
    }

    function panelFor(input) {
        const sel = input.dataset.datePanel;
        const panel = sel ? document.querySelector(sel) : floatPanel();
        if (!panel.classList.contains("hub-cal")) {
            panel.classList.add("hub-cal", "hub-cal-inline");
            panel.addEventListener("click", panelClick);
        }
        return panel;
    }

    function floatPanel() {
        if (!floating) {
            floating = document.createElement("div");
            floating.id = "hub-cal";
            floating.className = "hub-cal hub-cal-float";
            floating.setAttribute("role", "group");
            floating.setAttribute("aria-label", "日曆");
            floating.hidden = true;
            floating.addEventListener("click", panelClick);
        }
        return floating;
    }

    function panelOpenFor(input) {
        for (const p of openPanels) {
            const s = states.get(p);
            if (s && s.input === input) return p;
        }
        return null;
    }

    function setExpanded(input, on) {
        const b = input && buttonOf(input);
        if (b) b.setAttribute("aria-expanded", String(on));
    }

    function open(input, focusDay) {
        const panel = panelFor(input);
        openPanels.forEach((p) => {
            if (p !== panel && !isPinned(p)) hide(p);
        });
        const old = states.get(panel);
        if (old && old.input && old.input !== input) setExpanded(old.input, false);
        if (panel === floating) {
            // 放進同一個對話框（才會在最上層），位置用視窗座標，不會被對話框的捲動切掉。
            const host = input.closest("dialog") || document.body;
            if (panel.parentElement !== host) host.appendChild(panel);
        }
        const iso = parse(input.value) || today();
        const y = Number(iso.slice(0, 4));
        states.set(panel, { view: "day", y, m: Number(iso.slice(5, 7)) - 1, page: Math.floor(y / 12) * 12, input, side: "below" });
        panel.hidden = false;
        openPanels.add(panel);
        setExpanded(input, true);
        render(panel);
        place(panel, true);
        if (panel !== floating && !pinnedNow(input)) panel.scrollIntoView({ block: "nearest" });
        if (focusDay) {
            const day = panel.querySelector('[data-cal-day][aria-pressed="true"]') || panel.querySelector("[data-cal-day].hub-cal-today") || panel.querySelector("[data-cal-day]");
            if (day) day.focus();
        }
    }

    function hide(panel) {
        const s = states.get(panel);
        panel.hidden = true;
        openPanels.delete(panel);
        if (s && s.input) setExpanded(s.input, false);
        if (s) s.input = null;
    }

    function isPinned(panel) {
        const s = states.get(panel);
        return Boolean(s && s.input && s.input.isConnected && pinnedNow(s.input));
    }

    /** 收起日曆（一直開著的嵌入日曆不收）。 */
    function close() {
        Array.from(openPanels).forEach((p) => {
            if (!isPinned(p)) hide(p);
        });
    }

    function isOpen() {
        return Array.from(openPanels).some((p) => !isPinned(p));
    }

    function toggle(input, focusDay) {
        const panel = panelOpenFor(input);
        if (panel) {
            if (!pinnedNow(input)) hide(panel);
            return;
        }
        open(input, focusDay);
    }

    /** 打開表單或換尺寸時呼叫：符合 data-date-pinned 就一直開著，不符合就收起。 */
    function sync(input) {
        if (!input) return;
        if (input.dataset.datePinned) pinnedInputs.add(input);
        const panel = panelOpenFor(input);
        if (pinnedNow(input)) open(input);
        else if (panel) hide(panel);
    }

    function render(panel) {
        const s = states.get(panel);
        if (!s || !s.input) return;
        const picked = parse(s.input.value);
        const now = today();
        let title;
        let body;
        if (s.view === "year") {
            title = `${s.page} – ${s.page + 11}`;
            body = `<div class="hub-cal-grid hub-cal-big">${Array.from({ length: 12 }, (_, i) => s.page + i).map((y) => `<button type="button" data-cal-year="${y}" aria-pressed="${y === s.y}"${String(y) === now.slice(0, 4) ? ' class="hub-cal-today"' : ""}>${y}</button>`).join("")}</div>`;
        } else if (s.view === "month") {
            title = `${s.y} 年`;
            body = `<div class="hub-cal-grid hub-cal-big">${Array.from({ length: 12 }, (_, i) => i).map((m) => {
                const ym = `${s.y}-${pad2(m + 1)}`;
                return `<button type="button" data-cal-month="${m}" aria-pressed="${picked.slice(0, 7) === ym}"${ym === now.slice(0, 7) ? ' class="hub-cal-today"' : ""}>${m + 1} 月</button>`;
            }).join("")}</div>`;
        } else {
            title = `${s.y} 年 ${s.m + 1} 月`;
            const start = new Date(Date.UTC(s.y, s.m, 1)).getUTCDay();
            const cells = [];
            for (let i = 0; i < 42; i += 1) {
                const d = new Date(Date.UTC(s.y, s.m, 1 - start + i));
                const iso = d.toISOString().slice(0, 10);
                const out = d.getUTCMonth() !== s.m;
                const cls = [out ? "hub-cal-out" : "", iso === now ? "hub-cal-today" : ""].filter(Boolean).join(" ");
                cells.push({ out, html: `<button type="button" data-cal-day="${iso}" aria-pressed="${iso === picked}"${cls ? ` class="${cls}"` : ""} aria-label="${format(iso, true)}">${d.getUTCDate()}</button>` });
            }
            // 最後一排整排都是下個月就不畫。
            const rows = cells.slice(35).every((c) => c.out) ? cells.slice(0, 35) : cells;
            body = `<div class="hub-cal-week" aria-hidden="true">${WEEK.map((w) => `<span>${w}</span>`).join("")}</div><div class="hub-cal-grid hub-cal-days">${rows.map((c) => c.html).join("")}</div>`;
        }
        const up = s.view === "year" ? "選年份" : `換成選${s.view === "day" ? "月份" : "年份"}`;
        const pinned = pinnedNow(s.input);
        panel.innerHTML = `
            <div class="hub-cal-head">
                <button type="button" class="hub-cal-nav" data-cal-step="-1" aria-label="上一頁">${svg("left")}</button>
                <button type="button" class="hub-cal-title" data-cal-up aria-label="${up}">${title}${s.view === "year" ? "" : svg("down")}</button>
                <button type="button" class="hub-cal-nav" data-cal-step="1" aria-label="下一頁">${svg("right")}</button>
            </div>
            ${body}
            <div class="hub-cal-foot">
                <button type="button" class="hub-cal-link" data-cal-today>今天</button>
                ${"dateClear" in s.input.dataset ? '<button type="button" class="hub-cal-link hub-cal-quiet" data-cal-clear>清除</button>' : ""}
                ${pinned ? "" : '<button type="button" class="hub-cal-link hub-cal-quiet hub-cal-end" data-cal-close>收起日曆</button>'}
            </div>`;
    }

    // 浮動日曆用 fixed：打開時決定放欄位下面或上面，之後換成選月份、選年份（高度不同）也固定貼著那一邊。
    function place(panel, decide) {
        if (panel !== floating || panel.hidden) return;
        const s = states.get(panel);
        if (!s || !s.input || !s.input.isConnected) {
            hide(panel);
            return;
        }
        const row = rowOf(s.input).getBoundingClientRect();
        const anchorSel = s.input.dataset.dateAnchor;
        const anchor = anchorSel && s.input.closest(anchorSel);
        const box = anchor ? anchor.getBoundingClientRect() : row;
        const gap = 6;
        const margin = 8;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const width = Math.min(anchor ? box.width : 320, vw - margin * 2);
        panel.style.width = `${width}px`;
        panel.style.left = `${Math.max(margin, Math.min(box.left, vw - width - margin))}px`;
        const h = panel.offsetHeight;
        if (decide) s.side = row.bottom + gap + h <= vh - margin || row.top - gap - h < margin ? "below" : "above";
        if (s.side === "below") {
            panel.style.bottom = "auto";
            panel.style.top = `${Math.max(margin, Math.min(row.bottom + gap, vh - margin - h))}px`;
        } else {
            panel.style.top = "auto";
            panel.style.bottom = `${Math.max(margin, vh - (row.top - gap))}px`;
        }
    }

    function panelClick(event) {
        const panel = event.currentTarget;
        const s = states.get(panel);
        const b = event.target.closest("button");
        event.stopPropagation();
        if (!b || !s || !s.input) return;
        const input = s.input;
        const done = () => {
            if (pinnedNow(input)) render(panel);
            else hide(panel);
        };
        if (b.dataset.calStep) {
            const step = Number(b.dataset.calStep);
            if (s.view === "year") s.page += step * 12;
            else if (s.view === "month") s.y += step;
            else {
                s.m += step;
                if (s.m < 0) {
                    s.m = 11;
                    s.y -= 1;
                } else if (s.m > 11) {
                    s.m = 0;
                    s.y += 1;
                }
            }
        } else if ("calUp" in b.dataset) {
            if (s.view === "day") s.view = "month";
            else if (s.view === "month") {
                s.view = "year";
                s.page = Math.floor(s.y / 12) * 12;
            }
        } else if (b.dataset.calYear) {
            s.y = Number(b.dataset.calYear);
            s.view = "month";
        } else if (b.dataset.calMonth) {
            s.m = Number(b.dataset.calMonth);
            s.view = "day";
        } else if (b.dataset.calDay) {
            pick(input, b.dataset.calDay);
            done();
            return;
        } else if ("calToday" in b.dataset) {
            pick(input, today());
            done();
            return;
        } else if ("calClear" in b.dataset) {
            pick(input, "");
            done();
            return;
        } else if ("calClose" in b.dataset) {
            hide(panel);
            return;
        }
        // 換頁後焦點留在同一顆按鈕（用鍵盤時不會跳走）。
        const keep = b.dataset.calStep ? `[data-cal-step="${b.dataset.calStep}"]` : "[data-cal-up]";
        render(panel);
        place(panel, false);
        const again = panel.querySelector(keep);
        if (again && document.activeElement !== again && event.detail === 0) again.focus();
    }

    function placeAll() {
        openPanels.forEach((p) => place(p, false));
    }

    // ---------- 全頁事件（載入時接一次） ----------

    document.addEventListener("click", (event) => {
        const b = event.target.closest && event.target.closest("[data-cal-open]");
        if (!b) return;
        const input = inputOf(b);
        if (input) toggle(input, event.detail === 0);
    });

    document.addEventListener("input", (event) => {
        if (isField(event.target)) typed(event.target);
    });

    document.addEventListener("focusout", (event) => {
        if (!isField(event.target)) return;
        const iso = parse(event.target.value);
        const text = showText(event.target, iso);
        if (iso && event.target.value !== text) event.target.value = text;
    });

    document.addEventListener("pointerdown", (event) => {
        if (!openPanels.size) return;
        const t = event.target;
        openPanels.forEach((p) => {
            const s = states.get(p);
            if (isPinned(p) || p.contains(t)) return;
            if (s && s.input && (t === s.input || rowOf(s.input).contains(t))) return;
            hide(p);
        });
    });

    // 用 window 的捕獲階段：比工具自己的快速鍵先收到，Esc 只收日曆、不關對話框。
    window.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && isOpen()) {
            const p = Array.from(openPanels).find((x) => !isPinned(x));
            const s = states.get(p);
            const button = s && s.input && buttonOf(s.input);
            event.preventDefault();
            event.stopImmediatePropagation();
            hide(p);
            if (button) button.focus();
            return;
        }
        if (event.key === "Enter" && isField(event.target) && !event.isComposing) {
            event.preventDefault();
            event.target.blur();
        }
    }, true);

    // 對話框關閉時收起裡面的日曆（close 事件不冒泡，用捕獲接）。
    document.addEventListener("close", (event) => {
        openPanels.forEach((p) => {
            const s = states.get(p);
            if (event.target.contains(p) || (s && s.input && event.target.contains(s.input))) hide(p);
        });
    }, true);

    window.addEventListener("resize", () => {
        pinnedInputs.forEach((input) => {
            if (!input.isConnected) pinnedInputs.delete(input);
            else if (input.closest("dialog:not([open])")) return;
            else sync(input);
        });
        placeAll();
    });
    document.addEventListener("scroll", placeAll, true);

    // 空的日曆鈕補上圖示。
    function fillButtons(root) {
        (root || document).querySelectorAll("[data-cal-open].hub-cal-button:empty").forEach((b) => {
            b.innerHTML = svg("calendar");
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => fillButtons());
    else fillButtons();

    window.ToolsHubDate = { parse, format, today, value, set, isBad, open, close, isOpen, sync, fillButtons };
})();
