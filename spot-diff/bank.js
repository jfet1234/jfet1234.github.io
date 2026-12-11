// 大家來找碴題庫：由「題庫管理」工具維護（也可以手動改，格式要對）。
// 精緻插畫題庫本身在 assets/puzzles/index.js（不在這裡）。
// disabled 停用的精緻題：題目 id 字串（例 night-market）。程式產生的題目不受影響。
(function (root, data) {
    if (typeof module === "object" && module.exports) {
        module.exports = data;
    } else {
        (root.HubBanks = root.HubBanks || {})["spot-diff"] = data;
    }
})(typeof self !== "undefined" ? self : this, {
    "disabled": []
});
