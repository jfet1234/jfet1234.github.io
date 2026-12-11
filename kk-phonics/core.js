/*
 * KK 音標教室資料與純計算：音標清單、例字、易混配對、音標切字與測驗出題。
 * Node 測試與瀏覽器共用；畫面在 app.js。
 *
 * 每個音標的欄位：
 *   id／sym   音標（同一個字串）
 *   g         分組：vowel 母音、diph 雙母音、rv 加 r 組合、cons 子音
 *   zh        中文／注音近似（只是起點，後面 steps 會說差在哪）
 *   s         音標表格子裡的短提示；沒有就用 zh 去掉括號
 *   steps     [嘴巴, 舌頭, 聲音] 三步驟
 *   warn      台灣人常見錯誤
 *   tag       new＝中文沒有這個音；hard＝台灣人常搞混
 *   lips      [圓唇程度 -1 展唇～1 圓唇, 張嘴程度 0～1]
 *   tongue    母音 {h 高低 0～1, b 前後 0～1}；子音為發音位置字串
 *   from／to  雙母音與 r 組合：從哪個音滑到哪個音
 *   manner    子音方式：stop 爆破、fric 摩擦、affr 塞擦、nasal 鼻音、lat 邊音、approx 半母音
 *   voiced    聲帶是否震動
 *   ex        例字 [英文, KK]；KK 不含中括號，重音用 ˋ、次重音用 ˏ
 *   confuse   測驗時的干擾選項
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.KKCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const GROUPS = [
        { id: "vowel", name: "母音", note: "嘴巴形狀和舌頭高低決定是哪個音，聲帶一定震動。" },
        { id: "diph", name: "雙母音", note: "從第一個音滑到第二個音，中間不斷開。" },
        { id: "rv", name: "加 r 的組合", note: "先發前面的母音，再把舌頭捲成 r，美式英文很常見。" },
        { id: "cons", name: "子音", note: "左右兩個一組：嘴型一樣，左邊聲帶不震動、右邊震動。" }
    ];

    const PLACES = {
        bilabial: "雙唇",
        labiodental: "上齒咬下唇",
        dental: "舌尖在上下齒之間",
        alveolar: "舌尖碰上齒齦（上排牙齒後面那塊硬肉）",
        postalveolar: "舌面靠近上齒齦後方",
        retroflex: "舌尖往上捲、不碰任何地方",
        palatal: "舌面靠近硬顎",
        velar: "舌根頂住軟顎",
        glottal: "喉嚨"
    };

    const MANNERS = {
        stop: "爆破：先完全堵住，再一口氣放開",
        fric: "摩擦：留一條小縫，讓氣一直擠出來",
        affr: "塞擦：先堵住，再接摩擦",
        nasal: "鼻音：嘴巴堵住，氣從鼻子出來",
        lat: "邊音：舌尖頂住，氣從舌頭兩側出來",
        approx: "半母音：很快滑過，像短短的母音"
    };

    const S = [
        // ---------- 母音 ----------
        {
            id: "i", g: "vowel", zh: "ㄧ（拉長、用力）", tag: "hard",
            steps: ["嘴角往兩邊拉開，像在微笑。", "舌頭往前、往上抬高，舌尖抵下排牙齒。", "肌肉用力、聲音拉長：「一——」。"],
            warn: "和短的 ɪ 搞混：sheep 是 i、ship 是 ɪ，念錯意思就變了。",
            lips: [-1, 0.15], tongue: { h: 1, b: 0 },
            ex: [["see", "si"], ["eat", "it"], ["tea", "ti"], ["need", "nid"]],
            confuse: ["ɪ", "e", "ɛ"]
        },
        {
            id: "ɪ", s: "短的 ㄧ", g: "vowel", zh: "介於 ㄧ 和 ㄝ 之間（短）", tag: "new",
            steps: ["嘴巴比 i 再張開一點，嘴角不用拉。", "舌頭比 i 低一點、放鬆。", "短而輕，不要拉長，也不要用力。"],
            warn: "最常被念成「一」。想像要說「一」但只出一半力，聲音會往「ㄝ」偏一點。",
            lips: [-0.4, 0.3], tongue: { h: 0.8, b: 0.15 },
            ex: [["sit", "sɪt"], ["big", "bɪg"], ["fish", "fɪʃ"], ["milk", "mɪlk"]],
            confuse: ["i", "ɛ", "e"]
        },
        {
            id: "e", g: "vowel", zh: "ㄟ",
            steps: ["嘴巴半開，嘴角稍微往兩邊。", "舌頭從中間往上滑一點。", "從「ㄝ」滑到「一」，就是「ㄟ」。"],
            warn: "結尾要滑上去；只念「ㄝ」會變成 ɛ（late 變 let）。",
            lips: [-0.6, 0.4], tongue: { h: 0.65, b: 0.05 },
            ex: [["day", "de"], ["name", "nem"], ["cake", "kek"], ["rain", "ren"]],
            confuse: ["ɛ", "i", "æ"]
        },
        {
            id: "ɛ", g: "vowel", zh: "ㄝ",
            steps: ["嘴巴半開，比 e 再開一點。", "舌頭在前面、高度中間。", "短短的「ㄝ」，不要滑。"],
            warn: "和 æ 搞混：bed 是 ɛ，bad 是 æ，æ 的嘴巴要張大很多。",
            lips: [-0.5, 0.5], tongue: { h: 0.45, b: 0.1 },
            ex: [["bed", "bɛd"], ["red", "rɛd"], ["egg", "ɛg"], ["ten", "tɛn"]],
            confuse: ["æ", "e", "ɪ"]
        },
        {
            id: "æ", s: "ㄝ＋ㄚ", g: "vowel", zh: "介於 ㄝ 和 ㄚ 之間", tag: "new",
            steps: ["嘴巴張大，嘴角往兩邊拉，像要咬一大口蘋果。", "舌頭放低、往前，舌尖抵下排牙齒。", "念「ㄝ」但下巴往下拉到「ㄚ」的大小。"],
            warn: "常被念成「ㄝ」（bad 變 bed）。嘴巴不夠大就不像，練習時可以照鏡子。",
            lips: [-0.9, 0.85], tongue: { h: 0.12, b: 0.1 },
            ex: [["cat", "kæt"], ["bag", "bæg"], ["hand", "hænd"], ["map", "mæp"]],
            confuse: ["ɛ", "ʌ", "ɑ"]
        },
        {
            id: "ɑ", g: "vowel", zh: "ㄚ（嘴巴張最大）",
            steps: ["嘴巴張到最大，嘴唇不圓也不拉。", "舌頭放到最低、往後。", "像看醫生時說「啊——」。"],
            warn: "和 ʌ 搞混：hot 的 ɑ 嘴巴大、hut 的 ʌ 嘴巴小又短。",
            lips: [0, 1], tongue: { h: 0, b: 0.85 },
            ex: [["hot", "hɑt"], ["stop", "stɑp"], ["box", "bɑks"], ["father", "ˋfɑðɚ"]],
            confuse: ["ʌ", "ɔ", "æ"]
        },
        {
            id: "ɔ", g: "vowel", zh: "ㄛ（嘴巴較開）",
            steps: ["嘴唇稍微圓，但嘴巴張得滿大。", "舌頭往後、偏低。", "介於「ㄚ」和「ㄛ」之間。美國很多地方會念得接近 ɑ。"],
            warn: "和 o 搞混：o 會滑成「ㄡ」，ɔ 不滑。",
            lips: [0.55, 0.75], tongue: { h: 0.3, b: 1 },
            ex: [["dog", "dɔg"], ["law", "lɔ"], ["talk", "tɔk"], ["saw", "sɔ"]],
            confuse: ["o", "ɑ", "ʌ"]
        },
        {
            id: "o", g: "vowel", zh: "ㄡ",
            steps: ["嘴唇先圓，再慢慢收小。", "舌頭往後、中間高度。", "從「ㄛ」滑到「ㄨ」，就是「ㄡ」。"],
            warn: "只念「ㄛ」不收尾會像 ɔ（coat 變 caught）。",
            lips: [0.8, 0.45], tongue: { h: 0.6, b: 1 },
            ex: [["go", "go"], ["home", "hom"], ["boat", "bot"], ["no", "no"]],
            confuse: ["ɔ", "u", "ʌ"]
        },
        {
            id: "ʊ", s: "短的 ㄨ", g: "vowel", zh: "短而放鬆的 ㄨ", tag: "new",
            steps: ["嘴唇微圓，不要嘟出去。", "舌頭往後，比 u 低一點、放鬆。", "短促的「ㄨ」，帶一點「ㄜ」的味道。"],
            warn: "常被念成長的「ㄨ」：full 是 ʊ、fool 是 u。",
            lips: [0.5, 0.3], tongue: { h: 0.8, b: 0.85 },
            ex: [["book", "bʊk"], ["good", "gʊd"], ["put", "pʊt"], ["foot", "fʊt"]],
            confuse: ["u", "o", "ʌ"]
        },
        {
            id: "u", g: "vowel", zh: "ㄨ（拉長、嘟嘴）",
            steps: ["嘴唇嘟圓往前，像要吹口哨。", "舌根往後、往上抬高。", "聲音拉長：「ㄨ——」。"],
            warn: "和短的 ʊ 搞混；u 要嘟嘴而且拉長。",
            lips: [1, 0.15], tongue: { h: 1, b: 1 },
            ex: [["food", "fud"], ["blue", "blu"], ["moon", "mun"], ["school", "skul"]],
            confuse: ["ʊ", "o", "ɔ"]
        },
        {
            id: "ʌ", s: "短的 ㄚ", g: "vowel", zh: "短促的 ㄚ／ㄜ", tag: "hard",
            steps: ["嘴巴半開、放鬆，不圓也不拉。", "舌頭放在中間偏後。", "短促有力，像被打到時「啊！」的一聲，只出現在重音。"],
            warn: "和 ɑ 搞混：ʌ 嘴巴小、聲音短。cup 是 ʌ、cop 是 ɑ。",
            lips: [0, 0.55], tongue: { h: 0.35, b: 0.65 },
            ex: [["cup", "kʌp"], ["bus", "bʌs"], ["sun", "sʌn"], ["love", "lʌv"]],
            confuse: ["ɑ", "æ", "ə"]
        },
        {
            id: "ə", s: "輕 ㄜ", g: "vowel", zh: "輕輕的 ㄜ",
            steps: ["嘴巴自然微開、完全放鬆。", "舌頭放在正中間。", "又輕又短，只出現在不念重的音節。英文裡最常見的音。"],
            warn: "常被念太清楚。banana 只有中間要念重，前後兩個 ə 都要輕輕帶過。",
            lips: [0, 0.35], tongue: { h: 0.5, b: 0.5 },
            ex: [["about", "əˋbaʊt"], ["sofa", "ˋsofə"], ["banana", "bəˋnænə"], ["today", "təˋde"]],
            confuse: ["ʌ", "ɚ", "ɪ"]
        },
        {
            id: "ɚ", s: "輕 ㄦ", g: "vowel", zh: "輕輕的 ㄦ", rc: true,
            steps: ["嘴唇微微收圓。", "舌尖往上捲起，但不碰到上顎。", "輕而短的「ㄦ」，在不念重的音節。"],
            warn: "不要念成「ㄜ」不捲舌；teacher 結尾要有捲舌。",
            lips: [0.3, 0.3], tongue: { h: 0.5, b: 0.5 },
            ex: [["teacher", "ˋtitʃɚ"], ["water", "ˋwɔtɚ"], ["doctor", "ˋdɑktɚ"], ["color", "ˋkʌlɚ"]],
            confuse: ["ɝ", "ə", "ɑr"]
        },
        {
            id: "ɝ", s: "重 ㄦ", g: "vowel", zh: "重重的 ㄦ", rc: true, tag: "new",
            steps: ["嘴唇微微收圓。", "舌尖往上捲起、舌頭兩側往上縮。", "聲音拉長、念重，像「ㄦ——」。"],
            warn: "常被念成「ㄜ」或「ㄚ」：bird 不是「ㄅㄜ ㄉ」，整個音都要捲舌。",
            lips: [0.4, 0.35], tongue: { h: 0.55, b: 0.5 },
            ex: [["bird", "bɝd"], ["girl", "gɝl"], ["work", "wɝk"], ["nurse", "nɝs"]],
            confuse: ["ɚ", "ɑr", "ʌ"]
        },

        // ---------- 雙母音 ----------
        {
            id: "aɪ", g: "diph", zh: "ㄞ", from: "a", to: "ɪ",
            steps: ["嘴巴從張大開始。", "舌頭從低處往前上方滑。", "「ㄚ」滑到「一」，就是「ㄞ」。"],
            warn: "結尾要收到「一」，不然 time 會像 Tom。",
            lips: [-0.3, 0.9], lipsTo: [-0.4, 0.3], tongue: { h: 0, b: 0.4 }, tongueTo: { h: 0.8, b: 0.15 },
            ex: [["my", "maɪ"], ["time", "taɪm"], ["five", "faɪv"], ["night", "naɪt"]],
            confuse: ["aʊ", "ɔɪ", "e"]
        },
        {
            id: "aʊ", g: "diph", zh: "ㄠ", from: "a", to: "ʊ",
            steps: ["嘴巴從張大開始。", "舌頭從低處往後上方滑。", "「ㄚ」滑到「ㄨ」，嘴唇跟著收圓，就是「ㄠ」。"],
            warn: "結尾嘴唇要收圓，不然 now 會像 not 少了尾音。",
            lips: [0, 0.9], lipsTo: [0.6, 0.3], tongue: { h: 0, b: 0.4 }, tongueTo: { h: 0.8, b: 0.85 },
            ex: [["now", "naʊ"], ["house", "haʊs"], ["cow", "kaʊ"], ["down", "daʊn"]],
            confuse: ["aɪ", "o", "ɔɪ"]
        },
        {
            id: "ɔɪ", s: "ㄛ一", g: "diph", zh: "ㄛ＋一", from: "ɔ", to: "ɪ",
            steps: ["嘴唇先圓。", "舌頭從後面往前上方滑。", "「ㄛ」滑到「一」，像「喔咿」連在一起。"],
            warn: "兩個音要連成一個，不要斷成「喔、一」兩拍。",
            lips: [0.55, 0.75], lipsTo: [-0.4, 0.3], tongue: { h: 0.3, b: 1 }, tongueTo: { h: 0.8, b: 0.15 },
            ex: [["boy", "bɔɪ"], ["toy", "tɔɪ"], ["coin", "kɔɪn"], ["voice", "vɔɪs"]],
            confuse: ["aɪ", "o", "aʊ"]
        },

        // ---------- 加 r 的組合 ----------
        {
            id: "ɪr", g: "rv", zh: "一ㄦ", from: "ɪ", to: "r",
            steps: ["先發短的 ɪ。", "舌尖接著往上捲。", "「一」滑到「ㄦ」。"],
            warn: "r 要捲舌，不要念成「一ㄜ」。",
            lips: [-0.4, 0.3], lipsTo: [0.4, 0.25], tongue: { h: 0.8, b: 0.15 }, tongueTo: "retroflex",
            ex: [["ear", "ɪr"], ["near", "nɪr"], ["beer", "bɪr"], ["clear", "klɪr"]],
            confuse: ["ɛr", "ɝ", "ɑr"]
        },
        {
            id: "ɛr", g: "rv", zh: "ㄝㄦ", from: "ɛ", to: "r",
            steps: ["先發 ɛ（ㄝ）。", "舌尖接著往上捲。", "「ㄝ」滑到「ㄦ」。"],
            warn: "前面是 ㄝ 不是 ㄟ：air 不要念成「ㄟㄦ」。",
            lips: [-0.5, 0.5], lipsTo: [0.4, 0.25], tongue: { h: 0.45, b: 0.1 }, tongueTo: "retroflex",
            ex: [["air", "ɛr"], ["hair", "hɛr"], ["care", "kɛr"], ["chair", "tʃɛr"]],
            confuse: ["ɪr", "ɑr", "ɝ"]
        },
        {
            id: "ɑr", g: "rv", zh: "ㄚㄦ", from: "ɑ", to: "r",
            steps: ["先把嘴巴張大發 ɑ（ㄚ）。", "舌尖接著往上捲。", "「ㄚ」滑到「ㄦ」。"],
            warn: "和 ɝ 搞混：far 是 ɑr（先張大嘴），fur 是 ɝ（一開始就捲舌）。",
            lips: [0, 1], lipsTo: [0.4, 0.25], tongue: { h: 0, b: 0.85 }, tongueTo: "retroflex",
            ex: [["car", "kɑr"], ["star", "stɑr"], ["park", "pɑrk"], ["arm", "ɑrm"]],
            confuse: ["ɝ", "ɔr", "ɛr"]
        },
        {
            id: "ɔr", g: "rv", zh: "ㄛㄦ", from: "ɔ", to: "r",
            steps: ["先圓唇發 ɔ（ㄛ）。", "舌尖接著往上捲。", "「ㄛ」滑到「ㄦ」。"],
            warn: "r 要捲出來，不要只念「ㄛ」。",
            lips: [0.55, 0.75], lipsTo: [0.4, 0.25], tongue: { h: 0.3, b: 1 }, tongueTo: "retroflex",
            ex: [["for", "fɔr"], ["horse", "hɔrs"], ["short", "ʃɔrt"], ["corn", "kɔrn"]],
            confuse: ["ɑr", "ʊr", "ɝ"]
        },
        {
            id: "ʊr", g: "rv", zh: "ㄨㄦ", from: "ʊ", to: "r",
            steps: ["先發放鬆的 ʊ（ㄨ）。", "舌尖接著往上捲。", "「ㄨ」滑到「ㄦ」。"],
            warn: "很多美國人會念得接近 ɔr 或 ɝ，兩種都聽得懂。",
            lips: [0.5, 0.3], lipsTo: [0.4, 0.25], tongue: { h: 0.8, b: 0.85 }, tongueTo: "retroflex",
            ex: [["poor", "pʊr"], ["tour", "tʊr"], ["sure", "ʃʊr"], ["cure", "kjʊr"]],
            confuse: ["ɔr", "ɝ", "ɪr"]
        },

        // ---------- 子音（無聲、有聲成對） ----------
        {
            id: "p", g: "cons", zh: "ㄆ", tongue: "bilabial", manner: "stop", voiced: false, pair: "b",
            steps: ["雙唇閉緊。", "舌頭放鬆不動。", "一口氣把嘴唇彈開，有明顯的氣；聲帶不震動。"],
            warn: "在 s 後面（speak、spoon）氣會變少，聽起來像 ㄅ，這是正常的。字尾的 p 嘴唇要閉起來。",
            lips: [0, 0], ex: [["pen", "pɛn"], ["pig", "pɪg"], ["cup", "kʌp"], ["happy", "ˋhæpɪ"]],
            confuse: ["b", "f", "m"]
        },
        {
            id: "b", s: "ㄅ", g: "cons", zh: "ㄅ（聲帶震動）", tongue: "bilabial", manner: "stop", voiced: true, pair: "p",
            steps: ["雙唇閉緊。", "舌頭放鬆不動。", "嘴唇彈開，同時喉嚨要震動。"],
            warn: "字尾的 b（job、cab）要閉嘴收住，不要多加「ㄜ」變成「ㄐㄚ ㄅㄜ」。",
            lips: [0, 0], ex: [["bag", "bæg"], ["baby", "ˋbebɪ"], ["bus", "bʌs"], ["job", "dʒɑb"]],
            confuse: ["p", "v", "m"]
        },
        {
            id: "t", g: "cons", zh: "ㄊ", tongue: "alveolar", manner: "stop", voiced: false, pair: "d",
            steps: ["嘴巴微開。", "舌尖頂住上排牙齒後面的硬肉（上齒齦）。", "舌尖彈開送氣；聲帶不震動。"],
            warn: "美式英文在兩個母音中間（water、better）會念得輕快，像 ㄉ。",
            lips: [0, 0.25], ex: [["ten", "tɛn"], ["top", "tɑp"], ["cat", "kæt"], ["time", "taɪm"]],
            confuse: ["d", "θ", "k"]
        },
        {
            id: "d", s: "ㄉ", g: "cons", zh: "ㄉ（聲帶震動）", tongue: "alveolar", manner: "stop", voiced: true, pair: "t",
            steps: ["嘴巴微開。", "舌尖頂住上齒齦。", "舌尖彈開，同時喉嚨震動。"],
            warn: "字尾的 d（bed、good）要收住，不要加「ㄜ」。",
            lips: [0, 0.25], ex: [["dog", "dɔg"], ["day", "de"], ["bed", "bɛd"], ["red", "rɛd"]],
            confuse: ["t", "ð", "g"]
        },
        {
            id: "k", g: "cons", zh: "ㄎ", tongue: "velar", manner: "stop", voiced: false, pair: "g",
            steps: ["嘴巴微開。", "舌根往上頂住軟顎（嘴巴裡面後方軟的地方）。", "舌根放開送氣；聲帶不震動。"],
            warn: "字尾的 k（book、milk）只要把舌根頂住，輕輕放開，不要念成「ㄎㄜ」。",
            lips: [0, 0.3], ex: [["key", "ki"], ["cat", "kæt"], ["book", "bʊk"], ["milk", "mɪlk"]],
            confuse: ["g", "t", "h"]
        },
        {
            id: "g", s: "ㄍ", g: "cons", zh: "ㄍ（聲帶震動）", tongue: "velar", manner: "stop", voiced: true, pair: "k",
            steps: ["嘴巴微開。", "舌根頂住軟顎。", "舌根放開，同時喉嚨震動。"],
            warn: "字尾的 g（big、egg）要收住；ŋ 後面通常不念 g（sing 不是 sing-g）。",
            lips: [0, 0.3], ex: [["go", "go"], ["girl", "gɝl"], ["big", "bɪg"], ["egg", "ɛg"]],
            confuse: ["k", "d", "ŋ"]
        },
        {
            id: "f", g: "cons", zh: "ㄈ", tongue: "labiodental", manner: "fric", voiced: false, pair: "v",
            steps: ["上排牙齒輕輕放在下嘴唇上。", "舌頭放鬆不動。", "從牙齒和嘴唇的縫吹氣；聲帶不震動。"],
            warn: "和中文 ㄈ 很像，只要確定上齒有碰到下唇。",
            lips: [0, 0.2], ex: [["fish", "fɪʃ"], ["five", "faɪv"], ["leaf", "lif"], ["coffee", "ˋkɔfɪ"]],
            confuse: ["v", "p", "h"]
        },
        {
            id: "v", s: "ㄈ＋震動", g: "cons", zh: "中文沒有（ㄈ＋震動）", tongue: "labiodental", manner: "fric", voiced: true, pair: "f", tag: "new",
            steps: ["上排牙齒輕輕放在下嘴唇上，跟 f 一樣。", "舌頭放鬆不動。", "吹氣同時喉嚨震動，嘴唇會麻麻的。"],
            warn: "最常被念成 ㄨ 或 b：very 不是「威瑞」也不是 berry。上齒一定要碰下唇。",
            lips: [0, 0.2], ex: [["very", "ˋvɛrɪ"], ["voice", "vɔɪs"], ["love", "lʌv"], ["five", "faɪv"]],
            confuse: ["f", "b", "w"]
        },
        {
            id: "θ", s: "咬舌吹氣", g: "cons", zh: "中文沒有（咬舌吹氣）", tongue: "dental", manner: "fric", voiced: false, pair: "ð", tag: "new",
            steps: ["舌尖輕輕放在上下排牙齒中間，可以稍微露出來。", "舌頭不要用力咬。", "從舌尖和上齒的縫吹氣；聲帶不震動。"],
            warn: "常被念成 ㄙ（think 變 sink）或 ㄈ。照鏡子要看得到舌尖。",
            lips: [0, 0.3], ex: [["think", "θɪŋk"], ["three", "θri"], ["mouth", "maʊθ"], ["bath", "bæθ"]],
            confuse: ["s", "f", "ð"]
        },
        {
            id: "ð", s: "咬舌震動", g: "cons", zh: "中文沒有（咬舌＋震動）", tongue: "dental", manner: "fric", voiced: true, pair: "θ", tag: "new",
            steps: ["舌尖放在上下排牙齒中間，跟 θ 一樣。", "舌頭輕輕貼著上齒。", "吹氣同時喉嚨震動，舌尖會麻麻的。"],
            warn: "常被念成 ㄉ 或 ㄗ（this 變「ㄉㄧ ㄙ」）。舌尖要伸出來。",
            lips: [0, 0.3], ex: [["this", "ðɪs"], ["that", "ðæt"], ["they", "ðe"], ["mother", "ˋmʌðɚ"]],
            confuse: ["d", "z", "θ"]
        },
        {
            id: "s", g: "cons", zh: "ㄙ", tongue: "alveolar", manner: "fric", voiced: false, pair: "z",
            steps: ["嘴角微微拉開，上下牙齒靠近。", "舌尖靠近上齒齦但不碰到。", "讓氣從縫中擠出「嘶——」；聲帶不震動。"],
            warn: "字尾的 s（bus、class）只要「嘶」，不要加「ㄜ」念成「ㄙㄜ」。",
            lips: [-0.3, 0.12], ex: [["sun", "sʌn"], ["sit", "sɪt"], ["bus", "bʌs"], ["class", "klæs"]],
            confuse: ["z", "ʃ", "θ"]
        },
        {
            id: "z", s: "ㄙ＋震動", g: "cons", zh: "ㄙ＋震動（像蜜蜂嗡嗡）", tongue: "alveolar", manner: "fric", voiced: true, pair: "s", tag: "new",
            steps: ["嘴型跟 s 一樣。", "舌尖靠近上齒齦但不碰到。", "發「嘶」的同時喉嚨震動，變成「滋——」。"],
            warn: "字尾的 s 常要念 z（is、nose、dogs），不震動會變成另一個字（rise 變 rice）。",
            lips: [-0.3, 0.12], ex: [["zoo", "zu"], ["zero", "ˋzɪro"], ["nose", "noz"], ["is", "ɪz"]],
            confuse: ["s", "ð", "dʒ"]
        },
        {
            id: "ʃ", s: "ㄒ", g: "cons", zh: "ㄒ（嘴唇嘟）", tongue: "postalveolar", manner: "fric", voiced: false, pair: "ʒ",
            steps: ["嘴唇往前嘟，像叫人安靜「噓」。", "舌面靠近上齒齦後方。", "吹出「噓——」；聲帶不震動。"],
            warn: "和 s 搞混：she 的 ʃ 要嘟嘴，sea 的 s 嘴角往兩邊。",
            lips: [0.6, 0.2], ex: [["she", "ʃi"], ["shop", "ʃɑp"], ["fish", "fɪʃ"], ["wash", "wɑʃ"]],
            confuse: ["s", "tʃ", "ʒ"]
        },
        {
            id: "ʒ", s: "ㄖ（嘟嘴）", g: "cons", zh: "ㄖ（嘴唇嘟）", tongue: "postalveolar", manner: "fric", voiced: true, pair: "ʃ", tag: "new",
            steps: ["嘴唇往前嘟，跟 ʃ 一樣。", "舌面靠近上齒齦後方。", "發「噓」的同時喉嚨震動。"],
            warn: "常出現在 -sion、-sure（vision、measure），不要念成 ㄐ。",
            lips: [0.6, 0.2], ex: [["measure", "ˋmɛʒɚ"], ["vision", "ˋvɪʒən"], ["usually", "ˋjuʒʊəlɪ"], ["garage", "gəˋrɑʒ"]],
            confuse: ["ʃ", "dʒ", "z"]
        },
        {
            id: "h", s: "輕 ㄏ", g: "cons", zh: "ㄏ（更輕）", tongue: "glottal", manner: "fric", voiced: false,
            steps: ["嘴巴照下一個母音的形狀張好。", "舌頭不用動。", "只是輕輕哈一口氣，喉嚨不要用力摩擦。"],
            warn: "中文的 ㄏ 喉嚨摩擦比較重；英文 h 像對著玻璃哈氣一樣輕。",
            lips: [0, 0.5], ex: [["hat", "hæt"], ["home", "hom"], ["who", "hu"], ["hello", "həˋlo"]],
            confuse: ["f", "k", "θ"]
        },
        {
            id: "tʃ", s: "ㄑ", g: "cons", zh: "ㄑ（嘴唇嘟）", tongue: "postalveolar", manner: "affr", voiced: false, pair: "dʒ",
            steps: ["嘴唇往前嘟。", "舌面先頂住上齒齦後方，再放開。", "「t」接「ʃ」，一口氣念出；聲帶不震動。"],
            warn: "和 ʃ 搞混：cheap 有先堵住再放開，sheep 沒有。",
            lips: [0.6, 0.2], ex: [["chair", "tʃɛr"], ["child", "tʃaɪld"], ["watch", "wɑtʃ"], ["lunch", "lʌntʃ"]],
            confuse: ["ʃ", "dʒ", "t"]
        },
        {
            id: "dʒ", s: "ㄐ", g: "cons", zh: "ㄐ（嘴唇嘟、震動）", tongue: "postalveolar", manner: "affr", voiced: true, pair: "tʃ",
            steps: ["嘴唇往前嘟。", "舌面先頂住上齒齦後方，再放開。", "「d」接「ʒ」，同時喉嚨震動。"],
            warn: "字尾的 dʒ（orange、page）不要加「ㄜ」。",
            lips: [0.6, 0.2], ex: [["job", "dʒɑb"], ["juice", "dʒus"], ["page", "pedʒ"], ["orange", "ˋɔrɪndʒ"]],
            confuse: ["tʃ", "ʒ", "z"]
        },
        {
            id: "m", g: "cons", zh: "ㄇ", tongue: "bilabial", manner: "nasal", voiced: true,
            steps: ["雙唇閉起來。", "舌頭放鬆不動。", "從鼻子出聲「嗯——」，喉嚨震動。"],
            warn: "字尾的 m（home、time）嘴巴一定要閉起來，不能念成 ㄣ。",
            lips: [0, 0], ex: [["man", "mæn"], ["milk", "mɪlk"], ["home", "hom"], ["time", "taɪm"]],
            confuse: ["n", "ŋ", "b"]
        },
        {
            id: "n", s: "ㄋ", g: "cons", zh: "ㄋ／ㄣ", tongue: "alveolar", manner: "nasal", voiced: true,
            steps: ["嘴巴微開。", "舌尖頂住上齒齦。", "從鼻子出聲，喉嚨震動。"],
            warn: "字尾的 n（sun、ten）舌尖一定要頂住上齒齦；放掉會變成 ŋ（thin 變 thing）。",
            lips: [0, 0.25], ex: [["no", "no"], ["nine", "naɪn"], ["sun", "sʌn"], ["ten", "tɛn"]],
            confuse: ["ŋ", "m", "l"]
        },
        {
            id: "ŋ", s: "ㄥ 尾音", g: "cons", zh: "ㄥ 的尾音", tongue: "velar", manner: "nasal", voiced: true, tag: "hard",
            steps: ["嘴巴微開。", "舌根往上頂住軟顎，舌尖放下。", "從鼻子出聲，喉嚨震動。"],
            warn: "和 n 搞混；而且 sing、long 結尾不要多念一個 g。",
            lips: [0, 0.3], ex: [["sing", "sɪŋ"], ["long", "lɔŋ"], ["king", "kɪŋ"], ["English", "ˋɪŋglɪʃ"]],
            confuse: ["n", "m", "g"]
        },
        {
            id: "l", s: "ㄌ", g: "cons", zh: "ㄌ（字尾像含住 ㄡ）", tongue: "alveolar", manner: "lat", voiced: true, tag: "hard",
            steps: ["嘴巴微開。", "舌尖頂住上齒齦，而且一直頂著。", "氣從舌頭兩側出來，喉嚨震動。"],
            warn: "和 r 搞混（light／right）。字尾的 l（ball、milk）舌尖要頂上去，聽起來像含著「ㄡ」。",
            lips: [0, 0.3], ex: [["leg", "lɛg"], ["light", "laɪt"], ["milk", "mɪlk"], ["ball", "bɔl"]],
            confuse: ["r", "n", "d"]
        },
        {
            id: "r", s: "捲舌", g: "cons", zh: "ㄖ（舌尖不碰）", tongue: "retroflex", manner: "approx", voiced: true, tag: "new",
            steps: ["嘴唇微微往前嘟。", "舌尖往上往後捲，但不碰到任何地方。", "喉嚨震動，聲音像「ㄖ」又帶「ㄨ」。"],
            warn: "和 l 搞混（right／light）：r 的舌尖完全不碰上齒齦，l 一定要碰。",
            lips: [0.5, 0.2], ex: [["red", "rɛd"], ["rain", "ren"], ["right", "raɪt"], ["very", "ˋvɛrɪ"]],
            confuse: ["l", "w", "ɚ"]
        },
        {
            id: "j", s: "短的 ㄧ", g: "cons", zh: "短促的 ㄧ", tongue: "palatal", manner: "approx", voiced: true,
            steps: ["嘴角微微拉開。", "舌面往上靠近硬顎。", "很快的「一」，馬上接到下一個音。"],
            warn: "KK 的 j 是「一」不是 ㄐ：yes 是 [jɛs]。ear［ɪr］和 year［jɪr］差在開頭有沒有這個短「一」。",
            lips: [-0.5, 0.2], ex: [["yes", "jɛs"], ["you", "ju"], ["yellow", "ˋjɛlo"], ["year", "jɪr"]],
            confuse: ["dʒ", "i", "w"]
        },
        {
            id: "w", s: "短的 ㄨ", g: "cons", zh: "短促的 ㄨ", tongue: "velar", manner: "approx", voiced: true,
            steps: ["嘴唇嘟圓，比 u 還要小。", "舌根往上抬。", "很快的「ㄨ」，嘴唇馬上放開接下一個音。"],
            warn: "和 v 搞混：w 上齒不碰嘴唇，v 一定要碰（west／vest）。",
            lips: [1, 0.1], ex: [["we", "wi"], ["water", "ˋwɔtɚ"], ["window", "ˋwɪndo"], ["one", "wʌn"]],
            confuse: ["v", "r", "u"]
        }
    ];

    // 子音表左右成對顯示的順序（無聲在左、有聲在右；沒有配對的放一格）。
    const CONS_ROWS = [
        ["p", "b"], ["t", "d"], ["k", "g"], ["f", "v"], ["θ", "ð"], ["s", "z"],
        ["ʃ", "ʒ"], ["tʃ", "dʒ"], ["h"], ["m", "n", "ŋ"], ["l", "r"], ["j", "w"]
    ];

    // 台灣學習者最常搞混的配對；每組都是「只差一個音」的單字。
    const PAIRS = [
        { id: "i-ɪ", a: "i", b: "ɪ", title: "長 i 和短 ɪ", hint: "i 嘴角拉開、拉長；ɪ 放鬆、短。", words: [["sheep", "ʃip", "ship", "ʃɪp"], ["seat", "sit", "sit", "sɪt"], ["feel", "fil", "fill", "fɪl"], ["eat", "it", "it", "ɪt"]] },
        { id: "e-ɛ", a: "e", b: "ɛ", title: "ㄟ 和 ㄝ", hint: "e 會滑到「一」，ɛ 不滑。", words: [["pain", "pen", "pen", "pɛn"], ["late", "let", "let", "lɛt"], ["sale", "sel", "sell", "sɛl"], ["date", "det", "debt", "dɛt"]] },
        { id: "ɛ-æ", a: "ɛ", b: "æ", title: "ɛ 和 æ", hint: "æ 的嘴巴要張大很多。", words: [["bed", "bɛd", "bad", "bæd"], ["men", "mɛn", "man", "mæn"], ["pen", "pɛn", "pan", "pæn"], ["set", "sɛt", "sat", "sæt"]] },
        { id: "æ-ʌ", a: "æ", b: "ʌ", title: "æ 和 ʌ", hint: "æ 嘴角拉開張大；ʌ 放鬆、短。", words: [["cat", "kæt", "cut", "kʌt"], ["bag", "bæg", "bug", "bʌg"], ["hat", "hæt", "hut", "hʌt"], ["cap", "kæp", "cup", "kʌp"]] },
        { id: "ʌ-ɑ", a: "ʌ", b: "ɑ", title: "ʌ 和 ɑ", hint: "ɑ 嘴巴張最大；ʌ 小而短。", words: [["cup", "kʌp", "cop", "kɑp"], ["luck", "lʌk", "lock", "lɑk"], ["hut", "hʌt", "hot", "hɑt"], ["duck", "dʌk", "dock", "dɑk"]] },
        { id: "ʊ-u", a: "ʊ", b: "u", title: "短 ʊ 和長 u", hint: "u 嘟嘴拉長；ʊ 放鬆、短。", words: [["full", "fʊl", "fool", "ful"], ["pull", "pʊl", "pool", "pul"], ["look", "lʊk", "Luke", "luk"]] },
        { id: "o-ɔ", a: "o", b: "ɔ", title: "ㄡ 和 ㄛ", hint: "o 會收成「ㄨ」，ɔ 不收。", words: [["coat", "kot", "caught", "kɔt"], ["boat", "bot", "bought", "bɔt"], ["low", "lo", "law", "lɔ"], ["so", "so", "saw", "sɔ"]] },
        { id: "ɝ-ɑr", a: "ɝ", b: "ɑr", title: "ɝ 和 ɑr", hint: "ɑr 先張大嘴念「ㄚ」再捲舌；ɝ 一開始就捲舌。", words: [["heard", "hɝd", "hard", "hɑrd"], ["firm", "fɝm", "farm", "fɑrm"], ["fur", "fɝ", "far", "fɑr"], ["burn", "bɝn", "barn", "bɑrn"]] },
        { id: "l-r", a: "l", b: "r", title: "l 和 r", hint: "l 舌尖頂上齒齦；r 捲舌、不碰。", words: [["light", "laɪt", "right", "raɪt"], ["long", "lɔŋ", "wrong", "rɔŋ"], ["glass", "glæs", "grass", "græs"], ["fly", "flaɪ", "fry", "fraɪ"]] },
        { id: "n-ŋ", a: "n", b: "ŋ", title: "n 和 ŋ（字尾）", hint: "n 舌尖頂上齒齦；ŋ 舌根頂軟顎。", words: [["thin", "θɪn", "thing", "θɪŋ"], ["sin", "sɪn", "sing", "sɪŋ"], ["ran", "ræn", "rang", "ræŋ"], ["win", "wɪn", "wing", "wɪŋ"]] },
        { id: "θ-s", a: "θ", b: "s", title: "θ 和 s", hint: "θ 舌尖要伸到牙齒中間。", words: [["think", "θɪŋk", "sink", "sɪŋk"], ["mouth", "maʊθ", "mouse", "maʊs"], ["thick", "θɪk", "sick", "sɪk"], ["path", "pæθ", "pass", "pæs"]] },
        { id: "ð-d", a: "ð", b: "d", title: "ð 和 d", hint: "ð 舌尖在牙齒中間；d 舌尖頂上齒齦。", words: [["then", "ðɛn", "den", "dɛn"], ["they", "ðe", "day", "de"], ["those", "ðoz", "doze", "doz"], ["breathe", "brið", "breed", "brid"]] },
        { id: "v-b", a: "v", b: "b", title: "v 和 b", hint: "v 上齒咬下唇；b 雙唇閉起。", words: [["vest", "vɛst", "best", "bɛst"], ["very", "ˋvɛrɪ", "berry", "ˋbɛrɪ"], ["vote", "vot", "boat", "bot"], ["van", "væn", "ban", "bæn"]] },
        { id: "v-w", a: "v", b: "w", title: "v 和 w", hint: "v 上齒咬下唇；w 嘟嘴不碰牙齒。", words: [["vest", "vɛst", "west", "wɛst"], ["vine", "vaɪn", "wine", "waɪn"], ["vet", "vɛt", "wet", "wɛt"], ["verse", "vɝs", "worse", "wɝs"]] },
        { id: "s-ʃ", a: "s", b: "ʃ", title: "s 和 ʃ", hint: "s 嘴角拉開；ʃ 嘟嘴「噓」。", words: [["sea", "si", "she", "ʃi"], ["sip", "sɪp", "ship", "ʃɪp"], ["save", "sev", "shave", "ʃev"], ["seat", "sit", "sheet", "ʃit"]] },
        { id: "ʃ-tʃ", a: "ʃ", b: "tʃ", title: "ʃ 和 tʃ", hint: "tʃ 先堵住再放開；ʃ 一直吹。", words: [["sheep", "ʃip", "cheap", "tʃip"], ["ship", "ʃɪp", "chip", "tʃɪp"], ["share", "ʃɛr", "chair", "tʃɛr"], ["wash", "wɑʃ", "watch", "wɑtʃ"]] },
        { id: "s-z", a: "s", b: "z", title: "s 和 z（字尾）", hint: "z 喉嚨要震動，像蜜蜂。", words: [["rice", "raɪs", "rise", "raɪz"], ["bus", "bʌs", "buzz", "bʌz"], ["sip", "sɪp", "zip", "zɪp"], ["place", "ples", "plays", "plez"]] },
        { id: "p-b", a: "p", b: "b", title: "p 和 b", hint: "p 有明顯的氣；b 喉嚨震動。", words: [["pea", "pi", "bee", "bi"], ["pig", "pɪg", "big", "bɪg"], ["pear", "pɛr", "bear", "bɛr"], ["cap", "kæp", "cab", "kæb"]] }
    ];

    // 拼讀練習的單字，依難度分三級。
    const WORDS = [
        { level: 1, list: [["cat", "kæt"], ["dog", "dɔg"], ["sun", "sʌn"], ["fish", "fɪʃ"], ["book", "bʊk"], ["tree", "tri"], ["bike", "baɪk"], ["home", "hom"], ["cake", "kek"], ["red", "rɛd"], ["star", "stɑr"], ["chair", "tʃɛr"]] },
        { level: 2, list: [["water", "ˋwɔtɚ"], ["happy", "ˋhæpɪ"], ["teacher", "ˋtitʃɚ"], ["yellow", "ˋjɛlo"], ["thank", "θæŋk"], ["mother", "ˋmʌðɚ"], ["orange", "ˋɔrɪndʒ"], ["music", "ˋmjuzɪk"], ["window", "ˋwɪndo"], ["very", "ˋvɛrɪ"], ["birthday", "ˋbɝθˏde"], ["English", "ˋɪŋglɪʃ"]] },
        { level: 3, list: [["banana", "bəˋnænə"], ["computer", "kəmˋpjutɚ"], ["hamburger", "ˋhæmbɝgɚ"], ["beautiful", "ˋbjutəfəl"], ["elephant", "ˋɛləfənt"], ["telephone", "ˋtɛləˏfon"], ["tomorrow", "təˋmɑro"], ["umbrella", "ʌmˋbrɛlə"], ["chocolate", "ˋtʃɑkəlɪt"], ["television", "ˋtɛləˏvɪʒən"], ["breakfast", "ˋbrɛkfəst"], ["Saturday", "ˋsætɚde"]] }
    ];

    // 26 個字母對照：name 是字母本身的念法（KK），sounds 是在單字裡常見的念法
    // [KK 片段, 拼法, 例字, 例字 KK]；KK 片段可以是一個音標或幾個連在一起（ks、kw）。
    const LETTERS = [
        { l: "A", name: "e", sounds: [["æ", "a", "cat", "kæt"], ["e", "a＿e", "cake", "kek"], ["ɑr", "ar", "car", "kɑr"], ["ɔ", "al", "ball", "bɔl"], ["ə", "輕音節的 a", "about", "əˋbaʊt"]], note: "a＿e 是指 a 後面隔一個子音、字尾有 e（cake、name），a 會念字母本身的音 [e]，字尾的 e 不念。" },
        { l: "B", name: "bi", sounds: [["b", "b", "bag", "bæg"]], note: "mb 結尾時 b 不念：lamb［læm］、climb［klaɪm］。" },
        { l: "C", name: "si", sounds: [["k", "c", "cat", "kæt"], ["s", "c＋e／i／y", "city", "ˋsɪtɪ"], ["tʃ", "ch", "chair", "tʃɛr"]], note: "c 本身沒有自己的音：後面是 e、i、y 念 s，其他念 k。ch 合起來念 tʃ。" },
        { l: "D", name: "di", sounds: [["d", "d", "dog", "dɔg"]], note: "字尾的 d 嘴巴收住就好，不要加「ㄜ」。" },
        { l: "E", name: "i", sounds: [["ɛ", "e", "bed", "bɛd"], ["i", "e、ee、ea", "see", "si"], ["ə", "輕音節的 e", "open", "ˋopən"], ["ɝ", "er（重音）", "her", "hɝ"], ["ɚ", "er（輕音）", "teacher", "ˋtitʃɚ"]], note: "字尾的 e 通常不念，而是讓前面的母音念字母本身的音：cake、bike、home、cute。" },
        { l: "F", name: "ɛf", sounds: [["f", "f", "fish", "fɪʃ"]], note: "ph 也念 f：phone［fon］。" },
        { l: "G", name: "dʒi", sounds: [["g", "g", "go", "go"], ["dʒ", "g＋e／i／y", "giant", "ˋdʒaɪənt"], ["ŋ", "ng", "sing", "sɪŋ"]], note: "g 後面是 e、i、y 常念 dʒ，但有不少例外（girl、give、get 都念 g）。" },
        { l: "H", name: "etʃ", sounds: [["h", "h", "hat", "hæt"], ["ʃ", "sh", "she", "ʃi"], ["θ", "th", "think", "θɪŋk"], ["ð", "th", "this", "ðɪs"]], note: "h 常跟別的字母合成一個音：sh 念 ʃ、ch 念 tʃ、th 念 θ 或 ð、ph 念 f。少數字的 h 不念：hour［aʊr］。" },
        { l: "I", name: "aɪ", sounds: [["ɪ", "i", "sit", "sɪt"], ["aɪ", "i＿e", "bike", "baɪk"], ["ɝ", "ir", "bird", "bɝd"]], note: "i＿e（bike、time）念字母本身的音 [aɪ]；只有 i 夾在子音中間（sit、big）多半念短的 ɪ。" },
        { l: "J", name: "dʒe", sounds: [["dʒ", "j", "job", "dʒɑb"]], note: "注意：英文字母 j 在 KK 寫成 dʒ；KK 裡的 j 符號是「一」的音，對應的是字母 y（yes［jɛs］）。" },
        { l: "K", name: "ke", sounds: [["k", "k", "key", "ki"]], note: "kn 開頭時 k 不念：knee［ni］、know［no］。" },
        { l: "L", name: "ɛl", sounds: [["l", "l", "leg", "lɛg"]], note: "字尾的 l（ball、milk）舌尖要頂上去，聽起來像含著「ㄡ」。" },
        { l: "M", name: "ɛm", sounds: [["m", "m", "man", "mæn"]], note: "字尾的 m 嘴巴一定要閉起來。" },
        { l: "N", name: "ɛn", sounds: [["n", "n", "no", "no"], ["ŋ", "n＋k／g", "think", "θɪŋk"]], note: "n 後面接 k 或 g 時，常變成 ŋ（ㄥ 的尾音）：think、English。" },
        { l: "O", name: "o", sounds: [["ɑ", "o", "hot", "hɑt"], ["o", "o＿e、o 字尾", "home", "hom"], ["ʌ", "o", "love", "lʌv"], ["u", "oo", "food", "fud"], ["ʊ", "oo", "book", "bʊk"], ["ɔr", "or", "for", "fɔr"], ["aʊ", "ou、ow", "out", "aʊt"], ["ɔɪ", "oi、oy", "boy", "bɔɪ"]], note: "o 的念法最多，要靠多看字記；oo 有長的 u（food）和短的 ʊ（book）兩種。" },
        { l: "P", name: "pi", sounds: [["p", "p", "pen", "pɛn"], ["f", "ph", "phone", "fon"]], note: "ph 合起來念 f。" },
        { l: "Q", name: "kju", sounds: [["kw", "qu", "queen", "kwin"]], note: "q 幾乎都和 u 一起出現，qu 念 kw：quick［kwɪk］。" },
        { l: "R", name: "ɑr", sounds: [["r", "r", "red", "rɛd"]], note: "母音後面的 r 會和母音連成一個音：ar［ɑr］、or［ɔr］、er／ir／ur［ɝ］，看 A、E、I、O、U 那幾格。" },
        { l: "S", name: "ɛs", sounds: [["s", "s", "sun", "sʌn"], ["z", "s", "is", "ɪz"], ["ʃ", "sh", "shop", "ʃɑp"], ["ʒ", "s（-sure）", "measure", "ˋmɛʒɚ"]], note: "s 在母音之間或字尾常念 z（is、nose、dogs）。" },
        { l: "T", name: "ti", sounds: [["t", "t", "ten", "tɛn"], ["θ", "th", "three", "θri"], ["ð", "th", "that", "ðæt"], ["ʃ", "ti（-tion）", "nation", "ˋneʃən"]], note: "th 有兩種：θ 只吹氣（think），ð 喉嚨震動（this）。-tion 念 ʃən。" },
        { l: "U", name: "ju", sounds: [["ʌ", "u", "cup", "kʌp"], ["ju", "u＿e", "cute", "kjut"], ["u", "u、ue", "blue", "blu"], ["ʊ", "u", "put", "pʊt"], ["ɝ", "ur", "nurse", "nɝs"]], note: "u＿e（cute、music）念字母本身的音 [ju]；在 l、r 後面常只念 [u]（blue、rule）。" },
        { l: "V", name: "vi", sounds: [["v", "v", "very", "ˋvɛrɪ"]], note: "上排牙齒一定要碰下唇，不要念成 b 或 ㄨ。" },
        { l: "W", name: "ˋdʌbəlju", sounds: [["w", "w", "we", "wi"], ["ɔ", "aw", "saw", "sɔ"]], note: "wr 開頭時 w 不念：write［raɪt］。aw、ow 裡的 w 和母音合成一個音。" },
        { l: "X", name: "ɛks", sounds: [["ks", "x", "box", "bɑks"], ["gz", "ex＋母音", "exam", "ɪgˋzæm"]], note: "x 一個字母就是兩個音 ks。" },
        { l: "Y", name: "waɪ", sounds: [["j", "y 開頭", "yes", "jɛs"], ["aɪ", "y（單音節字尾）", "my", "maɪ"], ["ɪ", "y（多音節字尾）", "happy", "ˋhæpɪ"]], note: "字母 y 開頭時，KK 寫成 j；在字尾時當母音用。" },
        { l: "Z", name: "zi", sounds: [["z", "z", "zoo", "zu"]], note: "z 要讓喉嚨震動，像蜜蜂「滋——」。" }
    ];

    // 長得像英文字母、但念法和字母名稱不一樣的音標。
    const LOOKALIKES = [
        { sym: "j", say: "念「一」，對應字母 y", ex: ["yes", "jɛs"] },
        { sym: "e", say: "念「ㄟ」，不是「ㄝ」", ex: ["day", "de"] },
        { sym: "i", say: "念長的「一」", ex: ["see", "si"] },
        { sym: "o", say: "念「ㄡ」", ex: ["go", "go"] },
        { sym: "u", say: "念「ㄨ」", ex: ["food", "fud"] },
        { sym: "aɪ", say: "a 只出現在 aɪ、aʊ 裡，aɪ 念「ㄞ」", ex: ["my", "maɪ"] },
        { sym: "r", say: "捲舌，不是字母名稱的「ㄚㄦ」", ex: ["red", "rɛd"] }
    ];

    // 不是英文字母的符號：長相提示＋常見拼法。
    const SHAPES = [
        { sym: "æ", look: "a 和 e 黏在一起", spell: [["a", "cat", "kæt"], ["a", "hand", "hænd"]] },
        { sym: "ɑ", look: "沒有尾巴的草寫 a", spell: [["o", "hot", "hɑt"], ["a", "father", "ˋfɑðɚ"]] },
        { sym: "ɔ", look: "反過來的 c", spell: [["aw", "saw", "sɔ"], ["al", "talk", "tɔk"]] },
        { sym: "ʌ", look: "倒過來的 v", spell: [["u", "cup", "kʌp"], ["o", "love", "lʌv"]] },
        { sym: "ə", look: "倒過來的 e", spell: [["a", "about", "əˋbaʊt"], ["o", "today", "təˋde"]] },
        { sym: "ɚ", look: "倒 e 右上加小勾", spell: [["er", "teacher", "ˋtitʃɚ"], ["or", "doctor", "ˋdɑktɚ"]] },
        { sym: "ɝ", look: "反 3 右上加小勾", spell: [["ir", "bird", "bɝd"], ["ur", "nurse", "nɝs"]] },
        { sym: "ɪ", look: "縮小的大寫 I", spell: [["i", "sit", "sɪt"], ["y", "happy", "ˋhæpɪ"]] },
        { sym: "ɛ", look: "反過來的 3", spell: [["e", "bed", "bɛd"], ["ea", "head", "hɛd"]] },
        { sym: "ʊ", look: "馬蹄形", spell: [["oo", "book", "bʊk"], ["u", "put", "pʊt"]] },
        { sym: "θ", look: "中間一橫的 0", spell: [["th", "think", "θɪŋk"], ["th", "mouth", "maʊθ"]] },
        { sym: "ð", look: "d 的直線打一槓", spell: [["th", "this", "ðɪs"], ["th", "mother", "ˋmʌðɚ"]] },
        { sym: "ʃ", look: "拉長的 s", spell: [["sh", "she", "ʃi"], ["ti", "nation", "ˋneʃən"]] },
        { sym: "ʒ", look: "拖尾巴的 3", spell: [["s", "measure", "ˋmɛʒɚ"], ["si", "vision", "ˋvɪʒən"]] },
        { sym: "ŋ", look: "n 的右腳拖一個勾", spell: [["ng", "sing", "sɪŋ"], ["n", "think", "θɪŋk"]] },
        { sym: "tʃ", look: "t 加 ʃ", spell: [["ch", "chair", "tʃɛr"], ["tch", "watch", "wɑtʃ"]] },
        { sym: "dʒ", look: "d 加 ʒ", spell: [["j", "job", "dʒɑb"], ["g", "page", "pedʒ"]] }
    ];

    const LEVEL_NAMES = { 1: "單音節", 2: "兩個音節", 3: "多音節" };
    const STRESS = { "ˋ": "primary", "ˏ": "secondary" };

    const byId = new Map(S.map((item) => [item.id, item]));

    // 切字用的基本音標：雙字元（aɪ、tʃ…）優先比對，r 組合拆成母音＋r。
    const UNITS = [...new Set(S.filter((item) => item.g !== "rv").map((item) => item.id))]
        .sort((a, b) => b.length - a.length);

    /** 把 KK 字串切成 [{t: 音標或重音符號, k: "sym"|"stress"}]；遇到不認得的字元回傳 null。 */
    function tokenize(kk) {
        const out = [];
        let i = 0;
        while (i < kk.length) {
            const ch = kk[i];
            if (STRESS[ch]) {
                out.push({ t: ch, k: "stress" });
                i += 1;
                continue;
            }
            const unit = UNITS.find((u) => kk.startsWith(u, i));
            if (!unit) {
                return null;
            }
            out.push({ t: unit, k: "sym" });
            i += unit.length;
        }
        return out;
    }

    /** 音標本身拆成的基本單位（ɪr → ["ɪ","r"]，aɪ → ["aɪ"]）；不在音標表的片段（ks、kw）逐一切開。 */
    function unitsOf(id) {
        const item = byId.get(id);
        if (item && item.g === "rv") {
            return [item.id.slice(0, -1), "r"];
        }
        if (!item) {
            const tokens = tokenize(id);
            if (tokens && tokens.length) {
                return tokens.filter((t) => t.k === "sym").map((t) => t.t);
            }
        }
        return [id];
    }

    /** 回傳目標音標在 KK 切字結果中第一次出現的位置 [起, 迄)；沒有回傳 null。 */
    function locate(tokens, id) {
        const units = unitsOf(id);
        for (let i = 0; i < tokens.length; i += 1) {
            let j = i;
            let k = 0;
            while (k < units.length && j < tokens.length) {
                if (tokens[j].k === "stress") {
                    j += 1;
                    continue;
                }
                if (tokens[j].t !== units[k]) {
                    break;
                }
                j += 1;
                k += 1;
            }
            if (k === units.length && tokens[i].k === "sym") {
                return [i, j];
            }
        }
        return null;
    }

    /** 把 KK 依重音符號切成音節提示：[{text, stress: "primary"|"secondary"|null}]。 */
    function stressParts(kk) {
        const parts = [];
        let current = { text: "", stress: null };
        for (const ch of kk) {
            if (STRESS[ch]) {
                if (current.text) {
                    parts.push(current);
                }
                current = { text: "", stress: STRESS[ch] };
            } else {
                current.text += ch;
            }
        }
        if (current.text) {
            parts.push(current);
        }
        return parts;
    }

    function shuffle(list, random) {
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    function pick(list, random) {
        return list[Math.floor(random() * list.length)];
    }

    /** 對比題：從指定配對（或全部）挑一組字，隨機決定念哪一個。 */
    function pairQuestion(pairIds, random = Math.random) {
        const pool = PAIRS.filter((p) => !pairIds || !pairIds.length || pairIds.includes(p.id));
        const pair = pick(pool, random);
        const w = pick(pair.words, random);
        const options = [
            { word: w[0], kk: w[1], sym: pair.a },
            { word: w[2], kk: w[3], sym: pair.b }
        ];
        const answer = random() < 0.5 ? 0 : 1;
        return { type: "pair", pair, options, answer };
    }

    /** 填空題：從某個音標的例字挑一個字，把該音標換成空格，給 4 個選項。 */
    function fillQuestion(ids, random = Math.random) {
        const pool = S.filter((item) => !ids || !ids.length || ids.includes(item.id));
        const item = pick(pool, random);
        const [word, kk] = pick(item.ex, random);
        const tokens = tokenize(kk);
        const span = locate(tokens, item.id);
        const choices = [item.id, ...item.confuse.filter((id) => byId.has(id))].slice(0, 4);
        return { type: "fill", item, word, kk, tokens, span, options: shuffle(choices, random), answer: item.id };
    }

    return {
        GROUPS, PLACES, MANNERS, SYMBOLS: S, CONS_ROWS, PAIRS, WORDS, LEVEL_NAMES, LETTERS, LOOKALIKES, SHAPES,
        get: (id) => byId.get(id), tokenize, unitsOf, locate, stressParts, shuffle, pairQuestion, fillQuestion
    };
});
