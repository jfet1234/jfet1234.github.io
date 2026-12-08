/*
 * 台灣麻將教學的課程與算台練習題。Node 測試與瀏覽器共用。
 * 課程區塊：p 段落、tiles 牌例（groups 每組之間留空）、list 條列、tip 提醒。
 * 練習題的 expect 是人工算好的答案，測試會和 core.js 算出的結果比對。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.MahjongTwLessons = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const LESSONS = [
        {
            id: "tiles",
            short: "認識牌",
            brief: "牌的種類與張數",
            points: [{ icon: "book", title: "認識五大牌種", desc: "萬子、筒子、條子、字牌、花牌" }, { icon: "grid", title: "了解牌的張數", desc: "一副 144 張牌的組成方式" }, { icon: "eye", title: "辨認牌面圖案", desc: "熟悉各種牌的外觀與順序" }, { icon: "bulb", title: "為後續課程打基礎", desc: "先認得牌，才能學規則與台數" }],
            title: "認識麻將牌",
            summary: "先來認識台灣麻將使用的牌種。台灣麻將一副共有 144 張牌，包含萬子、筒子、條子、字牌與花牌。",
            blocks: [
                { type: "tiles", title: "萬子（1–9，共 36 張）", label: "萬子用中文數字表示，由一萬到九萬，每種 4 張，共 36 張。", groups: ["123456789m"] },
                { type: "tiles", title: "筒子（1–9，共 36 張）", label: "筒子以圓圈圖案表示，由一筒到九筒，每種 4 張，共 36 張。", groups: ["123456789p"] },
                { type: "tiles", title: "條子（1–9，共 36 張）", label: "條子以竹條圖案表示，由一條到九條，每種 4 張，共 36 張。", groups: ["123456789s"] },
                { type: "tiles", half: true, title: "字牌（共 28 張）", label: "字牌包含東、南、西、北、中、發、白，每種 4 張，共 28 張。字牌不能排成順子。", groups: ["東南西北中發白"] },
                { type: "tiles", half: true, title: "花牌（共 8 張）", label: "花牌包含春、夏、秋、冬、梅、蘭、竹、菊，每種 1 張，共 8 張。拿到要亮出來補牌。", groups: ["春夏秋冬梅蘭竹菊"] }
            ],
            quiz: [
                { q: "台灣麻將一副有幾張牌？", options: ["136 張", "144 張", "152 張", "160 張"], answer: 1, explain: "108 張數牌＋28 張字牌＋8 張花牌＝144 張。" },
                { q: "下面哪一種牌只有一張？", options: ["紅中", "一筒", "春"], answer: 2, explain: "花牌每種只有一張；其他牌每種都有 4 張。" }
            ]
        },
        {
            id: "shape",
            short: "胡牌結構",
            brief: "順子、刻子、槓子、眼",
            points: [{ icon: "grid", title: "5 組面子＋1 對眼", desc: "胡牌時手上剛好 17 張" }, { icon: "cards", title: "順子要同花色", desc: "連續三張，9 不能接 1" }, { icon: "wind", title: "字牌只能做刻子", desc: "東南西不能算順子" }, { icon: "plus", title: "槓子要補一張", desc: "四張一樣，從牌尾補牌" }],
            title: "胡牌的樣子",
            summary: "16 張麻將：胡牌時是 5 組面子＋1 對眼。",
            blocks: [
                { type: "p", text: "台灣麻將每人手上 16 張。摸進或胡到第 17 張時，如果剛好排成「5 組面子＋1 對眼」，就是胡牌。" },
                { type: "list", items: ["順子：同花色連續三張，例如 三四五萬。字牌不能組順子。", "刻子：三張一樣的牌，例如 三張紅中。", "槓子：四張一樣的牌，算一組面子，但要從牌尾多補一張。", "眼（也叫將）：一對一樣的牌，整副牌只能有一對。"] },
                { type: "tiles", label: "順子、刻子、眼", groups: ["345m", "777p", "中中中", "99s"] },
                { type: "p", text: "下面是一副胡牌：四組順子、一組刻子，加上一對五筒當眼。" },
                { type: "tiles", label: "完整的胡牌（17 張）", groups: ["123m", "678m", "234p", "789s", "東東東", "55p"] },
                { type: "tip", text: "九萬、一萬不能接在一起：順子不能從 9 繞回 1。" }
            ],
            quiz: [
                { q: "胡牌時手上要排成幾組面子加幾對眼？", options: ["4 組＋1 對", "5 組＋1 對", "5 組＋2 對"], answer: 1, explain: "16 張麻將胡牌是 17 張：5 組面子（15 張）＋1 對眼（2 張）。" },
                { q: "「東南西」三張能算一組順子嗎？", options: ["可以", "不行"], answer: 1, explain: "字牌只能組刻子或槓子，不能組順子。" }
            ]
        },
        {
            id: "start",
            short: "開局",
            brief: "座位、抓牌、補花",
            points: [{ icon: "wind", title: "座位東南西北", desc: "輪流順序是逆時針" }, { icon: "cards", title: "莊家拿 17 張", desc: "其他人 16 張，莊家先打" }, { icon: "flower", title: "花牌亮出來", desc: "從牌尾補，直到沒有花" }, { icon: "dice", title: "擲骰決定開門", desc: "依點數從哪家牌牆開始拿" }],
            title: "開局與補花",
            summary: "誰當莊、抓幾張、拿到花怎麼辦。",
            blocks: [
                { type: "p", text: "四個人分坐東、南、西、北。第一局由擲骰決定誰當莊家，莊家坐東位。輪到的順序是逆時針：東 → 南 → 西 → 北，坐在你右手邊的人是你的「下家」，左手邊是「上家」。" },
                { type: "list", items: ["洗牌、疊成牌牆（每人面前兩層）。", "莊家擲骰子，依點數決定從哪一家的牌牆開始拿（開門）。", "每人抓 16 張，莊家多拿一張，共 17 張。", "大家把花牌亮出來，從牌尾補牌；補到的又是花就再補，直到手上沒有花。", "莊家先打出一張牌，遊戲開始。"] },
                { type: "tip", text: "補花一定從牌尾補，不是從正常摸牌的那一頭拿。" }
            ],
            quiz: [
                { q: "開局時莊家手上有幾張牌？", options: ["16 張", "17 張", "18 張"], answer: 1, explain: "大家抓 16 張，莊家多一張共 17 張，所以由莊家先打牌。" },
                { q: "拿到花牌要怎麼辦？", options: ["留在手上", "亮在桌上，從牌尾補一張", "直接打出去"], answer: 1, explain: "花牌要亮出來，再從牌尾補一張，手上保持 16 張。" }
            ]
        },
        {
            id: "turns",
            short: "吃碰槓",
            brief: "摸打與吃碰槓",
            points: [{ icon: "hand", title: "吃只能吃上家", desc: "湊成同花色的順子" }, { icon: "cards", title: "碰誰的都可以", desc: "碰完輪到你打牌" }, { icon: "plus", title: "槓完從牌尾補", desc: "明槓、暗槓、加槓" }, { icon: "target", title: "胡＞碰槓＞吃", desc: "同一張牌搶的時候" }],
            title: "摸打與吃碰槓",
            summary: "輪到你就摸一張打一張；別人的牌可以吃、碰、槓。",
            blocks: [
                { type: "p", text: "輪到自己時，先摸一張，再打出一張不要的牌，手上一直保持 16 張。別人打出的牌如果剛好用得上，可以喊吃、碰或槓，把牌拿過來，再亮在桌上。" },
                { type: "list", items: ["吃：只能吃「上家」打的牌，湊成順子。", "碰：任何人打的牌都可以碰，湊成刻子。碰完輪到你打牌，中間的人就跳過。", "明槓：手上有三張一樣的，別人打出第四張。", "暗槓：自己摸齊四張一樣的，蓋著放。", "加槓：已經碰過的刻子，自己又摸到第四張。", "槓完一律從牌尾補一張，再打出一張。"] },
                { type: "tiles", label: "上家打出六萬，你手上有四萬五萬，可以「吃」成順子", groups: ["45m", "6m"] },
                { type: "p", text: "同一張牌好幾個人都要的時候，優先順序是：胡 ＞ 碰、槓 ＞ 吃。" },
                { type: "tip", text: "吃、碰、明槓過的牌會亮在桌上，整局就不是「門清」了，會少一台。" }
            ],
            quiz: [
                { q: "誰打的牌可以「吃」？", options: ["只有上家", "只有下家", "任何人"], answer: 0, explain: "吃只能吃上家（坐你左手邊、在你前一個打牌的人）。" },
                { q: "上家打出一張牌，你要吃、對面要碰，誰優先？", options: ["你（吃）", "對面（碰）"], answer: 1, explain: "碰和槓比吃優先；要胡的人又比碰槓優先。" }
            ]
        },
        {
            id: "ready",
            short: "聽牌胡牌",
            brief: "聽牌型、自摸放槍",
            points: [{ icon: "eye", title: "兩面聽兩種牌", desc: "四五萬聽三萬或六萬" }, { icon: "target", title: "獨聽多 1 台", desc: "邊張、中洞、單吊" }, { icon: "hand", title: "自摸三家都付", desc: "放槍只有打出的人付" }, { icon: "alert", title: "截胡先講好", desc: "一炮多響看家規" }],
            title: "聽牌與胡牌",
            summary: "差一張就胡叫做聽牌；聽法決定能胡幾種牌。",
            blocks: [
                { type: "p", text: "手上只差一張就能胡，叫做「聽牌」。聽的牌被別人打出來，你胡了，叫「放槍」（打出的人要付錢）；自己摸到，叫「自摸」（三家都要付）。" },
                { type: "tiles", label: "兩面聽：四五萬，聽三萬或六萬", groups: ["45m"] },
                { type: "tiles", label: "邊張：一二條，只能聽三條", groups: ["12s"] },
                { type: "tiles", label: "中洞（嵌張）：三五筒，只能聽四筒", groups: ["35p"] },
                { type: "tiles", label: "單吊：只剩一張北，等另一張北做眼", groups: ["北"] },
                { type: "tiles", label: "雙碰：兩對，等任一種湊成刻子", groups: ["77m", "白白"] },
                { type: "p", text: "邊張、中洞、單吊都只聽一種牌，叫「獨聽」，比較難胡，所以多算 1 台。兩面和雙碰聽兩種牌，不算獨聽。" },
                { type: "tip", text: "同一張牌有兩個人都要胡時，常見家規是「截胡」：從放槍的人往下數，最先輪到的人胡。也有家規可以一炮多響，開打前先講好。" }
            ],
            quiz: [
                { q: "手上有「六七條」，聽什麼？", options: ["只聽八條", "五條或八條", "六條或七條"], answer: 1, explain: "六七條是兩面聽，五條或八條都能湊成順子。" },
                { q: "下面哪一種是「獨聽」？", options: ["兩面", "中洞", "雙碰"], answer: 1, explain: "中洞只聽中間那一張，是獨聽；兩面和雙碰都聽兩種。" }
            ]
        },
        {
            id: "dealer",
            short: "輪莊流局",
            brief: "莊家、風圈、流局",
            points: [{ icon: "refresh", title: "莊家胡就連莊", desc: "流局也連莊" }, { icon: "wind", title: "閒家胡就換莊", desc: "由下家接著當莊" }, { icon: "grid", title: "四圈打完一將", desc: "東南西北風圈依序走" }, { icon: "alert", title: "流局留牌", desc: "常見留最後 16 張不摸" }],
            title: "輪莊與流局",
            summary: "莊家怎麼換、風圈怎麼走、沒人胡怎麼辦。",
            blocks: [
                { type: "list", items: ["莊家胡牌：繼續當莊，叫「連莊」。", "沒有人胡（流局）：莊家也連莊。", "閒家胡牌：換莊家的下家當莊（下莊）。"] },
                { type: "p", text: "四個人都當過一次莊，就打完一「圈」。第一圈是東風圈，接著南風圈、西風圈、北風圈，四圈打完叫「一將」。目前是哪一圈，就是計算「圈風」用的方向。" },
                { type: "p", text: "牌牆摸到最後還沒人胡，就是流局。常見家規會留最後 16 張（8 墩）不摸，摸到只剩這些就流局，各地規定不太一樣。" },
                { type: "tip", text: "連莊越多次，莊家台越多（連 1 拉 1 算 2 台、連 2 拉 2 算 4 台），所以大家都會特別想把連莊的莊家拉下來。" }
            ],
            quiz: [
                { q: "南家（閒家）胡牌之後，下一局誰當莊？", options: ["原本的莊家", "原本莊家的下家", "胡牌的人"], answer: 1, explain: "閒家胡牌就下莊，由原本莊家的下家接著當莊。" },
                { q: "流局（沒人胡）時，莊家怎麼辦？", options: ["連莊", "下莊"], answer: 0, explain: "流局時莊家連莊。" }
            ]
        },
        {
            id: "money",
            short: "台數付錢",
            brief: "底與台怎麼算錢",
            points: [{ icon: "coins", title: "底＋台數×台錢", desc: "100 底 20 台，3 台是 160 元" }, { icon: "hand", title: "放槍一人付", desc: "只有打出那張的人付" }, { icon: "cards", title: "自摸三家付", desc: "三家付一樣的錢" }, { icon: "crown", title: "莊家台只對莊家", desc: "閒家自摸時莊家多付" }],
            title: "台數與付錢",
            summary: "底＋台數×台錢；放槍一人付、自摸三家付。",
            blocks: [
                { type: "p", text: "台灣麻將用「底」和「台」算錢。例如「100 底 20 台」：胡牌先拿 100 元的底，每一台再多 20 元。3 台就是 100＋3×20＝160 元。" },
                { type: "list", items: ["放槍：只有打出那張牌的人付。", "自摸：其他三家都要付同樣的錢。", "莊家台：莊家胡牌時三家都付莊家台；閒家胡牌時，只有莊家要多付莊家台（含連莊台）。", "就算 0 台也可以胡，只拿底。"] },
                { type: "tip", text: "例如閒家自摸 3 台、莊家沒有連莊：兩個閒家各付 3 台，莊家付 3＋1＝4 台。" }
            ],
            quiz: [
                { q: "100 底 20 台，你放槍給別人 4 台，要付多少？", options: ["120 元", "180 元", "400 元"], answer: 1, explain: "100＋4×20＝180 元。" },
                { q: "閒家自摸 2 台、莊家連 1 拉 1。莊家要付幾台？", options: ["2 台", "3 台", "5 台"], answer: 2, explain: "2 台＋莊家 1 台＋連 1 拉 1 的 2 台＝5 台。另外兩家各付 2 台。" }
            ]
        },
        {
            id: "common",
            short: "常見台數",
            brief: "新手先記這幾種",
            points: [{ icon: "check", title: "門清自摸 3 台", desc: "不再另算門清、自摸" }, { icon: "target", title: "獨聽 1 台", desc: "邊張、中洞、單吊" }, { icon: "flower", title: "正花每張 1 台", desc: "東位春梅、南位夏蘭" }, { icon: "grid", title: "混一色 4、清一色 8", desc: "大牌到速查表查" }],
            title: "最常見的台數",
            summary: "新手先記住這幾種，就能算大部分的牌。",
            blocks: [
                { type: "list", items: ["莊家 1 台；連莊每次加 2 台（連 N 拉 N）。", "自摸 1 台；門清 1 台；門清又自摸合計 3 台。", "獨聽（邊張、中洞、單吊）1 台。", "圈風、門風的刻子各 1 台；中、發、白的刻子每副 1 台。", "正花每張 1 台；一整組春夏秋冬或梅蘭竹菊（花槓）2 台。", "碰碰胡 4 台、混一色 4 台、清一色 8 台。"] },
                { type: "tiles", label: "混一色：只有一種數牌加字牌", groups: ["123s", "567s", "999s", "東東東", "發發"] },
                { type: "tiles", label: "清一色：整副只有一種數牌", groups: ["123p", "345p", "666p", "789p", "22p"] },
                { type: "p", text: "其他大牌（大三元、四喜、字一色、天胡……）可以到「速查表」查，或直接用「算台數」勾選，工具會自動把不能重複計算的項目拿掉。" }
            ],
            quiz: [
                { q: "門清又自摸，一共算幾台？", options: ["2 台", "3 台", "4 台"], answer: 1, explain: "門清自摸合計 3 台（不再另外算門清 1、自摸 1）。" },
                { q: "你坐南位，摸到「蘭」，算正花嗎？", options: ["算", "不算"], answer: 0, explain: "南位的正花是夏和蘭。" }
            ]
        },
        {
            id: "tips",
            short: "實戰技巧",
            brief: "先求胡、少放槍",
            points: [{ icon: "cards", title: "先丟孤張字牌", desc: "但別人碰過的要小心" }, { icon: "eye", title: "留兩面", desc: "聽的牌比較多" }, { icon: "hand", title: "注意上家", desc: "能吃的牌都從上家來" }, { icon: "bulb", title: "算剩幾張", desc: "剩太少可以考慮換聽" }],
            title: "新手實戰技巧",
            summary: "先求胡、少放槍。",
            blocks: [
                { type: "list", items: ["開局先打用不到的孤張字牌，但如果場上已經有人碰了同一種，留著的那張別人很可能在等。", "盡量留「兩面」（如四五萬），少留邊張、中洞，聽的牌比較多。", "別人剛打過的牌（現物）通常比較安全；越到後面，越要看桌上缺什麼牌。", "上家打什麼要特別注意：你能吃的牌都從上家來。", "聽牌後算一算：你要的牌桌上已經出現幾張？剩越少越難胡，可以考慮換聽。"] },
                { type: "tip", text: "練習區有「聽牌練習」，隨機出一手同花色的牌讓你找聽什麼，是練看牌最快的方法。" }
            ],
            quiz: [
                { q: "手上有「二三萬」和「七九萬」，留哪一組比較好胡？", options: ["二三萬（兩面）", "七九萬（中洞）"], answer: 0, explain: "二三萬可以聽一萬或四萬兩種；七九萬只能聽八萬。" }
            ]
        }
    ];

    // 練習題：melds 是亮在桌上的面子，hand 是胡牌前手上的牌，win 是胡的那張
    const PRACTICE = [
        {
            id: "q01", title: "中洞放槍", round: "東", seat: "南", dealer: false, winType: "discard",
            hand: "123m456m234p678s99s46p", win: "5p", wait: "single",
            input: { exposure: "closed", wait: "single" },
            expect: { base: 2, dealer: 2, pay: 2 }
        },
        {
            id: "q02", title: "莊家門清自摸", round: "東", seat: "東", dealer: true, winType: "self", flowers: "春菊",
            hand: "234m567m345p999s55p78s", win: "6s", wait: "two",
            input: { exposure: "closed", wait: "two", concealedPungs: 1 },
            expect: { base: 4, dealer: 5, pay: 5 }
        },
        {
            id: "q03", title: "碰了字牌再自摸", round: "東", seat: "南", dealer: false, winType: "self", flowers: "夏", ask: "other",
            melds: [{ type: "pung", tiles: "中中中" }, { type: "pung", tiles: "東東東" }],
            hand: "123p789s4556m", win: "5m", wait: "single",
            input: { exposure: "open", wait: "single", dragonPungs: ["中"], windPungs: ["東"] },
            expect: { base: 5, dealer: 6, pay: 6 }
        },
        {
            id: "q04", title: "碰碰胡加暗刻", round: "南", seat: "西", dealer: false, winType: "self", ask: "dealer",
            melds: [{ type: "pung", tiles: "222m" }, { type: "pung", tiles: "999p" }],
            hand: "555s777s33m白白", win: "白", wait: "two",
            input: { exposure: "open", wait: "two", pengpeng: true, concealedPungs: 3, dragonPungs: ["白"] },
            expect: { base: 8, dealer: 9, pay: 9 }
        },
        {
            id: "q05", title: "清一色（小心還有別的）", round: "東", seat: "北", dealer: false, winType: "discard",
            hand: "123p456p789p345p22p67p", win: "8p", wait: "two",
            input: { exposure: "closed", wait: "two", suit: "qing", pinghu: true },
            expect: { base: 11, dealer: 11, pay: 11 }
        },
        {
            id: "q06", title: "連莊的大三元", round: "南", seat: "東", dealer: true, streak: 2, winType: "discard",
            melds: [{ type: "pung", tiles: "中中中" }, { type: "pung", tiles: "發發發" }],
            hand: "白白123m456s77p", win: "白", wait: "two",
            input: { exposure: "open", wait: "two", dragonPungs: ["中", "發", "白"] },
            expect: { base: 8, dealer: 13, pay: 13 }
        },
        {
            id: "q07", title: "平胡", round: "東", seat: "南", dealer: false, winType: "discard",
            melds: [{ type: "chow", tiles: "345m" }],
            hand: "678m234p567s99p23s", win: "4s", wait: "two",
            input: { exposure: "open", wait: "two", pinghu: true },
            expect: { base: 2, dealer: 2, pay: 2 }
        },
        {
            id: "q08", title: "全求人", round: "東", seat: "北", dealer: false, winType: "discard",
            melds: [{ type: "chow", tiles: "123m" }, { type: "pung", tiles: "555p" }, { type: "chow", tiles: "789s" }, { type: "pung", tiles: "北北北" }, { type: "chow", tiles: "456m" }],
            hand: "8s", win: "8s", wait: "single",
            input: { exposure: "allOpen", wait: "single", windPungs: ["北"] },
            expect: { base: 3, dealer: 3, pay: 3 }
        },
        {
            id: "q09", title: "槓上開花的混一色", round: "南", seat: "西", dealer: false, winType: "self", ask: "other",
            melds: [{ type: "kong", tiles: "發發發發" }],
            hand: "123s456s789s67s南南", win: "8s", wait: "two",
            input: { exposure: "open", wait: "two", dragonPungs: ["發"], suit: "hun", gangshang: true },
            expect: { base: 7, dealer: 8, pay: 8 }
        },
        {
            id: "q10", title: "花槓加正花", round: "東", seat: "南", dealer: false, winType: "discard", flowers: "春夏秋冬蘭",
            hand: "234m678m345p456s11s78p", win: "9p", wait: "two",
            input: { exposure: "closed", wait: "two" },
            expect: { base: 4, dealer: 4, pay: 4 }
        },
        {
            id: "q11", title: "挑戰：字一色", round: "東", seat: "西", dealer: false, winType: "self", ask: "other",
            melds: [{ type: "pung", tiles: "東東東" }, { type: "pung", tiles: "南南南" }],
            hand: "中中中西西西發發白白", win: "發", wait: "two",
            input: { exposure: "open", wait: "two", suit: "zi", windPungs: ["東", "南", "西"], dragonPungs: ["中", "發"], pair: "白", concealedPungs: 3 },
            expect: { base: 25, dealer: 26, pay: 26 }
        },
        {
            id: "q12", title: "莊家放槍、河底撈魚", round: "西", seat: "北", dealer: false, discarderIsDealer: true, streak: 1, winType: "discard",
            hand: "123m345m789p234s55s67m", win: "8m", wait: "two",
            input: { exposure: "closed", wait: "two", hedi: true, pinghu: true },
            expect: { base: 4, dealer: 7, pay: 7 }
        }
    ];

    // 把題目情境轉成 core.calculate 的輸入
    function practiceInput(question) {
        return {
            winnerIsDealer: question.dealer,
            streak: question.streak || 0,
            winType: question.winType,
            discarderIsDealer: Boolean(question.discarderIsDealer),
            roundWind: question.round,
            seatWind: question.seat,
            flowers: question.flowers ? Array.from(question.flowers) : [],
            ...question.input
        };
    }

    // 題目問的是哪一家要付的台數
    function practiceAsk(question) {
        if (question.winType === "discard") return { key: "pay", text: question.discarderIsDealer ? "放槍的莊家要付幾台？" : "放槍的人要付幾台？" };
        if (question.dealer) return { key: "pay", text: "你是莊家，三家各付幾台？" };
        if (question.ask === "dealer") return { key: "dealer", text: "莊家要付幾台？" };
        return { key: "base", text: "兩個閒家各付幾台？（莊家另外計）" };
    }

    return { LESSONS, PRACTICE, practiceInput, practiceAsk };
});
