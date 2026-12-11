/*
 * Mac 快速鍵：每個快速鍵的執行前／執行後效果資料（查詢的預覽、鍵盤的效果膠捲、練習答完都用）。
 * 每一筆用「分類＋按鍵」（或「分類＋指令」）對到快速鍵，所以使用者自己新增的、只要分類和按鍵一樣也會套用。
 * 欄位：scene（場景）、base（前後共用）、before、after（只寫跟場景預設不同的地方）、
 *       press（範圍按鍵要示範哪一組，例如 ⌘1～4 示範 ⌘2）、say（執行後的說明）。
 * 沒有在這裡的快速鍵，畫面會用分類的預設場景加文字說明（標「示意」）。
 */
(function (root) {
    "use strict";

    const S = root.MacKeysStage;
    const list = [];
    const k = (app, keys, scene, spec) => list.push({ app, keys, scene, ...spec });
    const c = (app, cmd, scene, spec) => list.push({ app, cmd, scene, ...spec });

    const DOCS = S.ITEMS.docs;
    const without = (items, ...names) => items.filter((i) => !names.includes(i.n));
    const plus = (items, ...extra) => [...items, ...extra];
    const P = S.PROMPT;

    // ---------- Finder ----------
    const zips = plus(without(DOCS, "資料.zip"), { n: "照片A.zip", k: "zip", m: 0, s: 8000 }, { n: "照片B.zip", k: "zip", m: 0, s: 9000 });
    k("finder", "cmd+o", "finder", {
        base: {},
        before: { items: zips, sel: ["照片A.zip", "照片B.zip"] },
        after: { items: plus(zips, { n: "照片A", k: "folder", m: 0 }, { n: "照片B", k: "folder", m: 0 }), sel: ["照片A", "照片B"], fresh: ["照片A", "照片B"], toast: "兩個 zip 一次解壓縮好了" },
        say: "選幾個就開幾個；zip 會直接解壓縮成資料夾"
    });
    k("finder", "cmd+delete", "finder", {
        before: { sel: ["筆記.txt"] },
        after: { items: without(DOCS, "筆記.txt"), toast: "「筆記.txt」已丟到垃圾桶" }
    });
    k("finder", "shift+cmd+.", "finder", {
        after: { showHidden: true, fresh: [".DS_Store", ".config"] },
        say: "隱藏檔變成半透明出現；再按一次就藏回去"
    });
    k("finder", "alt+up", "finder", {
        base: { view: "list" },
        before: { sel: ["筆記.txt"] },
        after: { sel: ["專案"] },
        say: "選到最上面的項目（待確認：照你筆記的意思示意）"
    });
    k("finder", "alt+down", "finder", {
        base: { view: "list" },
        before: { sel: ["專案"] },
        after: { sel: ["筆記.txt"] },
        say: "選到最下面的項目（待確認：照你筆記的意思示意）"
    });
    k("finder", "cmd+i", "finder", {
        base: { sel: ["報告.pdf", "預算.xlsx"] },
        after: { panel: "info" },
        say: "選兩個就開兩個資訊視窗，一個一個看"
    });
    k("finder", "alt+cmd+i", "finder", {
        base: { sel: ["報告.pdf", "預算.xlsx"] },
        after: { panel: "inspector" },
        say: "選幾個都只開一個檢閱器，合計大小、可以一起改"
    });
    k("finder", "cmd+1~4", "finder", {
        press: "cmd+2",
        after: { view: "list" },
        say: "⌘1 圖示、⌘2 列表、⌘3 直欄、⌘4 圖庫（這裡示範 ⌘2）"
    });
    const sortDemo = (n, key, label) => k("finder", `ctrl+cmd+${n}`, "finder", {
        before: { sortKey: key === "name" ? "modified" : "name" },
        after: { sortKey: key },
        say: `改成依${label}排（待確認：新版 macOS 這組可能是「群組方式」）`
    });
    sortDemo(1, "name", "名稱");
    sortDemo(2, "kind", "種類");
    sortDemo(3, "opened", "上次打開日期");
    sortDemo(4, "added", "加入日期");
    sortDemo(5, "modified", "修改日期");
    sortDemo(6, "size", "大小");
    sortDemo(7, "tag", "標記");
    k("finder", "ctrl+alt+cmd+1~7", "finder", {
        press: "ctrl+alt+cmd+2",
        before: { sortKey: "name" },
        after: { sortKey: "kind" },
        say: "1 名稱、2 種類、3 上次打開、4 加入、5 修改、6 大小、7 標記（這裡示範 2）"
    });
    k("finder", "ctrl+cmd+0", "finder", { after: { group: true }, say: "依種類分成一組一組" });
    k("finder", "shift+cmd+n", "finder", {
        after: { items: plus(DOCS, { n: "未命名檔案夾", k: "folder", m: 0 }), sel: ["未命名檔案夾"], rename: "未命名檔案夾", fresh: ["未命名檔案夾"] },
        say: "新資料夾出現，直接打名字"
    });
    k("finder", "cmd+d", "finder", {
        before: { sel: ["報告.pdf"] },
        after: { items: plus(DOCS, { n: "報告 拷貝.pdf", k: "pdf", m: 0, s: 2400 }), sel: ["報告 拷貝.pdf"], fresh: ["報告 拷貝.pdf"] }
    });
    k("finder", "return", "finder", { base: { sel: ["報告.pdf"] }, after: { rename: "報告.pdf" }, say: "檔名變成可以改，副檔名不會被選到" });
    k("finder", "space", "finder", { base: { sel: ["封面.png"] }, after: { panel: "quicklook" }, say: "不用打開 App 就能看；再按一次空白鍵關掉" });
    k("finder", "cmd+down", "finder", {
        before: { sel: ["專案"] },
        after: { title: "專案", place: null, items: S.ITEMS.project }
    });
    k("finder", "alt+cmd+v", "finder", {
        before: { toast: "剛剛在「下載項目」對 報告.pdf 按了 ⌘C", items: without(DOCS, "報告.pdf") },
        after: { items: DOCS, sel: ["報告.pdf"], fresh: ["報告.pdf"], toast: "搬過來了，原本的位置不會留" }
    });
    k("finder", "alt+cmd+c", "finder", { base: { sel: ["報告.pdf"] }, after: { toast: "已拷貝：/Users/me/Documents/報告.pdf" } });
    k("finder", "shift+cmd+delete", "finder", {
        base: { title: "垃圾桶", place: null, items: S.ITEMS.trash },
        after: { sheet: { title: "確定要永久清除垃圾桶裡的項目嗎？", body: "清除之後就不能還原。", buttons: ["取消", "清空垃圾桶"] } }
    });
    k("finder", "alt+shift+cmd+delete", "finder", {
        base: { title: "垃圾桶", place: null },
        before: { items: S.ITEMS.trash },
        after: { items: [], toast: "垃圾桶清空了（沒有問）" }
    });
    k("finder", "alt+cmd+delete", "finder", {
        base: { sel: ["筆記.txt"] },
        after: { sheet: { title: "確定要刪除「筆記.txt」嗎？", body: "這個項目會立即刪除，不能還原。", buttons: ["取消", "刪除"] } }
    });
    k("finder", "cmd+j", "finder", { after: { panel: "viewopts" } });
    k("finder", "alt+cmd+p", "finder", { after: { pathbar: true }, say: "下方出現路徑列，看得到在哪一層" });
    k("finder", "cmd+/", "finder", { after: { statusbar: true } });
    k("finder", "right", "finder", { base: { view: "list", sel: ["專案"] }, after: { expand: ["專案"] } });
    k("finder", "left", "finder", { base: { view: "list", sel: ["專案"] }, before: { expand: ["專案"] } });
    k("finder", "alt+right", "finder", { base: { view: "list", sel: ["專案"] }, after: { expand: ["專案", "素材"] }, say: "連裡面的資料夾也一起展開" });
    k("finder", "alt+left", "finder", { base: { view: "list", sel: ["專案"] }, before: { expand: ["專案", "素材"] } });
    k("finder", "shift+cmd+g", "finder", { after: { panel: "goto" }, say: "直接打路徑，可以用 Tab 補完" });
    k("finder", "cmd+up", "finder", {
        before: { title: "專案", place: null, items: S.ITEMS.project },
        after: { sel: ["專案"] }
    });
    k("finder", "ctrl+cmd+up", "finder", {
        base: { title: "專案", place: null, items: S.ITEMS.project },
        after: { newWin: true },
        say: "在新視窗打開上一層"
    });
    k("finder", "cmd+[", "finder", {
        before: { title: "下載項目", place: "downloads", items: S.ITEMS.downloads },
        say: "回到剛剛的資料夾"
    });
    k("finder", "cmd+]", "finder", {
        after: { title: "下載項目", place: "downloads", items: S.ITEMS.downloads }
    });
    const goTo = (keys, title, place, items) => k("finder", keys, "finder", { after: { title, place, items } });
    goTo("shift+cmd+h", "me", null, S.ITEMS.home);
    goTo("shift+cmd+d", "桌面", "desktop", S.ITEMS.desktop);
    k("finder", "shift+cmd+o", "finder", { before: { title: "下載項目", place: "downloads", items: S.ITEMS.downloads }, after: { title: "文件", place: "docs", items: DOCS } });
    goTo("alt+cmd+l", "下載項目", "downloads", S.ITEMS.downloads);
    goTo("shift+cmd+a", "應用程式", "apps", S.ITEMS.apps);
    goTo("shift+cmd+f", "最近項目", "recent", S.ITEMS.downloads);
    k("finder", "cmd+n", "finder", { after: { newWin: true } });
    k("finder", "cmd+t", "finder", { before: { tabs: null }, after: { tabs: ["文件", "文件"], tabsNew: true } });
    k("finder", "cmd+f", "finder", { after: { search: "" }, say: "搜尋欄打開，可以選搜整台 Mac 或只搜這個資料夾" });
    k("finder", "cmd+k", "finder", { after: { panel: "connect" } });
    k("finder", "cmd+l", "finder", {
        before: { sel: ["報告.pdf"] },
        after: { items: plus(DOCS, { n: "報告.pdf 替身", k: "pdf", m: 0, s: 1, alias: true }), sel: ["報告.pdf 替身"], fresh: ["報告.pdf 替身"] },
        say: "替身是捷徑，打開它等於打開原本的檔案"
    });
    k("finder", "alt+cmd+a", "finder", { before: { sel: ["專案", "報告.pdf", "預算.xlsx", "封面.png"] } });

    // ---------- 全系統（桌面） ----------
    const D = S.DEFAULTS.desktop.wins;
    const notes2 = [D[0], { id: "notes2", app: "notes", t: "備忘錄 — 旅行計畫", doc: "旅行計畫", x: 120, y: 80, w: 300, h: 200 }, { ...D[1], focus: true }];
    k("system", "cmd+space", "desktop", { after: { spotlight: true }, say: "打 App 名稱或檔名，按 return 打開" });
    k("system", "cmd+tab", "desktop", { after: { switcher: { apps: ["notes", "safari", "finder"], i: 1 } }, say: "按住 ⌘ 繼續按 Tab 往下選，放開就切過去" });
    k("system", "cmd+`", "desktop", {
        before: { wins: notes2 },
        after: { wins: [D[0], { ...D[1], focus: false }, { ...notes2[1], focus: true }] },
        say: "同一個 App 的另一個視窗跑到前面"
    });
    k("system", "cmd+h", "desktop", { after: { wins: [{ ...D[0], focus: true }, { ...D[1], hid: true }], app: "Safari" }, say: "備忘錄藏起來了，按 Dock 圖示就回來" });
    k("system", "alt+cmd+h", "desktop", { after: { wins: [{ ...D[0], hid: true }, D[1]] }, say: "只留下目前的 App" });
    k("system", "cmd+m", "desktop", { after: { wins: [{ ...D[0], focus: true }, { ...D[1], min: true }], minimized: [1], app: "Safari" }, say: "視窗縮到 Dock 右邊" });
    k("system", "cmd+w", "desktop", { after: { wins: [D[0]], toast: "視窗關了，App 還開著（Dock 下面還有小點）" } });
    k("system", "alt+cmd+w", "desktop", { before: { wins: notes2 }, after: { wins: [D[0]], toast: "備忘錄的視窗全部關掉" } });
    k("system", "cmd+q", "desktop", { after: { wins: [{ ...D[0], focus: true }], running: ["finder", "safari"], app: "Safari", toast: "備忘錄結束了（Dock 下面的小點也不見）" } });
    k("system", "alt+cmd+esc", "desktop", { after: { forceQuit: true }, say: "App 卡住時用，選它按「強制結束」" });
    k("system", "cmd+,", "desktop", { after: { settings: "備忘錄 設定" } });
    k("system", "ctrl+cmd+f", "desktop", { after: { full: true }, say: "視窗佔滿整個螢幕，選單列與 Dock 藏起來" });
    k("system", "ctrl+up", "desktop", { after: { mission: true }, say: "所有視窗攤開，上面可以換桌面" });
    k("system", "ctrl+down", "desktop", { before: { wins: notes2 }, after: { wins: notes2, mission: "app" }, say: "只攤開目前這個 App 的視窗" });
    const space2 = [...D.map((w) => ({ ...w, sp: 1 })), { id: "chrome", app: "chrome", t: "Google Chrome", x: 110, y: 40, w: 340, h: 220, focus: true, sp: 2 }];
    k("system", "ctrl+left", "desktop", { base: { wins: space2 }, before: { space: 2, app: "Google Chrome" }, after: { space: 1 }, say: "滑到左邊的桌面" });
    k("system", "ctrl+right", "desktop", { base: { wins: space2 }, before: { space: 1 }, after: { space: 2, app: "Google Chrome" }, say: "滑到右邊的桌面" });
    k("system", "alt+cmd+d", "desktop", { after: { dock: false }, say: "Dock 藏起來，滑鼠移到最下面才出現" });
    k("system", "ctrl+cmd+q", "desktop", { after: { lock: true } });
    k("system", "shift+cmd+q", "desktop", { after: { logout: true } });
    k("system", "ctrl+space", "desktop", { before: { input: "ABC" }, after: { input: "注音", inputHud: true, inputFresh: true }, say: "右上角從 A 變成「注」" });
    k("system", "ctrl+cmd+space", "desktop", { base: { wins: [D[0], { ...D[1], emojiCaret: true }] }, after: { emoji: true } });
    k("system", "shift+cmd+/", "desktop", { after: { helpMenu: true }, say: "可以直接搜尋選單裡的功能" });

    // 常用編輯：用文字編輯場景示範
    const L2 = "Buy milk and eggs before dinner";
    const TL = S.TEXT_LINES;
    const withLine = (n, text) => TL.map((t, i) => (i === n - 1 ? text : t));
    const selMilk = { sels: [{ l1: 2, c1: 4, l2: 2, c2: 8 }], carets: [] };
    k("system", "cmd+c", "text", { base: selMilk, after: { toast: "已拷貝「milk」（原本的字還在）" } });
    k("system", "cmd+x", "text", { before: selMilk, after: { lines: withLine(2, "Buy  and eggs before dinner"), carets: [{ l: 2, c: 4 }], edited: true, toast: "已剪下「milk」，可以貼到別的地方" } });
    k("system", "cmd+v", "text", {
        before: { lines: withLine(2, "Buy  and eggs before dinner"), carets: [{ l: 2, c: 4 }], toast: "剪貼簿裡是「milk」" },
        after: { lines: TL, carets: [{ l: 2, c: 8 }], edited: true }
    });
    k("system", "cmd+z", "text", {
        before: { lines: withLine(2, "Buy milk  eggs before dinner"), carets: [{ l: 2, c: 9 }], edited: true, toast: "剛剛不小心刪掉了 and" },
        after: { carets: [{ l: 2, c: 12 }], edited: true },
        say: "回到上一步，and 回來了"
    });
    k("system", "shift+cmd+z", "text", {
        before: { carets: [{ l: 2, c: 12 }], edited: true },
        after: { lines: withLine(2, "Buy milk  eggs before dinner"), carets: [{ l: 2, c: 9 }], edited: true },
        say: "還原之後反悔，再做一次"
    });
    k("system", "cmd+a", "text", { after: { sels: [{ l1: 1, c1: 0, l2: 4, c2: 11 }], carets: [] } });
    const hits = [{ l: 1, c1: 2, c2: 3, s: "hit" }, { l: 3, c1: 4, c2: 5, s: "hit" }];
    k("system", "cmd+f", "text", { after: { find: { q: "的", count: "2 個符合" }, marks: hits } });
    k("system", "cmd+g", "text", {
        base: { find: { q: "的", count: "2 個符合" } },
        before: { marks: [{ ...hits[0], s: "cur" }, hits[1]] },
        after: { marks: [hits[0], { ...hits[1], s: "cur" }] }
    });
    k("system", "shift+cmd+g", "text", {
        base: { find: { q: "的", count: "2 個符合" } },
        before: { marks: [hits[0], { ...hits[1], s: "cur" }] },
        after: { marks: [{ ...hits[0], s: "cur" }, hits[1]] }
    });
    k("system", "cmd+s", "text", { before: { edited: true }, after: { edited: false, toast: "已儲存" }, say: "標題後面的「已編輯」不見了" });
    k("system", "shift+cmd+s", "text", { after: { sheet: { title: "另存新檔", field: "筆記 拷貝.txt", buttons: ["取消", "儲存"] } } });
    k("system", "cmd+p", "text", { after: { sheet: { title: "列印", body: "印表機：辦公室印表機　份數：1　頁數：全部", buttons: ["取消", "列印"] } } });
    k("system", "cmd+o", "text", { after: { sheet: { title: "開啟", body: "最近使用：報告.pdf、預算.xlsx、筆記.txt", buttons: ["取消", "打開"] } } });
    k("system", "cmd+n", "text", { after: { newWin: true } });
    k("system", "alt+shift+cmd+v", "text", {
        before: { carets: [{ l: 4, c: 11 }], toast: "剪貼簿：網頁上的紅色粗體「重要」" },
        after: { lines: withLine(4, "週五前整理好照片資料夾重要"), carets: [{ l: 4, c: 13 }], edited: true, toast: "只貼上文字，格式跟著這份文件" }
    });

    // ---------- 截圖 ----------
    k("screenshot", "shift+cmd+3", "desktop", { after: { shot: "flash", thumb: true, files: [{ n: "螢幕截圖 10.24.png", fresh: true }] }, say: "右下角先出現縮圖，接著存到桌面" });
    k("screenshot", "shift+cmd+4", "desktop", { after: { shot: "area" }, say: "游標變十字，拖曳選範圍，放開就存檔" });
    k("screenshot", "shift+cmd+4 space", "desktop", { after: { shot: "window", wins: [D[0], { ...D[1], shot: true }] }, say: "游標變相機，點哪個視窗就截哪個" });
    k("screenshot", "shift+cmd+5", "desktop", { after: { shot: "toolbar" }, say: "可以選截整個螢幕、視窗、範圍，或錄影" });
    k("screenshot", "ctrl+shift+cmd+3", "desktop", { after: { shot: "flash", toast: "已拷貝到剪貼簿（不會存檔）" } });
    k("screenshot", "ctrl+shift+cmd+4", "desktop", { after: { shot: "area", toast: "放開後拷貝到剪貼簿（不會存檔）" } });
    k("screenshot", "space", "desktop", { before: { shot: "area" }, after: { shot: "areaMoved" }, say: "按住空白鍵拖曳，整個範圍跟著移動" });
    k("screenshot", "esc", "desktop", { before: { shot: "area" }, after: { toast: "已取消，不會存檔" } });
    const shotTerm = (cmd) => ({ x: 60, y: 160, w: 440, h: 110, input: cmd });
    c("screenshot", "defaults write com.apple.screencapture location {路徑} && killall SystemUIServer", "desktop", {
        before: { term: shotTerm("defaults write com.apple.screencapture location ~/Pictures/截圖 …") },
        after: { term: { ...shotTerm(""), lines: [P + "defaults write com.apple.screencapture location ~/Pictures/截圖 …"] }, toast: "之後截圖都存到 ~/Pictures/截圖" }
    });
    c("screenshot", "defaults write com.apple.screencapture type jpg && killall SystemUIServer", "desktop", {
        before: { term: shotTerm("defaults write com.apple.screencapture type jpg …") },
        after: { term: { ...shotTerm(""), lines: [P + "defaults write com.apple.screencapture type jpg …"] }, toast: "之後截圖存成 JPG" }
    });
    c("screenshot", "defaults write com.apple.screencapture disable-shadow -bool true && killall SystemUIServer", "desktop", {
        before: { term: shotTerm("defaults write com.apple.screencapture disable-shadow -bool true …") },
        after: { term: { ...shotTerm(""), lines: [P + "defaults write com.apple.screencapture disable-shadow …"] }, toast: "之後截視窗不會有陰影" }
    });

    // ---------- 文字編輯 ----------
    const caret = (l, col) => ({ carets: [{ l, c: col }] });
    const sel = (l1, c1, l2, c2) => ({ sels: [{ l1, c1, l2, c2 }], carets: [] });
    k("text", "cmd+left", "text", { after: caret(2, 0) });
    k("text", "cmd+right", "text", { after: caret(2, 31) });
    k("text", "cmd+up", "text", { after: caret(1, 0) });
    k("text", "cmd+down", "text", { after: caret(4, 11) });
    k("text", "alt+left", "text", { after: caret(2, 4), say: "跳到 milk 的開頭" });
    k("text", "alt+right", "text", { after: caret(2, 12), say: "跳到 and 的結尾" });
    k("text", "alt+up", "text", { after: caret(2, 0) });
    k("text", "alt+down", "text", { after: caret(2, 31) });
    k("text", "ctrl+a", "text", { after: caret(2, 0) });
    k("text", "ctrl+e", "text", { after: caret(2, 31) });
    k("text", "shift+cmd+left", "text", { after: sel(2, 0, 2, 9) });
    k("text", "shift+cmd+right", "text", { after: sel(2, 9, 2, 31) });
    k("text", "shift+cmd+up", "text", { after: sel(1, 0, 2, 9) });
    k("text", "shift+cmd+down", "text", { after: sel(2, 9, 4, 11) });
    k("text", "shift+alt+left", "text", { after: sel(2, 4, 2, 9) });
    k("text", "shift+alt+right", "text", { after: sel(2, 9, 2, 12) });
    k("text", "alt+delete", "text", { before: caret(2, 12), after: { ...caret(2, 9), lines: withLine(2, "Buy milk  eggs before dinner"), edited: true }, say: "一次刪掉一整個字（and）" });
    k("text", "cmd+delete", "text", { after: { ...caret(2, 0), lines: withLine(2, "and eggs before dinner"), edited: true } });
    k("text", "fn+delete", "text", { after: { ...caret(2, 9), lines: withLine(2, "Buy milk nd eggs before dinner"), edited: true }, say: "刪掉游標後面的 a" });
    k("text", "ctrl+k", "text", { after: { ...caret(2, 9), lines: withLine(2, "Buy milk "), edited: true } });
    k("text", "cmd+b", "text", { base: selMilk, after: { marks: [{ l: 2, c1: 4, c2: 8, s: "b" }], fmt: { b: true }, edited: true } });
    k("text", "cmd+i", "text", { base: selMilk, after: { marks: [{ l: 2, c1: 4, c2: 8, s: "i" }], fmt: { i: true }, edited: true } });
    k("text", "cmd+u", "text", { base: selMilk, after: { marks: [{ l: 2, c1: 4, c2: 8, s: "u" }], fmt: { u: true }, edited: true } });
    k("text", "cmd+t", "text", { after: { fonts: true } });
    k("text", "cmd+k", "text", { base: selMilk, after: { link: true } });
    k("text", "ctrl+cmd+d", "text", { base: selMilk, after: { dict: { word: "milk", text: "名詞：牛奶。動詞：擠奶。", x: 90, y: 150 } } });

    // ---------- Chrome ----------
    const T = S.CR_TABS;
    const newTab = { t: "新分頁", u: "" };
    k("chrome", "cmd+t", "chrome", { after: { tabs: [...T, newTab], active: 3, page: "newtab", freshTab: 3 } });
    k("chrome", "shift+cmd+t", "chrome", { before: { tabs: T.slice(0, 2), toast: "剛剛不小心關掉「購物清單」" }, after: { tabs: T, active: 2, freshTab: 2, page: "article2" }, say: "剛關掉的分頁回來了，連上一頁紀錄都在" });
    k("chrome", "cmd+w", "chrome", { after: { tabs: T.slice(1), active: 0, page: "article2" } });
    k("chrome", "shift+cmd+w", "chrome", { after: { closed: true, toast: "整個 Chrome 視窗關掉了" } });
    k("chrome", "cmd+n", "chrome", { after: { newWin: true } });
    k("chrome", "shift+cmd+n", "chrome", { after: { newWin: "incognito" }, say: "無痕視窗不留瀏覽紀錄" });
    const fiveTabs = [...T, { t: "電影時刻表", u: "movie.example.com" }, { t: "食譜", u: "recipe.example.com" }];
    k("chrome", "cmd+1~8", "chrome", { press: "cmd+3", after: { active: 2, page: "article2" }, say: "⌘1 第 1 個、⌘2 第 2 個……（這裡示範 ⌘3）" });
    k("chrome", "cmd+9", "chrome", { base: { tabs: fiveTabs }, after: { active: 4, page: "article2" } });
    k("chrome", "alt+cmd+right", "chrome", { after: { active: 1, page: "article2" } });
    k("chrome", "alt+cmd+left", "chrome", { before: { active: 1, page: "article2" }, after: { active: 0 } });
    k("chrome", "ctrl+tab", "chrome", { after: { active: 1, page: "article2" } });
    k("chrome", "shift+cmd+a", "chrome", { after: { tabSearch: true }, say: "分頁很多時，打字找分頁" });
    k("chrome", "cmd+l", "chrome", { after: { urlSel: true }, say: "網址全選，直接打字就換網址或搜尋" });
    k("chrome", "cmd+r", "chrome", { after: { loading: true } });
    k("chrome", "shift+cmd+r", "chrome", { after: { loading: true, toast: "不用快取，整頁重新下載" } });
    k("chrome", "cmd+[", "chrome", { before: { page: "article2", tabs: [{ ...T[0], u: "news.example.com/page2" }, T[1], T[2]] }, say: "回上一頁" });
    k("chrome", "cmd+]", "chrome", { after: { page: "article2", tabs: [{ ...T[0], u: "news.example.com/page2" }, T[1], T[2]] } });
    k("chrome", "cmd+f", "chrome", { after: { find: "下雨" } });
    k("chrome", "cmd+plus", "chrome", { after: { zoom: 125 } });
    k("chrome", "cmd+-", "chrome", { after: { zoom: 80 } });
    k("chrome", "cmd+0", "chrome", { before: { zoom: 125 }, after: { zoom: 100 } });
    k("chrome", "cmd+d", "chrome", { after: { star: true, bookmarkPop: true } });
    k("chrome", "shift+cmd+b", "chrome", { after: { bookmarksBar: true } });
    const pageTab = (t, u, page) => ({ after: { tabs: [...T, { t, u }], active: 3, freshTab: 3, page } });
    k("chrome", "alt+cmd+b", "chrome", pageTab("書籤管理員", "chrome://bookmarks", "bookmarks"));
    k("chrome", "cmd+y", "chrome", pageTab("瀏覽紀錄", "chrome://history", "history"));
    k("chrome", "shift+cmd+j", "chrome", pageTab("下載內容", "chrome://downloads", "downloads"));
    k("chrome", "shift+cmd+delete", "chrome", pageTab("設定", "chrome://settings/clearBrowserData", "clear"));
    k("chrome", "alt+cmd+u", "chrome", pageTab("view-source", "news.example.com/today", "source"));
    k("chrome", "alt+cmd+i", "chrome", { after: { devtools: "elements" } });
    k("chrome", "alt+cmd+j", "chrome", { after: { devtools: "console" } });
    k("chrome", "shift+cmd+c", "chrome", { after: { devtools: "elements", inspect: true }, say: "滑到網頁上的元素，下面就跳到那段程式碼" });

    // ---------- VS Code ----------
    const CODE = S.CODE["app.js"];
    const code = (...pairs) => {
        const out = CODE.slice();
        for (let i = 0; i < pairs.length; i += 2) out[pairs[i] - 1] = pairs[i + 1];
        return out;
    };
    const cur = (l, col) => ({ carets: [{ l, c: col }], sels: [] });
    const pal = (q, items) => ({ palette: { q, items } });
    k("vscode", "shift+cmd+p", "vscode", { after: pal(">", [["檢視：切換主要側邊欄", "⌘B"], ["格式化文件", "⇧⌥F"], ["Git：認可", ""], ["偏好設定：開啟設定", "⌘,"]]), say: "什麼功能都可以打字找" });
    k("vscode", "cmd+p", "vscode", { after: pal("app", [["app.js", "src"], ["style.css", "src"], ["README.md", ""]]) });
    k("vscode", "cmd+,", "vscode", { after: { page: "settings", tabs: ["app.js", "style.css", "設定"], file: "設定", freshTab: "設定" } });
    k("vscode", "cmd+k cmd+s", "vscode", { after: { page: "keys", tabs: ["app.js", "style.css", "鍵盤快速鍵"], file: "鍵盤快速鍵", freshTab: "鍵盤快速鍵" } });
    k("vscode", "cmd+b", "vscode", { after: { side: null } });
    k("vscode", "ctrl+`", "vscode", { after: { panel: "terminal" } });
    k("vscode", "cmd+j", "vscode", { after: { panel: "terminal" }, say: "下方面板（終端機、問題、輸出）" });
    k("vscode", "shift+cmd+e", "vscode", { before: { side: "search" }, after: { side: "explorer" } });
    k("vscode", "shift+cmd+f", "vscode", { after: { side: "search", searchQ: "message" } });
    k("vscode", "shift+cmd+h", "vscode", { after: { side: "search", searchQ: "message", replaceField: true } });
    k("vscode", "ctrl+shift+g", "vscode", { after: { side: "git" } });
    k("vscode", "shift+cmd+x", "vscode", { after: { side: "ext" } });
    k("vscode", "cmd+\\", "vscode", { after: { split: true, focusGroup: 2 } });
    k("vscode", "cmd+1~3", "vscode", { press: "cmd+1", base: { split: true }, before: { focusGroup: 2 }, after: { focusGroup: 1 }, say: "⌘1 左邊、⌘2 右邊的編輯器（這裡示範 ⌘1）" });
    k("vscode", "ctrl+tab", "vscode", { after: { file: "style.css", code: S.CODE["style.css"], ...cur(2, 2) } });
    k("vscode", "cmd+w", "vscode", { before: { file: "style.css", code: S.CODE["style.css"], ...cur(2, 2) }, after: { tabs: ["app.js"] } });
    k("vscode", "shift+cmd+t", "vscode", { before: { tabs: ["app.js"] }, after: { tabs: ["app.js", "style.css"], file: "style.css", code: S.CODE["style.css"], freshTab: "style.css", ...cur(2, 2) } });
    k("vscode", "cmd+k z", "vscode", { after: { zen: true } });
    const longLine = '  const message = "你好，歡迎來到我們的網站，今天也要開開心心的喔！" + name;';
    k("vscode", "alt+z", "vscode", { base: { code: code(4, longLine) }, after: { wrap: true }, say: "太長的行折到下一行顯示（檔案內容沒變）" });
    k("vscode", "shift+cmd+v", "vscode", { base: { file: "README.md", tabs: ["app.js", "README.md"], code: S.CODE["README.md"], ...cur(1, 0) }, after: { preview: true } });
    const msg = (l, from) => ({ l1: l, c1: from, l2: l, c2: from + 7 });
    k("vscode", "cmd+d", "vscode", { before: { sels: [msg(4, 8)], carets: [{ l: 4, c: 15 }] }, after: { sels: [msg(4, 8), msg(5, 14)], carets: [{ l: 4, c: 15 }, { l: 5, c: 21 }] }, say: "再按一次就再選下一個，一起改" });
    k("vscode", "shift+cmd+l", "vscode", { before: { sels: [msg(4, 8)], carets: [{ l: 4, c: 15 }] }, after: { sels: [msg(4, 8), msg(5, 14), msg(6, 9)], carets: [{ l: 4, c: 15 }, { l: 5, c: 21 }, { l: 6, c: 16 }] } });
    k("vscode", "alt+cmd+down", "vscode", { before: cur(4, 2), after: { carets: [{ l: 4, c: 2 }, { l: 5, c: 2 }] } });
    k("vscode", "alt+cmd+up", "vscode", { before: cur(4, 2), after: { carets: [{ l: 3, c: 2 }, { l: 4, c: 2 }] } });
    k("vscode", "alt+up", "vscode", { before: cur(5, 2), after: { code: code(4, CODE[4], 5, CODE[3]), ...cur(4, 2) } });
    k("vscode", "alt+down", "vscode", { before: cur(4, 2), after: { code: code(4, CODE[4], 5, CODE[3]), ...cur(5, 2) } });
    const dup5 = [...CODE.slice(0, 5), CODE[4], ...CODE.slice(5)];
    k("vscode", "shift+alt+down", "vscode", { before: cur(5, 2), after: { code: dup5, ...cur(6, 2) } });
    k("vscode", "shift+alt+up", "vscode", { before: cur(5, 2), after: { code: dup5, ...cur(5, 2) } });
    k("vscode", "shift+cmd+k", "vscode", { before: cur(5, 2), after: { code: [...CODE.slice(0, 4), ...CODE.slice(5)], ...cur(5, 2) } });
    k("vscode", "cmd+/", "vscode", { before: cur(5, 2), after: { code: code(5, "  // console.log(message);"), ...cur(5, 5) } });
    k("vscode", "cmd+]", "vscode", { before: cur(5, 2), after: { code: code(5, "    console.log(message);"), ...cur(5, 4) } });
    k("vscode", "cmd+[", "vscode", { before: { code: code(5, "    console.log(message);"), ...cur(5, 4) }, after: cur(5, 2) });
    k("vscode", "cmd+return", "vscode", { before: cur(4, 8), after: { code: [...CODE.slice(0, 4), "  ", ...CODE.slice(4)], ...cur(5, 2) }, say: "游標不用移到行尾，直接開新的一行" });
    k("vscode", "shift+cmd+return", "vscode", { before: cur(4, 8), after: { code: [...CODE.slice(0, 3), "  ", ...CODE.slice(3)], ...cur(4, 2) } });
    const messy = ['const users=["小明","小華","阿美"];', "", "function greet(name){", 'const message="你好，"+name;', "      console.log(message);", "return message;", "}", "", "users.forEach(greet);"];
    k("vscode", "shift+alt+f", "vscode", { before: { code: messy, ...cur(4, 0) }, after: cur(4, 2), say: "縮排、空格一次排整齊" });
    k("vscode", "cmd+.", "vscode", { before: cur(4, 20), after: { bulb: true } });
    const msgHits = [{ l: 4, c1: 8, c2: 15, s: "hit" }, { l: 5, c1: 14, c2: 21, s: "hit" }, { l: 6, c1: 9, c2: 16, s: "hit" }];
    k("vscode", "cmd+f", "vscode", { after: { findWidget: { q: "message", count: "1/3" }, marks: msgHits } });
    k("vscode", "alt+cmd+f", "vscode", { after: { findWidget: { q: "message", count: "1/3", replace: "msg" }, marks: msgHits } });
    k("vscode", "ctrl+g", "vscode", { after: pal(":9", [["前往第 9 行", ""]]) });
    k("vscode", "shift+cmd+o", "vscode", { after: pal("@", [["ƒ greet", "函式"], ["users", "常數"], ["message", "常數"]]) });
    k("vscode", "f12", "vscode", { before: cur(9, 16), after: { ...cur(3, 9), hiLine: 3 }, say: "跳到 greet 是在哪裡定義的" });
    k("vscode", "f2", "vscode", { base: cur(3, 11), after: { rename: { word: "greet", x: 250, y: 104 } }, say: "改名字，所有用到的地方一起改" });
    k("vscode", "ctrl+-", "vscode", { before: { ...cur(3, 9), hiLine: 3 }, after: cur(9, 16) });
    k("vscode", "cmd+k cmd+0", "vscode", { after: { folded: true } });
    k("vscode", "cmd+k cmd+j", "vscode", { before: { folded: true } });

    // ---------- 終端機 ----------
    const TD = S.DEFAULTS.terminal.lines;
    const dev = [...TD, { t: P + "npm run dev", c: "cmd" }, { t: "> vite", c: "dim" }, { t: "  伺服器已啟動：http://localhost:5173", c: "ok" }];
    const typed = "git commit -m 修好按鈕";
    k("terminal", "cmd+t", "terminal", { before: { tabs: ["zsh"] }, after: { tabs: ["zsh", "zsh"] } });
    k("terminal", "cmd+n", "terminal", { after: { newWin: true } });
    k("terminal", "cmd+k", "terminal", { after: { lines: [] }, say: "畫面清空，往上捲也沒有了" });
    k("terminal", "ctrl+l", "terminal", { after: { lines: [], scrollHint: true } });
    k("terminal", "cmd+d", "terminal", { after: { split: true } });
    k("terminal", "cmd+plus", "terminal", { after: { font: 1.3 } });
    k("terminal", "cmd+-", "terminal", { after: { font: 0.8 } });
    k("terminal", "ctrl+c", "terminal", { before: { lines: dev, running: true, caretIdle: true }, after: { lines: [...dev, { t: "^C", c: "out" }] }, say: "跑到一半的程式停掉，回到可以打字" });
    k("terminal", "ctrl+d", "terminal", { after: { lines: [...TD, { t: P, c: "cmd" }, { t: "Saving session...completed.", c: "dim" }, { t: "[行程已完成]", c: "dim" }], running: true } });
    k("terminal", "ctrl+z", "terminal", { before: { lines: dev, running: true, caretIdle: true }, after: { lines: [...dev, { t: "^Z", c: "out" }, { t: "zsh: suspended  npm run dev", c: "out" }] }, say: "暫停並放到背景，打 fg 叫回來" });
    k("terminal", "ctrl+a", "terminal", { base: { input: typed }, after: { caret: 0 } });
    k("terminal", "ctrl+e", "terminal", { base: { input: typed }, before: { caret: 0 } });
    k("terminal", "ctrl+u", "terminal", { before: { input: typed, caret: 14 }, after: { input: "修好按鈕", caret: 0 } });
    k("terminal", "ctrl+k", "terminal", { before: { input: typed, caret: 14 }, after: { input: "git commit -m ", caret: 14 } });
    k("terminal", "ctrl+w", "terminal", { before: { input: typed }, after: { input: "git commit -m " } });
    k("terminal", "ctrl+r", "terminal", { after: { search: { q: "git", hit: "git status" } }, say: "打幾個字就找到以前打過的指令，按 return 執行" });
    k("terminal", "up", "terminal", { after: { input: "ls" } });
    k("terminal", "tab", "terminal", { before: { input: "cd Doc" }, after: { input: "cd Documents/" } });

    // 指令：用 return 執行
    const pics = [{ n: "temp", k: "folder", m: 2, s: 120 }, { n: "海邊.png", k: "img", m: 3, s: 3200 }, { n: "生日.png", k: "img", m: 4, s: 2900 }, { n: "螢幕截圖.png", k: "img", m: 1, s: 900 }];
    const finderTerm = (cmd, ran) => (ran ? { lines: [P + cmd], input: "" } : { input: cmd });
    const picsBase = { title: "圖片", place: null };
    c("terminal", "chflags hidden {路徑}", "finder", {
        base: picsBase,
        before: { items: pics, term: finderTerm("chflags hidden ~/Pictures/temp") },
        after: { items: pics.map((i) => (i.n === "temp" ? { ...i, h: true } : i)), term: finderTerm("chflags hidden ~/Pictures/temp", true), toast: "temp 在 Finder 裡看不到了（只是藏起來）" }
    });
    c("terminal", "chflags nohidden {路徑}", "finder", {
        base: picsBase,
        before: { items: pics.map((i) => (i.n === "temp" ? { ...i, h: true } : i)), term: finderTerm("chflags nohidden ~/Pictures/temp") },
        after: { items: pics, fresh: ["temp"], term: finderTerm("chflags nohidden ~/Pictures/temp", true) }
    });
    c("terminal", "defaults write com.apple.finder AppleShowAllFiles -bool true && killall Finder", "finder", {
        before: { term: finderTerm("defaults write com.apple.finder AppleShowAllFiles -bool true && killall Finder") },
        after: { showHidden: true, fresh: [".DS_Store", ".config"], term: finderTerm("defaults write … AppleShowAllFiles -bool true …", true), toast: "Finder 重開後一直顯示隱藏檔" }
    });
    const run = (cmd, out, extra) => ({
        before: { input: cmd },
        after: { lines: [...TD, { t: P + cmd, c: "cmd" }, ...out.map((t) => ({ t, c: "out" }))], ...(extra || {}) }
    });
    c("terminal", "ls -ldO {路徑}", "terminal", run("ls -ldO ~/Pictures/temp", ["drwxr-xr-x  3 me  staff  hidden  96 12  1 10:20 /Users/me/Pictures/temp"], { say: "權限後面出現 hidden，代表被隱藏了" }));
    c("terminal", "du -sh {路徑}", "terminal", run("du -sh ~/Downloads", ["3.2G    /Users/me/Downloads"]));
    c("terminal", "pbcopy < {路徑}", "terminal", run("pbcopy < ~/Desktop/筆記.txt", [], { toast: "筆記.txt 的內容已經在剪貼簿，⌘V 貼上" }));
    c("terminal", "xattr -dr com.apple.quarantine {路徑}", "terminal", run("xattr -dr com.apple.quarantine /Applications/某個App.app", [], { toast: "這個 App 現在可以打開了" }));
    c("terminal", "caffeinate -d", "terminal", { before: { input: "caffeinate -d" }, after: { lines: [...TD, { t: P + "caffeinate -d", c: "cmd" }], running: true, caretIdle: true, toast: "螢幕不會睡著，按 ⌃C 結束" } });
    c("terminal", "sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder", "terminal", run("sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder", ["Password:"], { toast: "輸入登入密碼（打字時不會顯示）後就清好了" }));
    c("terminal", "pmset -g batt", "terminal", run("pmset -g batt", ["Now drawing from 'AC Power'", " -InternalBattery-0   87%; charging; 0:48 remaining"]));
    c("terminal", "softwareupdate -l", "terminal", run("softwareupdate -l", ["Software Update Tool", "", "Finding available software", "No new software available."]));
    const termWin = (lines, focus) => ({ id: "term", app: "terminal", t: "終端機", x: 40, y: 150, w: 300, h: 140, lines, focus });
    const finderWin = { id: "finder", app: "finder", t: "下載項目", x: 220, y: 40, w: 300, h: 180, focus: true, fresh: true };
    const openDemo = (cmd) => ({
        before: { app: "終端機", wins: [termWin([P + cmd], true)], running: ["finder", "terminal"] },
        after: { app: "Finder", wins: [termWin([P + cmd, P], false), finderWin], running: ["finder", "terminal"] }
    });
    c("terminal", "open {路徑}", "desktop", openDemo("open ~/Downloads"));
    c("terminal", "open .", "desktop", openDemo("open ."));
    c("terminal", "open -R {路徑}", "finder", {
        base: { title: "下載項目", place: "downloads", items: S.ITEMS.downloads },
        before: { term: finderTerm("open -R ~/Downloads/發票.pdf") },
        after: { sel: ["發票.pdf"], term: finderTerm("open -R ~/Downloads/發票.pdf", true) },
        say: "Finder 打開那個資料夾，並選好那個檔案"
    });
    c("terminal", "killall Finder", "desktop", {
        before: { app: "終端機", wins: [{ ...finderWin, fresh: false, focus: false }, termWin([P + "killall Finder"], true)], running: ["finder", "terminal"] },
        after: { app: "終端機", wins: [{ ...finderWin, focus: false }, termWin([P + "killall Finder", P], true)], running: ["finder", "terminal"], toast: "Finder 關掉又自動重新打開（卡住時很好用）" }
    });

    root.MAC_KEYS_DEMOS = list;
})(typeof self !== "undefined" ? self : this);
