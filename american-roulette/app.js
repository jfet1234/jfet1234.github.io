/*
 * 美式輪盤：下注桌、流程（下注 → 轉動 → 開獎 → 結算）、存檔、音效。
 * 規則在 rules.js，3D 輪盤在 wheel3d.js。
 */
const R = window.RouletteRules;
const KEY = "american_roulette_v1";
const HISTORY_MAX = 200;
const $ = (id) => document.getElementById(id);
const app = $("app");
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "0");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = () => window.matchMedia("(max-width: 760px)").matches;

// ── 存檔 ──
function fresh() {
    return { balance: R.LIMITS.start, bets: {}, lastBets: {}, history: [], chip: 25, sound: true, stats: { spins: 0, best: 0, net: 0 } };
}

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        if (saved && typeof saved.balance === "number") {
            const state = Object.assign(fresh(), saved);
            state.stats = Object.assign(fresh().stats, saved.stats);
            // 只留還認得的注
            state.bets = cleanBets(state.bets);
            state.lastBets = cleanBets(state.lastBets);
            return state;
        }
    } catch (error) {
        // 讀不到就重新開始
    }
    return fresh();
}

function cleanBets(bets) {
    const out = {};
    Object.keys(bets || {}).forEach((key) => {
        if (R.BET_BY_KEY.has(key) && bets[key] > 0) {
            out[key] = Math.round(bets[key]);
        }
    });
    return out;
}

let state = load();

function save() {
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch (error) {
        // 無痕模式等存不了，照樣可以玩
    }
}

const totalOf = (bets) => Object.values(bets).reduce((sum, v) => sum + v, 0);

// ── 音效（Web Audio 合成，不用音檔） ──
const sound = (() => {
    let ctx = null;
    const get = () => {
        if (!state.sound) {
            return null;
        }
        if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) {
                return null;
            }
            ctx = new AC();
        }
        if (ctx.state === "suspended") {
            ctx.resume();
        }
        return ctx;
    };
    const noise = (c, seconds) => {
        const buffer = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * seconds)), c.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) {
            data[i] = Math.random() * 2 - 1;
        }
        const source = c.createBufferSource();
        source.buffer = buffer;
        return source;
    };
    const click = (freq, gainValue, length) => {
        const c = get();
        if (!c) {
            return;
        }
        const src = noise(c, length);
        const filter = c.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = freq;
        filter.Q.value = 3;
        const gain = c.createGain();
        gain.gain.setValueAtTime(gainValue, c.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + length);
        src.connect(filter).connect(gain).connect(c.destination);
        src.start();
    };
    let roll = null;
    return {
        chip: () => click(2600, 0.35, 0.06),
        tick: () => click(4200, 0.25, 0.035),
        rollStart(seconds) {
            const c = get();
            if (!c) {
                return;
            }
            const src = noise(c, seconds);
            const filter = c.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.setValueAtTime(900, c.currentTime);
            filter.frequency.linearRampToValueAtTime(380, c.currentTime + seconds);
            const gain = c.createGain();
            gain.gain.setValueAtTime(0.0001, c.currentTime);
            gain.gain.linearRampToValueAtTime(0.16, c.currentTime + 0.3);
            gain.gain.linearRampToValueAtTime(0.06, c.currentTime + seconds * 0.7);
            gain.gain.linearRampToValueAtTime(0.0001, c.currentTime + seconds);
            src.connect(filter).connect(gain).connect(c.destination);
            src.start();
            roll = src;
        },
        rollStop() {
            if (roll) {
                try {
                    roll.stop();
                } catch (error) {
                    // 已經停了
                }
                roll = null;
            }
        },
        result(won) {
            const c = get();
            if (!c) {
                return;
            }
            const notes = won ? [523, 659, 784, 1047] : [330, 262];
            notes.forEach((f, i) => {
                const osc = c.createOscillator();
                const gain = c.createGain();
                osc.type = won ? "triangle" : "sine";
                osc.frequency.value = f;
                const t = c.currentTime + i * (won ? 0.09 : 0.16);
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
                osc.connect(gain).connect(c.destination);
                osc.start(t);
                osc.stop(t + 0.45);
            });
        }
    };
})();

