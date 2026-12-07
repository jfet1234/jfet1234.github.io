/*
 * 計算機畫面：五種模式切換、標準計算機的按鍵與鍵盤、計算紀錄、交易成本、情境試算、漲跌幅與退休金表單。
 * 計算都交給 core.js；這裡只負責讀輸入、畫結果與 localStorage。
 */
(function () {
    "use strict";

    const Core = window.CalculatorCore;
    const HISTORY_KEY = "calculator_history_v1";
    const UI_KEY = "calculator_ui_v1";
    const MODES = ["standard", "cost", "scenario", "change", "retire"];
    const MOBILE_HISTORY = 2;
    const DEFAULT_COST = { kind: "stock", unit: "lot", buy: "", sell: "", quantity: "1", feeRate: "0.1425", discount: "6", minFee: "20", taxRate: "0.3" };
    const DEFAULT_SCENARIO = { method: "pct", from: "-10", to: "10", step: "2", ticks: "5", list: "", targetProfit: "10,000", maxLoss: "5,000", targetRate: "10", selected: "" };
    const SCENARIO_METHODS = ["pct", "tick", "list"];
    const DEFAULT_CHANGE = { from: "", to: "", base: "", percent: "10", recovery: "" };
    const DEFAULT_RETIRE = {
        age: "35", retireAge: "65", lifeAge: "85", monthlyExpense: "50,000", inflation: "2", assets: "1,000,000", preReturn: "5", postReturn: "3",
        laborSalary: "45,800", laborYears: "30", laborClaimAge: "65", pensionWage: "60,000", pensionSelf: "0", pensionBalance: "500,000", pensionReturn: "3"
    };
    const $ = (selector) => document.querySelector(selector);

    function load(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (error) {
            return fallback;
        }
    }

    function save(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            // 無痕模式或空間不足時不保存，照常計算。
        }
    }

    // 讀回的設定逐欄檢查，只接受字串，避免舊資料或手改的值弄壞表單。
    function pickStrings(raw, defaults) {
        const result = { ...defaults };
        if (raw && typeof raw === "object") {
            for (const key of Object.keys(defaults)) {
                if (typeof raw[key] === "string" && raw[key].length <= 300) {
                    result[key] = raw[key];
                }
            }
        }
        return result;
    }

    const savedUi = load(UI_KEY, {});
    const ui = {
        mode: MODES.includes(savedUi && savedUi.mode) ? savedUi.mode : "standard",
        cost: pickStrings(savedUi && savedUi.cost, DEFAULT_COST),
        scenario: pickStrings(savedUi && savedUi.scenario, DEFAULT_SCENARIO),
        change: pickStrings(savedUi && savedUi.change, DEFAULT_CHANGE),
        retire: pickStrings(savedUi && savedUi.retire, DEFAULT_RETIRE)
    };
    if (!["stock", "etf"].includes(ui.cost.kind)) ui.cost.kind = "stock";
    if (!["lot", "share"].includes(ui.cost.unit)) ui.cost.unit = "lot";
    if (!SCENARIO_METHODS.includes(ui.scenario.method)) ui.scenario.method = "pct";

    let calc = Core.createCalc();
    let history = Core.normalizeHistory(load(HISTORY_KEY, []));
    let historyExpanded = false;

    const saveUi = () => save(UI_KEY, ui);

    function parse(text) {
        const cleaned = String(text).replace(/[,\s，]/g, "");
        return cleaned === "" ? NaN : Number(cleaned);
    }

    function signed(value, decimals) {
        const text = Core.formatNumber(Math.abs(value), decimals);
        return value > 0 ? "+" + text : value < 0 ? "−" + text : text;
    }

    function percentText(rate) {
        return signed(rate * 100, 2) + "%";
    }

    function tone(element, value) {
        element.classList.toggle("is-up", value > 0);
        element.classList.toggle("is-down", value < 0);
    }

    function setReadout(label, main, sub, value) {
        $("#readout-label").textContent = label;
        const output = $("#readout-main");
        output.textContent = main;
        output.classList.toggle("is-long", main.length > 14);
        output.classList.remove("is-error");
        tone(output, value === undefined ? 0 : value);
        $("#readout-sub").textContent = sub || "";
        tone($("#readout-sub"), value === undefined ? 0 : value);
    }

    // ---------- 模式 ----------

    function setMode(mode) {
        ui.mode = mode;
        saveUi();
        for (const tab of document.querySelectorAll("[role=tab]")) {
            const active = tab.dataset.mode === mode;
            tab.setAttribute("aria-selected", String(active));
            tab.tabIndex = active ? 0 : -1;
        }
        for (const panel of document.querySelectorAll("[data-panel]")) {
            panel.hidden = panel.dataset.panel !== mode;
        }
        document.body.dataset.mode = mode;
        refreshReadout();
    }

    function refreshReadout() {
        if (ui.mode === "standard") renderCalc();
        else if (ui.mode === "cost") renderCost();
        else if (ui.mode === "scenario") renderScenario();
        else if (ui.mode === "change") renderChange();
        else renderRetire();
    }

    // ---------- 標準 ----------

    function renderCalc() {
        if (ui.mode !== "standard") {
            return;
        }
        const view = Core.display(calc);
        setReadout(view.expr, view.main, "");
        $("#readout-main").classList.toggle("is-error", view.error);
    }

    function renderHistory() {
        const list = $("#history");
        list.textContent = "";
        const mobile = window.matchMedia("(max-width: 900px)").matches;
        const shown = mobile && !historyExpanded ? history.slice(0, MOBILE_HISTORY) : history;
        shown.forEach((item, index) => {
            const li = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "history-item";
            button.dataset.index = String(index);
            button.setAttribute("aria-label", `${item.expr} ${Core.formatNumber(item.value)}，帶回計算`);
            const expr = document.createElement("span");
            expr.className = "history-expr";
            expr.textContent = item.expr;
            const value = document.createElement("strong");
            value.textContent = Core.formatNumber(item.value);
            button.append(expr, value);
            li.append(button);
            list.append(li);
        });
        $("#history-empty").hidden = history.length > 0;
        $("#clear-history").hidden = history.length === 0;
        const more = $("#more-history");
        more.hidden = !mobile || history.length <= MOBILE_HISTORY;
        more.textContent = historyExpanded ? "收合" : `查看全部（${history.length} 筆）`;
    }

    function press(key) {
        const outcome = Core.press(calc, key);
        calc = outcome.state;
        if (outcome.record) {
            history = Core.addHistory(history, outcome.record);
            save(HISTORY_KEY, history);
            renderHistory();
        }
        renderCalc();
    }

    function flash(key) {
        const button = document.querySelector(`.key[data-key="${CSS.escape(key)}"]`);
        if (button) {
            button.classList.add("is-pressed");
            setTimeout(() => button.classList.remove("is-pressed"), 120);
        }
    }

    const KEYMAP = { Enter: "=", "=": "=", Escape: "AC", Backspace: "back", Delete: "AC", x: "*", X: "*", "×": "*", "÷": "/" };

    function onKeydown(event) {
        if (ui.mode !== "standard" || event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
            return;
        }
        const key = KEYMAP[event.key] || event.key;
        if (!/^([0-9.%+\-*/=]|AC|back)$/.test(key)) {
            return;
        }
        // Enter 落在按鈕上時，交給計算機算「=」，不要再觸發按鈕一次。
        event.preventDefault();
        flash(key);
        press(key);
    }

    // ---------- 交易成本 ----------

    function costInput() {
        const c = ui.cost;
        return {
            kind: c.kind,
            unit: c.unit,
            buy: parse(c.buy),
            sell: parse(c.sell),
            quantity: parse(c.quantity),
            feeRate: parse(c.feeRate) / 100,
            discount: parse(c.discount) / 10,
            minFee: parse(c.minFee),
            taxRate: parse(c.taxRate) / 100
        };
    }

    function syncCostForm() {
        const form = $("#cost-form");
        for (const name of ["buy", "sell", "quantity", "feeRate", "discount", "minFee", "taxRate"]) {
            form.elements[name].value = ui.cost[name];
        }
        syncSeg();
    }

    function syncSeg() {
        for (const button of document.querySelectorAll("[data-kind]")) {
            button.setAttribute("aria-checked", String(button.dataset.kind === ui.cost.kind));
        }
        for (const button of document.querySelectorAll("[data-unit]")) {
            button.setAttribute("aria-checked", String(button.dataset.unit === ui.cost.unit));
        }
        for (const unit of document.querySelectorAll(".qty-unit")) {
            unit.textContent = ui.cost.unit === "lot" ? "張" : "股";
        }
    }

    function detailRow(label, value, extraClass) {
        const row = document.createElement("div");
        if (extraClass) row.className = extraClass;
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        row.append(dt, dd);
        return { row, dd };
    }

    function renderCost() {
        const input = costInput();
        const result = Core.tradeCost(input);
        const qty = input.quantity;
        $("#qty-hint").textContent = Number.isFinite(qty) && qty > 0
            ? (input.unit === "lot" ? `= ${Core.formatNumber(Core.clean(qty * 1000))} 股` : `= ${Core.formatNumber(Core.clean(qty / 1000))} 張`)
            : "";
        const minFee = Number.isFinite(input.minFee) ? Core.formatNumber(input.minFee) : "—";
        $("#fee-rule").textContent = `手續費、證交稅都無條件捨去到元；手續費未滿 ${minFee} 元以 ${minFee} 元計。`;

        const list = $("#cost-detail");
        list.textContent = "";
        const error = $("#cost-error");
        if (!result) {
            const missing = !(input.buy > 0) || !(input.quantity > 0) || !Number.isFinite(input.sell);
            error.textContent = missing ? "請輸入買進價、賣出價和數量。" : "有欄位不是有效的數字。";
            error.hidden = false;
            $("#break-even").textContent = "—";
            $("#break-even-note").textContent = "輸入買進價和數量後計算。";
            $("#total-cost").textContent = "—";
            if (ui.mode === "cost") setReadout("預估損益", "—", "");
            return;
        }
        error.hidden = true;
        const money = (value) => Core.formatNumber(value, 0);
        const rows = [
            ["買進金額", money(result.buyAmount)],
            ["買進手續費", money(result.buyFee)],
            ["買進總成本", money(result.cost)],
            ["賣出金額", money(result.sellAmount)],
            ["賣出手續費", money(result.sellFee)],
            ["證交稅", money(result.sellTax)],
            ["賣出淨收入", money(result.net)]
        ];
        for (const [label, value] of rows) {
            list.append(detailRow(label, value).row);
        }
        const profit = detailRow("損益", signed(result.profit, 0), "total total-first");
        tone(profit.dd, result.profit);
        const rate = detailRow("報酬率", percentText(result.rate), "total");
        tone(rate.dd, result.rate);
        list.append(profit.row, rate.row);

        const be = result.breakEven;
        if (be) {
            const tickDecimals = be.tick < 0.1 ? 2 : be.tick < 1 ? 1 : 0;
            const price = Core.formatNumber(be.price, tickDecimals);
            $("#break-even").textContent = price;
            $("#break-even-note").textContent = `至少要賣 ${price} 才不虧（已依升降單位 ${Core.formatNumber(be.tick)} 元進位，未進位 ${Core.formatNumber(be.raw, be.tick < 0.1 ? 4 : 2)}）`;
        }
        $("#total-cost").textContent = money(result.totalCost);
        if (ui.mode === "cost") {
            setReadout("預估損益", signed(result.profit, 0), "報酬率 " + percentText(result.rate), result.profit);
        }
    }

    function onCostInput(event) {
        const name = event.target.name;
        if (name in ui.cost) {
            ui.cost[name] = event.target.value;
            if (SCENARIO_SHARED.includes(name)) {
                $("#scenario-form").elements[name].value = event.target.value;
            }
            saveUi();
            renderCost();
            renderScenario();
        }
    }

    // ---------- 情境試算 ----------
    // 類別、買進價、數量與費率存在 ui.cost，和交易成本分頁共用。

    const SCENARIO_SHARED = ["buy", "quantity"];
    const SCENARIO_FIELDS = ["from", "to", "step", "ticks", "list", "targetProfit", "maxLoss", "targetRate"];
    const SCENARIO_MONEY = ["targetProfit", "maxLoss"];

    function scenarioInput() {
        const sc = ui.scenario;
        const list = sc.list.split(/[,，、\s]+/).filter(Boolean).map(Number);
        return {
            ...costInput(),
            method: sc.method,
            from: parse(sc.from),
            to: parse(sc.to),
            step: parse(sc.step),
            ticks: parse(sc.ticks),
            list
        };
    }

    function syncScenarioForm() {
        const form = $("#scenario-form");
        for (const name of SCENARIO_SHARED) {
            form.elements[name].value = ui.cost[name];
        }
        for (const name of SCENARIO_FIELDS) {
            document.querySelector(`#panel-scenario [name=${name}]`).value = ui.scenario[name];
        }
        for (const button of document.querySelectorAll("[data-method]")) {
            button.setAttribute("aria-checked", String(button.dataset.method === ui.scenario.method));
        }
        for (const panel of document.querySelectorAll("[data-method-panel]")) {
            panel.hidden = panel.dataset.methodPanel !== ui.scenario.method;
        }
    }

    function scenarioPrice(value, kind) {
        return Core.formatNumber(value, Core.priceDecimals(value, kind));
    }

    function renderScenario() {
        const input = scenarioInput();
        const result = Core.scenario(input);
        const money = (value) => Core.formatNumber(value, 0);
        const fees = Number.isFinite(input.feeRate) && Number.isFinite(input.discount) && Number.isFinite(input.taxRate)
            ? `手續費 ${ui.cost.feeRate}% × ${ui.cost.discount} 折，最低 ${ui.cost.minFee} 元；證交稅 ${ui.cost.taxRate}%。和「交易成本」分頁共用，到那裡修改。`
            : "費率設定有誤，請到「交易成本」分頁修改。";
        $("#scenario-fees").textContent = fees;
        const hints = {
            pct: "以買進價為準，例如 −10% 到 10% 每 2%，最多 41 列。",
            tick: "從買進價往上、往下各走幾個升降單位，最多 20 檔。",
            list: "輸入想試的賣出價，會自動對齊升降單位。"
        };
        $("#scenario-method-hint").textContent = hints[ui.scenario.method];

        const list = $("#scenario-rows");
        list.textContent = "";
        const error = $("#scenario-error");
        const reverse = [["profit", "targetProfit"], ["loss", "maxLoss"], ["rate", "targetRate"]];
        if (!result) {
            error.textContent = !(input.buy > 0) || !(input.quantity > 0) ? "請輸入買進價和數量。" : "有欄位不是有效的數字（費率在「交易成本」分頁）。";
            error.hidden = false;
            for (const [mode] of reverse) {
                $(`#reverse-${mode}`).textContent = "—";
                $(`#reverse-${mode}-note`).textContent = "";
            }
            if (ui.mode === "scenario") setReadout("情境試算", "—", "");
            return;
        }
        error.textContent = result.error;
        error.hidden = !result.error;

        // 選中的列：上次點的價格還在表裡就用它，否則用損益兩平那列，再不然用買進價那列。
        const rows = result.rows;
        let selected = rows.find((row) => String(row.price) === ui.scenario.selected)
            || rows.find((row) => row.isBreakEven) || rows.find((row) => row.isBuy) || rows[0];
        for (const row of rows) {
            const li = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "scn-row";
            button.dataset.price = String(row.price);
            button.setAttribute("aria-pressed", String(row === selected));
            if (row.isBuy) button.classList.add("is-buy");
            if (row.isBreakEven) button.classList.add("is-even");
            const cells = [
                [scenarioPrice(row.price, input.kind), "scn-price", 0],
                [percentText(row.change), "", row.change],
                [money(row.net), "scn-net", 0],
                [signed(row.profit, 0), "scn-profit", row.profit],
                [percentText(row.rate), "", row.rate]
            ];
            for (const [text, cls, value] of cells) {
                const span = document.createElement("span");
                if (cls) span.className = cls;
                span.textContent = text;
                if (value) tone(span, value);
                button.append(span);
            }
            if (row.isBuy || row.isBreakEven) {
                const mark = document.createElement("em");
                mark.className = "scn-mark";
                mark.textContent = row.isBreakEven && row.isBuy ? "買進／兩平" : row.isBreakEven ? "兩平" : "買進";
                button.querySelector(".scn-price").append(mark);
            }
            li.append(button);
            list.append(li);
        }

        for (const [mode, field] of reverse) {
            const raw = parse(ui.scenario[field]);
            const value = mode === "rate" ? raw / 100 : raw;
            const found = Core.priceFor(input, mode, value);
            const out = $(`#reverse-${mode}`);
            const note = $(`#reverse-${mode}-note`);
            if (!Number.isFinite(raw)) {
                out.textContent = "—";
                note.textContent = "填入金額或百分比後計算。";
                continue;
            }
            if (!found) {
                out.textContent = "—";
                note.textContent = mode === "loss" ? "金額超過買進總成本，賣多少都不會賠這麼多。" : "算不出來，請檢查輸入。";
                continue;
            }
            out.textContent = scenarioPrice(found.price, input.kind);
            note.textContent = mode === "loss" && found.profit >= 0
                ? "光買賣手續費與證交稅就超過這個金額，至少要賣到損益兩平價才不超過。"
                : mode === "loss"
                ? `賣在這裡損益 ${signed(found.profit, 0)} 元（${percentText(found.change)}）；再低一檔就超過。`
                : `賣在這裡損益 ${signed(found.profit, 0)} 元、報酬率 ${percentText(found.rate)}（股價 ${percentText(found.change)}）。`;
        }

        if (ui.mode === "scenario" && selected) {
            const tag = selected.isBreakEven ? "（損益兩平）" : selected.isBuy ? "（買進價）" : "";
            setReadout(`買 ${scenarioPrice(input.buy, input.kind)} → 賣 ${scenarioPrice(selected.price, input.kind)}${tag}`,
                signed(selected.profit, 0),
                `報酬率 ${percentText(selected.rate)}・淨收入 ${money(selected.net)}`, selected.profit);
        } else if (ui.mode === "scenario") {
            setReadout("情境試算", "—", "");
        }
    }

    function onScenarioInput(event) {
        const name = event.target.name;
        if (SCENARIO_SHARED.includes(name)) {
            ui.cost[name] = event.target.value;
            $("#cost-form").elements[name].value = event.target.value;
            renderCost();
        } else if (SCENARIO_FIELDS.includes(name)) {
            ui.scenario[name] = event.target.value;
        } else {
            return;
        }
        saveUi();
        renderScenario();
    }

    function onScenarioChange(event) {
        const name = event.target.name;
        const value = parse(event.target.value);
        if (SCENARIO_MONEY.includes(name) && Number.isFinite(value)) {
            event.target.value = Core.formatNumber(value);
            ui.scenario[name] = event.target.value;
            saveUi();
        }
    }

    // ---------- 漲跌幅 ----------

    function syncChangeForm() {
        $("#change-form").elements.from.value = ui.change.from;
        $("#change-form").elements.to.value = ui.change.to;
        $("#target-form").elements.base.value = ui.change.base;
        $("#target-form").elements.percent.value = ui.change.percent;
        $("#recovery-input").value = ui.change.recovery;
    }

    function priceText(value) {
        return Core.formatNumber(value, 2);
    }

    function renderChange() {
        const from = parse(ui.change.from);
        const to = parse(ui.change.to);
        const result = Core.change(from, to);
        const diff = $("#change-diff");
        const rate = $("#change-rate");
        diff.textContent = result ? signed(result.diff, result.diff % 1 === 0 ? 0 : 2) : "—";
        rate.textContent = result ? percentText(result.rate) : "—";
        tone(diff, result ? result.diff : 0);
        tone(rate, result ? result.rate : 0);

        const base = parse(ui.change.base);
        const percent = parse(ui.change.percent);
        const target = Core.target(base, percent);
        const pctText = Number.isFinite(percent) ? Core.formatNumber(Math.abs(percent)) + "%" : "";
        $("#target-up-label").textContent = `漲 ${pctText}`;
        $("#target-down-label").textContent = `跌 ${pctText}`;
        $("#target-up").textContent = target ? priceText(percent >= 0 ? target.up : target.down) : "—";
        $("#target-down").textContent = target ? priceText(percent >= 0 ? target.down : target.up) : "—";

        const custom = parse(ui.change.recovery);
        const need = Core.recovery(custom);
        $("#recovery-custom").textContent = Number.isFinite(custom) ? (need === null ? "回不來" : "+" + Core.formatNumber(need, 2) + "%") : "—";

        if (ui.mode === "change") {
            if (result) {
                setReadout(`${Core.formatNumber(from)} → ${Core.formatNumber(to)}`, percentText(result.rate), "漲跌 " + signed(result.diff, result.diff % 1 === 0 ? 0 : 2), result.rate);
            } else {
                setReadout("輸入原價與現價", "—", "");
            }
        }
    }

    function renderRecoveryTable() {
        const list = $("#recovery");
        for (const drop of [10, 20, 30, 40, 50]) {
            const li = document.createElement("li");
            const down = document.createElement("span");
            down.className = "is-down";
            down.textContent = drop + "%";
            const up = document.createElement("span");
            up.className = "is-up";
            up.textContent = Core.formatNumber(Core.recovery(drop), 2) + "%";
            li.append(down, up);
            list.append(li);
        }
    }

    function onChangeInput(event) {
        const name = event.target.id === "recovery-input" ? "recovery" : event.target.name;
        if (name in ui.change) {
            ui.change[name] = event.target.value;
            saveUi();
            renderChange();
        }
    }

    // ---------- 退休金 ----------

    const RETIRE_FORMS = ["#retire-form", "#pension-form"];
    const RETIRE_MONEY = ["monthlyExpense", "assets", "laborSalary", "pensionWage", "pensionBalance"];

    function retireInput() {
        const r = ui.retire;
        const pct = (name) => parse(r[name]) / 100;
        return {
            age: parse(r.age),
            retireAge: parse(r.retireAge),
            lifeAge: parse(r.lifeAge),
            monthlyExpense: parse(r.monthlyExpense),
            inflation: pct("inflation"),
            assets: parse(r.assets),
            preReturn: pct("preReturn"),
            postReturn: pct("postReturn"),
            laborSalary: parse(r.laborSalary),
            laborYears: parse(r.laborYears),
            laborClaimAge: parse(r.laborClaimAge),
            pensionWage: parse(r.pensionWage),
            pensionSelf: pct("pensionSelf"),
            pensionBalance: parse(r.pensionBalance),
            pensionReturn: pct("pensionReturn")
        };
    }

    function syncRetireForm() {
        for (const selector of RETIRE_FORMS) {
            for (const input of $(selector).querySelectorAll("input[name]")) {
                input.value = ui.retire[input.name];
            }
        }
    }

    function retireErrorText(input) {
        const R = Core.RETIRE_RULES;
        if (![input.age, input.retireAge, input.lifeAge, input.laborClaimAge].every(Number.isInteger)) {
            return "年齡請填整數。";
        }
        if (!(input.retireAge > input.age && input.lifeAge > input.retireAge)) {
            return "年齡要依序：目前年齡 < 退休年齡 < 預計活到。";
        }
        if (!(input.pensionSelf >= 0 && input.pensionSelf <= R.pensionSelfMax)) {
            return "勞退自提比率是 0～6%。";
        }
        return "有欄位不是有效的數字。";
    }

    function renderRetire() {
        const input = retireInput();
        const result = Core.retirement(input);
        const money = (value) => Core.formatNumber(value, 0);
        const list = $("#retire-detail");
        const notes = $("#retire-notes");
        list.textContent = "";
        notes.textContent = "";
        const error = $("#retire-error");
        if (!result) {
            error.textContent = retireErrorText(input);
            error.hidden = false;
            $("#labor-monthly").textContent = "—";
            $("#pension-note").textContent = "";
            if (ui.mode === "retire") setReadout("每月還要存", "—", "");
            return;
        }
        error.hidden = true;

        const labor = result.labor;
        $("#labor-monthly").textContent = labor.monthly > 0 ? money(labor.monthly) : `一次領 ${money(labor.lump)}`;
        const pension = result.pension;
        $("#pension-note").textContent = `每月提繳 ${money(pension.contribution)} 元；${pension.start} 歲時專戶約 ${money(pension.balance)} 元，攤到 ${input.lifeAge} 歲每月約 ${money(pension.monthly)} 元（金額固定）。`;

        const rows = [
            ["每月生活費", money(result.expenseAtRetire)],
            [labor.monthly > 0 ? `勞保月領（${labor.start} 歲起）` : `勞保一次領（${labor.start} 歲）`, labor.monthly > 0 ? money(labor.monthlyAtStart) : money(labor.lumpAtStart)],
            [`勞退月領（${pension.start} 歲起）`, money(pension.monthly)],
            ["退休第一年每月要自己補", money(result.firstMonthly)],
            ["退休時需準備", money(result.needed)],
            [`現有資產到 ${input.retireAge} 歲`, money(result.assetsAtRetire)]
        ];
        for (const [label, value] of rows) {
            list.append(detailRow(label, value).row);
        }
        const enough = result.gap <= 0;
        const gap = detailRow(enough ? "多出" : "退休缺口", money(Math.abs(result.gap)), "total total-first");
        const monthly = detailRow("每月還要存", money(result.monthlySaving), "total");
        list.append(gap.row, monthly.row);

        const later = input.retireAge + 1 < input.lifeAge ? Core.retirement({ ...input, retireAge: input.retireAge + 1 }) : null;
        const noteTexts = [
            `4% 法則：退休第一年要自己補 ${money(result.firstMonthly * 12)} 元，約需 ${money(result.fourPercent)} 元。`,
            later ? `晚 1 年（${input.retireAge + 1} 歲）退休：每月要存 ${money(later.monthlySaving)} 元。` : "",
            result.runsOut === null ? `只靠現有資產，可以用到 ${input.lifeAge} 歲。` : `只靠現有資產、不再多存，大約 ${result.runsOut} 歲用完。`
        ];
        for (const text of noteTexts.filter(Boolean)) {
            const li = document.createElement("li");
            li.textContent = text;
            notes.append(li);
        }

        if (ui.mode === "retire") {
            const label = `${input.age} → ${input.retireAge} 歲，每月還要存`;
            setReadout(label, money(result.monthlySaving), enough ? `現有資產已足夠，多出 ${money(-result.gap)} 元` : `退休缺口 ${money(result.gap)} 元`);
        }
    }

    function onRetireInput(event) {
        const name = event.target.name;
        if (name in ui.retire) {
            ui.retire[name] = event.target.value;
            saveUi();
            renderRetire();
        }
    }

    // 金額欄位離開時補上千分位，方便看清楚幾個零。
    function onRetireChange(event) {
        const name = event.target.name;
        const value = parse(event.target.value);
        if (RETIRE_MONEY.includes(name) && Number.isFinite(value)) {
            event.target.value = Core.formatNumber(value);
            ui.retire[name] = event.target.value;
            saveUi();
        }
    }

    // ---------- 事件 ----------

    function bind() {
        for (const tab of document.querySelectorAll("[role=tab]")) {
            tab.addEventListener("click", () => setMode(tab.dataset.mode));
        }
        $(".modes").addEventListener("keydown", (event) => {
            const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const next = MODES[(MODES.indexOf(ui.mode) + step + MODES.length) % MODES.length];
            setMode(next);
            document.querySelector(`[role=tab][data-mode="${next}"]`).focus();
        });
        for (const card of document.querySelectorAll("[data-go]")) {
            card.addEventListener("click", () => setMode(card.dataset.go));
        }

        $("#keypad").addEventListener("click", (event) => {
            const key = event.target.closest("[data-key]");
            if (key) press(key.dataset.key);
        });
        document.addEventListener("keydown", onKeydown);

        $("#history").addEventListener("click", (event) => {
            const item = event.target.closest(".history-item");
            if (!item) return;
            calc = Core.useValue(calc, history[Number(item.dataset.index)].value);
            renderCalc();
        });
        $("#clear-history").addEventListener("click", () => {
            history = [];
            historyExpanded = false;
            save(HISTORY_KEY, history);
            renderHistory();
        });
        $("#more-history").addEventListener("click", () => {
            historyExpanded = !historyExpanded;
            renderHistory();
        });
        window.matchMedia("(max-width: 900px)").addEventListener("change", renderHistory);

        $("#cost-form").addEventListener("input", onCostInput);
        $("#cost-form").addEventListener("submit", (event) => event.preventDefault());
        for (const button of document.querySelectorAll("[data-kind]")) {
            button.addEventListener("click", () => {
                if (ui.cost.kind === button.dataset.kind) return;
                ui.cost.kind = button.dataset.kind;
                ui.cost.taxRate = String(Core.TAX_RATE[ui.cost.kind] * 100);
                $("#cost-form").elements.taxRate.value = ui.cost.taxRate;
                syncSeg();
                syncScenarioForm();
                saveUi();
                renderCost();
                renderScenario();
            });
        }
        for (const button of document.querySelectorAll("[data-unit]")) {
            button.addEventListener("click", () => {
                if (ui.cost.unit === button.dataset.unit) return;
                // 切換張／股時把數量換算過去，總股數不變。
                const qty = parse(ui.cost.quantity);
                if (Number.isFinite(qty)) {
                    ui.cost.quantity = String(Core.clean(button.dataset.unit === "share" ? qty * 1000 : qty / 1000));
                    $("#cost-form").elements.quantity.value = ui.cost.quantity;
                }
                ui.cost.unit = button.dataset.unit;
                syncSeg();
                syncScenarioForm();
                saveUi();
                renderCost();
                renderScenario();
            });
        }

        const scenarioPanel = $("#panel-scenario");
        scenarioPanel.addEventListener("input", onScenarioInput);
        scenarioPanel.addEventListener("change", onScenarioChange);
        $("#scenario-form").addEventListener("submit", (event) => event.preventDefault());
        for (const button of document.querySelectorAll("[data-method]")) {
            button.addEventListener("click", () => {
                ui.scenario.method = button.dataset.method;
                syncScenarioForm();
                saveUi();
                renderScenario();
            });
        }
        $("#scenario-rows").addEventListener("click", (event) => {
            const row = event.target.closest(".scn-row");
            if (!row) return;
            ui.scenario.selected = row.dataset.price;
            saveUi();
            renderScenario();
        });

        for (const form of [$("#change-form"), $("#target-form")]) {
            form.addEventListener("input", onChangeInput);
            form.addEventListener("submit", (event) => event.preventDefault());
        }
        $("#recovery-input").addEventListener("input", onChangeInput);

        for (const selector of RETIRE_FORMS) {
            $(selector).addEventListener("input", onRetireInput);
            $(selector).addEventListener("change", onRetireChange);
            $(selector).addEventListener("submit", (event) => event.preventDefault());
        }
    }

    bind();
    syncCostForm();
    syncScenarioForm();
    syncChangeForm();
    syncRetireForm();
    renderRecoveryTable();
    renderHistory();
    renderCost();
    renderScenario();
    renderChange();
    renderRetire();
    setMode(ui.mode);

    // 發佈到 Netlify 的版本（build_netlify.py 會加上 data-standalone）才註冊離線快取。
    if (document.documentElement.hasAttribute("data-standalone") && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(() => {});
    }
})();
