// 滑塊拼圖的純計算（SlideCore）：Node 與瀏覽器共用，不碰 DOM。
// 盤面用一維陣列表示，長度 n×n，方塊 1～n²−1，0 是空格；排好是 [1, 2, …, n²−1, 0]。
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.SlideCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const SIZES = [3, 4, 5, 6];
    const MODES = ["solo", "photo", "daily", "battle"];
    const PHOTOS = ["tea", "lighthouse", "nightmarket", "custom"];
    const MAX_GAMES = 300;
    const DIRS = {
        // 方塊往哪個方向動：方塊在空格的哪一邊（列差、行差）
        up: [1, 0],
        down: [-1, 0],
        left: [0, 1],
        right: [0, -1]
    };
    const DIR_WORDS = { up: "往上", down: "往下", left: "往左", right: "往右" };

    function goal(n) {
        const board = [];
        for (let i = 1; i < n * n; i += 1) board.push(i);
        board.push(0);
        return board;
    }

    function sizeOf(board) {
        return Math.round(Math.sqrt(board.length));
    }

    function isSolved(board) {
        for (let i = 0; i < board.length - 1; i += 1) {
            if (board[i] !== i + 1) return false;
        }
        return board[board.length - 1] === 0;
    }

    function inversions(board) {
        const tiles = board.filter(Boolean);
        let count = 0;
        for (let i = 0; i < tiles.length; i += 1) {
            for (let j = i + 1; j < tiles.length; j += 1) {
                if (tiles[i] > tiles[j]) count += 1;
            }
        }
        return count;
    }

    // 奇數邊長：逆序數要是偶數。偶數邊長：逆序數＋空格從下面數第幾列（1 起算）要是奇數。
    function isSolvable(board) {
        const n = sizeOf(board);
        const inv = inversions(board);
        if (n % 2 === 1) return inv % 2 === 0;
        const rowFromBottom = n - Math.floor(board.indexOf(0) / n);
        return (inv + rowFromBottom) % 2 === 1;
    }

    function correctCount(board) {
        let count = 0;
        for (let i = 0; i < board.length; i += 1) {
            if (board[i] && board[i] === i + 1) count += 1;
        }
        return count;
    }

    // 隨機排列後檢查奇偶性；解不開就交換兩個方塊（一定換得回來），剛好排好就重洗。
    function shuffle(n, random) {
        const rand = random || Math.random;
        for (;;) {
            const board = goal(n);
            for (let i = board.length - 1; i > 0; i -= 1) {
                const j = Math.floor(rand() * (i + 1));
                [board[i], board[j]] = [board[j], board[i]];
            }
            if (!isSolvable(board)) {
                const a = board.findIndex((v) => v !== 0);
                const b = board.findIndex((v, i) => v !== 0 && i !== a);
                [board[a], board[b]] = [board[b], board[a]];
            }
            if (!isSolved(board) && correctCount(board) < board.length - 4) return board;
        }
    }

    function hashString(text) {
        let h = 2166136261;
        for (let i = 0; i < text.length; i += 1) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    // mulberry32：固定種子的亂數，每日一題大家拿到同一盤。
    function seeded(seed) {
        let a = typeof seed === "number" ? seed >>> 0 : hashString(String(seed));
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function dailyBoard(dateKey) {
        return shuffle(4, seeded(`slide-puzzle-daily-${dateKey}`));
    }

    // 點某一格：和空格同一列或同一行就把中間的方塊一起推過去。回傳新盤面與推動的方塊。
    function slide(board, index) {
        const n = sizeOf(board);
        const blank = board.indexOf(0);
        if (index === blank || index < 0 || index >= board.length) return null;
        const [br, bc] = [Math.floor(blank / n), blank % n];
        const [tr, tc] = [Math.floor(index / n), index % n];
        if (br !== tr && bc !== tc) return null;
        const step = br === tr ? (tc > bc ? 1 : -1) : (tr > br ? n : -n);
        const next = board.slice();
        const moved = [];
        let hole = blank;
        while (hole !== index) {
            const from = hole + step;
            next[hole] = next[from];
            moved.push(next[hole]);
            next[from] = 0;
            hole = from;
        }
        return { board: next, moved, count: moved.length };
    }

    // 方塊往 dir 方向推一格（方向鍵、手機滑動用）。
    function tileForDir(board, dir) {
        const n = sizeOf(board);
        const blank = board.indexOf(0);
        const d = DIRS[dir];
        if (!d) return -1;
        const r = Math.floor(blank / n) + d[0];
        const c = (blank % n) + d[1];
        if (r < 0 || r >= n || c < 0 || c >= n) return -1;
        return r * n + c;
    }

    function moveDir(board, dir) {
        const index = tileForDir(board, dir);
        return index < 0 ? null : slide(board, index);
    }

    // 方塊在 index，推進空格是哪個方向。
    function dirOf(board, index) {
        const n = sizeOf(board);
        const blank = board.indexOf(0);
        if (index === blank + n) return "up";
        if (index === blank - n) return "down";
        if (index === blank + 1 && index % n !== 0) return "left";
        if (index === blank - 1 && blank % n !== 0) return "right";
        return null;
    }

    // ---------- 人類解法：先排第一列、再排左邊一行，縮小後重複，最後 2×2 轉圈 ----------

    function valueAt(n, row, col) {
        return row * n + col + 1;
    }

    // 依解法順序列出每一個小目標：單一方塊、或一起放的兩個方塊（列尾、行尾），最後是 2×2 的三個方塊。
    function plan(n) {
        const goals = [];
        for (let k = 0; n - k > 2; k += 1) {
            for (let col = k; col <= n - 3; col += 1) {
                goals.push({ kind: "row", k, tiles: [valueAt(n, k, col)] });
            }
            goals.push({ kind: "row", k, tiles: [valueAt(n, k, n - 2), valueAt(n, k, n - 1)] });
            for (let row = k + 1; row <= n - 3; row += 1) {
                goals.push({ kind: "col", k, tiles: [valueAt(n, row, k)] });
            }
            goals.push({ kind: "col", k, tiles: [valueAt(n, n - 2, k), valueAt(n, n - 1, k)] });
        }
        goals.push({ kind: "final", k: n - 2, tiles: [valueAt(n, n - 2, n - 2), valueAt(n, n - 2, n - 1), valueAt(n, n - 1, n - 2)] });
        return goals;
    }

    function goalDone(board, item) {
        return item.tiles.every((v) => board[v - 1] === v);
    }

    // 現在做到第幾個小目標（前面的都要完成才算）。全部完成回傳 -1。
    function currentGoal(board, goals) {
        for (let i = 0; i < goals.length; i += 1) {
            if (!goalDone(board, goals[i])) return i;
        }
        return -1;
    }

    // 目前在解法的哪一步，給技巧面板顯示。
    function stage(board) {
        const n = sizeOf(board);
        if (isSolved(board)) return { step: 5, text: "全部完成！", tiles: [] };
        const goals = plan(n);
        const at = currentGoal(board, goals);
        const item = goals[at];
        const sameGroup = goals.filter((g) => g.kind === item.kind && g.k === item.k);
        const tiles = [].concat(...sameGroup.map((g) => g.tiles));
        const list = tiles.join("、");
        if (item.kind === "final") {
            return { step: 4, text: `第 4 步：最後 2×2 轉圈收尾（${list}）`, tiles };
        }
        if (item.k === 0 && item.kind === "row") {
            return { step: 1, text: `第 1 步：排好第一列（${list}）`, tiles };
        }
        if (item.k === 0) {
            return { step: 2, text: `第 2 步：排好左邊一行（${list}）`, tiles };
        }
        const m = n - item.k;
        const what = item.kind === "row" ? "上面一列" : "左邊一行";
        return { step: 3, text: `第 3 步：縮小成 ${m}×${m}，排好${what}（${list}）`, tiles };
    }

    function neighbors(n, index) {
        const r = Math.floor(index / n);
        const c = index % n;
        const out = [];
        if (r > 0) out.push(index - n);
        if (r < n - 1) out.push(index + n);
        if (c > 0) out.push(index - 1);
        if (c < n - 1) out.push(index + 1);
        return out;
    }

    // 在沒鎖住的格子裡做廣度搜尋：只追蹤空格與這一步要放的方塊，其他方塊都一樣。
    // 回傳空格依序要移去的格子（等於依序要推的方塊位置）。
    function searchGoal(board, item, locked) {
        const n = sizeOf(board);
        const size = board.length;
        const tiles = item.tiles;
        const targets = tiles.map((v) => v - 1);
        const free = (i) => !locked.has(i);
        const start = [board.indexOf(0)].concat(tiles.map((v) => board.indexOf(v)));
        const key = (s) => s.reduce((acc, v) => acc * size + v, 0);
        const done = (s) => targets.every((t, i) => s[i + 1] === t);
        if (done(start)) return [];
        const seen = new Map([[key(start), null]]);
        let frontier = [start];
        while (frontier.length) {
            const nextFrontier = [];
            for (const state of frontier) {
                const blank = state[0];
                for (const cell of neighbors(n, blank)) {
                    if (!free(cell)) continue;
                    const next = state.slice();
                    next[0] = cell;
                    for (let i = 1; i < next.length; i += 1) {
                        if (next[i] === cell) next[i] = blank;
                    }
                    const k = key(next);
                    if (seen.has(k)) continue;
                    seen.set(k, { prev: key(state), cell });
                    if (done(next)) {
                        const path = [];
                        let cur = k;
                        while (seen.get(cur)) {
                            path.push(seen.get(cur).cell);
                            cur = seen.get(cur).prev;
                        }
                        return path.reverse();
                    }
                    nextFrontier.push(next);
                }
            }
            frontier = nextFrontier;
        }
        return null;
    }

    // 照人類解法算出接下來要推的幾步（只算目前這個小目標）。
    function humanSteps(board) {
        const n = sizeOf(board);
        if (isSolved(board)) return [];
        const goals = plan(n);
        const at = currentGoal(board, goals);
        const locked = new Set();
        for (let i = 0; i < at; i += 1) goals[i].tiles.forEach((v) => locked.add(v - 1));
        const item = goals[at];
        if (item.kind === "final") {
            // 最後 2×2：連空格的位置一起排好
            const solved = searchGoal(board, { tiles: item.tiles }, locked);
            return solved || [];
        }
        return searchGoal(board, item, locked) || [];
    }

    // ---------- 3×3 最少步數（IDA*＋曼哈頓距離） ----------

    function manhattan(board, n) {
        let h = 0;
        for (let i = 0; i < board.length; i += 1) {
            const v = board[i];
            if (!v) continue;
            const g = v - 1;
            h += Math.abs(Math.floor(i / n) - Math.floor(g / n)) + Math.abs((i % n) - (g % n));
        }
        return h;
    }

    // 回傳空格依序要移去的格子（最短）。只給 3×3 用，4×4 以上可能算很久。
    function optimalSteps(board) {
        const n = sizeOf(board);
        if (n !== 3) return null;
        if (isSolved(board)) return [];
        const b = board.slice();
        const path = [];
        let h = manhattan(b, n);
        let bound = h;
        const FOUND = -1;
        function search(g, blank, prev) {
            const f = g + h;
            if (f > bound) return f;
            if (h === 0) return FOUND;
            let min = Infinity;
            for (const cell of neighbors(n, blank)) {
                if (cell === prev) continue;
                const v = b[cell];
                const gIndex = v - 1;
                const before = Math.abs(Math.floor(cell / n) - Math.floor(gIndex / n)) + Math.abs((cell % n) - (gIndex % n));
                const after = Math.abs(Math.floor(blank / n) - Math.floor(gIndex / n)) + Math.abs((blank % n) - (gIndex % n));
                b[blank] = v;
                b[cell] = 0;
                h += after - before;
                path.push(cell);
                const t = search(g + 1, cell, blank);
                if (t === FOUND) return FOUND;
                if (t < min) min = t;
                path.pop();
                h -= after - before;
                b[cell] = v;
                b[blank] = 0;
            }
            return min;
        }
        for (;;) {
            const t = search(0, b.indexOf(0), -1);
            if (t === FOUND) return path.slice();
            if (t === Infinity) return null;
            bound = t;
        }
    }

    // 下一步提示：3×3 用最少步數，4×4 以上照人類解法。回傳 { index, tile, dir, words }。
    function hint(board) {
        if (isSolved(board)) return null;
        const n = sizeOf(board);
        const steps = n === 3 ? optimalSteps(board) : humanSteps(board);
        if (!steps || !steps.length) return null;
        const index = steps[0];
        const dir = dirOf(board, index);
        return { index, tile: board[index], dir, words: `把 ${board[index]} ${DIR_WORDS[dir]}推` };
    }

    // ---------- 時間與日期 ----------

    function pad(value, width) {
        return String(value).padStart(width, "0");
    }

    // 00:41.6、12:05.3、1:02:03.4
    function formatClock(ms) {
        const tenths = Math.floor(Math.max(0, ms) / 100);
        const t = tenths % 10;
        const totalSec = Math.floor(tenths / 10);
        const s = totalSec % 60;
        const m = Math.floor(totalSec / 60) % 60;
        const h = Math.floor(totalSec / 3600);
        if (h) return `${h}:${pad(m, 2)}:${pad(s, 2)}.${t}`;
        return `${pad(m, 2)}:${pad(s, 2)}.${t}`;
    }

    // 38.2 秒、2 分 41.3 秒
    function formatWords(ms) {
        const tenths = Math.floor(Math.max(0, ms) / 100);
        const sec = (tenths % 600) / 10;
        const min = Math.floor(tenths / 600);
        const secText = sec.toFixed(1);
        return min ? `${min} 分 ${secText} 秒` : `${secText} 秒`;
    }

    const TAIPEI = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }) : null;

    function dateKey(date) {
        return TAIPEI.format(date || new Date());
    }

    function addDays(key, days) {
        const [y, m, d] = key.split("-").map(Number);
        const date = new Date(Date.UTC(y, m - 1, d + days));
        return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
    }

    // 11/23（一）
    function dayLabel(key) {
        const [y, m, d] = key.split("-").map(Number);
        const week = "日一二三四五六"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
        return `${m}/${d}（${week}）`;
    }

    // ---------- 紀錄 ----------

    function emptyData() {
        return {
            settings: { mode: "solo", size: 4, sound: true, showNumbers: true, targets: false, photo: "tea", battleSize: 4 },
            games: [],
            daily: {}
        };
    }

    function normalize(raw) {
        const data = emptyData();
        if (!raw || typeof raw !== "object") return data;
        const s = raw.settings || {};
        if (MODES.includes(s.mode) || s.mode === "records") data.settings.mode = s.mode;
        if (SIZES.includes(s.size)) data.settings.size = s.size;
        if (SIZES.includes(s.battleSize)) data.settings.battleSize = s.battleSize;
        if (typeof s.sound === "boolean") data.settings.sound = s.sound;
        if (typeof s.showNumbers === "boolean") data.settings.showNumbers = s.showNumbers;
        if (typeof s.targets === "boolean") data.settings.targets = s.targets;
        if (PHOTOS.includes(s.photo)) data.settings.photo = s.photo;
        if (Array.isArray(raw.games)) {
            data.games = raw.games.filter((g) => g && SIZES.includes(g.size) && MODES.includes(g.mode) && Number.isFinite(g.ms) && Number.isFinite(g.moves))
                .map((g) => ({ at: String(g.at || ""), size: g.size, mode: g.mode, ms: Math.max(0, Math.round(g.ms)), moves: Math.max(0, Math.round(g.moves)), hinted: Boolean(g.hinted), note: g.note ? String(g.note).slice(0, 40) : "" }))
                .slice(0, MAX_GAMES);
        }
        if (raw.daily && typeof raw.daily === "object") {
            for (const [key, value] of Object.entries(raw.daily)) {
                if (/^\d{4}-\d{2}-\d{2}$/.test(key) && value && Number.isFinite(value.ms) && Number.isFinite(value.moves)) {
                    data.daily[key] = { ms: Math.round(value.ms), moves: Math.round(value.moves), hinted: Boolean(value.hinted) };
                }
            }
        }
        return data;
    }

    // 單人、照片、每日一題且沒用提示的局才算最佳紀錄；對戰不算。時間短的優先，同秒數步數少的優先。
    function counts(game) {
        return game.mode !== "battle" && !game.hinted;
    }

    function better(a, b) {
        if (!b) return true;
        return a.ms < b.ms || (a.ms === b.ms && a.moves < b.moves);
    }

    function best(games, size) {
        let top = null;
        for (const game of games) {
            if (game.size === size && counts(game) && better(game, top)) top = game;
        }
        return top;
    }

    function played(games, size) {
        return games.filter((g) => g.size === size && g.mode !== "battle").length;
    }

    // 記一局。回傳 { data, record, previous }：record 表示這局是新的最佳紀錄。
    function addGame(data, game) {
        const previous = best(data.games, game.size);
        const record = counts(game) && better(game, previous);
        const next = { ...data, games: [game].concat(data.games).slice(0, MAX_GAMES), daily: { ...data.daily } };
        if (game.mode === "daily" && game.day) {
            const old = next.daily[game.day];
            const entry = { ms: game.ms, moves: game.moves, hinted: game.hinted };
            // 沒用提示的成績優先，其次時間短
            if (!old || (old.hinted && !entry.hinted) || (old.hinted === entry.hinted && better(entry, old))) {
                next.daily[game.day] = entry;
            }
        }
        delete game.day;
        return { data: next, record, previous };
    }

    // 連續挑戰天數：今天做了就從今天往回數，還沒做就從昨天往回數。
    function streak(daily, today) {
        let key = daily[today] ? today : addDays(today, -1);
        let count = 0;
        while (daily[key]) {
            count += 1;
            key = addDays(key, -1);
        }
        return count;
    }

    function lastDays(today, count) {
        const keys = [];
        for (let i = count - 1; i >= 0; i -= 1) keys.push(addDays(today, -i));
        return keys;
    }

    return {
        SIZES,
        PHOTOS,
        DIR_WORDS,
        goal,
        sizeOf,
        isSolved,
        isSolvable,
        inversions,
        correctCount,
        shuffle,
        seeded,
        dailyBoard,
        slide,
        moveDir,
        tileForDir,
        dirOf,
        plan,
        stage,
        humanSteps,
        optimalSteps,
        hint,
        formatClock,
        formatWords,
        dateKey,
        addDays,
        dayLabel,
        emptyData,
        normalize,
        best,
        played,
        addGame,
        streak,
        lastDays
    };
});