// ── 小元件 ──
function ball(n, extra) {
    const el = document.createElement("span");
    el.className = `num-ball ${R.color(n)}${extra ? ` ${extra}` : ""}`;
    el.textContent = R.label(n);
    return el;
}

let toastTimer = 0;
function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

function chipFace(amount) {
    const denom = R.CHIPS.filter((v) => v <= amount).pop() || 1;
    const text = amount >= 1000 ? `${(amount / 1000).toFixed(amount % 1000 ? 1 : 0)}K` : String(amount);
    return { denom, text };
}

// ── 下注桌 ──
// 每個位置都給橫向（h）與直向（v）兩組座標，CSS 依螢幕寬度選一組。
function rectH(spot) {
    if (spot.cell) {
        return [1 + spot.cell.c, 2 - spot.cell.r, 1, 1];
    }
    if (spot.zero !== undefined) {
        return [0, spot.zero * 1.5, 1, 1.5];
    }
    if (spot.zeroSplit) {
        return [0.2, 1.35, 0.6, 0.3];
    }
    if (spot.column !== undefined) {
        return [13, 2 - spot.column, 1, 1];
    }
    if (spot.dozen !== undefined) {
        return [1 + spot.dozen * 4, 3, 4, 0.8];
    }
    if (spot.outside !== undefined) {
        return [1 + spot.outside * 2, 3.8, 2, 0.8];
    }
    return [1 + spot.u - spot.w / 2, 3 - spot.v - spot.h / 2, spot.w, spot.h];
}

function rectV(spot) {
    if (spot.cell) {
        return [1.6 + spot.cell.r, 1 + spot.cell.c, 1, 1];
    }
    if (spot.zero !== undefined) {
        return [1.6 + spot.zero * 1.5, 0, 1.5, 1];
    }
    if (spot.zeroSplit) {
        return [2.95, 0.2, 0.3, 0.6];
    }
    if (spot.column !== undefined) {
        return [1.6 + spot.column, 13, 1, 1];
    }
    if (spot.dozen !== undefined) {
        return [0.8, 1 + spot.dozen * 4, 0.8, 4];
    }
    if (spot.outside !== undefined) {
        return [0, 1 + spot.outside * 2, 0.8, 2];
    }
    return [1.6 + spot.v - spot.h / 2, 1 + spot.u - spot.w / 2, spot.h, spot.w];
}

function placeVars(el, h, v) {
    const names = ["x", "y", "w", "h"];
    names.forEach((name, i) => {
        el.style.setProperty(`--${name}h`, h[i]);
        el.style.setProperty(`--${name}v`, v[i]);
    });
}

// 籌碼放在注的中心；大格子（外圍）放偏一點，不要蓋住文字。
function stackVars(el, bet) {
    const size = 0.62;
    const center = (rect, big) => {
        let cx = rect[0] + rect[2] / 2;
        let cy = rect[1] + rect[3] / 2;
        if (big) {
            if (rect[2] >= rect[3]) {
                cx = rect[0] + rect[2] - 0.38;
            } else {
                cy = rect[1] + rect[3] - 0.38;
            }
        }
        return [cx - size / 2, cy - size / 2, size, size];
    };
    const big = !bet.inside || bet.kind === "column";
    const isCell = Boolean(bet.spot.cell || bet.spot.zero !== undefined);
    const h = rectH(bet.spot);
    const v = rectV(bet.spot);
    // 單號：籌碼放在格子右下角，數字還看得到
    const corner = (rect) => [rect[0] + rect[2] - size + 0.1, rect[1] + rect[3] - size + 0.1, size, size];
    placeVars(el, isCell ? corner(h) : center(h, big), isCell ? corner(v) : center(v, big));
}

