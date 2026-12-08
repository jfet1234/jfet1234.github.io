/*
 * 房貸試算純計算：攤還表、方案彙總、購屋現金、每月支出、提前還款。Node 測試與瀏覽器共用。
 * 內部一律用「元」與浮點數計算，畫面顯示時才四捨五入到整數。
 * 金額欄位在設定裡用「萬」存（使用者習慣），進計算前乘 10,000。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.HouseLoanCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const WAN = 10000;
    const MAX_PLANS = 4;
    const MAX_LOANS = 3;
    const MAX_YEARS = 40;
    const MAX_GRACE = 5;
    const STORAGE_VERSION = 1;

    // 稅費預設（2026-11 查證）：契稅 6%；印花稅 0.1%；登記規費 0.1%＋書狀費；抵押權設定為貸款的 120%、規費 0.1%。
    // 房屋稅：自住 1.2%；全國單一自住且現值在縣市門檻以下 1%（房屋稅 2.0，113 年 7 月起）。地價稅自用 0.2%。
    const RATES = {
        deedTax: 0.06,
        stampTax: 0.001,
        registration: 0.001,
        registrationBook: 80,
        mortgageSetting: 1.2,
        mortgageFee: 0.001,
        houseTaxOptions: [1.2, 1],
        landTax: 0.002
    };

    // 不知道現值時的粗估比例（2026-11 查不到可靠的固定比例，案例約成交價的 4%～15%，只當量級參考）。
    const ESTIMATE = {
        houseValue: 0.12, // 房屋評定現值 ≈（總價 − 車位）× 12%
        landValue: 0.15 // 土地公告現值 ≈ 總價 × 15%
    };

    const FEE_DEFS = [
        { id: "deedTax", name: "契稅", note: "房屋評定現值 × 6%", uses: ["house"] },
        { id: "stampTax", name: "印花稅", note: "（房屋評定現值＋土地公告現值）× 0.1%", uses: ["house", "land"] },
        { id: "registration", name: "移轉登記規費", note: "（房屋評定現值＋土地公告現值）× 0.1%＋書狀費 80 元", uses: ["house", "land"] },
        { id: "mortgageFee", name: "抵押權設定規費", note: "貸款 × 1.2 × 0.1%" },
        { id: "scrivener", name: "代書費", note: "行情約 15,000～30,000 元" },
        { id: "bankFee", name: "銀行開辦費", note: "各銀行不同，首購有時減免" },
        { id: "insurance", name: "火險＋地震險", note: "一年保費，銀行放貸必保" },
        { id: "prepaidMgmt", name: "預繳管理費", note: "建商交屋常預收，月數可改" },
        { id: "moving", name: "搬家", note: "視距離與物品量" }
    ];

    function clampNumber(value, min, max, fallback) {
        const number = Number(value);
        if (!Number.isFinite(number)) {
            return fallback;
        }
        return Math.min(max, Math.max(min, number));
    }

    function round(value) {
        const result = Math.round(value);
        return Object.is(result, -0) ? 0 : result;
    }

    function formatInt(value) {
        if (!Number.isFinite(value)) {
            return "—";
        }
        return round(value).toLocaleString("en-US");
    }

    // 萬：最多兩位小數並去掉尾巴的 0（1,230.4 萬）。
    function formatWan(value) {
        if (!Number.isFinite(value)) {
            return "—";
        }
        return (Math.round(value * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
    }

    function annuity(principal, monthlyRate, periods) {
        if (periods <= 0) {
            return principal;
        }
        if (monthlyRate === 0) {
            return principal / periods;
        }
        return principal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -periods));
    }

    // 利率分段：[{ from: 期數, rate: 年利率% }]，依 from 排序，第一段一律從第 1 期開始。
    function normalizeRates(rates) {
        const list = (Array.isArray(rates) ? rates : [])
            .map((item) => ({
                from: Math.round(clampNumber(item && item.from, 1, MAX_YEARS * 12, 1)),
                rate: clampNumber(item && item.rate, 0, 20, 0)
            }))
            .sort((a, b) => a.from - b.from);
        if (!list.length) {
            return [{ from: 1, rate: 2 }];
        }
        list[0].from = 1;
        return list.filter((item, index) => index === 0 || item.from !== list[index - 1].from);
    }

    function rateAt(rates, period) {
        let rate = rates[0].rate;
        for (const item of rates) {
            if (item.from <= period) {
                rate = item.rate;
            }
        }
        return rate;
    }

    function normalizeLoan(loan, index) {
        const years = Math.round(clampNumber(loan && loan.years, 1, MAX_YEARS, 30));
        const grace = Math.round(clampNumber(loan && loan.grace, 0, Math.min(MAX_GRACE, years - 1), 0));
        return {
            name: String((loan && loan.name) || `貸款 ${index + 1}`).slice(0, 20),
            amount: clampNumber(loan && loan.amount, 0, 100000, 0),
            years,
            grace,
            method: loan && loan.method === "principal" ? "principal" : "equal",
            rates: normalizeRates(loan && loan.rates)
        };
    }

    /*
     * 單筆貸款攤還表。
     * - 寬限期內只繳利息。
     * - 本息平均：寬限期結束、利率改變、提前還款（降低月付）時，用剩餘本金與剩餘期數重算月付。
     * - 本金平均：每期本金固定＝本金 ÷ 攤還期數；提前還款（降低月付）後重算每期本金。
     * - prepay：{ after: 繳完第幾期後, amount: 元, mode: "shorten"｜"lower" }。
     *   縮短年限：月付（或每期本金）不變，算出新的最後一期；之後利率改變時以新的期數重算。
     */
    function amortize(loanInput, prepay) {
        const loan = normalizeLoan(loanInput, 0);
        const principal = loan.amount * WAN;
        const rows = [];
        if (principal <= 0) {
            return rows;
        }
        const gracePeriods = loan.grace * 12;
        let end = loan.years * 12;
        let balance = principal;
        let payment = 0;
        let fixedPrincipal = principal / (end - gracePeriods);
        let lastRate = null;
        let recompute = true;
        for (let period = 1; period <= end && balance > 0.005; period += 1) {
            const annual = rateAt(loan.rates, period);
            const monthly = annual / 1200;
            const interest = balance * monthly;
            let principalPaid = 0;
            if (period > gracePeriods) {
                if (loan.method === "equal") {
                    if (recompute || annual !== lastRate) {
                        payment = annuity(balance, monthly, end - period + 1);
                        recompute = false;
                    }
                    principalPaid = payment - interest;
                } else {
                    principalPaid = fixedPrincipal;
                }
                if (period === end || principalPaid > balance) {
                    principalPaid = balance;
                }
            }
            lastRate = annual;
            balance -= principalPaid;
            if (balance < 0.005) {
                balance = 0;
            }
            const row = { period, rate: annual, payment: principalPaid + interest, principal: principalPaid, interest, balance, prepaid: 0 };
            rows.push(row);

            if (prepay && period === prepay.after && balance > 0) {
                const paid = Math.min(balance, Math.max(0, prepay.amount));
                balance -= paid;
                row.prepaid = paid;
                row.balance = balance;
                if (balance < 0.005) {
                    balance = 0;
                    row.balance = 0;
                    break;
                }
                const inGrace = period < gracePeriods;
                if (prepay.mode === "shorten" && !inGrace) {
                    if (loan.method === "equal") {
                        const next = rateAt(loan.rates, period + 1) / 1200;
                        const remaining = next === 0
                            ? Math.ceil(balance / payment)
                            : Math.ceil(-Math.log(1 - balance * next / payment) / Math.log(1 + next));
                        end = period + Math.max(1, remaining);
                    } else {
                        end = period + Math.max(1, Math.ceil(balance / fixedPrincipal - 1e-9));
                    }
                } else if (loan.method === "equal") {
                    recompute = true;
                } else {
                    const start = Math.max(period, gracePeriods);
                    fixedPrincipal = balance / (end - start);
                }
            }
        }
        return rows;
    }

    function totals(rows) {
        let interest = 0;
        let paid = 0;
        for (const row of rows) {
            interest += row.interest;
            paid += row.payment + row.prepaid;
        }
        return { interest, paid };
    }

    function normalizePlan(plan, index) {
        const loans = (Array.isArray(plan && plan.loans) ? plan.loans : []).slice(0, MAX_LOANS).map(normalizeLoan);
        return {
            id: String((plan && plan.id) || `p${index + 1}`),
            name: String((plan && plan.name) || `方案 ${index + 1}`).slice(0, 30),
            loans: loans.length ? loans : [normalizeLoan({ name: "房貸", amount: 1000, years: 30, rates: [{ from: 1, rate: 2.2 }] }, 0)]
        };
    }

    // 方案：各筆貸款的攤還表，每期相加。
    function planSchedule(planInput) {
        const plan = normalizePlan(planInput, 0);
        const perLoan = plan.loans.map((loan) => amortize(loan));
        const length = Math.max(0, ...perLoan.map((rows) => rows.length));
        const rows = [];
        for (let i = 0; i < length; i += 1) {
            const row = { period: i + 1, payment: 0, principal: 0, interest: 0, balance: 0, loans: [] };
            perLoan.forEach((loanRows) => {
                const item = loanRows[i];
                row.loans.push(item ? item.payment : 0);
                if (item) {
                    row.payment += item.payment;
                    row.principal += item.principal;
                    row.interest += item.interest;
                    row.balance += item.balance;
                }
            });
            rows.push(row);
        }
        return { plan, perLoan, rows };
    }

    function loanTotal(plan) {
        return plan.loans.reduce((sum, loan) => sum + loan.amount, 0);
    }

    // 方案摘要：首月、寬限期後、最高、最後月付，總利息、總還款，以及走勢圖上的轉折點。
    function summarize(planInput) {
        const { plan, perLoan, rows } = planSchedule(planInput);
        const interest = rows.reduce((sum, row) => sum + row.interest, 0);
        const principal = loanTotal(plan) * WAN;
        const maxGrace = Math.max(0, ...plan.loans.map((loan) => loan.grace));
        const afterGracePeriod = maxGrace > 0 ? maxGrace * 12 + 1 : null;
        const events = [];
        plan.loans.forEach((loan, index) => {
            if (loan.grace > 0) {
                events.push({ period: loan.grace * 12, label: `${loan.name}寬限期結束` });
            }
            const length = perLoan[index].length;
            if (length && length < rows.length) {
                events.push({ period: length, label: `${loan.name}還清` });
            }
        });
        return {
            plan,
            rows,
            periods: rows.length,
            loanAmount: principal,
            firstPayment: rows.length ? rows[0].payment : 0,
            afterGracePeriod,
            afterGracePayment: afterGracePeriod && rows[afterGracePeriod - 1] ? rows[afterGracePeriod - 1].payment : null,
            maxPayment: Math.max(0, ...rows.map((row) => row.payment)),
            lastPayment: rows.length ? rows[rows.length - 1].payment : 0,
            totalInterest: interest,
            totalPaid: principal + interest,
            loanFirst: perLoan.map((loanRows) => (loanRows.length ? loanRows[0].payment : 0)),
            events
        };
    }

    // 比較：最省利息、首月最低（只有一個方案時不標）。用四捨五入後的金額比，同額取前面的方案。
    function compare(plans) {
        const summaries = plans.map((plan) => summarize(plan));
        const badges = {};
        if (summaries.length > 1) {
            const pick = (key) => summaries.reduce((best, item) => (round(item[key]) < round(best[key]) ? item : best)).plan.id;
            badges.leastInterest = pick("totalInterest");
            badges.lowestFirst = pick("firstPayment");
        }
        return { summaries, badges };
    }

    // 每年小計：本金、利息、年底餘額。
    function yearly(rows) {
        const years = [];
        rows.forEach((row) => {
            const index = Math.floor((row.period - 1) / 12);
            if (!years[index]) {
                years[index] = { year: index + 1, payment: 0, principal: 0, interest: 0, balance: 0, periods: 0 };
            }
            const year = years[index];
            year.payment += row.payment;
            year.principal += row.principal;
            year.interest += row.interest;
            year.balance = row.balance;
            year.periods += 1;
        });
        return years;
    }

    // 實際用來算稅的現值（萬）：勾了「不知道」就用粗估。
    function taxValues(house) {
        const houseEstimated = Boolean(house.houseValueUnknown);
        const landEstimated = Boolean(house.landValueUnknown);
        return {
            houseValue: houseEstimated ? Math.round(Math.max(0, house.totalPrice - house.parkingPrice) * ESTIMATE.houseValue) : house.houseValue,
            landValue: landEstimated ? Math.round(house.totalPrice * ESTIMATE.landValue) : house.landValue,
            houseEstimated,
            landEstimated
        };
    }

    function isEstimated(uses, values) {
        return (uses || []).some((key) => (key === "house" ? values.houseEstimated : values.landEstimated));
    }

    const MONTHLY_EDITABLE = ["mgmt", "houseTax", "landTax"];

    function monthlyCosts(house, costs, summary) {
        const values = taxValues(house);
        const houseValue = values.houseValue * WAN;
        const landValue = values.landValue * WAN;
        const houseTaxRate = RATES.houseTaxOptions.includes(Number(costs.houseTaxRate)) ? Number(costs.houseTaxRate) : 1.2;
        const overrides = costs.monthlyOverrides || {};
        const items = [
            { id: "mortgage", name: "房貸", auto: round(summary ? summary.firstPayment : 0), note: "所選方案的首月月付" },
            { id: "mgmt", name: "管理費", auto: round(house.area * house.mgmtPerPing), note: "權狀坪數 × 每坪管理費" },
            { id: "houseTax", name: "房屋稅", auto: round(houseValue * houseTaxRate / 100 / 12), note: `房屋評定現值 × ${houseTaxRate}% ÷ 12`, uses: ["house"] },
            { id: "landTax", name: "地價稅", auto: round(landValue * RATES.landTax / 12), note: "土地公告現值 × 0.2% ÷ 12；實際用公告地價算，通常比較低，拿到稅單後改成實際金額", uses: ["land"], rough: true },
            { id: "insuranceMonthly", name: "保險", auto: round(feeAuto("insurance", house, costs, 0) / 12), note: "火險＋地震險年費 ÷ 12" }
        ].map((item) => {
            const editable = MONTHLY_EDITABLE.includes(item.id);
            const edited = editable && Number.isFinite(overrides[item.id]);
            return {
                ...item,
                editable,
                edited,
                amount: edited ? round(overrides[item.id]) : item.auto,
                estimated: !edited && isEstimated(item.uses, values)
            };
        });
        return { items, total: items.reduce((sum, item) => sum + item.amount, 0), houseTaxRate, values };
    }

    function feeAuto(id, house, costs, loanAmount) {
        const values = taxValues(house);
        const houseValue = values.houseValue * WAN;
        const landValue = values.landValue * WAN;
        switch (id) {
            case "deedTax":
                return houseValue * RATES.deedTax;
            case "stampTax":
                return (houseValue + landValue) * RATES.stampTax;
            case "registration":
                return (houseValue + landValue) * RATES.registration + RATES.registrationBook;
            case "mortgageFee":
                return loanAmount * RATES.mortgageSetting * RATES.mortgageFee;
            case "scrivener":
                return 20000;
            case "bankFee":
                return 5000;
            case "insurance":
                return costs.overrides && Number.isFinite(costs.overrides.insurance) ? costs.overrides.insurance : 10000;
            case "prepaidMgmt":
                return house.area * house.mgmtPerPing * clampNumber(costs.prepaidMgmtMonths, 0, 24, 6);
            case "moving":
                return 10000;
            default:
                return 0;
        }
    }

    /*
     * 交屋前要準備的現金：自備款＋稅費（可改金額、可自訂項目）＋裝潢＋緊急預備金（每月總支出 × 月數）。
     * 自備款＝總價 − 所選方案的貸款合計。
     */
    function cashNeeded(house, costs, summary) {
        const overrides = costs.overrides || {};
        const loanAmount = summary ? summary.loanAmount : 0;
        const downPayment = Math.max(0, house.totalPrice * WAN - loanAmount);
        const values = taxValues(house);
        const fees = FEE_DEFS.map((def) => {
            const auto = round(feeAuto(def.id, house, costs, loanAmount));
            const edited = Number.isFinite(overrides[def.id]);
            return { ...def, auto, amount: edited ? round(overrides[def.id]) : auto, edited, estimated: !edited && isEstimated(def.uses, values) };
        });
        const custom = (costs.custom || []).map((item) => ({ id: item.id, name: item.name, amount: round(item.amount), custom: true }));
        const feeTotal = [...fees, ...custom].reduce((sum, item) => sum + item.amount, 0);
        const monthly = monthlyCosts(house, costs, summary);
        const renovation = round(clampNumber(costs.renovation, 0, 100000, 0) * WAN);
        const emergencyMonths = clampNumber(costs.emergencyMonths, 0, 36, 6);
        const emergency = round(monthly.total * emergencyMonths);
        const total = round(downPayment) + feeTotal + renovation + emergency;
        return { downPayment: round(downPayment), fees, custom, feeTotal, renovation, emergency, emergencyMonths, monthly, total };
    }

    /*
     * 提前還款：對方案中的一筆貸款，在繳完第 after 期後一次還 amount 元，比較「縮短年限」與「降低月付」。
     */
    function prepayment(planInput, loanIndex, after, amount) {
        const plan = normalizePlan(planInput, 0);
        const loan = plan.loans[Math.min(Math.max(0, loanIndex), plan.loans.length - 1)];
        const base = amortize(loan);
        if (!base.length) {
            return null;
        }
        const at = Math.round(clampNumber(after, 1, base.length - 1, 1));
        const balanceBefore = base[at - 1].balance;
        const pay = Math.min(balanceBefore, Math.max(0, amount));
        const baseTotals = totals(base);
        const run = (mode) => {
            const rows = amortize(loan, { after: at, amount: pay, mode });
            const result = totals(rows);
            const next = rows[at] || null;
            return {
                mode,
                rows,
                endPeriod: rows.length,
                remaining: rows.length - at,
                payment: next ? next.payment : 0,
                interest: result.interest,
                saved: baseTotals.interest - result.interest
            };
        };
        const otherFirst = (period) => {
            const others = plan.loans.filter((item) => item !== loan).map((item) => amortize(item));
            return others.reduce((sum, rows) => sum + (rows[period - 1] ? rows[period - 1].payment : 0), 0);
        };
        const nextPeriod = at + 1;
        const shorten = run("shorten");
        const lower = run("lower");
        return {
            loan,
            after: at,
            amount: pay,
            balanceBefore,
            balanceAfter: balanceBefore - pay,
            base: { rows: base, endPeriod: base.length, remaining: base.length - at, payment: base[at] ? base[at].payment : 0, interest: baseTotals.interest },
            shorten,
            lower,
            planPaymentBefore: (base[at] ? base[at].payment : 0) + otherFirst(nextPeriod),
            planPaymentLower: lower.payment + otherFirst(nextPeriod)
        };
    }

    function periodsToText(periods) {
        const years = Math.floor(periods / 12);
        const months = periods % 12;
        if (!years) {
            return `${months} 個月`;
        }
        return months ? `${years} 年 ${months} 個月` : `${years} 年`;
    }

    function loanLabel(loan) {
        const rates = loan.rates.length > 1
            ? loan.rates.map((item) => `${item.rate}%`).join("→")
            : `${loan.rates[0].rate}%`;
        const parts = [`${formatWan(loan.amount)} 萬`, rates, `${loan.years} 年`];
        if (loan.grace) {
            parts.push(`寬限 ${loan.grace} 年`);
        }
        parts.push(loan.method === "equal" ? "本息平均" : "本金平均");
        return parts.join("｜");
    }

    // ---- 設定（存在 localStorage，匯出／匯入 JSON） ----

    function defaultState() {
        const xinqingan = (years, grace, method) => ({ name: "新青安", amount: 1000, years, grace, method, rates: [{ from: 1, rate: 1.775 }] });
        const first = (method) => ({ name: "首購", amount: 200, years: 30, grace: 0, method, rates: [{ from: 1, rate: 2.224 }] });
        return {
            version: STORAGE_VERSION,
            house: {
                name: "範例：新成屋 3 房",
                totalPrice: 1500,
                parkingPrice: 200,
                area: 30,
                mgmtPerPing: 80,
                houseValue: 180,
                landValue: 280,
                houseValueUnknown: false,
                landValueUnknown: false,
                loanRatio: 80
            },
            plans: [
                { id: "a", name: "都 30 年本息", loans: [xinqingan(30, 0, "equal"), first("equal")] },
                { id: "b", name: "新青安 40 年＋寬限 3 年", loans: [xinqingan(40, 3, "equal"), first("equal")] },
                { id: "c", name: "都 30 年本金平均", loans: [xinqingan(30, 0, "principal"), first("principal")] }
            ],
            selected: "a",
            costs: {
                overrides: {},
                monthlyOverrides: {},
                custom: [],
                renovation: 80,
                emergencyMonths: 6,
                prepaidMgmtMonths: 6,
                houseTaxRate: 1.2
            },
            prepay: { planId: "a", loanIndex: 1, afterYears: 5, amount: 100 }
        };
    }

    function normalizeState(input) {
        const base = defaultState();
        if (!input || typeof input !== "object") {
            return base;
        }
        const house = { ...base.house };
        const sourceHouse = input.house || {};
        house.name = String(sourceHouse.name ?? house.name).slice(0, 40);
        house.totalPrice = clampNumber(sourceHouse.totalPrice, 0, 100000, house.totalPrice);
        house.parkingPrice = clampNumber(sourceHouse.parkingPrice, 0, house.totalPrice, Math.min(house.parkingPrice, house.totalPrice));
        house.area = clampNumber(sourceHouse.area, 0, 1000, house.area);
        house.mgmtPerPing = clampNumber(sourceHouse.mgmtPerPing, 0, 1000, house.mgmtPerPing);
        house.houseValue = clampNumber(sourceHouse.houseValue, 0, 100000, house.houseValue);
        house.landValue = clampNumber(sourceHouse.landValue, 0, 100000, house.landValue);
        house.loanRatio = clampNumber(sourceHouse.loanRatio, 0, 100, house.loanRatio);
        house.houseValueUnknown = sourceHouse.houseValueUnknown === true;
        house.landValueUnknown = sourceHouse.landValueUnknown === true;
        const plans = (Array.isArray(input.plans) ? input.plans : base.plans).slice(0, MAX_PLANS).map(normalizePlan);
        const seen = new Set();
        plans.forEach((plan, index) => {
            if (seen.has(plan.id)) {
                plan.id = `p${Date.now().toString(36)}${index}`;
            }
            seen.add(plan.id);
        });
        if (!plans.length) {
            plans.push(...base.plans.map(normalizePlan));
        }
        const selected = plans.some((plan) => plan.id === input.selected) ? input.selected : plans[0].id;
        const sourceCosts = input.costs || {};
        const overrides = {};
        Object.entries(sourceCosts.overrides || {}).forEach(([key, value]) => {
            if (FEE_DEFS.some((def) => def.id === key) && Number.isFinite(Number(value))) {
                overrides[key] = Math.max(0, Number(value));
            }
        });
        const monthlyOverrides = {};
        Object.entries(sourceCosts.monthlyOverrides || {}).forEach(([key, value]) => {
            if (MONTHLY_EDITABLE.includes(key) && Number.isFinite(Number(value))) {
                monthlyOverrides[key] = Math.max(0, Number(value));
            }
        });
        const custom = (Array.isArray(sourceCosts.custom) ? sourceCosts.custom : []).slice(0, 20).map((item, index) => ({
            id: String(item.id || `c${index + 1}`),
            name: String(item.name || "其他").slice(0, 20),
            amount: clampNumber(item.amount, 0, 1e9, 0)
        }));
        const costs = {
            overrides,
            monthlyOverrides,
            custom,
            renovation: clampNumber(sourceCosts.renovation, 0, 100000, base.costs.renovation),
            emergencyMonths: clampNumber(sourceCosts.emergencyMonths, 0, 36, base.costs.emergencyMonths),
            prepaidMgmtMonths: clampNumber(sourceCosts.prepaidMgmtMonths, 0, 24, base.costs.prepaidMgmtMonths),
            houseTaxRate: RATES.houseTaxOptions.includes(Number(sourceCosts.houseTaxRate)) ? Number(sourceCosts.houseTaxRate) : base.costs.houseTaxRate
        };
        const sourcePrepay = input.prepay || {};
        const prepay = {
            planId: plans.some((plan) => plan.id === sourcePrepay.planId) ? sourcePrepay.planId : selected,
            loanIndex: Math.round(clampNumber(sourcePrepay.loanIndex, 0, MAX_LOANS - 1, 0)),
            afterYears: Math.round(clampNumber(sourcePrepay.afterYears, 1, MAX_YEARS - 1, 5)),
            amount: clampNumber(sourcePrepay.amount, 0, 100000, 100)
        };
        return { version: STORAGE_VERSION, house, plans, selected, costs, prepay };
    }

    function loanRatioAmount(house) {
        return house.totalPrice * house.loanRatio / 100;
    }

    function csvEscape(value) {
        const text = String(value);
        return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    // 攤還明細 CSV：每期合計＋各筆貸款的月付。開頭加 BOM 讓 Excel 認得 UTF-8。
    function scheduleCsv(summary) {
        const loanNames = summary.plan.loans.map((loan) => `${loan.name}月付`);
        const lines = [["期數", "月付", "本金", "利息", "剩餘本金", ...loanNames].map(csvEscape).join(",")];
        summary.rows.forEach((row) => {
            lines.push([row.period, round(row.payment), round(row.principal), round(row.interest), round(row.balance), ...row.loans.map(round)].join(","));
        });
        return "﻿" + lines.join("\n") + "\n";
    }

    return {
        WAN,
        MAX_PLANS,
        MAX_LOANS,
        MAX_YEARS,
        MAX_GRACE,
        RATES,
        ESTIMATE,
        FEE_DEFS,
        MONTHLY_EDITABLE,
        taxValues,
        round,
        formatInt,
        formatWan,
        annuity,
        normalizeRates,
        normalizeLoan,
        normalizePlan,
        amortize,
        planSchedule,
        summarize,
        compare,
        yearly,
        monthlyCosts,
        cashNeeded,
        prepayment,
        periodsToText,
        loanLabel,
        loanTotal,
        loanRatioAmount,
        defaultState,
        normalizeState,
        scheduleCsv
    };
});
