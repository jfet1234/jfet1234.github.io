/*
 * Mac 快速鍵：純邏輯（按鍵寫法解析、顯示、搜尋、貼上匯入、終端機指令組合、資料檢查、練習出題）。
 * Node 測試與瀏覽器共用，不碰 DOM。
 *
 * 按鍵的標準寫法（spec）：修飾鍵在前、依 fn ctrl alt shift cmd 排好，用 + 連起來；
 * 要連續按兩組（例如 VS Code 的 ⌘K ⌘S）用空白隔開：「cmd+k cmd+s」。
 * 數字範圍寫成「1~4」（⌘1～⌘4 一筆說完）。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.MacKeysCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const MOD_ORDER = ["fn", "ctrl", "alt", "shift", "cmd"];
    const MOD_SYMBOL = { fn: "fn", ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };
    const MOD_NAME = { fn: "fn", ctrl: "Control", alt: "Option", shift: "Shift", cmd: "Command" };
    // 搜尋用：打哪一種寫法都找得到。
    const MOD_WORDS = {
        fn: "fn 🌐",
        ctrl: "control ctrl ⌃",
        alt: "option opt alt ⌥",
        shift: "shift ⇧",
        cmd: "command cmd ⌘"
    };
    const MOD_ALIAS = {
        fn: "fn", "🌐": "fn", globe: "fn",
        ctrl: "ctrl", control: "ctrl", ctl: "ctrl", "⌃": "ctrl",
        alt: "alt", option: "alt", opt: "alt", "⌥": "alt",
        shift: "shift", "⇧": "shift",
        cmd: "cmd", command: "cmd", meta: "cmd", "⌘": "cmd"
    };
    const NAMED_KEYS = {
        delete: { label: "⌫", name: "Delete", words: "delete backspace ⌫ 刪除鍵" },
        fwddelete: { label: "⌦", name: "向後刪除", words: "forward delete ⌦ 向後刪除" },
        return: { label: "↩", name: "Return", words: "return enter ↩ 換行" },
        esc: { label: "esc", name: "Esc", words: "esc escape" },
        tab: { label: "⇥", name: "Tab", words: "tab ⇥" },
        space: { label: "空白鍵", name: "空白鍵", words: "space 空白鍵 空白" },
        up: { label: "↑", name: "上", words: "up ↑ 上" },
        down: { label: "↓", name: "下", words: "down ↓ 下" },
        left: { label: "←", name: "左", words: "left ← 左" },
        right: { label: "→", name: "右", words: "right → 右" },
        home: { label: "Home", name: "Home", words: "home" },
        end: { label: "End", name: "End", words: "end" },
        pageup: { label: "PgUp", name: "Page Up", words: "page up pgup" },
        pagedown: { label: "PgDn", name: "Page Down", words: "page down pgdn" },
        plus: { label: "+", name: "+", words: "plus + 加號" }
    };
    const KEY_ALIAS = {
        delete: "delete", del: "delete", backspace: "delete", "⌫": "delete", "刪除鍵": "delete",
        fwddelete: "fwddelete", forwarddelete: "fwddelete", "⌦": "fwddelete",
        return: "return", enter: "return", "↩": "return", "⏎": "return", "↵": "return",
        esc: "esc", escape: "esc", "⎋": "esc",
        tab: "tab", "⇥": "tab",
        space: "space", spacebar: "space", "空白": "space", "空白鍵": "space", "空格": "space", "空格鍵": "space",
        up: "up", "↑": "up", "上": "up",
        down: "down", "↓": "down", "下": "down",
        left: "left", "←": "left", "左": "left",
        right: "right", "→": "right", "右": "right",
        home: "home", end: "end", pageup: "pageup", pagedown: "pagedown",
        plus: "plus"
    };
    const PUNCT = "`-=[]\\;',./";
    const FULLWIDTH = { "，": ",", "。": ".", "／": "/", "；": ";", "－": "-", "＝": "=", "［": "[", "］": "]", "＼": "\\", "｀": "`", "＇": "'", "．": "." };

    // 鍵盤事件的 event.code 對到按鍵名稱。用 code 不用 key：⌥ 和 ⇧ 會讓 key 變成別的字（⌥A＝å、⇧.＝>），注音輸入法開著時 key 也不準。
    const CODE_KEYS = {
        Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
        Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "`",
        Backspace: "delete", Delete: "fwddelete", Enter: "return", NumpadEnter: "return", Escape: "esc",
        Tab: "tab", Space: "space", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
        Home: "home", End: "end", PageUp: "pageup", PageDown: "pagedown",
        NumpadAdd: "plus", NumpadSubtract: "-", NumpadDecimal: ".", NumpadDivide: "/", NumpadEqual: "="
    };
    const MODIFIER_CODES = new Set(["MetaLeft", "MetaRight", "OSLeft", "OSRight", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "CapsLock", "Fn", "FnLock"]);

    // 按了會被 macOS 或 Chrome 先拿走（網頁收不到、或真的會執行，例如關掉分頁）的組合。
    const RESERVED_SYSTEM = [
        "cmd+space", "cmd+tab", "shift+cmd+tab", "cmd+`", "cmd+h", "alt+cmd+h", "cmd+m", "cmd+q", "shift+cmd+q",
        "alt+cmd+esc", "ctrl+cmd+q", "ctrl+space", "ctrl+cmd+space", "shift+cmd+3", "shift+cmd+4", "shift+cmd+5",
        "ctrl+shift+cmd+3", "ctrl+shift+cmd+4", "ctrl+up", "ctrl+down", "ctrl+left", "ctrl+right", "alt+cmd+d",
        "shift+cmd+/"
    ];
    const RESERVED_BROWSER = [
        "cmd+n", "shift+cmd+n", "cmd+t", "shift+cmd+t", "cmd+w", "shift+cmd+w", "alt+cmd+w",
        "cmd+1", "cmd+2", "cmd+3", "cmd+4", "cmd+5", "cmd+6", "cmd+7", "cmd+8", "cmd+9",
        "ctrl+tab", "ctrl+shift+tab", "alt+cmd+left", "alt+cmd+right", "alt+cmd+i", "alt+cmd+j", "alt+cmd+u",
        "shift+cmd+c", "ctrl+cmd+f", "shift+cmd+delete", "alt+cmd+b", "cmd+l"
    ];

    const PATH_TOKEN = "{路徑}";
    const STATUSES = ["", "ok", "check"];

    // ---------- 解析按鍵寫法 ----------

    function normalizeKeyToken(raw) {
        let word = String(raw || "").trim();
        if (!word) {
            return null;
        }
        word = word.replace(/[，。／；－＝［］＼｀＇．]/g, (ch) => FULLWIDTH[ch]);
        const lower = word.toLowerCase();
        if (KEY_ALIAS[lower]) {
            return KEY_ALIAS[lower];
        }
        if (/^f([1-9]|1[0-9]|20)$/.test(lower)) {
            return lower;
        }
        // 數字範圍：1~4、1～4、1-4、1/2/3/4、1到4
        let range = lower.match(/^(\d)\s*(?:~|～|-|到|至)\s*(\d)$/);
        if (!range && /^\d(?:\/\d)+$/.test(lower)) {
            const digits = lower.split("/").map(Number);
            const consecutive = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
            range = consecutive ? [lower, String(digits[0]), String(digits[digits.length - 1])] : null;
        }
        if (range && Number(range[1]) < Number(range[2])) {
            return `${range[1]}~${range[2]}`;
        }
        if (lower.length === 1 && (/[a-z0-9]/.test(lower) || PUNCT.includes(lower))) {
            return lower;
        }
        return null;
    }

    function tokenize(text) {
        let s = String(text || "").replace(/＋/g, "+");
        // 修飾鍵與方向鍵符號常常黏在一起（⌘⇧.），先拆開。
        s = s.replace(/[⌘⌥⌃⇧🌐↑↓←→⌫⌦↩⏎↵⎋⇥]/gu, (ch) => ` ${ch} `);
        // 結尾單獨的「+」是加號鍵（⌘+ 放大）。
        s = s.replace(/\+\s*$/, (m, offset) => (s.slice(0, offset).trim() ? " plus" : m));
        // ctrl-c 這種寫法
        s = s.replace(/\b(ctrl|control|cmd|command|alt|option|opt|shift|fn)-(?=\S)/gi, "$1 ");
        return s.split(/[\s+]+/).filter(Boolean);
    }

    function orderMods(mods) {
        return MOD_ORDER.filter((m) => mods.includes(m));
    }

    // 回傳 [{ mods: [...], key: "x" }, ...]；看不懂就回 null。
    function parseKeys(text) {
        const tokens = tokenize(text);
        if (!tokens.length) {
            return null;
        }
        const combos = [];
        let mods = [];
        for (const token of tokens) {
            const mod = MOD_ALIAS[token.toLowerCase()] || MOD_ALIAS[token];
            if (mod) {
                if (!mods.includes(mod)) {
                    mods.push(mod);
                }
                continue;
            }
            const key = normalizeKeyToken(token);
            if (!key) {
                return null;
            }
            combos.push({ mods: orderMods(mods), key });
            mods = [];
        }
        if (mods.length || !combos.length || combos.length > 3) {
            return null;
        }
        return combos;
    }

    // 只有修飾鍵（搜尋「command shift」「⌘⇧」時用）。不是的話回 null。
    function parseModsOnly(text) {
        const tokens = tokenize(text);
        if (!tokens.length) {
            return null;
        }
        const mods = [];
        for (const token of tokens) {
            const mod = MOD_ALIAS[token.toLowerCase()] || MOD_ALIAS[token];
            if (!mod) {
                return null;
            }
            if (!mods.includes(mod)) {
                mods.push(mod);
            }
        }
        return orderMods(mods);
    }

    function formatSpec(combos) {
        return (combos || []).map((c) => [...orderMods(c.mods), c.key].join("+")).join(" ");
    }

    function specOf(text) {
        const combos = parseKeys(text);
        return combos ? formatSpec(combos) : "";
    }

    // ---------- 顯示 ----------

    function keyLabel(key) {
        if (NAMED_KEYS[key]) {
            return NAMED_KEYS[key].label;
        }
        if (/^\d~\d$/.test(key)) {
            return key.replace("~", "～");
        }
        if (/^f\d+$/.test(key)) {
            return key.toUpperCase();
        }
        return key.length === 1 ? key.toUpperCase() : key;
    }

    function keyName(key) {
        if (NAMED_KEYS[key]) {
            return NAMED_KEYS[key].name;
        }
        return keyLabel(key);
    }

    // 鍵帽用：[{ caps: ["⌘", "⇧", "."] }, ...]
    function displayParts(combos) {
        return (combos || []).map((c) => ({
            caps: [...orderMods(c.mods).map((m) => MOD_SYMBOL[m]), keyLabel(c.key)],
            wide: c.key === "space" || /^\d~\d$/.test(c.key)
        }));
    }

    // 輸入欄顯示：⇧⌘.、⌘K ⌘S
    function symbolText(combos) {
        return (combos || []).map((c) => orderMods(c.mods).map((m) => MOD_SYMBOL[m]).join("") + keyLabel(c.key)).join(" ");
    }

    // 滑過去的文字說明：Shift + Command + .，連續兩組用「然後」
    function nameText(combos) {
        return (combos || []).map((c) => [...orderMods(c.mods).map((m) => MOD_NAME[m]), keyName(c.key)].join(" + ")).join("，然後 ");
    }

    // ---------- 比對 ----------

    function baseKey(key) {
        return key === "plus" ? "=" : key;
    }

    function keyMatches(a, b) {
        a = baseKey(a);
        b = baseKey(b);
        if (a === b) {
            return true;
        }
        const inRange = (range, key) => {
            const m = /^(\d)~(\d)$/.exec(range);
            return Boolean(m) && /^\d$/.test(key) && Number(key) >= Number(m[1]) && Number(key) <= Number(m[2]);
        };
        return inRange(a, b) || inRange(b, a);
    }

    function sameMods(a, b) {
        const x = orderMods(a);
        const y = orderMods(b);
        return x.length === y.length && x.every((m, i) => m === y[i]);
    }

    function comboMatches(a, b) {
        return sameMods(a.mods, b.mods) && keyMatches(a.key, b.key);
    }

    // 按鍵搜尋：按一組時，連續按鍵裡任何一組相同都算；按兩組以上要整串相同。
    function combosMatch(entryCombos, queryCombos) {
        if (!entryCombos || !queryCombos || !queryCombos.length) {
            return false;
        }
        if (queryCombos.length === 1) {
            return entryCombos.some((c) => comboMatches(c, queryCombos[0]));
        }
        return entryCombos.length === queryCombos.length && entryCombos.every((c, i) => comboMatches(c, queryCombos[i]));
    }

    // 只按著修飾鍵時：找修飾鍵剛好一樣的。
    function modsMatch(entryCombos, mods) {
        return Boolean(entryCombos) && entryCombos.some((c) => sameMods(c.mods, mods));
    }

    function comboFromEvent(ev) {
        const mods = [];
        if (ev.ctrlKey) mods.push("ctrl");
        if (ev.altKey) mods.push("alt");
        if (ev.shiftKey) mods.push("shift");
        if (ev.metaKey) mods.push("cmd");
        const code = ev.code || "";
        let key = null;
        if (MODIFIER_CODES.has(code) || ["Meta", "Shift", "Control", "Alt", "CapsLock", "Fn", "OS"].includes(ev.key)) {
            key = null;
        } else if (/^Key[A-Z]$/.test(code)) {
            key = code.slice(3).toLowerCase();
        } else if (/^(Digit|Numpad)[0-9]$/.test(code)) {
            key = code.slice(-1);
        } else if (/^F([1-9]|1[0-9]|20)$/.test(code)) {
            key = code.toLowerCase();
        } else if (CODE_KEYS[code]) {
            key = CODE_KEYS[code];
        } else if (!code && ev.key) {
            key = normalizeKeyToken(ev.key === " " ? "space" : ev.key.replace(/^Arrow/, ""));
        }
        return { mods: orderMods(mods), key };
    }

    function expandRange(combo) {
        const m = /^(\d)~(\d)$/.exec(combo.key);
        if (!m) {
            return [combo];
        }
        const list = [];
        for (let d = Number(m[1]); d <= Number(m[2]); d += 1) {
            list.push({ mods: combo.mods, key: String(d) });
        }
        return list;
    }

    // 回傳「系統」「瀏覽器」「fn」或空字串。
    function reservedReason(combos) {
        const sys = new Set(RESERVED_SYSTEM);
        const web = new Set(RESERVED_BROWSER);
        let reason = "";
        for (const combo of combos || []) {
            if (combo.mods.includes("fn")) {
                return "fn";
            }
            for (const one of expandRange(combo)) {
                const spec = formatSpec([one]);
                if (sys.has(spec)) {
                    return "系統";
                }
                if (web.has(spec)) {
                    reason = "瀏覽器";
                }
            }
        }
        return reason;
    }

    // ---------- 搜尋 ----------

    function keyWords(combos) {
        if (!combos) {
            return "";
        }
        const words = [symbolText(combos)];
        for (const c of combos) {
            for (const m of c.mods) {
                words.push(MOD_WORDS[m]);
            }
            words.push(NAMED_KEYS[c.key] ? NAMED_KEYS[c.key].words : keyLabel(c.key));
        }
        words.push(nameText(combos));
        return words.join(" ");
    }

    function haystack(entry, appName) {
        const combos = entry.type === "key" ? parseKeys(entry.keys) : null;
        return [entry.desc, entry.note, entry.group, appName, entry.cmd, entry.path, keyWords(combos), entry.type === "cmd" ? "終端機 指令 terminal" : ""]
            .filter(Boolean).join(" ").toLowerCase();
    }

    function termMatches(entry, combos, hay, term) {
        const text = term.toLowerCase();
        if (hay.includes(text)) {
            return true;
        }
        if (!combos) {
            return false;
        }
        const query = parseKeys(term);
        if (query && combosMatch(combos, query)) {
            return true;
        }
        const mods = parseModsOnly(term);
        return Boolean(mods) && combos.some((c) => mods.every((m) => c.mods.includes(m)));
    }

    function matchQuery(entry, query, appName) {
        const q = String(query || "").trim();
        if (!q) {
            return true;
        }
        const combos = entry.type === "key" ? parseKeys(entry.keys) : null;
        const hay = haystack(entry, appName);
        // 整句是按鍵寫法（「command + shift + .」）就整句比，不拆字。
        if (combos && /[+＋⌘⌥⌃⇧]/.test(q)) {
            const whole = parseKeys(q);
            if (whole) {
                return combosMatch(combos, whole) || hay.includes(q.toLowerCase());
            }
            const mods = parseModsOnly(q);
            if (mods) {
                return combos.some((c) => mods.every((m) => c.mods.includes(m)));
            }
        }
        return q.split(/\s+/).every((term) => termMatches(entry, combos, hay, term));
    }

    // ---------- 終端機指令 ----------

    function cleanPath(raw) {
        let p = String(raw || "").trim();
        if (/^(['"]).*\1$/.test(p) && p.length >= 2) {
            p = p.slice(1, -1);
        } else {
            p = p.replace(/\\(.)/g, "$1");
        }
        return p;
    }

    function shellQuote(path) {
        if (/^[\p{L}\p{N}_\-./~+@%:,]+$/u.test(path)) {
            return path;
        }
        const quote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
        if (path.startsWith("~/")) {
            return `~/${quote(path.slice(2))}`; // ~ 放在引號外面才會展開成家目錄
        }
        return quote(path);
    }

    function needsPath(cmd) {
        return String(cmd || "").includes(PATH_TOKEN);
    }

    // 組出可以貼到終端機的指令；需要路徑但沒填時回 null。
    function buildCommand(cmd, path) {
        if (!needsPath(cmd)) {
            return String(cmd || "");
        }
        const p = cleanPath(path);
        if (!p) {
            return null;
        }
        return cmd.split(PATH_TOKEN).join(shellQuote(p));
    }

    function homePath(p) {
        return p.replace(/^\/Users\/[^/]+(?=\/|$)/, "~");
    }

    const CMD_RE = /^(?:\$\s+)?(?:sudo\s+)?(?:chflags|defaults|open|ls|cd|xattr|killall|du|df|pbcopy|pbpaste|caffeinate|mdfind|mdls|networksetup|diskutil|brew|git|cp|mv|rm|mkdir|chmod|chown|find|grep|cat|softwareupdate|pmset|sips|say|ditto|zip|unzip|tar|curl|python3?|node|npm|dscacheutil|launchctl|scutil|tmutil|qlmanage|osascript|code|touch|ln)\b/;

    function isCommandLine(line) {
        return CMD_RE.test(String(line || "").trim());
    }

    // 「chflags hidden /Users/me/Pictures/temp」→ { cmd: "chflags hidden {路徑}", path: "~/Pictures/temp" }
    function commandTemplate(line) {
        const text = String(line || "").trim().replace(/^\$\s+/, "");
        const m = text.match(/^(.*?\S)\s+('[^']*'|"[^"]*")$/) || text.match(/^(.*\S)\s+((?:\\ |[^\s])+)$/);
        if (m && /^['"]?[~/]/.test(m[2])) {
            return { cmd: `${m[1]} ${PATH_TOKEN}`, path: homePath(cleanPath(m[2])) };
        }
        return { cmd: text, path: "" };
    }

    // ---------- 貼上匯入 ----------

    function cleanLine(line) {
        return String(line || "")
            .replace(/^\s*(?:[*•·●▪◦‣]|-(?=\s)|\d+[.)、](?=\s))\s*/u, "")
            .trim();
    }

    function splitDescNote(text) {
        let desc = String(text || "").trim().replace(/^(?:→|->|=>|⇒|：|:)\s*/, "");
        let note = "";
        const m = desc.match(/^(.*?)\s*[（(]\s*([^（）()]+?)\s*[）)]\s*$/);
        if (m && m[1]) {
            desc = m[1];
            note = m[2];
        }
        return { desc: desc.replace(/\s+/g, " ").trim(), note };
    }

    // 只有一個字母、數字或標點的一行不算按鍵（多半是內文），要有修飾鍵或特殊鍵。
    function looksLikeKeys(combos) {
        return Boolean(combos) && combos.some((c) => c.mods.length || NAMED_KEYS[c.key] || /^f\d+$/.test(c.key));
    }

    function parseKeyLine(line) {
        const whole = parseKeys(line);
        if (looksLikeKeys(whole)) {
            return { combos: whole, rest: "" };
        }
        const arrow = line.match(/^(.*?)\s*(?:→|->|=>|⇒|：|\s:\s)\s*(.+)$/);
        if (arrow) {
            const left = parseKeys(arrow[1]);
            if (looksLikeKeys(left)) {
                return { combos: left, rest: arrow[2] };
            }
        }
        const words = line.split(/\s+/);
        for (let i = words.length - 1; i >= 1; i -= 1) {
            const left = parseKeys(words.slice(0, i).join(" "));
            if (looksLikeKeys(left)) {
                return { combos: left, rest: words.slice(i).join(" ") };
            }
        }
        return null;
    }

    // 把使用者平常記的筆記拆成一筆一筆。按鍵的說明在同一行（→ 後面）或下一行；指令的說明在上一行。
    function parseNotes(text) {
        const items = [];
        const skipped = [];
        let waiting = null; // 還沒有說明的按鍵
        let pending = null; // 還沒用到的文字行（可能是下一個指令的說明）
        const flushPending = () => {
            if (pending !== null) {
                skipped.push(pending);
                pending = null;
            }
        };
        for (const raw of String(text || "").split(/\r?\n/)) {
            const line = cleanLine(raw);
            if (!line) {
                continue;
            }
            if (isCommandLine(line)) {
                const tpl = commandTemplate(line);
                const info = splitDescNote(pending || "");
                pending = null;
                waiting = null;
                items.push({ type: "cmd", keys: "", cmd: tpl.cmd, path: tpl.path, desc: info.desc, note: info.note });
                continue;
            }
            const keyLine = parseKeyLine(line);
            if (keyLine) {
                flushPending();
                const info = splitDescNote(keyLine.rest);
                const item = { type: "key", keys: formatSpec(keyLine.combos), cmd: "", path: "", desc: info.desc, note: info.note };
                items.push(item);
                waiting = item.desc ? null : item;
                continue;
            }
            if (waiting) {
                Object.assign(waiting, splitDescNote(line));
                waiting = null;
                continue;
            }
            flushPending();
            pending = line;
        }
        flushPending();
        return { items, skipped };
    }

    // ---------- 資料 ----------

    function dupKey(entry) {
        return entry.type === "cmd" ? `${entry.app}|cmd|${String(entry.cmd).trim()}` : `${entry.app}|key|${specOf(entry.keys)}`;
    }

    function builtinId(entry) {
        return `b:${dupKey(entry)}`;
    }

    function clip(value, max) {
        return typeof value === "string" ? value.slice(0, max) : "";
    }

    // 讀回的資料逐欄檢查，不合法的那筆丟掉。appIds 是可用的分類。
    function normalizeEntry(raw, appIds) {
        if (!raw || typeof raw !== "object") {
            return null;
        }
        const type = raw.type === "cmd" ? "cmd" : "key";
        const app = appIds.includes(raw.app) ? raw.app : null;
        if (!app) {
            return null;
        }
        const entry = {
            id: clip(raw.id, 120),
            app,
            type,
            group: clip(raw.group, 40).trim(),
            keys: "",
            cmd: "",
            path: clip(raw.path, 500),
            desc: clip(raw.desc, 200).trim(),
            note: clip(raw.note, 500).trim(),
            status: STATUSES.includes(raw.status) ? raw.status : "",
            star: raw.star === true,
            mine: raw.mine === true
        };
        if (type === "key") {
            entry.keys = specOf(raw.keys);
            if (!entry.keys) {
                return null;
            }
        } else {
            entry.cmd = clip(raw.cmd, 1000).trim();
            if (!entry.cmd) {
                return null;
            }
        }
        return entry;
    }

    const EDIT_FIELDS = ["app", "type", "group", "keys", "cmd", "path", "desc", "note", "status", "star"];

    function emptyStore() {
        return { version: 1, custom: [], edits: {}, hidden: [], paths: {} };
    }

    function normalizeStore(raw, appIds) {
        const store = emptyStore();
        if (!raw || typeof raw !== "object") {
            return store;
        }
        const seen = new Set();
        for (const item of Array.isArray(raw.custom) ? raw.custom.slice(0, 2000) : []) {
            const entry = normalizeEntry({ ...item, mine: true }, appIds);
            if (entry && /^c-/.test(entry.id) && !seen.has(entry.id)) {
                seen.add(entry.id);
                store.custom.push(entry);
            }
        }
        if (raw.edits && typeof raw.edits === "object") {
            for (const [id, patch] of Object.entries(raw.edits)) {
                if (!/^b:/.test(id) || !patch || typeof patch !== "object") {
                    continue;
                }
                const clean = {};
                for (const field of EDIT_FIELDS) {
                    if (field in patch) {
                        clean[field] = patch[field];
                    }
                }
                if (Object.keys(clean).length) {
                    store.edits[id] = clean;
                }
            }
        }
        if (Array.isArray(raw.hidden)) {
            store.hidden = [...new Set(raw.hidden.filter((id) => typeof id === "string" && /^b:/.test(id)))];
        }
        if (raw.paths && typeof raw.paths === "object") {
            for (const [id, value] of Object.entries(raw.paths)) {
                if (typeof value === "string" && value.length <= 500) {
                    store.paths[id] = value;
                }
            }
        }
        return store;
    }

    // 內建＋改過的內建＋自己新增的，合成畫面上用的清單。
    function mergeEntries(builtins, store, appIds) {
        const hidden = new Set(store.hidden);
        const list = [];
        for (const base of builtins) {
            const patch = store.edits[base.id];
            const merged = patch ? normalizeEntry({ ...base, ...patch, id: base.id, mine: base.mine }, appIds) : base;
            const entry = merged || base;
            // 只改常用或狀態不算「改過」
            const edited = Boolean(patch && merged && Object.keys(patch).some((field) => field !== "star" && field !== "status"));
            list.push({ ...entry, builtin: true, edited, hidden: hidden.has(base.id) });
        }
        for (const custom of store.custom) {
            list.push({ ...custom, mine: true, builtin: false, edited: false, hidden: false });
        }
        return list;
    }

    // 內建資料：補上 id、檢查格式。
    function prepareBuiltins(raw, appIds) {
        return raw.map((item) => {
            const entry = normalizeEntry(item, appIds);
            if (!entry) {
                throw new Error(`內建資料看不懂：${JSON.stringify(item)}`);
            }
            entry.id = builtinId(entry);
            return entry;
        });
    }

    function newId(now, rand) {
        return `c-${Math.floor(now).toString(36)}${Math.floor(rand * 1e6).toString(36)}`;
    }

    function backupJson(store, now) {
        return JSON.stringify({ tool: "mac-shortcuts", version: 1, exportedAt: new Date(now).toISOString(), store }, null, 2);
    }

    function parseBackup(text, appIds) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            throw new Error("這不是 JSON 檔，讀不出來。");
        }
        if (!data || data.tool !== "mac-shortcuts" || !data.store) {
            throw new Error("這不是 Mac 快速鍵匯出的備份檔。");
        }
        return normalizeStore(data.store, appIds);
    }

    // ---------- 練習 ----------

    // 錯越多、越少練到的越容易抽到；剛出過的幾題先不出。
    function pickNext(pool, stats, recent, rand) {
        if (!pool.length) {
            return null;
        }
        const n = Math.min(3, pool.length - 1);
        const avoid = new Set(n > 0 ? (recent || []).slice(-n) : []);
        const candidates = pool.filter((e) => !avoid.has(e.id));
        const weights = candidates.map((e) => {
            const s = (stats && stats[e.id]) || { right: 0, wrong: 0 };
            const seen = s.right + s.wrong;
            return seen === 0 ? 3 : (s.wrong + 1) / (s.right + 1) + 0.2;
        });
        const total = weights.reduce((a, b) => a + b, 0);
        let roll = rand * total;
        for (let i = 0; i < candidates.length; i += 1) {
            roll -= weights[i];
            if (roll < 0) {
                return candidates[i];
            }
        }
        return candidates[candidates.length - 1];
    }

    // 練習時一組一組比：回傳 "next"（對了、還有下一組）、"right"、"wrong"。
    function judgeStep(expected, pressed) {
        const i = pressed.length - 1;
        if (i < 0 || i >= expected.length || !comboMatches(expected[i], pressed[i])) {
            return "wrong";
        }
        return pressed.length === expected.length ? "right" : "next";
    }

    return {
        MOD_ORDER, MOD_SYMBOL, MOD_NAME, NAMED_KEYS, PATH_TOKEN, STATUSES,
        parseKeys, parseModsOnly, formatSpec, specOf, keyLabel, keyName, displayParts, symbolText, nameText,
        keyMatches, comboMatches, combosMatch, modsMatch, comboFromEvent, reservedReason, expandRange,
        matchQuery, haystack,
        cleanPath, shellQuote, needsPath, buildCommand, isCommandLine, commandTemplate,
        parseNotes, splitDescNote,
        dupKey, builtinId, normalizeEntry, emptyStore, normalizeStore, mergeEntries, prepareBuiltins, newId,
        backupJson, parseBackup,
        pickNext, judgeStep, EDIT_FIELDS
    };
});