const cellsByNumber = new Map();
const spotsByKey = new Map();
let stacksLayer = null;

function buildLayout() {
    const layout = $("layout");
    layout.textContent = "";
    R.BETS.forEach((bet) => {
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.key = bet.key;
        el.setAttribute("aria-label", `${bet.name}，賠率 ${bet.payout} 賠 1`);
        placeVars(el, rectH(bet.spot), rectV(bet.spot));
        const isNumber = bet.kind === "straight";
        if (isNumber || !bet.inside || bet.kind === "column") {
            el.className = "spot cell";
            const face = document.createElement("span");
            face.className = "face";
            if (isNumber) {
                const n = bet.numbers[0];
                el.classList.add(R.color(n));
                face.textContent = R.label(n);
                cellsByNumber.set(n, el);
            } else if (bet.key === "red" || bet.key === "black") {
                el.classList.add("outer");
                const diamond = document.createElement("span");
                diamond.className = `diamond ${bet.key}`;
                diamond.setAttribute("aria-hidden", "true");
                face.append(diamond);
            } else {
                el.classList.add("outer", bet.kind === "dozen" ? "dozen" : bet.kind === "column" ? "column" : "even");
                face.textContent = bet.short;
            }
            el.append(face);
        } else {
            el.className = "spot hot-spot";
            el.title = `${bet.name}（${bet.payout} 賠 1）`;
        }
        spotsByKey.set(bet.key, el);
        layout.append(el);
    });
    stacksLayer = document.createElement("div");
    stacksLayer.className = "stacks";
    layout.append(stacksLayer);

    // 滑過時標出這一注涵蓋的號碼
    layout.addEventListener("pointerover", (event) => {
        const spot = event.target.closest(".spot");
        markCover(spot ? spot.dataset.key : null);
    });
    layout.addEventListener("pointerleave", () => markCover(null));
    layout.addEventListener("click", (event) => {
        const spot = event.target.closest(".spot");
        if (!spot || pressed.suppress) {
            pressed.suppress = false;
            return;
        }
        place(spot.dataset.key);
    });
    layout.addEventListener("contextmenu", (event) => {
        const spot = event.target.closest(".spot");
        if (spot) {
            event.preventDefault();
            removeBet(spot.dataset.key);
        }
    });
    // 手機長按拿回
    layout.addEventListener("pointerdown", (event) => {
        const spot = event.target.closest(".spot");
        if (!spot || event.pointerType === "mouse") {
            return;
        }
        clearTimeout(pressed.timer);
        pressed.timer = setTimeout(() => {
            pressed.suppress = true;
            removeBet(spot.dataset.key);
        }, 550);
    });
    ["pointerup", "pointercancel", "pointermove"].forEach((type) => {
        layout.addEventListener(type, (event) => {
            if (type === "pointermove" && event.pointerType === "mouse") {
                return;
            }
            clearTimeout(pressed.timer);
        });
    });
}

const pressed = { timer: 0, suppress: false };

function markCover(key) {
    cellsByNumber.forEach((el) => el.classList.remove("cover"));
    if (!key || app.dataset.phase !== "betting") {
        return;
    }
    R.BET_BY_KEY.get(key).numbers.forEach((n) => {
        const el = cellsByNumber.get(n);
        if (el) {
            el.classList.add("cover");
        }
    });
}

// ── 下注動作 ──
const undoStack = [];
const betting = () => app.dataset.phase === "betting";

function snapshot() {
    undoStack.push({ bets: { ...state.bets }, balance: state.balance });
    if (undoStack.length > 100) {
        undoStack.shift();
    }
}

