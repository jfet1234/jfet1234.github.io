// 詞語接龍限時賽題庫：由「題庫管理」工具維護（也可以手動改，格式要對）。
// 內建詞表在 words.js（不要改）；這裡只放使用者的調整。
// extra 自訂加入的詞：word（2～4 個中文字）、idiom（成語才寫 true，要 4 個字）；當作辭典有收的常用詞。
// blocked 禁用的詞：字串（1～4 個中文字），當作辭典沒收。同一個詞不能同時在兩張表。
(function (root, data) {
    if (typeof module === "object" && module.exports) {
        module.exports = data;
    } else {
        (root.HubBanks = root.HubBanks || {})["word-chain"] = data;
    }
})(typeof self !== "undefined" ? self : this, {
    "extra": [],
    "blocked": []
});
