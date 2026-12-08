/*
 * 算台數分頁：快速／完整／選牌自動算三種輸入方式、結果卡、家規設定抽屜。
 * 記分板可以呼叫 UI.calc.link() 帶入「誰胡、怎麼胡」，算完按「記到牌局」把台數送回去。
 */
(function () {
    "use strict";

    const UI = window.MahjongTwUI;
    const { Core, $, settings, tileHtml, escapeHtml, money, icon } = UI;
    const CONTEXT_FIELDS = ["winnerIsDealer", "seatWind", "roundWind", "streak", "winType", "discarderIsDealer"];
    // 快速模式藏起來、但仍然算進去的選項（捷徑按鈕能直接改的不算）
    const MORE_FIELDS = ["pair", "qiqiangyi", "concealedPungs", "gangshang", "haidi", "hedi", "qianggang", "renhu", "tianting", "diting"];
    const MODE_NAMES = { quick: "快速模式", full: "完整模式", pick: "選牌自動算" };
    const TARGET_HINTS = {
        hand: "點牌放進手牌，點已選的牌可以拿掉。",
        win: "點一張牌當作胡的那張。",
        chow: "點順子最小的那張（吃三四五萬就點三萬）。",
        pung: "點要碰的那張牌。",
        kong: "點明槓的那張牌。",
        ankong: "點暗槓的那張牌（暗槓不影響門清）。"
    };
    const MELD_SIZE = { chow: 3, pung: 3, kong: 4, ankong: 4 };
    const EXPOSURE_TEXT = { closed: "門清", open: "有吃碰", allOpen: "全求人（單吊）" };
    const SUIT_TEXT = { mixed: "", hun: "混一色", qing: "清一色", zi: "字一色" };
    const WAIT_KINDS = { two: "two", double: "two", single: "single", edge: "single", middle: "single" };
    const TIMING = [["gangshang", "槓上開花"], ["haidi", "海底撈月"], ["hedi", "河底撈魚"], ["qianggang", "搶槓"], ["tianhu", "天胡"], ["dihu", "地胡"], ["renhu", "人胡"], ["tianting", "天聽"], ["diting", "地聽"]];
    // 快速模式的「其他牌型或特殊情況」：按一下直接設定好對應的選項
    const SHORTCUTS = [
        ["tianhu", "天胡"], ["dihu", "地胡"], ["dasixi", "大四喜"], ["dasanyuan", "大三元"], ["xiaosixi", "小四喜"], ["xiaosanyuan", "小三元"],
        ["qing", "清一色"], ["hun", "混一色"], ["pengpeng", "碰碰胡"], ["pinghu", "平胡"]
    ];

    let input = { ...Core.defaultInput(), waitKind: "two" };
    let picker = emptyPicker();
    let link = null;
    let deleteArmed = false;

    function emptyPicker() {
        return { concealed: [], melds: [], win: null, flowers: [], target: "hand" };
    }

    function tai() {
        return UI.profile().tai;
    }

    function options() {
        return UI.profile().options;
    }

    function parseValue(value) {
        if (value === "true") return true;
        if (value === "false") return false;
        if (/^\d+$/.test(value)) return Number(value);
        return value;
    }

    // 台灣麻將的門風跟著莊家走：莊家一定是東，東位一定是莊家
    function setInput(name, value) {
        input[name] = value;
        if (name === "winnerIsDealer") {
            if (value) {
                input.seatWind = "東";
                input.discarderIsDealer = false;
            } else if (input.seatWind === "東") {
                input.seatWind = "南";
            }
        }
        if (name === "seatWind") {
            input.winnerIsDealer = value === "東";
            if (input.winnerIsDealer) input.discarderIsDealer = false;
        }
        if (name === "waitKind") input.wait = WAIT_KINDS[value];
        if (name === "exposure" && value === "allOpen") {
            input.waitKind = "single";
            input.wait = "single";
        }
        render();
    }

    function shortcutActive(id) {
        const winds = input.windPungs.length;
        const dragons = input.dragonPungs.length;
        if (id === "dasixi") return winds === 4;
        if (id === "dasanyuan") return dragons === 3;
        if (id === "xiaosixi") return winds === 3 && Core.WINDS.includes(input.pair);
        if (id === "xiaosanyuan") return dragons === 2 && Core.DRAGONS.includes(input.pair);
        if (id === "qing" || id === "hun") return input.suit === id;
        return Boolean(input[id]);
    }

    function applyShortcut(id) {
        const on = !shortcutActive(id);
        if (id === "dasixi") input.windPungs = on ? Core.WINDS.slice() : [];
        if (id === "dasanyuan") input.dragonPungs = on ? Core.DRAGONS.slice() : [];
        if (id === "xiaosixi") {
            input.windPungs = on ? ["東", "南", "西"] : [];
            input.pair = on ? "北" : "";
        }
        if (id === "xiaosanyuan") {
            input.dragonPungs = on ? ["中", "發"] : [];
            input.pair = on ? "白" : "";
        }
        if (id === "qing" || id === "hun") input.suit = on ? id : "mixed";
        if (["tianhu", "dihu", "pengpeng", "pinghu"].includes(id)) input[id] = on;
        // 天胡、地胡一定是自摸；天胡是莊家、地胡是閒家
        if (on && ["tianhu", "dihu"].includes(id) && !link) input.winType = "self";
        if (on && id === "tianhu" && !link) setInput("winnerIsDealer", true);
        else if (on && id === "dihu" && !link) setInput("winnerIsDealer", false);
        else render();
    }

    function checkDot() {
        return `<span class="check-dot">${icon("check")}</span>`;
    }

    function buildForm() {
        document.querySelectorAll("#calc-form .chips.with-check button").forEach((button) => button.insertAdjacentHTML("afterbegin", checkDot()));
        $("honor-picks").innerHTML = Core.HONORS.map((tile) => `<button type="button" class="tile-pick" data-honor="${tile}" aria-pressed="false" aria-label="${tile}刻子">${tileHtml(tile)}</button>`).join("");
        $("pair-picks").innerHTML = [["", "數牌"], ...Core.HONORS.map((tile) => [tile, tile])].map(([value, label]) => `<button type="button" data-value="${value}">${label}</button>`).join("");
        $("flower-picks").innerHTML = Core.FLOWERS.map((tile) => `<button type="button" class="tile-pick" data-flower="${tile}" aria-pressed="false" aria-label="${tile}">${tileHtml(tile)}</button>`).join("");
        $("shortcut-chips").innerHTML = SHORTCUTS.map(([id, label]) => `<button type="button" class="chip" data-shortcut="${id}">${label}</button>`).join("");
        document.querySelectorAll(".timing-chips").forEach((box) => {
            box.innerHTML = TIMING.map(([id, label]) => `<button type="button" class="chip toggle" data-toggle="${id}" data-rule-gate="${id}">${label}</button>`).join("");
        });
        const rows = [["m", "萬", Core.ALL_TILES.slice(0, 9)], ["p", "筒", Core.ALL_TILES.slice(9, 18)], ["s", "條", Core.ALL_TILES.slice(18, 27)], ["z", "字", Core.HONORS], ["f", "花", Core.FLOWERS]];
        $("pick-palette").innerHTML = rows.map(([key, label, tiles]) => `<div class="palette-row" data-row="${key}"><span>${label}</span><div>${tiles.map((tile) => `<button type="button" class="palette-tile" data-palette="${tile}" aria-label="${Core.tileName(tile)}">${tileHtml(tile)}</button>`).join("")}</div></div>`).join("");
        document.querySelector("[data-ctx='streak']").innerHTML = Array.from({ length: 21 }, (_, count) => `<option value="${count}">${count ? `連莊 ${count}` : "沒有連莊"}</option>`).join("");
        $("option-settings").innerHTML = Core.OPTIONS.map((option) => `<label class="check"><input type="checkbox" data-option="${option.id}"> <span>${option.name}<small>${option.desc}</small></span></label>`).join("");
        $("tai-settings").innerHTML = Core.RULE_GROUPS.map((group) => `<div class="tai-group"><h5>${group}</h5>${Core.RULES.filter((rule) => rule.group === group).map((rule) => `<label><span>${rule.name}${rule.unit ? `<small>（${rule.unit}）</small>` : ""}</span><input type="number" min="0" max="99" inputmode="numeric" data-rule="${rule.id}" aria-label="${rule.name}台數"></label>`).join("")}</div>`).join("");
    }

    // ---------- 選牌 ----------

    function pickerNeed() {
        return 16 - 3 * picker.melds.length;
    }

    function usedCount(tile) {
        const all = [...picker.concealed, ...picker.melds.flatMap((meld) => meld.tiles), ...(picker.win ? [picker.win] : [])];
        return all.filter((item) => item === tile).length;
    }

    function meldTiles(type, tile) {
        if (type === "chow") {
            if (!Core.isSuited(tile) || Number(tile[1]) > 7) return null;
            return [0, 1, 2].map((offset) => `${tile[0]}${Number(tile[1]) + offset}`);
        }
        return Array(MELD_SIZE[type]).fill(tile);
    }

    // 這張牌在目前的放置目標下能不能點
    function canPlace(tile) {
        if (Core.isFlower(tile)) return !picker.flowers.includes(tile);
        if (picker.target === "hand") return picker.concealed.length < pickerNeed() && usedCount(tile) < 4;
        if (picker.target === "win") return usedCount(tile) - (picker.win === tile ? 1 : 0) < 4;
        if (picker.melds.length >= 5 || picker.concealed.length > pickerNeed() - 3) return false;
        const tiles = meldTiles(picker.target, tile);
        if (!tiles) return false;
        return tiles.every((item) => usedCount(item) + tiles.filter((other) => other === item).length <= 4);
    }

    function place(tile) {
        if (Core.isFlower(tile)) {
            picker.flowers = Core.sortTiles([...picker.flowers, tile]);
        } else if (picker.target === "hand") {
            picker.concealed = Core.sortTiles([...picker.concealed, tile]);
            if (picker.concealed.length === pickerNeed() && !picker.win) picker.target = "win";
        } else if (picker.target === "win") {
            picker.win = tile;
            picker.target = "hand";
        } else {
            picker.melds.push({ type: picker.target, tiles: meldTiles(picker.target, tile) });
            picker.target = "hand";
        }
        render();
    }

    function removeFromPicker(kind, index) {
        if (kind === "hand") picker.concealed.splice(index, 1);
        if (kind === "meld") picker.melds.splice(index, 1);
        if (kind === "win") picker.win = null;
        if (kind === "flower") picker.flowers.splice(index, 1);
        render();
    }

    function removable(kind, index, inner, label) {
        return `<button type="button" class="remove-tile" data-remove="${kind}" data-index="${index}" aria-label="拿掉${label}">${inner}</button>`;
    }

    const EMPTY_SLOT = "<span class=\"slot-empty\">還沒選</span>";

    function renderPicker(analysis) {
        document.querySelectorAll("#pick-target button").forEach((button) => {
            const active = button.dataset.value === picker.target;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
            if (MELD_SIZE[button.dataset.value]) button.disabled = picker.melds.length >= 5 || picker.concealed.length > pickerNeed() - 3;
        });
        $("pick-melds-label").textContent = `吃碰槓（已放 ${picker.melds.length} 組）`;
        $("pick-melds").innerHTML = picker.melds.map((meld, index) => removable("meld", index, `<span class="tile-group">${meld.tiles.map((tile) => tileHtml(tile)).join("")}</span><small>${Core.MELD_TYPES[meld.type]}</small>`, `${Core.MELD_TYPES[meld.type]}${Core.tileName(meld.tiles[0])}`)).join("") || "<span class=\"slot-empty\">沒有</span>";
        $("pick-hand-label").textContent = `手牌 ${picker.concealed.length} / ${pickerNeed()}`;
        $("pick-hand").innerHTML = picker.concealed.map((tile, index) => removable("hand", index, tileHtml(tile), Core.tileName(tile))).join("") || EMPTY_SLOT;
        $("pick-win").innerHTML = picker.win ? removable("win", 0, tileHtml(picker.win, "win"), Core.tileName(picker.win)) : EMPTY_SLOT;
        $("pick-flowers-label").textContent = `花（${picker.flowers.length} 張）`;
        $("pick-flowers").innerHTML = picker.flowers.map((tile, index) => removable("flower", index, tileHtml(tile), tile)).join("") || "<span class=\"slot-empty\">沒有</span>";
        document.querySelectorAll("[data-palette]").forEach((button) => { button.disabled = !canPlace(button.dataset.palette); });

        const names = (tiles) => tiles.map(Core.tileName).join("、");
        let text;
        let state = "";
        if (analysis.status === "invalid") {
            text = analysis.message;
            state = "no";
        } else if (analysis.status === "incomplete") {
            const left = analysis.need - picker.concealed.length;
            if (MELD_SIZE[picker.target]) text = TARGET_HINTS[picker.target];
            else if (picker.target === "win" && left > 0) text = `${TARGET_HINTS.win}手牌還差 ${left} 張。`;
            else if (left > 0) text = `${picker.concealed.length ? "" : "點下面的牌放進手牌；吃碰槓過的先按上面的「＋吃」等按鈕。"}手牌還差 ${left} 張${picker.win ? "" : "，最後再選胡的那張"}。`;
            else if (analysis.waits.length) text = `現在聽 ${names(analysis.waits)}，請選胡的那張。`;
            else text = "這手牌還沒聽牌（差不只一張），請檢查手牌。";
        } else if (analysis.status === "notWinning") {
            text = analysis.waits.length ? `加上胡的那張還不能胡。這手牌聽的是 ${names(analysis.waits)}。` : "加上胡的那張還不能胡，這手牌還沒聽牌。";
            state = "no";
        } else {
            const facts = [EXPOSURE_TEXT[analysis.input.exposure]];
            facts.push(analysis.input.wait === "single" ? `獨聽（只聽 ${names(analysis.waits)}）` : `聽 ${names(analysis.waits)}`);
            if (SUIT_TEXT[analysis.input.suit]) facts.push(SUIT_TEXT[analysis.input.suit]);
            if (analysis.input.pengpeng) facts.push("碰碰胡");
            if (analysis.input.concealedPungs) facts.push(`暗刻 ${analysis.input.concealedPungs} 副`);
            if (analysis.input.pinghu) facts.push("牌型符合平胡");
            text = `<b>可以胡！</b> 自動判斷：${facts.join("、")}。${analysis.ways > 1 ? `有 ${analysis.ways} 種拆法，已選台數最高的。` : ""}`;
            state = "ok";
        }
        $("pick-status").className = `status-bar ${state}`;
        $("pick-status").innerHTML = `<span class="status-icon">${icon(state === "ok" ? "check" : (state === "no" ? "alert" : "info"))}</span><span>${text}</span>`;
        $("pick-detail").innerHTML = analysis.status === "ok"
            ? `<b>拆法</b><div class="tile-row">${[
                ...picker.melds.map((meld) => `<span class="tile-group">${meld.tiles.map((tile) => tileHtml(tile)).join("")}</span>`),
                ...analysis.groups.map((group, index) => `<span class="tile-group">${group.tiles.map((tile, tileIndex) => tileHtml(tile, index === analysis.winGroup && tile === picker.win && group.tiles.indexOf(tile) === tileIndex ? "win" : "")).join("")}</span>`)
            ].join("")}</div>`
            : "";
    }

    // ---------- 結果 ----------

    function contextInput() {
        return { ...input, qiqiangyi: false };
    }

    function evaluate() {
        if (settings.mode === "pick") {
            const analysis = Core.analyzeHand(picker, contextInput(), tai(), options());
            return analysis.status === "ok" ? { analysis, input: analysis.input, result: analysis.result } : { analysis };
        }
        return { input, result: Core.calculate(input, tai(), options()) };
    }

    // 付錢的人怎麼稱呼：用座位推出是哪一家
    function payerLabels(calcInput, count) {
        if (calcInput.winType !== "self") return [calcInput.discarderIsDealer ? "東家（莊家）放槍" : "放槍的閒家"];
        if (calcInput.winnerIsDealer) return ["南", "西", "北"].map((wind) => `${wind}家（閒家）`);
        const others = Core.WINDS.filter((wind) => wind !== "東" && wind !== calcInput.seatWind);
        return ["東家（莊家）", ...others.map((wind) => `${wind}家（閒家）`)].slice(0, count);
    }

    function renderResult(current) {
        const { result } = current;
        $("result-title").textContent = `算台結果（${MODE_NAMES[settings.mode]}）`;
        if (!result) {
            $("result-total").className = "total-box empty";
            $("result-total").innerHTML = "<p>選完整副牌就會自動算台數</p>";
            $("result-items").innerHTML = "<tr class=\"empty\"><td colspan=\"2\">還沒選完牌。</td></tr>";
            $("result-skipped").innerHTML = "";
            $("result-warnings").innerHTML = "";
            $("pay-title").textContent = "付錢明細";
            $("result-pay").innerHTML = "";
            $("pay-total").innerHTML = "";
            $("mobile-total").innerHTML = "<span class=\"m-big\">—</span><span class=\"m-sub\">還沒選完牌</span><span class=\"m-btn\">看狀態</span>";
            $("game-link-record").disabled = true;
            return;
        }
        const calcInput = current.input;
        const pay = Core.payments(result, calcInput, settings.money);
        const self = calcInput.winType === "self";
        const splitDealer = self && !calcInput.winnerIsDealer && result.dealerTotal !== result.baseTotal;
        const main = splitDealer ? result.baseTotal : pay.list[0].tai;
        let side;
        if (splitDealer) side = `<p>閒家各付 <b>${result.baseTotal} 台</b></p><p>莊家付 <b>${result.dealerTotal} 台</b></p>`;
        else if (self) side = `<p>三家各付 <b>${pay.list[0].tai} 台</b></p>`;
        else side = `<p>放槍的人付 <b>${pay.list[0].tai} 台</b></p>${calcInput.discarderIsDealer || calcInput.winnerIsDealer ? "<p class=\"hint\">含莊家台</p>" : ""}`;
        $("result-total").className = "total-box";
        $("result-total").innerHTML = `<div class="total-main"><span>本把共</span><strong>${main}<small>台</small></strong></div><div class="total-split">${side}</div>`;
        $("result-items").innerHTML = result.items.length
            ? result.items.map((item) => `<tr><td>${item.name}${item.dealer ? " <span class=\"dealer-badge\">莊</span>" : ""}${item.note ? `<small>${item.note}</small>` : ""}</td><td>${item.tai} 台</td></tr>`).join("")
            : "<tr class=\"empty\"><td colspan=\"2\">目前 0 台。0 台也可以胡，只拿底。</td></tr>";
        $("result-skipped").innerHTML = result.skipped.length
            ? `<b>不另外算</b>${result.skipped.map((item) => `<p><span>${item.name}</span><span>${item.reason}</span></p>`).join("")}`
            : "";
        $("result-warnings").innerHTML = result.warnings.length
            ? `<span class="warn-icon">!</span><div><b>檢查提示</b>${result.warnings.join("<br>")}</div>`
            : "";
        $("pay-title").textContent = self ? "付錢明細（自摸：其他三家各付）" : "付錢明細（放槍：只有放槍的人付）";
        $("pay-money-head").textContent = `金額（${money(settings.money.base)} 底、每台 ${money(settings.money.perTai)} 元）`;
        const labels = payerLabels(calcInput, pay.list.length);
        $("result-pay").innerHTML = pay.list.map((item, index) => `<tr><td>${labels[index] || item.who}</td><td>${item.tai} 台</td><td>${money(item.amount)} 元</td></tr>`).join("");
        $("pay-total").innerHTML = `${icon("coins")}你一共收 <b>${money(pay.total)}</b> 元`;
        const sub = splitDealer ? `閒家各付 ${result.baseTotal} 台｜莊家付 ${result.dealerTotal} 台` : (self ? `三家各付 ${main} 台` : `放槍的人付 ${main} 台`);
        $("mobile-total").innerHTML = `<span><span class="m-big">${main}<small>台</small></span><span class="m-sub">${sub}</span></span><span class="m-pay"><span>預估收入</span>${pay.list.map((item, index) => `<span>${(labels[index] || item.who).replace(/（.*）.*/, "")} <b>＋${money(item.amount)}</b></span>`).join("")}</span><span class="m-btn">看明細</span>`;
        $("game-link-record").disabled = false;
    }

    // ---------- 家規設定抽屜 ----------

    function renderProfiles() {
        const active = UI.profile();
        $("profile-select").innerHTML = settings.profiles.map((item) => `<option value="${item.id}"${item.id === active.id ? " selected" : ""}>${escapeHtml(item.name)}</option>`).join("");
        if (document.activeElement !== $("profile-name")) $("profile-name").value = active.name;
        $("profile-summary").textContent = active.name;
        $("custom-badge").hidden = !UI.isCustom();
        $("profile-delete").disabled = settings.profiles.length <= 1;
        $("profile-delete").textContent = deleteArmed ? "再按一次確定刪除" : "刪除這套";
        document.querySelectorAll("[data-option]").forEach((box) => { box.checked = active.options[box.dataset.option]; });
        document.querySelectorAll("[data-rule]").forEach((field) => {
            if (document.activeElement !== field) field.value = active.tai[field.dataset.rule];
        });
        document.querySelectorAll("[data-rule-gate]").forEach((element) => { element.hidden = active.tai[element.dataset.ruleGate] === 0; });
        if (document.activeElement !== $("money-base")) $("money-base").value = settings.money.base;
        if (document.activeElement !== $("money-tai")) $("money-tai").value = settings.money.perTai;
    }

    function openShareBox(kind) {
        $("share-box").hidden = false;
        $("share-box").dataset.kind = kind;
        $("share-msg").textContent = "";
        if (kind === "share") {
            $("share-label").textContent = "把這段文字傳給牌友，他們貼到「貼上匯入」就能用同一套家規。";
            $("share-text").value = UI.shareText();
            $("share-go").textContent = "複製";
        } else {
            $("share-label").textContent = "貼上牌友分享的整段文字。";
            $("share-text").value = "";
            $("share-go").textContent = "匯入";
        }
        $("share-text").focus();
    }

    function openRules() {
        $("rules-drawer").hidden = false;
        renderProfiles();
        $("profile-select").focus();
    }

    function closeRules() {
        $("rules-drawer").hidden = true;
        $("share-box").hidden = true;
    }

    // ---------- 整體畫面 ----------

    function applyMode() {
        document.body.dataset.mode = settings.mode;
        document.querySelectorAll("#calc-mode button").forEach((button) => {
            const active = button.dataset.value === settings.mode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        document.querySelectorAll("#panel-calc [data-modes]").forEach((element) => {
            element.hidden = !element.dataset.modes.split(" ").includes(settings.mode);
        });
        const defaults = Core.defaultInput();
        const hidden = MORE_FIELDS.filter((name) => JSON.stringify(input[name]) !== JSON.stringify(defaults[name])).length + (input.suit === "zi" ? 1 : 0);
        $("more-count").textContent = hidden ? `另外有 ${hidden} 項在「完整」設定的選項也一起算進去了。` : "";
    }

    function renderStreak() {
        const streak = input.streak;
        const chips = [0, 1, 2].map((count) => `<button type="button" data-streak="${count}" class="${streak === count ? "active" : ""}" aria-pressed="${streak === count}">${count}</button>`);
        chips.push(streak >= 3
            ? `<span class="streak-more active"><button type="button" class="mini-step" data-streak-step="-1" aria-label="少連一次">−</button>連 ${streak}<button type="button" class="mini-step" data-streak-step="1" aria-label="多連一次">＋</button></span>`
            : "<button type=\"button\" data-streak=\"3\">3 以上</button>");
        $("streak-chips").innerHTML = chips.join("");
    }

    function renderForm() {
        document.querySelectorAll("#calc-form .seg[data-name]").forEach((seg) => {
            const value = input[seg.dataset.name];
            seg.querySelectorAll("button").forEach((button) => {
                const active = parseValue(button.dataset.value) === value;
                button.classList.toggle("active", active);
                button.setAttribute("aria-pressed", String(active));
            });
        });
        renderStreak();
        const zi = input.suit === "zi";
        document.querySelectorAll("[data-toggle]").forEach((button) => {
            const name = button.dataset.toggle;
            const active = Boolean(input[name]) || (name === "pengpeng" && zi);
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
            button.disabled = name === "pengpeng" && zi;
        });
        $("pengpeng-auto").hidden = !zi;
        document.querySelectorAll("[data-shortcut]").forEach((button) => {
            const active = shortcutActive(button.dataset.shortcut);
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        document.querySelectorAll("[data-honor]").forEach((button) => {
            const tile = button.dataset.honor;
            button.setAttribute("aria-pressed", String(input.windPungs.includes(tile) || input.dragonPungs.includes(tile)));
        });
        document.querySelectorAll("#pair-picks button").forEach((button) => {
            const tile = button.dataset.value;
            button.disabled = Boolean(tile) && (input.windPungs.includes(tile) || input.dragonPungs.includes(tile));
        });
        document.querySelectorAll("[data-flower]").forEach((button) => {
            button.setAttribute("aria-pressed", String(input.flowers.includes(button.dataset.flower)));
        });
        $("field-discarder").hidden = input.winType === "self" || input.winnerIsDealer;
        $("field-wait").querySelectorAll("button").forEach((button) => { button.disabled = input.exposure === "allOpen" && button.dataset.value !== "single"; });
        const ctx = (name) => document.querySelector(`[data-ctx='${name}']`);
        ctx("who").value = String(input.winnerIsDealer);
        ctx("how").value = input.winType === "self" ? "self" : `discard-${input.winnerIsDealer ? false : input.discarderIsDealer}`;
        ctx("how").querySelector("[value='discard-true']").disabled = input.winnerIsDealer;
        ctx("seat").value = input.seatWind;
        ctx("round").value = input.roundWind;
        ctx("streak").value = String(input.streak);
        const timingCount = TIMING.filter(([id]) => input[id]).length;
        $("timing-pop-open").textContent = timingCount ? `特殊時機（${timingCount}）` : "特殊時機";
        // 記分板帶入時，「誰胡、怎麼胡」鎖住
        const locked = Boolean(link);
        document.querySelectorAll("#card-context button, #card-pick-context select").forEach((element) => { element.disabled = locked || element.disabled; });
        document.querySelectorAll("#card-context, #card-pick-context").forEach((element) => element.classList.toggle("locked", locked));
        document.querySelectorAll("[data-locked-note]").forEach((element) => { element.hidden = !locked; });
    }

    function render() {
        applyMode();
        document.querySelectorAll("#card-context button, #card-pick-context select").forEach((element) => { element.disabled = false; });
        renderForm();
        renderProfiles();
        const current = evaluate();
        if (settings.mode === "pick") renderPicker(current.analysis);
        renderResult(current);
        $("game-link").hidden = !link;
        if (link) {
            $("game-link-title").textContent = link.title;
            $("game-link-text").textContent = link.text;
        }
    }

    // ---------- 事件 ----------

    $("calc-mode").addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        settings.mode = button.dataset.value;
        UI.saveSettings();
        render();
    });
    $("more-open").addEventListener("click", () => {
        settings.mode = "full";
        UI.saveSettings();
        render();
        $("card-shape").scrollIntoView({ block: "start" });
    });

    $("calc-form").addEventListener("click", (event) => {
        const target = event.target;
        const segButton = target.closest(".seg[data-name] button");
        if (segButton && !segButton.disabled) {
            setInput(segButton.parentElement.dataset.name, parseValue(segButton.dataset.value));
            return;
        }
        const streak = target.closest("[data-streak]");
        if (streak && !streak.disabled) {
            setInput("streak", Number(streak.dataset.streak));
            return;
        }
        const streakStep = target.closest("[data-streak-step]");
        if (streakStep && !streakStep.disabled) {
            setInput("streak", Math.max(0, Math.min(20, input.streak + Number(streakStep.dataset.streakStep))));
            return;
        }
        const toggle = target.closest("[data-toggle]");
        if (toggle && !toggle.disabled) {
            setInput(toggle.dataset.toggle, !input[toggle.dataset.toggle]);
            return;
        }
        const shortcut = target.closest("[data-shortcut]");
        if (shortcut) {
            applyShortcut(shortcut.dataset.shortcut);
            return;
        }
        const honor = target.closest("[data-honor]");
        if (honor) {
            const tile = honor.dataset.honor;
            const key = Core.WINDS.includes(tile) ? "windPungs" : "dragonPungs";
            const list = input[key].includes(tile) ? input[key].filter((item) => item !== tile) : [...input[key], tile];
            if (input.pair === tile) input.pair = "";
            setInput(key, list);
            return;
        }
        const flower = target.closest("[data-flower]");
        if (flower) {
            const tile = flower.dataset.flower;
            setInput("flowers", input.flowers.includes(tile) ? input.flowers.filter((item) => item !== tile) : [...input.flowers, tile]);
            return;
        }
        const pickTarget = target.closest("#pick-target button");
        if (pickTarget && !pickTarget.disabled) {
            picker.target = pickTarget.dataset.value;
            render();
            return;
        }
        const paletteTile = target.closest("[data-palette]");
        if (paletteTile && !paletteTile.disabled) {
            place(paletteTile.dataset.palette);
            return;
        }
        const remove = target.closest("[data-remove]");
        if (remove) removeFromPicker(remove.dataset.remove, Number(remove.dataset.index));
    });
    $("calc-form").addEventListener("change", (event) => {
        const field = event.target;
        const ctx = field.dataset.ctx;
        if (!ctx) return;
        if (ctx === "who") setInput("winnerIsDealer", field.value === "true");
        if (ctx === "how") {
            input.winType = field.value === "self" ? "self" : "discard";
            input.discarderIsDealer = field.value === "discard-true";
            render();
        }
        if (ctx === "seat") setInput("seatWind", field.value);
        if (ctx === "round") setInput("roundWind", field.value);
        if (ctx === "streak") setInput("streak", Number(field.value));
    });
    $("calc-form").addEventListener("submit", (event) => event.preventDefault());
    $("timing-pop-open").addEventListener("click", () => {
        const open = $("timing-pop").hidden;
        $("timing-pop").hidden = !open;
        $("timing-pop-open").setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (event) => {
        if (!$("timing-pop").hidden && !event.target.closest(".timing-pop-wrap")) {
            $("timing-pop").hidden = true;
            $("timing-pop-open").setAttribute("aria-expanded", "false");
        }
    });
    $("calc-reset").addEventListener("click", () => {
        const keep = link ? Object.fromEntries(CONTEXT_FIELDS.map((name) => [name, input[name]])) : {};
        input = { ...Core.defaultInput(), waitKind: "two", ...keep };
        picker = emptyPicker();
        render();
    });
    $("pick-clear").addEventListener("click", () => {
        picker = emptyPicker();
        render();
    });
    $("pick-sample").addEventListener("click", () => {
        picker = {
            concealed: Core.sortTiles(Core.parseTiles("123p789s4556m")),
            melds: [{ type: "pung", tiles: Core.parseTiles("中中中") }, { type: "pung", tiles: Core.parseTiles("東東東") }],
            win: "m5",
            flowers: ["夏"],
            target: "hand"
        };
        render();
    });

    // 家規抽屜
    $("open-rules").addEventListener("click", openRules);
    $("money-open").addEventListener("click", openRules);
    document.querySelectorAll("[data-close-drawer]").forEach((element) => element.addEventListener("click", closeRules));
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !$("rules-drawer").hidden) closeRules();
    });
    ["money-base", "money-tai"].forEach((id) => {
        $(id).addEventListener("input", () => {
            settings.money = Core.normalizeMoney({ base: $("money-base").value, perTai: $("money-tai").value });
            UI.changed("money");
        });
    });
    $("tai-settings").addEventListener("input", (event) => {
        const id = event.target.dataset.rule;
        if (!id || event.target.value === "") return;
        UI.profile().tai = Core.normalizeTai({ ...UI.profile().tai, [id]: Number(event.target.value) });
        UI.changed("rules");
    });
    $("option-settings").addEventListener("change", (event) => {
        const box = event.target;
        if (!box.dataset.option) return;
        UI.profile().options[box.dataset.option] = box.checked;
        UI.changed("rules");
    });
    $("tai-reset").addEventListener("click", () => {
        UI.profile().tai = Core.normalizeTai(null);
        UI.profile().options = Core.normalizeOptions(null);
        UI.changed("rules");
    });
    $("profile-select").addEventListener("change", (event) => {
        settings.active = event.target.value;
        deleteArmed = false;
        UI.changed("profile");
    });
    $("profile-name").addEventListener("input", (event) => {
        const name = event.target.value.trim();
        if (!name) return;
        UI.profile().name = name.slice(0, 20);
        UI.changed("profile");
    });
    $("profile-copy").addEventListener("click", () => {
        if (!UI.addProfile(UI.profile(), `${UI.profile().name} 複製`)) {
            openShareBox("import");
            $("share-msg").textContent = "家規最多 20 套，請先刪掉不用的。";
        }
    });
    $("profile-delete").addEventListener("click", () => {
        if (settings.profiles.length <= 1) return;
        if (!deleteArmed) {
            deleteArmed = true;
            renderProfiles();
            return;
        }
        deleteArmed = false;
        settings.profiles = settings.profiles.filter((item) => item.id !== settings.active);
        settings.active = settings.profiles[0].id;
        UI.changed("profile");
    });
    $("profile-share").addEventListener("click", () => openShareBox("share"));
    $("profile-import").addEventListener("click", () => openShareBox("import"));
    $("share-close").addEventListener("click", () => { $("share-box").hidden = true; });
    $("share-go").addEventListener("click", async () => {
        if ($("share-box").dataset.kind === "share") {
            $("share-text").select();
            try {
                await navigator.clipboard.writeText($("share-text").value);
                $("share-msg").textContent = "已複製，可以貼到 LINE 給牌友。";
            } catch {
                $("share-msg").textContent = "瀏覽器不讓自動複製，請手動選取上面的文字複製。";
            }
            return;
        }
        try {
            const created = UI.importShare($("share-text").value);
            $("share-msg").textContent = `已匯入「${created.name}」，現在正在使用這套家規。`;
        } catch (error) {
            $("share-msg").textContent = error.message;
        }
    });

    UI.on("settings", render);

    // 記分板帶入情況；按「記到牌局」把閒家台數（不含莊家台）送回去
    function linkFromGame({ title, text, context, onRecord }) {
        link = { title, text, onRecord };
        CONTEXT_FIELDS.forEach((name) => { input[name] = context[name]; });
        render();
    }

    function unlink() {
        link = null;
        render();
    }

    $("game-link-record").addEventListener("click", () => {
        const current = evaluate();
        if (!link || !current.result) return;
        const summary = current.result.items.filter((item) => !item.dealer).map((item) => item.name).join("、");
        const done = link.onRecord;
        unlink();
        done({ baseTai: current.result.baseTotal, summary });
    });
    $("game-link-cancel").addEventListener("click", unlink);

    buildForm();
    render();
    UI.openRules = openRules;
    UI.calc = { link: linkFromGame, unlink, render, current: evaluate };
})();