function place(key) {
    if (!betting()) {
        return;
    }
    const chip = state.chip;
    const current = state.bets[key] || 0;
    const room = R.limitOf(key) - current;
    if (room <= 0) {
        toast(`這一注已到上限 ${fmt(R.limitOf(key))}`);
        return;
    }
    if (state.balance <= 0) {
        toast("餘額不足");
        return;
    }
    const add = Math.min(chip, room, state.balance);
    snapshot();
    state.bets[key] = current + add;
    state.balance -= add;
    if (add < chip) {
        toast(add === room ? `已補到上限 ${fmt(R.limitOf(key))}` : `餘額只夠再下 ${fmt(add)}`);
    }
    sound.chip();
    commit();
}

function removeBet(key) {
    if (!betting() || !state.bets[key]) {
        return;
    }
    snapshot();
    state.balance += state.bets[key];
    delete state.bets[key];
    sound.chip();
    commit();
}

function clearBets() {
    if (!betting() || !totalOf(state.bets)) {
        return;
    }
    snapshot();
    state.balance += totalOf(state.bets);
    state.bets = {};
    commit();
}

function undo() {
    if (!betting() || !undoStack.length) {
        return;
    }
    const prev = undoStack.pop();
    state.bets = prev.bets;
    state.balance = prev.balance;
    commit();
}

function repeatLast() {
    if (!betting()) {
        return;
    }
    const last = state.lastBets;
    const need = totalOf(last);
    if (!need) {
        toast("還沒有上一把");
        return;
    }
    if (need > state.balance + totalOf(state.bets)) {
        toast(`上一把要 ${fmt(need)}，餘額不夠`);
        return;
    }
    snapshot();
    state.balance += totalOf(state.bets);
    state.bets = { ...last };
    state.balance -= need;
    sound.chip();
    commit();
}

function doubleBets() {
    if (!betting()) {
        return;
    }
    const keys = Object.keys(state.bets);
    if (!keys.length) {
        toast("先下注才能加倍");
        return;
    }
    const next = {};
    keys.forEach((key) => {
        next[key] = Math.min(state.bets[key] * 2, R.limitOf(key));
    });
    const extra = totalOf(next) - totalOf(state.bets);
    if (!extra) {
        toast("每一注都已到上限");
        return;
    }
    if (extra > state.balance) {
        toast(`加倍要再 ${fmt(extra)}，餘額不夠`);
        return;
    }
    snapshot();
    state.bets = next;
    state.balance -= extra;
    sound.chip();
    commit();
}

function commit() {
    save();
    render();
}

// ── 畫面 ──
let shownBalance = state.balance;
let tableBets = state.bets;
let outcome = null;
let pendingBefore = null;

function renderStacks() {
    stacksLayer.textContent = "";
    Object.keys(tableBets).forEach((key) => {
        const bet = R.BET_BY_KEY.get(key);
        const amount = tableBets[key];
        const stack = document.createElement("div");
        stack.className = "stack";
        stack.dataset.key = key;
        stackVars(stack, bet);
        const face = chipFace(amount);
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.dataset.v = face.denom;
        chip.textContent = face.text;
        stack.append(chip);
        if (outcome) {
            const line = outcome.lines.find((item) => item.key === key);
            if (line && line.won) {
                stack.classList.add("win");
                const gain = document.createElement("span");
                gain.className = "gain";
                gain.textContent = `+${fmt(line.win)}`;
                stack.append(gain);
            } else {
                stack.classList.add("lose");
            }
        }
        stacksLayer.append(stack);
    });
}

function renderSlip() {
    const list = $("slip");
    list.textContent = "";
    const keys = Object.keys(tableBets);
    $("slip-empty").hidden = keys.length > 0;
    $("slip-count").textContent = keys.length ? `${keys.length} 注` : "";
    const max = narrow() ? 99 : 6;
    keys.slice(0, max).forEach((key) => {
        const li = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = R.BET_BY_KEY.get(key).name;
        const amount = document.createElement("strong");
        amount.textContent = fmt(tableBets[key]);
        if (outcome) {
            const line = outcome.lines.find((item) => item.key === key);
            li.className = line && line.won ? "won" : "lost";
            amount.textContent = line && line.won ? `+${fmt(line.win)}` : `−${fmt(tableBets[key])}`;
        }
        li.append(name, amount);
        list.append(li);
    });
    if (keys.length > max) {
        const li = document.createElement("li");
        li.className = "more";
        li.textContent = `另外 ${keys.length - max} 注`;
        list.append(li);
    }
}

