/*
 * 計算機純計算：標準計算機的按鍵狀態、台股交易成本、交易價情境、漲跌幅與退休金。Node 測試與瀏覽器共用。
 * 小數誤差（0.1 + 0.2）用 12 位有效數字收斂，畫面上看不到 0.30000000000000004。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.CalculatorCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const MAX_DIGITS = 15;
    const MAX_HISTORY = 50;
    const OPS = { "+": "+", "-": "−", "*": "×", "/": "÷" };
    const PRECEDENCE = { "+": 1, "-": 1, "*": 2, "/": 2 };

    function clean(value) {
        if (!Number.isFinite(value)) {
            return value;
        }
        const fixed = Number(value.toPrecision(12));
        return Object.is(fixed, -0) ? 0 : fixed;
    }

    // 千分位；小數最多 10 位並去掉尾巴的 0；太大或太小改用科學記號。
    function formatNumber(value, decimals) {
        if (!Number.isFinite(value)) {
            return "—";
        }
        if (decimals !== undefined) {
            return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
        }
        const abs = Math.abs(value);
        if (abs !== 0 && (abs >= 1e15 || abs < 1e-10)) {
            return value.toExponential(6).replace(/\.?0+e/, "e");
        }
        return value.toLocaleString("en-US", { maximumFractionDigits: 10 });
    }

    // 輸入中的數字保留使用者打的樣子（例如「12.」「0.50」），只替整數部分加千分位。
    function formatEntry(text) {
        const negative = text.startsWith("-");
        const body = negative ? text.slice(1) : text;
        const [int, frac] = body.split(".");
        const grouped = Number(int).toLocaleString("en-US");
        return (negative ? "-" : "") + grouped + (frac !== undefined ? "." + frac : "");
    }

    // ---------- 標準計算機 ----------

    // tokens：已確定的「數字、運算子」交錯排列，數字項是 { value, label }。
    // entry：正在輸入的數字字串；fresh 代表下一個數字鍵要重新開始輸入。
    function createCalc() {
        return { tokens: [], entry: "0", entryLabel: null, fresh: true, result: null, expr: "", error: "", repeat: null };
    }

    function evaluate(tokens) {
        const values = [tokens[0].value];
        const ops = [];
        const apply = () => {
            const op = ops.pop();
            const right = values.pop();
            const left = values.pop();
            if (op === "/" && right === 0) {
                throw new Error("無法除以 0");
            }
            const result = op === "+" ? left + right : op === "-" ? left - right : op === "*" ? left * right : left / right;
            values.push(clean(result));
        };
        for (let index = 1; index < tokens.length; index += 2) {
            const op = tokens[index];
            while (ops.length && PRECEDENCE[ops[ops.length - 1]] >= PRECEDENCE[op]) {
                apply();
            }
            ops.push(op);
            values.push(tokens[index + 1].value);
        }
        while (ops.length) {
            apply();
        }
        if (!Number.isFinite(values[0])) {
            throw new Error("數字太大");
        }
        return values[0];
    }

    function entryValue(state) {
        return clean(Number(state.entry));
    }

    function exprText(tokens) {
        return tokens.map((token) => (typeof token === "string" ? OPS[token] : token.label)).join(" ");
    }

    function withEntry(state) {
        return state.tokens.concat({ value: entryValue(state), label: state.entryLabel || formatEntry(state.entry) });
    }

    // 回傳新的狀態；按「=」算出結果時另外回傳 record 給計算紀錄。
    function press(state, key) {
        if (state.error && key !== "AC") {
            state = createCalc();
            if (!/^[0-9.]$/.test(key)) {
                return { state };
            }
        }
        const next = { ...state, tokens: state.tokens.slice() };

        if (/^[0-9]$/.test(key)) {
            if (next.fresh || next.entryLabel) {
                if (next.result !== null && next.tokens.length === 0) {
                    next.expr = "";
                }
                next.entry = key;
                next.entryLabel = null;
                next.fresh = false;
                next.result = null;
            } else if (next.entry.replace(/[-.]/g, "").length < MAX_DIGITS) {
                next.entry = next.entry === "0" ? key : next.entry === "-0" ? "-" + key : next.entry + key;
            }
            return { state: next };
        }

        switch (key) {
        case ".":
            if (next.fresh || next.entryLabel) {
                next.entry = "0.";
                next.entryLabel = null;
                next.fresh = false;
                next.result = null;
            } else if (!next.entry.includes(".")) {
                next.entry += ".";
            }
            return { state: next };

        case "AC":
            return { state: createCalc() };

        case "back":
            if (next.fresh || next.entryLabel) {
                return { state: next };
            }
            next.entry = next.entry.slice(0, -1);
            if (next.entry === "" || next.entry === "-") {
                next.entry = "0";
            }
            return { state: next };

        case "sign":
            if (next.entryLabel) {
                return { state: next };
            }
            next.entry = next.entry.startsWith("-") ? next.entry.slice(1) : "-" + next.entry;
            if (next.result !== null) {
                next.result = entryValue(next);
            }
            return { state: next };

        case "%": {
            // 加減時「1,000 + 10%」代表加上 1,000 的 10%；乘除時 10% 就是 0.1。
            if (next.entryLabel) {
                return { state: next };
            }
            const raw = entryValue(next);
            const lastOp = next.tokens[next.tokens.length - 1];
            let value = clean(raw / 100);
            if (lastOp === "+" || lastOp === "-") {
                try {
                    value = clean(evaluate(next.tokens.slice(0, -1)) * raw / 100);
                } catch (error) {
                    return { state: { ...createCalc(), error: error.message } };
                }
            }
            next.entryLabel = formatEntry(next.entry) + "%";
            next.entry = String(value);
            next.fresh = true;
            next.result = null;
            return { state: next };
        }

        case "+":
        case "-":
        case "*":
        case "/":
            if (next.fresh && !next.entryLabel && next.tokens.length && next.result === null) {
                // 連按運算子：換掉上一個。
                next.tokens[next.tokens.length - 1] = key;
            } else {
                next.tokens = withEntry(next).concat(key);
            }
            next.expr = exprText(next.tokens);
            next.fresh = true;
            next.entryLabel = null;
            next.result = null;
            next.repeat = null;
            return { state: next };

        case "=": {
            let tokens;
            if (next.tokens.length) {
                tokens = withEntry(next);
            } else if (next.repeat) {
                // 再按一次「=」重複上一個運算，例如 ×2 再 ×2。
                tokens = [{ value: entryValue(next), label: formatEntry(next.entry) }, next.repeat.op, next.repeat.operand];
            } else {
                return { state: next };
            }
            let value;
            try {
                value = evaluate(tokens);
            } catch (error) {
                return { state: { ...createCalc(), error: error.message, expr: exprText(tokens) + " =" } };
            }
            const expr = exprText(tokens) + " =";
            const done = createCalc();
            done.entry = String(value);
            done.result = value;
            done.expr = expr;
            if (tokens.length >= 3) {
                done.repeat = { op: tokens[tokens.length - 2], operand: tokens[tokens.length - 1] };
            }
            return { state: done, record: { expr, value } };
        }

        default:
            return { state };
        }
    }

    // 從紀錄帶回一個數字，當成新的輸入。
    function useValue(state, value) {
        const next = { ...state, tokens: state.tokens.slice(), error: "" };
        next.entry = String(clean(value));
        next.entryLabel = null;
        next.fresh = true;
        next.result = null;
        return next;
    }

    function display(state) {
        if (state.error) {
            return { expr: state.expr, main: state.error, error: true };
        }
        let expr = state.expr;
        if (state.tokens.length && !state.fresh) {
            expr = exprText(state.tokens);
        }
        if (state.entryLabel) {
            expr = exprText(withEntry(state));
        }
        const main = state.result !== null ? formatNumber(state.result) : formatEntry(state.entry);
        return { expr, main, error: false };
    }

    function addHistory(list, record) {
        return [{ expr: record.expr, value: record.value }].concat(list).slice(0, MAX_HISTORY);
    }

    function normalizeHistory(raw) {
        if (!Array.isArray(raw)) {
            return [];
        }
        return raw
            .filter((item) => item && typeof item.expr === "string" && Number.isFinite(item.value))
            .slice(0, MAX_HISTORY)
            .map((item) => ({ expr: item.expr.slice(0, 200), value: item.value }));
    }

    // ---------- 台股交易成本 ----------

    const TAX_RATE = { stock: 0.003, etf: 0.001 };

    // 升降單位（2026 年現行）：股票分六級，ETF 50 元以下 0.01、以上 0.05。
    function tickSize(price, kind) {
        if (kind === "etf") {
            return price < 50 ? 0.01 : 0.05;
        }
        if (price < 10) return 0.01;
        if (price < 50) return 0.05;
        if (price < 100) return 0.1;
        if (price < 500) return 0.5;
        if (price < 1000) return 1;
        return 5;
    }

    // 手續費與證交稅都無條件捨去到元；手續費未滿最低金額時以最低金額計。
    function fee(amount, rate, discount, minimum) {
        if (amount <= 0) {
            return 0;
        }
        return Math.max(minimum, Math.floor(clean(amount * rate * discount) + 1e-9));
    }

    function tax(amount, rate) {
        return amount > 0 ? Math.floor(clean(amount * rate) + 1e-9) : 0;
    }

    function sellSide(price, shares, input) {
        const amount = clean(price * shares);
        const sellFee = fee(amount, input.feeRate, input.discount, input.minFee);
        const sellTax = tax(amount, input.taxRate);
        return { amount, fee: sellFee, tax: sellTax, net: clean(amount - sellFee - sellTax) };
    }

    // 找出「賣出淨收入至少 need 元」的最低合法價格：先用公式估，再依升降單位進位並用實際捨去後的費用確認。
    // need 等於買進總成本就是損益兩平價。
    function minSellPrice(need, shares, input) {
        const keep = 1 - input.feeRate * input.discount - input.taxRate;
        if (shares <= 0 || keep <= 0 || !(need > 0)) {
            return null;
        }
        const raw = need / (shares * keep);
        let tick = tickSize(raw, input.kind);
        let price = clean(Math.ceil(clean(raw / tick)) * tick);
        for (let guard = 0; guard < 50 && sellSide(price, shares, input).net < need; guard += 1) {
            tick = tickSize(price, input.kind);
            price = clean(price + tick);
        }
        return { raw, price, tick: tickSize(raw, input.kind) };
    }

    function breakEven(cost, shares, input) {
        return minSellPrice(cost, shares, input);
    }

    // 價格對齊到最近的升降單位。
    function roundTick(price, kind) {
        const tick = tickSize(price, kind);
        return clean(Math.round(clean(price / tick)) * tick);
    }

    // 往上或往下走一檔；往下時用「略低於目前價格」那一級的升降單位（股票 10 元往下是 9.99）。
    function stepTick(price, kind, direction) {
        if (direction > 0) {
            return clean(price + tickSize(price, kind));
        }
        return clean(price - tickSize(clean(price - 1e-6), kind));
    }

    // 價格顯示到升降單位那一位：0.01 → 2 位、0.05 → 2 位、0.1／0.5 → 1 位、1 元以上 → 整數。
    function priceDecimals(price, kind) {
        const tick = tickSize(price, kind);
        return tick < 0.1 ? 2 : tick < 1 ? 1 : 0;
    }

    // input：kind（stock／etf）、buy、sell、quantity、unit（lot 張／share 股）、feeRate、discount（6 折＝0.6）、minFee、taxRate。
    function tradeCost(input) {
        const shares = input.unit === "lot" ? clean(input.quantity * 1000) : input.quantity;
        const valid = [input.buy, input.sell, shares, input.feeRate, input.discount, input.minFee, input.taxRate]
            .every((value) => Number.isFinite(value) && value >= 0) && input.buy > 0 && shares > 0;
        if (!valid) {
            return null;
        }
        const buyAmount = clean(input.buy * shares);
        const buyFee = fee(buyAmount, input.feeRate, input.discount, input.minFee);
        const cost = clean(buyAmount + buyFee);
        const sell = sellSide(input.sell, shares, input);
        const profit = clean(sell.net - cost);
        return {
            shares,
            buyAmount,
            buyFee,
            cost,
            sellAmount: sell.amount,
            sellFee: sell.fee,
            sellTax: sell.tax,
            net: sell.net,
            profit,
            rate: cost > 0 ? profit / cost : 0,
            totalCost: buyFee + sell.fee + sell.tax,
            breakEven: breakEven(cost, shares, input)
        };
    }

    // ---------- 交易價情境 ----------

    const SCENARIO_MAX = 41;

    function costBase(input) {
        const shares = input.unit === "lot" ? clean(input.quantity * 1000) : input.quantity;
        const valid = [input.buy, shares, input.feeRate, input.discount, input.minFee, input.taxRate]
            .every((value) => Number.isFinite(value) && value >= 0) && input.buy > 0 && shares > 0;
        if (!valid) {
            return null;
        }
        const buyAmount = clean(input.buy * shares);
        const buyFee = fee(buyAmount, input.feeRate, input.discount, input.minFee);
        return { shares, buyAmount, buyFee, cost: clean(buyAmount + buyFee) };
    }

    // 依情境方式產生賣出價（都對齊升降單位、由高到低、不重複）。
    // method：pct（從 from% 到 to%，每 step%）、tick（買進價上下各 ticks 檔）、list（自己輸入的價格陣列）。
    // 回傳 { prices } 或 { error }。
    function scenarioPrices(input) {
        const kind = input.kind;
        let prices = [];
        if (input.method === "pct") {
            const { from, to, step } = input;
            if (![from, to, step].every(Number.isFinite) || !(step > 0)) {
                return { error: "百分比範圍請填數字，間隔要大於 0。" };
            }
            const low = Math.min(from, to);
            const high = Math.max(from, to);
            const count = Math.floor(clean((high - low) / step)) + 1;
            if (count > SCENARIO_MAX) {
                return { error: `最多 ${SCENARIO_MAX} 列，請把間隔調大或範圍縮小。` };
            }
            for (let index = 0; index < count; index += 1) {
                const raw = input.buy * (1 + clean(low + step * index) / 100);
                if (raw > 0) prices.push(roundTick(raw, kind));
            }
        } else if (input.method === "tick") {
            const n = input.ticks;
            if (!Number.isInteger(n) || n < 1 || n > 20) {
                return { error: "檔數請填 1～20 的整數。" };
            }
            const center = roundTick(input.buy, kind);
            prices.push(center);
            let up = center;
            let down = center;
            for (let index = 0; index < n; index += 1) {
                up = stepTick(up, kind, 1);
                prices.push(up);
                down = stepTick(down, kind, -1);
                if (down > 0) prices.push(down);
            }
        } else {
            const list = input.list || [];
            if (!list.length) {
                return { error: "請輸入至少一個價格，以逗號分隔。" };
            }
            if (list.some((value) => !(value > 0))) {
                return { error: "價格要是大於 0 的數字。" };
            }
            if (list.length > SCENARIO_MAX) {
                return { error: `最多 ${SCENARIO_MAX} 個價格。` };
            }
            prices = list.map((value) => roundTick(value, kind));
        }
        prices = Array.from(new Set(prices)).sort((a, b) => b - a);
        return { prices };
    }

    // input：交易成本的欄位（kind、buy、quantity、unit、費率）＋ scenarioPrices 的欄位。
    // 回傳每一列的損益，另外把買進價與損益兩平價插進表裡並標出來。
    function scenario(input) {
        const base = costBase(input);
        if (!base) {
            return null;
        }
        const generated = scenarioPrices(input);
        const be = breakEven(base.cost, base.shares, input);
        const buyPrice = roundTick(input.buy, input.kind);
        const prices = new Set(generated.prices || []);
        if (generated.prices) {
            prices.add(buyPrice);
            if (be) prices.add(be.price);
        }
        const rows = Array.from(prices).sort((a, b) => b - a).map((price) => {
            const sell = sellSide(price, base.shares, input);
            const profit = clean(sell.net - base.cost);
            return {
                price,
                change: (price - input.buy) / input.buy,
                net: sell.net,
                profit,
                rate: profit / base.cost,
                isBuy: price === buyPrice,
                isBreakEven: Boolean(be) && price === be.price
            };
        });
        return { ...base, breakEven: be, rows, error: generated.error || "" };
    }

    // 反推賣出價：mode 是 profit（至少賺 value 元）、loss（最多賠 value 元）、rate（報酬率至少 value，小數）。
    function priceFor(input, mode, value) {
        const base = costBase(input);
        if (!base || !Number.isFinite(value) || value < 0) {
            return null;
        }
        const need = mode === "profit" ? base.cost + value
            : mode === "loss" ? base.cost - value
                : base.cost * (1 + value);
        const found = minSellPrice(clean(need), base.shares, input);
        if (!found) {
            return null;
        }
        const sell = sellSide(found.price, base.shares, input);
        const profit = clean(sell.net - base.cost);
        return { price: found.price, profit, rate: profit / base.cost, change: (found.price - input.buy) / input.buy };
    }

    // ---------- 漲跌幅 ----------

    function change(from, to) {
        if (!(from > 0) || !Number.isFinite(to)) {
            return null;
        }
        return { diff: clean(to - from), rate: (to - from) / from };
    }

    function target(base, percent) {
        if (!Number.isFinite(base) || !Number.isFinite(percent)) {
            return null;
        }
        return { up: clean(base * (1 + percent / 100)), down: clean(base * (1 - percent / 100)) };
    }

    // 跌 drop% 之後要漲多少 % 才回到原價。
    function recovery(drop) {
        if (!(drop >= 0) || drop >= 100) {
            return null;
        }
        return (1 / (1 - drop / 100) - 1) * 100;
    }

    // ---------- 退休金 ----------

    // 2026 年（民國 115 年）現行數字：勞保投保薪資上限、勞退月提繳工資上限、法定請領年齡。
    const RETIRE_RULES = {
        laborSalaryMax: 45800,
        laborAge: 65,
        laborEarly: 5,
        laborLate: 5,
        laborStep: 0.04,
        laborMinYears: 15,
        pensionWageMax: 150000,
        pensionEmployer: 0.06,
        pensionSelfMax: 0.06,
        pensionAge: 60
    };

    // 年報酬率換成月報酬率後，算每月平均要存（或可領）多少。
    function monthlyRate(yearRate) {
        return Math.pow(1 + yearRate, 1 / 12) - 1;
    }

    function saving(target, yearRate, months) {
        if (!(target > 0) || months <= 0) {
            return 0;
        }
        const m = monthlyRate(yearRate);
        return Math.abs(m) < 1e-12 ? target / months : target * m / (Math.pow(1 + m, months) - 1);
    }

    function annuity(balance, yearRate, months) {
        if (!(balance > 0) || months <= 0) {
            return 0;
        }
        const m = monthlyRate(yearRate);
        return Math.abs(m) < 1e-12 ? balance / months : balance * m / (1 - Math.pow(1 + m, -months));
    }

    // 勞保老年年金（以現在的錢計）：年資滿 15 年月領，兩式取高，提前或延後每年 ±4%；未滿 15 年只能一次領。
    function laborPension(salary, years, claimAge) {
        const R = RETIRE_RULES;
        const insured = Math.min(salary, R.laborSalaryMax);
        const age = Math.min(Math.max(claimAge, R.laborAge - R.laborEarly), R.laborAge + R.laborLate);
        const factor = clean(1 + (age - R.laborAge) * R.laborStep);
        if (years < R.laborMinYears) {
            return { insured, factor, monthly: 0, lump: clean(insured * years), age };
        }
        const base = Math.max(insured * years * 0.00775 + 3000, insured * years * 0.0155);
        return { insured, factor, monthly: Math.round(base * factor), lump: 0, age };
    }

    // input：年齡與報酬率見 app.js 的 retireInput；比率一律是小數（2% ＝ 0.02）。
    function retirement(input) {
        const R = RETIRE_RULES;
        const ages = [input.age, input.retireAge, input.lifeAge, input.laborClaimAge];
        const numbers = [input.monthlyExpense, input.assets, input.laborSalary, input.laborYears, input.pensionWage, input.pensionBalance];
        const rates = [input.inflation, input.preReturn, input.postReturn, input.pensionReturn];
        const valid = ages.every(Number.isInteger)
            && numbers.every((value) => Number.isFinite(value) && value >= 0)
            && rates.every((value) => Number.isFinite(value) && value > -1)
            && Number.isFinite(input.pensionSelf) && input.pensionSelf >= 0 && input.pensionSelf <= R.pensionSelfMax
            && input.age > 0 && input.retireAge > input.age && input.lifeAge > input.retireAge && input.lifeAge <= 120;
        if (!valid) {
            return null;
        }
        const grow = (years) => Math.pow(1 + input.inflation, years);
        const workYears = input.retireAge - input.age;

        // 勞保：離職後才能請領，所以最早從退休那年開始；金額隨投保薪資與物價調整，視為跟著通膨走。
        const laborStart = Math.max(input.laborClaimAge, input.retireAge);
        const labor = laborPension(input.laborSalary, input.laborYears, laborStart);

        // 勞退：退休前每月提繳，60 歲起把專戶餘額攤到預計活到的年齡月領，金額固定不隨通膨。
        const wage = Math.min(input.pensionWage, R.pensionWageMax);
        const contribution = clean(wage * (R.pensionEmployer + input.pensionSelf));
        const pensionStart = Math.max(R.pensionAge, input.retireAge);
        let pensionBalance = input.pensionBalance;
        for (let age = input.age; age < pensionStart; age += 1) {
            pensionBalance = pensionBalance * (1 + input.pensionReturn) + (age < input.retireAge ? contribution * 12 : 0);
        }
        const pensionMonthly = input.lifeAge > pensionStart ? annuity(pensionBalance, input.pensionReturn, (input.lifeAge - pensionStart) * 12) : 0;

        // 退休後逐年算「生活費 − 勞保 − 勞退」，折現回退休那年就是要準備的總額。
        const shortfall = (age) => {
            const expense = input.monthlyExpense * 12 * grow(age - input.age);
            const laborYear = age >= laborStart ? labor.monthly * 12 * grow(age - input.age) : 0;
            const pensionYear = age >= pensionStart ? pensionMonthly * 12 : 0;
            return Math.max(0, expense - laborYear - pensionYear);
        };
        const discount = (age) => Math.pow(1 + input.postReturn, age - input.retireAge);
        let needed = 0;
        for (let age = input.retireAge; age < input.lifeAge; age += 1) {
            needed += shortfall(age) / discount(age);
        }
        const lump = labor.lump * grow(laborStart - input.age);
        if (laborStart < input.lifeAge) {
            needed = Math.max(0, needed - lump / discount(laborStart));
        }

        const assetsAtRetire = input.assets * Math.pow(1 + input.preReturn, workYears);
        const gap = needed - assetsAtRetire;

        // 只靠現有資產（不再多存）時，錢大約用到幾歲；用得完就回傳 null。
        let balance = assetsAtRetire;
        let runsOut = null;
        for (let age = input.retireAge; age < input.lifeAge; age += 1) {
            balance -= shortfall(age);
            if (age === laborStart) balance += lump;
            if (balance < 0) {
                runsOut = age;
                break;
            }
            balance *= 1 + input.postReturn;
        }

        const first = shortfall(input.retireAge);
        return {
            workYears,
            expenseAtRetire: Math.round(input.monthlyExpense * grow(workYears)),
            labor: {
                ...labor,
                start: laborStart,
                monthlyAtStart: Math.round(labor.monthly * grow(laborStart - input.age)),
                lumpAtStart: Math.round(lump)
            },
            pension: {
                wage,
                contribution,
                start: pensionStart,
                balance: Math.round(pensionBalance),
                monthly: Math.round(pensionMonthly)
            },
            firstMonthly: Math.round(first / 12),
            needed: Math.round(needed),
            assetsAtRetire: Math.round(assetsAtRetire),
            gap: Math.round(gap),
            monthlySaving: Math.ceil(saving(gap, input.preReturn, workYears * 12)),
            fourPercent: Math.round(first / 0.04),
            runsOut
        };
    }

    return {
        OPS,
        TAX_RATE,
        clean,
        formatNumber,
        formatEntry,
        createCalc,
        evaluate,
        press,
        useValue,
        display,
        addHistory,
        normalizeHistory,
        tickSize,
        fee,
        tax,
        tradeCost,
        roundTick,
        stepTick,
        priceDecimals,
        scenarioPrices,
        scenario,
        priceFor,
        change,
        target,
        recovery,
        RETIRE_RULES,
        laborPension,
        retirement
    };
});
