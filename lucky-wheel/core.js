/*
 * 隨機輪盤：預設主題與純計算（項目解析、扇區、加權抽選、停止角度、保存資料檢查）。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.LuckyWheelCore = factory((root.HubBanks || {})["lucky-wheel"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 題庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.presets) || !Array.isArray(bank.options)) {
        throw new Error("隨機輪盤：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    const MAX_ITEMS = 60;
    const MAX_LABEL = 20;
    const MAX_WEIGHT = 10;
    const MAX_NAME = 16;
    const MAX_CUSTOM = 30;
    const MAX_HISTORY = 30;
    const TAU = Math.PI * 2;

    // 預設主題從 bank.js 來（presets 主題、options 選項），組回原本的 { id, name, items: [選項文字] }。
    const PRESETS = bank.presets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        items: bank.options.filter((item) => item.preset === preset.id).map((item) => item.label)
    }));

    const PRESET_IDS = new Set(PRESETS.map((preset) => preset.id));

    function clampWeight(value) {
        const number = Math.round(Number(value));
        if (!Number.isFinite(number) || number < 1) {
            return 1;
        }
        return Math.min(MAX_WEIGHT, number);
    }

    function cleanLabel(value) {
        return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    }

    /*
     * 自訂項目：一行一個，也可以用逗號或頓號隔開；結尾寫「*3」代表 3 倍機率。
     * 回傳 { items, issues }，issues 是要給使用者看的提醒。
     */
    function parseItems(text) {
        const items = [];
        const seen = new Set();
        let duplicates = 0;
        let trimmed = 0;
        let overflow = 0;
        const parts = String(text == null ? "" : text).split(/[\n\r,，、]+/);
        for (const part of parts) {
            let label = cleanLabel(part);
            if (!label) {
                continue;
            }
            let weight = 1;
            const match = label.match(/^(.*?)\s*[*＊×]\s*(\d{1,3})$/);
            if (match && cleanLabel(match[1])) {
                label = cleanLabel(match[1]);
                weight = clampWeight(match[2]);
            }
            if (label.length > MAX_LABEL) {
                label = label.slice(0, MAX_LABEL);
                trimmed += 1;
            }
            if (seen.has(label)) {
                duplicates += 1;
                continue;
            }
            if (items.length >= MAX_ITEMS) {
                overflow += 1;
                continue;
            }
            seen.add(label);
            items.push({ label, weight });
        }
        const issues = [];
        if (duplicates) {
            issues.push(`略過 ${duplicates} 個重複的項目`);
        }
        if (trimmed) {
            issues.push(`${trimmed} 個項目超過 ${MAX_LABEL} 字，已截短`);
        }
        if (overflow) {
            issues.push(`最多 ${MAX_ITEMS} 個項目，多出的 ${overflow} 個沒有加入`);
        }
        return { items, issues };
    }

    function itemsToText(items) {
        return items.map((item) => (item.weight > 1 ? `${item.label} *${item.weight}` : item.label)).join("\n");
    }

    function presetWheel(preset) {
        return {
            id: preset.id,
            name: preset.name,
            preset: true,
            items: preset.items.map((label) => ({ label, weight: 1 }))
        };
    }

    function findWheel(state, id) {
        const preset = PRESETS.find((entry) => entry.id === id);
        if (preset) {
            return presetWheel(preset);
        }
        const custom = state.custom.find((entry) => entry.id === id);
        return custom ? { ...custom, preset: false } : null;
    }

    function activeItems(items, excluded) {
        const skip = new Set(excluded || []);
        return items.filter((item) => !skip.has(item.label));
    }

    // 扇區角度依權重分配；角度 0 是正上方，順時針增加。
    function buildSlices(items) {
        const total = items.reduce((sum, item) => sum + item.weight, 0);
        const slices = [];
        let start = 0;
        items.forEach((item, index) => {
            const size = total ? (item.weight / total) * TAU : 0;
            slices.push({ label: item.label, weight: item.weight, index, start, end: start + size });
            start += size;
        });
        if (slices.length) {
            slices[slices.length - 1].end = TAU;
        }
        return slices;
    }

    function randomUnit() {
        const cryptoApi = typeof globalThis !== "undefined" ? globalThis.crypto : null;
        if (cryptoApi && cryptoApi.getRandomValues) {
            const buffer = new Uint32Array(1);
            cryptoApi.getRandomValues(buffer);
            return buffer[0] / 4294967296;
        }
        return Math.random();
    }

    function pickIndex(slices, rand = randomUnit) {
        const total = slices.reduce((sum, slice) => sum + slice.weight, 0);
        let point = rand() * total;
        for (let index = 0; index < slices.length; index += 1) {
            point -= slices[index].weight;
            if (point < 0) {
                return index;
            }
        }
        return slices.length - 1;
    }

    function mod(value, base) {
        return ((value % base) + base) % base;
    }

    // 輪盤順時針轉了 rotation（弧度）之後，正上方指針指到的扇區。
    function sliceAt(rotation, slices) {
        const angle = mod(-rotation, TAU);
        const found = slices.findIndex((slice) => angle >= slice.start && angle < slice.end);
        return found === -1 ? slices.length - 1 : found;
    }

    /*
     * 算出停止時的總旋轉量：至少多轉 turns 圈，停在扇區內部（避開邊線前後 15%），
     * 讓指針不會停在兩格交界造成爭議。
     */
    function targetRotation(current, slice, turns, rand = randomUnit) {
        const size = slice.end - slice.start;
        const landing = slice.start + size * (0.15 + 0.7 * rand());
        const delta = mod(-landing - current, TAU);
        return current + turns * TAU + delta;
    }

    function easeOut(progress) {
        const t = Math.min(1, Math.max(0, progress));
        return 1 - Math.pow(1 - t, 4);
    }

    // 扇區顏色輪流使用；項目數除以色數餘 1 時，最後一格換色，避免和第一格相鄰同色。
    function colorIndexes(count, paletteSize) {
        const result = [];
        for (let index = 0; index < count; index += 1) {
            result.push(index % paletteSize);
        }
        if (count > 1 && result[count - 1] === result[0]) {
            result[count - 1] = (result[count - 2] + 1) % paletteSize === result[0]
                ? (result[count - 2] + 2) % paletteSize
                : (result[count - 2] + 1) % paletteSize;
        }
        return result;
    }

    function newId(now = Date.now()) {
        return `c-${now.toString(36)}${Math.floor(randomUnit() * 1296).toString(36)}`;
    }

    function uniqueName(state, base) {
        const names = new Set([...PRESETS.map((preset) => preset.name), ...state.custom.map((wheel) => wheel.name)]);
        const clean = cleanLabel(base).slice(0, MAX_NAME) || "我的輪盤";
        if (!names.has(clean)) {
            return clean;
        }
        for (let number = 2; ; number += 1) {
            const name = `${clean.slice(0, MAX_NAME - 3)} ${number}`;
            if (!names.has(name)) {
                return name;
            }
        }
    }

    function createState() {
        return {
            wheel: PRESETS[0].id,
            custom: [],
            excluded: {},
            eliminate: false,
            sound: true,
            history: []
        };
    }

    // 讀回 localStorage 時逐欄檢查；壞掉或被手動改過的資料一律回到安全值。
    function normalize(raw) {
        const state = createState();
        if (!raw || typeof raw !== "object") {
            return state;
        }
        const ids = new Set(PRESET_IDS);
        if (Array.isArray(raw.custom)) {
            for (const entry of raw.custom) {
                if (state.custom.length >= MAX_CUSTOM || !entry || typeof entry.id !== "string" || ids.has(entry.id)) {
                    continue;
                }
                const items = [];
                const seen = new Set();
                for (const item of Array.isArray(entry.items) ? entry.items : []) {
                    const label = cleanLabel(item && item.label).slice(0, MAX_LABEL);
                    if (!label || seen.has(label) || items.length >= MAX_ITEMS) {
                        continue;
                    }
                    seen.add(label);
                    items.push({ label, weight: clampWeight(item.weight) });
                }
                if (!items.length) {
                    continue;
                }
                ids.add(entry.id);
                state.custom.push({
                    id: entry.id,
                    name: cleanLabel(entry.name).slice(0, MAX_NAME) || "我的輪盤",
                    items
                });
            }
        }
        if (typeof raw.wheel === "string" && ids.has(raw.wheel)) {
            state.wheel = raw.wheel;
        }
        if (raw.excluded && typeof raw.excluded === "object") {
            for (const [id, labels] of Object.entries(raw.excluded)) {
                if (ids.has(id) && Array.isArray(labels)) {
                    const clean = [...new Set(labels.filter((label) => typeof label === "string"))].slice(0, MAX_ITEMS);
                    if (clean.length) {
                        state.excluded[id] = clean;
                    }
                }
            }
        }
        state.eliminate = raw.eliminate === true;
        state.sound = raw.sound !== false;
        if (Array.isArray(raw.history)) {
            state.history = raw.history
                .filter((entry) => entry && typeof entry.label === "string" && typeof entry.wheel === "string")
                .slice(0, MAX_HISTORY)
                .map((entry) => ({
                    wheel: entry.wheel.slice(0, MAX_NAME + 8),
                    label: entry.label.slice(0, MAX_LABEL),
                    at: Number.isFinite(entry.at) ? entry.at : 0
                }));
        }
        return state;
    }

    function addHistory(history, entry) {
        return [entry, ...history].slice(0, MAX_HISTORY);
    }

    return {
        MAX_ITEMS,
        MAX_LABEL,
        MAX_WEIGHT,
        MAX_NAME,
        MAX_CUSTOM,
        MAX_HISTORY,
        TAU,
        PRESETS,
        parseItems,
        itemsToText,
        presetWheel,
        findWheel,
        activeItems,
        buildSlices,
        randomUnit,
        pickIndex,
        sliceAt,
        targetRotation,
        easeOut,
        colorIndexes,
        newId,
        uniqueName,
        createState,
        normalize,
        addHistory
    };
});
