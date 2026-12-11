/*
 * 嘸蝦米學習資料：26 個字根鍵、字根說明、課程、拆字範例與打字短文。
 * Node 測試與瀏覽器共用；字碼在 codes.js，計算在 core.js，畫面在 app.js。
 *
 * KEYS：每個鍵的字根分成 形（長得像）、音（念起來像）、義（意思）、其他（要硬記的）、簡速（整個常用字當字根）。
 *       字根寫法就是拆字範例裡用的名稱；「其頭」這類部件名稱的說明寫在 PART_NAMES。
 * DECOMP：一行一個字：「字 字母+字根 …」，「+字母」是補碼。字根超過四個時自動取前三個加最後一個。
 *         每一行拆出來的碼都要是那個字的碼（打完按空白鍵直接出字），由 tests/check-table.cjs 對照碼表核對。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.BoshiamyData = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const GROUPS = [
        { id: "shape", name: "形", hint: "長得像這個字母" },
        { id: "sound", name: "音", hint: "念起來像這個字母" },
        { id: "meaning", name: "義", hint: "英文意思或數字的開頭" },
        { id: "other", name: "其他", hint: "形音義都不明顯，要記起來" },
        { id: "quick", name: "簡速", hint: "整個常用字當一個字根，熟了再學" }
    ];

    const KEYS = {
        A: { shape: ["亼", "寸"], sound: ["也"], meaning: ["丶"], other: ["金"], quick: ["俞", "良", "成", "龍", "華"] },
        B: { shape: ["阝"], sound: ["八", "半", "不", "比"], meaning: ["人", "入", "丷"], other: [], quick: ["並", "前", "曾", "義", "舍"] },
        C: { shape: ["尸", "巴"], sound: ["七", "西", "夕"], meaning: ["車", "中", "央", "虫", "史"], other: ["柬頭"], quick: ["舛", "盍"] },
        D: { shape: ["力"], sound: ["大", "刀", "鬥", "歹", "豆", "斗"], meaning: ["日"], other: [], quick: ["曷", "既", "耑"] },
        E: { shape: ["彐", "山", "爫", "爪"], sound: ["一", "尹", "酉", "與"], meaning: [], other: ["屯", "丑", "聿", "那左"], quick: ["易", "夷", "帚", "司"] },
        F: { shape: ["上", "下", "北", "匕"], sound: ["四", "方", "戶", "飛", "丰"], meaning: ["火", "灬", "卌", "皿", "罒"], other: ["曲", "亡"], quick: ["發", "奏"] },
        G: { shape: [], sound: ["干", "甘", "瓜", "夾", "臼"], meaning: ["女"], other: ["千", "爿"], quick: ["即", "就", "垂", "喬", "旁"] },
        H: { shape: [], sound: ["乎", "禾"], meaning: ["手", "心", "忄"], other: ["龶"], quick: ["很", "愛", "或", "者", "首", "巷"] },
        I: { shape: ["工", "言", "丨", "亅"], sound: [], meaning: ["我"], other: ["欠"], quick: ["申", "甫", "應"] },
        J: { shape: ["十", "扌"], sound: ["井", "夬"], meaning: [], other: [], quick: ["是", "冓", "直", "祭", "故"] },
        K: { shape: [], sound: ["九", "开", "气", "其頭"], meaning: ["王", "斤"], other: ["黃"], quick: ["甚", "癸", "咸"] },
        L: { shape: ["厂", "丆", "广"], sound: ["六", "立", "亠", "來"], meaning: [], other: ["耒", "辛"], quick: ["新", "夜", "路", "親", "京頭"] },
        M: { shape: ["冊", "彡", "且", "雙撇"], sound: ["米", "目", "毛", "矛", "門", "馬頭"], meaning: [], other: [], quick: ["曼", "買"] },
        N: { shape: ["勹", "冖", "宀", "冂", "㇏"], sound: ["寅"], meaning: [], other: ["角", "巾"], quick: ["周", "包", "象", "求", "敬"] },
        O: { shape: ["口", "囗", "〇", "亞"], sound: [], meaning: [], other: [], quick: ["單", "嚴", "貫"] },
        P: { shape: ["卩", "丿"], sound: ["皮", "平", "卜", "片", "夂", "攵"], meaning: ["亻"], other: ["至"], quick: ["個", "條", "修"] },
        Q: { shape: ["田"], sound: ["弓", "冎"], meaning: [], other: ["里", "犭", "兼"], quick: ["畢", "規", "貴"] },
        R: { shape: ["乃", "几", "儿"], sound: ["二", "耳", "爾"], meaning: ["刂", "廾", "艹"], other: ["臣"], quick: ["而", "兆", "樂", "考"] },
        S: { shape: ["川", "巛"], sound: ["三", "小", "少", "糸", "身", "世", "生", "學頭"], meaning: [], other: ["牛", "牛頭"], quick: ["當"] },
        T: { shape: ["丁", "マ"], sound: ["云"], meaning: ["木"], other: [], quick: ["頁", "更", "充", "弟"] },
        U: { shape: ["凵", "厶"], sound: ["又", "永", "月", "于", "予", "雨", "魚頭"], meaning: [], other: ["才"], quick: ["能"] },
        V: { shape: ["𠂉"], sound: ["弗"], meaning: ["隹"], other: ["衤", "鬼"], quick: ["覽", "詹", "敏"] },
        W: { shape: ["幺", "廴", "辶", "了"], sound: ["五", "文", "午", "巫", "瓦"], meaning: ["水", "氵"], other: [], quick: ["武", "韋", "谷"] },
        X: { shape: ["乂", "ナ"], sound: ["食", "氏", "升"], meaning: [], other: ["牙"], quick: ["商", "專", "鄉"] },
        Y: { shape: ["州點"], sound: ["乛"], meaning: [], other: ["士", "土"], quick: ["幸", "原", "憂", "厭"] },
        Z: { shape: ["乙"], sound: ["竹", "子", "舟", "止", "走腳"], meaning: [], other: ["虍"], quick: [] }
    };

    // 部件名稱：字根表裡用簡稱，畫面顯示時換成看得懂的說明。
    const PART_NAMES = {
        柬頭: "柬（上半）", 那左: "那（左半）", 其頭: "其（上半）", 京頭: "京（上半）", 雙撇: "彳的兩撇",
        馬頭: "馬（上半）", 學頭: "學（上半）", 牛頭: "先（上半）", 魚頭: "魚（上半）", 州點: "州的點",
        走腳: "走（下半）", "㇏": "捺", 龶: "青（上半）", "𠂉": "乞（上半）", 丆: "石（外框）"
    };

    // 字根為什麼放這個鍵：只寫有明顯道理的，其他看分組就好。
    const NOTES = {
        亼: "尖頭像 A", 也: "念 yě", 丶: "一點",
        八: "念 bā", 半: "念 bàn", 不: "念 bù", 比: "念 bǐ",
        七: "念 qī", 西: "注音ㄒ放在 C", 夕: "注音ㄒ放在 C", 車: "Car", 中: "Center", 虫: "長得像中", 史: "長得像中", 央: "長得像中", 尸: "開口像 C", 巴: "開口像 C",
        大: "念 dà", 刀: "念 dāo", 豆: "念 dòu", 斗: "念 dǒu", 日: "Day",
        一: "念 yī", 山: "E 倒過來像山", 彐: "像 E", 尹: "念 yǐn",
        四: "Four", 方: "念 fāng", 飛: "念 fēi", 火: "Fire", 灬: "四點是火",
        干: "念 gān", 瓜: "念 guā", 甘: "念 gān", 女: "Girl", 千: "長得像干",
        禾: "念 hé", 乎: "念 hū", 手: "Hand", 心: "Heart", 忄: "心字旁",
        工: "像 I", 丨: "一豎像 I", 亅: "豎勾像 I", 我: "英文 I＝我",
        十: "日語念 jū", 扌: "手字旁，有十字交叉", 井: "念 jǐng",
        九: "日語念 kyū", 王: "King", 斤: "Kilo", 开: "念 kāi",
        六: "念 liù", 立: "念 lì", 來: "念 lái", 厂: "像 L 的轉角", 广: "像 L 的轉角",
        米: "念 mǐ", 目: "念 mù", 毛: "念 máo", 門: "念 mén", 矛: "念 máo",
        勹: "像 n", 冖: "像 n", 宀: "像 n", 冂: "像 n", "㇏": "捺",
        口: "像 O", 囗: "像 O", 〇: "就是 O",
        亻: "People", 皮: "念 pí", 平: "念 píng", 片: "念 piàn", 卩: "像 P",
        二: "念 èr", 耳: "念 ěr", 爾: "念 ěr", 儿: "念 ér",
        三: "念 sān", 小: "Small", 少: "念 shǎo", 生: "念 shēng", 身: "念 shēn", 世: "念 shì", 糸: "常念 sī（絲）", 川: "三直，跟三同鍵",
        木: "Tree", 丁: "像 T",
        月: "念 yuè", 又: "念 yòu", 雨: "念 yǔ", 永: "念 yǒng", 于: "念 yú", 予: "念 yǔ", 凵: "像 U", 厶: "像收口的 U",
        隹: "佳＝Very good", 衤: "兩點像 V",
        水: "Water", 氵: "三點水", 五: "念 wǔ", 文: "念 wén", 午: "念 wǔ", 巫: "念 wū", 瓦: "念 wǎ",
        乂: "像 X", ナ: "像 X 交叉", 食: "注音ㄕ放在 X", 氏: "注音ㄕ放在 X", 升: "注音ㄕ放在 X",
        子: "念 zǐ", 竹: "念 zhú", 止: "念 zhǐ", 舟: "念 zhōu", 乙: "像 Z"
    };

    // 補碼：不足三碼時補最後一筆，各字母代表的筆形。
    const LAST_STROKE = {
        A: "丶 點", E: "一 橫", I: "丨亅 直、豎勾", J: "十 交叉", L: "乚 豎彎勾", N: "㇏ 捺",
        O: "口 框", P: "丿 撇", X: "乂 交叉", Y: "乛 橫勾"
    };

    const DECOMP = `
        人 B人 +N
        大 D大 +N
        小 S小 +A
        口 O口 +O
        日 D日 +O
        月 U月 +E
        山 E山 +I
        水 W水 +N
        火 F火 +N
        木 T木 +N
        金 A金 +E
        田 Q田 +O
        目 M目 +O
        米 M米 +N
        門 M門 +I
        手 H手 +J
        心 H心 +A
        女 G女 +X
        文 W文 +X
        王 K王 +E
        工 I工 +E
        立 L立 +E
        上 F上 +E
        下 F下 +A
        中 C中 +I
        西 C西 +O
        言 I言 +O
        車 C車 +J
        子 Z子 +J
        生 S生 +E
        又 U又 +X
        才 U才 +P
        力 D力 +X
        不 B不 +A
        了 W了 +I
        也 A也 +L
        我 I我 +X
        世 S世 +L
        比 B比 +L
        入 B入 +P
        平 P平 +J
        飛 F飛 +J
        方 F方 +Y
        干 G干 +V
        士 Y士 +E
        史 C史 +X
        片 P片 +Y
        身 S身 +X
        少 S少 +P
        亞 O亞 +E
        且 M且 +E
        至 P至 +E
        爾 R爾 +X
        粉 M米 B八 D刀
        哈 O口 A亼 O口
        命 A亼 O口 P卩
        的 P丿 D日 N勹 A丶
        是 D日 E一 Z止
        在 Xナ I丨 Y土
        有 Xナ U月 +E
        他 P亻 A也 +L
        這 I言 W辶 +N
        個 P亻 O囗 J十 O口
        們 P亻 M門 +I
        和 H禾 O口 +O
        地 Y土 A也 +L
        到 P至 R刂 +I
        說 I言 B丷 O口 R儿
        時 D日 Y土 A寸
        要 C西 G女 +X
        就 L亠 O口 S小 A丶 K九
        過 Q冎 O口 W辶
        之 A丶 Z乙 +N
        你 P亻 N勹 S小
        那 E那左 B阝 +I
        得 M雙撇 I丨 D日 E一 A寸
        往 M雙撇 I丨 A丶 K王
        從 M雙撇 I丨 B人 B人 Z止
        行 M雙撇 I丨 R二 I亅
        裡 V衤 Q里 +E
        道 H首 W辶 +N
        所 F戶 K斤 +I
        多 C夕 C夕 +A
        經 S糸 S巛 I工
        去 Y土 U厶 +A
        法 W氵 Y土 U厶
        學 S學頭 N冖 Z子
        如 G女 O口 +O
        都 Y土 P丿 D日 B阝
        者 Y土 P丿 D日
        同 N冂 E一 O口
        現 K王 M目 R儿
        見 M目 R儿 +L
        當 S小 N冖 O口 Q田
        種 H禾 G千 Q里
        重 G千 Q里 +E
        動 G千 Q里 D力
        看 H手 M目 +O
        定 N宀 E一 Z止
        天 E一 D大 +N
        分 B八 D刀 +P
        進 V隹 W辶 +N
        好 G女 Z子 +J
        部 L立 O口 B阝
        其 K其頭 B八 +A
        期 K其頭 B八 U月
        些 Z止 F匕 R二
        主 A丶 K王 +E
        樣 T木 B丷 K王 U永
        理 K王 Q里 +E
        本 T木 E一 +J
        前 B丷 E一 U月 R刂
        開 M門 K开 +J
        但 P亻 D日 E一
        因 O囗 D大 +N
        只 O口 B八 +A
        想 T木 M目 H心
        明 D日 U月 +E
        性 H忄 S生 +E
        知 V𠂉 D大 O口
        全 B人 K王 +E
        情 H忄 H龶 U月
        正 E一 Z止 +E
        政 E一 Z止 P攵
        外 C夕 P卜 +A
        間 M門 D日 +O
        問 M門 O口 +O
        最 D日 R耳 U又
        物 S牛 N勹 M彡
        向 P丿 N冂 O口
        美 B丷 K王 D大
        相 T木 M目 +O
        被 V衤 P皮 +X
        利 H禾 R刂 +I
        什 P亻 J十 +J
        等 Z竹 Y土 A寸
        新 L立 T木 K斤
        加 D力 O口 +O
        話 I言 G千 O口
        合 A亼 O口 +O
        給 S糸 A亼 O口
        特 S牛 Y土 A寸
        信 P亻 I言 O口
        化 P亻 F匕 +L
        位 P亻 L立 +E
        任 P亻 K王 +E
        先 S牛頭 R儿 +L
        員 O口 M目 B八
        名 C夕 O口 +O
        各 P夂 O口 +O
        走 Y土 Z走腳 +N
        活 W氵 G千 O口
        別 O口 D力 R刂
        打 J扌 T丁 +I
        何 P亻 T丁 O口
        安 N宀 G女 +X
        結 S糸 Y士 O口
        受 E爫 N冖 U又
        太 D大 A丶 +A
        量 D日 E一 Q里
        建 E聿 W廴 +N
        做 P亻 J十 O口 P攵
        接 J扌 L立 G女
        件 P亻 S牛 +J
        計 I言 J十 +J
        指 J扌 F匕 D日
        克 J十 O口 R儿
        許 I言 W午 +J
        社 R二 S小 Y土
        空 N宀 B八 I工
        決 W氵 J夬 +N
        治 W氵 U厶 O口
        馬 M馬頭 F灬 +A
        科 H禾 D斗 +J
        基 K其頭 B八 Y土
        白 P丿 D日 +O
        光 S小 E一 R儿
        放 F方 P攵 +X
        思 Q田 H心 +A
        完 N宀 R二 R儿
        設 I言 R几 U又
        路 O口 Z止 P夂 O口
        品 O口 O口 O口
        住 P亻 A丶 K王
        告 S牛 O口 +O
        交 L六 X乂 +X
        取 R耳 U又 +X
        拉 J扌 L立 +E
        格 T木 P夂 O口
        共 R廾 B八 +A
        清 W氵 H龶 U月
        切 C七 D刀 +P
        院 B阝 N宀 R二 R儿
        步 Z止 S小 P丿
        造 S牛 O口 W辶
        持 J扌 Y土 A寸
        組 S糸 M且 +E
        林 T木 T木 +N
        快 H忄 J夬 +N
        英 R艹 C央 +N
        近 K斤 W辶 +N
        始 G女 U厶 O口
        呢 O口 C尸 F匕
        存 Xナ I丨 Z子
        台 U厶 O口 +O
        字 N宀 Z子 +J
        連 C車 W辶 +N
        算 Z竹 M目 R廾
        花 R艹 P亻 F匕
        石 L丆 O口 +O
        府 L广 P亻 A寸
        況 W氵 O口 R儿
        請 I言 H龶 U月
        技 J扌 J十 U又
        約 S糸 N勹 A丶
        示 R二 S小 +A
        息 P丿 M目 H心
        究 N宀 B八 K九
        精 M米 H龶 U月
        支 J十 U又 +X
        消 W氵 S小 U月
        企 B人 Z止 +E
        功 I工 D力 +X
        嗎 O口 M馬頭 F灬
        委 H禾 G女 +X
        查 T木 D日 E一
        早 D日 J十 +J
        吧 O口 C巴 +L
        阿 B阝 T丁 O口
        李 T木 Z子 +J
        談 I言 F火 F火
        吃 O口 V𠂉 Z乙
        引 Q弓 I丨 +I
        另 O口 D力 +X
        注 W氵 A丶 K王
        語 I言 W五 O口
        仍 P亻 R乃 +P
        按 J扌 N宀 G女
        青 H龶 U月 +E
        誰 I言 V隹 +E
        輸 C車 A亼 U月 R刂
        碼 L丆 O口 M馬頭 F灬
        錯 A金 R廾 D日
        嘸 O口 V𠂉 F卌 F灬
        蝦 C虫 O口 F匕 U又
        票 C西 R二 S小
        朋 U月 U月 +E
        靈 U雨 O口 O口 O口 W巫
        魷 U魚頭 F灬 A丶 K九
        玉 K王 A丶 +A
        州 Y州點 Y州點 Y州點
        哥 T丁 O口 T丁 O口
        抬 J扌 U厶 O口
        咖 O口 D力 O口
        練 S糸 C柬頭 S小
`;

    // 課程：每課的說明、例字（顯示拆法）與小測驗。
    // quiz：type "key" 看字根按鍵；type "code" 看字打碼（任何一個能直接出字的碼都算對，want 是要教的那個碼）。
    const LESSONS = [
        {
            id: "intro",
            title: "認識嘸蝦米",
            body: [
                "嘸蝦米把中文字拆成「字根」，每個字根放在一個英文字母鍵上，一共 26 個字母鍵。",
                "一個字最少打 1 碼、最多 5 碼。打完字根按空白鍵送出；如果要的字不是第一個，按候選字前面的數字。",
                "打錯時按 Backspace 刪掉最後一碼，按 Esc 全部清掉重打。",
                "最簡單的開始：數字一到十，每個都只要 1 碼。"
            ],
            examples: ["一", "二", "三"],
            quiz: [
                { type: "code", char: "一", want: "E" }, { type: "code", char: "二", want: "R" }, { type: "code", char: "三", want: "S" },
                { type: "code", char: "四", want: "F" }, { type: "code", char: "五", want: "W" }, { type: "code", char: "六", want: "L" },
                { type: "code", char: "七", want: "C" }, { type: "code", char: "八", want: "B" }, { type: "code", char: "九", want: "K" },
                { type: "code", char: "十", want: "J" }
            ],
            tip: "數字的音：一 yī→E、二 èr→R、三 Sān→S、四 Four→F、五 Wǔ→W、六 Liù→L、七 Qī→C、八 Bā→B、九 日語 kyū→K、十 日語 jū→J。"
        },
        {
            id: "roots",
            title: "字根怎麼記：形、音、義",
            body: [
                "每個字根放在哪個鍵，大多有道理可以聯想，分成三種：",
                "形：長得像字母。口像 O、山倒向一邊像 E、工像 I、凵像 U、乂像 X。",
                "音：念起來像字母。大 dà→D、米 mǐ→M、皮 pí→P、八 bā→B、立 lì→L。",
                "義：英文意思的第一個字母。木 Tree→T、日 Day→D、火 Fire→F、女 Girl→G、手 Hand 和心 Heart→H、王 King→K、車 Car→C、水 Water→W、亻 People→P。",
                "少數字根沒有明顯道理（例如金在 A、土在 Y），就要硬記。「字根地圖」分頁可以看全部字根。"
            ],
            examples: [],
            quiz: [
                { type: "key", root: "口", want: "O" }, { type: "key", root: "木", want: "T" }, { type: "key", root: "日", want: "D" },
                { type: "key", root: "火", want: "F" }, { type: "key", root: "女", want: "G" }, { type: "key", root: "王", want: "K" },
                { type: "key", root: "車", want: "C" }, { type: "key", root: "水", want: "W" }, { type: "key", root: "大", want: "D" },
                { type: "key", root: "米", want: "M" }, { type: "key", root: "亻", want: "P" }, { type: "key", root: "山", want: "E" }
            ]
        },
        {
            id: "order",
            title: "拆字：照書寫順序取字根",
            body: [
                "拆字照平常寫字的順序：先左後右、先上後下。",
                "能取大一點的字根就不要拆碎：時的右邊「寺」取土和寸，不拆成一筆一筆。",
                "三個字根就打三碼，例如 粉＝米 八 刀＝MBD。"
            ],
            examples: ["粉", "哈", "命", "時", "想", "給"],
            quiz: [
                { type: "code", char: "粉", want: "MBD" }, { type: "code", char: "哈", want: "OAO" }, { type: "code", char: "命", want: "AOP" },
                { type: "code", char: "時", want: "DYA" }, { type: "code", char: "想", want: "TMH" }, { type: "code", char: "給", want: "SAO" },
                { type: "code", char: "談", want: "IFF" }, { type: "code", char: "接", want: "JLG" }
            ]
        },
        {
            id: "fill",
            title: "補碼：不夠三碼補最後一筆",
            body: [
                "字根不到三個時，要再補一碼，看這個字最後一筆的形狀（數字一到十例外，只要 1 碼）。",
                "常見的補碼：丶→A、一→E、丨亅→I、十→J、乚→L、捺→N、口框→O、丿→P、乂→X、乛→Y。",
                "人＝人＋捺＝BN；大＝大＋捺＝DN；月＝月＋一＝UE；他＝亻 也＋乚＝PAL。",
                "像口、日、目這種框，最後一筆算「口」，補 O：口＝OO、日＝DO、目＝MO。"
            ],
            examples: ["人", "月", "他", "好", "口", "文"],
            quiz: [
                { type: "code", char: "人", want: "BN" }, { type: "code", char: "大", want: "DN" }, { type: "code", char: "月", want: "UE" },
                { type: "code", char: "立", want: "LE" }, { type: "code", char: "口", want: "OO" }, { type: "code", char: "目", want: "MO" },
                { type: "code", char: "他", want: "PAL" }, { type: "code", char: "好", want: "GZJ" }, { type: "code", char: "明", want: "DUE" }
            ]
        },
        {
            id: "cut",
            title: "截長：最多取四碼",
            body: [
                "字根超過四個時，只取前三個，再跳到最後一個，一共四碼。",
                "得＝彳的兩撇、丨、日、一、寸，取前三個 M I D，再加最後一個寸 A＝MIDA。",
                "靈＝雨 口 口 口 巫，取 U O O，再加巫 W＝UOOW。"
            ],
            examples: ["得", "從", "靈", "個"],
            quiz: [
                { type: "code", char: "得", want: "MIDA" }, { type: "code", char: "從", want: "MIBZ" }, { type: "code", char: "靈", want: "UOOW" },
                { type: "code", char: "說", want: "IBOR" }, { type: "code", char: "都", want: "YPDB" }, { type: "code", char: "輸", want: "CAUR" }
            ]
        },
        {
            id: "eye",
            title: "眼順：點在上面先取、外框先取",
            body: [
                "嘸蝦米看的是「眼睛看到的順序」，有時候跟筆順不同。",
                "點在字根上方時先取點：主＝丶 王＋一＝AKE，注＝氵 丶 王＝WAK。點在下方就後取：玉＝王 丶＋丶＝KAA。",
                "有外框包住的字，先取外框，再取裡面：因＝囗 大＋捺＝ODN；同＝冂 一 口＝NEO。"
            ],
            examples: ["主", "注", "玉", "太", "因", "同"],
            quiz: [
                { type: "code", char: "主", want: "AKE" }, { type: "code", char: "住", want: "PAK" }, { type: "code", char: "玉", want: "KAA" },
                { type: "code", char: "太", want: "DAA" }, { type: "code", char: "因", want: "ODN" }, { type: "code", char: "同", want: "NEO" },
                { type: "code", char: "間", want: "MDO" }
            ]
        },
        {
            id: "short",
            title: "簡碼：常用字只要一、兩碼",
            body: [
                "最常用的字有更短的碼，例如 的＝D（完整碼 PDNA）、對＝A、有＝X、時＝H、要＝V。",
                "完整碼一樣打得出來，所以先學拆字，再慢慢換成簡碼，速度會越來越快。",
                "簡速字根：把幾個常用字整個當成一個字根，例如「首」在 H，所以 道＝首 辶＋捺＝HWN。熟了再學。"
            ],
            examples: ["的", "是", "會", "道"],
            quiz: [
                { type: "code", char: "的", want: "D" }, { type: "code", char: "對", want: "A" }, { type: "code", char: "有", want: "X" },
                { type: "code", char: "時", want: "H" }, { type: "code", char: "要", want: "V" }, { type: "code", char: "以", want: "U" },
                { type: "code", char: "會", want: "AD" }, { type: "code", char: "是", want: "JN" }, { type: "code", char: "我", want: "IX" }
            ]
        },
        {
            id: "pick",
            title: "同碼字與選字",
            body: [
                "不同的字可能拆出一樣的碼。像 玻、玫、攷 都拆成 KPX：",
                "按空白鍵送出的是第一個字「玻」；玫要打 KPXV、攷要打 KPXR，也可以打 KPX 再按數字選字。",
                "同樣地，中＝CI、史＝CX，靠補碼分開。打錯了就看候選字選對的。"
            ],
            examples: ["玻", "中", "史"],
            quiz: [
                { type: "code", char: "玻", want: "KPX" }, { type: "code", char: "玫", want: "KPXV" }, { type: "code", char: "攷", want: "KPXR" },
                { type: "code", char: "中", want: "CI" }, { type: "code", char: "史", want: "CX" }
            ]
        },
        {
            id: "punct",
            title: "標點符號",
            body: [
                "常用標點直接按符號鍵：逗號，按「,」、句號。按「.」、頓號、按「'」。",
                "引號「」按 [ 和 ]，『』按 [[ 和 ]]；問號？是 S.、驚嘆號！是 V.、冒號：是 ..、分號；是 .,。",
                "在「打字實戰」可以打開「標點也要打」一起練。"
            ],
            examples: [],
            quiz: [
                { type: "code", char: "，", want: "," }, { type: "code", char: "。", want: "." }, { type: "code", char: "、", want: "'" },
                { type: "code", char: "「", want: "[" }, { type: "code", char: "」", want: "]" }, { type: "code", char: "？", want: "S." }
            ]
        }
    ];

    const PUNCT = {
        "，": [","], "。": ["."], "、": ["'", "VV"], "？": ["S."], "！": ["V."], "；": [".,"], "：": [".."],
        "「": ["["], "」": ["]"], "『": ["[["], "』": ["]]"], "…": ["..."]
    };

    // 打字實戰的短文：只用內建有字碼的字（測試會檢查）。
    const TEXTS = `
        開始學|我們今天開始學習嘸蝦米輸入法，每天練習一點，很快就能打得又快又好。
        字根|嘸蝦米把中文字拆成字根，每個字根放在一個英文字母上，用形、音、義來記。
        散步|今天的天氣很好，我們去公園走一走，看看樹和花，心情也跟著變好了。
        進步|時間過得很快，只要每天都有進步，就不要怕慢，最重要的是不要放棄。
        做事|這個問題其實不難，先想清楚再動手做，做完了也要記得再看一次。
        新方法|學一個新的方法，開始的時候會覺得很不自然，多練幾次以後就會好了。
        看字|打字的時候眼睛看著文字，手指放在鍵盤上，心裡想著字根，不用看手。
        開會|公司明天下午三點開會，請大家準時到，有問題可以先寫下來。
        上學|小明的家住在台北，他每天早上走路去上學，路上會經過一家花店。
        常用字|中文字有很多，常用的字大約有三千個，學會字根就能打出大部分的字。
        朋友|我有一個好朋友，他很會說話，也很會聽別人說話，大家都喜歡和他在一起。
        回家|下雨的晚上，我一個人走路回家，想起小時候和家人一起吃飯的樣子。
`;

    return { GROUPS, KEYS, PART_NAMES, NOTES, LAST_STROKE, DECOMP, LESSONS, PUNCT, TEXTS };
});