function renderStats() {
    const recent = $("recent");
    recent.textContent = "";
    // 轉動中與開獎畫面還沒揭曉，紀錄與統計先不含這一把
    const hidden = app.dataset.phase === "spinning" || app.dataset.phase === "reveal";
    const shown = hidden ? state.history.slice(0, -1) : state.history;
    if (!shown.length) {
        const li = document.createElement("li");
        li.className = "muted";
        li.textContent = "還沒開過";
        recent.append(li);
    }
    shown.slice(-12).reverse().forEach((n) => {
        const li = document.createElement("li");
        li.append(ball(n));
        recent.append(li);
    });
    const sample = shown.slice(-100);
    $("stats-sample").textContent = sample.length ? `最近 ${sample.length} 把` : "";
    const { hot, cold } = R.hotCold(shown, 100);
    [["hot", hot], ["cold", cold]].forEach(([id, list]) => {
        const el = $(id);
        el.textContent = "";
        if (sample.length < 10) {
            const li = document.createElement("li");
            li.className = "muted";
            li.textContent = "滿 10 把後顯示";
            el.append(li);
            return;
        }
        list.forEach((n) => {
            const li = document.createElement("li");
            li.append(ball(n));
            el.append(li);
        });
    });
    const bar = $("color-bar");
    bar.textContent = "";
    if (sample.length) {
        ["red", "black", "green"].forEach((c) => {
            const count = sample.filter((n) => R.color(n) === c).length;
            if (count) {
                const seg = document.createElement("span");
                seg.className = c;
                seg.style.width = `${(count / sample.length) * 100}%`;
                seg.title = `${{ red: "紅", black: "黑", green: "綠" }[c]} ${count} 次`;
                bar.append(seg);
            }
        });
    }
    const stats = hidden && pendingBefore ? pendingBefore : state.stats;
    $("spins").textContent = fmt(stats.spins);
    $("best").textContent = stats.best ? `+${fmt(stats.best)}` : "—";
    $("net").textContent = signed(stats.net);
}

function renderChips() {
    const wrap = $("chips");
    if (!wrap.childElementCount) {
        R.CHIPS.forEach((v) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "chip-button";
            button.dataset.v = v;
            button.setAttribute("role", "radio");
            button.setAttribute("aria-label", `籌碼 ${v}`);
            button.textContent = v;
            button.addEventListener("click", () => {
                state.chip = v;
                save();
                renderChips();
            });
            wrap.append(button);
        });
    }
    wrap.querySelectorAll(".chip-button").forEach((button) => {
        button.setAttribute("aria-checked", String(Number(button.dataset.v) === state.chip));
    });
}

function renderControls() {
    const isBetting = betting();
    const total = totalOf(state.bets);
    document.querySelector('[data-act="undo"]').disabled = !isBetting || !undoStack.length;
    document.querySelector('[data-act="clear"]').disabled = !isBetting || !total;
    document.querySelector('[data-act="repeat"]').disabled = !isBetting || !totalOf(state.lastBets);
    document.querySelector('[data-act="double"]').disabled = !isBetting || !total;
    const spin = $("spin");
    const broke = isBetting && !total && state.balance < R.LIMITS.min;
    spin.textContent = broke ? "重新領 1,000" : "轉動";
    spin.disabled = !isBetting;
    spin.dataset.mode = broke ? "refill" : "spin";
    $("sound").textContent = `音效：${state.sound ? "開" : "關"}`;
    $("sound").setAttribute("aria-pressed", String(state.sound));
}

