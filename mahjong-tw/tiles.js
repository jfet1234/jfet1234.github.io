/*
 * 麻將牌面的 SVG 圖：萬子寫國字、筒子畫圓、條子畫竹條，字牌與花牌寫字。
 * 顏色用 class（ink-red 等），實際色碼在 styles.css 指向 theme.css 的 --hub-mj-*。
 */
(function (root) {
    "use strict";

    const NUMERALS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    // 位置用 0～1 的比例，畫的時候換算到牌面（左右留 3、上下留 3）
    const DOTS = {
        1: [[0.5, 0.5]],
        2: [[0.5, 0.27], [0.5, 0.73]],
        3: [[0.22, 0.2], [0.5, 0.5], [0.78, 0.8]],
        4: [[0.27, 0.28], [0.73, 0.28], [0.27, 0.72], [0.73, 0.72]],
        5: [[0.25, 0.22], [0.75, 0.22], [0.5, 0.5], [0.25, 0.78], [0.75, 0.78]],
        6: [[0.27, 0.17], [0.73, 0.17], [0.27, 0.5], [0.73, 0.5], [0.27, 0.83], [0.73, 0.83]],
        7: [[0.2, 0.12], [0.5, 0.22], [0.8, 0.32], [0.27, 0.6], [0.73, 0.6], [0.27, 0.86], [0.73, 0.86]],
        8: [[0.27, 0.12], [0.73, 0.12], [0.27, 0.37], [0.73, 0.37], [0.27, 0.63], [0.73, 0.63], [0.27, 0.88], [0.73, 0.88]],
        9: [[0.2, 0.17], [0.5, 0.17], [0.8, 0.17], [0.2, 0.5], [0.5, 0.5], [0.8, 0.5], [0.2, 0.83], [0.5, 0.83], [0.8, 0.83]]
    };
    const DOT_COLORS = {
        1: ["red"],
        2: ["green", "blue"],
        3: ["blue", "red", "green"],
        4: ["blue", "green", "green", "blue"],
        5: ["blue", "green", "red", "green", "blue"],
        6: ["green", "green", "red", "red", "red", "red"],
        7: ["green", "green", "green", "red", "red", "red", "red"],
        8: Array(8).fill("blue"),
        9: ["blue", "blue", "blue", "red", "red", "red", "green", "green", "green"]
    };
    const STICKS = {
        2: [[0.5, 0.27], [0.5, 0.73]],
        3: [[0.5, 0.27], [0.27, 0.73], [0.73, 0.73]],
        4: [[0.3, 0.27], [0.7, 0.27], [0.3, 0.73], [0.7, 0.73]],
        5: [[0.22, 0.27], [0.78, 0.27], [0.5, 0.5], [0.22, 0.73], [0.78, 0.73]],
        6: [[0.2, 0.27], [0.5, 0.27], [0.8, 0.27], [0.2, 0.73], [0.5, 0.73], [0.8, 0.73]],
        7: [[0.5, 0.17], [0.2, 0.5], [0.5, 0.5], [0.8, 0.5], [0.2, 0.83], [0.5, 0.83], [0.8, 0.83]],
        8: [[0.14, 0.27], [0.38, 0.27], [0.62, 0.27], [0.86, 0.27], [0.14, 0.73], [0.38, 0.73], [0.62, 0.73], [0.86, 0.73]],
        9: [[0.2, 0.17], [0.5, 0.17], [0.8, 0.17], [0.2, 0.5], [0.5, 0.5], [0.8, 0.5], [0.2, 0.83], [0.5, 0.83], [0.8, 0.83]]
    };
    const STICK_RED = { 5: [2], 7: [0], 9: [1, 4, 7] };
    const HONOR_COLORS = { 東: "ink", 南: "ink", 西: "ink", 北: "ink", 中: "red", 發: "green" };
    const FLOWER_NUMBERS = { 春: 1, 夏: 2, 秋: 3, 冬: 4, 梅: 1, 蘭: 2, 竹: 3, 菊: 4 };

    const px = (value) => (3 + value * 24).toFixed(1);
    const py = (value) => (3 + value * 34).toFixed(1);

    function text(x, y, size, color, value) {
        return `<text x="${x}" y="${y}" font-size="${size}" class="ink-${color}" text-anchor="middle" dominant-baseline="central">${value}</text>`;
    }

    function dots(rank) {
        if (rank === 1) {
            return `<circle cx="15" cy="20" r="11" class="fill-green"/><circle cx="15" cy="20" r="8.6" class="fill-face"/><circle cx="15" cy="20" r="6.8" class="fill-blue"/><circle cx="15" cy="20" r="4.8" class="fill-face"/><circle cx="15" cy="20" r="3.2" class="fill-red"/><circle cx="15" cy="20" r="1.2" class="fill-face"/>`;
        }
        const radius = rank === 1 ? 9 : rank === 2 ? 6.2 : rank <= 5 ? 4.6 : 3.7;
        return DOTS[rank].map(([x, y], index) => {
            const color = DOT_COLORS[rank][index];
            return `<circle cx="${px(x)}" cy="${py(y)}" r="${radius}" class="fill-${color}"/><circle cx="${px(x)}" cy="${py(y)}" r="${(radius * 0.45).toFixed(1)}" class="fill-face"/>`;
        }).join("");
    }

    function sticks(rank) {
        if (rank === 1) {
            return `<rect x="12" y="4" width="6" height="32" rx="3" class="fill-green"/><path d="M15 6v28M12.5 13h5M12.5 20h5M12.5 27h5" class="stroke-face"/><circle cx="15" cy="20" r="2.2" class="fill-red"/>`;
        }
        const rows = new Set(STICKS[rank].map(([, y]) => y)).size;
        const height = rows === 2 ? 14 : 9.5;
        const width = rank === 8 ? 3.4 : 4;
        return STICKS[rank].map(([x, y], index) => {
            const color = (STICK_RED[rank] || []).includes(index) ? "red" : "green";
            const left = Number(px(x)) - width / 2;
            const top = Number(py(y)) - height / 2;
            return `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${width}" height="${height}" rx="${width / 2}" class="fill-${color}"/><path d="M${px(x)} ${(top + 1.5).toFixed(1)}v${height - 3}" class="stroke-face"/>`;
        }).join("");
    }

    // 花牌下方的小花草：只用圓、橢圓與線條，顏色走 --hub-mj-petal-* 與 --hub-mj-leaf
    function blossom(cx, cy, r, color) {
        const petals = [0, 72, 144, 216, 288].map((deg) => {
            const rad = (deg - 90) * Math.PI / 180;
            return `<circle cx="${(cx + Math.cos(rad) * r).toFixed(1)}" cy="${(cy + Math.sin(rad) * r).toFixed(1)}" r="${(r * 0.72).toFixed(1)}" class="fill-${color}"/>`;
        }).join("");
        return `${petals}<circle cx="${cx}" cy="${cy}" r="${(r * 0.5).toFixed(1)}" class="fill-gold"/>`;
    }

    function mum(cx, cy, r) {
        const petals = Array.from({ length: 10 }, (_, index) => `<ellipse cx="${cx}" cy="${(cy - r * 0.6).toFixed(1)}" rx="${(r * 0.28).toFixed(1)}" ry="${(r * 0.62).toFixed(1)}" class="fill-gold" transform="rotate(${index * 36} ${cx} ${cy})"/>`).join("");
        return `${petals}<circle cx="${cx}" cy="${cy}" r="${(r * 0.3).toFixed(1)}" class="fill-red"/>`;
    }

    const PLANTS = {
        branch: (color) => `<path d="M8 37 C12 31 15 28 22 22" class="stroke-ink" fill="none" stroke-width="1"/><path d="M14 30 L11 25" class="stroke-ink" fill="none" stroke-width=".8"/>${blossom(21, 23, 2.4, color)}${blossom(11, 25, 2, color)}${blossom(17, 32, 1.8, color)}`,
        lotus: () => `<path d="M15 37 V31" class="stroke-leaf" stroke-width="1.2"/><ellipse cx="9.5" cy="34.5" rx="4" ry="1.8" class="fill-leaf"/><ellipse cx="15" cy="26" rx="2.6" ry="5" class="fill-pink"/><ellipse cx="11.5" cy="27.5" rx="2.3" ry="4.4" class="fill-pink" transform="rotate(-28 11.5 27.5)"/><ellipse cx="18.5" cy="27.5" rx="2.3" ry="4.4" class="fill-pink" transform="rotate(28 18.5 27.5)"/>`,
        mum: () => `<path d="M15 37 V29 M15 34 L11 31" class="stroke-leaf" fill="none" stroke-width="1.1"/>${mum(15, 25.5, 5.2)}`,
        orchid: () => `<path d="M15 37 C12 31 8 28 5 27 M15 37 C15 30 17 26 22 23 M15 37 C17 32 21 31 25 31" class="stroke-leaf" fill="none" stroke-width="1.2"/>${blossom(20, 24, 1.9, "blue")}`,
        bamboo: () => `<path d="M14 38 V19" class="stroke-leaf" stroke-width="2"/><path d="M13 24 h2 M13 30 h2" class="stroke-face" stroke-width=".8"/><path d="M15 25 C19 22 22 22 25 23 C22 25 19 25 15 25 M15 31 C11 28 8 28 5 29 C8 31 11 31 15 31 M15 21 C18 18 21 17 23 17" class="fill-leaf" stroke-width=".6"/>`
    };
    const FLOWER_PLANTS = { 春: ["branch", "pink"], 夏: ["lotus"], 秋: ["mum"], 冬: ["branch", "red"], 梅: ["branch", "pink"], 蘭: ["orchid"], 竹: ["bamboo"], 菊: ["mum"] };

    function svg(tile) {
        let body;
        if (/^m[1-9]$/.test(tile)) {
            body = text(15, 13, 14, "ink", NUMERALS[Number(tile[1])]) + text(15, 29, 15, "red", "萬");
        } else if (/^p[1-9]$/.test(tile)) {
            body = dots(Number(tile[1]));
        } else if (/^s[1-9]$/.test(tile)) {
            body = sticks(Number(tile[1]));
        } else if (tile === "白") {
            body = `<rect x="6" y="7" width="18" height="26" rx="2" class="stroke-blue" fill="none" stroke-width="2.4"/><rect x="9.5" y="10.5" width="11" height="19" class="stroke-blue" fill="none" stroke-width="1"/>`;
        } else if (HONOR_COLORS[tile]) {
            body = text(15, 20, 21, HONOR_COLORS[tile], tile);
        } else if (FLOWER_NUMBERS[tile]) {
            const color = "春夏秋冬".includes(tile) ? "green" : "blue";
            const [plant, petal] = FLOWER_PLANTS[tile];
            body = text(5.5, 5.5, 5.5, "red", FLOWER_NUMBERS[tile]) + text(15, 10.5, 11, color, tile) + PLANTS[plant](petal);
        } else {
            body = "";
        }
        return `<svg viewBox="0 0 30 40" aria-hidden="true" focusable="false">${body}</svg>`;
    }

    root.MahjongTwTiles = { svg };
})(typeof self !== "undefined" ? self : this);
