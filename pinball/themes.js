/*
 * 美式彈珠台：可切換的遊戲主題。
 * 每個主題定義檯面配色、通道字母、點陣顯示板用語、背景裝飾與音色。
 * 這些顏色是遊戲畫面的美術資料，由 app.js 畫在 canvas 上，並設成頁面上的 --pb-* 變數。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.PinballThemes = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const THEMES = [
        {
            id: "neon",
            name: "霓虹機台",
            tagline: "八〇年代電子街機，粉紅與青色霓虹燈管",
            title: "NEON NIGHTS",
            decor: "grid",
            lanes: ["J", "A", "M"],
            words: { ramp: "RAMP", orbit: "LOOP", saucer: "VORTEX", jackpot: "JACKPOT", multiball: "MULTIBALL", drops: "TARGETS", lock: "LOCK" },
            sound: { wave: "square", pitch: 1 },
            colors: {
                bgTop: "#1a0b3d",
                bgBottom: "#07051a",
                decor: "rgba(255, 63, 164, 0.22)",
                decorAlt: "rgba(60, 240, 255, 0.16)",
                wall: "#3cf0ff",
                wallGlow: "rgba(60, 240, 255, 0.55)",
                accent: "#ff3fa4",
                accentGlow: "rgba(255, 63, 164, 0.6)",
                gold: "#ffd23f",
                bumper: "#ff3fa4",
                bumperCap: "#2a0f4a",
                bumperRing: "#ffd23f",
                sling: "#3a1670",
                slingFace: "#ff3fa4",
                flipper: "#f4f0ff",
                flipperEdge: "#ff3fa4",
                ballLight: "#ffffff",
                ballDark: "#8c8aa8",
                ramp: "rgba(60, 240, 255, 0.16)",
                rampEdge: "rgba(60, 240, 255, 0.75)",
                lightOff: "rgba(255, 255, 255, 0.12)",
                text: "#f6eaff",
                textSoft: "#b9a7da",
                dmd: "#ff8a1f",
                dmdOff: "rgba(255, 138, 31, 0.09)",
                dmdBg: "#120804",
                panel: "#140a2e",
                panelLine: "rgba(255, 63, 164, 0.35)"
            }
        },
        {
            id: "space",
            name: "星際太空",
            tagline: "穿越星雲的太空站，藍紫光環與行星",
            title: "STAR VOYAGER",
            decor: "stars",
            lanes: ["U", "F", "O"],
            words: { ramp: "WARP", orbit: "ORBIT", saucer: "BLACK HOLE", jackpot: "SUPERNOVA", multiball: "MULTIBALL", drops: "ASTEROIDS", lock: "LOCK" },
            sound: { wave: "sine", pitch: 1.18 },
            colors: {
                bgTop: "#0b1440",
                bgBottom: "#03040f",
                decor: "rgba(200, 220, 255, 0.85)",
                decorAlt: "rgba(176, 108, 255, 0.35)",
                wall: "#8fb3ff",
                wallGlow: "rgba(143, 179, 255, 0.5)",
                accent: "#b06cff",
                accentGlow: "rgba(176, 108, 255, 0.6)",
                gold: "#ffe066",
                bumper: "#6c8cff",
                bumperCap: "#151a45",
                bumperRing: "#ffe066",
                sling: "#1c2260",
                slingFace: "#b06cff",
                flipper: "#e8eeff",
                flipperEdge: "#6c8cff",
                ballLight: "#ffffff",
                ballDark: "#7d86a8",
                ramp: "rgba(176, 108, 255, 0.16)",
                rampEdge: "rgba(176, 108, 255, 0.8)",
                lightOff: "rgba(200, 220, 255, 0.12)",
                text: "#eef2ff",
                textSoft: "#a8b3d9",
                dmd: "#5ef2ff",
                dmdOff: "rgba(94, 242, 255, 0.08)",
                dmdBg: "#020a12",
                panel: "#0b1030",
                panelLine: "rgba(143, 179, 255, 0.35)"
            }
        },
        {
            id: "ocean",
            name: "深海探險",
            tagline: "珊瑚礁與沉船寶藏，泡泡從海底升起",
            title: "DEEP DIVE",
            decor: "bubbles",
            lanes: ["S", "E", "A"],
            words: { ramp: "CURRENT", orbit: "REEF", saucer: "TREASURE", jackpot: "TREASURE!", multiball: "SCHOOL", drops: "CORAL", lock: "PEARL" },
            sound: { wave: "triangle", pitch: 0.85 },
            colors: {
                bgTop: "#03415c",
                bgBottom: "#011420",
                decor: "rgba(160, 240, 255, 0.35)",
                decorAlt: "rgba(78, 240, 208, 0.18)",
                wall: "#4ef0d0",
                wallGlow: "rgba(78, 240, 208, 0.5)",
                accent: "#ff7f6e",
                accentGlow: "rgba(255, 127, 110, 0.6)",
                gold: "#ffd166",
                bumper: "#ff7f6e",
                bumperCap: "#0b3346",
                bumperRing: "#ffd166",
                sling: "#0d4a5c",
                slingFace: "#ff7f6e",
                flipper: "#f2fffb",
                flipperEdge: "#4ef0d0",
                ballLight: "#ffffff",
                ballDark: "#7f9aa3",
                ramp: "rgba(78, 240, 208, 0.14)",
                rampEdge: "rgba(78, 240, 208, 0.75)",
                lightOff: "rgba(220, 255, 250, 0.12)",
                text: "#eafffb",
                textSoft: "#9fc9c6",
                dmd: "#4ef0d0",
                dmdOff: "rgba(78, 240, 208, 0.08)",
                dmdBg: "#011016",
                panel: "#04263a",
                panelLine: "rgba(78, 240, 208, 0.35)"
            }
        },
        {
            id: "jungle",
            name: "叢林遺跡",
            tagline: "藤蔓纏繞的古代神殿，金色寶物與火把",
            title: "LOST TEMPLE",
            decor: "leaves",
            lanes: ["A", "P", "E"],
            words: { ramp: "VINE", orbit: "RIVER", saucer: "TEMPLE", jackpot: "IDOL", multiball: "STAMPEDE", drops: "TOTEMS", lock: "GEM" },
            sound: { wave: "sawtooth", pitch: 0.75 },
            colors: {
                bgTop: "#1f3b14",
                bgBottom: "#0a1507",
                decor: "rgba(120, 200, 80, 0.28)",
                decorAlt: "rgba(255, 159, 28, 0.16)",
                wall: "#b6e36b",
                wallGlow: "rgba(182, 227, 107, 0.45)",
                accent: "#ff9f1c",
                accentGlow: "rgba(255, 159, 28, 0.6)",
                gold: "#ffe066",
                bumper: "#ff9f1c",
                bumperCap: "#2d2412",
                bumperRing: "#ffe066",
                sling: "#3a3218",
                slingFace: "#ff9f1c",
                flipper: "#fff8e6",
                flipperEdge: "#b6e36b",
                ballLight: "#ffffff",
                ballDark: "#958f7a",
                ramp: "rgba(182, 227, 107, 0.14)",
                rampEdge: "rgba(182, 227, 107, 0.75)",
                lightOff: "rgba(255, 248, 230, 0.12)",
                text: "#fbf7e6",
                textSoft: "#c5c0a0",
                dmd: "#ffb627",
                dmdOff: "rgba(255, 182, 39, 0.08)",
                dmdBg: "#110c03",
                panel: "#16220f",
                panelLine: "rgba(182, 227, 107, 0.35)"
            }
        }
    ];

    function getTheme(id) {
        return THEMES.find((theme) => theme.id === id) || THEMES[0];
    }

    return { THEMES, getTheme };
});