function render() {
    if (betting()) {
        tableBets = state.bets;
        shownBalance = state.balance;
    }
    $("balance").textContent = fmt(shownBalance);
    $("total").textContent = fmt(totalOf(tableBets));
    renderStacks();
    renderSlip();
    renderStats();
    renderChips();
    renderControls();
}

// ── 3D 輪盤與開獎 ──
let wheel = null;
const panelRect = () => {
    const r = $("wheel-panel").getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height - 30 };
};
const zoomRect = () => {
    if (narrow()) {
        return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
    }
    const r = $("main").getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
};

function fitOverlay(el) {
    const r = zoomRect();
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

async function setupWheel() {
    try {
        const probe = document.createElement("canvas");
        if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) {
            throw new Error("沒有 WebGL");
        }
        const module = await import("./wheel3d.js");
        wheel = module.createWheel({
            canvas: $("wheel-canvas"),
            getRect: panelRect,
            getZoomRect: zoomRect,
            onEvent: (type) => {
                if (type === "tick") {
                    sound.tick();
                }
            }
        });
        wheel.setInstant(reduceMotion);
        const last = state.history[state.history.length - 1];
        if (last !== undefined) {
            wheel.rest(last);
        }
    } catch (error) {
        wheel = null;
        $("wheel-canvas").hidden = true;
        const box = $("wheel-fallback");
        box.hidden = false;
        box.textContent = "這個瀏覽器不支援 3D，開獎用號碼顯示。";
    }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms / (testHooks.speed || 1)));
let skipReveal = null;

async function spin() {
    if (!betting()) {
        return;
    }
    if ($("spin").dataset.mode === "refill") {
        state.balance += R.LIMITS.start;
        toast("已領 1,000 籌碼");
        commit();
        return;
    }
    const bets = { ...state.bets };
    const staked = totalOf(bets);
    if (!staked) {
        toast("請先下注");
        return;
    }
    const result = testHooks.force !== null ? testHooks.force : R.spinResult();
    testHooks.force = null;
    const settled = R.settle(bets, result);
    const before = { ...state.stats };
    pendingBefore = before;

    // 結果先存好（中途重新整理也不會掉錢），畫面等開獎後才更新
    shownBalance = state.balance;
    tableBets = bets;
    state.balance += settled.returned;
    state.history.push(result);
    if (state.history.length > HISTORY_MAX) {
        state.history.splice(0, state.history.length - HISTORY_MAX);
    }
    state.lastBets = bets;
    state.bets = {};
    state.stats = {
        spins: before.spins + 1,
        best: Math.max(before.best, settled.net),
        net: before.net + settled.net
    };
    save();
    undoStack.length = 0;

    app.dataset.phase = "spinning";
    markCover(null);
    $("status").textContent = "轉動中…";
    render();

    const duration = reduceMotion ? 2.4 : 6.6 + Math.random() * 1.2;
    const backdrop = $("backdrop");
    fitOverlay(backdrop);
    backdrop.classList.add("on");
    if (wheel) {
        wheel.speed = testHooks.speed || 1;
        wheel.setZoom(true);
        sound.rollStart(duration / (testHooks.speed || 1));
        await wheel.spin(result, { duration });
        wheel.setFocus(true);
    } else {
        await wait(900);
        $("wheel-fallback").textContent = "";
        $("wheel-fallback").append(ball(result));
    }
    sound.rollStop();

    // 開獎
    app.dataset.phase = "reveal";
    outcome = { result, ...settled, before };
    showReveal(result, settled);
    sound.result(settled.net > 0);
    await Promise.race([wait(3200), new Promise((resolve) => {
        skipReveal = resolve;
    })]);
    skipReveal = null;
    hideReveal();
    backdrop.classList.remove("on");
    if (wheel) {
        wheel.setZoom(false);
    }

    // 結算：下注桌標出中獎，餘額跳到新數字
    app.dataset.phase = "settle";
    const hit = cellsByNumber.get(result);
    if (hit) {
        hit.classList.add("hit");
    }
    $("status").textContent = `開出 ${R.label(result)} ${R.colorName(result)}`;
    pendingBefore = null;
    render();
    countTo(state.balance);
    await wait(2400);

    if (hit) {
        hit.classList.remove("hit");
    }
    outcome = null;
    app.dataset.phase = "betting";
    $("status").textContent = "請下注";
    render();
}

