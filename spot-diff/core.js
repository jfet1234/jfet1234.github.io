/*
 * 大家來找碴：純計算（程式產生的平面插畫場景、做出不同處、輸出 SVG 字串、點擊判定、計時扣秒、提示、分隊計分、手機公開／私密資料）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 *
 * 題目資料格式（精緻插畫題庫與程式題目共用）：
 *   { id, title, kind, width, height, base, changed, diffs: [{ id, x, y, r, label }] }
 *   - 座標都是原圖像素；r 是判定半徑（點在圓內含邊界就算找到）。
 *   - kind "image"：base／changed 是兩張圖的路徑（相對工具資料夾，例如 "assets/puzzles/temple-a.webp"）。
 *   - kind "scene"：base／changed 是場景描述（generateScene 的結果），用 sceneToSvg 畫；
 *     另外有 source: { theme, seed, count }，手機可以用同一份 core.js 重新產生畫面。
 *
 * 場景描述：{ theme, title, width, height, background, zones, objects: [物件] }
 *   物件：{ id, kind, name, x, y, w, h, layer, color, accent, flip, fixed, rest, zone }
 *   - x、y 是物件中心；w、h 是外框大小；layer 小的先畫（0 背景、1 大型家具、2 小東西、3 最上層）。
 *   - color 是主色（換顏色就換這個）、accent 是配色；flip 為 true 時左右翻轉。
 *   - fixed 是背景或大型家具（不會拿來做不同處）；rest 是放在桌面／地上的東西（只會左右移動）。
 *   - 形狀由 kind 決定（見 KINDS），所以描述很精簡。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.SpotCore = factory((root.HubBanks || {})["spot-diff"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.disabled)) {
        throw new Error("大家來找碴：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const WIDTH = 800;
    const HEIGHT = 560;
    const MAX_NAME_LENGTH = 10;
    const MAX_PLAYERS = 12;
    const MAX_TEAM = 6;
    const MODES = ["solo", "teams"];
    const COUNTS = [3, 5, 7];
    const DEFAULT_COUNT = 5;
    const DEFAULT_SECONDS = 90;
    const MIN_SECONDS = 30;
    const MAX_SECONDS = 600;
    const DEFAULT_HINTS = 3;
    const MAX_HINTS = 5;
    const DEFAULT_PENALTY = 3;
    const MAX_PENALTY = 10;
    const TEAMS = [
        { id: "red", name: "紅隊" },
        { id: "blue", name: "藍隊" }
    ];
    const DEFAULT_PLAYERS = ["玩家"];

    // 停用的精緻插畫題 id（bank.js 的 disabled）；程式產生的題目不受影響。
    const DISABLED_PUZZLES = bank.disabled.filter((id) => typeof id === "string");
    const DEFAULT_TEAMS = { red: ["小明", "Amy"], blue: ["阿華", "小芬"] };

    // 不同處的規格：判定圓之間至少留 GAP；改變的物件面積至少 MIN_AREA；判定半徑 MIN_R～MAX_R。
    const GAP = 8;
    const MIN_AREA = 700;
    const MIN_R = 24;
    const MAX_R = 95;
    const MAX_TARGET_SIZE = 170;
    const CHANGE_TYPES = ["color", "remove", "add", "resize", "flip", "move"];
    const OUTLINE = "#2d2a32";

    // 換顏色用的色盤（名字用在不同處說明）。
    const PALETTE = [
        { hex: "#e04f4f", name: "紅色" },
        { hex: "#f39c34", name: "橘色" },
        { hex: "#f6d04d", name: "黃色" },
        { hex: "#5bbf6a", name: "綠色" },
        { hex: "#4a90d9", name: "藍色" },
        { hex: "#9b6bd3", name: "紫色" },
        { hex: "#f28bb6", name: "粉紅色" },
        { hex: "#8b5a3c", name: "咖啡色" },
        { hex: "#f7f4ea", name: "白色" },
        { hex: "#4b4f5a", name: "深灰色" }
    ];

    // ---------- 亂數 ----------

    // 種子可以是數字或字串；字串用 FNV-1a 轉成數字。
    function seedNumber(seed) {
        if (typeof seed === "number" && Number.isFinite(seed)) {
            return Math.floor(Math.abs(seed)) >>> 0;
        }
        const text = String(seed);
        let hash = 0x811c9dc5;
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function makeRng(seed, salt) {
        return mulberry32((seedNumber(seed) ^ seedNumber(salt)) >>> 0);
    }

    function between(rng, min, max) {
        return min + rng() * (max - min);
    }

    function pick(rng, list) {
        return list[Math.floor(rng() * list.length)];
    }

    function shuffle(rng, list) {
        const result = list.slice();
        for (let i = result.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rng() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    function round1(value) {
        return Math.round(value * 10) / 10;
    }

    // ---------- 物件形狀 ----------
    // 每個零件的座標是外框內的比例（0～1）；填色 "m" 是主色、"a" 是配色，其他是固定顏色。
    // ["rect", x, y, w, h, 填色, 圓角(短邊比例)]、["ell", cx, cy, rx, ry, 填色]、
    // ["poly", [x1, y1, x2, y2, …], 填色]、["line", x1, y1, x2, y2, 顏色, 線寬(px)]。
    // asym：左右不對稱（才能拿來做「左右翻轉」）。size：預設大小 [w, h]。
    const KINDS = {
        sky: { name: "天空", size: [800, 560], parts: [["rect", 0, 0, 1, 1, "m", 0, true]] },
        wall: { name: "牆壁", size: [800, 380], parts: [["rect", 0, 0, 1, 1, "m", 0, true]] },
        floor: { name: "地板", size: [800, 180], parts: [["rect", 0, 0, 1, 1, "m", 0, true], ["line", 0, 0.02, 1, 0.02, "a", 3]] },
        grass: { name: "草地", size: [800, 230], parts: [["rect", 0, 0, 1, 1, "m", 0, true]] },
        path: { name: "步道", size: [300, 230], parts: [["poly", [0.4, 0, 0.6, 0, 1, 1, 0, 1], "m"]] },
        stall: {
            name: "攤子",
            size: [300, 260],
            parts: [
                ["rect", 0.06, 0.2, 0.05, 0.8, "#6b4a2f"],
                ["rect", 0.89, 0.2, 0.05, 0.8, "#6b4a2f"],
                ["poly", [0, 0.22, 0.08, 0, 0.92, 0, 1, 0.22], "m"],
                ["rect", 0.08, 0, 0.14, 0.22, "a"],
                ["rect", 0.36, 0, 0.14, 0.22, "a"],
                ["rect", 0.64, 0, 0.14, 0.22, "a"],
                ["rect", 0.02, 0.62, 0.96, 0.38, "#b5793f"],
                ["rect", 0.02, 0.62, 0.96, 0.06, "#d89a5a"]
            ]
        },
        string: { name: "燈籠繩", size: [800, 20], parts: [["line", 0, 0.5, 1, 0.5, "#2b2b2b", 2]] },
        lantern: {
            name: "燈籠",
            size: [44, 62],
            parts: [
                ["line", 0.5, 0, 0.5, 0.1, "#2b2b2b", 2],
                ["ell", 0.5, 0.52, 0.5, 0.36, "m"],
                ["ell", 0.5, 0.52, 0.2, 0.36, "a"],
                ["rect", 0.28, 0.1, 0.44, 0.1, "#3a2a20"],
                ["rect", 0.28, 0.84, 0.44, 0.08, "#3a2a20"],
                ["line", 0.5, 0.92, 0.5, 1, "a", 3]
            ]
        },
        sign: {
            name: "招牌",
            size: [110, 50],
            asym: true,
            parts: [
                ["rect", 0, 0, 1, 1, "m", 0.15],
                ["rect", 0.1, 0.22, 0.8, 0.18, "a"],
                ["rect", 0.1, 0.58, 0.5, 0.18, "a"]
            ]
        },
        bowl: {
            name: "碗",
            size: [50, 32],
            parts: [
                ["poly", [0, 0.3, 1, 0.3, 0.8, 1, 0.2, 1], "m"],
                ["ell", 0.5, 0.3, 0.5, 0.14, "a"],
                ["rect", 0.15, 0.48, 0.7, 0.1, "#ffffff", 0, true]
            ]
        },
        skewer: {
            name: "竹籤",
            size: [64, 22],
            asym: true,
            parts: [
                ["line", 0, 0.5, 1, 0.5, "#c8a165", 3],
                ["ell", 0.24, 0.5, 0.12, 0.45, "m"],
                ["ell", 0.46, 0.5, 0.12, 0.45, "m"],
                ["ell", 0.67, 0.5, 0.1, 0.38, "a"]
            ]
        },
        cup: {
            name: "杯子",
            size: [36, 40],
            asym: true,
            parts: [
                ["rect", 0.72, 0.28, 0.26, 0.12, "m"],
                ["rect", 0.86, 0.28, 0.12, 0.42, "m"],
                ["rect", 0.72, 0.6, 0.26, 0.12, "m"],
                ["rect", 0.04, 0.08, 0.68, 0.92, "m", 0.15],
                ["rect", 0.04, 0.08, 0.68, 0.16, "a"]
            ]
        },
        stool: {
            name: "板凳",
            size: [56, 50],
            parts: [
                ["rect", 0.12, 0.2, 0.14, 0.8, "a"],
                ["rect", 0.74, 0.2, 0.14, 0.8, "a"],
                ["rect", 0, 0, 1, 0.24, "m", 0.3]
            ]
        },
        bottle: {
            name: "瓶子",
            size: [24, 56],
            parts: [
                ["rect", 0.34, 0, 0.32, 0.26, "a"],
                ["rect", 0.08, 0.24, 0.84, 0.76, "m", 0.25],
                ["rect", 0.08, 0.5, 0.84, 0.2, "#fdf6e3"]
            ]
        },
        steamer: {
            name: "蒸籠",
            size: [60, 44],
            parts: [
                ["rect", 0, 0.3, 1, 0.7, "m", 0.12],
                ["line", 0, 0.62, 1, 0.62, "a", 3],
                ["ell", 0.5, 0.3, 0.5, 0.22, "a"]
            ]
        },
        star: {
            name: "星星",
            size: [30, 30],
            parts: [["poly", [0.5, 0, 0.62, 0.36, 1, 0.38, 0.69, 0.6, 0.8, 1, 0.5, 0.76, 0.2, 1, 0.31, 0.6, 0, 0.38, 0.38, 0.36], "m"]]
        },
        moon: {
            name: "月亮",
            size: [64, 64],
            asym: true,
            parts: [["ell", 0.5, 0.5, 0.5, 0.5, "m"], ["ell", 0.72, 0.4, 0.4, 0.42, "a", true]]
        },
        trashcan: {
            name: "垃圾桶",
            size: [44, 58],
            parts: [
                ["rect", 0.08, 0.16, 0.84, 0.84, "m", 0.08],
                ["line", 0.35, 0.3, 0.35, 0.9, "a", 3],
                ["line", 0.65, 0.3, 0.65, 0.9, "a", 3],
                ["rect", 0, 0.04, 1, 0.14, "a", 0.2]
            ]
        },
        table: {
            name: "桌子",
            size: [220, 90],
            parts: [
                ["rect", 0.06, 0.12, 0.05, 0.88, "a"],
                ["rect", 0.89, 0.12, 0.05, 0.88, "a"],
                ["rect", 0, 0, 1, 0.14, "m", 0.3]
            ]
        },
        blackboard: {
            name: "黑板",
            size: [340, 160],
            parts: [["rect", 0, 0, 1, 1, "#8b5a3c", 0.04], ["rect", 0.03, 0.06, 0.94, 0.86, "m"], ["rect", 0.6, 0.92, 0.2, 0.06, "#f7f4ea"]]
        },
        clock: {
            name: "時鐘",
            size: [56, 56],
            asym: true,
            parts: [
                ["ell", 0.5, 0.5, 0.5, 0.5, "m"],
                ["ell", 0.5, 0.5, 0.4, 0.4, "#ffffff"],
                ["line", 0.5, 0.5, 0.5, 0.2, "#222222", 3],
                ["line", 0.5, 0.5, 0.74, 0.62, "#222222", 3]
            ]
        },
        window: {
            name: "窗戶",
            size: [120, 100],
            parts: [
                ["rect", 0, 0, 1, 1, "m", 0.04],
                ["rect", 0.08, 0.08, 0.84, 0.84, "a"],
                ["line", 0.5, 0.08, 0.5, 0.92, "m", 5],
                ["line", 0.08, 0.5, 0.92, 0.5, "m", 5]
            ]
        },
        desk: {
            name: "課桌",
            size: [130, 70],
            parts: [
                ["rect", 0.08, 0.14, 0.07, 0.86, "a"],
                ["rect", 0.85, 0.14, 0.07, 0.86, "a"],
                ["rect", 0.04, 0.14, 0.92, 0.2, "#c99a62"],
                ["rect", 0, 0, 1, 0.16, "m", 0.3]
            ]
        },
        chair: {
            name: "椅子",
            size: [48, 70],
            asym: true,
            parts: [
                ["rect", 0.06, 0, 0.16, 0.6, "m", 0.2],
                ["rect", 0.06, 0.5, 0.9, 0.12, "m", 0.2],
                ["rect", 0.1, 0.62, 0.1, 0.38, "a"],
                ["rect", 0.8, 0.62, 0.1, 0.38, "a"]
            ]
        },
        book: {
            name: "書",
            size: [34, 44],
            asym: true,
            parts: [["rect", 0, 0, 1, 1, "m", 0.06], ["rect", 0, 0, 0.18, 1, "a"], ["rect", 0.32, 0.2, 0.5, 0.12, "#ffffff"]]
        },
        pencil: {
            name: "鉛筆",
            size: [60, 14],
            asym: true,
            parts: [
                ["rect", 0, 0.15, 0.8, 0.7, "m"],
                ["poly", [0.8, 0.15, 1, 0.5, 0.8, 0.85], "#f2c28b"],
                ["rect", 0, 0.15, 0.14, 0.7, "#f49ac1"]
            ]
        },
        apple: {
            name: "蘋果",
            size: [34, 36],
            asym: true,
            parts: [
                ["line", 0.5, 0.25, 0.46, 0.02, "#6b4a2f", 3],
                ["ell", 0.68, 0.1, 0.18, 0.08, "#4caf50"],
                ["ell", 0.5, 0.6, 0.5, 0.4, "m"]
            ]
        },
        globe: {
            name: "地球儀",
            size: [56, 72],
            asym: true,
            parts: [
                ["rect", 0.46, 0.7, 0.08, 0.2, "#6b4a2f"],
                ["rect", 0.2, 0.88, 0.6, 0.12, "a", 0.3],
                ["ell", 0.5, 0.39, 0.42, 0.33, "m"],
                ["ell", 0.36, 0.3, 0.14, 0.1, "#5bbf6a"],
                ["ell", 0.6, 0.5, 0.12, 0.08, "#5bbf6a"]
            ]
        },
        backpack: {
            name: "書包",
            size: [52, 62],
            parts: [
                ["rect", 0.3, 0, 0.4, 0.16, "a", 0.4],
                ["rect", 0, 0.1, 1, 0.9, "m", 0.25],
                ["rect", 0.18, 0.55, 0.64, 0.32, "a", 0.2]
            ]
        },
        poster: {
            name: "海報",
            size: [80, 100],
            asym: true,
            parts: [
                ["rect", 0, 0, 1, 1, "m"],
                ["ell", 0.3, 0.28, 0.16, 0.13, "a"],
                ["poly", [0.1, 0.9, 0.45, 0.45, 0.65, 0.68, 0.9, 0.9], "#ffffff"]
            ]
        },
        plant: {
            name: "盆栽",
            size: [56, 80],
            parts: [
                ["ell", 0.3, 0.32, 0.22, 0.26, "#4caf50"],
                ["ell", 0.7, 0.32, 0.22, 0.26, "#4caf50"],
                ["ell", 0.5, 0.2, 0.22, 0.22, "#5bbf6a"],
                ["poly", [0.12, 0.56, 0.88, 0.56, 0.76, 1, 0.24, 1], "m"]
            ]
        },
        sofa: {
            name: "沙發",
            size: [300, 130],
            parts: [
                ["rect", 0.06, 0, 0.88, 0.6, "m", 0.15],
                ["rect", 0, 0.35, 0.12, 0.6, "m", 0.3],
                ["rect", 0.88, 0.35, 0.12, 0.6, "m", 0.3],
                ["rect", 0.1, 0.5, 0.8, 0.35, "a", 0.15],
                ["rect", 0.04, 0.92, 0.04, 0.08, "#4b3626"],
                ["rect", 0.92, 0.92, 0.04, 0.08, "#4b3626"]
            ]
        },
        rug: { name: "地毯", size: [380, 70], parts: [["ell", 0.5, 0.5, 0.5, 0.5, "m"], ["ell", 0.5, 0.5, 0.38, 0.32, "a"]] },
        coffeetable: {
            name: "茶几",
            size: [170, 60],
            parts: [
                ["rect", 0.1, 0.18, 0.06, 0.82, "a"],
                ["rect", 0.84, 0.18, 0.06, 0.82, "a"],
                ["rect", 0, 0, 1, 0.2, "m", 0.3]
            ]
        },
        cabinet: {
            name: "櫃子",
            size: [200, 90],
            parts: [["rect", 0, 0, 1, 1, "m", 0.04], ["rect", 0.05, 0.12, 0.42, 0.76, "a"], ["rect", 0.53, 0.12, 0.42, 0.76, "a"]]
        },
        tv: {
            name: "電視",
            size: [130, 90],
            parts: [
                ["rect", 0.44, 0.82, 0.12, 0.18, "#333333"],
                ["rect", 0, 0, 1, 0.84, "#2b2b2b", 0.06],
                ["rect", 0.06, 0.08, 0.88, 0.68, "m"]
            ]
        },
        lamp: {
            name: "立燈",
            size: [70, 170],
            asym: true,
            parts: [
                ["rect", 0.15, 0.94, 0.4, 0.06, "#3a3a3a"],
                ["line", 0.35, 0.3, 0.35, 0.95, "#3a3a3a", 4],
                ["line", 0.35, 0.3, 0.7, 0.16, "#3a3a3a", 4],
                ["poly", [0.52, 0.2, 0.88, 0.2, 1, 0.34, 0.4, 0.34], "m"]
            ]
        },
        frame: {
            name: "畫框",
            size: [90, 70],
            asym: true,
            parts: [
                ["rect", 0, 0, 1, 1, "a"],
                ["rect", 0.1, 0.12, 0.8, 0.76, "m"],
                ["poly", [0.1, 0.88, 0.38, 0.4, 0.58, 0.7, 0.72, 0.52, 0.9, 0.88], "#ffffff"],
                ["ell", 0.74, 0.3, 0.08, 0.1, "#f6d04d"]
            ]
        },
        cushion: {
            name: "抱枕",
            size: [56, 46],
            parts: [["rect", 0, 0, 1, 1, "m", 0.3], ["rect", 0.15, 0.42, 0.7, 0.16, "a"]]
        },
        cat: {
            name: "貓",
            size: [70, 50],
            asym: true,
            parts: [
                ["line", 0.82, 0.7, 1, 0.2, "m", 6],
                ["ell", 0.55, 0.68, 0.34, 0.3, "m"],
                ["poly", [0.08, 0.3, 0.12, 0, 0.24, 0.2], "m"],
                ["poly", [0.28, 0.2, 0.38, 0, 0.42, 0.3], "m"],
                ["ell", 0.25, 0.42, 0.2, 0.26, "m"],
                ["ell", 0.18, 0.4, 0.03, 0.05, "#222222", true],
                ["ell", 0.32, 0.4, 0.03, 0.05, "#222222", true]
            ]
        },
        vase: {
            name: "花瓶",
            size: [40, 70],
            parts: [
                ["ell", 0.3, 0.14, 0.16, 0.12, "a"],
                ["ell", 0.7, 0.14, 0.16, 0.12, "a"],
                ["ell", 0.5, 0.08, 0.16, 0.08, "#f6d04d"],
                ["line", 0.5, 0.2, 0.5, 0.45, "#4caf50", 3],
                ["poly", [0.3, 0.42, 0.7, 0.42, 0.95, 0.75, 0.75, 1, 0.25, 1, 0.05, 0.75], "m"]
            ]
        },
        sun: {
            name: "太陽",
            size: [80, 80],
            parts: [
                ["line", 0.5, 0, 0.5, 1, "m", 4],
                ["line", 0, 0.5, 1, 0.5, "m", 4],
                ["line", 0.15, 0.15, 0.85, 0.85, "m", 4],
                ["line", 0.85, 0.15, 0.15, 0.85, "m", 4],
                ["ell", 0.5, 0.5, 0.32, 0.32, "m"]
            ]
        },
        cloud: {
            name: "雲",
            size: [110, 50],
            parts: [
                ["ell", 0.3, 0.62, 0.26, 0.34, "m", true],
                ["ell", 0.55, 0.45, 0.28, 0.42, "m", true],
                ["ell", 0.76, 0.64, 0.22, 0.3, "m", true],
                ["rect", 0.12, 0.62, 0.78, 0.36, "m", 0.5, true]
            ]
        },
        tree: {
            name: "樹",
            size: [120, 170],
            parts: [
                ["rect", 0.42, 0.55, 0.16, 0.45, "#8b5a3c"],
                ["ell", 0.5, 0.36, 0.5, 0.36, "m"],
                ["ell", 0.32, 0.3, 0.12, 0.1, "a", true],
                ["ell", 0.64, 0.46, 0.1, 0.08, "a", true]
            ]
        },
        bush: { name: "草叢", size: [90, 50], parts: [["ell", 0.3, 0.6, 0.3, 0.4, "m"], ["ell", 0.7, 0.6, 0.3, 0.4, "m"], ["ell", 0.5, 0.42, 0.28, 0.42, "m"]] },
        flower: {
            name: "花",
            size: [30, 52],
            parts: [
                ["line", 0.5, 0.4, 0.5, 1, "#4caf50", 3],
                ["ell", 0.5, 0.12, 0.2, 0.12, "m"],
                ["ell", 0.5, 0.42, 0.2, 0.12, "m"],
                ["ell", 0.22, 0.27, 0.22, 0.12, "m"],
                ["ell", 0.78, 0.27, 0.22, 0.12, "m"],
                ["ell", 0.5, 0.27, 0.15, 0.09, "a"]
            ]
        },
        balloon: {
            name: "氣球",
            size: [40, 80],
            asym: true,
            parts: [
                ["line", 0.5, 0.6, 0.3, 0.8, "#555555", 2],
                ["line", 0.3, 0.8, 0.45, 1, "#555555", 2],
                ["ell", 0.5, 0.3, 0.5, 0.3, "m"],
                ["ell", 0.35, 0.2, 0.08, 0.06, "#ffffff", true]
            ]
        },
        kite: {
            name: "風箏",
            size: [60, 90],
            asym: true,
            parts: [
                ["line", 0.4, 0.6, 0.7, 0.8, "#555555", 2],
                ["line", 0.7, 0.8, 0.6, 1, "#555555", 2],
                ["poly", [0.4, 0, 0.8, 0.3, 0.4, 0.6, 0, 0.3], "m"],
                ["poly", [0.4, 0, 0.8, 0.3, 0.4, 0.3], "a"]
            ]
        },
        bird: {
            name: "小鳥",
            size: [46, 34],
            asym: true,
            parts: [
                ["poly", [0.1, 0.4, 0, 0.2, 0.3, 0.45], "m"],
                ["ell", 0.45, 0.58, 0.36, 0.34, "m"],
                ["ell", 0.75, 0.36, 0.2, 0.26, "m"],
                ["poly", [0.92, 0.32, 1, 0.42, 0.9, 0.46], "#f39c34"],
                ["poly", [0.3, 0.5, 0.55, 0.5, 0.4, 0.78], "a"],
                ["ell", 0.8, 0.32, 0.04, 0.06, "#222222", true]
            ]
        },
        ball: { name: "球", size: [34, 34], parts: [["ell", 0.5, 0.5, 0.5, 0.5, "m"], ["rect", 0.02, 0.42, 0.96, 0.16, "a", 0, true]] },
        bench: {
            name: "長椅",
            size: [170, 70],
            parts: [
                ["rect", 0, 0, 1, 0.18, "m", 0.2],
                ["rect", 0, 0.26, 1, 0.18, "m", 0.2],
                ["rect", 0.08, 0.44, 0.06, 0.56, "a"],
                ["rect", 0.86, 0.44, 0.06, 0.56, "a"],
                ["rect", 0, 0.5, 1, 0.12, "m", 0.2]
            ]
        },
        lamppost: {
            name: "路燈",
            size: [36, 170],
            parts: [["rect", 0.4, 0.15, 0.2, 0.85, "a"], ["rect", 0.1, 0.94, 0.8, 0.06, "a"], ["ell", 0.5, 0.1, 0.45, 0.1, "m"]]
        },
        butterfly: {
            name: "蝴蝶",
            size: [40, 30],
            parts: [
                ["ell", 0.28, 0.32, 0.26, 0.3, "m"],
                ["ell", 0.72, 0.32, 0.26, 0.3, "m"],
                ["ell", 0.32, 0.72, 0.18, 0.22, "a"],
                ["ell", 0.68, 0.72, 0.18, 0.22, "a"],
                ["rect", 0.46, 0.1, 0.08, 0.84, "#2b2b2b", 0.5]
            ]
        },
        counter: {
            name: "流理臺",
            size: [800, 150],
            parts: [["rect", 0, 0, 1, 1, "m"], ["rect", 0, 0, 1, 0.1, "a"], ["line", 0.33, 0.2, 0.33, 1, "a", 2], ["line", 0.66, 0.2, 0.66, 1, "a", 2]]
        },
        uppercabinet: {
            name: "吊櫃",
            size: [300, 100],
            parts: [["rect", 0, 0, 1, 1, "m"], ["line", 0.5, 0, 0.5, 1, "a", 2], ["rect", 0.44, 0.7, 0.03, 0.2, "a"], ["rect", 0.53, 0.7, 0.03, 0.2, "a"]]
        },
        fridge: {
            name: "冰箱",
            size: [130, 280],
            parts: [["rect", 0, 0, 1, 1, "m", 0.06], ["line", 0, 0.38, 1, 0.38, "a", 3], ["rect", 0.08, 0.15, 0.06, 0.15, "a"], ["rect", 0.08, 0.46, 0.06, 0.2, "a"]]
        },
        stove: {
            name: "爐子",
            size: [180, 24],
            parts: [["rect", 0, 0.3, 1, 0.7, "m"], ["ell", 0.28, 0.3, 0.16, 0.3, "a"], ["ell", 0.72, 0.3, 0.16, 0.3, "a"]]
        },
        pot: {
            name: "湯鍋",
            size: [76, 52],
            parts: [
                ["rect", 0, 0.38, 0.14, 0.1, "a"],
                ["rect", 0.86, 0.38, 0.14, 0.1, "a"],
                ["rect", 0.1, 0.2, 0.8, 0.8, "m", 0.12],
                ["rect", 0.06, 0.12, 0.88, 0.12, "a", 0.4],
                ["rect", 0.44, 0, 0.12, 0.14, "a"]
            ]
        },
        pan: {
            name: "平底鍋",
            size: [100, 28],
            asym: true,
            parts: [["rect", 0.58, 0.3, 0.42, 0.24, "#3a3a3a", 0.5], ["ell", 0.3, 0.5, 0.3, 0.5, "m"], ["ell", 0.3, 0.45, 0.22, 0.3, "a"]]
        },
        kettle: {
            name: "水壺",
            size: [70, 58],
            asym: true,
            parts: [
                ["poly", [0.7, 0.55, 1, 0.25, 1, 0.35, 0.78, 0.75], "m"],
                ["line", 0.25, 0.3, 0.45, 0.05, "#3a3a3a", 4],
                ["line", 0.45, 0.05, 0.62, 0.3, "#3a3a3a", 4],
                ["poly", [0.25, 0.3, 0.65, 0.3, 0.8, 1, 0.1, 1], "m"],
                ["rect", 0.12, 0.8, 0.66, 0.08, "a"]
            ]
        },
        plate: { name: "盤子", size: [64, 20], parts: [["ell", 0.5, 0.5, 0.5, 0.5, "#ffffff"], ["ell", 0.5, 0.5, 0.34, 0.3, "m"]] },
        jar: {
            name: "罐子",
            size: [36, 48],
            parts: [["rect", 0.06, 0.18, 0.88, 0.82, "m", 0.2], ["rect", 0.1, 0, 0.8, 0.2, "a", 0.2], ["rect", 0.06, 0.48, 0.88, 0.22, "#fdf6e3"]]
        },
        ladle: {
            name: "湯杓",
            size: [30, 90],
            asym: true,
            parts: [["line", 0.7, 0.04, 0.7, 0.75, "m", 5], ["ell", 0.48, 0.82, 0.36, 0.14, "m"], ["ell", 0.7, 0.04, 0.12, 0.04, "a"]]
        },
        banana: {
            name: "香蕉",
            size: [56, 30],
            asym: true,
            parts: [["poly", [0, 0.1, 0.12, 0.05, 0.3, 0.6, 0.7, 0.75, 1, 0.5, 0.85, 0.9, 0.4, 1, 0.12, 0.6], "m"], ["rect", 0, 0.05, 0.12, 0.12, "#6b4a2f"]]
        },
        board: {
            name: "砧板",
            size: [90, 20],
            asym: true,
            parts: [["rect", 0, 0, 0.82, 1, "m", 0.3], ["rect", 0.8, 0.3, 0.2, 0.4, "m", 0.4], ["ell", 0.9, 0.5, 0.04, 0.14, "a"]]
        },
        tile: { name: "磁磚", size: [800, 60], parts: [["rect", 0, 0, 1, 1, "m", 0, true], ["line", 0, 0.5, 1, 0.5, "a", 2]] }
    };

    // ---------- 主題 ----------
    // fixed：固定的背景與大型家具 [kind, x, y, w, h, layer, color, accent]（x、y 是左上角）。
    // items：固定位置但會微調的小東西 [kind, x, y, 縮放, layer, 顏色清單]（x、y 是中心；rest 表示放在桌面）。
    // zones：隨機擺東西的區域 { x, y, w, h, kinds, count: [最少, 最多], layer, rest }；rest 時物件底部貼齊區域底邊。
    const THEMES = {
        "night-market": {
            title: "夜市小吃攤",
            background: "#1d2347",
            fixed: [
                ["grass", 0, 420, 800, 140, 0, "#3b3443", "#3b3443"],
                ["string", 0, 40, 800, 20, 0, "#2b2b2b", "#2b2b2b"],
                ["stall", 30, 160, 330, 260, 1, "#d94848", "#fbe3c0"],
                ["stall", 430, 160, 330, 260, 1, "#3f7fd0", "#fbe3c0"]
            ],
            items: [
                ["sign", 195, 205, 1.1, 2, ["#f6d04d", "#f7f4ea"], { accent: "#d94848" }],
                ["sign", 595, 205, 1.1, 2, ["#f6d04d", "#f7f4ea"], { accent: "#3f7fd0" }],
                ["moon", 720, 100, 0.9, 1, ["#f6d04d"], { accent: "#1d2347" }]
            ],
            zones: [
                { x: 20, y: 52, w: 760, h: 72, kinds: ["lantern"], count: [5, 7], layer: 2, hang: true },
                { x: 50, y: 270, w: 290, h: 60, kinds: ["bowl", "skewer", "cup", "bottle", "steamer"], count: [3, 4], layer: 2, rest: true },
                { x: 450, y: 270, w: 290, h: 60, kinds: ["bowl", "skewer", "cup", "bottle", "steamer"], count: [3, 4], layer: 2, rest: true },
                { x: 20, y: 440, w: 760, h: 110, kinds: ["stool", "trashcan", "stool"], count: [3, 4], layer: 2, rest: true },
                { x: 300, y: 70, w: 380, h: 60, kinds: ["star"], count: [1, 2], layer: 1 }
            ]
        },
        classroom: {
            title: "教室",
            background: "#f2e6c9",
            fixed: [
                ["floor", 0, 380, 800, 180, 0, "#c99a62", "#a57a48"],
                ["blackboard", 230, 50, 340, 160, 1, "#2f5d48", "#f7f4ea"],
                ["desk", 90, 410, 160, 80, 1, "#e0b479", "#8b5a3c"],
                ["desk", 330, 410, 160, 80, 1, "#e0b479", "#8b5a3c"],
                ["desk", 570, 410, 160, 80, 1, "#e0b479", "#8b5a3c"]
            ],
            items: [
                ["window", 100, 120, 1, 1, ["#7ba6c9"], { accent: "#cfe8ff" }],
                ["window", 700, 120, 1, 1, ["#7ba6c9"], { accent: "#cfe8ff" }],
                ["clock", 400, 250, 1, 2, ["#e04f4f", "#4a90d9"]],
                ["globe", 740, 330, 1, 2, ["#4a90d9"], { accent: "#8b5a3c", rest: true }]
            ],
            zones: [
                { x: 95, y: 350, w: 150, h: 60, kinds: ["book", "apple", "pencil", "cup"], count: [2, 3], layer: 2, rest: true },
                { x: 335, y: 350, w: 150, h: 60, kinds: ["book", "apple", "pencil", "cup"], count: [2, 3], layer: 2, rest: true },
                { x: 575, y: 350, w: 150, h: 60, kinds: ["book", "apple", "pencil", "cup"], count: [2, 3], layer: 2, rest: true },
                { x: 10, y: 480, w: 780, h: 75, kinds: ["backpack", "chair", "ball"], count: [2, 3], layer: 2, rest: true },
                { x: 20, y: 225, w: 330, h: 120, kinds: ["poster", "frame"], count: [1, 2], layer: 1 },
                { x: 470, y: 225, w: 320, h: 120, kinds: ["poster", "plant"], count: [1, 2], layer: 1 }
            ]
        },
        "living-room": {
            title: "客廳",
            background: "#e8d7c4",
            fixed: [
                ["floor", 0, 390, 800, 170, 0, "#b98a5e", "#9a6f48"],
                ["rug", 200, 470, 400, 70, 0, "#c95f5f", "#efc7a0"],
                ["sofa", 40, 270, 330, 140, 1, "#5b8fb9", "#8fb6d6"],
                ["cabinet", 520, 320, 220, 90, 1, "#8b5a3c", "#a8744f"],
                ["coffeetable", 300, 450, 190, 60, 1, "#a8744f", "#6b4a2f"]
            ],
            items: [
                ["window", 460, 75, 1.2, 1, ["#f7f4ea"], { accent: "#cfe8ff" }],
                ["tv", 630, 270, 0.85, 2, ["#4a90d9", "#5bbf6a"], { rest: true }],
                ["lamp", 410, 320, 0.9, 2, ["#f6d04d", "#f39c34"], { rest: true }]
            ],
            zones: [
                { x: 60, y: 300, w: 280, h: 60, kinds: ["cushion", "cat", "cushion"], count: [2, 3], layer: 2, rest: true },
                { x: 310, y: 400, w: 170, h: 48, kinds: ["cup", "book", "vase", "apple"], count: [2, 3], layer: 2, rest: true },
                { x: 30, y: 60, w: 380, h: 170, kinds: ["frame", "clock", "frame", "poster"], count: [2, 3], layer: 1 },
                { x: 610, y: 50, w: 180, h: 150, kinds: ["clock", "frame"], count: [1, 2], layer: 1 },
                { x: 10, y: 490, w: 790, h: 65, kinds: ["plant", "ball", "backpack"], count: [1, 2], layer: 2, rest: true }
            ]
        },
        park: {
            title: "公園",
            background: "#a9dcf2",
            fixed: [
                ["grass", 0, 330, 800, 230, 0, "#7cc46f", "#7cc46f"],
                ["path", 250, 330, 300, 230, 0, "#e3cfa3", "#e3cfa3"],
                ["bench", 560, 360, 170, 70, 1, "#b5793f", "#4b4f5a"]
            ],
            items: [
                ["sun", 90, 80, 1, 1, ["#f6d04d", "#f39c34"]],
                ["tree", 110, 260, 1, 1, ["#3f9a4a", "#5bbf6a"], { accent: "#2f7a3a" }],
                ["tree", 700, 250, 0.9, 1, ["#3f9a4a", "#5bbf6a"], { accent: "#2f7a3a" }],
                ["lamppost", 230, 290, 0.9, 1, ["#f6d04d"], { accent: "#4b4f5a" }]
            ],
            zones: [
                { x: 220, y: 30, w: 400, h: 90, kinds: ["cloud", "bird", "cloud"], count: [2, 3], layer: 1 },
                { x: 330, y: 130, w: 260, h: 150, kinds: ["kite", "balloon", "bird", "butterfly"], count: [2, 3], layer: 2 },
                { x: 10, y: 380, w: 230, h: 170, kinds: ["flower", "bush", "flower", "ball"], count: [3, 4], layer: 2, rest: true },
                { x: 560, y: 450, w: 230, h: 100, kinds: ["flower", "bush", "trashcan", "ball"], count: [2, 3], layer: 2, rest: true },
                { x: 300, y: 450, w: 200, h: 100, kinds: ["ball", "butterfly"], count: [1, 1], layer: 2 }
            ]
        },
        kitchen: {
            title: "廚房",
            background: "#f4efe2",
            fixed: [
                ["tile", 0, 250, 800, 120, 0, "#d9ece6", "#b7d3ca"],
                ["counter", 0, 370, 800, 190, 1, "#d8b285", "#8b5a3c"],
                ["uppercabinet", 20, 20, 300, 110, 1, "#a8744f", "#6b4a2f"],
                ["fridge", 650, 90, 140, 280, 1, "#e6ebef", "#8a929c"],
                ["stove", 250, 346, 200, 24, 1, "#4b4f5a", "#2b2b2b"]
            ],
            items: [
                ["window", 450, 40, 1.15, 1, ["#f7f4ea"], { accent: "#cfe8ff" }],
                ["clock", 365, 70, 0.9, 1, ["#e04f4f", "#4a90d9"]],
                ["poster", 560, 205, 0.7, 1, ["#f28bb6", "#5bbf6a", "#4a90d9"], { accent: "#f6d04d" }]
            ],
            zones: [
                { x: 260, y: 290, w: 180, h: 55, kinds: ["pot", "kettle", "pan"], count: [2, 2], layer: 2, rest: true },
                { x: 10, y: 300, w: 230, h: 70, kinds: ["jar", "cup", "bottle", "board", "banana", "apple"], count: [3, 4], layer: 2, rest: true },
                { x: 460, y: 300, w: 180, h: 70, kinds: ["plate", "cup", "jar", "apple", "banana"], count: [2, 3], layer: 2, rest: true },
                { x: 30, y: 145, w: 300, h: 100, kinds: ["ladle", "pan", "ladle"], count: [2, 3], layer: 2, hang: true },
                { x: 660, y: 110, w: 120, h: 80, kinds: ["frame", "poster"], count: [0, 1], layer: 2 },
                { x: 10, y: 470, w: 640, h: 85, kinds: ["trashcan", "cat", "backpack"], count: [1, 2], layer: 2, rest: true }
            ]
        }
    };
    const THEME_IDS = Object.keys(THEMES);

    function themeTitle(id) {
        return THEMES[id] ? THEMES[id].title : "";
    }

    // ---------- 外框與重疊 ----------

    function bbox(obj) {
        return { left: obj.x - obj.w / 2, top: obj.y - obj.h / 2, right: obj.x + obj.w / 2, bottom: obj.y + obj.h / 2 };
    }

    function overlapArea(a, b) {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 0 && h > 0 ? w * h : 0;
    }

    function grow(box, margin) {
        return { left: box.left - margin, top: box.top - margin, right: box.right + margin, bottom: box.bottom + margin };
    }

    function inside(box, width, height) {
        return box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height;
    }

    // box 有沒有跟其他非固定物件重疊（skip 是要忽略的物件 id）。
    function clearOf(box, objects, skip, margin) {
        const area = grow(box, margin || 0);
        return objects.every((obj) => obj.fixed || obj.id === skip || overlapArea(area, bbox(obj)) === 0);
    }

    // ---------- 產生場景 ----------

    function makeObject(id, kind, x, y, w, h, layer, color, accent, extra) {
        return {
            id,
            kind,
            name: KINDS[kind].name,
            x: round1(x),
            y: round1(y),
            w: round1(w),
            h: round1(h),
            layer,
            color,
            accent,
            flip: false,
            fixed: false,
            rest: false,
            zone: -1,
            ...(extra || {})
        };
    }

    // 隨機選一個主色；配色預設用比較深的咖啡或白色。
    function randomColor(rng, avoid) {
        const list = PALETTE.filter((item) => item.hex !== avoid);
        return pick(rng, list).hex;
    }

    // 在區域裡放一個 kind：rest 時底部貼齊區域底邊、hang 時頂端貼齊區域頂邊；不能跟其他非固定物件重疊。
    function placeInZone(rng, zone, kind, objects, scale) {
        const [baseW, baseH] = KINDS[kind].size;
        const s = scale || between(rng, 0.85, 1.15);
        const w = baseW * s;
        const h = baseH * s;
        for (let attempt = 0; attempt < 30; attempt += 1) {
            if (w > zone.w || h > zone.h + (zone.rest ? 40 : 0)) {
                return null;
            }
            const x = zone.x + w / 2 + rng() * (zone.w - w);
            let y;
            if (zone.rest) {
                y = zone.y + zone.h - h / 2;
            } else if (zone.hang) {
                y = zone.y + h / 2 + rng() * Math.max(0, zone.h - h) * 0.3;
            } else {
                y = zone.y + h / 2 + rng() * Math.max(0, zone.h - h);
            }
            const box = { left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 };
            if (inside(box, WIDTH, HEIGHT) && clearOf(box, objects, null, 6)) {
                return { x, y, w, h };
            }
        }
        return null;
    }

    function themeAccent(rng, kind) {
        void kind;
        return pick(rng, ["#8b5a3c", "#f7f4ea", "#4b4f5a", "#f6d04d"]);
    }

    // 產生 800×560 的平面插畫場景。同一個 theme＋seed 結果一定一樣。
    function generateScene(theme, seed) {
        const spec = THEMES[theme];
        if (!spec) {
            return null;
        }
        const rng = makeRng(seed, `scene:${theme}`);
        const objects = [];
        let serial = 0;
        const nextId = () => `o${(serial += 1)}`;
        for (const [kind, x, y, w, h, layer, color, accent] of spec.fixed) {
            objects.push(makeObject(nextId(), kind, x + w / 2, y + h / 2, w, h, layer, color, accent, { fixed: true }));
        }
        for (const [kind, x, y, scale, layer, colors, extra] of spec.items) {
            const [baseW, baseH] = KINDS[kind].size;
            const s = scale * between(rng, 0.92, 1.08);
            const w = baseW * s;
            const h = baseH * s;
            const opts = extra || {};
            const cx = Math.min(WIDTH - w / 2, Math.max(w / 2, x + between(rng, -10, 10)));
            const cy = Math.min(HEIGHT - h / 2, Math.max(h / 2, opts.rest ? y : y + between(rng, -8, 8)));
            objects.push(
                makeObject(nextId(), kind, cx, cy, w, h, layer, pick(rng, colors), opts.accent || themeAccent(rng, kind), {
                    rest: Boolean(opts.rest)
                })
            );
        }
        spec.zones.forEach((zone, zoneIndex) => {
            const [min, max] = zone.count;
            const want = min + Math.floor(rng() * (max - min + 1));
            const kinds = shuffle(rng, zone.kinds);
            for (let i = 0; i < want; i += 1) {
                const kind = kinds[i % kinds.length];
                const spot = placeInZone(rng, zone, kind, objects);
                if (!spot) {
                    continue;
                }
                const color = randomColor(rng);
                let accent = themeAccent(rng, kind);
                if (accent === color) {
                    accent = "#2d2a32";
                }
                objects.push(
                    makeObject(nextId(), kind, spot.x, spot.y, spot.w, spot.h, zone.layer, color, accent, {
                        rest: Boolean(zone.rest),
                        zone: zoneIndex
                    })
                );
            }
        });
        return {
            theme,
            title: spec.title,
            width: WIDTH,
            height: HEIGHT,
            background: spec.background,
            zones: spec.zones.map((zone) => ({ x: zone.x, y: zone.y, w: zone.w, h: zone.h, kinds: zone.kinds.slice(), layer: zone.layer, rest: Boolean(zone.rest), hang: Boolean(zone.hang) })),
            objects
        };
    }

    // ---------- SVG ----------

    const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

    function safeColor(value, fallback) {
        return typeof value === "string" && COLOR_PATTERN.test(value) ? value : fallback;
    }

    function num(value) {
        return String(Math.round(value * 10) / 10);
    }

    function fillOf(token, obj) {
        if (token === "m") {
            return safeColor(obj.color, "#888888");
        }
        if (token === "a") {
            return safeColor(obj.accent, "#444444");
        }
        return safeColor(token, "#888888");
    }

    // 一個零件轉成 SVG 元素（全部換算成絕對座標，不用 transform）。
    function partToSvg(part, obj) {
        const left = obj.x - obj.w / 2;
        const top = obj.y - obj.h / 2;
        const fx = (value) => left + (obj.flip ? 1 - value : value) * obj.w;
        const fy = (value) => top + value * obj.h;
        const type = part[0];
        if (type === "rect") {
            const [, x, y, w, h, fill, radius, noStroke] = part;
            const x1 = Math.min(fx(x), fx(x + w));
            const rx = (radius || 0) * Math.min(w * obj.w, h * obj.h);
            const stroke = noStroke ? "" : ` stroke="${OUTLINE}" stroke-width="2"`;
            return `<rect x="${num(x1)}" y="${num(fy(y))}" width="${num(w * obj.w)}" height="${num(h * obj.h)}"${rx ? ` rx="${num(rx)}"` : ""} fill="${fillOf(fill, obj)}"${stroke}/>`;
        }
        if (type === "ell") {
            const [, cx, cy, rx, ry, fill, noStroke] = part;
            const stroke = noStroke ? "" : ` stroke="${OUTLINE}" stroke-width="2"`;
            return `<ellipse cx="${num(fx(cx))}" cy="${num(fy(cy))}" rx="${num(rx * obj.w)}" ry="${num(ry * obj.h)}" fill="${fillOf(fill, obj)}"${stroke}/>`;
        }
        if (type === "poly") {
            const [, points, fill] = part;
            const list = [];
            for (let i = 0; i < points.length; i += 2) {
                list.push(`${num(fx(points[i]))},${num(fy(points[i + 1]))}`);
            }
            return `<polygon points="${list.join(" ")}" fill="${fillOf(fill, obj)}" stroke="${OUTLINE}" stroke-width="2" stroke-linejoin="round"/>`;
        }
        if (type === "line") {
            const [, x1, y1, x2, y2, color, width] = part;
            return `<line x1="${num(fx(x1))}" y1="${num(fy(y1))}" x2="${num(fx(x2))}" y2="${num(fy(y2))}" stroke="${fillOf(color, obj)}" stroke-width="${num(width || 2)}" stroke-linecap="round"/>`;
        }
        return "";
    }

    function finite(value) {
        return typeof value === "number" && Number.isFinite(value);
    }

    // 畫的順序：layer 小的先畫，同 layer 照清單順序。
    function drawOrder(objects) {
        return objects
            .map((obj, index) => ({ obj, index }))
            .sort((a, b) => a.obj.layer - b.obj.layer || a.index - b.index)
            .map((item) => item.obj);
    }

    // 場景描述 → SVG 字串（純字串、不碰 DOM）。不認得的 kind、壞掉的數字直接略過；顏色只接受 #rrggbb。
    function sceneToSvg(scene) {
        const width = finite(scene && scene.width) ? scene.width : WIDTH;
        const height = finite(scene && scene.height) ? scene.height : HEIGHT;
        const out = [
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}" width="${num(width)}" height="${num(height)}">`,
            `<rect x="0" y="0" width="${num(width)}" height="${num(height)}" fill="${safeColor(scene && scene.background, "#ffffff")}"/>`
        ];
        const objects = scene && Array.isArray(scene.objects) ? scene.objects : [];
        for (const obj of drawOrder(objects.filter((item) => item && KINDS[item.kind] && [item.x, item.y, item.w, item.h, item.layer].every(finite)))) {
            out.push("<g>");
            for (const part of KINDS[obj.kind].parts) {
                out.push(partToSvg(part, obj));
            }
            out.push("</g>");
        }
        out.push("</svg>");
        return out.join("");
    }

    // ---------- 做出不同處 ----------

    function colorName(hex) {
        const found = PALETTE.find((item) => item.hex === hex);
        return found ? found.name : "別的顏色";
    }

    function hexRgb(hex) {
        return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    }

    function colorDistance(a, b) {
        const [r1, g1, b1] = hexRgb(a);
        const [r2, g2, b2] = hexRgb(b);
        return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
    }

    // 判定半徑：外框對角線的一半（稍微放寬），限制在 MIN_R～MAX_R。
    function radiusFor(w, h) {
        return Math.min(MAX_R, Math.max(MIN_R, Math.hypot(w, h) * 0.45 + 6));
    }

    // 被後畫（上層）的非固定物件蓋住的比例。
    function covered(obj, objects) {
        const order = drawOrder(objects);
        const index = order.indexOf(obj);
        const box = bbox(obj);
        let area = 0;
        for (let i = index + 1; i < order.length; i += 1) {
            if (!order[i].fixed) {
                area += overlapArea(box, bbox(order[i]));
            }
        }
        return area / (obj.w * obj.h);
    }

    // 可以拿來做不同處的物件：不是背景、夠大看得到、不會太大、沒有被別的東西蓋住太多。
    function candidates(scene) {
        return scene.objects.filter(
            (obj) => !obj.fixed && obj.w * obj.h >= MIN_AREA && Math.max(obj.w, obj.h) <= MAX_TARGET_SIZE && covered(obj, scene.objects) < 0.25
        );
    }

    function circleFree(circle, diffs) {
        return (
            circle.x - circle.r * 0.4 >= 0 &&
            circle.y - circle.r * 0.4 >= 0 &&
            circle.x + circle.r * 0.4 <= WIDTH &&
            circle.y + circle.r * 0.4 <= HEIGHT &&
            diffs.every((d) => Math.hypot(d.x - circle.x, d.y - circle.y) >= d.r + circle.r + GAP)
        );
    }

    // 每一種變化：回傳 { apply(objects) → 新清單, circle, label }，做不到就回傳 null。
    const CHANGERS = {
        color(rng, obj) {
            const options = PALETTE.filter((item) => colorDistance(item.hex, obj.color) > 140 && colorDistance(item.hex, obj.accent) > 60);
            if (!options.length) {
                return null;
            }
            const color = pick(rng, options).hex;
            return {
                apply: (objects) => objects.map((item) => (item.id === obj.id ? { ...item, color } : item)),
                circle: { x: obj.x, y: obj.y, r: radiusFor(obj.w, obj.h) },
                label: `${obj.name}變成${colorName(color)}`
            };
        },
        remove(rng, obj) {
            void rng;
            return {
                apply: (objects) => objects.filter((item) => item.id !== obj.id),
                circle: { x: obj.x, y: obj.y, r: radiusFor(obj.w, obj.h) },
                label: `少了${obj.name}`
            };
        },
        resize(rng, obj, scene) {
            const bigger = obj.w * obj.h < 3000 || rng() < 0.5;
            const factor = bigger ? 1.5 : 0.6;
            const w = obj.w * factor;
            const h = obj.h * factor;
            if (w * h < MIN_AREA) {
                return null;
            }
            const y = obj.rest ? obj.y + obj.h / 2 - h / 2 : obj.y;
            const moved = { ...obj, w: round1(w), h: round1(h), y: round1(y) };
            const box = bbox(moved);
            if (!inside(box, WIDTH, HEIGHT) || (bigger && !clearOf(box, scene.objects, obj.id, 2))) {
                return null;
            }
            const big = bigger ? moved : obj;
            return {
                apply: (objects) => objects.map((item) => (item.id === obj.id ? moved : item)),
                circle: { x: big.x, y: big.y, r: radiusFor(big.w, big.h) },
                label: `${obj.name}變${bigger ? "大" : "小"}了`
            };
        },
        flip(rng, obj) {
            void rng;
            if (!KINDS[obj.kind].asym) {
                return null;
            }
            return {
                apply: (objects) => objects.map((item) => (item.id === obj.id ? { ...item, flip: !item.flip } : item)),
                circle: { x: obj.x, y: obj.y, r: radiusFor(obj.w, obj.h) },
                label: `${obj.name}左右相反`
            };
        },
        move(rng, obj, scene) {
            const distance = between(rng, 28, 44);
            const angle = obj.rest ? (rng() < 0.5 ? 0 : Math.PI) : rng() * Math.PI * 2;
            const dx = Math.cos(angle) * distance;
            const dy = obj.rest ? 0 : Math.sin(angle) * distance;
            const moved = { ...obj, x: round1(obj.x + dx), y: round1(obj.y + dy) };
            const box = bbox(moved);
            if (!inside(box, WIDTH, HEIGHT) || !clearOf(box, scene.objects, obj.id, 2)) {
                return null;
            }
            return {
                apply: (objects) => objects.map((item) => (item.id === obj.id ? moved : item)),
                circle: {
                    x: (obj.x + moved.x) / 2,
                    y: (obj.y + moved.y) / 2,
                    r: Math.min(MAX_R + 20, Math.hypot(dx, dy) / 2 + radiusFor(obj.w, obj.h))
                },
                label: `${obj.name}換了位置`
            };
        }
    };

    // 多一個物件：從場景的區域挑一個空位放新東西（不能碰到其他非固定物件）。
    function addChange(rng, scene, diffs, serial) {
        const zones = shuffle(rng, scene.zones.map((zone, index) => ({ ...zone, index })));
        for (const zone of zones) {
            for (const kind of shuffle(rng, zone.kinds)) {
                const spot = placeInZone(rng, zone, kind, scene.objects.map((obj) => ({ ...obj, w: obj.w + 10, h: obj.h + 10 })), between(rng, 0.95, 1.15));
                if (!spot || spot.w * spot.h < MIN_AREA) {
                    continue;
                }
                const circle = { x: spot.x, y: spot.y, r: radiusFor(spot.w, spot.h) };
                if (!circleFree(circle, diffs)) {
                    continue;
                }
                const obj = makeObject(`n${serial}`, kind, spot.x, spot.y, spot.w, spot.h, zone.layer, randomColor(rng), "#8b5a3c", {
                    rest: zone.rest,
                    zone: zone.index
                });
                return {
                    apply: (objects) => objects.concat(obj),
                    circle,
                    label: `多了${obj.name}`,
                    objectId: obj.id
                };
            }
        }
        return null;
    }

    // 做出 count 個不同處：回傳 { changed: 改過的場景, diffs }。
    // 變化種類輪流用（先打亂順序），每個物件最多改一次；判定圓互不重疊。做不滿時 diffs 會比 count 少。
    function makeDifferences(scene, count, seed) {
        const rng = makeRng(seed, `diff:${scene.theme}:${count}`);
        const want = Math.max(1, Math.min(12, Math.floor(count) || DEFAULT_COUNT));
        const pool = shuffle(rng, candidates(scene));
        const used = new Set();
        const diffs = [];
        let objects = scene.objects.map((obj) => ({ ...obj }));
        let types = shuffle(rng, CHANGE_TYPES);
        let typeIndex = 0;
        let failures = 0;
        while (diffs.length < want && failures < CHANGE_TYPES.length * 2) {
            if (typeIndex >= types.length) {
                types = shuffle(rng, CHANGE_TYPES);
                typeIndex = 0;
            }
            const type = types[typeIndex];
            typeIndex += 1;
            let change = null;
            let target = null;
            if (type === "add") {
                change = addChange(rng, { ...scene, objects }, diffs, diffs.length + 1);
            } else {
                for (const obj of pool) {
                    if (used.has(obj.id)) {
                        continue;
                    }
                    const attempt = CHANGERS[type](rng, obj, { ...scene, objects });
                    if (attempt && circleFree(attempt.circle, diffs)) {
                        change = attempt;
                        target = obj;
                        break;
                    }
                }
            }
            if (!change) {
                failures += 1;
                continue;
            }
            failures = 0;
            objects = change.apply(objects);
            if (target) {
                used.add(target.id);
            }
            // 其他候選物件如果落在這個判定圓裡，也不要再拿來改（免得兩處黏在一起）。
            for (const obj of pool) {
                if (Math.hypot(obj.x - change.circle.x, obj.y - change.circle.y) < change.circle.r + GAP) {
                    used.add(obj.id);
                }
            }
            diffs.push({
                id: `d${diffs.length + 1}`,
                x: round1(change.circle.x),
                y: round1(change.circle.y),
                r: round1(change.circle.r),
                label: change.label,
                type
            });
        }
        return { changed: { ...scene, objects }, diffs };
    }

    // 程式題目：同一組 theme＋seed＋count 一定得到同一題；做不滿 count 時換子種子再試（最多 20 次）。
    // 精緻插畫題庫去掉停用的題目（看 id）。
    function enabledPuzzles(list) {
        const disabled = new Set(DISABLED_PUZZLES);
        return (Array.isArray(list) ? list : []).filter((item) => !(item && disabled.has(String(item.id))));
    }

    function makePuzzle(theme, seed, count) {
        const want = COUNTS.includes(count) ? count : DEFAULT_COUNT;
        let best = null;
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const subSeed = attempt === 0 ? seed : `${seed}#${attempt}`;
            const base = generateScene(theme, subSeed);
            if (!base) {
                return null;
            }
            const { changed, diffs } = makeDifferences(base, want, subSeed);
            const puzzle = {
                id: `${theme}-${seed}-${want}`,
                title: themeTitle(theme),
                kind: "scene",
                width: WIDTH,
                height: HEIGHT,
                base,
                changed,
                diffs,
                source: { theme, seed, count: want }
            };
            if (diffs.length >= want) {
                return puzzle;
            }
            if (!best || diffs.length > best.diffs.length) {
                best = puzzle;
            }
        }
        return best;
    }

    // 檢查題目資料（精緻題庫上架前用）：回傳問題清單，沒問題是空陣列。
    function checkPuzzle(puzzle) {
        const problems = [];
        if (!puzzle || typeof puzzle !== "object") {
            return ["題目不是物件"];
        }
        if (typeof puzzle.id !== "string" || !puzzle.id) {
            problems.push("缺少 id");
        }
        if (!finite(puzzle.width) || !finite(puzzle.height) || puzzle.width <= 0 || puzzle.height <= 0) {
            problems.push("寬高不對");
        }
        if (puzzle.kind === "image" && (typeof puzzle.base !== "string" || typeof puzzle.changed !== "string")) {
            problems.push("圖片題要有 base 與 changed 兩張圖的路徑");
        }
        const diffs = Array.isArray(puzzle.diffs) ? puzzle.diffs : [];
        if (!diffs.length) {
            problems.push("沒有不同處");
        }
        const ids = new Set();
        diffs.forEach((d, index) => {
            if (!d || typeof d.id !== "string" || ids.has(d.id)) {
                problems.push(`第 ${index + 1} 處 id 缺少或重複`);
            } else {
                ids.add(d.id);
            }
            if (!d || ![d.x, d.y, d.r].every(finite) || d.r <= 0 || d.x < 0 || d.y < 0 || d.x > puzzle.width || d.y > puzzle.height) {
                problems.push(`第 ${index + 1} 處座標不對`);
            }
            for (let j = 0; j < index; j += 1) {
                const o = diffs[j];
                if (d && o && Math.hypot(d.x - o.x, d.y - o.y) < d.r + o.r) {
                    problems.push(`第 ${j + 1} 處與第 ${index + 1} 處的判定圓重疊`);
                }
            }
        });
        return problems;
    }

    // ---------- 點擊判定 ----------

    // 點 (x, y) 命中哪一處（含邊界）；found 是已找到的 id 清單，已找到的不重複算。沒命中回傳 null。
    // 同時落在兩個圓裡（理論上不會）時取距離最近的。
    function hitTest(puzzle, x, y, found) {
        if (!puzzle || !finite(x) || !finite(y) || x < 0 || y < 0 || x > puzzle.width || y > puzzle.height) {
            return null;
        }
        const skip = new Set(Array.isArray(found) ? found : []);
        let best = null;
        let bestDistance = Infinity;
        for (const diff of puzzle.diffs) {
            if (skip.has(diff.id)) {
                continue;
            }
            const distance = Math.hypot(diff.x - x, diff.y - y);
            if (distance <= diff.r && distance < bestDistance) {
                best = diff;
                bestDistance = distance;
            }
        }
        return best;
    }

    // 手機送來的點擊：{ x, y } 是原圖座標，要是有限數字且在 0～width／height 內；四捨五入到小數一位。
    function cleanInput(raw, puzzle) {
        if (!raw || typeof raw !== "object" || !finite(raw.x) || !finite(raw.y)) {
            return null;
        }
        const width = puzzle && finite(puzzle.width) ? puzzle.width : WIDTH;
        const height = puzzle && finite(puzzle.height) ? puzzle.height : HEIGHT;
        if (raw.x < 0 || raw.y < 0 || raw.x > width || raw.y > height) {
            return null;
        }
        return { x: round1(raw.x), y: round1(raw.y) };
    }

    // ---------- 設定 ----------

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    function cleanList(names, max, seen) {
        const list = [];
        for (const raw of Array.isArray(names) ? names : []) {
            const name = cleanName(raw);
            if (!name || seen.has(name)) {
                continue;
            }
            seen.add(name);
            list.push(name);
            if (list.length >= max) {
                break;
            }
        }
        return list;
    }

    function intIn(value, min, max) {
        return Number.isInteger(value) && value >= min && value <= max;
    }

    function isSeconds(value) {
        return value === 0 || intIn(value, MIN_SECONDS, MAX_SECONDS);
    }

    // players：solo 模式的玩家（1～12 人，大家一起找）；teams：紅藍兩隊名單（每隊 1～6 人，名字兩隊不能重複）。
    // theme："random" 或主題代號。
    function createSettings() {
        return {
            mode: "solo",
            players: DEFAULT_PLAYERS.slice(),
            teams: { red: DEFAULT_TEAMS.red.slice(), blue: DEFAULT_TEAMS.blue.slice() },
            seconds: DEFAULT_SECONDS,
            count: DEFAULT_COUNT,
            hints: DEFAULT_HINTS,
            penalty: DEFAULT_PENALTY,
            theme: "random"
        };
    }

    // localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (MODES.includes(raw.mode)) {
            settings.mode = raw.mode;
        }
        if (Array.isArray(raw.players)) {
            const players = cleanList(raw.players, MAX_PLAYERS, new Set());
            if (players.length) {
                settings.players = players;
            }
        }
        if (raw.teams && typeof raw.teams === "object") {
            const seen = new Set();
            const red = cleanList(raw.teams.red, MAX_TEAM, seen);
            const blue = cleanList(raw.teams.blue, MAX_TEAM, seen);
            if (red.length && blue.length) {
                settings.teams = { red, blue };
            }
        }
        if (isSeconds(raw.seconds)) {
            settings.seconds = raw.seconds;
        }
        if (COUNTS.includes(raw.count)) {
            settings.count = raw.count;
        }
        if (intIn(raw.hints, 0, MAX_HINTS)) {
            settings.hints = raw.hints;
        }
        if (intIn(raw.penalty, 0, MAX_PENALTY)) {
            settings.penalty = raw.penalty;
        }
        if (raw.theme === "random" || THEME_IDS.includes(raw.theme)) {
            settings.theme = raw.theme;
        }
        return settings;
    }

    // 開始前的檢查：回傳要提醒使用者的問題，沒有問題時是空陣列。
    function validate(settings) {
        const problems = [];
        if (!MODES.includes(settings.mode)) {
            problems.push("模式要選「自己玩」或「分隊」");
        }
        const check = (list, label, min, max) => {
            const raw = Array.isArray(list) ? list : [];
            const names = raw.map(cleanName);
            if (names.some((name) => !name)) {
                problems.push(`${label}名字不能空白`);
            }
            if (raw.length < min) {
                problems.push(`${label}至少要 ${min} 人`);
            }
            if (raw.length > max) {
                problems.push(`${label}最多 ${max} 人`);
            }
            return names.filter(Boolean);
        };
        if (settings.mode === "teams") {
            const teams = settings.teams || {};
            const names = check(teams.red, "紅隊", 1, MAX_TEAM).concat(check(teams.blue, "藍隊", 1, MAX_TEAM));
            if (new Set(names).size !== names.length) {
                problems.push("玩家名字不能重複");
            }
        } else {
            const names = check(settings.players, "玩家", 1, MAX_PLAYERS);
            if (new Set(names).size !== names.length) {
                problems.push("玩家名字不能重複");
            }
        }
        if (!isSeconds(settings.seconds)) {
            problems.push(`秒數要是 ${MIN_SECONDS}～${MAX_SECONDS} 秒，或 0（不限時）`);
        }
        if (!COUNTS.includes(settings.count)) {
            problems.push(`不同處要選 ${COUNTS.join("／")} 個`);
        }
        if (!intIn(settings.hints, 0, MAX_HINTS)) {
            problems.push(`提示次數要是 0～${MAX_HINTS}`);
        }
        if (!intIn(settings.penalty, 0, MAX_PENALTY)) {
            problems.push(`點錯扣秒要是 0～${MAX_PENALTY} 秒`);
        }
        if (settings.theme !== "random" && !THEME_IDS.includes(settings.theme)) {
            problems.push("沒有這個主題");
        }
        return problems;
    }

    // 座位：solo 照 players；teams 先紅隊再藍隊。
    function seatsFor(settings) {
        if (settings.mode === "teams") {
            return settings.teams.red.map((name) => ({ name, team: "red" })).concat(settings.teams.blue.map((name) => ({ name, team: "blue" })));
        }
        return settings.players.map((name) => ({ name, team: null }));
    }

    // 依設定抽一題程式題目（主題 random 時隨機選；seed 用 rng 抽）。
    function randomPuzzle(settings, rng) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const theme = settings.theme === "random" || !THEMES[settings.theme] ? pick(rand, THEME_IDS) : settings.theme;
        const seed = Math.floor(rand() * 1e9);
        return makePuzzle(theme, seed, settings.count);
    }

    // ---------- 遊戲進行 ----------

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // 開新局。timeLeft 是剩下秒數（不限時是 null）；elapsed 是實際經過的秒數；penaltyTotal 是點錯累計扣的秒數。
    // status：playing 進行中、cleared 全部找到、timeup 時間到。
    function createGame(settings, puzzle) {
        return {
            mode: settings.mode === "teams" ? "teams" : "solo",
            seats: seatsFor(settings),
            puzzle: clone(puzzle),
            seconds: settings.seconds,
            timeLeft: settings.seconds > 0 ? settings.seconds : null,
            elapsed: 0,
            penalty: settings.penalty,
            penaltyTotal: 0,
            hintsLeft: settings.hints,
            hints: [],
            found: [],
            misses: [],
            scores: { red: 0, blue: 0 },
            status: "playing",
            last: null
        };
    }

    function foundIds(game) {
        return game.found.map((item) => item.id);
    }

    function validSeat(game, seat) {
        return seat === -1 || intIn(seat, 0, game.seats.length - 1);
    }

    // 經過 dt 秒：限時時扣剩下秒數，扣到 0 就時間到。
    function tick(game, dt) {
        if (game.status !== "playing" || !finite(dt) || dt <= 0) {
            return game;
        }
        const next = clone(game);
        next.elapsed = round1(next.elapsed + dt);
        if (next.timeLeft !== null) {
            next.timeLeft = Math.max(0, round1(next.timeLeft - dt));
            if (next.timeLeft <= 0) {
                next.status = "timeup";
            }
        }
        return next;
    }

    // 點一下：seat 是誰點的（-1 是主持人自己；分隊模式要指定座位才算得到隊伍分數，主持人代點時傳那個人的座位）。
    // 命中：記錄是誰找到的，分隊時該隊 +1；全部找到就 cleared。點錯：扣 penalty 秒（不限時就累計到 penaltyTotal）。
    // 點到已找到的地方不算對也不算錯。壞資料不改變狀態。
    function click(game, seat, raw) {
        if (game.status !== "playing" || !validSeat(game, seat)) {
            return game;
        }
        if (game.mode === "teams" && seat === -1) {
            return game;
        }
        const point = cleanInput(raw, game.puzzle);
        if (!point) {
            return game;
        }
        const next = clone(game);
        const team = seat >= 0 ? next.seats[seat].team : null;
        const hit = hitTest(next.puzzle, point.x, point.y, foundIds(next));
        if (hit) {
            next.found.push({ id: hit.id, by: seat, team, at: next.elapsed });
            if (team) {
                next.scores[team] += 1;
            }
            next.last = { seat, x: point.x, y: point.y, result: "hit", id: hit.id };
            if (next.found.length >= next.puzzle.diffs.length) {
                next.status = "cleared";
            }
            return next;
        }
        if (hitTest(next.puzzle, point.x, point.y)) {
            next.last = { seat, x: point.x, y: point.y, result: "again" };
            return next;
        }
        next.misses.push({ by: seat, x: point.x, y: point.y, at: next.elapsed });
        next.penaltyTotal += next.penalty;
        if (next.timeLeft !== null) {
            next.timeLeft = Math.max(0, round1(next.timeLeft - next.penalty));
            if (next.timeLeft <= 0) {
                next.status = "timeup";
            }
        }
        next.last = { seat, x: point.x, y: point.y, result: "miss" };
        return next;
    }

    // 用提示：從還沒找到（而且還沒提示過）的地方抽一處，給一個比較大的圓（中心偏移、不會正好在答案上）。
    function hint(game, rng) {
        if (game.status !== "playing" || game.hintsLeft <= 0) {
            return game;
        }
        const rand = typeof rng === "function" ? rng : Math.random;
        const done = new Set(foundIds(game).concat(game.hints.map((item) => item.id)));
        let pool = game.puzzle.diffs.filter((d) => !done.has(d.id));
        if (!pool.length) {
            const found = new Set(foundIds(game));
            pool = game.puzzle.diffs.filter((d) => !found.has(d.id));
        }
        if (!pool.length) {
            return game;
        }
        const target = pick(rand, pool);
        const r = Math.min(Math.max(target.r * 2.4, 90), 160);
        const angle = rand() * Math.PI * 2;
        const offset = rand() * (r - target.r) * 0.8;
        const next = clone(game);
        next.hintsLeft -= 1;
        next.hints.push({
            id: target.id,
            x: round1(Math.min(next.puzzle.width, Math.max(0, target.x + Math.cos(angle) * offset))),
            y: round1(Math.min(next.puzzle.height, Math.max(0, target.y + Math.sin(angle) * offset))),
            r: round1(r)
        });
        return next;
    }

    // 主持人提早結束（例如大家放棄）：當成時間到。
    function giveUp(game) {
        if (game.status !== "playing") {
            return game;
        }
        return { ...clone(game), status: "timeup" };
    }

    function finished(game) {
        return game.status !== "playing";
    }

    // 排名與統計：teams 依隊伍分數排；players 依找到幾處（多的在前）、點錯少的在前。
    function standings(game) {
        const players = game.seats
            .map((seat, index) => ({
                seat: index,
                name: seat.name,
                team: seat.team,
                found: game.found.filter((item) => item.by === index).length,
                misses: game.misses.filter((item) => item.by === index).length
            }))
            .sort((a, b) => b.found - a.found || a.misses - b.misses || a.seat - b.seat);
        const teams =
            game.mode === "teams"
                ? TEAMS.map((team) => ({ team: team.id, name: team.name, score: game.scores[team.id] })).sort((a, b) => b.score - a.score)
                : [];
        let winner = null;
        if (teams.length) {
            winner = teams[0].score > teams[1].score ? teams[0].team : "tie";
        }
        return {
            mode: game.mode,
            status: game.status,
            total: game.puzzle.diffs.length,
            found: game.found.length,
            elapsed: game.elapsed,
            penaltyTotal: game.penaltyTotal,
            timeUsed: round1(game.elapsed + (game.timeLeft === null ? game.penaltyTotal : 0)),
            teams,
            winner,
            players
        };
    }

    function publicFound(game) {
        return game.found.map((item) => {
            const diff = game.puzzle.diffs.find((d) => d.id === item.id);
            return {
                id: diff.id,
                x: diff.x,
                y: diff.y,
                r: diff.r,
                label: diff.label,
                by: item.by,
                name: item.by >= 0 ? game.seats[item.by].name : "",
                team: item.team
            };
        });
    }

    // 圖片的來源：程式題目給 { kind: "scene", theme, seed, count }（手機用 core.js 重新產生兩張圖），
    // 精緻題目給 { kind: "image", id, base, changed }。兩者都不含不同處的座標。
    function puzzleSource(puzzle) {
        if (puzzle.kind === "image") {
            return { kind: "image", id: puzzle.id, base: puzzle.base, changed: puzzle.changed };
        }
        const source = puzzle.source || {};
        return { kind: "scene", theme: source.theme, seed: source.seed, count: source.count };
    }

    // 所有手機看得到的資料：進行中只放已找到的不同處座標與提示範圍；結束後才放全部答案。
    function publicView(game) {
        const view = {
            status: game.status,
            mode: game.mode,
            title: game.puzzle.title,
            width: game.puzzle.width,
            height: game.puzzle.height,
            source: puzzleSource(game.puzzle),
            total: game.puzzle.diffs.length,
            foundCount: game.found.length,
            found: publicFound(game),
            hints: game.hints.map((item) => ({ x: item.x, y: item.y, r: item.r })),
            hintsLeft: game.hintsLeft,
            timeLeft: game.timeLeft === null ? null : Math.ceil(game.timeLeft),
            elapsed: Math.floor(game.elapsed),
            penalty: game.penalty,
            scores: { ...game.scores },
            seats: game.seats.map((seat) => ({ ...seat })),
            last: game.last ? { ...game.last } : null
        };
        if (game.status !== "playing") {
            view.answers = game.puzzle.diffs.map((d) => ({ id: d.id, x: d.x, y: d.y, r: d.r, label: d.label }));
            view.standings = standings(game);
        }
        return view;
    }

    // 只給某個座位的資料：自己是哪一隊、自己找到幾處、點錯幾次。
    function privateFor(game, seat) {
        if (!intIn(seat, 0, game.seats.length - 1)) {
            return null;
        }
        return {
            seat,
            name: game.seats[seat].name,
            team: game.seats[seat].team,
            found: game.found.filter((item) => item.by === seat).length,
            misses: game.misses.filter((item) => item.by === seat).length
        };
    }

    return {
        WIDTH,
        HEIGHT,
        MAX_NAME_LENGTH,
        MAX_PLAYERS,
        MAX_TEAM,
        MODES,
        COUNTS,
        DEFAULT_COUNT,
        DEFAULT_SECONDS,
        MIN_SECONDS,
        MAX_SECONDS,
        DEFAULT_HINTS,
        MAX_HINTS,
        DEFAULT_PENALTY,
        MAX_PENALTY,
        TEAMS,
        GAP,
        MIN_AREA,
        MIN_R,
        MAX_R,
        CHANGE_TYPES,
        PALETTE,
        KINDS,
        THEMES,
        THEME_IDS,
        seedNumber,
        mulberry32,
        themeTitle,
        generateScene,
        sceneToSvg,
        candidates,
        makeDifferences,
        makePuzzle,
        checkPuzzle,
        DISABLED_PUZZLES,
        enabledPuzzles,
        hitTest,
        cleanInput,
        cleanName,
        createSettings,
        normalize,
        validate,
        seatsFor,
        randomPuzzle,
        createGame,
        tick,
        click,
        hint,
        giveUp,
        finished,
        standings,
        publicView,
        privateFor
    };
});
