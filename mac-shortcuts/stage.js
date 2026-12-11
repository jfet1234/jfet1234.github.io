/*
 * Mac 快速鍵：執行前／執行後的「場景」。用網頁元件畫出簡化的 macOS 畫面，依狀態物件畫出執行前／執行後。
 * 場景固定畫在 560×340 的框裡，外面由 app.js 依面板大小縮放。
 * 場景：finder、desktop（全系統、截圖也用這個）、text、chrome、vscode、terminal。
 * 每個場景有預設狀態（DEFAULTS），效果資料（demos.js）只寫跟預設不同的地方。
 */
(function (root) {
    "use strict";

    const W = 560;
    const H = 340;
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

    // ---------- 共用 ----------

    const lights = () => '<span class="m-lights"><i></i><i></i><i></i></span>';

    function overlayToast(text) {
        return text ? `<div class="m-toast ov">${esc(text)}</div>` : "";
    }

    function overlaySheet(sheet) {
        if (!sheet) return "";
        const buttons = sheet.buttons || ["取消", "好"];
        return `<div class="m-sheet ov"><b>${esc(sheet.title)}</b>${sheet.body ? `<p>${esc(sheet.body)}</p>` : ""}${sheet.field ? `<span class="m-field">${esc(sheet.field)}</span>` : ""}<div class="m-sheet-btns">${buttons.map((b, i) => `<span class="m-btn${i === buttons.length - 1 ? " is-primary" : ""}">${esc(b)}</span>`).join("")}</div></div>`;
    }

    // 一行文字：逐字分類（程式碼上色）、選取範圍、游標、樣式。
    function rich(text, opt = {}) {
        const chars = Array.from(text || "");
        const n = chars.length;
        const cls = opt.classify ? opt.classify(text, n) : [];
        const selected = new Array(n).fill(false);
        for (const r of opt.sels || []) {
            for (let i = Math.max(0, r[0]); i < Math.min(n, r[1]); i += 1) selected[i] = true;
        }
        const marks = new Array(n).fill("");
        for (const m of opt.marks || []) {
            for (let i = Math.max(0, m[0]); i < Math.min(n, m[1]); i += 1) marks[i] += ` mk-${m[2]}`;
        }
        const carets = new Set(opt.carets || []);
        let html = "";
        let run = "";
        let runKey = null;
        const flush = () => {
            if (run) html += runKey ? `<span class="${runKey}">${esc(run)}</span>` : esc(run);
            run = "";
        };
        for (let i = 0; i <= n; i += 1) {
            if (carets.has(i)) {
                flush();
                runKey = null;
                html += '<i class="caret"></i>';
            }
            if (i === n) break;
            const key = [cls[i] || "", selected[i] ? "sel" : "", marks[i].trim()].filter(Boolean).join(" ") || null;
            if (key !== runKey) {
                flush();
                runKey = key;
            }
            run += chars[i];
        }
        flush();
        if (opt.nl) html += '<span class="sel nl"> </span>';
        return html || "&#8203;";
    }

    // 多行選取 { l1, c1, l2, c2 } 拆成每一行的範圍
    function lineSels(sels, l, len) {
        const out = [];
        let nl = false;
        for (const s of sels || []) {
            if (l < s.l1 || l > s.l2) continue;
            const from = l === s.l1 ? s.c1 : 0;
            const to = l === s.l2 ? s.c2 : len;
            out.push([from, to]);
            if (l < s.l2) nl = true;
        }
        return { ranges: out, nl };
    }

    function linesHtml(lines, st, opt = {}) {
        return lines.map((text, i) => {
            const l = i + 1;
            const len = Array.from(text).length;
            const { ranges, nl } = lineSels(st.sels, l, len);
            const carets = (st.carets || []).filter((c) => c.l === l).map((c) => c.c);
            const marks = (st.marks || []).filter((m) => m.l === l).map((m) => [m.c1, m.c2, m.s]);
            const extra = opt.lineClass ? opt.lineClass(l) : "";
            const num = opt.numbers ? `<span class="ln">${l}</span>` : "";
            return `<div class="tl${extra}">${num}<span class="tx">${rich(text, { sels: ranges, nl, carets, marks, classify: opt.classify })}</span></div>`;
        }).join("");
    }

    // ---------- Finder ----------

    const KIND = { folder: "檔案夾", pdf: "PDF 文件", xls: "Excel 試算表", img: "PNG 影像", zip: "ZIP 壓縮檔", txt: "純文字", app: "應用程式", md: "Markdown", js: "JavaScript", css: "CSS", html: "HTML" };
    const EXT = { pdf: "PDF", xls: "XLS", zip: "ZIP", txt: "TXT", md: "MD", js: "JS", css: "CSS", html: "HTML" };
    const KIND_ORDER = ["folder", "app", "pdf", "img", "xls", "txt", "md", "html", "css", "js", "zip"];
    const DATES = ["今天 10:12", "今天 09:40", "昨天 21:05", "11/28", "11/25", "11/20", "11/12", "10/30", "10/02"];
    const TAG_ORDER = ["red", "orange", "green", "blue"];

    const PROJECT = [
        { n: "index.html", k: "html", m: 2, s: 4 },
        { n: "style.css", k: "css", m: 3, s: 9 },
        { n: "app.js", k: "js", m: 1, s: 21 },
        { n: "素材", k: "folder", m: 5, s: 900, kids: [{ n: "logo.png", k: "img", m: 6, s: 120 }, { n: "背景.png", k: "img", m: 6, s: 780 }] }
    ];
    const ITEMS = {
        docs: [
            { n: "專案", k: "folder", m: 3, o: 1, a: 6, s: 5200, tag: "red", kids: PROJECT },
            { n: "照片", k: "folder", m: 6, o: 4, a: 2, s: 88000, kids: [{ n: "海邊.png", k: "img", m: 6, s: 3200 }, { n: "生日.png", k: "img", m: 7, s: 2900 }] },
            { n: "temp", k: "folder", m: 2, o: 7, a: 8, s: 120, kids: [{ n: "草稿.txt", k: "txt", m: 2, s: 1 }] },
            { n: "報告.pdf", k: "pdf", m: 1, o: 2, a: 4, s: 2400, tag: "orange" },
            { n: "預算.xlsx", k: "xls", m: 4, o: 3, a: 5, s: 48, tag: "green" },
            { n: "封面.png", k: "img", m: 5, o: 6, a: 1, s: 3100 },
            { n: "資料.zip", k: "zip", m: 7, o: 8, a: 3, s: 15000 },
            { n: "筆記.txt", k: "txt", m: 8, o: 5, a: 7, s: 2, tag: "blue" },
            { n: ".DS_Store", k: "txt", m: 0, o: 9, a: 9, s: 6, h: true },
            { n: ".config", k: "folder", m: 4, o: 9, a: 9, s: 40, h: true }
        ],
        project: PROJECT,
        home: ["桌面", "文件", "下載項目", "圖片", "音樂", "影片"].map((n, i) => ({ n, k: "folder", m: i + 1, s: 0 })),
        downloads: [
            { n: "安裝檔.dmg", k: "zip", m: 0, s: 98000 },
            { n: "發票.pdf", k: "pdf", m: 1, s: 180 },
            { n: "照片.zip", k: "zip", m: 2, s: 42000 },
            { n: "會議記錄.txt", k: "txt", m: 3, s: 3 }
        ],
        desktop: [
            { n: "螢幕截圖.png", k: "img", m: 0, s: 900 },
            { n: "待辦.txt", k: "txt", m: 2, s: 1 },
            { n: "合約.pdf", k: "pdf", m: 4, s: 600 }
        ],
        apps: [
            { n: "App Store", k: "app", c: 1, g: "A" }, { n: "Google Chrome", k: "app", c: 4, g: "◉" }, { n: "Safari", k: "app", c: 1, g: "◎" },
            { n: "備忘錄", k: "app", c: 2, g: "≡" }, { n: "終端機", k: "app", c: 3, g: ">_" }, { n: "系統設定", k: "app", c: 5, g: "⚙" },
            { n: "Visual Studio Code", k: "app", c: 6, g: "‹›" }, { n: "預覽程式", k: "app", c: 1, g: "▣" }
        ],
        trash: [
            { n: "舊報告.pdf", k: "pdf", m: 5, s: 2100 },
            { n: "不要的.png", k: "img", m: 6, s: 800 },
            { n: "備份.zip", k: "zip", m: 7, s: 30000 }
        ]
    };

    function fIcon(item) {
        const alias = item.alias ? '<i class="ic-alias">↗</i>' : "";
        if (item.k === "folder") return `<span class="ic ic-folder">${alias}</span>`;
        if (item.k === "app") return `<span class="ic ic-app c${item.c || 1}"><b>${esc(item.g || item.n[0])}</b></span>`;
        if (item.k === "img") return `<span class="ic ic-img">${alias}</span>`;
        return `<span class="ic ic-file" data-k="${item.k}"><b>${esc(EXT[item.k] || "")}</b>${alias}</span>`;
    }

    function fSize(item) {
        if (item.k === "folder" || item.k === "app") return "--";
        return item.s >= 1000 ? `${(item.s / 1000).toFixed(1)} MB` : `${item.s} KB`;
    }

    function fSort(items, key) {
        const list = items.slice();
        const by = {
            name: (a, b) => a.n.localeCompare(b.n, "zh-Hant"),
            kind: (a, b) => KIND_ORDER.indexOf(a.k) - KIND_ORDER.indexOf(b.k) || a.n.localeCompare(b.n, "zh-Hant"),
            opened: (a, b) => (a.o ?? 9) - (b.o ?? 9),
            added: (a, b) => (a.a ?? 9) - (b.a ?? 9),
            modified: (a, b) => (a.m ?? 9) - (b.m ?? 9),
            size: (a, b) => (b.s || 0) - (a.s || 0),
            tag: (a, b) => (a.tag ? TAG_ORDER.indexOf(a.tag) : 9) - (b.tag ? TAG_ORDER.indexOf(b.tag) : 9)
        }[key];
        return by ? list.sort(by) : list;
    }

    const SORT_LABEL = { name: "名稱", kind: "種類", opened: "上次打開日期", added: "加入日期", modified: "修改日期", size: "大小", tag: "標記" };

    function fName(item, st) {
        const tag = item.tag ? `<i class="tag-dot t-${item.tag}"></i>` : "";
        if (st.rename === item.n) return `<span class="f-rename">${esc(item.n.replace(/\.[^.]+$/, ""))}<span class="f-rename-ext">${esc(/\.[^.]+$/.test(item.n) ? item.n.match(/\.[^.]+$/)[0] : "")}</span></span>`;
        return `${tag}<span class="f-label">${esc(item.n)}</span>`;
    }

    function fCellClass(item, st) {
        return `${st.sel.includes(item.n) ? " is-sel" : ""}${item.h ? " is-hidden" : ""}${(st.fresh || []).includes(item.n) ? " is-new" : ""}`;
    }

    function fVisible(st, items) {
        const list = (items || st.items).filter((i) => !i.h || st.showHidden);
        return st.sortKey ? fSort(list, st.sortKey) : list;
    }

    function fGroups(list) {
        const groups = new Map();
        for (const it of list) {
            const g = KIND[it.k] || "其他";
            if (!groups.has(g)) groups.set(g, []);
            groups.get(g).push(it);
        }
        return [...groups.entries()].sort((a, b) => KIND_ORDER.indexOf(a[1][0].k) - KIND_ORDER.indexOf(b[1][0].k));
    }

    function fIconView(st) {
        const list = fVisible(st);
        const cell = (it) => `<div class="f-cell${fCellClass(it, st)}"><div class="f-ic">${fIcon(it)}</div><div class="f-nm">${fName(it, st)}</div></div>`;
        if (st.group) {
            return fGroups(list).map(([g, items]) => `<div class="f-group"><b>${esc(g)}</b></div><div class="f-grid">${items.map(cell).join("")}</div>`).join("");
        }
        return `<div class="f-grid">${list.map(cell).join("")}</div>`;
    }

    function fListRows(list, st, level) {
        return list.map((it) => {
            const open = (st.expand || []).includes(it.n);
            const tri = it.kids ? `<i class="tri${open ? " open" : ""}"></i>` : '<i class="tri none"></i>';
            const row = `<div class="f-row${fCellClass(it, st)}" style="--lv:${level}"><span class="f-c1">${tri}${fIcon(it)}${fName(it, st)}</span><span>${DATES[it.m ?? 4] || "11/20"}</span><span>${fSize(it)}</span><span>${esc(KIND[it.k] || "")}</span></div>`;
            return row + (open ? fListRows(fVisible(st, it.kids), st, level + 1) : "");
        }).join("");
    }

    function fListView(st) {
        const sortCol = { name: 0, modified: 1, size: 2, kind: 3 }[st.sortKey || "name"];
        const head = ["名稱", "修改日期", "大小", "種類"].map((h, i) => `<span${i === sortCol ? ' class="is-sort"' : ""}>${h}${i === sortCol ? " ⌃" : ""}</span>`).join("");
        return `<div class="f-list"><div class="f-lh">${head}</div>${fListRows(fVisible(st), st, 0)}</div>`;
    }

    function fColumnView(st) {
        const list = fVisible(st);
        const selected = list.find((i) => st.sel.includes(i.n)) || list.find((i) => i.kids);
        const col = (items, active) => `<div class="f-col">${items.map((it) => `<div class="f-crow${it === active ? " is-sel" : ""}${it.h ? " is-hidden" : ""}">${fIcon(it)}<span>${esc(it.n)}</span>${it.kids ? "<i>›</i>" : ""}</div>`).join("")}</div>`;
        const second = selected && selected.kids ? col(fVisible(st, selected.kids), null) : `<div class="f-col f-prev">${selected ? fIcon(selected) : ""}<span>${esc(selected ? selected.n : "")}</span></div>`;
        return `<div class="f-cols">${col(list, selected)}${second}<div class="f-col f-prev"><span class="muted">預覽</span></div></div>`;
    }

    function fGalleryView(st) {
        const list = fVisible(st);
        const cur = list.find((i) => st.sel.includes(i.n)) || list[3] || list[0];
        return `<div class="f-gal"><div class="f-gal-main">${fIcon(cur)}<b>${esc(cur.n)}</b></div><div class="f-gal-strip">${list.map((it) => `<span class="f-gal-th${it === cur ? " is-sel" : ""}">${fIcon(it)}</span>`).join("")}</div></div>`;
    }

    const SIDE = [["個人收藏", null], ["AirDrop", "airdrop"], ["最近項目", "recent"], ["應用程式", "apps"], ["桌面", "desktop"], ["文件", "docs"], ["下載項目", "downloads"], ["位置", null], ["iCloud 雲碟", "icloud"]];

    function finderWindow(st, opt = {}) {
        const views = ["icon", "list", "column", "gallery"];
        const glyph = { icon: "▦", list: "☰", column: "▥", gallery: "▭" };
        const seg = views.map((v) => `<span class="${st.view === v ? "is-on" : ""}">${glyph[v]}</span>`).join("");
        const side = SIDE.map(([label, id]) => (id === null ? `<p class="f-sh">${label}</p>` : `<p class="f-si${st.place === id ? " is-on" : ""}">${label}</p>`)).join("");
        const body = { icon: fIconView, list: fListView, column: fColumnView, gallery: fGalleryView }[st.view](st);
        const tabs = st.tabs ? `<div class="f-tabs">${st.tabs.map((t, i) => `<span class="${i === st.tabs.length - 1 ? "is-on" : ""}${i === st.tabs.length - 1 && st.tabs.length > 1 && st.tabsNew ? " is-new" : ""}">${esc(t)}</span>`).join("")}</div>` : "";
        const search = st.search !== null && st.search !== undefined
            ? `<div class="f-scope"><span>搜尋：</span><span class="is-on">這台 Mac</span><span>「${esc(st.title)}」</span></div>`
            : "";
        const sortPill = st.sortKey || st.group ? `<span class="f-sortpill">${st.group ? "群組：種類" : `排序：${SORT_LABEL[st.sortKey]}`}</span>` : "";
        const path = st.pathbar ? `<div class="f-path ov-in"><span>Macintosh HD</span>›<span>使用者</span>›<span>me</span>›<span>${esc(st.title)}</span></div>` : "";
        const status = st.statusbar ? `<div class="f-status ov-in">${fVisible(st).length} 個項目，可用空間 128.4 GB</div>` : "";
        const searchField = st.search !== null && st.search !== undefined ? `<span class="f-search is-on">⌕ ${esc(st.search || "")}<i class="caret"></i></span>` : '<span class="f-search">⌕</span>';
        return `<div class="m-win f-win${opt.cls || ""}" style="left:${opt.x || 0}px;top:${opt.y || 0}px;width:${opt.w || W}px;height:${opt.h || H}px">
            <div class="m-bar f-bar">${lights()}<span class="f-nav">‹ ›</span><span class="m-title">${esc(st.title)}</span>${sortPill}<span class="f-seg">${seg}</span>${searchField}</div>
            ${tabs}
            <div class="f-wrap"><aside class="f-side">${side}</aside><div class="f-main">${search}<div class="f-content">${body}</div>${path}${status}</div></div>
        </div>`;
    }

    function infoWindow(title, rows, x, y, cls) {
        return `<div class="m-win m-pop ov${cls || ""}" style="left:${x}px;top:${y}px;width:170px"><div class="m-bar">${lights()}<span class="m-title">${esc(title)}</span></div><div class="m-pop-body">${rows.map(([k, v]) => `<p><span>${esc(k)}</span><b>${esc(v)}</b></p>`).join("")}</div></div>`;
    }

    function finderPanels(st) {
        const items = st.items;
        const selected = items.filter((i) => st.sel.includes(i.n));
        const info = (it) => [["種類", KIND[it.k] || ""], ["大小", fSize(it)], ["位置", st.title], ["修改日期", DATES[it.m ?? 4]]];
        switch (st.panel) {
            case "info":
                return selected.map((it, i) => infoWindow(`${it.n} 資訊`, info(it), 360 - i * 26, 54 + i * 34)).join("");
            case "inspector": {
                const total = selected.reduce((n, it) => n + (it.s || 0), 0);
                return infoWindow("檢閱器", [["項目", `${selected.length} 個`], ["種類", "多種"], ["大小", `${(total / 1000).toFixed(1)} MB`], ["標記", "可一起改"], ["權限", "可一起改"]], 360, 54, " is-inspector");
            }
            case "quicklook": {
                const it = selected[0] || items[0];
                const body = it.k === "img" ? '<div class="ql-img"></div>' : '<div class="ql-doc"><i></i><i></i><i></i><i></i><i></i></div>';
                return `<div class="m-win ql ov" style="left:150px;top:30px;width:270px;height:270px"><div class="m-bar">${lights()}<span class="m-title">${esc(it.n)}</span><span class="m-chip">用「預覽程式」打開</span></div>${body}</div>`;
            }
            case "goto":
                return `<div class="m-sheet m-goto ov"><b>前往檔案夾</b><span class="m-field">~/Library<i class="caret"></i></span><p class="m-sug">📁 ~/Library</p></div>`.replace("📁 ", "");
            case "connect":
                return overlaySheet({ title: "連接伺服器", field: "smb://nas.local", buttons: ["瀏覽", "連接"] });
            case "viewopts":
                return infoWindow("文件", [["圖像大小", "━━●━━"], ["格狀間距", "━●━━━"], ["文字大小", "12 點"], ["群組方式", "無"], ["排序方式", "名稱"]], 370, 40, " is-opts");
            default:
                return "";
        }
    }

    function finderScene(st) {
        let html = finderWindow(st);
        if (st.newWin) {
            html += finderWindow({ ...st, title: "最近項目", place: "recent", items: ITEMS.downloads, sel: [], panel: null, tabs: null, search: null, pathbar: false, statusbar: false, sortKey: null, group: false }, { x: 60, y: 46, w: 470, h: 280, cls: " ov is-front" });
        }
        html += finderPanels(st);
        for (const [i, name] of (st.opened || []).entries()) {
            const it = st.items.find((x) => x.n === name) || { n: name, k: "pdf" };
            const body = it.k === "img" ? '<div class="ql-img"></div>' : '<div class="ql-doc"><i></i><i></i><i></i><i></i></div>';
            html += `<div class="m-win ql ov" style="left:${200 + i * 40}px;top:${44 + i * 34}px;width:220px;height:200px"><div class="m-bar">${lights()}<span class="m-title">預覽程式 — ${esc(name)}</span></div>${body}</div>`;
        }
        if (st.term) html += termInset(st.term);
        html += overlaySheet(st.sheet) + overlayToast(st.toast);
        return html;
    }

    // ---------- 桌面（全系統、截圖） ----------

    const DOCK = [["finder", "◐", 1], ["notes", "≡", 2], ["safari", "◎", 1], ["chrome", "◉", 4], ["terminal", ">_", 3], ["vscode", "‹›", 6], ["settings", "⚙", 5]];
    const APP_TITLE = { finder: "Finder", notes: "備忘錄", safari: "Safari", chrome: "Google Chrome", terminal: "終端機", vscode: "Code", settings: "系統設定", textedit: "文字編輯" };

    function deskWinBody(w) {
        switch (w.app) {
            case "notes":
                return `<div class="d-notes"><div class="d-notes-list"><p class="is-on">購物清單</p><p>旅行計畫</p><p>讀書筆記</p></div><div class="d-notes-body"><b>${esc(w.doc || "購物清單")}</b><p>牛奶、雞蛋、麵包</p><p>洗衣精</p>${w.emojiCaret ? '<p>今天好開心<i class="caret"></i></p>' : ""}</div></div>`;
            case "safari":
            case "chrome":
                return `<div class="d-web"><span class="d-url">news.example.com</span><div class="d-page"><b></b><i></i><i></i><i></i></div></div>`;
            case "finder":
                return `<div class="d-finder">${ITEMS.downloads.slice(0, 4).map((it) => `<span>${fIcon(it)}<em>${esc(it.n)}</em></span>`).join("")}</div>`;
            case "terminal":
                return `<div class="d-term">${(w.lines || ["me@MacBook ~ % "]).map((l, i, all) => `<p>${esc(l)}${i === all.length - 1 && w.caret !== false ? '<i class="caret"></i>' : ""}</p>`).join("")}</div>`;
            case "settings":
                return `<div class="d-set"><p class="is-on">一般</p><p>外觀</p><p>鍵盤</p><p>通知</p></div>`;
            default:
                return "";
        }
    }

    function deskWin(w) {
        const cls = `${w.focus ? " is-focus" : ""}${w.fresh ? " ov" : ""}${w.shot ? " is-shot" : ""}`;
        return `<div class="m-win d-win${cls}" style="left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px"><div class="m-bar">${lights()}<span class="m-title">${esc(w.t)}</span></div><div class="m-body">${deskWinBody(w)}</div></div>`;
    }

    function menubar(st) {
        const app = st.app || "Finder";
        const input = st.input === "注音" ? "注" : "A";
        const help = st.helpMenu ? '<div class="d-menu ov"><span class="m-field">搜尋<i class="caret"></i></span><p>備忘錄 使用手冊</p></div>' : "";
        return `<div class="d-menubar"><span class="d-apple"></span><b>${esc(app)}</b><span>檔案</span><span>編輯</span><span>顯示方式</span><span>視窗</span><span class="${st.helpMenu ? "is-on" : ""}">輔助說明</span><span class="d-right"><span class="d-input${st.inputFresh ? " is-new" : ""}">${input}</span><span>◔</span><span>12月1日 週二 10:24</span></span>${help}</div>`;
    }

    function dock(st) {
        if (st.dock === false) return "";
        const running = new Set(st.running || []);
        const icons = DOCK.map(([id, g, c]) => `<span class="d-dk ic-app c${c}${running.has(id) ? " is-run" : ""}"><b>${g}</b></span>`).join("");
        const mins = (st.minimized || []).map(() => '<span class="d-dk d-min ov"><i></i></span>').join("");
        return `<div class="d-dock">${icons}<span class="d-sep"></span>${mins}<span class="d-dk d-trash"><b>⌫</b></span></div>`;
    }

    function missionLayout(wins, app) {
        const list = app ? wins.filter((w) => w.app === app) : wins;
        const cols = Math.min(list.length, 3);
        const cw = 150;
        return list.map((w, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const x = 280 - (cols * (cw + 20)) / 2 + col * (cw + 20) + 10;
            return `<div class="d-mc-win" style="left:${x}px;top:${app ? 100 + row * 120 : 120 + row * 110}px;width:${cw}px;height:96px">${deskWin({ ...w, x: 0, y: 0, w: cw, h: 96, focus: false })}<em>${esc(w.t)}</em></div>`;
        }).join("");
    }

    function desktopScene(st) {
        const wall = '<div class="d-wall"></div>';
        if (st.lock) {
            return `${wall}<div class="d-lock ov"><b>10:24</b><span>12月1日 星期二</span><i class="d-avatar"></i><span class="m-field">輸入密碼</span></div>`;
        }
        const space = st.space || 1;
        const wins = (st.wins || []).filter((w) => (w.sp || 1) === space && !w.hid && !w.min);
        if (st.mission) {
            const top = st.mission === "app" ? "" : `<div class="d-spaces"><span class="is-on">桌面 1</span><span>桌面 2</span><span>＋</span></div>`;
            return `${wall}<div class="d-mc ov">${top}${missionLayout(wins, st.mission === "app" ? (wins.find((w) => w.focus) || wins[0]).app : null)}</div>`;
        }
        let html = wall;
        if (st.full) {
            const w = wins.find((x) => x.focus) || wins[0];
            return `${wall}<div class="m-win d-win is-focus is-full ov" style="left:0;top:0;width:${W}px;height:${H}px"><div class="m-bar">${lights()}<span class="m-title">${esc(w.t)}</span></div><div class="m-body">${deskWinBody(w)}</div></div>`;
        }
        html += menubar(st);
        if (space !== 1) html += `<div class="d-space-label ov">桌面 ${space}</div>`;
        for (const f of st.files || []) html += `<div class="d-file${f.fresh ? " ov" : ""}" style="right:${f.r || 14}px;top:${f.t || 30}px">${fIcon({ k: "img", n: f.n })}<em>${esc(f.n)}</em></div>`;
        html += wins.map(deskWin).join("");
        html += dock(st);
        if (st.spotlight) html += `<div class="d-spot ov"><span>⌕</span><b>${esc(st.spotlight === true ? "" : st.spotlight)}</b><i class="caret"></i><em>Spotlight 搜尋</em></div>`;
        if (st.switcher) {
            const apps = st.switcher.apps;
            html += `<div class="d-switch ov">${apps.map((a, i) => `<span class="d-dk ic-app c${(DOCK.find((d) => d[0] === a) || [0, 0, 1])[2]}${i === st.switcher.i ? " is-pick" : ""}"><b>${(DOCK.find((d) => d[0] === a) || [0, "?"])[1]}</b></span>`).join("")}<em>${esc(APP_TITLE[apps[st.switcher.i]])}</em></div>`;
        }
        if (st.forceQuit) html += `<div class="m-win m-pop d-fq ov" style="left:170px;top:60px;width:220px"><div class="m-bar">${lights()}<span class="m-title">強制結束應用程式</span></div><div class="m-pop-body"><p class="is-sel">備忘錄</p><p>Safari</p><p>Google Chrome</p><p class="d-fq-btn"><span class="m-btn is-primary">強制結束</span></p></div></div>`;
        if (st.emoji) html += '<div class="d-emoji ov"><span class="m-field">搜尋</span><p>😀 😂 😍 👍 🎉 ❤️</p><p>🐶 🍎 ⚽️ ✈️ 💡 ✅</p></div>';
        if (st.inputHud) html += `<div class="d-hud ov"><b>${esc(st.input)}</b><span>輸入法</span></div>`;
        if (st.settings) html += `<div class="m-win m-pop ov" style="left:200px;top:70px;width:200px"><div class="m-bar">${lights()}<span class="m-title">${esc(st.settings)}</span></div><div class="m-pop-body"><p><span>預設帳號</span><b>iCloud</b></p><p><span>排序方式</span><b>編輯日期</b></p><p><span>字體大小</span><b>標準</b></p></div></div>`;
        if (st.shot === "flash") html += '<div class="d-flash"></div>';
        if (st.shot === "area" || st.shot === "areaMoved") {
            const box = st.shot === "area" ? { x: 120, y: 70, w: 230, h: 130 } : { x: 250, y: 120, w: 230, h: 130 };
            html += `<div class="d-area ov" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px"><em>${box.w * 2} × ${box.h * 2}</em></div><div class="d-cross ov" style="left:${box.x + box.w}px;top:${box.y + box.h}px">＋</div>`;
            if (st.shot === "areaMoved") html += '<div class="d-move ov">⟶</div>';
        }
        if (st.shot === "window") html += '<div class="d-cam ov" style="left:300px;top:120px">📷</div>'.replace("📷", "◉");
        if (st.shot === "toolbar") html += '<div class="d-shotbar ov"><span>▭</span><span>▢</span><span class="is-on">⬚</span><i></i><span>⏺▭</span><span>⏺⬚</span><i></i><span>選項 ▾</span><span class="m-btn is-primary">擷取</span></div>';
        if (st.thumb) html += '<div class="d-thumb ov"><div></div><em>螢幕截圖</em></div>';
        if (st.logout) html += overlaySheet({ title: "確定要結束所有應用程式並登出嗎？", body: "如果你不做任何動作，系統會在 60 秒後自動登出。", buttons: ["取消", "登出"] });
        if (st.term) html += termInset(st.term);
        html += overlaySheet(st.sheet) + overlayToast(st.toast);
        return html;
    }

    // ---------- 文字編輯 ----------

    const TEXT_LINES = ["今天的待辦事項", "Buy milk and eggs before dinner", "回覆客戶的報價信，確認交期", "週五前整理好照片資料夾"];

    function textWindow(st, opt = {}) {
        const fmt = st.fmt || {};
        const btn = (k, label) => `<span class="t-b${fmt[k] ? " is-on" : ""}">${label}</span>`;
        const find = st.find ? `<div class="t-find ov-in"><span class="m-field">${esc(st.find.q)}<i class="caret"></i></span><span>${esc(st.find.count)}</span><span>‹ ›</span><span class="m-btn">完成</span></div>` : "";
        return `<div class="m-win t-win${opt.cls || ""}" style="left:${opt.x || 0}px;top:${opt.y || 0}px;width:${opt.w || W}px;height:${opt.h || H}px">
            <div class="m-bar">${lights()}<span class="m-title">${esc(st.title)}${st.edited ? '<em class="t-edited"> — 已編輯</em>' : ""}</span></div>
            <div class="t-tools"><span class="t-font">蘋方-繁 ▾</span><span class="t-size">14 ▾</span>${btn("b", "<b>B</b>")}${btn("i", "<i>I</i>")}${btn("u", "<u>U</u>")}<span class="t-sp"></span><span>≡</span><span>☰</span></div>
            ${find}
            <div class="t-page">${linesHtml(st.lines, st)}</div>
        </div>`;
    }

    function textScene(st) {
        let html = textWindow(st);
        if (st.newWin) html += textWindow({ ...st, title: "未命名", lines: [""], carets: [{ l: 1, c: 0 }], sels: [], marks: [], edited: false, find: null }, { x: 60, y: 40, w: 440, h: 270, cls: " ov is-front" });
        if (st.dict) html += `<div class="t-dict ov" style="left:${st.dict.x || 150}px;top:${st.dict.y || 120}px"><b>${esc(st.dict.word)}</b><p>${esc(st.dict.text)}</p><em>字典</em></div>`;
        if (st.fonts) html += `<div class="m-win m-pop ov" style="left:330px;top:70px;width:200px"><div class="m-bar">${lights()}<span class="m-title">字體</span></div><div class="m-pop-body"><p class="is-sel">蘋方-繁</p><p>黑體-繁</p><p>Helvetica</p><p><span>大小</span><b>14</b></p></div></div>`;
        if (st.link) html += overlaySheet({ title: "加入連結", field: "https://", buttons: ["取消", "好"] });
        if (st.term) html += termInset(st.term);
        html += overlaySheet(st.sheet) + overlayToast(st.toast);
        return html;
    }

    // ---------- Chrome ----------

    const CR_TABS = [{ t: "今日焦點新聞", u: "news.example.com/today" }, { t: "天氣預報", u: "weather.example.com" }, { t: "購物清單", u: "shop.example.com/cart" }];

    function crPage(st) {
        switch (st.page) {
            case "newtab":
                return '<div class="cr-new"><b>Google</b><span class="cr-box">搜尋 Google 或輸入網址</span><div class="cr-tiles"><i></i><i></i><i></i><i></i></div></div>';
            case "history":
                return `<div class="cr-list"><b>瀏覽紀錄</b>${["今日焦點新聞", "天氣預報", "購物清單", "電影時刻表"].map((t, i) => `<p><span>${10 - i}:0${i}</span>${esc(t)}</p>`).join("")}</div>`;
            case "downloads":
                return `<div class="cr-list"><b>下載內容</b>${["發票.pdf", "照片.zip", "安裝檔.dmg"].map((t) => `<p><span>⤓</span>${esc(t)}<em>在 Finder 中顯示</em></p>`).join("")}</div>`;
            case "bookmarks":
                return `<div class="cr-list"><b>書籤</b>${["書籤列", "工作", "旅遊", "食譜"].map((t) => `<p><span>📁</span>${esc(t)}</p>`.replace("📁", "▤")).join("")}</div>`;
            case "source":
                return `<div class="cr-src">${['&lt;!DOCTYPE html&gt;', '&lt;html lang="zh-Hant"&gt;', '&lt;head&gt;', '  &lt;title&gt;今日焦點新聞&lt;/title&gt;', '&lt;/head&gt;', '&lt;body&gt;'].map((l, i) => `<p><span>${i + 1}</span>${l}</p>`).join("")}</div>`;
            case "clear":
                return '<div class="cr-page cr-dim"><b class="cr-h"></b><i></i><i></i></div><div class="m-sheet cr-clear ov"><b>清除瀏覽資料</b><p>時間範圍：過去 1 小時</p><p>☑ 瀏覽紀錄　☑ Cookie　☑ 快取</p><div class="m-sheet-btns"><span class="m-btn">取消</span><span class="m-btn is-primary">刪除資料</span></div></div>';
            case "article2":
                return '<div class="cr-page"><b class="cr-h">第 2 頁：更多新聞</b><i></i><i></i><i class="short"></i></div>';
            default: {
                const find = (t) => (st.find ? t.replace(st.find, `<mark>${esc(st.find)}</mark>`) : t);
                return `<div class="cr-page${st.inspect ? " is-inspect" : ""}"><b class="cr-h">${find("台北今天下雨，記得帶傘")}</b><p>${find("氣象局表示，下雨機率 80%，傍晚雨勢較大。")}</p><div class="cr-img"></div><p>${find("週末天氣轉好，適合出門。")}</p></div>`;
            }
        }
    }

    function chromeWindow(st, opt = {}) {
        const tabs = st.tabs.map((t, i) => `<span class="cr-tab${i === st.active ? " is-on" : ""}${(st.freshTab === i) ? " is-new" : ""}"><i class="cr-fav${st.loading && i === st.active ? " is-spin" : ""}"></i>${esc(t.t)}<em>×</em></span>`).join("");
        const url = st.tabs[st.active] ? st.tabs[st.active].u : "";
        const omni = st.urlSel ? `<span class="cr-url is-focus"><span class="sel">${esc(url)}</span></span>` : `<span class="cr-url">${st.page === "source" ? "view-source:" : ""}${esc(url)}${st.zoom && st.zoom !== 100 ? `<em class="cr-zoom">${st.zoom}%</em>` : ""}</span>`;
        const bars = st.bookmarksBar ? '<div class="cr-bm ov-in"><span>▤ 工作</span><span>▤ 旅遊</span><span>★ 食譜</span><span>★ 新聞</span></div>' : "";
        const find = st.find ? `<div class="cr-find ov"><span class="m-field">${esc(st.find)}<i class="caret"></i></span><span>1/2</span><span>⌃ ⌄ ×</span></div>` : "";
        const dev = st.devtools ? `<div class="cr-dev ov-in"><div class="cr-dev-tabs"><span class="${st.devtools === "elements" ? "is-on" : ""}">元素</span><span class="${st.devtools === "console" ? "is-on" : ""}">主控台</span><span>來源</span><span>網路</span></div>${st.devtools === "console" ? '<p>&gt; <i class="caret"></i></p>' : `<p>&lt;body&gt;</p><p class="${st.inspect ? "is-sel" : ""}">  &lt;h1&gt;台北今天下雨…&lt;/h1&gt;</p><p>  &lt;p&gt;…&lt;/p&gt;</p>`}</div>` : "";
        const star = st.star ? '<span class="cr-star is-on">★</span>' : '<span class="cr-star">☆</span>';
        const zoomScale = st.zoom ? st.zoom / 100 : 1;
        return `<div class="m-win cr-win${st.incognito ? " is-incog" : ""}${opt.cls || ""}" style="left:${opt.x || 0}px;top:${opt.y || 0}px;width:${opt.w || W}px;height:${opt.h || H}px">
            <div class="cr-strip">${lights()}${tabs}<span class="cr-plus">＋</span></div>
            <div class="cr-tool"><span>‹ › ${st.loading ? "×" : "↻"}</span>${omni}${star}<span class="cr-me">●</span></div>
            ${bars}
            <div class="cr-view${dev ? " has-dev" : ""}"><div class="cr-zoomwrap" style="transform:scale(${zoomScale})">${crPage(st)}</div>${find}${dev}</div>
        </div>`;
    }

    function chromeScene(st) {
        if (st.closed) return `<div class="d-wall"></div>${menubar({ app: "Google Chrome" })}${dock({ running: ["finder", "chrome"] })}${overlayToast(st.toast)}`;
        let html = chromeWindow(st);
        if (st.newWin) html += chromeWindow({ ...st, tabs: [{ t: "新分頁", u: "" }], active: 0, page: "newtab", incognito: st.newWin === "incognito", find: null, devtools: null, bookmarksBar: false, star: false, freshTab: null }, { x: 70, y: 40, w: 440, h: 280, cls: " ov is-front" });
        if (st.tabSearch) html += `<div class="cr-ts ov"><span class="m-field">搜尋分頁<i class="caret"></i></span>${st.tabs.map((t) => `<p>${esc(t.t)}</p>`).join("")}</div>`;
        if (st.bookmarkPop) html += '<div class="cr-bpop ov"><b>已加入書籤</b><span class="m-field">台北今天下雨…</span><p>資料夾：書籤列</p><span class="m-btn is-primary">完成</span></div>';
        html += overlaySheet(st.sheet) + overlayToast(st.toast);
        return html;
    }

    // ---------- VS Code ----------

    const CODE = {
        "app.js": ['const users = ["小明", "小華", "阿美"];', "", "function greet(name) {", '  const message = "你好，" + name;', "  console.log(message);", "  return message;", "}", "", "users.forEach(greet);"],
        "style.css": ["body {", "  margin: 0;", "  font-family: sans-serif;", "}", "", ".title {", "  color: #245b48;", "}"],
        "README.md": ["# 我的專案", "", "練習用的小網站。", "", "## 怎麼開始", "", "1. 打開 index.html"]
    };

    function classifyCode(text, n) {
        const cls = new Array(n).fill("");
        const chars = Array.from(text);
        const str = chars.join("");
        const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b(const|let|var|function|return|if|else|for|of|new)\b|(#[\w-]+|\b\d+\b)|([A-Za-z_]\w*)(?=\()|(^\s*[.#]?[\w-]+(?=\s*\{))|(^#+ .*$)/g;
        let m;
        // 以 UTF-16 位置對到字元位置
        const map = [];
        let u = 0;
        chars.forEach((ch, i) => {
            for (let k = 0; k < ch.length; k += 1) map[u + k] = i;
            u += ch.length;
        });
        while ((m = re.exec(str))) {
            const kind = m[1] ? "c-com" : m[2] ? "c-str" : m[3] ? "c-kw" : m[4] ? "c-num" : m[5] ? "c-fn" : m[6] ? "c-kw" : "c-kw";
            const from = map[m.index];
            const to = m.index + m[0].length >= str.length ? n : map[m.index + m[0].length];
            for (let i = from; i < to; i += 1) cls[i] = kind;
            if (!m[0].length) re.lastIndex += 1;
        }
        return cls;
    }

    function codeEditor(st, file, opt = {}) {
        const lines = file === st.file ? st.code : CODE[file];
        const folded = st.folded;
        let shown = lines;
        let lineClass = (l) => ((st.hiLine === l) ? " is-hi" : "") + ((st.carets || []).some((c) => c.l === l) && file === st.file ? " is-cur" : "");
        if (folded) {
            shown = [lines[0], "", "function greet(name) { ⋯", "", "users.forEach(greet);"];
            lineClass = () => "";
        }
        const sub = file === st.file ? st : { carets: [], sels: [], marks: [] };
        const wrap = st.wrap ? " is-wrap" : "";
        const crumbs = `<div class="vc-crumb">src › ${esc(file)}${file === "app.js" ? " › greet" : ""}</div>`;
        const find = st.findWidget && file === st.file ? `<div class="vc-find ov"><span class="m-field">${esc(st.findWidget.q)}<i class="caret"></i></span><span>${esc(st.findWidget.count)}</span>${st.findWidget.replace ? `<span class="m-field">${esc(st.findWidget.replace)}</span>` : ""}</div>` : "";
        return `<div class="vc-ed${opt.focus === false ? " is-blur" : ""}">${crumbs}<div class="vc-code${wrap}">${linesHtml(shown, sub, { numbers: true, classify: file.endsWith(".md") ? null : classifyCode, lineClass })}</div>${find}</div>`;
    }

    function vscodeScene(st) {
        if (st.zen) {
            return `<div class="vc-zen ov">${codeEditor(st, st.file)}</div>${overlayToast(st.toast)}`;
        }
        const act = ["explorer", "search", "git", "ext"].map((k, i) => `<span class="${st.side === k ? "is-on" : ""}">${["▤", "⌕", "⑂", "▦"][i]}</span>`).join("");
        let side = "";
        if (st.side === "explorer") side = `<b>檔案總管</b><p>▾ 我的專案</p><p class="i1">▾ src</p>${["app.js", "style.css", "README.md"].map((f) => `<p class="i2${st.file === f ? " is-on" : ""}">${esc(f)}</p>`).join("")}`;
        if (st.side === "search") side = `<b>搜尋</b><span class="m-field">${esc(st.searchQ || "")}<i class="caret"></i></span>${st.replaceField ? '<span class="m-field">取代</span>' : ""}${st.searchQ ? '<p>app.js <em>3</em></p><p class="i1">const <mark>message</mark> = …</p><p class="i1">console.log(<mark>message</mark>)</p>' : ""}`;
        if (st.side === "git") side = '<b>原始檔控制</b><span class="m-field">訊息</span><p>變更 <em>2</em></p><p class="i1">app.js <em>M</em></p><p class="i1">style.css <em>M</em></p>';
        if (st.side === "ext") side = '<b>擴充功能</b><span class="m-field">搜尋擴充功能</span><p>▦ Prettier</p><p>▦ ESLint</p><p>▦ Live Server</p>';
        const tabs = st.tabs.map((t) => `<span class="${t === st.file ? "is-on" : ""}${t === st.freshTab ? " is-new" : ""}">${esc(t)}<em>×</em></span>`).join("");
        const preview = st.preview ? '<div class="vc-ed vc-prev ov"><div class="vc-crumb">預覽 README.md</div><div class="vc-md"><b>我的專案</b><p>練習用的小網站。</p><strong>怎麼開始</strong><p>1. 打開 index.html</p></div></div>' : "";
        const split = st.split ? codeEditor(st, st.splitFile || st.file, { focus: st.focusGroup === 2 }) : "";
        let main;
        if (st.page === "settings") main = '<div class="vc-ed vc-page"><div class="vc-crumb">設定</div><span class="m-field">搜尋設定</span><p><b>Editor: Font Size</b> 14</p><p><b>Editor: Tab Size</b> 2</p><p><b>Files: Auto Save</b> off</p></div>';
        else if (st.page === "keys") main = '<div class="vc-ed vc-page"><div class="vc-crumb">鍵盤快速鍵</div><span class="m-field">搜尋按鍵繫結關係</span><p><b>命令選擇區</b> ⇧⌘P</p><p><b>快速開啟</b> ⌘P</p><p><b>切換側邊欄</b> ⌘B</p></div>';
        else main = codeEditor(st, st.file, { focus: st.focusGroup !== 2 }) + split + preview;
        const panel = st.panel ? `<div class="vc-panel ov-in"><div><span class="${st.panel === "terminal" ? "is-on" : ""}">終端機</span><span class="${st.panel === "problems" ? "is-on" : ""}">問題</span><span>輸出</span></div><p>me@MacBook 我的專案 % npm run dev</p><p class="dim">伺服器已啟動：http://localhost:5173</p></div>` : "";
        const cur = (st.carets || [])[0] || { l: 1, c: 0 };
        let html = `<div class="m-win vc-win" style="left:0;top:0;width:${W}px;height:${H}px">
            <div class="m-bar vc-bar">${lights()}<span class="m-title">${esc(st.file)} — 我的專案</span></div>
            <div class="vc-wrap"><div class="vc-act">${act}<span class="vc-gear">⚙</span></div>${st.side ? `<div class="vc-side ov-in">${side}</div>` : ""}
            <div class="vc-main"><div class="vc-tabs">${tabs}</div><div class="vc-eds">${main}</div>${panel}</div></div>
            <div class="vc-status"><span>⑂ main</span><span>第 ${cur.l} 行，第 ${cur.c + 1} 欄</span><span>UTF-8</span><span>${st.file.endsWith(".css") ? "CSS" : st.file.endsWith(".md") ? "Markdown" : "JavaScript"}</span></div>
        </div>`;
        if (st.palette) {
            const p = st.palette;
            html += `<div class="vc-pal ov"><span class="m-field">${esc(p.q)}<i class="caret"></i></span>${p.items.map((it, i) => `<p class="${i === 0 ? "is-on" : ""}">${esc(it[0])}${it[1] ? `<em>${esc(it[1])}</em>` : ""}</p>`).join("")}</div>`;
        }
        if (st.rename) html += `<div class="vc-rename ov" style="left:${st.rename.x}px;top:${st.rename.y}px"><span class="m-field"><span class="sel">${esc(st.rename.word)}</span><i class="caret"></i></span><em>Enter 重新命名</em></div>`;
        if (st.bulb) html += `<div class="vc-bulb ov" style="left:120px;top:150px"><b>💡</b><p>轉換成範本字串</p><p>擷取成常數</p></div>`.replace("💡", "✦");
        html += overlayToast(st.toast);
        return html;
    }

    // ---------- 終端機 ----------

    const PROMPT = "me@MacBook ~ % ";

    function termLines(st) {
        return st.lines.map((l) => {
            const t = typeof l === "string" ? { t: l } : l;
            return `<p class="tm-${t.c || "out"}">${esc(t.t)}</p>`;
        }).join("");
    }

    function termPrompt(st) {
        if (st.running) return st.caretIdle ? '<p><i class="caret"></i></p>' : "";
        const caret = st.caret === undefined || st.caret === null ? Array.from(st.input).length : st.caret;
        return `<p class="tm-in"><span class="tm-pr">${esc(st.prompt || PROMPT)}</span>${rich(st.input, { carets: [caret] })}</p>`;
    }

    function termPane(st) {
        const search = st.search ? `<p class="tm-in">(reverse-i-search)\`${esc(st.search.q)}': ${esc(st.search.hit)}<i class="caret"></i></p>` : termPrompt(st);
        return `<div class="tm-pane" style="font-size:${12 * (st.font || 1)}px">${termLines(st)}${search}${st.scrollHint ? '<p class="tm-hint">（往上捲還看得到剛剛的內容）</p>' : ""}</div>`;
    }

    function terminalScene(st) {
        const tabs = st.tabs && st.tabs.length > 1 ? `<div class="tm-tabs">${st.tabs.map((t, i) => `<span class="${i === st.tabs.length - 1 ? "is-on is-new" : ""}">${esc(t)}</span>`).join("")}</div>` : "";
        const body = st.split ? `<div class="tm-split">${termPane(st)}<div class="tm-pane is-new" style="font-size:${12 * (st.font || 1)}px"><p class="tm-in"><span class="tm-pr">${PROMPT}</span><i class="caret"></i></p></div></div>` : termPane(st);
        let html = `<div class="m-win tm-win" style="left:0;top:0;width:${W}px;height:${H}px"><div class="m-bar tm-bar">${lights()}<span class="m-title">me — -zsh — 80×24</span></div>${tabs}${body}</div>`;
        if (st.newWin) html += `<div class="m-win tm-win ov is-front" style="left:80px;top:50px;width:420px;height:250px"><div class="m-bar tm-bar">${lights()}<span class="m-title">me — -zsh</span></div><div class="tm-pane"><p class="tm-out">Last login: Tue Dec  1 10:24 on ttys001</p><p class="tm-in"><span class="tm-pr">${PROMPT}</span><i class="caret"></i></p></div></div>`;
        html += overlayToast(st.toast);
        return html;
    }

    // 疊在其他場景上的小終端機（例如在 Finder 旁邊打 chflags）
    function termInset(t) {
        const lines = (t.lines || []).map((l) => `<p class="tm-out">${esc(l)}</p>`).join("");
        const input = t.input !== undefined ? `<p class="tm-in"><span class="tm-pr">${PROMPT}</span>${esc(t.input)}<i class="caret"></i></p>` : "";
        return `<div class="m-win tm-win tm-inset" style="left:${t.x ?? 250}px;top:${t.y ?? 200}px;width:${t.w || 300}px;height:${t.h || 120}px"><div class="m-bar tm-bar">${lights()}<span class="m-title">終端機</span></div><div class="tm-pane">${lines}${input}</div></div>`;
    }

    // ---------- 預設狀態 ----------

    const DEFAULTS = {
        finder: { title: "文件", place: "docs", view: "icon", items: ITEMS.docs, showHidden: false, sel: [], rename: null, expand: [], sortKey: null, group: false, pathbar: false, statusbar: false, tabs: null, panel: null, sheet: null, opened: null, term: null, toast: null, search: null, newWin: false, fresh: [] },
        desktop: {
            app: "備忘錄", input: "ABC", running: ["finder", "notes", "safari"], dock: true, minimized: [], space: 1,
            wins: [
                { id: "safari", app: "safari", t: "Safari", x: 40, y: 60, w: 270, h: 190 },
                { id: "notes", app: "notes", t: "備忘錄", x: 190, y: 34, w: 310, h: 210, focus: true }
            ],
            files: []
        },
        text: { title: "筆記.txt", edited: false, lines: TEXT_LINES, carets: [{ l: 2, c: 9 }], sels: [], marks: [], fmt: {}, find: null },
        chrome: { tabs: CR_TABS, active: 0, page: "article", zoom: 100, star: false, bookmarksBar: false, find: null, devtools: null },
        vscode: { side: "explorer", file: "app.js", tabs: ["app.js", "style.css"], code: CODE["app.js"], carets: [{ l: 4, c: 8 }], sels: [], marks: [], panel: null, split: false, focusGroup: 1 },
        terminal: { lines: [{ t: "Last login: Tue Dec  1 10:20 on ttys000", c: "dim" }, { t: PROMPT + "ls", c: "cmd" }, { t: "Desktop    Documents  Downloads  Pictures", c: "out" }], input: "", caret: null, font: 1 }
    };

    const RENDER = { finder: finderScene, desktop: desktopScene, text: textScene, chrome: chromeScene, vscode: vscodeScene, terminal: terminalScene };

    function resolve(scene, ...patches) {
        const state = { ...DEFAULTS[scene] };
        for (const p of patches) Object.assign(state, p || {});
        return state;
    }

    function render(scene, state) {
        const fn = RENDER[scene] || RENDER.desktop;
        return `<div class="scene sc-${scene}">${fn(state)}</div>`;
    }

    root.MacKeysStage = { W, H, DEFAULTS, ITEMS, CODE, PROMPT, TEXT_LINES, CR_TABS, resolve, render, scenes: Object.keys(RENDER) };
})(typeof self !== "undefined" ? self : this);