function countTo(target) {
    const from = shownBalance;
    const start = performance.now();
    const el = $("balance");
    el.classList.toggle("bump", target > from);
    const step = (now) => {
        const t = Math.min(1, (now - start) / 700);
        shownBalance = from + (target - from) * (1 - Math.pow(1 - t, 3));
        el.textContent = fmt(shownBalance);
        if (t < 1) {
            requestAnimationFrame(step);
        } else {
            shownBalance = target;
            setTimeout(() => el.classList.remove("bump"), 900);
        }
    };
    requestAnimationFrame(step);
}

function showReveal(result, settled) {
    const el = $("reveal");
    fitOverlay(el);
    const ballBox = $("reveal-ball");
    ballBox.className = `reveal-ball num-ball ${R.color(result)}`;
    ballBox.textContent = R.label(result);
    $("reveal-color").textContent = R.colorName(result);
    const net = $("reveal-net");
    net.textContent = signed(settled.net);
    net.className = `reveal-net ${settled.net > 0 ? "up" : settled.net < 0 ? "down" : ""}`;
    const lines = $("reveal-lines");
    lines.textContent = "";
    const sorted = settled.lines.slice().sort((a, b) => Number(b.won) - Number(a.won) || b.win - a.win);
    sorted.slice(0, 5).forEach((line) => {
        const li = document.createElement("li");
        li.className = line.won ? "won" : "lost";
        const name = document.createElement("span");
        name.textContent = line.name;
        const value = document.createElement("strong");
        value.textContent = line.won ? `+${fmt(line.win)}` : `−${fmt(line.amount)}`;
        li.append(name, value);
        lines.append(li);
    });
    if (sorted.length > 5) {
        const li = document.createElement("li");
        li.textContent = `另外 ${sorted.length - 5} 注`;
        lines.append(li);
    }
    el.hidden = false;
}

function hideReveal() {
    $("reveal").hidden = true;
}

// ── 事件 ──
document.querySelector(".actions").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) {
        return;
    }
    ({ undo, clear: clearBets, repeat: repeatLast, double: doubleBets })[button.dataset.act]();
});
$("spin").addEventListener("click", spin);
$("reveal-skip").addEventListener("click", () => skipReveal && skipReveal());
$("backdrop").addEventListener("click", () => skipReveal && skipReveal());
$("sound").addEventListener("click", () => {
    state.sound = !state.sound;
    save();
    renderControls();
});
document.addEventListener("keydown", (event) => {
    if (event.target.closest("input, textarea")) {
        return;
    }
    if (event.code === "Space") {
        event.preventDefault();
        if (skipReveal) {
            skipReveal();
        } else if (!event.target.closest("button") || event.target.id === "spin") {
            spin();
        }
    } else if ((event.key === "z" || event.key === "Z") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        undo();
    }
});
window.addEventListener("resize", () => {
    if (!$("reveal").hidden) {
        fitOverlay($("reveal"));
    }
    fitOverlay($("backdrop"));
    renderSlip();
});

// ── 驗收用掛鉤（只給自動測試；不影響一般玩法的機率） ──
const testHooks = { force: null, speed: 1 };
window.Roulette = {
    forceNext(n) {
        testHooks.force = n;
    },
    set speed(value) {
        testHooks.speed = value;
        if (wheel) {
            wheel.speed = value;
        }
    },
    get phase() {
        return app.dataset.phase;
    },
    get state() {
        return JSON.parse(JSON.stringify(state));
    },
    ballNumber: () => (wheel ? wheel.ballNumber() : null),
    get ready() {
        return wheelReady;
    }
};

buildLayout();
render();
const wheelReady = setupWheel();
