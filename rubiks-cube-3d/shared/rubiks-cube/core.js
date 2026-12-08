/*
 * 魔術方塊教室的純計算：貼紙模擬、口訣對照、公式、小魚全黃規則與最後一層規則。
 * Node 測試與瀏覽器共用，不碰 DOM。
 *
 * 座標：x 往右、y 往上、z 往前。握法固定黃色朝上（U）、藍色朝前（F）、紅色在右（R）。
 * 每張貼紙記錄位置 p、朝向 n、顏色 c（用原本所在面的字母表示），以及所屬方塊的原始位置 h。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.CubeCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const FACES = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
    const SIDES = ["F", "R", "B", "L"];
    const COLOR_NAME = { U: "黃", D: "白", F: "藍", B: "綠", R: "紅", L: "橘" };

    // 每種轉動：[軸, 轉哪幾層, 正向轉一次是幾個 90°（正值＝從軸的正方向看逆時針）]
    const MOVES = {
        R: [0, [1], -1], L: [0, [-1], 1], M: [0, [0], 1],
        U: [1, [1], -1], D: [1, [-1], 1],
        F: [2, [1], -1], B: [2, [-1], 1],
        r: [0, [1, 0], -1], y: [1, [-1, 0, 1], -1]
    };

    // 口訣：w 是口訣，a 是箭頭，d 是白話說明。
    const MNEMONIC = {
        "R": { w: "上", a: "↑", d: "右邊那一排往上推" },
        "R'": { w: "下", a: "↓", d: "右邊那一排往下拉" },
        "R2": { w: "上兩下", a: "⇈", d: "右邊那一排轉兩格（180°）" },
        "U": { w: "左", a: "←", d: "頂層往左撥一格" },
        "U'": { w: "右", a: "→", d: "頂層往右撥一格" },
        "U2": { w: "左兩下", a: "⇇", d: "頂層轉兩格（180°）" },
        "F": { w: "前順", a: "↻", d: "面對你的那一面順時針轉" },
        "F'": { w: "前逆", a: "↺", d: "面對你的那一面逆時針轉" },
        "F2": { w: "前兩下", a: "↻↻", d: "前面轉兩格" },
        "L": { w: "左面下", a: "↓", d: "左邊那一排往下" },
        "L'": { w: "左面上", a: "↑", d: "左邊那一排往上" },
        "L2": { w: "左面兩下", a: "⇊", d: "左邊那一排轉兩格" },
        "B2": { w: "後兩下", a: "↻↻", d: "後面轉兩格" },
        "D": { w: "底順", a: "→", d: "底層往右" },
        "D'": { w: "底逆", a: "←", d: "底層往左" },
        "y": { w: "整顆往左", a: "⟲", d: "整顆方塊像「左」那樣轉一格（只是換面）" },
        "y'": { w: "整顆往右", a: "⟳", d: "整顆方塊往右轉一格（只是換面）" },
        "y2": { w: "整顆半圈", a: "⟲⟲", d: "整顆方塊轉半圈（只是換面）" }
    };

    const ALG = {
        sexy: "R U R' U'",
        sune: "R U R' U R U2 R'",
        antiSune: "R U2 R' U' R U' R'",
        yellowCross: "F R U R' U' F'",
        right: "U R U' R' U' F' U F",
        left: "U' L' U L U F U' F'",
        tPerm: "R U R' U' R' F R2 U' R' U' R U R' F'",
        ua: "R U' R U R U R U' R' U' R2",
        ub: "R2 U R U R' U' R' U' R' U R'"
    };
    const AUF = ["", "U", "U2", "U'"];

    function solved() {
        const stickers = [];
        for (const face of Object.keys(FACES)) {
            const n = FACES[face];
            for (let a = -1; a <= 1; a += 1) {
                for (let b = -1; b <= 1; b += 1) {
                    let p;
                    if (n[0]) {
                        p = [n[0], a, b];
                    } else if (n[1]) {
                        p = [a, n[1], b];
                    } else {
                        p = [a, b, n[2]];
                    }
                    stickers.push({ p, n: [...n], c: face, h: [...p] });
                }
            }
        }
        return stickers;
    }

    function rotate(v, axis, quarters) {
        let [x, y, z] = v;
        const times = ((quarters % 4) + 4) % 4;
        for (let i = 0; i < times; i += 1) {
            if (axis === 0) {
                [y, z] = [-z, y];
            } else if (axis === 1) {
                [z, x] = [-x, z];
            } else {
                [x, y] = [-y, x];
            }
        }
        return [x, y, z];
    }

    function token(text) {
        const match = /^([RLUDFBMry])(2|')?$/.exec(text);
        if (!match) {
            throw new Error(`看不懂的轉動：${text}`);
        }
        return { base: match[1], times: match[2] === "2" ? 2 : match[2] === "'" ? -1 : 1, text };
    }

    function parse(alg) {
        return String(alg || "").trim().split(/\s+/).filter(Boolean).map(token);
    }

    // 回傳這一手的軸、層與角度（90° 的倍數），3D 動畫也用這個。
    function moveInfo(text) {
        const move = token(text);
        const [axis, layers, dir] = MOVES[move.base];
        return { axis, layers, quarters: dir * move.times };
    }

    function apply(state, alg) {
        for (const move of parse(alg)) {
            const { axis, layers, quarters } = moveInfo(move.text);
            for (const sticker of state) {
                if (layers.includes(sticker.p[axis])) {
                    sticker.p = rotate(sticker.p, axis, quarters);
                    sticker.n = rotate(sticker.n, axis, quarters);
                }
            }
        }
        return state;
    }

    const clone = (state) => state.map((s) => ({ p: [...s.p], n: [...s.n], c: s.c, h: s.h }));
    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

    function invertToken(text) {
        const move = token(text);
        return move.base + (move.times === 2 ? "2" : move.times === 1 ? "'" : "");
    }

    const invert = (alg) => parse(alg).reverse().map((m) => invertToken(m.text)).join(" ");

    function faceOf(n) {
        return Object.keys(FACES).find((face) => same(FACES[face], n));
    }

    // 展開圖的格子編號：每一面都是「正對著那一面看」的左上到右下。
    function gridIndex(face, p) {
        const [x, y, z] = p;
        switch (face) {
            case "U": return (z + 1) * 3 + (x + 1);
            case "D": return (1 - z) * 3 + (x + 1);
            case "F": return (1 - y) * 3 + (x + 1);
            case "B": return (1 - y) * 3 + (1 - x);
            case "R": return (1 - y) * 3 + (1 - z);
            default: return (1 - y) * 3 + (z + 1);
        }
    }

    function net(state) {
        const out = { U: [], D: [], F: [], B: [], R: [], L: [] };
        for (const sticker of state) {
            const face = faceOf(sticker.n);
            out[face][gridIndex(face, sticker.p)] = sticker;
        }
        return out;
    }

    function netColors(state) {
        const grid = net(state);
        const out = {};
        for (const face of Object.keys(grid)) {
            out[face] = grid[face].map((s) => s.c);
        }
        return out;
    }

    // 跟中心比，整顆方塊轉過（y）也能判斷。
    function isSolved(state) {
        const grid = netColors(state);
        return Object.keys(grid).every((face) => grid[face].every((c) => c === grid[face][4]));
    }

    const word = (move) => (MNEMONIC[move] || { w: move }).w;
    const words = (alg) => parse(alg).map((m) => word(m.text)).join(" ");

    /* ---------- 小魚全黃（十字完成後） ---------- */

    const CORNERS = { UFL: [-1, 1, 1], UFR: [1, 1, 1], UBR: [1, 1, -1], UBL: [-1, 1, -1] };
    // 頂面黃角數 → 「左前上角」的黃色要朝哪裡
    const SUNE_NEED = { 1: "U", 0: "L", 2: "F" };

    function cornerYellow(state) {
        const out = {};
        for (const key of Object.keys(CORNERS)) {
            const sticker = state.find((s) => s.c === "U" && same(s.p, CORNERS[key]));
            out[key] = faceOf(sticker.n);
        }
        return out;
    }

    const yellowKey = (o) => o.UFL + o.UFR + o.UBR + o.UBL;
    const yellowCount = (state) => Object.values(cornerYellow(state)).filter((f) => f === "U").length;

    function suneRoute(start) {
        const state = clone(start);
        const steps = [];
        let times = 0;
        for (let round = 0; round < 6; round += 1) {
            const count = yellowCount(state);
            if (count === 4) {
                break;
            }
            if (!(count in SUNE_NEED)) {
                return null;
            }
            const turn = AUF.find((u) => cornerYellow(apply(clone(state), u)).UFL === SUNE_NEED[count]);
            if (turn === undefined) {
                return null;
            }
            const why = count === 1
                ? "頂面 1 個黃角（小魚）：黃角要在左前上方"
                : count === 0
                    ? "頂面 0 個黃角：左前上角的黃色要朝「左」"
                    : "頂面 2 個黃角：左前上角的黃色要朝「前」";
            if (turn) {
                steps.push({ alg: turn, label: `轉頂層「${word(turn)}」對位`, why });
                apply(state, turn);
            }
            times += 1;
            steps.push({ alg: ALG.sune, label: `小魚 第 ${times} 次`, why: turn ? "對好位置了，做完整七手" : why });
            apply(state, ALG.sune);
        }
        return yellowCount(state) === 4 ? steps : null;
    }

    /* ---------- 最後一層：車燈＋T、Ua／Ub ---------- */

    const sideRows = (state) => {
        const grid = netColors(state);
        return SIDES.map((face) => grid[face].slice(0, 3));
    };
    const sideKey = (state) => sideRows(state).map((row) => row.join("")).join("");

    function lastLayerRoute(start) {
        let state = clone(start);
        const steps = [];
        // 步驟 A：換角
        for (let round = 0; round < 3; round += 1) {
            const rows = sideRows(state);
            if (rows.every((row) => row[0] === row[2])) {
                break;
            }
            const turn = AUF.find((u) => {
                const left = sideRows(apply(clone(state), u))[3];
                return left[0] === left[2];
            });
            if (turn) {
                steps.push({ alg: turn, label: `轉頂層「${word(turn)}」`, why: "把車燈（同色的兩個角）轉到左面" });
                apply(state, turn);
            }
            steps.push({
                alg: ALG.tPerm,
                label: "T 公式：換右邊兩個角",
                why: turn !== undefined ? "車燈在左面，T 公式把右邊兩個角互換" : "沒有車燈：先做一次 T 公式，做完就會出現車燈"
            });
            apply(state, ALG.tPerm);
        }
        // 角對齊中心
        for (const turn of AUF) {
            const moved = apply(clone(state), turn);
            const rows = sideRows(moved);
            if (SIDES.every((face, i) => rows[i][0] === face)) {
                if (turn) {
                    steps.push({ alg: turn, label: `轉頂層「${word(turn)}」`, why: "讓四個角都對齊各自的中心" });
                    state = moved;
                }
                break;
            }
        }
        // 步驟 B：換邊
        for (let round = 0; round < 3; round += 1) {
            const grid = netColors(state);
            const done = SIDES.map((face) => grid[face][1] === grid[face][4]);
            if (done.every(Boolean)) {
                break;
            }
            const solvedSide = done.findIndex(Boolean);
            if (solvedSide < 0) {
                steps.push({ alg: ALG.ua, label: "Ua（先做一次）", why: "四面都沒有完整的一面：先做一次 Ua，就會出現完整的一面" });
                apply(state, ALG.ua);
                continue;
            }
            const spin = ["y2", "y'", "", "y"][solvedSide];
            if (spin) {
                steps.push({ alg: spin, label: word(spin), why: "把上排三格同色的那一面轉到後面" });
                apply(state, spin);
            }
            const after = netColors(state);
            const useUa = after.F[1] === after.R[4];
            steps.push({
                alg: useUa ? ALG.ua : ALG.ub,
                label: useUa ? "Ua：三邊轉一圈" : "Ub：三邊反向轉一圈",
                why: useUa ? "前面上排中間那格跟右面中心同色 → Ua" : "前面上排中間那格跟左面中心同色 → Ub"
            });
            apply(state, useUa ? ALG.ua : ALG.ub);
        }
        return isSolved(state) ? steps : null;
    }

    /* ---------- 所有可能情況（給小幫手查表） ---------- */

    function explore(keyOf, moves) {
        const map = new Map();
        let frontier = [solved()];
        map.set(keyOf(frontier[0]), frontier[0]);
        while (frontier.length) {
            const next = [];
            for (const state of frontier) {
                for (const move of moves) {
                    const moved = apply(clone(state), move);
                    const key = keyOf(moved);
                    if (!map.has(key)) {
                        map.set(key, moved);
                        next.push(moved);
                    }
                }
            }
            frontier = next;
        }
        return map;
    }

    // 十字完成後角的朝向：27 種。
    const yellowPatterns = () => explore((s) => yellowKey(cornerYellow(s)), ["U", ALG.sune, ALG.antiSune]);
    // 全黃後側面上排的排列：288 種（含頂層轉向）。
    const lastLayerPatterns = () => explore(sideKey, ["U", ALG.tPerm, ALG.ua]);

    const fromSolution = (alg) => apply(solved(), invert(alg));

    const YELLOW_CASES = [
        { id: "sune", name: "小魚", sub: "頂面 1 個黃角・魚頭在左前", alg: ALG.sune },
        { id: "anti", name: "反小魚", sub: "頂面 1 個黃角・魚頭在右後", alg: ALG.antiSune },
        { id: "h", name: "雙車燈（H）", sub: "頂面 0 個黃角・左右兩面各一對黃", alg: "R U2 R' U' R U R' U' R U' R'" },
        { id: "pi", name: "單車燈（Pi）", sub: "頂面 0 個黃角・只有一面一對黃", alg: "R U2 R2 U' R2 U' R2 U2 R" },
        { id: "u", name: "車頭（U）", sub: "頂面 2 個黃角・同一邊相鄰", alg: "R2 D R' U2 R D' R' U2 R'" },
        { id: "t", name: "T 形", sub: "頂面 2 個黃角・同一邊相鄰", alg: "r U R' U' r' F R F'" },
        { id: "l", name: "領結（L）", sub: "頂面 2 個黃角・斜對角", alg: "F R' F' r U R U' r'" }
    ];

    const LAST_CASES = [
        { id: "t", name: "有一組車燈", sub: "某一面左右兩角同色 → T 公式", alg: ALG.tPerm },
        { id: "y", name: "沒有車燈（對角）", sub: "四面都沒有車燈 → 先做一次 T", alg: "F R U' R' U' R U R' F' R U R' U' R' F R F'" },
        { id: "ua", name: "三邊循環（Ua）", sub: "後面完整・前面中間是右面的顏色", alg: ALG.ua },
        { id: "ub", name: "三邊循環（Ub）", sub: "後面完整・前面中間是左面的顏色", alg: ALG.ub },
        { id: "h", name: "對邊互換（H）", sub: "四面都沒有完整的一面", alg: "M2 U M2 U2 M2 U M2" },
        { id: "z", name: "相鄰互換（Z）", sub: "四面都沒有完整的一面", alg: "M2 U M2 U M' U2 M2 U2 M' U2" }
    ];

    return {
        FACES, SIDES, COLOR_NAME, MNEMONIC, ALG, AUF, CORNERS, SUNE_NEED, YELLOW_CASES, LAST_CASES,
        solved, apply, clone, same, parse, token, moveInfo, invert, invertToken, faceOf, net, netColors, isSolved,
        word, words, cornerYellow, yellowKey, yellowCount, suneRoute, sideRows, sideKey, lastLayerRoute,
        yellowPatterns, lastLayerPatterns, fromSolution
    };
});
