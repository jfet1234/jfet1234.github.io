// 聚會懲罰輪盤題庫：由「題庫管理」工具維護（也可以手動改，格式要對）。
// actions 動作：id（a＋序號）、text（16 字內）、kind（count 次數／time 時間／move 移動／once 一次）、level（1 溫和／2 普通／3 刺激）、drink（跟喝酒有關才寫 true）。
// amounts 份量：id（m＋序號）、text（12 字內，數字開頭的組句時會補空白）、kind、level。每種 kind 至少 1 個份量。
// targets 對象：id（t＋序號）、text（10 字內，插在名字和動作之間；空字串表示自己做）、level。
// 溫和尺度至少要有 1 個不喝酒的動作。
(function (root, data) {
    if (typeof module === "object" && module.exports) {
        module.exports = data;
    } else {
        (root.HubBanks = root.HubBanks || {})["penalty-wheel"] = data;
    }
})(typeof self !== "undefined" ? self : this, {
    "actions": [
        {"id": "a1", "text": "深蹲", "kind": "count", "level": 1},
        {"id": "a2", "text": "拍手", "kind": "count", "level": 1},
        {"id": "a3", "text": "原地跳", "kind": "count", "level": 1},
        {"id": "a4", "text": "學雞叫", "kind": "count", "level": 1},
        {"id": "a5", "text": "開合跳", "kind": "count", "level": 2},
        {"id": "a6", "text": "扭屁股", "kind": "count", "level": 2},
        {"id": "a7", "text": "大喊「我最可愛」", "kind": "count", "level": 2},
        {"id": "a8", "text": "鞠躬說「對不起」", "kind": "count", "level": 2},
        {"id": "a9", "text": "眨眼放電", "kind": "count", "level": 3},
        {"id": "a10", "text": "伏地挺身", "kind": "count", "level": 3},
        {"id": "a11", "text": "單腳站", "kind": "time", "level": 1},
        {"id": "a12", "text": "扮雕像不動", "kind": "time", "level": 1},
        {"id": "a13", "text": "高舉雙手", "kind": "time", "level": 1},
        {"id": "a14", "text": "學蚊子嗡嗡叫", "kind": "time", "level": 1},
        {"id": "a15", "text": "做鬼臉", "kind": "time", "level": 2},
        {"id": "a16", "text": "跳即興舞", "kind": "time", "level": 2},
        {"id": "a17", "text": "學猴子抓癢", "kind": "time", "level": 2},
        {"id": "a18", "text": "用氣音說話", "kind": "time", "level": 3},
        {"id": "a19", "text": "憋住不笑", "kind": "time", "level": 3},
        {"id": "a20", "text": "平板支撐", "kind": "time", "level": 3},
        {"id": "a21", "text": "學企鵝走路", "kind": "move", "level": 1},
        {"id": "a22", "text": "學螃蟹橫著走", "kind": "move", "level": 1},
        {"id": "a23", "text": "學鴨子走路", "kind": "move", "level": 1},
        {"id": "a24", "text": "用小碎步走", "kind": "move", "level": 1},
        {"id": "a25", "text": "走模特兒台步", "kind": "move", "level": 2},
        {"id": "a26", "text": "學殭屍跳", "kind": "move", "level": 2},
        {"id": "a27", "text": "學猴子走路", "kind": "move", "level": 2},
        {"id": "a28", "text": "學超人飛", "kind": "move", "level": 3},
        {"id": "a29", "text": "邊唱兒歌邊走", "kind": "move", "level": 3},
        {"id": "a30", "text": "唱一首兒歌副歌", "kind": "once", "level": 1},
        {"id": "a31", "text": "講一個冷笑話", "kind": "once", "level": 1},
        {"id": "a32", "text": "學一種動物叫", "kind": "once", "level": 1},
        {"id": "a33", "text": "做一個最醜的鬼臉", "kind": "once", "level": 1},
        {"id": "a34", "text": "喝一口自己的飲料", "kind": "once", "level": 1, "drink": true},
        {"id": "a35", "text": "跳一段廣告舞", "kind": "once", "level": 2},
        {"id": "a36", "text": "模仿老師上課", "kind": "once", "level": 2},
        {"id": "a37", "text": "學明星的招牌動作", "kind": "once", "level": 2},
        {"id": "a38", "text": "學嬰兒大哭", "kind": "once", "level": 2},
        {"id": "a39", "text": "用撒嬌的語氣說「我錯了」", "kind": "once", "level": 2},
        {"id": "a40", "text": "對空氣深情告白", "kind": "once", "level": 3},
        {"id": "a41", "text": "用台語念繞口令", "kind": "once", "level": 3},
        {"id": "a42", "text": "表演失戀的樣子", "kind": "once", "level": 3},
        {"id": "a43", "text": "乾掉半杯飲料", "kind": "once", "level": 3, "drink": true}
    ],
    "amounts": [
        {"id": "m1", "text": "3 次", "kind": "count", "level": 1},
        {"id": "m2", "text": "5 次", "kind": "count", "level": 1},
        {"id": "m3", "text": "10 次", "kind": "count", "level": 2},
        {"id": "m4", "text": "15 次", "kind": "count", "level": 3},
        {"id": "m5", "text": "20 次", "kind": "count", "level": 3},
        {"id": "m6", "text": "10 秒", "kind": "time", "level": 1},
        {"id": "m7", "text": "20 秒", "kind": "time", "level": 1},
        {"id": "m8", "text": "30 秒", "kind": "time", "level": 2},
        {"id": "m9", "text": "45 秒", "kind": "time", "level": 3},
        {"id": "m10", "text": "1 分鐘", "kind": "time", "level": 3},
        {"id": "m11", "text": "繞桌子一圈", "kind": "move", "level": 1},
        {"id": "m12", "text": "到門口再回來", "kind": "move", "level": 1},
        {"id": "m13", "text": "繞桌子兩圈", "kind": "move", "level": 2},
        {"id": "m14", "text": "繞所有人一圈", "kind": "move", "level": 2},
        {"id": "m15", "text": "繞全場一圈", "kind": "move", "level": 3},
        {"id": "m16", "text": "一次", "kind": "once", "level": 1},
        {"id": "m17", "text": "，最後鞠躬謝幕", "kind": "once", "level": 1},
        {"id": "m18", "text": "，最後比個愛心", "kind": "once", "level": 2},
        {"id": "m19", "text": "，最後大喊「我最棒」", "kind": "once", "level": 2},
        {"id": "m20", "text": "連續兩次", "kind": "once", "level": 3}
    ],
    "targets": [
        {"id": "t1", "text": "", "level": 1},
        {"id": "t2", "text": "和右手邊的人一起", "level": 1},
        {"id": "t3", "text": "和左手邊的人一起", "level": 1},
        {"id": "t4", "text": "跟大家一起", "level": 1},
        {"id": "t5", "text": "和對面的人一起", "level": 2},
        {"id": "t6", "text": "找一位玩家一起", "level": 2},
        {"id": "t7", "text": "面無表情地", "level": 2},
        {"id": "t8", "text": "用超誇張的表情", "level": 2},
        {"id": "t9", "text": "對著左手邊的人", "level": 3},
        {"id": "t10", "text": "一邊大笑一邊", "level": 3}
    ]
});
