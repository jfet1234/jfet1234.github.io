/*
 * 詞語接龍限時賽：純計算（詞表索引、接龍判定、同音字、限時遞減、扣命出局、死路換詞、手機輸入檢查、排名）。
 * Node 測試與瀏覽器共用；不碰 DOM 與 localStorage。
 * 詞表在 words.js（瀏覽器先載入 words.js 再載入本檔；Node 自動 require 同資料夾的 words.js），
 * 使用者的調整在 bank.js（extra 自訂加入的詞、blocked 禁用的詞；由「題庫管理」工具維護，瀏覽器也要在本檔之前載入）。
 * 也可以用 setDictionary(資料, 調整) 換成別的詞表（測試用；沒給調整就不套 bank.js）。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(root);
    } else {
        root.ChainCore = factory(root);
    }
})(typeof self !== "undefined" ? self : this, function (root) {
    "use strict";

    const MIN_PLAYERS = 1;
    const MAX_PLAYERS = 12;
    const MAX_NAME_LENGTH = 10;
    const MODES = ["word", "idiom"];
    const SECONDS_RANGE = [5, 60];
    const STEP_RANGE = [0, 10];
    const MIN_RANGE = [3, 60];
    const LIVES_RANGE = [1, 3];
    const START_MIN_CANDIDATES = 20;
    const CHAIN_VIEW = 12;
    const DEFAULT_NAMES = ["小明", "阿華", "Amy", "小芬"];

    // check 的 reason：
    // length 字數不符合模式、noLink 開頭接不上、used 這局用過、
    // notInDict 辭典沒有這個詞、notIdiom 成語模式但不是成語、notPlaying 遊戲已結束、bad 輸入不是 1～4 個中文字。
    // 只有 notInDict、notIdiom 可以由主持人按「算對」（force）強制通過；接不上、重複、字數不對不能。
    const REASONS = ["length", "noLink", "used", "notInDict", "notIdiom", "notPlaying", "bad"];
    const FORCEABLE = ["notInDict", "notIdiom"];
    // fail 的 reason：timeout 超時、wrong 接錯（主持人判定或 check 沒過）、pass 放棄。
    const FAIL_REASONS = ["timeout", "wrong", "pass"];

    const HAN_RE = /^[一-鿿]{1,4}$/;
    const TONE_RE = /[ˊˇˋ˙]/g;

    // ---------- 詞表 ----------

    let dict = null;

    // 把 words.js 的緊湊格式展開成查詢用的索引（只做一次）。
    function buildDictionary(data, bank) {
        const syllables = String(data.syllables || "").split(" ");
        const readings = new Map();
        const byReading = new Map();
        const byToneless = new Map();
        const charRe = /([一-鿿])([0-9a-z,]+)/g;
        let match;
        while ((match = charRe.exec(String(data.chars || ""))) !== null) {
            const list = match[2].split(",").filter(Boolean).map((code) => syllables[parseInt(code, 36)]);
            readings.set(match[1], list);
            for (const reading of list) {
                pushTo(byReading, reading, match[1]);
                pushTo(byToneless, toneless(reading), match[1]);
            }
        }
        const groups = new Map();
        const words = new Map();
        for (const part of String(data.words || "").split("|")) {
            if (!part) {
                continue;
            }
            const first = part[0];
            const list = [];
            for (const item of part.slice(1).split(",")) {
                const mark = item[0];
                const flagged = mark === "+" || mark === "*" || mark === "#";
                const word = first + (flagged ? item.slice(1) : item);
                const entry = { word, common: mark === "+" || mark === "#", idiom: mark === "*" || mark === "#" };
                list.push(entry);
                words.set(word, entry);
            }
            groups.set(first, list);
        }
        applyBank(words, groups, bank);
        return { readings, byReading, byToneless, groups, words, cache: new Map() };
    }

    // 套用使用者調整：blocked 的詞從詞表拿掉（當作辭典沒收），extra 的詞加進去當作常用詞（idiom 為 true 時也算成語）。
    // 先處理禁用，所以同一個詞兩邊都有時算禁用。字的讀音照舊只看 words.js，extra 裡詞表沒有讀音的字只能用同字接。
    function applyBank(words, groups, bank) {
        if (!bank) {
            return;
        }
        const blocked = new Set((Array.isArray(bank.blocked) ? bank.blocked : []).filter((word) => typeof word === "string"));
        for (const word of blocked) {
            if (words.has(word)) {
                words.delete(word);
                const list = groups.get(word[0]);
                const index = list ? list.findIndex((entry) => entry.word === word) : -1;
                if (index >= 0) {
                    list.splice(index, 1);
                }
            }
        }
        for (const item of Array.isArray(bank.extra) ? bank.extra : []) {
            const word = item && typeof item.word === "string" ? item.word : "";
            if (!/^[一-鿿]{2,4}$/.test(word) || blocked.has(word)) {
                continue;
            }
            const idiom = item.idiom === true && word.length === 4;
            const old = words.get(word);
            if (old) {
                old.common = true;
                old.idiom = old.idiom || idiom;
                continue;
            }
            const entry = { word, common: true, idiom };
            words.set(word, entry);
            if (!groups.has(word[0])) {
                groups.set(word[0], []);
            }
            groups.get(word[0]).push(entry);
        }
    }

    function pushTo(map, key, value) {
        const list = map.get(key);
        if (list) {
            if (!list.includes(value)) {
                list.push(value);
            }
        } else {
            map.set(key, [value]);
        }
    }

    function toneless(reading) {
        return reading.replace(TONE_RE, "");
    }

    function setDictionary(data, bank) {
        dict = buildDictionary(data, bank);
        return dict;
    }

    // 使用者調整（bank.js）：Node 自動 require，瀏覽器看 root.HubBanks["word-chain"]。
    function loadBank() {
        let bank = root && root.HubBanks && root.HubBanks["word-chain"];
        if (!bank && typeof require === "function") {
            bank = require("./bank.js");
        }
        if (!bank || !Array.isArray(bank.extra) || !Array.isArray(bank.blocked)) {
            throw new Error("詞語接龍限時賽：題庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
        }
        return bank;
    }

    function getDictionary() {
        if (!dict) {
            let data = root && root.WordChainWords;
            if (!data && typeof require === "function") {
                data = require("./words.js");
            }
            if (!data) {
                throw new Error("找不到詞表：請先載入 words.js");
            }
            setDictionary(data, loadBank());
        }
        return dict;
    }

    // 一個字的全部讀音（多音字全部列出）；詞表沒有的字回傳空陣列。
    function readingsOf(char) {
        return (getDictionary().readings.get(char) || []).slice();
    }

    // 查詞：回傳 { word, common, idiom }，沒有收就是 null。
    function lookup(word) {
        const entry = getDictionary().words.get(word);
        return entry ? { ...entry } : null;
    }

    // 兩個字接不接得上：same 同一個字、homophone 同音（任一讀音相同即可）、null 接不上。
    function linkBy(prev, next, settings) {
        if (prev === next) {
            return "same";
        }
        if (!settings.homophone) {
            return null;
        }
        const a = readingsOf(prev);
        const b = readingsOf(next);
        const strip = settings.toneless ? toneless : (x) => x;
        const set = new Set(a.map(strip));
        return b.some((reading) => set.has(strip(reading))) ? "homophone" : null;
    }

    // 可以拿來接 char 的開頭字：自己排第一，同音開時加上同音字（toneless 開時不管聲調）。
    function linkChars(char, settings) {
        const d = getDictionary();
        const out = [char];
        if (settings.homophone) {
            const map = settings.toneless ? d.byToneless : d.byReading;
            for (const reading of d.readings.get(char) || []) {
                for (const other of map.get(settings.toneless ? toneless(reading) : reading) || []) {
                    if (!out.includes(other)) {
                        out.push(other);
                    }
                }
            }
        }
        return out;
    }

    function fitsMode(entry, mode) {
        return mode === "idiom" ? entry.idiom && entry.word.length === 4 : entry.word.length >= 2 && entry.word.length <= 4;
    }

    // 主持人「提示」用：接在 char 後面、這局沒用過、符合模式的詞，常用詞排前面、同一個字開頭的排在同音字前面。
    // limit 省略時全部列出。
    function nextCandidates(char, used, settings, limit) {
        const d = getDictionary();
        const opts = normalize(settings);
        const usedSet = used instanceof Set ? used : new Set(Array.isArray(used) ? used : []);
        const max = Number.isInteger(limit) && limit >= 0 ? limit : Infinity;
        const common = [];
        const rest = [];
        for (const start of linkChars(char, opts)) {
            for (const entry of d.groups.get(start) || []) {
                if (fitsMode(entry, opts.mode) && !usedSet.has(entry.word)) {
                    (entry.common ? common : rest).push(entry.word);
                }
            }
            if (common.length >= max) {
                break;
            }
        }
        return common.concat(rest).slice(0, max);
    }

    // 不看「用過」時 char 後面能接幾個詞（開局挑詞用，有快取）。
    function candidateCount(char, settings) {
        const d = getDictionary();
        const key = `${char}|${settings.mode}|${settings.homophone}|${settings.toneless}`;
        if (!d.cache.has(key)) {
            d.cache.set(key, nextCandidates(char, [], settings).length);
        }
        return d.cache.get(key);
    }

    // 開局（或死路重來）的第一個詞：從常用詞隨機挑，最後一個字後面至少要能接 20 個詞。
    // 一般模式挑常用的兩字詞，成語模式挑常用成語；都找不到（理論上不會）時放寬到所有符合模式的詞。
    function pickStartWord(settings, rng, used) {
        const d = getDictionary();
        const opts = normalize(settings);
        const rand = typeof rng === "function" ? rng : Math.random;
        const usedSet = used instanceof Set ? used : new Set(Array.isArray(used) ? used : []);
        const key = `start|${opts.mode}|${opts.homophone}|${opts.toneless}`;
        if (!d.cache.has(key)) {
            const pool = [];
            for (const entry of d.words.values()) {
                const shape = opts.mode === "idiom" ? entry.idiom && entry.word.length === 4 : entry.word.length === 2;
                if (shape && entry.common && candidateCount(entry.word[entry.word.length - 1], opts) >= START_MIN_CANDIDATES) {
                    pool.push(entry.word);
                }
            }
            if (!pool.length) {
                for (const entry of d.words.values()) {
                    if (fitsMode(entry, opts.mode) && candidateCount(entry.word[entry.word.length - 1], opts) > 0) {
                        pool.push(entry.word);
                    }
                }
            }
            d.cache.set(key, pool);
        }
        // 從隨機位置往後找第一個沒用過、而且扣掉用過的詞之後還接得下去的詞。
        const pool = d.cache.get(key);
        const offset = Math.floor(rand() * pool.length);
        for (let i = 0; i < pool.length; i += 1) {
            const word = pool[(offset + i) % pool.length];
            if (usedSet.has(word)) {
                continue;
            }
            const after = new Set(usedSet).add(word);
            if (nextCandidates(word[word.length - 1], after, opts, 1).length) {
                return word;
            }
        }
        return null;
    }

    // ---------- 設定 ----------

    function cleanName(value) {
        return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH) : "";
    }

    // 玩家名單：去頭尾空白、最多 10 字；空白名字與重複名字直接拿掉，最多 12 人。
    function cleanPlayers(names) {
        const list = [];
        const seen = new Set();
        for (const raw of Array.isArray(names) ? names : []) {
            const name = cleanName(raw);
            if (!name || seen.has(name)) {
                continue;
            }
            seen.add(name);
            list.push(name);
            if (list.length >= MAX_PLAYERS) {
                break;
            }
        }
        return list;
    }

    function createSettings() {
        return {
            players: DEFAULT_NAMES.slice(),
            mode: "word",
            homophone: true,
            toneless: false,
            seconds: 15,
            step: 2,
            min: 5,
            lives: 2
        };
    }

    function inRange(value, range) {
        return Number.isInteger(value) && value >= range[0] && value <= range[1];
    }

    // localStorage 或手機傳來的設定可能不完整或被改過，逐欄檢查後才採用；
    // min 不能大於 seconds，不合時 min 改用 seconds 與預設值較小的那個。
    function normalize(raw) {
        const settings = createSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (Array.isArray(raw.players)) {
            const players = cleanPlayers(raw.players);
            if (players.length >= MIN_PLAYERS) {
                settings.players = players;
            }
        }
        if (MODES.includes(raw.mode)) {
            settings.mode = raw.mode;
        }
        if (typeof raw.homophone === "boolean") {
            settings.homophone = raw.homophone;
        }
        if (typeof raw.toneless === "boolean") {
            settings.toneless = raw.toneless;
        }
        if (inRange(raw.seconds, SECONDS_RANGE)) {
            settings.seconds = raw.seconds;
        }
        if (inRange(raw.step, STEP_RANGE)) {
            settings.step = raw.step;
        }
        if (inRange(raw.min, MIN_RANGE)) {
            settings.min = raw.min;
        }
        if (settings.min > settings.seconds) {
            settings.min = Math.min(settings.seconds, createSettings().min);
        }
        if (inRange(raw.lives, LIVES_RANGE)) {
            settings.lives = raw.lives;
        }
        return settings;
    }

    // 開始前的檢查：回傳要提醒使用者的問題，沒有問題時是空陣列。
    function validate(settings) {
        const problems = [];
        const raw = Array.isArray(settings.players) ? settings.players : [];
        const names = raw.map(cleanName);
        if (names.some((name) => !name)) {
            problems.push("玩家名字不能空白");
        }
        if (new Set(names.filter(Boolean)).size !== names.filter(Boolean).length) {
            problems.push("玩家名字不能重複");
        }
        if (raw.length < MIN_PLAYERS) {
            problems.push(`至少要 ${MIN_PLAYERS} 位玩家`);
        }
        if (raw.length > MAX_PLAYERS) {
            problems.push(`最多 ${MAX_PLAYERS} 位玩家`);
        }
        if (!MODES.includes(settings.mode)) {
            problems.push("模式只能是詞語或成語");
        }
        if (!inRange(settings.seconds, SECONDS_RANGE)) {
            problems.push(`第一輪秒數要是 ${SECONDS_RANGE[0]}～${SECONDS_RANGE[1]} 秒`);
        }
        if (!inRange(settings.step, STEP_RANGE)) {
            problems.push(`每輪減少的秒數要是 ${STEP_RANGE[0]}～${STEP_RANGE[1]} 秒`);
        }
        if (!inRange(settings.min, MIN_RANGE)) {
            problems.push(`最少秒數要是 ${MIN_RANGE[0]}～${MIN_RANGE[1]} 秒`);
        } else if (inRange(settings.seconds, SECONDS_RANGE) && settings.min > settings.seconds) {
            problems.push("最少秒數不能比第一輪秒數多");
        }
        if (!inRange(settings.lives, LIVES_RANGE)) {
            problems.push(`命要是 ${LIVES_RANGE[0]}～${LIVES_RANGE[1]} 條`);
        }
        return problems;
    }

    // 第 round 輪（從 1 開始）的限時：seconds −（round−1）× step，最少 min。
    function secondsFor(round, settings) {
        const opts = normalize(settings || createSettings());
        const n = Number.isInteger(round) && round >= 1 ? round : 1;
        return Math.max(opts.min, opts.seconds - (n - 1) * opts.step);
    }

    // ---------- 一局 ----------

    // 開新局：第一位玩家先接，系統挑第一個詞。只有 1 位玩家時是自己挑戰（看能接幾個，命沒了結束）。
    function createGame(settings, rng) {
        const opts = normalize(settings);
        const start = pickStartWord(opts, rng, []);
        return {
            settings: opts,
            players: opts.players.slice(),
            lives: opts.players.map(() => opts.lives),
            words: opts.players.map(() => 0),
            solo: opts.players.length === 1,
            turn: 0,
            round: 1,
            seconds: secondsFor(1, opts),
            chain: [{ word: start, player: -1, matchedBy: "start", forced: false }],
            used: [start],
            out: [],
            restarts: 0,
            status: "playing",
            winner: -1,
            history: [{ type: "start", word: start }]
        };
    }

    function copy(game) {
        return {
            ...game,
            settings: { ...game.settings, players: game.settings.players.slice() },
            players: game.players.slice(),
            lives: game.lives.slice(),
            words: game.words.slice(),
            chain: game.chain.map((item) => ({ ...item })),
            used: game.used.slice(),
            out: game.out.slice(),
            history: game.history.map((item) => ({ ...item }))
        };
    }

    function currentPlayer(game) {
        return game.turn;
    }

    function currentWord(game) {
        return game.chain.length ? game.chain[game.chain.length - 1].word : "";
    }

    // 下一個要接的字（目前詞語的最後一個字）。
    function requiredChar(game) {
        const word = currentWord(game);
        return word ? word[word.length - 1] : "";
    }

    function isOver(game) {
        return game.status === "over";
    }

    // 手機（或主持人代打）送來的字串：去掉空白後要是 1～4 個中文字，不合就回傳 null。
    // 也接受 { word: "…" }。1 個字的輸入照收，交給 check 回報字數不符。
    function cleanInput(raw) {
        const value = raw && typeof raw === "object" && !Array.isArray(raw) ? raw.word : raw;
        if (typeof value !== "string" || value.length > 40) {
            return null;
        }
        const text = value.replace(/[\s　]+/g, "");
        return HAN_RE.test(text) ? text : null;
    }

    // 判定一個詞能不能接：依序檢查字數、重複（這局用過就先報重複）、開頭、辭典（成語模式還要是成語）。
    // matchedBy：same 同一個字、homophone 同音字；開頭接不上時是 null。
    function check(game, word) {
        if (game.status !== "playing") {
            return { ok: false, reason: "notPlaying", matchedBy: null };
        }
        const text = cleanInput(word);
        if (!text) {
            return { ok: false, reason: "bad", matchedBy: null };
        }
        const mode = game.settings.mode;
        if (mode === "idiom" ? text.length !== 4 : text.length < 2) {
            return { ok: false, reason: "length", matchedBy: null, word: text };
        }
        const matchedBy = linkBy(requiredChar(game), text[0], game.settings);
        if (game.used.includes(text)) {
            return { ok: false, reason: "used", matchedBy, word: text };
        }
        if (!matchedBy) {
            return { ok: false, reason: "noLink", matchedBy: null, word: text };
        }
        const entry = getDictionary().words.get(text);
        if (!entry) {
            return { ok: false, reason: "notInDict", matchedBy, word: text };
        }
        if (mode === "idiom" && !entry.idiom) {
            return { ok: false, reason: "notIdiom", matchedBy, word: text };
        }
        return { ok: true, reason: "", matchedBy, word: text };
    }

    // 下一位還有命的玩家；繞回開頭（或單人模式）算新的一輪。
    function advance(next) {
        const count = next.players.length;
        let index = next.turn;
        for (let i = 0; i < count; i += 1) {
            index = (index + 1) % count;
            if (next.lives[index] > 0) {
                break;
            }
        }
        if (index <= next.turn) {
            next.round += 1;
            next.seconds = secondsFor(next.round, next.settings);
        }
        next.turn = index;
        return next;
    }

    // 換一個詞重新開始（死路或主持人手動），不扣任何人的命、不換人。
    function restart(game, rng, deadChar) {
        if (game.status !== "playing") {
            return game;
        }
        const next = copy(game);
        const word = pickStartWord(next.settings, rng, next.used);
        if (!word) {
            // 詞表裡已經找不到能接下去的新詞（正式詞表實際上不會發生）：維持原狀，由主持人結束這局。
            return next;
        }
        next.chain.push({ word, player: -1, matchedBy: "start", forced: false });
        next.used.push(word);
        next.restarts += 1;
        next.history.push({ type: "restart", word, deadChar: deadChar || requiredChar(game), player: next.turn });
        return next;
    }

    function isDeadEnd(game) {
        return nextCandidates(requiredChar(game), game.used, game.settings, 1).length === 0;
    }

    // 接受一個詞：check 通過，或 force 且原因是 notInDict／notIdiom（主持人按「算對」）。
    // 不能接受時回傳原本的 game（不扣命；要扣命請呼叫 fail）。
    // 接受後換下一位；如果新的字完全接不下去（詞表裡沒有任何沒用過的詞），
    // 下一位玩家不扣命，系統換一個詞重新開始（options.rng 給亂數）。
    function accept(game, word, options) {
        const opts = options || {};
        const result = check(game, word);
        const forced = !result.ok && Boolean(opts.force) && FORCEABLE.includes(result.reason);
        if (!result.ok && !forced) {
            return game;
        }
        let next = copy(game);
        const player = next.turn;
        next.chain.push({ word: result.word, player, matchedBy: result.matchedBy, forced });
        next.used.push(result.word);
        next.words[player] += 1;
        next.history.push({ type: "accept", player, word: result.word, matchedBy: result.matchedBy, forced });
        next = advance(next);
        if (isDeadEnd(next)) {
            next = restart(next, opts.rng, requiredChar(next));
        }
        return next;
    }

    // 超時或接錯：輪到的人扣一條命，命沒了出局；然後換下一位繼續接同一個詞。
    // 多人時剩一人就結束（他贏）；單人挑戰命沒了就結束。
    function fail(game, reason) {
        if (game.status !== "playing") {
            return game;
        }
        const next = copy(game);
        const player = next.turn;
        const why = FAIL_REASONS.includes(reason) ? reason : "wrong";
        next.lives[player] = Math.max(0, next.lives[player] - 1);
        const eliminated = next.lives[player] === 0;
        if (eliminated) {
            next.out.push(player);
        }
        next.history.push({ type: "fail", player, reason: why, eliminated });
        const alive = next.lives.map((lives, index) => (lives > 0 ? index : -1)).filter((index) => index >= 0);
        if (next.solo ? alive.length === 0 : alive.length <= 1) {
            next.status = "over";
            next.winner = next.solo ? -1 : alive.length === 1 ? alive[0] : -1;
            return next;
        }
        return advance(next);
    }

    // 排名：多人時贏家第一，其他人越晚出局越前面；同時還在場（結算前）的依命、接的詞數排。
    function standings(game) {
        const outRank = new Map(game.out.map((player, index) => [player, index]));
        const list = game.players.map((name, player) => ({
            player,
            name,
            words: game.words[player],
            lives: game.lives[player],
            out: outRank.has(player),
            winner: player === game.winner
        }));
        list.sort((a, b) => {
            if (a.out !== b.out) {
                return a.out ? 1 : -1;
            }
            if (a.out) {
                return outRank.get(b.player) - outRank.get(a.player);
            }
            return b.lives - a.lives || b.words - a.words || a.player - b.player;
        });
        let rank = 0;
        list.forEach((item, index) => {
            const prev = list[index - 1];
            const tie = prev && !item.out && !prev.out && prev.lives === item.lives && prev.words === item.words;
            rank = tie ? rank : index + 1;
            item.rank = rank;
        });
        return list;
    }

    // 所有手機都看得到的狀態（接龍沒有祕密；提示詞只給主持人，不放這裡）。
    function publicView(game) {
        const char = requiredChar(game);
        const view = {
            status: game.status,
            mode: game.settings.mode,
            homophone: game.settings.homophone,
            toneless: game.settings.toneless,
            players: game.players.slice(),
            lives: game.lives.slice(),
            words: game.words.slice(),
            solo: game.solo,
            turn: game.turn,
            name: game.players[game.turn],
            round: game.round,
            seconds: game.seconds,
            word: currentWord(game),
            char,
            readings: char ? readingsOf(char) : [],
            chain: game.chain.slice(-CHAIN_VIEW).map((item) => ({ ...item })),
            total: game.used.length,
            last: game.history.length ? { ...game.history[game.history.length - 1] } : null,
            winner: game.winner
        };
        if (game.status === "over") {
            view.standings = standings(game);
        }
        return view;
    }

    // 某個座位的私密資料：只有自己是不是輪到、剩幾條命。
    function privateFor(game, seat) {
        if (!Number.isInteger(seat) || seat < 0 || seat >= game.players.length) {
            return null;
        }
        return {
            seat,
            name: game.players[seat],
            myTurn: game.status === "playing" && game.turn === seat,
            lives: game.lives[seat],
            out: game.lives[seat] === 0
        };
    }

    function privateAll(game) {
        const result = {};
        game.players.forEach((_, seat) => {
            result[String(seat)] = privateFor(game, seat);
        });
        return result;
    }

    return {
        MIN_PLAYERS,
        MAX_PLAYERS,
        MAX_NAME_LENGTH,
        MODES,
        SECONDS_RANGE,
        STEP_RANGE,
        MIN_RANGE,
        LIVES_RANGE,
        START_MIN_CANDIDATES,
        REASONS,
        FORCEABLE,
        FAIL_REASONS,
        setDictionary,
        readingsOf,
        lookup,
        linkBy,
        nextCandidates,
        pickStartWord,
        cleanName,
        cleanPlayers,
        createSettings,
        normalize,
        validate,
        secondsFor,
        createGame,
        currentPlayer,
        currentWord,
        requiredChar,
        isOver,
        cleanInput,
        check,
        accept,
        fail,
        restart,
        isDeadEnd,
        standings,
        publicView,
        privateFor,
        privateAll
    };
});
