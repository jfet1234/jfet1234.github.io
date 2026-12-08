// 猜 Logo題庫：由「題庫管理」工具維護（也可以手動改，格式要對）。
// 題庫本身在 data.js（由 scripts/build_data.py 產生，不在這裡改；新增 Logo 要另外下載圖檔，用 scripts/）。這裡只放使用者的調整：
// edits 修改：id（data.js 的題目 id）、zh（中文名，20 字內）、alias（別名 0～10 個，每個 30 字內）、lv（難度 1 常見／2 一般／3 冷門）；只寫有改的欄位。
// disabled 停用的題目：題目 id 字串。遊戲載入 data.js 後套用修改、拿掉停用的題目。
(function (root, data) {
    if (typeof module === "object" && module.exports) {
        module.exports = data;
    } else {
        (root.HubBanks = root.HubBanks || {})["logo-quiz"] = data;
    }
})(typeof self !== "undefined" ? self : this, {
    "edits": [],
    "disabled": []
});
