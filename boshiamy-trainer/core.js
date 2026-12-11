/*
 * 嘸蝦米學習純計算：讀字碼與拆字資料、匯入 .cin 碼表、判斷打的碼對不對、依熟練度出題、統計。
 * Node 測試與瀏覽器共用；資料在 data.js 與 codes.js，畫面在 app.js。
 *
 * 熟練度紀錄（stats）的每一筆：{ seen 練過次數, wrong 答錯次數, streak 連續答對, last 最後練習時間 }。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./data.js"), require("./codes.js"));
    } else {
        root.BoshiamyCore = factory(root.BoshiamyData, root.BoshiamyCodes);
    }
})(typeof self !== "undefined" ? self : this, function (Data, CODES_TEXT) {
    "use strict";

    const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
    // 會被當成碼的按鍵：26 個字母與標點用的 , . ' [ ]
    const CODE_KEYS = /^[A-Z,.'[\]]$/;
    const MAX_CODE = 5;

    // ---------- 讀資料 ----------

    /** 「字:碼1,碼2 …」→ Map(字 → [碼…])，碼依長短排。 */
    function parseCodes(text) {
        const map = new Map();
        for (const item of String(text).trim().split(/\s+/)) {
            const at = item.indexOf(":");
            if (at < 1) continue;
            const ch = item.slice(0, at);
            const codes = item.slice(at + 1).split(",").filter(Boolean);
            map.set(ch, sortCodes(codes));
        }
        return map;
    }

    function sortCodes(codes) {
        return [...new Set(codes)].sort((a, b) => a.length - b.length || a.localeCompare(b));
    }

    /** 字根 → { key, group }。 */
    function buildRootIndex(keys) {
        const index = new Map();
        for (const key of Object.keys(keys)) {
            for (const group of Object.keys(keys[key])) {
                for (const r of keys[key][group]) index.set(r, { key, group });
            }
        }
        return index;
    }

    const ROOT_INDEX = buildRootIndex(Data.KEYS);

    /**
     * 拆字資料一行：「得 M雙撇 I丨 D日 E一 A寸」或「人 B人 +N」。
     * 回傳 { char, roots: [{ key, root, used }], fill: [字母…], code }；
     * 字根超過四個時中間的 used 為 false（截長），fill 是補碼。
     */
    function parseDecompLine(line) {
        const parts = line.trim().split(/\s+/);
        const char = parts[0];
        const roots = [];
        const fill = [];
        for (const part of parts.slice(1)) {
            if (part[0] === "+") fill.push(part.slice(1));
            else roots.push({ key: part[0], root: part.slice(1), used: true });
        }
        if (roots.length > 4) {
            roots.forEach((item, i) => { item.used = i < 3 || i === roots.length - 1; });
        }
        const code = roots.filter((item) => item.used).map((item) => item.key).join("") + fill.join("");
        return { char, roots, fill, code };
    }

    function parseDecomp(text) {
        const map = new Map();
        for (const line of String(text).split("\n")) {
            if (!line.trim()) continue;
            const item = parseDecompLine(line);
            map.set(item.char, item);
        }
        return map;
    }

    /** 「標題|內容」一行一篇。 */
    function parseTexts(text) {
        return String(text).trim().split("\n").map((line) => {
            const [title, ...rest] = line.trim().split("|");
            return { title, text: rest.join("|") };
        });
    }

    const BUILTIN = parseCodes(CODES_TEXT);
    const DECOMP = parseDecomp(Data.DECOMP);
    const TEXTS = parseTexts(Data.TEXTS);

    /** 練字根用的清單；quick 為 true 時連簡速字根一起。 */
    function rootList({ keys = null, quick = false } = {}) {
        const list = [];
        for (const key of LETTERS) {
            if (keys && keys.length && !keys.includes(key)) continue;
            for (const group of Data.GROUPS) {
                if (group.id === "quick" && !quick) continue;
                for (const r of Data.KEYS[key][group.id]) list.push({ root: r, key, group: group.id });
            }
        }
        return list;
    }

    /** 字根顯示名稱：部件用說明（「其（上半）」），一般字根原樣。 */
    function rootLabel(r) {
        return Data.PART_NAMES[r] || r;
    }

    // ---------- 匯入 .cin 碼表 ----------

    /**
     * 讀 .cin（%chardef begin … %chardef end 之間一行「碼 字」）。
     * 沒有 %chardef 的純文字也接受，每行「碼 字」或「字 碼」都可以。
     * 回傳 { entries: Map(碼 → [字…]，照檔案順序), chars 字數, name }。
     */
    function parseCin(text) {
        const lines = String(text).replace(/^﻿/, "").split(/\r?\n/);
        const hasChardef = lines.some((line) => /^%chardef\s+begin/i.test(line.trim()));
        const entries = new Map();
        const chars = new Set();
        let name = "";
        let inside = !hasChardef;
        for (const raw of lines) {
            const line = raw.trim();
            if (!line || line.startsWith("#")) continue;
            if (/^%ename\s+/i.test(line) && !name) name = line.replace(/^%ename\s+/i, "");
            if (/^%cname\s+/i.test(line)) name = line.replace(/^%cname\s+/i, "");
            if (/^%chardef\s+begin/i.test(line)) { inside = true; continue; }
            if (/^%chardef\s+end/i.test(line)) { inside = false; continue; }
            if (!inside || line.startsWith("%")) continue;
            const [a, b] = line.split(/\s+/);
            if (!a || !b) continue;
            let code = a;
            let ch = b;
            if (!isCode(a) && isCode(b)) { code = b; ch = a; }
            code = code.toUpperCase();
            if (!isCode(code) || code.length > MAX_CODE) continue;
            if (!entries.has(code)) entries.set(code, []);
            const list = entries.get(code);
            if (!list.includes(ch)) list.push(ch);
            chars.add(ch);
        }
        return { entries, chars: chars.size, name };
    }

    function isCode(text) {
        return /^[A-Za-z,.'[\]]{1,5}$/.test(text);
    }

    // ---------- 碼表：內建＋匯入 ----------

    /**
     * 合併內建字碼與匯入的碼表。imported 是 parseCin 的 entries（或 null）。
     * codesFor(字)：打完按空白鍵就直接出這個字的碼（短的在前）。
     * candidates(碼)：這個碼的候選字（第 0 個是按空白鍵出的字）。
     */
    function makeTable(imported) {
        const firstOf = new Map();
        if (imported) {
            for (const [code, list] of imported) {
                if (!list.length) continue;
                if (!firstOf.has(list[0])) firstOf.set(list[0], []);
                firstOf.get(list[0]).push(code);
            }
        }
        const reverse = new Map();
        for (const [ch, codes] of BUILTIN) {
            for (const code of codes) if (!reverse.has(code)) reverse.set(code, [ch]);
        }

        function codesFor(ch) {
            if (Data.PUNCT[ch]) return Data.PUNCT[ch].slice();
            return sortCodes([...(BUILTIN.get(ch) || []), ...(firstOf.get(ch) || [])]);
        }

        function candidates(code) {
            code = String(code).toUpperCase();
            if (imported && imported.has(code)) return imported.get(code).slice();
            for (const [ch, codes] of Object.entries(Data.PUNCT)) if (codes.includes(code)) return [ch];
            return (reverse.get(code) || []).slice();
        }

        function has(ch) {
            return codesFor(ch).length > 0;
        }

        return { codesFor, candidates, has, imported: Boolean(imported), size: imported ? imported.size : 0 };
    }

    /**
     * 判斷打的碼。select 是按的選字數字（沒按就是空白鍵，等於選第 0 個）。
     * 回傳 { ok, output 實際會出的字, short 更短的碼（打對但有更短的時候） }。
     */
    function judge(table, ch, typed, select = 0) {
        const code = String(typed).toUpperCase();
        const valid = table.codesFor(ch);
        let output = "";
        let ok = false;
        if (select === 0 && valid.includes(code)) {
            ok = true;
            output = ch;
        } else {
            const list = table.candidates(code);
            output = list[select] || "";
            ok = output === ch;
        }
        const shortest = valid[0] || "";
        const short = ok && shortest && shortest.length < code.length ? shortest : "";
        return { ok, output, short, valid };
    }

    // ---------- 拆字說明 ----------

    /** 拆字步驟給畫面用：每個字根、哪個鍵、有沒有被截掉，加上補碼的筆形。 */
    function explain(ch) {
        const item = DECOMP.get(ch);
        if (!item) return null;
        return {
            char: ch,
            code: item.code,
            roots: item.roots.map((r) => ({ ...r, label: rootLabel(r.root), group: (ROOT_INDEX.get(r.root) || {}).group || "" })),
            fill: item.fill.map((key) => ({ key, stroke: Data.LAST_STROKE[key] || "最後一筆" })),
            cut: item.roots.length > 4
        };
    }

    // ---------- 熟練度與出題 ----------

    function emptyStat() {
        return { seen: 0, wrong: 0, streak: 0, last: 0 };
    }

    /** 記一次作答，回傳新的紀錄（不改原本的物件）。 */
    function record(stat, ok, now = Date.now()) {
        const s = { ...emptyStat(), ...(stat || {}) };
        s.seen += 1;
        if (ok) s.streak += 1;
        else { s.wrong += 1; s.streak = 0; }
        s.last = now;
        return s;
    }

    /** 0 沒練過、1 還在學、2 快熟了、3 熟練。 */
    function level(stat) {
        if (!stat || !stat.seen) return 0;
        const acc = (stat.seen - stat.wrong) / stat.seen;
        if (stat.streak >= 3 && acc >= 0.8) return 3;
        if (stat.streak >= 1 && acc >= 0.6) return 2;
        return 1;
    }

    function accuracy(stat) {
        return stat && stat.seen ? (stat.seen - stat.wrong) / stat.seen : null;
    }

    /** 出題權重：沒練過、常錯、最近答錯的比較常出；熟練的少出但不會完全不出。 */
    function weight(stat) {
        if (!stat || !stat.seen) return 3;
        const lv = level(stat);
        const wrongRate = stat.wrong / stat.seen;
        return Math.max(0.3, 1 + wrongRate * 4 + (stat.streak === 0 ? 2 : 0) - lv * 0.4);
    }

    /** 依權重抽一個，avoid 是上一題（盡量不連續出同一題）。 */
    function pickWeighted(items, statOf, random = Math.random, avoid = null) {
        const pool = items.length > 1 && avoid != null ? items.filter((item) => item !== avoid) : items;
        if (!pool.length) return null;
        const weights = pool.map((item) => weight(statOf(item)));
        const total = weights.reduce((a, b) => a + b, 0);
        let roll = random() * total;
        for (let i = 0; i < pool.length; i += 1) {
            roll -= weights[i];
            if (roll < 0) return pool[i];
        }
        return pool[pool.length - 1];
    }

    // ---------- 打字實戰 ----------

    /** 每分鐘字數：只算打對的字，不到 1 秒當 1 秒。 */
    function speed(correct, ms) {
        const minutes = Math.max(ms, 1000) / 60000;
        return Math.round(correct / minutes);
    }

    /** 把文章切成要打的字：中文字、標點，其他（空白、英數）跳過。 */
    function textUnits(text, table, withPunct) {
        const units = [];
        for (const ch of Array.from(String(text))) {
            if (/\s/.test(ch)) continue;
            const isPunct = Boolean(Data.PUNCT[ch]);
            const isHan = /\p{Script=Han}/u.test(ch);
            let skip = false;
            if (isPunct) skip = !withPunct;
            else if (!isHan || !table.has(ch)) skip = true;
            units.push({ ch, skip, punct: isPunct });
        }
        return units;
    }

    // ---------- 連續練習天數 ----------

    function dayKey(date = new Date()) {
        const pad = (n) => String(n).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    /** 從今天（今天還沒練就從昨天）往回數連續有練習的天數。 */
    function dayStreak(days, today = new Date()) {
        const set = new Set(days || []);
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
        let count = 0;
        while (set.has(dayKey(d))) {
            count += 1;
            d.setDate(d.getDate() - 1);
        }
        return count;
    }

    return {
        LETTERS, ROWS, CODE_KEYS, MAX_CODE, GROUPS: Data.GROUPS, KEYS: Data.KEYS, NOTES: Data.NOTES, LESSONS: Data.LESSONS,
        PUNCT: Data.PUNCT, LAST_STROKE: Data.LAST_STROKE, BUILTIN, DECOMP, TEXTS, ROOT_INDEX,
        parseCodes, parseDecomp, parseDecompLine, parseTexts, parseCin, rootList, rootLabel, makeTable, judge, explain,
        emptyStat, record, level, accuracy, weight, pickWeighted, speed, textUnits, dayKey, dayStreak
    };
});
