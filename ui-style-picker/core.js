"use strict";

// UI 風格挑選器的風格資料與純計算函式（Node 與瀏覽器共用）。
// 這裡的色碼是「被展示的設計系統」本身的內容，不是工具中心的介面色，
// 所以放在資料裡、以 CSS 變數套到樣本容器上；工具外框一律用 theme.css 的 --hub-*。
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.UiStyleCore = api;
    }
}(typeof self !== "undefined" ? self : this, function () {
    // 每個風格都要有的顏色欄位；匯出 CSS 時依這個順序。
    const COLOR_KEYS = [
        ["bg", "頁面底色"],
        ["surface", "卡片底色"],
        ["field", "輸入框底色"],
        ["text", "主要文字"],
        ["muted", "說明文字"],
        ["line", "邊框"],
        ["accent", "主色"],
        ["onAccent", "主色上的文字"],
        ["soft", "主色淡底"],
        ["danger", "錯誤"],
        ["success", "成功"],
        ["switchOn", "切換鍵開啟"],
        ["hi", "亮面陰影"],
        ["lo", "暗面陰影"],
        ["glow", "光暈"],
        ["backdrop", "背景圖層"]
    ];

    const SHAPE_KEYS = [
        ["radius", "卡片圓角"],
        ["radiusField", "輸入框圓角"],
        ["radiusButton", "按鈕圓角"],
        ["border", "邊框粗細"],
        ["font", "字體"]
    ];

    const SYSTEM_FONT = "-apple-system, BlinkMacSystemFont, \"PingFang TC\", \"Noto Sans TC\", sans-serif";

    const STYLES = [
        {
            id: "material",
            name: "Material 3",
            zh: "Material You",
            summary: "Google 的設計系統。填色輸入框、膠囊按鈕、柔和的色調層次，Android 與 Google 服務都長這樣。",
            traits: ["填色底的輸入框，底線表示焦點", "膠囊形主要按鈕", "用色調深淺而不是陰影分層"],
            fit: "Android App、Google 生態、想要親和又有規範的產品",
            examples: "Gmail、Google 日曆、Android 設定",
            caution: "辨識度高，做出來容易「很像 Google」",
            shape: { radius: "16px", radiusField: "4px 4px 0 0", radiusButton: "20px", border: "1px", font: "Roboto, " + SYSTEM_FONT },
            light: { bg: "#fef7ff", surface: "#f7f2fa", field: "#e6e0e9", text: "#1d1b20", muted: "#49454f", line: "#79747e", accent: "#6750a4", onAccent: "#ffffff", soft: "#e8def8", danger: "#b3261e", success: "#386a20", switchOn: "#6750a4", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.12)", glow: "rgba(103,80,164,0.18)", backdrop: "none" },
            dark: { bg: "#141218", surface: "#211f26", field: "#36343b", text: "#e6e0e9", muted: "#cac4d0", line: "#938f99", accent: "#d0bcff", onAccent: "#381e72", soft: "#4a4458", danger: "#f2b8b5", success: "#a0d688", switchOn: "#d0bcff", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.4)", glow: "rgba(208,188,255,0.2)", backdrop: "none" }
        },
        {
            id: "ios",
            name: "iOS",
            zh: "Apple 人機介面",
            summary: "Apple 的系統風格。分組的白色清單、綠色切換鍵、分段控制，留白多、字重清楚。",
            traits: ["灰底上的白色分組卡片", "切換鍵開啟是綠色", "分段控制取代分頁"],
            fit: "iPhone／iPad App、設定頁、偏生活與消費型產品",
            examples: "iOS 設定、提醒事項、健康",
            caution: "放在 Windows 或網頁後台會顯得格格不入",
            shape: { radius: "12px", radiusField: "10px", radiusButton: "12px", border: "1px", font: "-apple-system, \"SF Pro Text\", " + SYSTEM_FONT },
            light: { bg: "#f2f2f7", surface: "#ffffff", field: "#ffffff", text: "#000000", muted: "#6c6c70", line: "#c6c6c8", accent: "#007aff", onAccent: "#ffffff", soft: "#e5f0ff", danger: "#d70015", success: "#248a3d", switchOn: "#34c759", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.08)", glow: "rgba(0,122,255,0.2)", backdrop: "none" },
            dark: { bg: "#000000", surface: "#1c1c1e", field: "#2c2c2e", text: "#ffffff", muted: "#98989f", line: "#38383a", accent: "#0a84ff", onAccent: "#ffffff", soft: "#0a2a4d", danger: "#ff453a", success: "#30d158", switchOn: "#30d158", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.5)", glow: "rgba(10,132,255,0.3)", backdrop: "none" }
        },
        {
            id: "fluent",
            name: "Fluent 2",
            zh: "Microsoft",
            summary: "Microsoft 的設計系統。方正小圓角、細邊框，輸入框聚焦時底部出現主色線，資訊密度中等。",
            traits: ["4px 小圓角、細邊框", "聚焦時底部主色線", "Segoe UI 字體與沉穩藍"],
            fit: "Windows 桌面程式、Office 外掛、企業內部工具",
            examples: "Teams、Outlook、Windows 11 設定",
            caution: "個性較低，需要靠內容撐場",
            shape: { radius: "8px", radiusField: "4px", radiusButton: "4px", border: "1px", font: "\"Segoe UI Variable\", \"Segoe UI\", " + SYSTEM_FONT },
            light: { bg: "#fafafa", surface: "#ffffff", field: "#ffffff", text: "#242424", muted: "#616161", line: "#d1d1d1", accent: "#0f6cbd", onAccent: "#ffffff", soft: "#ebf3fc", danger: "#c50f1f", success: "#107c10", switchOn: "#0f6cbd", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.14)", glow: "rgba(15,108,189,0.2)", backdrop: "none" },
            dark: { bg: "#1f1f1f", surface: "#292929", field: "#1f1f1f", text: "#ffffff", muted: "#adadad", line: "#666666", accent: "#479ef5", onAccent: "#0a0a0a", soft: "#0e2a47", danger: "#f1707b", success: "#54b054", switchOn: "#479ef5", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.4)", glow: "rgba(71,158,245,0.25)", backdrop: "none" }
        },
        {
            id: "antd",
            name: "企業後台",
            zh: "Ant Design 風",
            summary: "中後台最常見的樣子。白底、1px 灰邊、6px 圓角、亮藍主色，欄位緊湊、一頁放很多資料。",
            traits: ["1px 灰邊框、6px 圓角", "聚焦時外圈淡藍光暈", "密度高，適合大量表單與表格"],
            fit: "管理後台、ERP、報表與資料維護頁",
            examples: "阿里雲主控台、多數 React 後台模板",
            caution: "很常見，品牌感弱",
            shape: { radius: "8px", radiusField: "6px", radiusButton: "6px", border: "1px", font: SYSTEM_FONT },
            light: { bg: "#f5f5f5", surface: "#ffffff", field: "#ffffff", text: "#1f1f1f", muted: "#6b6b6b", line: "#d9d9d9", accent: "#1677ff", onAccent: "#ffffff", soft: "#e6f4ff", danger: "#cf1322", success: "#389e0d", switchOn: "#1677ff", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.08)", glow: "rgba(5,145,255,0.16)", backdrop: "none" },
            dark: { bg: "#141414", surface: "#1f1f1f", field: "#141414", text: "#e8e8e8", muted: "#a6a6a6", line: "#424242", accent: "#1668dc", onAccent: "#ffffff", soft: "#111a2c", danger: "#ff7875", success: "#73d13d", switchOn: "#1668dc", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.45)", glow: "rgba(22,104,220,0.3)", backdrop: "none" }
        },
        {
            id: "minimal",
            name: "極簡黑白",
            zh: "shadcn／Vercel 風",
            summary: "近年新創與開發者產品最流行的樣子。黑白灰為主、細邊框、主要按鈕是黑色，乾淨俐落。",
            traits: ["黑白灰，幾乎不用彩色", "主要按鈕是實心黑（深色模式反白）", "聚焦時一圈清楚的外框"],
            fit: "SaaS、開發者工具、新創官網與後台",
            examples: "Vercel、Linear、shadcn/ui",
            caution: "顏色少，狀態要靠文字與圖示補足",
            shape: { radius: "12px", radiusField: "8px", radiusButton: "8px", border: "1px", font: "Inter, " + SYSTEM_FONT },
            light: { bg: "#ffffff", surface: "#ffffff", field: "#ffffff", text: "#09090b", muted: "#71717a", line: "#e4e4e7", accent: "#18181b", onAccent: "#fafafa", soft: "#f4f4f5", danger: "#dc2626", success: "#15803d", switchOn: "#18181b", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.06)", glow: "rgba(24,24,27,0.15)", backdrop: "none" },
            dark: { bg: "#09090b", surface: "#0c0c0f", field: "#09090b", text: "#fafafa", muted: "#a1a1aa", line: "#27272a", accent: "#fafafa", onAccent: "#18181b", soft: "#27272a", danger: "#f87171", success: "#4ade80", switchOn: "#fafafa", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.5)", glow: "rgba(250,250,250,0.2)", backdrop: "none" }
        },
        {
            id: "glass",
            name: "玻璃擬態",
            zh: "Glassmorphism",
            summary: "半透明毛玻璃卡片疊在彩色漸層上，有景深與透光感。visionOS 讓它重新流行。",
            traits: ["半透明＋背景模糊", "彩色漸層背景", "白色細邊模擬玻璃邊緣"],
            fit: "形象頁、儀表板封面、音樂與娛樂類 App",
            examples: "visionOS、macOS 控制中心、Windows 11 Mica",
            caution: "文字對比依背景而變，表單多時不好讀；舊裝置模糊效果吃效能",
            shape: { radius: "20px", radiusField: "12px", radiusButton: "12px", border: "1px", font: SYSTEM_FONT },
            light: { bg: "#c7d7fb", surface: "rgba(255,255,255,0.45)", field: "rgba(255,255,255,0.6)", text: "#1a1a2e", muted: "#3f4060", line: "rgba(255,255,255,0.75)", accent: "#5b4bdb", onAccent: "#ffffff", soft: "rgba(91,75,219,0.15)", danger: "#b4232f", success: "#11703f", switchOn: "#5b4bdb", hi: "rgba(255,255,255,0.6)", lo: "rgba(40,30,120,0.15)", glow: "rgba(91,75,219,0.3)", backdrop: "linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 45%, #fbc2eb 100%)" },
            dark: { bg: "#1e1b4b", surface: "rgba(255,255,255,0.08)", field: "rgba(255,255,255,0.1)", text: "#f5f3ff", muted: "#c4c1e0", line: "rgba(255,255,255,0.18)", accent: "#a78bfa", onAccent: "#1e1b4b", soft: "rgba(167,139,250,0.2)", danger: "#fda4af", success: "#6ee7b7", switchOn: "#a78bfa", hi: "rgba(255,255,255,0.12)", lo: "rgba(0,0,0,0.35)", glow: "rgba(167,139,250,0.4)", backdrop: "linear-gradient(135deg, #1e1b4b 0%, #312e81 45%, #831843 100%)" }
        },
        {
            id: "neumorph",
            name: "新擬物",
            zh: "Neumorphism",
            summary: "元件和背景同色，只靠一亮一暗兩道陰影做出凸起或凹陷，像從同一塊材料壓出來。",
            traits: ["沒有邊框，只有亮暗雙陰影", "輸入框是凹下去的", "按鈕凸起，按下變凹"],
            fit: "音樂播放器、智慧家電面板、少量控制項的介面",
            examples: "Dribbble 概念作品、部分智慧家居 App",
            caution: "對比很低、無障礙差，不適合大量表單",
            shape: { radius: "18px", radiusField: "12px", radiusButton: "12px", border: "0px", font: SYSTEM_FONT },
            light: { bg: "#e4e9f0", surface: "#e4e9f0", field: "#e4e9f0", text: "#31344b", muted: "#5b6380", line: "#cdd5e1", accent: "#4f6bed", onAccent: "#ffffff", soft: "#d6ddf0", danger: "#b3263f", success: "#1a7a4f", switchOn: "#4f6bed", hi: "#ffffff", lo: "#b8c0cc", glow: "rgba(79,107,237,0.3)", backdrop: "none" },
            dark: { bg: "#2a2d34", surface: "#2a2d34", field: "#2a2d34", text: "#e4e6ee", muted: "#9aa0b4", line: "#353942", accent: "#7d95ff", onAccent: "#10131c", soft: "#343846", danger: "#ff8095", success: "#5fd39b", switchOn: "#7d95ff", hi: "#363a43", lo: "#1c1e23", glow: "rgba(125,149,255,0.35)", backdrop: "none" }
        },
        {
            id: "brutal",
            name: "新野獸派",
            zh: "Neo-brutalism",
            summary: "粗黑框、實心錯位陰影、高飽和色塊，刻意不精緻，個性強、很好認。",
            traits: ["2～3px 粗黑框", "不模糊的錯位實心陰影", "高飽和色、粗字"],
            fit: "創意品牌、活動頁、年輕族群產品、個人作品集",
            examples: "Gumroad、Figma 社群頁、部分 Web3 網站",
            caution: "風格強烈，長時間使用的工作介面容易累",
            shape: { radius: "6px", radiusField: "6px", radiusButton: "6px", border: "2.5px", font: "\"Space Grotesk\", " + SYSTEM_FONT },
            light: { bg: "#fffbea", surface: "#ffffff", field: "#ffffff", text: "#000000", muted: "#333333", line: "#000000", accent: "#ff6b4a", onAccent: "#000000", soft: "#ffe8a3", danger: "#c00000", success: "#00794d", switchOn: "#7cd992", hi: "rgba(255,255,255,0)", lo: "#000000", glow: "rgba(0,0,0,0)", backdrop: "none" },
            dark: { bg: "#121212", surface: "#1e1e1e", field: "#1e1e1e", text: "#ffffff", muted: "#dddddd", line: "#f5f5f5", accent: "#ff7a5c", onAccent: "#000000", soft: "#3a2f12", danger: "#ff6b6b", success: "#3ddc97", switchOn: "#3ddc97", hi: "rgba(255,255,255,0)", lo: "#f5f5f5", glow: "rgba(0,0,0,0)", backdrop: "none" }
        },
        {
            id: "clay",
            name: "黏土擬態",
            zh: "Claymorphism",
            summary: "大圓角、胖胖的立體感，外陰影加內側高光，像軟黏土捏出來的，可愛又有手感。",
            traits: ["很大的圓角", "外陰影＋內側高光", "粉嫩色調"],
            fit: "兒童與教育產品、遊戲化介面、插畫風品牌",
            examples: "Duolingo 類學習 App、3D 插畫風網站",
            caution: "元件體積大，密度低；不適合嚴肅的專業工具",
            shape: { radius: "28px", radiusField: "18px", radiusButton: "18px", border: "0px", font: "\"Nunito\", " + SYSTEM_FONT },
            light: { bg: "#f0ebff", surface: "#fbf9ff", field: "#ffffff", text: "#2d2350", muted: "#6b6290", line: "#e3dbff", accent: "#8b5cf6", onAccent: "#ffffff", soft: "#ede5ff", danger: "#be123c", success: "#047857", switchOn: "#8b5cf6", hi: "rgba(255,255,255,0.85)", lo: "rgba(124,92,214,0.22)", glow: "rgba(139,92,246,0.3)", backdrop: "none" },
            dark: { bg: "#1c1830", surface: "#2a2445", field: "#332c52", text: "#f1edff", muted: "#b3aad6", line: "#3d3561", accent: "#a78bfa", onAccent: "#1c1830", soft: "#3b3166", danger: "#fb7185", success: "#34d399", switchOn: "#a78bfa", hi: "rgba(255,255,255,0.08)", lo: "rgba(0,0,0,0.45)", glow: "rgba(167,139,250,0.35)", backdrop: "none" }
        },
        {
            id: "neon",
            name: "暗色科技",
            zh: "Cyber／霓虹",
            summary: "深色底配螢光青色，聚焦與按鈕帶光暈，標籤用等寬字，像監控台或遊戲介面。",
            traits: ["深底＋螢光主色", "聚焦與主要按鈕有光暈", "等寬字大寫標籤"],
            fit: "監控儀表板、交易與看盤、遊戲與加密貨幣產品",
            examples: "Grafana 深色主題、電競周邊軟體",
            caution: "天生是深色風格，淺色版會失去特色",
            shape: { radius: "8px", radiusField: "4px", radiusButton: "4px", border: "1px", font: SYSTEM_FONT },
            light: { bg: "#f4f6fb", surface: "#ffffff", field: "#f8fafc", text: "#0b1020", muted: "#4b5570", line: "#cfd6e6", accent: "#0e7490", onAccent: "#ffffff", soft: "#e0f7fb", danger: "#be123c", success: "#047857", switchOn: "#0e7490", hi: "rgba(255,255,255,0)", lo: "rgba(11,16,32,0.1)", glow: "rgba(8,145,178,0.35)", backdrop: "none" },
            dark: { bg: "#07080f", surface: "#0e1120", field: "#0a0c18", text: "#e6f1ff", muted: "#8b97b8", line: "#1f2a48", accent: "#22d3ee", onAccent: "#04121a", soft: "rgba(34,211,238,0.12)", danger: "#ff4d8d", success: "#4ade80", switchOn: "#22d3ee", hi: "rgba(255,255,255,0)", lo: "rgba(0,0,0,0.6)", glow: "rgba(34,211,238,0.55)", backdrop: "none" }
        }
    ];

    // 詳細頁列出的欄位型態，測試會核對畫面上每一種都有出現。
    const FIELD_TYPES = [
        "text", "email", "password", "search", "tel", "url", "number", "currency", "textarea", "autocomplete", "otp",
        "select", "multiselect", "tags", "radio", "checkbox", "switch", "segmented", "rating",
        "date", "time", "datetime", "month", "week", "daterange",
        "range", "progress", "color", "file",
        "buttons", "badges", "alerts", "tabs"
    ];

    const MODES = ["light", "dark"];

    function byId(id) {
        return STYLES.find((style) => style.id === id) || null;
    }

    // 把駝峰欄位轉成 CSS 變數名，例如 onAccent → --s-on-accent。
    function varName(key, prefix) {
        return `--${prefix || "s"}-${key.replace(/[A-Z]/g, (char) => "-" + char.toLowerCase())}`;
    }

    // 樣本容器要套的 CSS 變數（顏色＋形狀）。
    function tokens(id, mode) {
        const style = byId(id);
        if (!style || !MODES.includes(mode)) {
            return null;
        }
        const result = {};
        for (const [key] of COLOR_KEYS) {
            result[varName(key)] = style[mode][key];
        }
        for (const [key] of SHAPE_KEYS) {
            result[varName(key)] = style.shape[key];
        }
        return result;
    }

    // 匯出成可以直接貼進專案的 CSS：淺色放 :root，深色放 prefers-color-scheme 與 [data-theme="dark"]。
    function cssExport(id) {
        const style = byId(id);
        if (!style) {
            return "";
        }
        const block = (mode, indent) => COLOR_KEYS
            .map(([key, label]) => `${indent}${varName(key, "ui")}: ${style[mode][key]}; /* ${label} */`)
            .join("\n");
        const shapes = SHAPE_KEYS
            .map(([key, label]) => `    ${varName(key, "ui")}: ${style.shape[key]}; /* ${label} */`)
            .join("\n");
        return [
            `/* ${style.name}（${style.zh}）— 由工具中心 UI 風格挑選器匯出 */`,
            ":root {",
            block("light", "    "),
            shapes,
            "}",
            "",
            "@media (prefers-color-scheme: dark) {",
            "    :root:not([data-theme=\"light\"]) {",
            block("dark", "        "),
            "    }",
            "}",
            "",
            ":root[data-theme=\"dark\"] {",
            block("dark", "    "),
            "}",
            ""
        ].join("\n");
    }

    // 把 #rrggbb 換成 0～1 的相對亮度；不是實色（rgba、漸層）就回傳 null。
    function luminance(hex) {
        const match = /^#([0-9a-f]{6})$/i.exec(hex);
        if (!match) {
            return null;
        }
        const channels = [0, 2, 4].map((offset) => parseInt(match[1].slice(offset, offset + 2), 16) / 255);
        const [r, g, b] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function contrast(a, b) {
        const la = luminance(a);
        const lb = luminance(b);
        if (la === null || lb === null) {
            return null;
        }
        const [hi, lo] = la > lb ? [la, lb] : [lb, la];
        return (hi + 0.05) / (lo + 0.05);
    }

    function normalizePrefs(raw) {
        const prefs = raw && typeof raw === "object" ? raw : {};
        const ids = STYLES.map((style) => style.id);
        return {
            style: ids.includes(prefs.style) ? prefs.style : STYLES[0].id,
            view: prefs.view === "detail" ? "detail" : "overview",
            mode: ["auto", "light", "dark"].includes(prefs.mode) ? prefs.mode : "auto",
            density: prefs.density === "compact" ? "compact" : "comfortable",
            state: ["normal", "error", "disabled"].includes(prefs.state) ? prefs.state : "normal",
            likes: Array.isArray(prefs.likes) ? [...new Set(prefs.likes.filter((id) => ids.includes(id)))] : [],
            onlyLikes: prefs.onlyLikes === true
        };
    }

    return { STYLES, COLOR_KEYS, SHAPE_KEYS, FIELD_TYPES, MODES, byId, varName, tokens, cssExport, luminance, contrast, normalizePrefs };
}));
