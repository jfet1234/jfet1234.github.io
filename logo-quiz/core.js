/*
 * 猜 Logo：純計算（組題、出題方式、四選一選項、打字比對、計分、輪流、結算、保存資料檢查）。
 * 題庫在 data.js（scripts/build_data.py 產生）；使用者的修改與停用在 bank.js（由「題庫管理」工具維護），用 applyBank 套上去。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.LogoQuizCore = factory((root.HubBanks || {})["logo-quiz"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 格式見 tools/party-banks/schemas.js；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.edits) || !Array.isArray(bank.disabled)) {
        throw new Error("猜 Logo：題庫調整檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }
    const BANK = bank;

    // data.js 的題目套上 bank.js：edits 只改有寫的欄位（中文名 zh、別名 alias、難度 lv），disabled 的題目拿掉。
    // 回傳新的陣列；有改的題目是新的物件，沒改的沿用原本的（data.js 的內容不變）。
    function applyBank(items, adjust) {
        const source = adjust || BANK;
        const off = new Set(source.disabled || []);
        const edits = new Map((source.edits || []).map((edit) => [edit.id, edit]));
        return (items || []).filter((item) => !off.has(item.id)).map((item) => {
            const edit = edits.get(item.id);
            if (!edit) {
                return item;
            }
            const result = Object.assign({}, item);
            for (const key of ["zh", "alias", "lv"]) {
                if (edit[key] !== undefined) {
                    result[key] = Array.isArray(edit[key]) ? edit[key].slice() : edit[key];
                }
            }
            return result;
        });
    }

    const CATEGORIES = [
        { id: "car", name: "汽車", stamp: "汽車" },
        { id: "lux", name: "名牌精品", stamp: "精品" },
        { id: "flag", name: "國旗", stamp: "國旗" },
        { id: "tech", name: "科技／3C", stamp: "3C" },
        { id: "app", name: "App", stamp: "App" },
        { id: "food", name: "速食・飲料", stamp: "速食" },
        { id: "sport", name: "運動品牌", stamp: "運動" },
        { id: "tw", name: "台灣日常", stamp: "台灣" },
        { id: "shop", name: "百貨購物", stamp: "購物" },
        { id: "media", name: "電視台", stamp: "電視" },
        { id: "drink", name: "手搖飲", stamp: "手搖" },
        { id: "nba", name: "NBA", stamp: "NBA" },
        { id: "baseball", name: "棒球", stamp: "棒球" },
        { id: "air", name: "航空公司", stamp: "航空" }
    ];
    const MODES = [
        { id: "direct", name: "直接看" },
        { id: "blur", name: "模糊漸清" },
        { id: "zoom", name: "局部放大" },
        { id: "silhouette", name: "剪影" }
    ];
    const MIX = { id: "mix", name: "隨機混合" };
    const ANSWERS = [
        { id: "choice", name: "四選一" },
        { id: "type", name: "打字" },
        { id: "host", name: "主持人公布" }
    ];
    const PLAYER_MODES = [
        { id: "solo", name: "單人" },
        { id: "family", name: "家人輪流" },
        { id: "teams", name: "分隊搶答" }
    ];
    const LEVELS = [
        { id: 1, name: "簡單" },
        { id: 2, name: "普通" },
        { id: 3, name: "困難" }
    ];
    const COUNTS = [5, 10, 15, 20, 30];
    const SECONDS = [10, 15, 20, 25, 30];
    const HINT_COST = 3;
    const BASE_POINTS = 10;
    const MAX_PLAYERS = 6;
    const RECENT_LIMIT = 400;
    // 四選一的錯誤選項從最像的前幾名裡抽。
    const OPTION_POOL = 8;
    const DEFAULT_NAMES = {
        solo: ["我"],
        family: ["小安", "媽媽"],
        teams: ["紅隊", "藍隊", "綠隊"]
    };
    // 幾乎一模一樣的國旗：不會同時出現在四個選項裡。
    const TWINS = [["flag-id", "flag-mc"], ["flag-ro", "flag-td"]];

    const DEFAULTS = {
        cats: ["flag", "car", "food"],
        mode: "mix",
        answer: "choice",
        players: "family",
        names: { solo: DEFAULT_NAMES.solo.slice(), family: DEFAULT_NAMES.family.slice(), teams: DEFAULT_NAMES.teams.slice() },
        count: 10,
        seconds: 20,
        level: 2,
        big: false,
        textZoom: false,
        phone: false,
        sound: true,
        recent: [],
        best: {}
    };

    function modeName(id) {
        const mode = MODES.find((item) => item.id === id) || (id === MIX.id ? MIX : null);
        return mode ? mode.name : "";
    }

    function categoryOf(id) {
        return CATEGORIES.find((item) => item.id === id) || null;
    }

    // ---------- 亂數 ----------

    // 測試可傳入固定種子；正式遊玩用 Math.random。
    function seeded(seed) {
        let state = seed >>> 0 || 1;
        return function () {
            state = (state + 0x6d2b79f5) >>> 0;
            let t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffle(list, rng) {
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rng() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // ---------- 題庫篩選 ----------

    // 簡單只出最常見的；普通出常見＋一般；困難以一般、冷門為主，不夠才補常見。
    function poolFor(items, cats, level) {
        const inCats = items.filter((item) => cats.includes(item.cat));
        if (level === 1) {
            return inCats.filter((item) => item.lv === 1);
        }
        if (level === 2) {
            return inCats.filter((item) => item.lv <= 2);
        }
        return inCats;
    }

    function levelWeight(item, level) {
        if (level !== 3) {
            return 1;
        }
        return item.lv === 1 ? 0.35 : 1;
    }

    // 依權重抽 n 個不重複的項目。
    function weightedPick(list, n, weight, rng) {
        const bag = list.map((item) => ({ item, key: Math.pow(rng(), 1 / Math.max(weight(item), 0.0001)) }));
        bag.sort((a, b) => b.key - a.key);
        return bag.slice(0, n).map((entry) => entry.item);
    }

    // 有品牌文字的 Logo 直接看或看剪影就等於認字；打開「文字 Logo 改局部放大」（textZoom）時改用局部放大。
    // 回傳 { mode, swapped }，swapped 表示被換掉了，畫面上要說明。
    function questionMode(item, chosen, rng, textZoom) {
        let mode = chosen;
        if (chosen === MIX.id) {
            mode = MODES[Math.floor(rng() * MODES.length)].id;
        }
        if (textZoom && item.text && (mode === "direct" || mode === "silhouette")) {
            return { mode: "zoom", swapped: true };
        }
        return { mode, swapped: false };
    }

    // ---------- 四選一 ----------

    function isTwin(a, b) {
        return TWINS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
    }

    function overlap(a, b) {
        if (!a || !b || !a.length || !b.length) {
            return 0;
        }
        const shared = a.filter((value) => b.includes(value)).length;
        return shared / Math.max(a.length, b.length);
    }

    // 錯誤選項從同主題挑「長得像」的：國旗看顏色與洲別，品牌看國家與知名度。
    function similarity(answer, other) {
        let score = 1;
        if (answer.cat === "flag") {
            score += overlap(answer.colors, other.colors) * 6;
            if (answer.cont && answer.cont === other.cont) {
                score += 1.5;
            }
        } else if (answer.country && answer.country === other.country) {
            score += 2;
        }
        if (Math.abs((answer.lv || 2) - (other.lv || 2)) <= 1) {
            score += 0.5;
        }
        return score;
    }

    // 先挑最像的前幾名（加一點隨機，同樣像的不會每次都一樣），再從裡面抽三個。
    function makeOptions(answer, items, rng) {
        const sameCat = items.filter((item) => item.cat === answer.cat && item.id !== answer.id && !isTwin(item.id, answer.id) && item.zh !== answer.zh);
        const ranked = sameCat
            .map((item) => ({ item, key: similarity(answer, item) + rng() * 0.8 }))
            .sort((a, b) => b.key - a.key)
            .slice(0, OPTION_POOL)
            .map((entry) => entry.item);
        const picked = [];
        for (const item of shuffle(ranked, rng)) {
            if (picked.length === 3) {
                break;
            }
            if (picked.some((chosen) => isTwin(chosen.id, item.id))) {
                continue;
            }
            picked.push(item);
        }
        return shuffle([answer].concat(picked), rng).map((item) => item.id);
    }

    // ---------- 組一局 ----------

    // 每個勾選的主題平均分配題數（國旗兩百多題，不平均的話會蓋過其他主題）；
    // 主題內先挑沒出過的（recent），不夠才拿出過的補；某個主題不夠時由其他主題補。
    function buildDeck(items, settings, rng) {
        const random = rng || Math.random;
        const pool = poolFor(items, settings.cats, settings.level);
        const recent = new Set(settings.recent || []);
        const weight = (item) => levelWeight(item, settings.level);
        const cats = shuffle(settings.cats.filter((cat) => pool.some((item) => item.cat === cat)), random);
        const ranked = {};
        cats.forEach((cat) => {
            const inCat = pool.filter((item) => item.cat === cat);
            const fresh = inCat.filter((item) => !recent.has(item.id));
            const used = inCat.filter((item) => recent.has(item.id));
            ranked[cat] = weightedPick(fresh, fresh.length, weight, random).concat(weightedPick(used, used.length, weight, random));
        });
        const quota = {};
        cats.forEach((cat, i) => {
            quota[cat] = Math.floor(settings.count / cats.length) + (i < settings.count % cats.length ? 1 : 0);
        });
        let chosen = [];
        cats.forEach((cat) => {
            chosen = chosen.concat(ranked[cat].splice(0, quota[cat]));
        });
        // 有主題不夠時，從其他主題剩下的（先沒出過的）補。
        if (chosen.length < settings.count) {
            const rest = cats.flatMap((cat) => ranked[cat]);
            const fresh = rest.filter((item) => !recent.has(item.id));
            const used = rest.filter((item) => recent.has(item.id));
            chosen = chosen.concat(weightedPick(fresh, settings.count - chosen.length, weight, random));
            if (chosen.length < settings.count) {
                chosen = chosen.concat(weightedPick(used, settings.count - chosen.length, weight, random));
            }
        }
        chosen = spreadCategories(shuffle(chosen, random));
        return chosen.map((item) => {
            const picked = questionMode(item, settings.mode, random, settings.textZoom);
            return {
                id: item.id,
                mode: picked.mode,
                swapped: picked.swapped,
                options: settings.answer === "choice" ? makeOptions(item, items, random) : [],
                focus: [0.2 + random() * 0.6, 0.2 + random() * 0.6]
            };
        });
    }

    // 盡量不要連續兩題同一個主題。
    function spreadCategories(list) {
        const result = [];
        const rest = list.slice();
        while (rest.length) {
            const last = result.length ? result[result.length - 1].cat : null;
            const index = rest.findIndex((item) => item.cat !== last);
            result.push(rest.splice(index === -1 ? 0 : index, 1)[0]);
        }
        return result;
    }

    function deckSize(items, settings) {
        return poolFor(items, settings.cats, settings.level).length;
    }

    // ---------- 打字比對 ----------

    function normalize(text) {
        return String(text || "")
            .normalize("NFKD")
            .replace(/[̀-ͯ]/g, "")
            .toLowerCase()
            .replace(/臺/g, "台")
            .replace(/[\s\-_.,'’'!·・。、，／/&+()（）「」:：°]/g, "")
            .replace(/and/g, "");
    }

    function editDistance(a, b) {
        const row = Array.from({ length: b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i += 1) {
            let prev = row[0];
            row[0] = i;
            for (let j = 1; j <= b.length; j += 1) {
                const keep = row[j];
                row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                prev = keep;
            }
        }
        return row[b.length];
    }

    function names(item) {
        return [item.zh, item.en].concat(item.alias || []).filter(Boolean);
    }

    // 中文名、英文名、別名都算對；英文五個字以上容許打錯一個字母。
    function isCorrect(item, input) {
        const guess = normalize(input);
        if (!guess) {
            return false;
        }
        return names(item).some((name) => {
            const target = normalize(name);
            if (!target) {
                return false;
            }
            if (guess === target) {
                return true;
            }
            const latin = /^[a-z0-9]+$/.test(target);
            return latin && target.length >= 5 && editDistance(guess, target) <= 1;
        });
    }

    function hintFirst(item) {
        return Array.from(item.zh)[0] || "";
    }

    function hintLength(item) {
        return Array.from(item.zh.replace(/\s/g, "")).length;
    }

    // ---------- 計分與輪流 ----------

    function points(remaining, hints) {
        const raw = BASE_POINTS + Math.max(0, Math.floor(remaining)) - HINT_COST * (hints || 0);
        return Math.max(1, raw);
    }

    // 輪流作答（四選一、打字）：第 n 題輪到第 n 位；主持人公布時大家搶答，沒有輪到誰。
    function turnOf(index, playerCount, answer) {
        if (answer === "host" || playerCount <= 1) {
            return answer === "host" ? -1 : 0;
        }
        return index % playerCount;
    }

    // 某位玩家在一題拿到的結果：一般一題只有一人作答（entry.player）；手機同時作答時每個人各一筆（entry.results）。
    function resultOf(entry, index) {
        if (Array.isArray(entry.results)) {
            return entry.results.find((result) => result.player === index) || null;
        }
        return entry.player === index ? entry : null;
    }

    function totals(players, log) {
        return players.map((name, index) => log.reduce((sum, entry) => {
            const result = resultOf(entry, index);
            return sum + (result ? result.points || 0 : 0);
        }, 0));
    }

    // ---------- 手機同時作答 ----------

    // 手機打字送來的是累積狀態 { n: 第幾次送出, text, hints: ["first"|"length"], skip }，
    // 主畫面中間漏收一次也不會少算提示。record 是主畫面替這個座位記的：
    // { n, tries, hints: [...], last, status: "typing"｜"right"｜"skip" }，回傳新的 record（不改原本的）。
    function applyTyped(item, record, value) {
        const prev = record || { n: 0, tries: 0, hints: [], last: "", status: "typing" };
        if (prev.status !== "typing" || !value || typeof value !== "object") {
            return prev;
        }
        const next = { ...prev, hints: prev.hints.slice() };
        (Array.isArray(value.hints) ? value.hints : []).forEach((kind) => {
            if ((kind === "first" || kind === "length") && !next.hints.includes(kind)) {
                next.hints.push(kind);
            }
        });
        const n = Number.isInteger(value.n) ? value.n : 0;
        if (n > prev.n) {
            next.n = n;
            const text = String(value.text || "").trim().slice(0, 40);
            if (text) {
                next.tries += 1;
                next.last = text;
                if (isCorrect(item, text)) {
                    next.status = "right";
                }
            }
        }
        if (value.skip === true && next.status === "typing") {
            next.status = "skip";
        }
        return next;
    }

    // 手機選項：value 是 0～3。
    function pickIndex(value, count) {
        const n = Number(value);
        return Number.isInteger(n) && n >= 0 && n < count ? n : -1;
    }

    // 搶答順序：inputs 是聚會手機服務的 { "座位": { qid, value, at } }，照送到的時間排，只算這一題。
    function buzzOrder(inputs, qid, seatCount) {
        return Object.entries(inputs || {})
            .map(([key, item]) => ({ seat: Number(key), at: item && Number(item.at), qid: item && item.qid }))
            .filter((item) => item.qid === qid && Number.isInteger(item.seat) && item.seat >= 0 && item.seat < seatCount && Number.isFinite(item.at))
            .sort((a, b) => a.at - b.at || a.seat - b.seat)
            .map((item) => item.seat);
    }

    // 名次：同分同名次。
    function ranking(players, log) {
        const scores = totals(players, log);
        const order = players.map((name, index) => ({ name, index, score: scores[index] })).sort((a, b) => b.score - a.score || a.index - b.index);
        order.forEach((entry, i) => {
            entry.rank = i > 0 && order[i - 1].score === entry.score ? order[i - 1].rank : i + 1;
        });
        return order;
    }

    // 每位玩家這局答對了哪些主題（護照印章）。
    function stamps(playerIndex, log, byId) {
        const seen = [];
        log.forEach((entry) => {
            const item = byId[entry.id];
            const result = resultOf(entry, playerIndex);
            if (result && result.correct && item && !seen.includes(item.cat)) {
                seen.push(item.cat);
            }
        });
        return seen;
    }

    // ---------- 保存資料 ----------

    function cleanNames(list, fallback) {
        if (!Array.isArray(list)) {
            return fallback.slice();
        }
        const cleaned = list.map((name) => String(name || "").trim().slice(0, 12)).filter(Boolean).slice(0, MAX_PLAYERS);
        return cleaned.length ? cleaned : fallback.slice();
    }

    function pickFrom(value, list, fallback) {
        return list.includes(value) ? value : fallback;
    }

    function sanitize(raw) {
        const data = raw && typeof raw === "object" ? raw : {};
        const catIds = CATEGORIES.map((item) => item.id);
        const cats = Array.isArray(data.cats) ? data.cats.filter((id, i, list) => catIds.includes(id) && list.indexOf(id) === i) : [];
        const names = data.names && typeof data.names === "object" ? data.names : {};
        const best = {};
        if (data.best && typeof data.best === "object") {
            Object.keys(data.best).forEach((key) => {
                const value = Number(data.best[key]);
                if (/^\d+$/.test(key) && Number.isFinite(value) && value >= 0) {
                    best[key] = Math.round(value);
                }
            });
        }
        return {
            cats: cats.length ? cats : DEFAULTS.cats.slice(),
            mode: pickFrom(data.mode, MODES.map((item) => item.id).concat(MIX.id), DEFAULTS.mode),
            answer: pickFrom(data.answer, ANSWERS.map((item) => item.id), DEFAULTS.answer),
            players: pickFrom(data.players, PLAYER_MODES.map((item) => item.id), DEFAULTS.players),
            names: {
                solo: cleanNames(names.solo, DEFAULT_NAMES.solo).slice(0, 1),
                family: cleanNames(names.family, DEFAULT_NAMES.family),
                teams: cleanNames(names.teams, DEFAULT_NAMES.teams)
            },
            count: pickFrom(Number(data.count), COUNTS, DEFAULTS.count),
            seconds: pickFrom(Number(data.seconds), SECONDS, DEFAULTS.seconds),
            level: pickFrom(Number(data.level), [1, 2, 3], DEFAULTS.level),
            big: data.big === true,
            textZoom: data.textZoom === true,
            phone: data.phone === true,
            sound: data.sound !== false,
            recent: Array.isArray(data.recent) ? data.recent.filter((id) => typeof id === "string").slice(-RECENT_LIMIT) : [],
            best
        };
    }

    function remember(recent, ids) {
        const kept = (recent || []).filter((id) => !ids.includes(id));
        return kept.concat(ids).slice(-RECENT_LIMIT);
    }

    return {
        BANK,
        applyBank,
        CATEGORIES,
        MODES,
        MIX,
        ANSWERS,
        PLAYER_MODES,
        LEVELS,
        COUNTS,
        SECONDS,
        HINT_COST,
        BASE_POINTS,
        MAX_PLAYERS,
        DEFAULT_NAMES,
        DEFAULTS,
        TWINS,
        modeName,
        categoryOf,
        seeded,
        shuffle,
        poolFor,
        deckSize,
        buildDeck,
        questionMode,
        makeOptions,
        similarity,
        normalize,
        isCorrect,
        hintFirst,
        hintLength,
        points,
        turnOf,
        resultOf,
        totals,
        applyTyped,
        pickIndex,
        buzzOrder,
        ranking,
        stamps,
        sanitize,
        remember
    };
});
