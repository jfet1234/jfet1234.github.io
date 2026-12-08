/*
 * 魔術方塊教室介面：課程分頁、3D 方塊播放器、六面圖、小魚與最後一層小幫手。
 * 計算都在 core.js；這裡只負責畫面與事件。
 */
(function () {
    "use strict";

    const Core = window.CubeCore;
    const { ALG, AUF, MNEMONIC } = Core;
    const UI_KEY = "rubiks_ui_v1";
    const COLOR = {
        U: "var(--hub-cube-y)", D: "var(--hub-cube-w)", F: "var(--hub-cube-b)",
        B: "var(--hub-cube-g)", R: "var(--hub-cube-r)", L: "var(--hub-cube-o)"
    };
    const MASK_COLOR = "var(--hub-cube-mask)";
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const $ = (id) => document.getElementById(id);

    const word = (move) => Core.word(move);
    const arrow = (move) => (MNEMONIC[move] || { a: "" }).a;
    const describe = (move) => (MNEMONIC[move] || { d: "" }).d;

    function readUi() {
        try {
            const value = JSON.parse(localStorage.getItem(UI_KEY) || "{}");
            return value && typeof value === "object" ? value : {};
        } catch {
            return {};
        }
    }

    function saveUi(patch) {
        try {
            localStorage.setItem(UI_KEY, JSON.stringify({ ...readUi(), ...patch }));
        } catch {
            // 私密視窗或封鎖儲存時不記住，功能照常。
        }
    }

    // 公式用口訣方塊顯示
    function formulaChips(alg) {
        return Core.parse(alg).map((m) => `<span class="mv"><span class="ar">${arrow(m.text)}</span><b>${word(m.text)}</b><i>${m.text}</i></span>`).join("");
    }

    /* ---------- 遮罩：哪些方塊先不用管（畫灰色） ---------- */

    const nonZero = (h) => h.filter((v) => v !== 0).length;
    const MASKS = {
        cross: (s) => nonZero(s.h) === 1 || (s.h[1] === -1 && nonZero(s.h) === 2),
        layer1: (s) => nonZero(s.h) === 1 || s.h[1] === -1,
        layer2: (s) => nonZero(s.h) === 1 || s.h[1] <= 0,
        ytop: (s) => nonZero(s.h) === 1 || s.h[1] <= 0 || s.c === "U"
    };
    const fill = (sticker, mask) => (mask && !mask(sticker) ? MASK_COLOR : COLOR[sticker.c]);
    const isMarked = (list, sticker) => Boolean(list && list.some((h) => Core.same(h, sticker.h)));

    /* ---------- 六面展開圖 ---------- */

    function netSvg(state, mask, marked) {
        const grid = Core.net(state);
        const cell = 13;
        const gap = 2;
        const face = 3 * cell + 4;
        const space = 6;
        const rowSpace = 14;
        const pos = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
        const label = { U: "上", D: "底", F: "前", B: "後", R: "右", L: "左" };
        let out = `<svg viewBox="0 0 ${4 * (face + space)} ${3 * (face + rowSpace) + 6}" role="img" aria-label="六面展開圖">`;
        for (const key of Object.keys(pos)) {
            const x0 = pos[key][0] * (face + space);
            const y0 = pos[key][1] * (face + rowSpace) + 11;
            out += `<rect x="${x0}" y="${y0}" width="${face}" height="${face}" rx="4" fill="var(--hub-cube-plastic)"/>`;
            grid[key].forEach((sticker, i) => {
                const row = Math.floor(i / 3);
                const col = i % 3;
                const mark = isMarked(marked, sticker) ? ' stroke="var(--hub-cube-hot)" stroke-width="2.5"' : "";
                out += `<rect x="${x0 + 1.5 + col * (cell + gap)}" y="${y0 + 1.5 + row * (cell + gap)}" width="${cell}" height="${cell}" rx="2" fill="${fill(sticker, mask)}"${mark}/>`;
            });
            out += `<text class="lbl" x="${x0 + face / 2}" y="${y0 - 2}" text-anchor="middle">${label[key]}</text>`;
        }
        return `${out}</svg>`;
    }

    /* ---------- 頂面＋側邊上排（5×5） ---------- */

    function topSvg(state, options = {}) {
        const cell = options.cell || 30;
        const thin = Math.round(cell * 0.42);
        const gap = 3;
        const sizes = [thin, cell, cell, cell, thin];
        const offsets = [0];
        sizes.forEach((size, i) => offsets.push(offsets[i] + size + gap));
        const total = offsets[5] - gap;
        let out = `<svg viewBox="-4 -4 ${total + 8} ${total + 20}"${options.width ? ` width="${options.width}"` : ""} role="img" aria-label="頂面與側邊上排">`;
        out += `<rect x="${offsets[1] - 3}" y="${offsets[1] - 3}" width="${3 * cell + 2 * gap + 6}" height="${3 * cell + 2 * gap + 6}" rx="6" fill="var(--hub-cube-plastic)"/>`;
        for (const sticker of state) {
            if (sticker.p[1] !== 1) {
                continue;
            }
            const face = Core.faceOf(sticker.n);
            let gx;
            let gz;
            if (face === "U") {
                [gx, gz] = [sticker.p[0], sticker.p[2]];
            } else if (face === "F") {
                [gx, gz] = [sticker.p[0], 2];
            } else if (face === "B") {
                [gx, gz] = [sticker.p[0], -2];
            } else if (face === "R") {
                [gx, gz] = [2, sticker.p[2]];
            } else if (face === "L") {
                [gx, gz] = [-2, sticker.p[2]];
            } else {
                continue;
            }
            const info = { sticker, face, gx, gz };
            const color = options.fill ? options.fill(info) : fill(sticker, options.mask);
            const mark = options.mark && options.mark(info);
            const attrs = options.edit ? ` class="edit" data-f="${face}" data-x="${gx}" data-z="${gz}"` : "";
            out += `<rect${attrs} x="${offsets[gx + 2]}" y="${offsets[gz + 2]}" width="${sizes[gx + 2]}" height="${sizes[gz + 2]}" rx="3" fill="${color}" stroke="${mark ? "var(--hub-cube-hot)" : "var(--hub-cube-plastic)"}" stroke-width="${mark ? 3 : 1}"/>`;
        }
        out += `<text class="lbl" x="${total / 2}" y="${total + 13}" text-anchor="middle">前（藍）</text>`;
        return `${out}</svg>`;
    }

    /* ---------- 3D 方塊 ---------- */

    const viewport = $("viewport");
    const cubeEl = $("cube3d");
    const speed = $("speed");
    const cubies = [];
    let size = 50;
    const FACE_DEF = [
        [[1, 0, 0], "rotateY(90deg)"], [[-1, 0, 0], "rotateY(-90deg)"],
        [[0, 1, 0], "rotateX(90deg)"], [[0, -1, 0], "rotateX(-90deg)"],
        [[0, 0, 1], ""], [[0, 0, -1], "rotateY(180deg)"]
    ];
    const VIEWS = { front: [-28, -38], back: [-28, 142], bottom: [30, -38] };
    let rx = -28;
    let ry = -38;

    const cubieSize = () => Math.max(34, Math.min(54, viewport.clientWidth / 6.3));
    const baseTransform = (c) => `translate3d(${c.pos[0] * size}px,${-c.pos[1] * size}px,${c.pos[2] * size}px)`;

    function build3d() {
        cubeEl.innerHTML = "";
        cubies.length = 0;
        size = cubieSize();
        for (let x = -1; x <= 1; x += 1) {
            for (let y = -1; y <= 1; y += 1) {
                for (let z = -1; z <= 1; z += 1) {
                    if (!x && !y && !z) {
                        continue;
                    }
                    const el = document.createElement("div");
                    el.className = "cubie";
                    el.style.width = el.style.height = `${size}px`;
                    el.style.left = el.style.top = `${-size / 2}px`;
                    const faces = [];
                    for (const [n, turn] of FACE_DEF) {
                        const faceEl = document.createElement("div");
                        faceEl.className = "fc";
                        faceEl.style.transform = `${turn} translateZ(${size / 2}px)`;
                        if ((n[0] && n[0] === x) || (n[1] && n[1] === y) || (n[2] && n[2] === z)) {
                            const st = document.createElement("div");
                            st.className = "st";
                            faceEl.appendChild(st);
                            faces.push({ n, st });
                        }
                        el.appendChild(faceEl);
                    }
                    cubeEl.appendChild(el);
                    cubies.push({ el, pos: [x, y, z], faces });
                }
            }
        }
        resetTransforms();
    }

    function resetTransforms() {
        for (const c of cubies) {
            c.el.style.transition = "none";
            c.el.style.transform = baseTransform(c);
        }
    }

    function paint3d(state, mask, marked) {
        const lookup = new Map();
        for (const sticker of state) {
            lookup.set(`${sticker.p.join()}|${sticker.n.join()}`, sticker);
        }
        for (const c of cubies) {
            for (const face of c.faces) {
                const sticker = lookup.get(`${c.pos.join()}|${face.n.join()}`);
                face.st.style.background = fill(sticker, mask);
                face.st.classList.toggle("hl", isMarked(marked, sticker));
            }
        }
    }

    function setView() {
        cubeEl.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    }

    // CSS 的 y 軸朝下，所以 X、Z 軸的角度要反過來。
    function animate(move) {
        return new Promise((resolve) => {
            const duration = reduceMotion ? 0 : Number(speed.value);
            if (!duration) {
                resolve();
                return;
            }
            const { axis, layers, quarters } = Core.moveInfo(move);
            const deg = quarters * 90;
            const fn = ["rotateX", "rotateY", "rotateZ"][axis];
            const angle = axis === 1 ? deg : -deg;
            const moving = cubies.filter((c) => layers.includes(c.pos[axis]));
            moving.forEach((c) => {
                c.el.style.transition = "none";
                c.el.style.transform = `${fn}(0deg) ${baseTransform(c)}`;
            });
            void cubeEl.offsetWidth;
            moving.forEach((c) => {
                c.el.style.transition = `transform ${duration}ms cubic-bezier(.4,.1,.3,1)`;
                c.el.style.transform = `${fn}(${angle}deg) ${baseTransform(c)}`;
            });
            setTimeout(resolve, duration + 20);
        });
    }

    document.querySelectorAll("[data-view]").forEach((button) => {
        button.addEventListener("click", () => {
            [rx, ry] = VIEWS[button.dataset.view];
            cubeEl.classList.remove("drag");
            setView();
        });
    });

    (function enableDrag() {
        let drag = null;
        viewport.addEventListener("pointerdown", (event) => {
            drag = { x: event.clientX, y: event.clientY, rx, ry };
            viewport.setPointerCapture(event.pointerId);
            cubeEl.classList.add("drag");
        });
        viewport.addEventListener("pointermove", (event) => {
            if (!drag) {
                return;
            }
            ry = drag.ry + (event.clientX - drag.x) * 0.6;
            rx = Math.max(-85, Math.min(85, drag.rx - (event.clientY - drag.y) * 0.6));
            setView();
        });
        const end = () => {
            drag = null;
            cubeEl.classList.remove("drag");
        };
        viewport.addEventListener("pointerup", end);
        viewport.addEventListener("pointercancel", end);
    })();

    /* ---------- 播放器 ---------- */

    const player = {
        base: Core.solved(), state: Core.solved(), moves: [], groups: [], index: 0,
        busy: false, playing: false, free: false, mask: null, marked: null, title: "", note: ""
    };

    function load(demo) {
        player.playing = false;
        player.free = Boolean(demo.free);
        player.groups = demo.groups || [];
        player.moves = [];
        player.groups.forEach((group, g) => Core.parse(group.alg).forEach((m) => player.moves.push({ text: m.text, group: g })));
        const all = player.groups.map((group) => group.alg).join(" ");
        if (demo.base) {
            player.base = Core.clone(demo.base);
        } else if (demo.setup !== undefined) {
            player.base = Core.apply(Core.solved(), demo.setup);
        } else {
            player.base = Core.fromSolution(all);
        }
        player.state = Core.clone(player.base);
        player.index = 0;
        player.mask = demo.mask ? MASKS[demo.mask] : null;
        player.marked = demo.marked || null;
        player.title = demo.title || "";
        player.note = demo.note || "";
        if (demo.view) {
            [rx, ry] = VIEWS[demo.view];
            setView();
        }
        render();
        if (demo.scroll !== false && window.innerWidth <= 960) {
            const stage = document.querySelector(".stage");
            const top = stage.getBoundingClientRect().top;
            if (top < 0 || top > window.innerHeight * 0.5) {
                stage.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
            }
        }
    }

    function finishedMessage() {
        if (Core.isSolved(player.state)) {
            return "六面全部完成！";
        }
        if (Core.netColors(player.state).U.every((c) => c === "U")) {
            return "頂面已經全黃。側面還沒對齊是正常的，接著做「⑥ 最後一層」。";
        }
        return "照六面圖檢查，再接著下一個情況。";
    }

    function render() {
        paint3d(player.state, player.mask, player.marked);
        $("net-view").innerHTML = netSvg(player.state, player.mask, player.marked);
        $("top-view").innerHTML = topSvg(player.state, { mask: player.mask, mark: (c) => isMarked(player.marked, c.sticker) });
        $("p-title").textContent = player.title || "方塊模擬器";
        $("p-note").textContent = player.note;
        const total = player.moves.length;
        $("p-count").textContent = total ? `第 ${player.index} / ${total} 手` : "";

        let chips = "";
        player.groups.forEach((group, g) => {
            const items = player.moves.map((move, k) => ({ move, k })).filter((item) => item.move.group === g);
            if (!items.length) {
                return;
            }
            chips += `<div class="grp"><span class="gl">${group.label || ""}</span><span class="gm">`;
            chips += items.map(({ move, k }) => {
                const state = k < player.index ? " done" : k === player.index ? " now" : "";
                return `<button class="chip${state}" type="button" data-k="${k}" title="跳到這一手"><b>${word(move.text)}</b><i>${move.text}</i></button>`;
            }).join("");
            chips += "</span></div>";
        });
        $("chips").innerHTML = chips;
        const now = $("chips").querySelector(".now");
        if (now) {
            now.scrollIntoView({ block: "nearest", inline: "nearest" });
        }

        const card = $("next-card");
        if (!total) {
            card.className = "nextcard";
            card.innerHTML = `<div class="why">${player.free ? "按左邊的口訣按鈕轉動方塊。" : "按左邊任何一個「▶ 播放」，這裡會一步一步告訴你下一手。"}</div>`;
        } else if (player.index >= total) {
            card.className = "nextcard done";
            card.innerHTML = `<div class="bigmv"><b>✓</b></div><div class="why"><span class="lab">這段做完了</span><br>${finishedMessage()}</div>`;
        } else {
            const move = player.moves[player.index];
            const group = player.groups[move.group];
            card.className = "nextcard";
            card.innerHTML = `<div class="bigmv"><span class="ar">${arrow(move.text)}</span><b>${word(move.text)}</b><i>${move.text}</i></div>`
                + `<div class="why"><span class="lab">下一手：${describe(move.text)}</span>${group.label ? `<br>${group.label}` : ""}${group.why ? `<br><span class="sub">${group.why}</span>` : ""}</div>`;
        }
        $("b-prev").disabled = $("b-first").disabled = player.index === 0;
        $("b-next").disabled = player.index >= total;
        $("b-play").disabled = player.index >= total && !player.playing;
        $("b-play").textContent = player.playing ? "暫停" : "自動播放";
    }

    async function step(direction) {
        const total = player.moves.length;
        if (player.busy || (direction > 0 && player.index >= total) || (direction < 0 && player.index <= 0)) {
            return false;
        }
        player.busy = true;
        const move = direction > 0 ? player.moves[player.index].text : Core.invertToken(player.moves[player.index - 1].text);
        await animate(move);
        Core.apply(player.state, move);
        resetTransforms();
        player.index += direction;
        player.busy = false;
        render();
        return true;
    }

    function jump(k) {
        if (player.busy) {
            return;
        }
        player.playing = false;
        player.state = Core.clone(player.base);
        for (let j = 0; j < k; j += 1) {
            Core.apply(player.state, player.moves[j].text);
        }
        player.index = k;
        render();
    }

    async function play() {
        if (player.playing) {
            player.playing = false;
            render();
            return;
        }
        player.playing = true;
        render();
        while (player.playing && player.index < player.moves.length) {
            await step(1);
            await new Promise((resolve) => setTimeout(resolve, reduceMotion ? 300 : 120));
        }
        player.playing = false;
        render();
    }

    $("b-next").addEventListener("click", () => { player.playing = false; step(1); });
    $("b-prev").addEventListener("click", () => { player.playing = false; step(-1); });
    $("b-first").addEventListener("click", () => jump(0));
    $("b-play").addEventListener("click", play);
    $("chips").addEventListener("click", (event) => {
        const chip = event.target.closest(".chip");
        if (chip) {
            jump(Number(chip.dataset.k));
        }
    });
    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest("input, select, textarea")) {
            return;
        }
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            player.playing = false;
            step(event.key === "ArrowRight" ? 1 : -1);
        }
    });
    speed.addEventListener("change", () => saveUi({ speed: speed.value }));

    /* ---------- 自由練習 ---------- */

    function freeStart(title, note, setup) {
        load({ free: true, title, note, setup, groups: [], scroll: false });
    }

    async function freeMove(move) {
        if (player.busy) {
            return;
        }
        if (!player.free) {
            freeStart("自由練習", "按口訣按鈕轉動；下面會記錄你做過的每一手。", "");
        }
        player.busy = true;
        await animate(move);
        Core.apply(player.state, move);
        resetTransforms();
        player.busy = false;
        player.moves.push({ text: move, group: 0 });
        player.groups = [{ label: "你做過的", alg: player.moves.map((m) => m.text).join(" ") }];
        player.index = player.moves.length;
        render();
    }

    async function freeUndo() {
        if (!player.free || !player.moves.length || player.busy) {
            return;
        }
        const last = Core.invertToken(player.moves.pop().text);
        player.busy = true;
        await animate(last);
        Core.apply(player.state, last);
        resetTransforms();
        player.busy = false;
        player.groups = [{ label: "你做過的", alg: player.moves.map((m) => m.text).join(" ") }];
        player.index = player.moves.length;
        render();
    }

    function scramble() {
        const faces = ["R", "L", "U", "D", "F", "B"];
        const suffix = ["", "'", "2"];
        const moves = [];
        let last = "";
        for (let i = 0; i < 20; i += 1) {
            let face;
            do {
                face = faces[Math.floor(Math.random() * faces.length)];
            } while (face === last);
            last = face;
            moves.push(face + suffix[Math.floor(Math.random() * suffix.length)]);
        }
        return moves.join(" ");
    }

    /* ---------- 課程示範 ---------- */

    const repeat = (alg, times, label) => Array.from({ length: times }, (_, i) => ({ alg, label: `${label} 第 ${i + 1} 次` }));
    const DEMOS = {
        cross: {
            title: "小白花 → 白色十字", note: "黃色朝上。灰色先不用管，只看白色邊塊。", mask: "cross", view: "front",
            groups: [
                { alg: "F2", label: "前兩下", why: "藍白花瓣已經對準藍色中心，前面轉兩下，白色翻到底面" },
                { alg: "U", label: "對中心：左", why: "轉頂層，讓下一片花瓣對到同色中心" },
                { alg: "R2", label: "上兩下（右面兩下）", why: "紅白花瓣對準紅色中心" },
                { alg: "U2", label: "對中心：左兩下" },
                { alg: "B2", label: "後兩下", why: "綠白花瓣對準綠色中心" },
                { alg: "U", label: "對中心：左" },
                { alg: "L2", label: "左面兩下", why: "橘白花瓣對準橘色中心" }
            ]
        },
        corner1: { title: "白色朝右：上左下右 ×1", note: "白色朝下握。橘框是要放的角塊，它的家在正下方。", mask: "layer1", marked: [[1, -1, 1]], groups: repeat(ALG.sexy, 1, "上左下右") },
        corner3: { title: "白色朝上：上左下右 ×3", note: "白色朝上的角要做三次。", mask: "layer1", marked: [[1, -1, 1]], groups: repeat(ALG.sexy, 3, "上左下右") },
        corner5: { title: "白色朝前：上左下右 ×5", note: "做五次。中間看起來會亂掉，做滿就會回來。", mask: "layer1", marked: [[1, -1, 1]], groups: repeat(ALG.sexy, 5, "上左下右") },
        right: {
            title: "第二層：往右放", note: "橘框的邊塊正面已對齊藍色中心，頂上是紅色 → 往右放。", mask: "layer2", marked: [[1, 0, 1]],
            groups: [
                { alg: "U", label: "左：先讓開" }, { alg: "R U' R'", label: "上 右 下" },
                { alg: "U'", label: "右" }, { alg: "F' U F", label: "前逆 左 前順" }
            ]
        },
        left: {
            title: "第二層：往左放", note: "橘框的邊塊頂上是橘色 → 往左放。", mask: "layer2", marked: [[-1, 0, 1]],
            groups: [
                { alg: "U'", label: "右：先讓開" }, { alg: "L' U L", label: "左面上 左 左面下" },
                { alg: "U", label: "左" }, { alg: "F U' F'", label: "前順 右 前逆" }
            ]
        },
        line: {
            title: "黃色十字：一字", note: "一字要橫放（左右方向），做一次就變十字。", mask: "ytop",
            groups: [{ alg: "F", label: "前順" }, { alg: ALG.sexy, label: "上左下右" }, { alg: "F'", label: "前逆" }]
        },
        ell: {
            title: "黃色十字：L 形", note: "L 形放在左邊和後面，做一次變一字，再做一次變十字。", mask: "ytop",
            groups: [
                { alg: "F", label: "第 1 次：前順" }, { alg: ALG.sexy, label: "上左下右" }, { alg: "F'", label: "前逆 → 變一字" },
                { alg: "F", label: "第 2 次：前順" }, { alg: ALG.sexy, label: "上左下右" }, { alg: "F'", label: "前逆 → 十字" }
            ]
        },
        dot: {
            title: "黃色十字：一點", note: "一點直接做，會變成 L 形，轉頂層放好再繼續。", mask: "ytop",
            groups: [
                { alg: ALG.yellowCross, label: "第 1 次 → 變 L 形" }, { alg: "U2", label: "左兩下：L 轉到左後" },
                { alg: ALG.yellowCross, label: "第 2 次 → 變一字" }, { alg: ALG.yellowCross, label: "第 3 次 → 十字" }
            ]
        }
    };

    /* ---------- 小魚全黃 ---------- */

    const YELLOW_PATTERNS = Core.yellowPatterns();
    const yellowCases = Core.YELLOW_CASES.map((c) => ({ ...c, base: Core.fromSolution(c.alg) }));
    yellowCases.forEach((c) => { c.route = Core.suneRoute(c.base); });
    const yellowCaseByKey = new Map();
    for (const c of yellowCases) {
        const state = Core.clone(c.base);
        for (let i = 0; i < 4; i += 1) {
            yellowCaseByKey.set(Core.yellowKey(Core.cornerYellow(state)), c);
            Core.apply(state, "U");
        }
    }
    const lastCases = Core.LAST_CASES.map((c) => ({ ...c, base: Core.fromSolution(c.alg) }));
    lastCases.forEach((c) => { c.route = Core.lastLayerRoute(c.base); });
    const LAST_PATTERNS = Core.lastLayerPatterns();

    const markFrontLeft = (c) => (c.gx === -1 && c.gz === 1) || (c.gx === -2 && c.gz === 1) || (c.gx === -1 && c.gz === 2);
    const yellowOnly = (c) => (c.sticker.c === "U" ? COLOR.U : MASK_COLOR);
    const routeText = (steps) => steps.map((s) => {
        const named = { [ALG.sune]: "小魚", [ALG.antiSune]: "反小魚", [ALG.tPerm]: "T 公式", [ALG.ua]: "Ua", [ALG.ub]: "Ub" }[s.alg];
        return named ? `<b>${named}</b>` : word(s.alg);
    }).join(" → ");

    function renderSuneRules() {
        const examples = { 1: yellowCases[0].base, 0: yellowCases[2].base, 2: yellowCases[4].base };
        const ready = (state) => {
            const need = Core.SUNE_NEED[Core.yellowCount(state)];
            const turn = AUF.find((u) => Core.cornerYellow(Core.apply(Core.clone(state), u)).UFL === need);
            return Core.apply(Core.clone(state), turn || "");
        };
        const text = {
            1: ["1 個黃角", "黃角放<b>左前上</b>（黃色朝上）"],
            0: ["0 個黃角", "左前上角的黃色朝<b>左</b>"],
            2: ["2 個黃角", "左前上角的黃色朝<b>前</b>"]
        };
        $("sune-rules").innerHTML = [1, 0, 2].map((n) => `<div class="rule"><div class="big">${text[n][0]}</div>`
            + `<div class="tv">${topSvg(ready(examples[n]), { cell: 26, width: 150, fill: yellowOnly, mark: markFrontLeft })}</div>`
            + `<div>${text[n][1]}</div><div class="do">→ 做小魚</div></div>`).join("");
    }

    function renderGalleries() {
        $("yellow-gallery").innerHTML = yellowCases.map((c, i) => `<div class="case"><h4>${c.name}</h4><div class="meta">${c.sub}</div>`
            + `<div class="tv">${topSvg(c.base, { cell: 24, width: 140, fill: yellowOnly, mark: markFrontLeft })}</div>`
            + `<div class="route">照規則：${routeText(c.route)}</div><button class="primary" type="button" data-yellow="${i}">▶ 播放六面</button></div>`).join("");
        $("last-gallery").innerHTML = lastCases.map((c, i) => `<div class="case"><h4>${c.name}</h4><div class="meta">${c.sub}</div>`
            + `<div class="tv">${topSvg(c.base, { cell: 24, width: 140 })}</div>`
            + `<div class="route">照規則：${routeText(c.route)}</div><button class="primary" type="button" data-last="${i}">▶ 播放六面</button></div>`).join("");
    }

    /* 小魚小幫手：每個角點出黃色在哪一格 */
    let yellowInput = Core.cornerYellow(yellowCases[0].base);
    const cornerAt = (gx, gz) => {
        const x = Math.max(-1, Math.min(1, gx));
        const z = Math.max(-1, Math.min(1, gz));
        if (!x || !z) {
            return null;
        }
        return Object.keys(Core.CORNERS).find((key) => Core.CORNERS[key][0] === x && Core.CORNERS[key][2] === z);
    };

    function drawYellowEditor() {
        $("yellow-editor").innerHTML = topSvg(Core.solved(), {
            cell: 42,
            edit: true,
            mark: markFrontLeft,
            fill: (c) => {
                const corner = cornerAt(c.gx, c.gz);
                if (!corner) {
                    return c.face === "U" ? COLOR.U : MASK_COLOR;
                }
                return yellowInput[corner] === c.face ? COLOR.U : MASK_COLOR;
            }
        });
        $("yellow-editor").querySelectorAll(".edit").forEach((rect) => {
            const corner = cornerAt(Number(rect.dataset.x), Number(rect.dataset.z));
            if (!corner) {
                rect.classList.remove("edit");
                return;
            }
            rect.setAttribute("role", "button");
            rect.setAttribute("aria-label", "這一格是黃色");
            rect.addEventListener("click", () => {
                yellowInput = { ...yellowInput, [corner]: rect.dataset.f };
                drawYellowEditor();
            });
        });
        analyseYellow();
    }

    function analyseYellow() {
        const box = $("yellow-result");
        if (Object.values(yellowInput).some((v) => !v)) {
            box.className = "result";
            box.innerHTML = "每個角都要點一格黃色（頂面那格或側面那格）。";
            return;
        }
        const state = YELLOW_PATTERNS.get(Core.yellowKey(yellowInput));
        if (!state) {
            box.className = "result bad";
            box.innerHTML = "<b>這個組合不會出現。</b><br>通常是某一個角看錯了：每個角塊只有一格黃色，請再對照一次。";
            return;
        }
        const count = Core.yellowCount(state);
        if (count === 4) {
            box.className = "result";
            box.innerHTML = "<b>頂面已經全黃了！</b>直接到「⑥ 最後一層」。";
            return;
        }
        const steps = Core.suneRoute(state);
        const known = yellowCaseByKey.get(Core.yellowKey(yellowInput));
        box.className = "result";
        box.innerHTML = `<b>${known ? `${known.name}｜` : ""}頂面 ${count} 個黃角</b><ol>`
            + steps.map((s) => `<li><b>${s.label}</b>${s.alg === ALG.sune ? "：上 左 下 左 上 左兩下 下" : `<br><span class="why">${s.why}</span>`}</li>`).join("")
            + `</ol><button class="primary" type="button" id="yellow-go">▶ 在方塊上播放</button>`
            + "<p class=\"note\">模擬器只保證黃色跟你一樣，側面其他顏色可能不同，不影響做法。</p>";
        $("yellow-go").addEventListener("click", () => load({ title: "你的方塊：十字 → 全黃", note: "照你點的黃色位置模擬。", base: state, groups: steps }));
    }

    /* 最後一層小幫手：四個側面上排的顏色 */
    const CYCLE = ["F", "R", "B", "L"];
    const SIDE_INDEX = { F: 0, R: 1, B: 2, L: 3 };
    const column = (face, gx, gz) => (face === "F" ? gx + 1 : face === "R" ? 1 - gz : face === "B" ? 1 - gx : gz + 1);
    let lastInput = Core.sideRows(lastCases[2].base).map((row) => [...row]);

    function drawLastEditor() {
        $("last-editor").innerHTML = topSvg(Core.solved(), {
            cell: 42,
            edit: true,
            fill: (c) => (c.face === "U" ? COLOR.U : COLOR[lastInput[SIDE_INDEX[c.face]][column(c.face, c.gx, c.gz)]])
        });
        $("last-editor").querySelectorAll(".edit").forEach((rect) => {
            const face = rect.dataset.f;
            if (face === "U") {
                rect.classList.remove("edit");
                return;
            }
            rect.setAttribute("role", "button");
            rect.setAttribute("aria-label", "切換這一格的顏色");
            rect.addEventListener("click", () => {
                const row = lastInput[SIDE_INDEX[face]];
                const i = column(face, Number(rect.dataset.x), Number(rect.dataset.z));
                row[i] = CYCLE[(CYCLE.indexOf(row[i]) + 1) % CYCLE.length];
                drawLastEditor();
            });
        });
        analyseLast();
    }

    function analyseLast() {
        const box = $("last-result");
        const state = LAST_PATTERNS.get(lastInput.map((row) => row.join("")).join(""));
        if (!state) {
            const counts = {};
            lastInput.flat().forEach((c) => { counts[c] = (counts[c] || 0) + 1; });
            const off = CYCLE.filter((c) => counts[c] !== 3);
            box.className = "result bad";
            box.innerHTML = "<b>這個配色不會出現。</b><br>" + (off.length
                ? `每個顏色應該剛好出現 3 次，目前 ${off.map((c) => `${Core.COLOR_NAME[c]} ${counts[c] || 0} 次`).join("、")}。`
                : "可能某兩格看反了，或藍色中心沒有朝前。");
            return;
        }
        if (Core.isSolved(state)) {
            box.className = "result";
            box.innerHTML = "<b>已經六面完成！</b>";
            return;
        }
        const steps = Core.lastLayerRoute(state);
        box.className = "result";
        box.innerHTML = "<ol>" + steps.map((s) => `<li><b>${s.label}</b>${Core.parse(s.alg).length > 1 ? `：${Core.words(s.alg)}` : ""}<br><span class="why">${s.why}</span></li>`).join("")
            + "</ol><button class=\"primary\" type=\"button\" id=\"last-go\">▶ 在方塊上播放</button>";
        $("last-go").addEventListener("click", () => load({ title: "你的方塊：最後一層", note: "照你輸入的側面顏色模擬。", base: state, groups: steps }));
    }

    /* ---------- 填入課文 ---------- */

    function fillLessons() {
        $("notation-rows").innerHTML = ["R", "R'", "U", "U'", "U2", "R2", "F", "F'", "L", "L'", "D", "D'", "y"].map((m) => `<tr>`
            + `<td><span class="mv"><span class="ar">${arrow(m)}</span><b>${word(m)}</b></span></td><td class="mono">${m}</td><td>${describe(m)}</td>`
            + `<td><button class="ghost small" type="button" data-one="${m}">看動畫</button></td></tr>`).join("");
        $("free-buttons").innerHTML = ["R", "R'", "U", "U'", "F", "F'", "L", "L'", "U2", "R2", "D", "D'"].map((m) => `<button class="ghost" type="button" data-free="${m}"><b>${word(m)}</b><small>${m}</small></button>`).join("");

        $("f-sexy").innerHTML = formulaChips(ALG.sexy);
        $("f-right").innerHTML = `<span class="tag">讓開</span>${formulaChips("U")}<span class="tag">右手</span>${formulaChips("R U' R'")}<span class="sep">｜</span>${formulaChips("U'")}<span class="tag">收邊</span>${formulaChips("F' U F")}`;
        $("f-left").innerHTML = `<span class="tag">讓開</span>${formulaChips("U'")}<span class="tag">左手</span>${formulaChips("L' U L")}<span class="sep">｜</span>${formulaChips("U")}<span class="tag">收邊</span>${formulaChips("F U' F'")}`;
        $("f-cross").innerHTML = `${formulaChips("F")}<span class="tag">上左下右</span>${formulaChips(ALG.sexy)}${formulaChips("F'")}`;
        $("f-sune").innerHTML = `<span class="tag">小魚</span>${formulaChips(ALG.sune)}`;
        $("f-anti").innerHTML = `<span class="tag">反小魚</span>${formulaChips(ALG.antiSune)}`;
        $("f-t").innerHTML = `<span class="tag">T 公式</span>${formulaChips(ALG.sexy)}<span class="sep">｜</span>${formulaChips("R' F R2")}<span class="sep">｜</span>${formulaChips("U' R' U'")}<span class="sep">｜</span>${formulaChips("R U R' F'")}`;
        $("f-ua").innerHTML = `<span class="tag">Ua</span>${formulaChips(ALG.ua)}`;
        $("f-ub").innerHTML = `<span class="tag">Ub</span>${formulaChips(ALG.ub)}`;

        $("cheat-rows").innerHTML = CHEAT.map((row, i) => `<tr><td class="stage-name"><b>${row[0]}</b>${row[1] ? `<small>${row[1]}</small>` : ""}</td>`
            + `<td><div class="formula">${formulaChips(row[2])}</div></td><td><button class="ghost small" type="button" data-cheat="${i}" aria-label="播放${row[0]}">▶</button></td></tr>`).join("");
    }

    const CHEAT = [
        ["② 白色角", "上左下右", ALG.sexy],
        ["③ 第二層往右", "", ALG.right],
        ["③ 第二層往左", "", ALG.left],
        ["④ 黃色十字", "前順＋上左下右＋前逆", ALG.yellowCross],
        ["⑤ 全黃", "小魚", ALG.sune],
        ["⑤ 加分", "反小魚", ALG.antiSune],
        ["⑥ 換角", "T 公式", ALG.tPerm],
        ["⑥ 換邊", "Ua", ALG.ua],
        ["⑥ 換邊", "Ub", ALG.ub]
    ];

    document.addEventListener("click", (event) => {
        const target = event.target.closest("[data-demo], [data-one], [data-free], [data-yellow], [data-last], [data-cheat]");
        if (!target) {
            return;
        }
        const data = target.dataset;
        if (data.demo) {
            load(DEMOS[data.demo]);
        } else if (data.one) {
            load({ title: `${word(data.one)}（${data.one}）`, note: describe(data.one), setup: "", groups: [{ alg: data.one, label: word(data.one) }] });
            setTimeout(() => step(1), 250);
        } else if (data.free) {
            freeMove(data.free);
        } else if (data.yellow) {
            const c = yellowCases[Number(data.yellow)];
            load({ title: `全黃：${c.name}`, note: `${c.sub}。只用小魚，照規則做。`, base: c.base, groups: c.route });
        } else if (data.last) {
            const c = lastCases[Number(data.last)];
            load({ title: `最後一層：${c.name}`, note: c.sub, base: c.base, groups: c.route, view: "front" });
        } else if (data.cheat) {
            const row = CHEAT[Number(data.cheat)];
            load({ title: row[0] + (row[1] ? `：${row[1]}` : ""), note: "從完成狀態反推出的起始狀態，做完會回到完成。", groups: [{ alg: row[2], label: row[1] || row[0] }] });
        }
    });

    $("free-reset").addEventListener("click", () => freeStart("自由練習", "回到完成狀態。", ""));
    $("free-undo").addEventListener("click", freeUndo);
    $("free-scramble").addEventListener("click", () => {
        const alg = scramble();
        freeStart("自由練習（已打亂）", `打亂公式：${alg}`, alg);
    });
    $("free-sexy6").addEventListener("click", () => load({ title: "上左下右 ×6", note: "連做六次，方塊會回到原樣。", setup: "", groups: repeat(ALG.sexy, 6, "上左下右") }));
    $("yellow-clear").addEventListener("click", () => {
        yellowInput = { UFL: null, UFR: null, UBR: null, UBL: null };
        drawYellowEditor();
    });
    $("last-reset").addEventListener("click", () => {
        lastInput = CYCLE.map((face) => [face, face, face]);
        drawLastEditor();
    });

    /* ---------- 分頁 ---------- */

    const sections = [...document.querySelectorAll("section.ls")];
    const FIRST_DEMO = {
        basics: () => ({ title: "上左下右（R U R' U'）", note: "右手公式。按「下一手」看每一步。", setup: "", groups: [{ alg: ALG.sexy, label: "上左下右" }] }),
        cross: () => DEMOS.cross,
        layer1: () => DEMOS.corner1,
        layer2: () => DEMOS.right,
        ycross: () => DEMOS.dot,
        yellow: () => ({ title: `全黃：${yellowCases[0].name}`, note: yellowCases[0].sub, base: yellowCases[0].base, groups: yellowCases[0].route }),
        last: () => ({ title: `最後一層：${lastCases[0].name}`, note: lastCases[0].sub, base: lastCases[0].base, groups: lastCases[0].route }),
        cheat: () => null
    };

    function openTab(tab) {
        sections.forEach((section) => { section.hidden = section.dataset.tab !== tab; });
        document.querySelectorAll("#tabs button").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === tab)));
        saveUi({ tab });
        const demo = FIRST_DEMO[tab] && FIRST_DEMO[tab]();
        if (demo) {
            load({ ...demo, scroll: false });
        }
    }

    $("tabs").innerHTML = sections.map((section) => `<button type="button" role="tab" data-tab="${section.dataset.tab}">${section.dataset.name}${section.dataset.star ? '<span class="star" aria-hidden="true">★</span>' : ""}</button>`).join("");
    $("tabs").addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (button) {
            openTab(button.dataset.tab);
            history.replaceState(null, "", `#${button.dataset.tab}`);
        }
    });

    const ui = readUi();
    if (["220", "420", "700"].includes(ui.speed)) {
        speed.value = ui.speed;
    }
    fillLessons();
    build3d();
    setView();
    renderSuneRules();
    renderGalleries();
    drawYellowEditor();
    drawLastEditor();
    const known = (tab) => sections.some((section) => section.dataset.tab === tab);
    const hash = location.hash.slice(1);
    openTab(known(hash) ? hash : known(ui.tab) ? ui.tab : "yellow");

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (Math.abs(cubieSize() - size) > 1) {
                build3d();
                render();
            }
        }, 200);
    });

    // 給瀏覽器驗收讀狀態用，不是公開介面。
    window.CubeApp = { player, isSolved: () => Core.isSolved(player.state) };
})();
