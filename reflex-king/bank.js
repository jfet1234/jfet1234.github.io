// 一秒反應王題庫：由「題庫管理」工具維護（也可以手動改，格式要對）。
// live 現場指令：id（種類-兩位數序號，例 action-01）、text（14 字內，不碰別人身體、不做危險動作）、
// kind（action 動作／speak 說話）。每種至少 1 句。
(function (root, data) {
    if (typeof module === "object" && module.exports) {
        module.exports = data;
    } else {
        (root.HubBanks = root.HubBanks || {})["reflex-king"] = data;
    }
})(typeof self !== "undefined" ? self : this, {
    "live": [
        {"id": "action-01", "text": "摸鼻子", "kind": "action"},
        {"id": "action-02", "text": "拍桌子", "kind": "action"},
        {"id": "action-03", "text": "舉左手", "kind": "action"},
        {"id": "action-04", "text": "舉右手", "kind": "action"},
        {"id": "action-05", "text": "摸耳朵", "kind": "action"},
        {"id": "action-06", "text": "拍兩下手", "kind": "action"},
        {"id": "action-07", "text": "站起來", "kind": "action"},
        {"id": "action-08", "text": "蹲下", "kind": "action"},
        {"id": "action-09", "text": "摸頭", "kind": "action"},
        {"id": "action-10", "text": "比讚", "kind": "action"},
        {"id": "action-11", "text": "比愛心", "kind": "action"},
        {"id": "action-12", "text": "雙手舉高", "kind": "action"},
        {"id": "action-13", "text": "指天花板", "kind": "action"},
        {"id": "action-14", "text": "指地板", "kind": "action"},
        {"id": "action-15", "text": "閉上眼睛", "kind": "action"},
        {"id": "action-16", "text": "摸肩膀", "kind": "action"},
        {"id": "action-17", "text": "雙手抱胸", "kind": "action"},
        {"id": "action-18", "text": "比 OK", "kind": "action"},
        {"id": "action-19", "text": "比 YA", "kind": "action"},
        {"id": "action-20", "text": "拍拍肚子", "kind": "action"},
        {"id": "action-21", "text": "摸膝蓋", "kind": "action"},
        {"id": "action-22", "text": "原地轉一圈", "kind": "action"},
        {"id": "action-23", "text": "跺腳一下", "kind": "action"},
        {"id": "action-24", "text": "敬禮", "kind": "action"},
        {"id": "action-25", "text": "握拳", "kind": "action"},
        {"id": "action-26", "text": "揮揮手", "kind": "action"},
        {"id": "action-27", "text": "摸下巴", "kind": "action"},
        {"id": "action-28", "text": "雙手摸臉頰", "kind": "action"},
        {"id": "action-29", "text": "單腳站", "kind": "action"},
        {"id": "action-30", "text": "指向左邊的人", "kind": "action"},
        {"id": "action-31", "text": "跟旁邊的人擊掌", "kind": "action"},
        {"id": "action-32", "text": "雙手比叉", "kind": "action"},
        {"id": "speak-01", "text": "說出一個紅色的東西", "kind": "speak"},
        {"id": "speak-02", "text": "說出一種水果", "kind": "speak"},
        {"id": "speak-03", "text": "說出一種動物", "kind": "speak"},
        {"id": "speak-04", "text": "說出一個國家", "kind": "speak"},
        {"id": "speak-05", "text": "喊出自己的名字", "kind": "speak"},
        {"id": "speak-06", "text": "說出一種顏色", "kind": "speak"},
        {"id": "speak-07", "text": "說出一個縣市", "kind": "speak"},
        {"id": "speak-08", "text": "說出一種飲料", "kind": "speak"},
        {"id": "speak-09", "text": "說出一種交通工具", "kind": "speak"},
        {"id": "speak-10", "text": "大喊「有！」", "kind": "speak"},
        {"id": "speak-11", "text": "說出一首歌名", "kind": "speak"},
        {"id": "speak-12", "text": "說出一種蔬菜", "kind": "speak"},
        {"id": "speak-13", "text": "說出一個會飛的東西", "kind": "speak"},
        {"id": "speak-14", "text": "說出一種運動", "kind": "speak"},
        {"id": "speak-15", "text": "說出今天星期幾", "kind": "speak"},
        {"id": "speak-16", "text": "說出一個圓的東西", "kind": "speak"},
        {"id": "speak-17", "text": "說出一個藍色的東西", "kind": "speak"},
        {"id": "speak-18", "text": "說出一種早餐", "kind": "speak"},
        {"id": "speak-19", "text": "說出一種樂器", "kind": "speak"},
        {"id": "speak-20", "text": "說出一個身體部位", "kind": "speak"},
        {"id": "speak-21", "text": "說出一種夜市小吃", "kind": "speak"},
        {"id": "speak-22", "text": "學一種動物叫", "kind": "speak"},
        {"id": "speak-23", "text": "說出一個生肖", "kind": "speak"},
        {"id": "speak-24", "text": "說出一種甜點", "kind": "speak"}
    ]
});
