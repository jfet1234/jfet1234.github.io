/*
 * 房貸試算畫面：左側輸入欄＋四個分頁（比較總覽、購屋現金、攤還明細、提前還款）＋編輯方案抽屜。
 * 計算全部在 core.js；這裡只管狀態、儲存與畫面。
 */
(function () {
    "use strict";

    const Core = window.HouseLoanCore;
    const STORAGE_KEY = "house_loan_v1";
    const UI_KEY = "house_loan_ui_v1";
    const LETTERS = ["A", "B", "C", "D"];
    const SVG_NS = "http://www.w3.org/2000/svg";

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const fmt = Core.formatInt;
    const wan = Core.formatWan;

    let state = load();
    let ui = loadUi();
    let drawer = null; // { mode: "edit"｜"new", draft }

    // ---- 儲存 ----

    function load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return Core.normalizeState(raw ? JSON.parse(raw) : null);
        } catch (error) {
            return Core.defaultState();
        }
    }

    function loadUi() {
        const fallback = { tab: "overview", scheduleMode: "month" };
        try {
            const raw = JSON.parse(localStorage.getItem(UI_KEY) || "{}");
            return {
                tab: ["overview", "cash", "schedule", "prepay"].includes(raw.tab) ? raw.tab : fallback.tab,
                scheduleMode: raw.scheduleMode === "year" ? "year" : "month"
            };
        } catch (error) {
            return fallback;
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (error) {
            // 無痕模式或空間不足：照常計算，只是不保存。
        }
    }

    function saveUi() {
        try {
            localStorage.setItem(UI_KEY, JSON.stringify(ui));
        } catch (error) {
            // 同上
        }
    }

    function commit() {
        save();
        render();
    }

    // ---- 小工具 ----

    function el(tag, attrs = {}, children = []) {
        const node = document.createElement(tag);
        Object.entries(attrs).forEach(([key, value]) => {
            if (value === null || value === undefined || value === false) {
                return;
            }
            if (key === "text") {
                node.textContent = value;
            } else if (key === "class") {
                node.className = value;
            } else if (key.startsWith("on")) {
                node.addEventListener(key.slice(2), value);
            } else {
                node.setAttribute(key, value === true ? "" : value);
            }
        });
        (Array.isArray(children) ? children : [children]).forEach((child) => {
            if (child !== null && child !== undefined && child !== false) {
                node.append(child);
            }
        });
        return node;
    }

    function svg(tag, attrs = {}) {
        const node = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
        return node;
    }

    function toast(message) {
        const node = $("#toast");
        node.textContent = message;
        node.hidden = false;
        clearTimeout(toast.timer);
        toast.timer = setTimeout(() => {
            node.hidden = true;
        }, 2400);
    }

    function planIndex(id) {
        return Math.max(0, state.plans.findIndex((plan) => plan.id === id));
    }

    function planTitle(plan, index = planIndex(plan.id)) {
        return `方案 ${LETTERS[index]}｜${plan.name}`;
    }

    function planColor(index) {
        return `var(--hub-loan-plan-${index + 1})`;
    }

    function selectedPlan() {
        return state.plans[planIndex(state.selected)];
    }

    function loansSummary(plan) {
        return plan.loans.map((loan) => `${loan.name} ${wan(loan.amount)} 萬`).join("＋");
    }

    function money(value) {
        return `${fmt(value)} 元`;
    }

    function download(name, content, type) {
        const blob = new Blob([content], { type });
        const link = el("a", { href: URL.createObjectURL(blob), download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    function today() {
        const now = new Date();
        const pad = (value) => String(value).padStart(2, "0");
        return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    }

    // ---- 計算快取（每次 render 重算一次） ----

    let calc = null;

    function compute() {
        const { summaries, badges } = Core.compare(state.plans);
        const selected = summaries[planIndex(state.selected)];
        const cash = Core.cashNeeded(state.house, state.costs, selected);
        calc = { summaries, badges, selected, cash };
    }

    // ---- 左側輸入欄 ----

    const houseFields = ["name", "totalPrice", "parkingPrice", "area", "mgmtPerPing", "houseValue", "landValue", "loanRatio"];

    function fillHouseForm() {
        const form = $("#house-form");
        houseFields.forEach((field) => {
            form.elements[field].value = state.house[field];
        });
        form.elements.loanRatioRange.value = state.house.loanRatio;
        syncValueFields();
    }

    // 「不知道」：輸入框改成灰色虛線、顯示粗估值且不能改；取消勾選就回到自己填的數字。
    function syncValueFields() {
        const form = $("#house-form");
        const values = Core.taxValues(state.house);
        [["houseValue", "houseValueUnknown", values.houseValue, "（總價 − 車位）× 12%"], ["landValue", "landValueUnknown", values.landValue, "總價 × 15%"]].forEach(([field, flag, estimate, basis]) => {
            const unknown = state.house[flag];
            const input = form.elements[field];
            form.elements[flag].checked = unknown;
            input.disabled = unknown;
            input.closest(".value-field").classList.toggle("is-estimated", unknown);
            input.title = unknown ? `粗估 ${wan(estimate)} 萬＝${basis}，只當量級參考` : "";
            if (unknown) {
                input.value = estimate;
            } else if (document.activeElement !== input) {
                input.value = state.house[field];
            }
        });
    }

    function fillCashForm() {
        const form = $("#cash-form");
        ["emergencyMonths", "renovation", "prepaidMgmtMonths"].forEach((field) => {
            form.elements[field].value = state.costs[field];
        });
        form.elements.houseTaxRate.value = String(state.costs.houseTaxRate);
    }

    function renderSide() {
        syncValueFields();
        const plan = selectedPlan();
        const index = planIndex(plan.id);
        $("#selected-pill").textContent = `目前選取：方案 ${LETTERS[index]}`;
        const ratioAmount = Core.loanRatioAmount(state.house);
        $("#ratio-out").innerHTML = "";
        $("#ratio-out").append(
            el("span", {}, [el("small", { text: "貸款總額" }), el("strong", { text: `${wan(ratioAmount)} 萬` })]),
            el("span", {}, [el("small", { text: "自備款" }), el("strong", { text: `${wan(state.house.totalPrice - ratioAmount)} 萬` })])
        );
        const planAmount = Core.loanTotal(plan);
        const warn = $("#ratio-warn");
        warn.hidden = Math.abs(planAmount - ratioAmount) < 0.5;
        warn.textContent = `方案 ${LETTERS[index]} 的貸款合計是 ${wan(planAmount)} 萬，和成數算出的不同；自備款以方案為準。`;

        const list = $("#plan-list");
        list.innerHTML = "";
        state.plans.forEach((item, i) => {
            const active = item.id === state.selected;
            list.append(el("li", { class: active ? "plan-item active" : "plan-item" }, [
                el("button", {
                    type: "button",
                    class: "plan-select",
                    "aria-pressed": active ? "true" : "false",
                    onclick: () => selectPlan(item.id)
                }, [
                    el("span", { class: "dot", style: `background:${planColor(i)}` }),
                    el("span", { class: "plan-text" }, [
                        el("strong", { text: planTitle(item, i) }),
                        el("small", { text: loansSummary(item) })
                    ])
                ]),
                el("button", {
                    type: "button",
                    class: "icon-button plan-edit",
                    "aria-label": `編輯方案 ${LETTERS[i]}`,
                    title: "編輯",
                    onclick: () => openDrawer("edit", item.id),
                    text: "✎"
                })
            ]));
        });
        $("#plan-count").textContent = `共 ${state.plans.length} 個方案`;
        $("#add-plan").hidden = state.plans.length >= Core.MAX_PLANS;
    }

    function selectPlan(id) {
        state.selected = id;
        commit();
    }

    // ---- 比較總覽 ----

    function renderTiles() {
        const sel = calc.selected;
        const index = planIndex(state.selected);
        const tiles = [
            { label: "首月月付", value: sel.firstPayment, sub: `方案 ${LETTERS[index]}`, tone: 1 },
            { label: "總利息", value: sel.totalInterest, sub: `${sel.periods} 期`, tone: 2 },
            { label: "交屋前現金", value: calc.cash.total, sub: "含裝潢與預備金", tone: 3, tab: "cash" },
            { label: "每月總支出", value: calc.cash.monthly.total, sub: "房貸＋持有成本", tone: 4, tab: "cash" }
        ];
        const box = $("#tiles");
        box.innerHTML = "";
        tiles.forEach((tile) => {
            const body = [
                el("span", { class: "tile-label", text: tile.label }),
                el("strong", { class: `tile-value tile-${tile.tone}`, text: money(tile.value) }),
                el("small", { class: "tile-sub", text: tile.sub })
            ];
            box.append(tile.tab
                ? el("button", { type: "button", class: "tile card", onclick: () => setTab(tile.tab), title: "看明細" }, body)
                : el("div", { class: "tile card" }, body));
        });
    }

    function renderCompare() {
        const table = $("#compare");
        table.innerHTML = "";
        const head = el("tr", {}, [el("th", { scope: "col", class: "row-label" }, el("span", { class: "sr-only", text: "項目" }))]);
        calc.summaries.forEach((summary, i) => {
            const plan = state.plans[i];
            const badges = [];
            if (calc.badges.lowestFirst === plan.id) {
                badges.push(el("span", { class: "badge badge-first", text: "首月最低" }));
            }
            if (calc.badges.leastInterest === plan.id) {
                badges.push(el("span", { class: "badge badge-interest", text: "最省利息" }));
            }
            head.append(el("th", { scope: "col", class: plan.id === state.selected ? "selected" : "" }, [
                el("button", { type: "button", class: "col-select", onclick: () => selectPlan(plan.id), title: "選這個方案" }, [
                    el("span", { class: "col-title" }, [
                        el("span", { class: "dot", style: `background:${planColor(i)}` }),
                        el("strong", { text: `方案 ${LETTERS[i]}` }),
                        ...badges
                    ]),
                    el("span", { class: "col-name", text: plan.name }),
                    el("small", { class: "col-loans", text: loansSummary(plan) })
                ])
            ]));
        });
        table.append(el("thead", {}, head));
        const rows = [
            ["首月月付", (s) => money(s.firstPayment)],
            ["寬限期後月付", (s) => (s.afterGracePayment === null ? "—" : `${money(s.afterGracePayment)}（第 ${s.afterGracePeriod} 期起）`)],
            ["最後月付", (s) => money(s.lastPayment)],
            ["總利息", (s) => money(s.totalInterest), true],
            ["總還款", (s) => money(s.totalPaid), true]
        ];
        const body = el("tbody");
        rows.forEach(([label, getter, strong]) => {
            const tr = el("tr", {}, [el("th", { scope: "row", class: "row-label", text: label })]);
            calc.summaries.forEach((summary, i) => {
                tr.append(el("td", { class: [strong ? "strong" : "", state.plans[i].id === state.selected ? "selected" : ""].join(" ").trim(), text: getter(summary) }));
            });
            body.append(tr);
        });
        table.append(body);

        // 手機版：每個方案一張卡（桌機隱藏）。
        const cards = $("#compare-cards");
        cards.innerHTML = "";
        calc.summaries.forEach((summary, i) => {
            const plan = state.plans[i];
            const badges = [];
            if (calc.badges.lowestFirst === plan.id) {
                badges.push(el("span", { class: "badge badge-first", text: "首月最低" }));
            }
            if (calc.badges.leastInterest === plan.id) {
                badges.push(el("span", { class: "badge badge-interest", text: "最省利息" }));
            }
            cards.append(el("button", { type: "button", class: plan.id === state.selected ? "compare-mini selected" : "compare-mini", onclick: () => selectPlan(plan.id) }, [
                el("span", { class: "col-title" }, [el("span", { class: "dot", style: `background:${planColor(i)}` }), el("strong", { text: planTitle(plan, i) }), ...badges]),
                el("dl", {}, rows.flatMap(([label, getter]) => [el("dt", { text: label }), el("dd", { text: getter(summary) })]))
            ]));
        });
    }

    function renderLegend(box, items) {
        box.innerHTML = "";
        items.forEach((item) => {
            box.append(el("span", { class: "legend-item" }, [
                el("span", { class: "dot", style: `background:${item.color}` }),
                el("span", { text: item.name })
            ]));
        });
    }

    function paymentSeries() {
        return calc.summaries.map((summary, i) => ({
            name: `方案 ${LETTERS[i]}`,
            color: planColor(i),
            values: summary.rows.map((row) => row.payment),
            width: state.plans[i].id === state.selected ? 3 : 2
        }));
    }

    function renderOverviewChart() {
        const series = paymentSeries();
        renderLegend($("#legend"), series);
        const events = [];
        calc.summaries.forEach((summary, i) => {
            summary.events.forEach((event) => {
                events.push({ period: event.period, label: `${LETTERS[i]}：${event.label}`, color: planColor(i) });
            });
        });
        lineChart($("#chart"), { series, events, unit: "元" });
    }

    // ---- 折線圖（SVG，月資料畫成階梯線） ----

    function niceStep(range, target) {
        const raw = range / Math.max(1, target);
        const power = Math.pow(10, Math.floor(Math.log10(raw)));
        const steps = [1, 2, 2.5, 5, 10];
        return steps.map((step) => step * power).find((step) => step >= raw) || power * 10;
    }

    function axisLabel(value) {
        if (Math.abs(value) >= 10000) {
            return `${Core.formatWan(value / 10000)} 萬`;
        }
        return fmt(value);
    }

    function lineChart(container, { series, events = [], unit, minZero = false, eventStyle = "dashed" }) {
        container.innerHTML = "";
        const width = Math.max(260, container.clientWidth);
        const height = Math.max(160, container.clientHeight || 220);
        const periods = Math.max(1, ...series.map((item) => item.values.length));
        const years = Math.max(1, Math.ceil(periods / 12));
        const all = series.flatMap((item) => item.values);
        if (!all.length) {
            container.append(el("p", { class: "muted empty", text: "沒有資料" }));
            return;
        }
        let min = minZero ? 0 : Math.min(...all);
        let max = Math.max(...all);
        if (max === min) {
            max += Math.max(1, Math.abs(max) * 0.1);
            min = minZero ? 0 : min - Math.max(1, Math.abs(min) * 0.1);
        }
        const step = niceStep(max - min, 5);
        min = Math.floor(min / step) * step;
        min = Math.max(0, min);
        max = Math.ceil(max / step) * step;
        const eventBand = events.length ? 22 : 6;
        const pad = { left: 58, right: 14, top: eventBand + 6, bottom: 24 };
        const plotW = width - pad.left - pad.right;
        const plotH = height - pad.top - pad.bottom;
        const xOf = (period) => pad.left + (period / (years * 12)) * plotW;
        const yOf = (value) => pad.top + plotH - ((value - min) / (max - min)) * plotH;

        const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", "aria-label": "走勢圖" });
        for (let value = min; value <= max + step / 2; value += step) {
            const y = yOf(value);
            root.append(svg("line", { x1: pad.left, x2: width - pad.right, y1: y, y2: y, class: "grid" }));
            const text = svg("text", { x: pad.left - 8, y: y + 4, class: "axis", "text-anchor": "end" });
            text.textContent = axisLabel(value);
            root.append(text);
        }
        const xStep = years > 20 ? 10 : years > 10 ? 5 : years > 4 ? 2 : 1;
        for (let year = 0; year <= years; year += xStep) {
            const x = xOf(year * 12);
            root.append(svg("line", { x1: x, x2: x, y1: pad.top, y2: pad.top + plotH, class: "grid" }));
            const text = svg("text", { x, y: height - 6, class: "axis", "text-anchor": year === 0 ? "start" : year >= years ? "end" : "middle" });
            text.textContent = `${year} 年`;
            root.append(text);
        }

        // 轉折標記：虛線＋上方標籤帶（標籤放在繪圖區外，不會被線穿過）。
        const placed = [];
        events.forEach((event) => {
            const x = xOf(event.period);
            root.append(svg("line", { x1: x, x2: x, y1: pad.top, y2: pad.top + plotH, class: `event-line ${eventStyle}`, style: `stroke:${event.color}` }));
            const label = svg("text", { y: 14, class: "event-label", style: `fill:${event.color}` });
            label.textContent = event.label;
            const estimate = event.label.length * 12 + 8;
            let anchorX = Math.min(Math.max(x, pad.left + estimate / 2), width - pad.right - estimate / 2);
            if (placed.some((item) => Math.abs(item - anchorX) < estimate)) {
                return;
            }
            placed.push(anchorX);
            label.setAttribute("x", anchorX);
            label.setAttribute("text-anchor", "middle");
            root.append(label);
        });

        series.forEach((item) => {
            if (!item.values.length) {
                return;
            }
            const points = [];
            let last = null;
            item.values.forEach((value, i) => {
                const y = yOf(value);
                if (last === null || Math.abs(last - y) > 0.25) {
                    if (last !== null) {
                        points.push(`${xOf(i).toFixed(1)},${last.toFixed(1)}`);
                    }
                    points.push(`${xOf(i).toFixed(1)},${y.toFixed(1)}`);
                    last = y;
                }
            });
            points.push(`${xOf(item.values.length).toFixed(1)},${last.toFixed(1)}`);
            root.append(svg("polyline", { points: points.join(" "), class: "series", style: `stroke:${item.color};stroke-width:${item.width || 2}` }));
        });

        // 滑過：顯示該期各線的值。
        const cursor = svg("line", { y1: pad.top, y2: pad.top + plotH, class: "cursor", visibility: "hidden" });
        root.append(cursor);
        const hit = svg("rect", { x: pad.left, y: pad.top, width: plotW, height: plotH, class: "hit" });
        root.append(hit);
        const tip = el("div", { class: "chart-tip", hidden: true });
        const move = (event) => {
            const box = root.getBoundingClientRect();
            const scale = width / box.width;
            const x = (event.clientX - box.left) * scale;
            const period = Math.min(periods, Math.max(1, Math.floor(((x - pad.left) / plotW) * years * 12) + 1));
            cursor.setAttribute("x1", xOf(period - 0.5));
            cursor.setAttribute("x2", xOf(period - 0.5));
            cursor.setAttribute("visibility", "visible");
            tip.innerHTML = "";
            tip.append(el("strong", { text: `第 ${period} 期（第 ${Math.ceil(period / 12)} 年）` }));
            series.forEach((item) => {
                const value = item.values[period - 1];
                tip.append(el("span", {}, [
                    el("span", { class: "dot", style: `background:${item.color}` }),
                    `${item.name}　${value === undefined ? "已還清" : `${fmt(value)} ${unit}`}`
                ]));
            });
            tip.hidden = false;
            const left = (xOf(period) / scale);
            tip.style.left = `${Math.min(box.width - 190, left + 12)}px`;
            tip.style.top = `${pad.top / scale + 4}px`;
        };
        hit.addEventListener("pointermove", move);
        hit.addEventListener("pointerleave", () => {
            tip.hidden = true;
            cursor.setAttribute("visibility", "hidden");
        });
        container.append(root, tip);
    }

    // ---- 購屋現金 ----

    function renderCash() {
        const plan = selectedPlan();
        const index = planIndex(plan.id);
        const cash = calc.cash;
        const total = state.house.totalPrice;
        $("#split-total").textContent = `${wan(total)} 萬`;
        const parts = [{ name: "自備", amount: Math.max(0, total - Core.loanTotal(plan)), color: "var(--hub-loan-split-down)" }];
        plan.loans.forEach((loan, i) => parts.push({ name: loan.name, amount: loan.amount, color: `var(--hub-loan-split-${i + 1})` }));
        const sum = Math.max(total, parts.reduce((acc, item) => acc + item.amount, 0)) || 1;
        const bar = $("#split-bar");
        const labels = $("#split-labels");
        bar.innerHTML = "";
        labels.innerHTML = "";
        parts.forEach((part) => {
            const pct = (part.amount / sum) * 100;
            bar.append(el("span", { style: `width:${pct}%;background:${part.color}`, title: `${part.name} ${wan(part.amount)} 萬` }));
            labels.append(el("span", { class: "legend-item" }, [
                el("span", { class: "dot", style: `background:${part.color}` }),
                el("span", { text: `${part.name} ${wan(part.amount)} 萬（${(Math.round(pct * 10) / 10).toLocaleString("en-US")}%）` })
            ]));
        });
        if (state.house.parkingPrice > 0) {
            labels.append(el("span", { class: "muted", text: `含車位 ${wan(state.house.parkingPrice)} 萬` }));
        }

        $("#cash-plan").textContent = `方案 ${LETTERS[index]}`;
        const receipt = $("#receipt");
        receipt.innerHTML = "";
        const group = (title) => receipt.append(el("h3", { class: "receipt-group", text: title }));
        group("自備款");
        receipt.append(line({ name: "自備款", amount: cash.downPayment, note: "總價 − 方案貸款合計" }));
        group("稅費");
        cash.fees.forEach((fee) => receipt.append(line(fee, { editable: true })));
        cash.custom.forEach((item) => receipt.append(customLine(item)));
        receipt.append(el("div", { class: "receipt-line subtotal" }, [el("span", { text: "稅費小計" }), el("strong", { text: money(cash.feeTotal) })]));
        group("裝潢與預備金");
        receipt.append(line({ name: "裝潢", amount: cash.renovation, note: "在右下「資金設定」改" }));
        receipt.append(line({ name: `緊急預備金（${cash.emergencyMonths} 個月）`, amount: cash.emergency, note: "每月總支出 × 月數" }));
        $("#cash-total").textContent = money(cash.total);

        $("#monthly-total").textContent = money(cash.monthly.total);
        const grid = $("#monthly-grid");
        grid.innerHTML = "";
        cash.monthly.items.forEach((item) => grid.append(monthlyItem(item)));
        const values = cash.monthly.values;
        const unknown = [values.houseEstimated ? "房屋評定現值" : "", values.landEstimated ? "土地公告現值" : ""].filter(Boolean);
        $("#tax-note").textContent = [
            unknown.length ? "「估計」是用粗估現值算的，拿到實際金額後按 ✎ 改。" : "",
            `房屋稅用 ${cash.monthly.houseTaxRate}%（單一自住且現值在門檻內才是 1%）；地價稅實際用公告地價，通常比這裡低。`
        ].join("");
    }

    function monthlyItem(item) {
        const amountNode = el("strong", { text: money(item.amount) });
        const node = el("div", { class: item.edited ? "monthly-item edited" : "monthly-item", title: item.note }, [
            el("span", { class: "monthly-name" }, [
                item.name,
                item.edited ? el("small", { class: "edited-tag", text: "已改" }) : null,
                item.estimated ? el("span", { class: "est-tag", text: "估計" }) : null
            ]),
            amountNode
        ]);
        if (item.editable) {
            const save = (value) => {
                state.costs.monthlyOverrides = state.costs.monthlyOverrides || {};
                if (value === null || value === item.auto) {
                    delete state.costs.monthlyOverrides[item.id];
                } else {
                    state.costs.monthlyOverrides[item.id] = value;
                }
                commit();
            };
            node.append(el("span", { class: "monthly-tools" }, [
                el("button", { type: "button", class: "icon-button", "aria-label": `修改每月${item.name}`, title: "改成實際金額（每月）", text: "✎", onclick: () => editInline(amountNode, item, save) }),
                item.edited ? el("button", { type: "button", class: "icon-button", "aria-label": `每月${item.name}改回自動計算`, title: `改回自動計算（${fmt(item.auto)} 元）`, text: "↺", onclick: () => save(null) }) : null
            ]));
        }
        return node;
    }

    // 金額原地改：Enter 或離開欄位套用、Esc 取消。
    function editInline(amountNode, item, apply) {
        const input = el("input", { type: "number", min: "0", step: "1", value: String(item.amount), class: "amount-input", "aria-label": `${item.name}金額（元）` });
        amountNode.replaceWith(input);
        input.focus();
        input.select();
        let done = false;
        const finish = (ok) => {
            if (done) {
                return;
            }
            done = true;
            const value = Number(input.value);
            if (ok && input.value !== "" && Number.isFinite(value) && value >= 0) {
                apply(Math.round(value));
            } else {
                render();
            }
        };
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                finish(true);
            } else if (event.key === "Escape") {
                finish(false);
            }
        });
        input.addEventListener("blur", () => finish(true));
    }

    function line(item, { editable = false } = {}) {
        const amountNode = el("strong", { text: money(item.amount) });
        const row = el("div", { class: item.edited ? "receipt-line edited" : "receipt-line", title: item.note || "" }, [
            el("span", { class: "receipt-name" }, [
                item.name,
                item.edited ? el("small", { text: "已改" }) : null,
                item.estimated ? el("span", { class: "est-tag", title: "用粗估的現值算，問建商或代書拿到實際金額後按 ✎ 改掉", text: "估計" }) : null
            ]),
            amountNode
        ]);
        if (editable) {
            const tools = el("span", { class: "receipt-tools" }, [
                el("button", { type: "button", class: "icon-button", "aria-label": `修改${item.name}`, title: "修改金額", text: "✎", onclick: () => editAmount(row, amountNode, item) }),
                item.edited
                    ? el("button", {
                        type: "button",
                        class: "icon-button",
                        "aria-label": `${item.name}改回自動計算`,
                        title: `改回自動計算（${fmt(item.auto)} 元）`,
                        text: "↺",
                        onclick: () => {
                            delete state.costs.overrides[item.id];
                            commit();
                        }
                    })
                    : null
            ]);
            row.append(tools);
        } else {
            row.append(el("span", { class: "receipt-tools" }));
        }
        return row;
    }

    function editAmount(row, amountNode, item) {
        const input = el("input", { type: "number", min: "0", step: "1", value: String(item.amount), class: "amount-input", "aria-label": `${item.name}金額（元）` });
        amountNode.replaceWith(input);
        input.focus();
        input.select();
        let done = false;
        const finish = (apply) => {
            if (done) {
                return;
            }
            done = true;
            const value = Number(input.value);
            if (apply && input.value !== "" && Number.isFinite(value) && value >= 0) {
                if (Math.round(value) === item.auto) {
                    delete state.costs.overrides[item.id];
                } else {
                    state.costs.overrides[item.id] = Math.round(value);
                }
            }
            commit();
        };
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                finish(true);
            } else if (event.key === "Escape") {
                finish(false);
            }
        });
        input.addEventListener("blur", () => finish(true));
    }

    function customLine(item) {
        const update = (field, value) => {
            const target = state.costs.custom.find((entry) => entry.id === item.id);
            if (target) {
                target[field] = value;
                save();
            }
        };
        return el("div", { class: "receipt-line custom" }, [
            el("input", { type: "text", value: item.name, maxlength: "20", "aria-label": "自訂項目名稱", oninput: (event) => update("name", event.target.value) }),
            el("input", {
                type: "number",
                min: "0",
                step: "1",
                value: String(item.amount),
                class: "amount-input",
                "aria-label": "自訂項目金額（元）",
                onchange: (event) => {
                    update("amount", Math.max(0, Number(event.target.value) || 0));
                    render();
                }
            }),
            el("span", { class: "receipt-tools" }, el("button", {
                type: "button",
                class: "icon-button",
                "aria-label": `刪除${item.name}`,
                title: "刪除",
                text: "✕",
                onclick: () => {
                    state.costs.custom = state.costs.custom.filter((entry) => entry.id !== item.id);
                    commit();
                }
            }))
        ]);
    }

    // ---- 攤還明細 ----

    function renderSchedule() {
        const plansBox = $("#schedule-plans");
        plansBox.innerHTML = "";
        state.plans.forEach((plan, i) => {
            plansBox.append(el("button", {
                type: "button",
                "aria-pressed": plan.id === state.selected ? "true" : "false",
                onclick: () => selectPlan(plan.id),
                text: `方案 ${LETTERS[i]}`
            }));
        });
        $$("#schedule-mode button").forEach((button) => button.setAttribute("aria-pressed", button.dataset.mode === ui.scheduleMode ? "true" : "false"));
        const summary = calc.selected;
        const plan = selectedPlan();
        const strip = $("#schedule-summary");
        strip.innerHTML = "";
        strip.append(
            el("strong", { text: planTitle(plan) }),
            el("span", { class: "muted", text: `貸款 ${wan(Core.loanTotal(plan))} 萬｜${summary.periods} 期｜總利息 ${money(summary.totalInterest)}` }),
            el("span", { class: "muted small", text: plan.loans.map((loan) => `${loan.name}：${Core.loanLabel(loan)}`).join("　") })
        );

        const table = $("#schedule");
        table.innerHTML = "";
        const multi = plan.loans.length > 1;
        if (ui.scheduleMode === "year") {
            table.append(el("thead", {}, el("tr", {}, ["年", "期數", "全年繳款", "本金", "利息", "年底剩餘本金"].map((text) => el("th", { scope: "col", text })))));
            const body = el("tbody");
            Core.yearly(summary.rows).forEach((year) => {
                body.append(el("tr", {}, [
                    el("td", { text: `第 ${year.year} 年` }),
                    el("td", { text: `${(year.year - 1) * 12 + 1}～${(year.year - 1) * 12 + year.periods}` }),
                    el("td", { text: fmt(year.payment) }),
                    el("td", { text: fmt(year.principal) }),
                    el("td", { text: fmt(year.interest) }),
                    el("td", { text: fmt(year.balance) })
                ]));
            });
            table.append(body);
            return;
        }
        const heads = ["期數", "月付", "本金", "利息", "剩餘本金", ...(multi ? plan.loans.map((loan) => `${loan.name}月付`) : [])];
        table.append(el("thead", {}, el("tr", {}, heads.map((text, i) => el("th", { scope: "col", class: i >= 5 ? "loan-col" : "", text })))));
        const body = el("tbody");
        const years = Core.yearly(summary.rows);
        const fragment = document.createDocumentFragment();
        summary.rows.forEach((row) => {
            fragment.append(el("tr", {}, [
                el("td", { text: String(row.period) }),
                el("td", { text: fmt(row.payment) }),
                el("td", { text: fmt(row.principal) }),
                el("td", { text: fmt(row.interest) }),
                el("td", { text: fmt(row.balance) }),
                ...(multi ? row.loans.map((value) => el("td", { class: "loan-col", text: value ? fmt(value) : "—" })) : [])
            ]));
            if (row.period % 12 === 0 || row.period === summary.rows.length) {
                const year = years[Math.ceil(row.period / 12) - 1];
                fragment.append(el("tr", { class: "year-row" }, el("td", { colspan: String(heads.length), text: `第 ${year.year} 年小計：本金 ${fmt(year.principal)}｜利息 ${fmt(year.interest)}｜年底剩餘 ${fmt(year.balance)}` })));
            }
        });
        body.append(fragment);
        table.append(body);
    }

    // ---- 提前還款 ----

    function renderPrepay() {
        const form = $("#prepay-form");
        const prepay = state.prepay;
        const plan = state.plans[planIndex(prepay.planId)];
        prepay.planId = plan.id;
        prepay.loanIndex = Math.min(prepay.loanIndex, plan.loans.length - 1);
        const loan = plan.loans[prepay.loanIndex];
        const maxYears = Math.max(1, loan.years - 1);
        prepay.afterYears = Math.min(prepay.afterYears, maxYears);

        const fillSelect = (select, options, value) => {
            select.innerHTML = "";
            options.forEach(([optionValue, label]) => select.append(el("option", { value: String(optionValue), text: label })));
            select.value = String(value);
        };
        fillSelect(form.elements.planId, state.plans.map((item, i) => [item.id, planTitle(item, i)]), plan.id);
        fillSelect(form.elements.loanIndex, plan.loans.map((item, i) => [i, `${item.name}（${item.rates.map((rate) => `${rate.rate}%`).join("→")}）`]), prepay.loanIndex);
        fillSelect(form.elements.afterYears, Array.from({ length: maxYears }, (_, i) => [i + 1, `第 ${i + 1} 年底（繳完第 ${(i + 1) * 12} 期後）`]), prepay.afterYears);
        if (document.activeElement !== form.elements.amount) {
            form.elements.amount.value = prepay.amount;
        }

        const result = Core.prepayment(plan, prepay.loanIndex, prepay.afterYears * 12, prepay.amount * Core.WAN);
        const box = $("#prepay-results");
        box.innerHTML = "";
        if (!result || result.amount <= 0) {
            box.append(el("div", { class: "card empty-card", text: "輸入要提前還的金額，就會比較「縮短年限」和「降低月付」。" }));
            $("#prepay-chart").innerHTML = "";
            $("#prepay-legend").innerHTML = "";
            $("#prepay-note").textContent = "";
            return;
        }
        const best = result.shorten.saved >= result.lower.saved ? "shorten" : "lower";
        const clipped = result.amount < prepay.amount * Core.WAN - 0.5;
        const lead = clipped ? el("p", { class: "warn-text", text: `那時${loan.name}只剩 ${money(result.balanceBefore)}，以剩下的本金計算（等於全部還清）。` }) : null;
        const early = result.base.endPeriod - result.shorten.endPeriod;
        const multi = plan.loans.length > 1;
        box.append(
            el("div", { class: "card result-card" }, [
                el("div", { class: "card-head" }, [
                    el("div", {}, [el("h2", { text: "縮短年限" }), el("span", { class: "muted", text: "月付不變" })]),
                    best === "shorten" ? el("span", { class: "badge badge-interest", text: "最省利息" }) : null
                ]),
                lead,
                el("p", { class: "result-main", text: `${loan.name}月付維持 ${money(result.base.payment)}` }),
                el("p", { class: "muted", text: `原本還剩 ${result.base.remaining} 期，提前還款後再繳 ${result.shorten.remaining} 期（第 ${result.shorten.endPeriod} 期還清）` }),
                el("p", { class: "muted", text: early > 0 ? `比原本提早 ${early} 期，約 ${Core.periodsToText(early)}` : "還款期數不變" }),
                el("p", { class: "saved saved-good" }, [el("span", { text: "少付利息" }), el("strong", { text: money(result.shorten.saved) })])
            ]),
            el("div", { class: "card result-card" }, [
                el("div", { class: "card-head" }, [
                    el("div", {}, [el("h2", { text: "降低月付" }), el("span", { class: "muted", text: "年限不變" })]),
                    el("span", { class: "badge badge-first", text: "月付最輕" })
                ]),
                lead ? lead.cloneNode(true) : null,
                el("p", { class: "result-main", text: `${loan.name}月付 ${fmt(result.base.payment)} → ${money(result.lower.payment)}` }),
                multi ? el("p", { class: "muted", text: `方案 ${LETTERS[planIndex(plan.id)]} 月付 ${fmt(result.planPaymentBefore)} → ${money(result.planPaymentLower)}` }) : null,
                el("p", { class: "muted", text: `維持第 ${result.base.endPeriod} 期還清` }),
                el("p", { class: "saved saved-blue" }, [el("span", { text: "少付利息" }), el("strong", { text: money(result.lower.saved) })])
            ])
        );

        $("#prepay-chart-title").textContent = `${loan.name}餘額走勢`;
        const series = [
            { name: "不提前還", color: "var(--hub-loan-muted)", values: result.base.rows.map((row) => row.balance), width: 2 },
            { name: "縮短年限", color: "var(--hub-loan-plan-2)", values: result.shorten.rows.map((row) => row.balance), width: 2.5 },
            { name: "降低月付", color: "var(--hub-loan-plan-1)", values: result.lower.rows.map((row) => row.balance), width: 2.5 }
        ];
        renderLegend($("#prepay-legend"), series);
        lineChart($("#prepay-chart"), {
            series,
            unit: "元",
            minZero: true,
            events: [{ period: result.after, label: `第 ${result.after} 期｜還 ${wan(result.amount / Core.WAN)} 萬`, color: "var(--hub-loan-plan-3)" }]
        });
        $("#prepay-note").textContent = `${loan.name}原本總利息 ${money(result.base.interest)}；提前還款前請先問銀行有沒有違約金或綁約期。`;
    }

    // ---- 編輯方案抽屜 ----

    let lastFocus = null;

    function openDrawer(mode, id) {
        const source = mode === "new" ? selectedPlan() : state.plans[planIndex(id)];
        const draft = JSON.parse(JSON.stringify(source));
        if (mode === "new") {
            draft.id = `p${Date.now().toString(36)}`;
            draft.name = "新方案";
        }
        drawer = { mode, draft, index: mode === "new" ? state.plans.length : planIndex(id) };
        lastFocus = document.activeElement;
        $("#drawer-title").textContent = mode === "new" ? `新增方案 ${LETTERS[drawer.index]}` : `編輯方案 ${LETTERS[drawer.index]}`;
        $("#plan-form").elements.planName.value = draft.name;
        $("#delete-plan").hidden = mode === "new" || state.plans.length <= 1;
        $("#plan-error").hidden = true;
        renderLoanEditors();
        $("#drawer").hidden = false;
        $("#drawer-backdrop").hidden = false;
        document.body.classList.add("drawer-open");
        $("#plan-form").elements.planName.focus();
    }

    function closeDrawer() {
        drawer = null;
        $("#drawer").hidden = true;
        $("#drawer-backdrop").hidden = true;
        document.body.classList.remove("drawer-open");
        if (lastFocus && document.contains(lastFocus)) {
            lastFocus.focus();
        }
    }

    function renderLoanEditors() {
        const box = $("#loan-editors");
        box.innerHTML = "";
        drawer.draft.loans.forEach((loan, index) => {
            const node = $("#loan-template").content.firstElementChild.cloneNode(true);
            $(".loan-title", node).textContent = loan.name || `貸款 ${index + 1}`;
            $("legend", node).textContent = `第 ${index + 1} 筆貸款`;
            $$("[data-field]", node).forEach((input) => {
                input.value = loan[input.dataset.field];
                input.setAttribute("aria-label", `第 ${index + 1} 筆${input.closest("label").firstChild.textContent.trim()}`);
                input.addEventListener("input", () => {
                    const field = input.dataset.field;
                    loan[field] = field === "name" ? input.value : Number(input.value);
                    if (field === "name") {
                        $(".loan-title", node).textContent = input.value || `貸款 ${index + 1}`;
                    }
                    renderPreview();
                });
            });
            $$(".seg-method button", node).forEach((button) => {
                button.setAttribute("aria-pressed", button.dataset.method === loan.method ? "true" : "false");
                button.addEventListener("click", () => {
                    loan.method = button.dataset.method;
                    renderLoanEditors();
                });
            });
            const multi = loan.rates.length > 1 || loan.rateMode === "multi";
            $$(".seg-rate button", node).forEach((button) => {
                button.setAttribute("aria-pressed", (button.dataset.ratemode === "multi") === multi ? "true" : "false");
                button.addEventListener("click", () => {
                    if (button.dataset.ratemode === "one") {
                        loan.rates = [loan.rates[0]];
                        delete loan.rateMode;
                    } else {
                        loan.rateMode = "multi";
                        if (loan.rates.length < 2) {
                            loan.rates.push({ from: 37, rate: loan.rates[0].rate });
                        }
                    }
                    renderLoanEditors();
                });
            });
            const list = $(".rate-list", node);
            loan.rates.forEach((rate, rateIndex) => {
                const fromInput = rateIndex === 0
                    ? el("span", { class: "rate-from", text: multi ? "第 1 期起" : "年利率" })
                    : el("span", { class: "rate-from" }, [
                        "第 ",
                        el("input", {
                            type: "number",
                            min: "2",
                            max: String(loan.years * 12),
                            step: "1",
                            value: String(rate.from),
                            "aria-label": `第 ${index + 1} 筆第 ${rateIndex + 1} 段從第幾期開始`,
                            oninput: (event) => {
                                rate.from = Number(event.target.value);
                                renderPreview();
                            }
                        }),
                        " 期起"
                    ]);
                list.append(el("div", { class: "rate-line" }, [
                    fromInput,
                    el("span", { class: "unit-input" }, [
                        el("input", {
                            type: "number",
                            min: "0",
                            max: "20",
                            step: "0.001",
                            value: String(rate.rate),
                            "aria-label": `第 ${index + 1} 筆第 ${rateIndex + 1} 段年利率（%）`,
                            oninput: (event) => {
                                rate.rate = Number(event.target.value);
                                renderPreview();
                            }
                        }),
                        el("em", { text: "%" })
                    ]),
                    rateIndex > 0
                        ? el("button", {
                            type: "button",
                            class: "icon-button",
                            "aria-label": `刪除第 ${rateIndex + 1} 段利率`,
                            text: "✕",
                            onclick: () => {
                                loan.rates.splice(rateIndex, 1);
                                renderLoanEditors();
                            }
                        })
                        : el("span")
                ]));
            });
            const addRate = $(".add-rate", node);
            addRate.hidden = !multi || loan.rates.length >= 6;
            addRate.addEventListener("click", () => {
                const last = loan.rates[loan.rates.length - 1];
                loan.rates.push({ from: Math.min(loan.years * 12, Number(last.from) + 36), rate: last.rate });
                renderLoanEditors();
            });
            const remove = $(".remove-loan", node);
            remove.hidden = drawer.draft.loans.length <= 1;
            remove.addEventListener("click", () => {
                drawer.draft.loans.splice(index, 1);
                renderLoanEditors();
            });
            box.append(node);
        });
        $("#add-loan").hidden = drawer.draft.loans.length >= Core.MAX_LOANS;
        renderPreview();
    }

    function renderPreview() {
        const summary = Core.summarize(drawer.draft);
        const box = $("#plan-preview");
        box.innerHTML = "";
        box.append(
            el("strong", { text: "即時試算" }),
            el("span", {}, [
                `貸款合計 ${wan(Core.loanTotal(summary.plan))} 萬｜首月 ${money(summary.firstPayment)}`,
                summary.afterGracePayment !== null ? `｜寬限期後 ${money(summary.afterGracePayment)}` : "",
                el("br"),
                `總利息 ${money(summary.totalInterest)}｜${summary.periods} 期`
            ])
        );
    }

    function validateDraft() {
        const draft = drawer.draft;
        if (!String(draft.name || "").trim()) {
            return "請輸入方案名稱。";
        }
        for (const [index, loan] of draft.loans.entries()) {
            const label = loan.name || `第 ${index + 1} 筆`;
            if (!(Number(loan.amount) > 0)) {
                return `${label}的金額要大於 0。`;
            }
            if (!(Number(loan.years) >= 1 && Number(loan.years) <= Core.MAX_YEARS)) {
                return `${label}的年限要在 1～${Core.MAX_YEARS} 年。`;
            }
            if (!(Number(loan.grace) >= 0 && Number(loan.grace) <= Core.MAX_GRACE && Number(loan.grace) < Number(loan.years))) {
                return `${label}的寬限期要在 0～${Core.MAX_GRACE} 年，而且比年限短。`;
            }
            for (const rate of loan.rates) {
                if (!(Number(rate.rate) >= 0 && Number(rate.rate) <= 20)) {
                    return `${label}的利率要在 0～20%。`;
                }
                if (!(Number(rate.from) >= 1 && Number(rate.from) <= Number(loan.years) * 12)) {
                    return `${label}的利率分段要在第 1～${Number(loan.years) * 12} 期之間。`;
                }
            }
        }
        return "";
    }

    function savePlan(event) {
        event.preventDefault();
        drawer.draft.name = $("#plan-form").elements.planName.value.trim();
        const error = validateDraft();
        if (error) {
            $("#plan-error").textContent = error;
            $("#plan-error").hidden = false;
            return;
        }
        drawer.draft.loans.forEach((loan) => delete loan.rateMode);
        const plan = Core.normalizePlan(drawer.draft, drawer.index);
        if (drawer.mode === "new") {
            state.plans.push(plan);
            state.selected = plan.id;
        } else {
            state.plans[drawer.index] = plan;
        }
        closeDrawer();
        commit();
        toast("方案已儲存");
    }

    function deletePlan() {
        if (state.plans.length <= 1) {
            return;
        }
        const plan = state.plans[drawer.index];
        if (!window.confirm(`刪除「${planTitle(plan, drawer.index)}」？`)) {
            return;
        }
        state.plans.splice(drawer.index, 1);
        if (!state.plans.some((item) => item.id === state.selected)) {
            state.selected = state.plans[0].id;
        }
        closeDrawer();
        commit();
        toast("方案已刪除");
    }

    // ---- 分頁與整體繪製 ----

    function setTab(tab) {
        ui.tab = tab;
        saveUi();
        render();
        window.scrollTo(0, 0);
    }

    function render() {
        compute();
        $$(".tabs [role=tab]").forEach((button) => {
            const active = button.dataset.tab === ui.tab;
            button.setAttribute("aria-selected", active ? "true" : "false");
            button.tabIndex = active ? 0 : -1;
        });
        $$("[data-panel]").forEach((panel) => {
            panel.hidden = panel.dataset.panel !== ui.tab;
        });
        document.body.dataset.tab = ui.tab;
        renderSide();
        if (ui.tab === "overview") {
            renderTiles();
            renderCompare();
            renderOverviewChart();
        } else if (ui.tab === "cash") {
            renderCash();
        } else if (ui.tab === "schedule") {
            renderSchedule();
        } else {
            renderPrepay();
        }
    }

    function bind() {
        $$(".tabs [role=tab]").forEach((button) => {
            button.addEventListener("click", () => setTab(button.dataset.tab));
            button.addEventListener("keydown", (event) => {
                const tabs = $$(".tabs [role=tab]");
                const index = tabs.indexOf(button);
                const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : null;
                if (next !== null) {
                    const target = tabs[(next + tabs.length) % tabs.length];
                    setTab(target.dataset.tab);
                    target.focus();
                }
            });
        });

        const houseForm = $("#house-form");
        houseForm.addEventListener("submit", (event) => event.preventDefault());
        houseForm.addEventListener("input", (event) => {
            const target = event.target;
            if (target.name === "name") {
                state.house.name = target.value.slice(0, 40);
                save();
                return;
            }
            if (target.type === "checkbox") {
                state.house[target.name] = target.checked;
                commit();
                return;
            }
            if (target.name === "loanRatioRange") {
                houseForm.elements.loanRatio.value = target.value;
            }
            const field = target.name === "loanRatioRange" ? "loanRatio" : target.name;
            const value = Number(target.value);
            if (target.value === "" || !Number.isFinite(value) || value < 0) {
                return;
            }
            state.house[field] = field === "loanRatio" ? Math.min(100, value) : value;
            if (field === "loanRatio") {
                houseForm.elements.loanRatioRange.value = state.house.loanRatio;
            }
            commit();
        });
        houseForm.addEventListener("change", () => {
            state = Core.normalizeState(state);
            fillHouseForm();
            commit();
        });

        const cashForm = $("#cash-form");
        cashForm.addEventListener("submit", (event) => event.preventDefault());
        cashForm.addEventListener("input", (event) => {
            const target = event.target;
            const value = Number(target.value);
            if (target.value === "" || !Number.isFinite(value) || value < 0) {
                return;
            }
            state.costs[target.name] = value;
            commit();
        });
        cashForm.addEventListener("change", () => {
            state = Core.normalizeState(state);
            fillCashForm();
            commit();
        });

        $("#add-fee").addEventListener("click", () => {
            const id = `c${Date.now().toString(36)}`;
            state.costs.custom.push({ id, name: "其他費用", amount: 0 });
            commit();
            const inputs = $$("#receipt .custom input[type=text]");
            if (inputs.length) {
                inputs[inputs.length - 1].focus();
                inputs[inputs.length - 1].select();
            }
        });

        $$("#schedule-mode button").forEach((button) => {
            button.addEventListener("click", () => {
                ui.scheduleMode = button.dataset.mode;
                saveUi();
                render();
            });
        });

        const prepayForm = $("#prepay-form");
        prepayForm.addEventListener("submit", (event) => event.preventDefault());
        prepayForm.addEventListener("change", (event) => {
            const target = event.target;
            if (target.name === "planId") {
                state.prepay.planId = target.value;
                state.prepay.loanIndex = 0;
            } else if (target.name === "amount") {
                state.prepay.amount = Math.max(0, Number(target.value) || 0);
            } else {
                state.prepay[target.name] = Number(target.value);
            }
            commit();
        });
        prepayForm.elements.amount.addEventListener("input", (event) => {
            const value = Number(event.target.value);
            if (event.target.value !== "" && Number.isFinite(value) && value >= 0) {
                state.prepay.amount = value;
                commit();
            }
        });

        $("#add-plan").addEventListener("click", () => {
            if (state.plans.length < Core.MAX_PLANS) {
                openDrawer("new");
            }
        });
        $("#plan-form").addEventListener("submit", savePlan);
        $("#drawer-close").addEventListener("click", closeDrawer);
        $("#drawer-cancel").addEventListener("click", closeDrawer);
        $("#drawer-backdrop").addEventListener("click", closeDrawer);
        $("#delete-plan").addEventListener("click", deletePlan);
        $("#add-loan").addEventListener("click", () => {
            const last = drawer.draft.loans[drawer.draft.loans.length - 1];
            drawer.draft.loans.push({ name: "一般房貸", amount: 100, years: last ? last.years : 30, grace: 0, method: "equal", rates: [{ from: 1, rate: 2.4 }] });
            renderLoanEditors();
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && drawer) {
                closeDrawer();
            }
            if (event.key === "Tab" && drawer) {
                const focusable = $$("#drawer button:not([hidden]), #drawer input, #drawer select").filter((node) => node.offsetParent !== null);
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });

        $("#export-csv").addEventListener("click", () => {
            const plan = selectedPlan();
            download(`房貸試算-方案${LETTERS[planIndex(plan.id)]}-攤還明細-${today()}.csv`, Core.scheduleCsv(calc.selected), "text/csv;charset=utf-8");
            toast(`已匯出方案 ${LETTERS[planIndex(plan.id)]} 的攤還明細`);
        });
        $("#print").addEventListener("click", () => window.print());
        $("#reset").addEventListener("click", () => {
            if (!window.confirm("把所有資料改回範例數字？目前的房屋資料、方案與費用設定都會清掉（建議先匯出 JSON）。")) {
                return;
            }
            state = Core.defaultState();
            fillHouseForm();
            fillCashForm();
            commit();
            toast("已重設為範例數字");
        });
        $("#export-json").addEventListener("click", () => {
            download(`房貸試算-${today()}.json`, JSON.stringify(state, null, 2), "application/json");
        });
        $("#import-json").addEventListener("click", () => $("#import-file").click());
        $("#import-file").addEventListener("change", async (event) => {
            const file = event.target.files[0];
            event.target.value = "";
            if (!file) {
                return;
            }
            try {
                const data = JSON.parse(await file.text());
                if (!data || typeof data !== "object" || !Array.isArray(data.plans) || !data.house) {
                    throw new Error("格式不對");
                }
                if (!window.confirm(`匯入「${file.name}」會取代目前的資料，確定嗎？`)) {
                    return;
                }
                state = Core.normalizeState(data);
                fillHouseForm();
                fillCashForm();
                commit();
                toast("已匯入");
            } catch (error) {
                toast("這個檔案不是房貸試算匯出的 JSON");
            }
        });

        let resizeTimer = null;
        window.addEventListener("resize", () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(render, 120);
        });
        window.addEventListener("toolshub:themechange", render);
        window.addEventListener("storage", (event) => {
            if (event.key === STORAGE_KEY) {
                state = load();
                fillHouseForm();
                fillCashForm();
                render();
            }
        });
    }

    fillHouseForm();
    fillCashForm();
    bind();
    render();
})();
