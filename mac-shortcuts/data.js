/*
 * Mac 快速鍵：內建資料。
 * - mine: true 是使用者原本筆記裡的（2026-12-01 匯入），畫面標「我的」。
 * - status: "check" 是還沒確認過的（使用者筆記裡沒寫在哪裡用、或不同 macOS 版本可能不一樣），使用者試過再改。
 * - 按鍵寫法見 core.js 開頭；終端機指令裡的 {路徑} 在畫面上變成可以填的欄位。
 * 每一筆的 id 是「分類＋按鍵（或指令）」，改按鍵等於換一筆；同一分類裡不能重複（測試會擋）。
 */
(function (root) {
    "use strict";

    const APPS = [
        { id: "finder", name: "Finder" },
        { id: "system", name: "全系統" },
        { id: "screenshot", name: "截圖" },
        { id: "text", name: "文字編輯" },
        { id: "chrome", name: "Chrome" },
        { id: "vscode", name: "VS Code" },
        { id: "terminal", name: "終端機" }
    ];

    const list = [];
    let app = "";
    let group = "";
    const at = (a, g) => {
        app = a;
        group = g;
    };
    // k(按鍵, 做什麼, 備註, 其他欄位)
    const k = (keys, desc, note, extra) => list.push({ app, group, type: "key", keys, desc, note: note || "", ...(extra || {}) });
    // c(指令, 做什麼, 備註, 其他欄位)
    const c = (cmd, desc, note, extra) => list.push({ app, group, type: "cmd", cmd, desc, note: note || "", ...(extra || {}) });
    const MINE = { mine: true };
    const MINE_CHECK = { mine: true, status: "check" };
    const CHECK = { status: "check" };

    // ---------- Finder ----------
    at("finder", "檔案");
    k("cmd+o", "開啟選取的檔案", "選好幾個可以一次全開，也能一次解壓縮多個 zip", MINE);
    k("cmd+delete", "刪除檔案（丟到垃圾桶）", "", MINE);
    k("shift+cmd+.", "切換顯示／不顯示隱藏檔案", "", MINE);
    k("alt+up", "移至最頂", "原本筆記沒寫在哪裡用；在文字欄裡是移到段落開頭，試過再標", MINE_CHECK);
    k("alt+down", "移至最底", "原本筆記沒寫在哪裡用；在文字欄裡是移到段落結尾，試過再標", MINE_CHECK);
    k("shift+cmd+n", "新增資料夾");
    k("cmd+d", "製作副本（複製一份在旁邊）");
    k("return", "重新命名選取的項目");
    k("space", "快速查看（不打開就預覽）", "也可以按 ⌘Y");
    k("cmd+down", "打開選取的項目");
    k("alt+cmd+v", "搬移：先 ⌘C 拷貝，到目的地按這組", "等於剪下貼上");
    k("alt+cmd+c", "拷貝檔案的完整路徑");
    k("cmd+l", "製作替身");
    k("cmd+r", "顯示替身的原始項目");
    k("alt+cmd+delete", "立即刪除（不經過垃圾桶）", "刪了就找不回來");
    k("shift+cmd+delete", "清空垃圾桶");
    k("alt+shift+cmd+delete", "清空垃圾桶，不跳確認");
    k("cmd+e", "退出選取的磁碟");
    k("alt+cmd+a", "取消全選");

    at("finder", "資訊");
    k("cmd+i", "取得資訊", "選好幾個會每個各開一個視窗（適合看單一資料夾）", MINE);
    k("alt+cmd+i", "顯示檢閱器", "選好幾個時合併成一個視窗，可以一起看、一起改（適合多個資料夾）", MINE);

    at("finder", "顯示方式");
    k("cmd+1~4", "切換顯示方式：圖示／列表／直欄／圖庫", "", MINE);
    k("cmd+j", "顯示方式選項（排序、圖示大小、文字大小）");
    k("alt+cmd+p", "顯示／隱藏下方的路徑列");
    k("cmd+/", "顯示／隱藏狀態列（項目數、剩餘空間）");
    k("right", "列表顯示：展開資料夾");
    k("left", "列表顯示：收合資料夾");
    k("alt+right", "列表顯示：展開資料夾和裡面所有資料夾");
    k("alt+left", "列表顯示：收合資料夾和裡面所有資料夾");

    at("finder", "排序");
    const sortNote = "原筆記：圖示等非列表顯示方式有效。新版 macOS 這組可能變成「群組方式」，排序改成 ⌃⌥⌘＋數字，試過再標";
    k("ctrl+cmd+1", "依名稱排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+2", "依種類排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+3", "依上次開啟日期排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+4", "依新增日期排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+5", "依修改日期排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+6", "依大小排序", sortNote, MINE_CHECK);
    k("ctrl+cmd+7", "依標記排序", sortNote, MINE_CHECK);
    k("ctrl+alt+cmd+1~7", "排序方式：名稱／種類／上次開啟／新增／修改／大小／標記", "跟上面 ⌃⌘ 那組比對，看哪一組才是排序", CHECK);
    k("ctrl+cmd+0", "使用群組（開／關）", "", CHECK);

    at("finder", "前往");
    k("shift+cmd+g", "前往資料夾（直接打路徑）");
    k("cmd+up", "到上一層資料夾");
    k("ctrl+cmd+up", "在新視窗開上一層資料夾");
    k("cmd+[", "上一頁（回到剛剛的資料夾）");
    k("cmd+]", "下一頁");
    k("shift+cmd+h", "家目錄");
    k("shift+cmd+d", "桌面");
    k("shift+cmd+o", "文件");
    k("alt+cmd+l", "下載項目");
    k("shift+cmd+a", "應用程式");
    k("shift+cmd+u", "工具程式");
    k("shift+cmd+f", "最近項目");
    k("shift+cmd+i", "iCloud 雲碟");
    k("shift+cmd+r", "AirDrop");
    k("shift+cmd+c", "電腦（看所有磁碟）");
    k("shift+cmd+k", "網路");
    k("cmd+k", "連接伺服器");

    at("finder", "視窗");
    k("cmd+n", "新增 Finder 視窗");
    k("cmd+t", "新增 Finder 分頁");
    k("cmd+f", "在這個視窗裡搜尋");

    // ---------- 全系統 ----------
    at("system", "App 與視窗");
    k("cmd+space", "打開 Spotlight 搜尋");
    k("cmd+tab", "切換 App", "按住 ⌘ 連按 Tab 往後選，加 ⇧ 往回選");
    k("cmd+`", "同一個 App 的視窗之間切換");
    k("cmd+h", "隱藏目前的 App");
    k("alt+cmd+h", "隱藏其他所有 App");
    k("cmd+m", "把視窗縮到 Dock");
    k("cmd+w", "關閉目前的視窗或分頁");
    k("alt+cmd+w", "關閉這個 App 的所有視窗");
    k("cmd+q", "結束 App");
    k("alt+cmd+esc", "強制結束 App");
    k("cmd+,", "打開這個 App 的設定");
    k("ctrl+cmd+f", "全螢幕（開／關）", "也可以按 fn（🌐）＋F");
    k("ctrl+up", "指揮中心（看所有視窗與桌面）");
    k("ctrl+down", "看目前 App 的所有視窗");
    k("ctrl+left", "切到左邊的桌面");
    k("ctrl+right", "切到右邊的桌面");
    k("alt+cmd+d", "隱藏／顯示 Dock");

    at("system", "常用編輯");
    k("cmd+c", "拷貝");
    k("cmd+x", "剪下");
    k("cmd+v", "貼上");
    k("alt+shift+cmd+v", "貼上並符合樣式（只貼文字，不帶原本的格式）");
    k("cmd+z", "還原");
    k("shift+cmd+z", "重做");
    k("cmd+a", "全選");
    k("cmd+f", "尋找");
    k("cmd+g", "找下一個");
    k("shift+cmd+g", "找上一個");
    k("cmd+s", "儲存");
    k("shift+cmd+s", "另存新檔（或複製一份）");
    k("cmd+p", "列印");
    k("cmd+o", "開啟檔案");
    k("cmd+n", "新增文件或視窗");

    at("system", "系統");
    k("ctrl+cmd+q", "鎖定螢幕");
    k("shift+cmd+q", "登出（會先確認）");
    k("ctrl+space", "切換輸入法", "例如英文和注音之間；也可以設定成用 Caps Lock 切換");
    k("ctrl+cmd+space", "表情符號與符號", "也可以按 fn（🌐）＋E");
    k("shift+cmd+/", "打開 App 的「輔助說明」選單（⌘?）");

    // ---------- 截圖 ----------
    at("screenshot", "截圖");
    k("shift+cmd+3", "整個螢幕截圖，存成檔案");
    k("shift+cmd+4", "拖曳選取範圍截圖，存成檔案");
    k("shift+cmd+4 space", "截某一個視窗", "按 ⇧⌘4 放開後再按空白鍵，點要截的視窗；按住 ⌥ 點可以不要陰影");
    k("shift+cmd+5", "截圖工具列（含螢幕錄影、選存放位置、倒數計時）");
    k("ctrl+shift+cmd+3", "整個螢幕截圖，放到剪貼簿（不存檔）");
    k("ctrl+shift+cmd+4", "選取範圍截圖，放到剪貼簿（不存檔）");

    at("screenshot", "拖曳選取範圍時");
    k("space", "按住：移動整個選取範圍", "按住 ⇧ 只改一個方向、按住 ⌥ 從中心縮放");
    k("esc", "取消這次截圖");

    at("screenshot", "設定（終端機指令）");
    c("defaults write com.apple.screencapture location {路徑} && killall SystemUIServer", "改截圖的預設存檔位置", "資料夾要先建好", { path: "~/Pictures/截圖" });
    c("defaults write com.apple.screencapture type jpg && killall SystemUIServer", "截圖改存成 JPG（改回 png 就恢復）");
    c("defaults write com.apple.screencapture disable-shadow -bool true && killall SystemUIServer", "視窗截圖不要陰影（改回 false 就恢復）");

    // ---------- 文字編輯 ----------
    at("text", "移動游標");
    k("cmd+left", "移到這一行的開頭");
    k("cmd+right", "移到這一行的結尾");
    k("cmd+up", "移到文件最開頭");
    k("cmd+down", "移到文件最後面");
    k("alt+left", "往前跳一個字（詞）");
    k("alt+right", "往後跳一個字（詞）");
    k("alt+up", "移到這一段的開頭（再按往上一段）");
    k("alt+down", "移到這一段的結尾（再按往下一段）");
    k("ctrl+a", "移到這一行的開頭（終端機也能用）");
    k("ctrl+e", "移到這一行的結尾（終端機也能用）");

    at("text", "選取");
    k("shift+cmd+left", "選到這一行的開頭");
    k("shift+cmd+right", "選到這一行的結尾");
    k("shift+cmd+up", "選到文件最開頭");
    k("shift+cmd+down", "選到文件最後面");
    k("shift+alt+left", "往前選一個字（詞）");
    k("shift+alt+right", "往後選一個字（詞）");

    at("text", "刪除");
    k("alt+delete", "刪掉游標前面一個字（詞）");
    k("cmd+delete", "刪掉游標前面到行首的文字");
    k("fn+delete", "往後刪一個字元（像 Windows 的 Delete）");
    k("ctrl+k", "刪掉游標後面到行尾的文字");

    at("text", "格式與查詢");
    k("cmd+b", "粗體");
    k("cmd+i", "斜體");
    k("cmd+u", "底線");
    k("cmd+t", "顯示字體視窗");
    k("cmd+k", "加入連結（多數 App）");
    k("ctrl+cmd+d", "查字典（選取的字）");

    // ---------- Chrome ----------
    at("chrome", "分頁與視窗");
    k("cmd+t", "新分頁");
    k("shift+cmd+t", "重新打開剛關掉的分頁");
    k("cmd+n", "新視窗");
    k("shift+cmd+n", "新的無痕視窗");
    k("cmd+w", "關閉分頁");
    k("shift+cmd+w", "關閉視窗");
    k("cmd+1~8", "跳到第 1～8 個分頁");
    k("cmd+9", "跳到最後一個分頁");
    k("alt+cmd+right", "下一個分頁");
    k("alt+cmd+left", "上一個分頁");
    k("ctrl+tab", "下一個分頁");
    k("shift+cmd+a", "搜尋開著的分頁");

    at("chrome", "網頁");
    k("cmd+l", "選取網址列");
    k("cmd+r", "重新載入");
    k("shift+cmd+r", "強制重新載入（不用快取）");
    k("cmd+[", "上一頁");
    k("cmd+]", "下一頁");
    k("cmd+f", "在網頁裡尋找");
    k("cmd+plus", "放大");
    k("cmd+-", "縮小");
    k("cmd+0", "恢復原本大小");

    at("chrome", "書籤與紀錄");
    k("cmd+d", "把這頁加入書籤");
    k("shift+cmd+b", "顯示／隱藏書籤列");
    k("alt+cmd+b", "書籤管理員");
    k("cmd+y", "瀏覽紀錄");
    k("shift+cmd+j", "下載內容");
    k("shift+cmd+delete", "清除瀏覽資料");

    at("chrome", "開發人員");
    k("alt+cmd+i", "開發人員工具");
    k("alt+cmd+j", "JavaScript 主控台");
    k("shift+cmd+c", "檢查網頁元素");
    k("alt+cmd+u", "檢視網頁原始碼");

    // ---------- VS Code ----------
    at("vscode", "常用");
    k("shift+cmd+p", "命令面板（什麼功能都能搜）");
    k("cmd+p", "快速開啟檔案（打檔名）");
    k("cmd+,", "設定");
    k("cmd+k cmd+s", "快速鍵設定", "先按 ⌘K 放開，再按 ⌘S");
    k("cmd+b", "顯示／隱藏側邊欄");
    k("ctrl+`", "顯示／隱藏終端機");
    k("cmd+j", "顯示／隱藏下方面板");
    k("shift+cmd+e", "檔案總管");
    k("shift+cmd+f", "在所有檔案裡搜尋");
    k("shift+cmd+h", "在所有檔案裡取代");
    k("ctrl+shift+g", "原始檔控制（Git）");
    k("shift+cmd+x", "擴充功能");
    k("cmd+\\", "分割編輯器");
    k("cmd+1~3", "切到第 1～3 個編輯器群組");
    k("ctrl+tab", "切換開過的檔案");
    k("cmd+w", "關閉目前的檔案");
    k("shift+cmd+t", "重新打開剛關掉的檔案");
    k("cmd+k z", "禪模式（只留編輯器，Esc 按兩次離開）", "先按 ⌘K 放開，再按 Z");
    k("alt+z", "自動換行（開／關）");
    k("shift+cmd+v", "Markdown 預覽");

    at("vscode", "編輯");
    k("cmd+d", "選取下一個相同的字（多游標）");
    k("shift+cmd+l", "選取所有相同的字");
    k("alt+cmd+up", "往上多加一個游標");
    k("alt+cmd+down", "往下多加一個游標");
    k("alt+up", "整行往上移");
    k("alt+down", "整行往下移");
    k("shift+alt+up", "整行往上複製一份");
    k("shift+alt+down", "整行往下複製一份");
    k("shift+cmd+k", "刪除整行");
    k("cmd+/", "註解／取消註解");
    k("cmd+]", "增加縮排");
    k("cmd+[", "減少縮排");
    k("cmd+return", "在下面插入新的一行");
    k("shift+cmd+return", "在上面插入新的一行");
    k("shift+alt+f", "格式化整份文件");
    k("cmd+.", "快速修正（燈泡）");

    at("vscode", "尋找與跳轉");
    k("cmd+f", "尋找");
    k("alt+cmd+f", "取代");
    k("ctrl+g", "跳到第幾行");
    k("shift+cmd+o", "跳到檔案裡的函式或符號");
    k("f12", "跳到定義");
    k("f2", "重新命名符號（全部一起改）");
    k("ctrl+-", "回到上一個游標位置");
    k("cmd+k cmd+0", "全部摺疊", "先按 ⌘K 放開，再按 ⌘0");
    k("cmd+k cmd+j", "全部展開", "先按 ⌘K 放開，再按 ⌘J");

    // ---------- 終端機 ----------
    at("terminal", "視窗");
    k("cmd+t", "新分頁");
    k("cmd+n", "新視窗");
    k("cmd+k", "清除畫面（連往上捲的紀錄一起清）");
    k("ctrl+l", "清除畫面（往上捲還看得到）");
    k("cmd+d", "分割視窗");
    k("cmd+plus", "字放大");
    k("cmd+-", "字縮小");

    at("terminal", "指令列");
    k("ctrl+c", "中止正在跑的指令");
    k("ctrl+d", "結束（關掉這個 shell）");
    k("ctrl+z", "暫停，放到背景（fg 叫回來）");
    k("ctrl+a", "移到行首");
    k("ctrl+e", "移到行尾");
    k("ctrl+u", "刪掉游標前面整段");
    k("ctrl+k", "刪掉游標後面整段");
    k("ctrl+w", "刪掉游標前面一個字");
    k("ctrl+r", "搜尋以前打過的指令");
    k("up", "上一個打過的指令");
    k("tab", "自動補完檔名或指令");

    at("terminal", "隱藏檔案");
    c("chflags hidden {路徑}", "隱藏檔案或資料夾", "", { ...MINE, path: "~/Pictures/temp" });
    c("chflags nohidden {路徑}", "取消隱藏", "", { ...MINE, path: "~/Pictures/temp" });
    c("ls -ldO {路徑}", "看有沒有被隱藏（有出現 hidden 就是）", "", { path: "~/Pictures/temp" });
    c("defaults write com.apple.finder AppleShowAllFiles -bool true && killall Finder", "Finder 永遠顯示隱藏檔", "改回 false 就恢復；平常用 ⇧⌘. 切換就好");

    at("terminal", "檔案與 Finder");
    c("open {路徑}", "用 Finder 打開資料夾，或用預設 App 打開檔案", "", { path: "~/Downloads" });
    c("open .", "用 Finder 打開目前所在的資料夾");
    c("open -R {路徑}", "在 Finder 裡標出這個檔案", "", { path: "~/Downloads" });
    c("du -sh {路徑}", "看資料夾總共多大", "", { path: "~/Downloads" });
    c("pbcopy < {路徑}", "把文字檔的內容拷貝到剪貼簿", "", { path: "~/Desktop/筆記.txt" });
    c("xattr -dr com.apple.quarantine {路徑}", "解除「無法打開，來自未識別的開發者」", "只用在你信任的 App 或檔案", { path: "/Applications/某個App.app" });
    c("killall Finder", "重新啟動 Finder");

    at("terminal", "系統");
    c("caffeinate -d", "讓螢幕不要睡著", "按 ⌃C 結束");
    c("sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder", "清除 DNS 快取（網址連不上時試試）", "要輸入登入密碼");
    c("pmset -g batt", "看電池電量與充電狀態");
    c("softwareupdate -l", "列出可以安裝的系統更新");

    root.MAC_KEYS_DATA = { APPS, ENTRIES: list };
})(typeof self !== "undefined" ? self : this);
