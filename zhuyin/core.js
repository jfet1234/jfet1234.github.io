/*
 * 注音教學：資料與純計算（Node 與瀏覽器共用）。
 * 37 個符號與發音說明、10 課課程、易混淆說明、大千式鍵盤、注音拆解與組合、出題、錯題本。
 * 字的讀音不在這裡手寫，由 readings.js（build_readings.py 從教育部辭典產生）提供；
 * 這裡的字改了要重跑 build_readings.py，tests/core.test.cjs 會檢查每個字都查得到讀音。
 */
(function (root) {
    "use strict";

    const Data = typeof module === "object" && module.exports ? require("./readings.js") : root.ZhuyinData;

    const INITIALS = "ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ";
    const MEDIALS = "ㄧㄨㄩ";
    const FINALS = "ㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ";
    const TONE_MARKS = ["", "", "ˊ", "ˇ", "ˋ", "˙"];
    const TONE_NAMES = ["", "一聲", "二聲", "三聲", "四聲", "輕聲"];

    // 符號：s 符號、group 分組、say 念法用的字與它的注音（null 表示單獨念很少見，改聽 alt 字）、
    // tip 怎麼發音、ex 例字（空白分開，讀音由 readings.js 提供）。
    const SYMBOLS = [
        { s: "ㄅ", group: "lip", say: ["玻", "ㄅㄛ"], tip: "雙唇閉緊再輕輕彈開，不送氣：手放在嘴前幾乎感覺不到風。", ex: "八 包 杯" },
        { s: "ㄆ", group: "lip", say: ["坡", "ㄆㄛ"], tip: "嘴型和ㄅ一樣，但用力把氣噴出來：手放在嘴前會感覺到一陣風。", ex: "怕 跑 盤" },
        { s: "ㄇ", group: "lip", say: ["摸", "ㄇㄛ"], tip: "雙唇閉起來，聲音從鼻子出來，捏住鼻子就念不出來。", ex: "媽 貓 門" },
        { s: "ㄈ", group: "lip", say: ["佛", "ㄈㄛˊ"], tip: "上排牙齒輕碰下唇，氣從縫裡吹出來。不要念成ㄏ（「飛機」不是「灰機」）。", ex: "飛 發 風" },
        { s: "ㄉ", group: "tip", say: ["德", "ㄉㄜˊ"], tip: "舌尖頂住上排牙齒後面的牙齦，再彈開，不送氣。", ex: "刀 冬 豆" },
        { s: "ㄊ", group: "tip", say: ["特", "ㄊㄜˋ"], tip: "位置和ㄉ一樣，但用力送氣。", ex: "他 天 糖" },
        { s: "ㄋ", group: "tip", say: ["訥", "ㄋㄜˋ"], tip: "舌尖頂住牙齦不放，聲音從鼻子出來。捏住鼻子念不出來，就是對的；能念出來就變成ㄌ了。", ex: "你 牛 男" },
        { s: "ㄌ", group: "tip", say: ["勒", "ㄌㄜˋ"], tip: "舌尖輕碰牙齦，氣從舌頭兩邊流出來，鼻子不出聲。", ex: "來 綠 冷" },
        { s: "ㄍ", group: "back", say: ["哥", "ㄍㄜ"], tip: "舌根頂住軟顎（上顎後面軟軟的地方），再彈開，不送氣。", ex: "高 狗 光" },
        { s: "ㄎ", group: "back", say: ["科", "ㄎㄜ"], tip: "位置和ㄍ一樣，但用力送氣。", ex: "開 口 看" },
        { s: "ㄏ", group: "back", say: ["喝", "ㄏㄜ"], tip: "舌根靠近軟顎但不碰到，氣從縫裡摩擦出來。", ex: "花 紅 黑" },
        { s: "ㄐ", group: "front", say: ["基", "ㄐㄧ"], tip: "舌面貼住上顎前半，嘴角往兩邊拉，像在笑，不送氣。", ex: "家 九 叫" },
        { s: "ㄑ", group: "front", say: ["欺", "ㄑㄧ"], tip: "位置和ㄐ一樣，但用力送氣。", ex: "七 錢 球" },
        { s: "ㄒ", group: "front", say: ["希", "ㄒㄧ"], tip: "舌面靠近上顎，氣從中間摩擦出來，嘴角往兩邊拉。", ex: "西 小 新" },
        { s: "ㄓ", group: "retro", say: ["知", "ㄓ"], tip: "舌尖往上翹，頂住上顎前面硬的地方（牙齦再往後一點），不送氣。單獨一個ㄓ就是一個字，不用再接韻母。", ex: "紙 站 找" },
        { s: "ㄔ", group: "retro", say: ["吃", "ㄔ"], tip: "舌尖翹起的位置和ㄓ一樣，但用力送氣。", ex: "茶 車 春" },
        { s: "ㄕ", group: "retro", say: ["詩", "ㄕ"], tip: "舌尖翹起、靠近上顎但不碰到，氣從縫裡摩擦出來。", ex: "山 手 書" },
        { s: "ㄖ", group: "retro", say: ["日", "ㄖˋ"], tip: "嘴型和ㄕ一樣，但聲帶要震動（摸喉嚨會麻麻的）。不要念成ㄌ。", ex: "人 熱 肉" },
        { s: "ㄗ", group: "flat", say: ["資", "ㄗ"], tip: "舌尖平平的，頂住上排門牙背面，不翹起來，不送氣。", ex: "字 早 走" },
        { s: "ㄘ", group: "flat", say: ["雌", "ㄘ"], tip: "位置和ㄗ一樣，但用力送氣。", ex: "菜 草 村" },
        { s: "ㄙ", group: "flat", say: ["思", "ㄙ"], tip: "舌尖平放靠近門牙背面，氣從縫裡摩擦出來，像蛇的嘶嘶聲。", ex: "三 四 送" },
        { s: "ㄧ", group: "medial", say: ["衣", "ㄧ"], tip: "嘴角往兩邊拉開，像在笑。可以單獨念，也可以夾在聲母和韻母中間。", ex: "米 天 家" },
        { s: "ㄨ", group: "medial", say: ["烏", "ㄨ"], tip: "嘴唇縮圓、往前嘟。", ex: "五 書 火" },
        { s: "ㄩ", group: "medial", say: ["迂", "ㄩ"], tip: "舌頭放在念ㄧ的位置，嘴唇卻嘟成ㄨ的圓形。先念ㄧ，再把嘴唇嘟起來。", ex: "魚 雨 去" },
        { s: "ㄚ", group: "single", say: ["阿", "ㄚ"], tip: "嘴巴張到最大，舌頭平放。", ex: "八 拿 他" },
        { s: "ㄛ", group: "single", say: ["喔", "ㄛ"], tip: "嘴唇圓圓的、半張。只直接接在ㄅㄆㄇㄈ後面（ㄅㄛ），其他聲母要寫成ㄨㄛ（多 ㄉㄨㄛ）。", ex: "波 我 多" },
        { s: "ㄜ", group: "single", say: ["鵝", "ㄜˊ"], tip: "嘴型和ㄛ差不多張，但嘴唇不圓，嘴角放鬆。", ex: "哥 車 熱" },
        { s: "ㄝ", group: "single", say: null, alt: ["耶", "ㄧㄝ"], tip: "嘴角微微拉開、半張。幾乎不單獨用，通常跟在ㄧ、ㄩ後面：ㄧㄝ、ㄩㄝ。聽「耶」的後半段。", ex: "姐 謝 月" },
        { s: "ㄞ", group: "compound", say: ["哀", "ㄞ"], tip: "從ㄚ滑到ㄧ：嘴巴先張大，再慢慢合起來。", ex: "來 白 開" },
        { s: "ㄟ", group: "compound", say: null, alt: ["杯", "ㄅㄟ"], tip: "從ㄝ滑到ㄧ，嘴巴張得比ㄞ小。單獨念很少見，聽「杯」的後半段。", ex: "杯 黑 飛" },
        { s: "ㄠ", group: "compound", say: ["凹", "ㄠ"], tip: "從ㄚ滑到ㄨ：嘴巴先張大，再收圓。", ex: "高 包 貓" },
        { s: "ㄡ", group: "compound", say: ["歐", "ㄡ"], tip: "從ㄛ滑到ㄨ：嘴唇一直是圓的，越收越小。", ex: "狗 走 口" },
        { s: "ㄢ", group: "nasal", say: ["安", "ㄢ"], tip: "ㄚ之後舌尖頂住牙齦收尾（前鼻音），嘴巴不用張太大。", ex: "山 男 看" },
        { s: "ㄣ", group: "nasal", say: ["恩", "ㄣ"], tip: "ㄜ之後舌尖頂住牙齦收尾（前鼻音）。和ㄥ的差別：念完舌尖停在上排牙齒後面。", ex: "門 人 本" },
        { s: "ㄤ", group: "nasal", say: ["骯", "ㄤ"], tip: "ㄚ之後舌根往後抬、頂住軟顎收尾（後鼻音），嘴巴張大、聲音從鼻子出來。", ex: "光 糖 黃" },
        { s: "ㄥ", group: "nasal", say: null, alt: ["英", "ㄧㄥ"], tip: "ㄜ之後舌根頂住軟顎收尾（後鼻音）。和ㄣ的差別：念完舌尖是放下來的、舌根抬起來。聽「英」的後半段。", ex: "風 冷 燈" },
        { s: "ㄦ", group: "er", say: ["兒", "ㄦˊ"], tip: "念ㄜ的同時把舌尖往上捲。", ex: "耳 二 而" }
    ];

    const GROUPS = {
        lip: { name: "唇音", kind: "聲母" },
        tip: { name: "舌尖音", kind: "聲母" },
        back: { name: "舌根音", kind: "聲母" },
        front: { name: "舌面音", kind: "聲母" },
        retro: { name: "翹舌音", kind: "聲母" },
        flat: { name: "平舌音", kind: "聲母" },
        medial: { name: "介音", kind: "介音" },
        single: { name: "單韻母", kind: "韻母" },
        compound: { name: "複韻母", kind: "韻母" },
        nasal: { name: "聲隨韻母", kind: "韻母" },
        er: { name: "捲舌韻母", kind: "韻母" }
    };

    const TONES = [
        { tone: 1, mark: "（不標）", name: "一聲", tip: "又高又平，像唱歌拉長音。", contour: [5, 5] },
        { tone: 2, mark: "ˊ", name: "二聲", tip: "從中間往上揚，像問「啥？」。", contour: [3, 5] },
        { tone: 3, mark: "ˇ", name: "三聲", tip: "先往下壓再拉上來；說話時常只念前半低的部分。", contour: [2, 1, 4] },
        { tone: 4, mark: "ˋ", name: "四聲", tip: "從高處用力往下掉，像生氣說「去！」。", contour: [5, 1] },
        { tone: 5, mark: "˙", name: "輕聲", tip: "又短又輕，點寫在注音最上面（橫寫時在最前面）。", contour: [3] }
    ];

    // 輕聲的例子要用詞來聽（單一個字念不出輕聲）。讀音由 readings.js 的 WORDS 提供。
    const LIGHT_WORDS = ["媽媽", "哥哥", "妹妹", "桌子", "椅子", "東西", "衣服", "我們", "耳朵", "漂亮"];

    // 10 課：symbols 是這一課的符號；words 是例字（只用一個讀音的字，空白分開）。
    const LESSONS = [
        { id: 1, title: "雙唇和唇齒", symbols: "ㄅㄆㄇㄈ", note: "ㄅㄆ嘴型一樣，差在有沒有送氣；ㄈ要用牙齒碰下唇。", words: "八 包 杯 筆 怕 跑 盤 皮 媽 貓 米 飛" },
        { id: 2, title: "舌尖頂牙齦", symbols: "ㄉㄊㄋㄌ", note: "ㄋ從鼻子出聲，ㄌ從舌頭兩邊出聲，很多人分不清，這課多聽幾次。", words: "刀 冬 豆 低 天 糖 偷 頭 你 牛 男 冷" },
        { id: 3, title: "舌根", symbols: "ㄍㄎㄏ", note: "ㄍㄎ也是不送氣／送氣一組；ㄏ是摩擦音。", words: "歌 狗 高 光 開 口 看 哭 花 紅 黑 海" },
        { id: 4, title: "舌面", symbols: "ㄐㄑㄒ", note: "ㄐㄑㄒ後面一定接ㄧ或ㄩ。", words: "家 九 雞 叫 七 錢 球 去 西 小 新 雪" },
        { id: 5, title: "翹舌", symbols: "ㄓㄔㄕㄖ", note: "舌尖要往上翹。單獨的ㄓㄔㄕㄖ就是一個字（知、吃、詩、日）。", words: "紙 站 找 茶 車 春 山 手 書 人 熱 肉" },
        { id: 6, title: "平舌", symbols: "ㄗㄘㄙ", note: "舌尖平放在門牙背面，不翹起來；和上一課的翹舌對照著練。", words: "字 早 走 坐 菜 草 村 擦 三 四 送 酸" },
        { id: 7, title: "介音", symbols: "ㄧㄨㄩ", note: "ㄧㄨㄩ可以自己當韻母，也可以夾在聲母和韻母中間。", words: "衣 米 天 烏 五 火 花 魚 雨 月 雲 去" },
        { id: 8, title: "單韻母與複韻母", symbols: "ㄚㄛㄜㄝㄞㄟㄠㄡ", note: "ㄞㄟㄠㄡ是兩個音滑過去；ㄛ只直接接在ㄅㄆㄇㄈ後面。", words: "拿 波 我 鵝 餓 姐 白 來 杯 黑 貓 狗" },
        { id: 9, title: "鼻音韻母與ㄦ", symbols: "ㄢㄣㄤㄥㄦ", note: "ㄢㄣ舌尖收尾（前鼻音），ㄤㄥ舌根收尾（後鼻音）。", words: "光 黃 床 窗 雙 莊 山 門 糖 冷 風 耳" },
        { id: 10, title: "聲調與拼讀", symbols: "", note: "同一個音換聲調就是不同的字；最後把聲母、介音、韻母、聲調全部合起來。", words: "媽 麻 馬 罵 湯 糖 躺 燙 衣 疑 椅 意" }
    ];

    // 易混淆：id 要和 build_readings.py 的 PAIR_RULES 一致；成對字由 readings.js 的 PAIRS 提供。
    const CONFUSIONS = [
        { id: "zh-z", a: "ㄓ", b: "ㄗ", title: "ㄓ／ㄗ 翹舌與平舌", tip: "ㄓ舌尖往上翹，頂住上顎前面；ㄗ舌尖平放，頂住門牙背面。念「知道」和「資料」比比看舌尖的位置。" },
        { id: "ch-c", a: "ㄔ", b: "ㄘ", title: "ㄔ／ㄘ 翹舌與平舌", tip: "和ㄓㄗ一樣的差別，只是都要送氣。" },
        { id: "sh-s", a: "ㄕ", b: "ㄙ", title: "ㄕ／ㄙ 翹舌與平舌", tip: "ㄕ舌尖翹起、聲音比較悶；ㄙ舌尖平放、聲音尖尖的像蛇的嘶嘶聲。「是」和「四」最常搞混。" },
        { id: "n-l", a: "ㄋ", b: "ㄌ", title: "ㄋ／ㄌ 鼻音與邊音", tip: "捏住鼻子念：ㄋ念不出來（聲音從鼻子出），ㄌ照樣念得出來。「腦」和「老」、「男」和「藍」。" },
        { id: "r-l", a: "ㄖ", b: "ㄌ", title: "ㄖ／ㄌ 捲舌與邊音", tip: "ㄖ舌尖翹起、不碰上顎，聲帶震動；ㄌ舌尖碰到牙齦。「容」不要念成「龍」。" },
        { id: "f-h", a: "ㄈ", b: "ㄏ", title: "ㄈ／ㄏ 唇齒與舌根", tip: "ㄈ上排牙齒碰下唇；ㄏ嘴唇不碰，氣從喉嚨後面出來。「飛機」不是「灰機」，「發」不是「花」。" },
        { id: "en-eng", a: "ㄣ", b: "ㄥ", title: "ㄣ／ㄥ 前鼻音與後鼻音", tip: "念完停住不動：舌尖頂在上排牙齒後面是ㄣ；舌尖放下、舌根抬起來是ㄥ。「心」和「星」、「金」和「經」。" },
        { id: "an-ang", a: "ㄢ", b: "ㄤ", title: "ㄢ／ㄤ 前鼻音與後鼻音", tip: "ㄢ舌尖收尾，嘴巴不用張太大；ㄤ舌根收尾，嘴巴張大、聲音比較飽滿。「山」和「傷」。" },
        { id: "i-u", a: "ㄧ", b: "ㄩ", title: "ㄧ／ㄩ 展唇與圓唇", tip: "舌頭位置一樣，ㄧ嘴角拉開、ㄩ嘴唇嘟圓。「前」和「全」、「意」和「玉」。" }
    ];

    // 大千式注音鍵盤（標準排列）：[實體鍵 code, 鍵帽上的英數字, 注音]
    const KEYBOARD = [
        [["Digit1", "1", "ㄅ"], ["Digit2", "2", "ㄉ"], ["Digit3", "3", "ˇ"], ["Digit4", "4", "ˋ"], ["Digit5", "5", "ㄓ"], ["Digit6", "6", "ˊ"], ["Digit7", "7", "˙"], ["Digit8", "8", "ㄚ"], ["Digit9", "9", "ㄞ"], ["Digit0", "0", "ㄢ"], ["Minus", "-", "ㄦ"]],
        [["KeyQ", "Q", "ㄆ"], ["KeyW", "W", "ㄊ"], ["KeyE", "E", "ㄍ"], ["KeyR", "R", "ㄐ"], ["KeyT", "T", "ㄔ"], ["KeyY", "Y", "ㄗ"], ["KeyU", "U", "ㄧ"], ["KeyI", "I", "ㄛ"], ["KeyO", "O", "ㄟ"], ["KeyP", "P", "ㄣ"]],
        [["KeyA", "A", "ㄇ"], ["KeyS", "S", "ㄋ"], ["KeyD", "D", "ㄎ"], ["KeyF", "F", "ㄑ"], ["KeyG", "G", "ㄕ"], ["KeyH", "H", "ㄘ"], ["KeyJ", "J", "ㄨ"], ["KeyK", "K", "ㄜ"], ["KeyL", "L", "ㄠ"], ["Semicolon", ";", "ㄤ"]],
        [["KeyZ", "Z", "ㄈ"], ["KeyX", "X", "ㄌ"], ["KeyC", "C", "ㄏ"], ["KeyV", "V", "ㄒ"], ["KeyB", "B", "ㄖ"], ["KeyN", "N", "ㄙ"], ["KeyM", "M", "ㄩ"], ["Comma", ",", "ㄝ"], ["Period", ".", "ㄡ"], ["Slash", "/", "ㄥ"]],
        [["Space", "空白鍵", "一聲"]]
    ];
    const KEY_OF = {};
    const SYM_OF_CODE = {};
    KEYBOARD.flat().forEach(([code, label, sym]) => {
        KEY_OF[sym] = code;
        SYM_OF_CODE[code] = sym;
    });
    KEY_OF[""] = "Space";

    // ---------- 注音拆解與組合 ----------

    /** 拆成 { initial, medial, final, tone }；不是單一音節回傳 null。 */
    function parse(zy) {
        const text = String(zy || "").trim();
        if (!text) {
            return null;
        }
        const light = text.startsWith("˙");
        let body = light ? text.slice(1) : text;
        let tone = 1;
        const last = body.slice(-1);
        if ("ˊˇˋ".includes(last)) {
            tone = "ˊˇˋ".indexOf(last) + 2;
            body = body.slice(0, -1);
        }
        if (light) {
            tone = 5;
        }
        const out = { initial: "", medial: "", final: "", tone };
        let order = 0;
        for (const ch of body) {
            const slot = INITIALS.includes(ch) ? 0 : MEDIALS.includes(ch) ? 1 : FINALS.includes(ch) ? 2 : -1;
            if (slot < order || slot < 0) {
                return null;
            }
            const key = ["initial", "medial", "final"][slot];
            if (out[key]) {
                return null;
            }
            out[key] = ch;
            order = slot + 1;
        }
        if (!body) {
            return null;
        }
        return out;
    }

    function build(initial, medial, final, tone) {
        const body = `${initial || ""}${medial || ""}${final || ""}`;
        if (!body) {
            return "";
        }
        if (tone === 5) {
            return `˙${body}`;
        }
        return body + (TONE_MARKS[tone] || "");
    }

    /** 拿掉聲調的音節。 */
    function base(zy) {
        const p = parse(zy);
        return p ? build(p.initial, p.medial, p.final, 1) : "";
    }

    /** 用大千式鍵盤打這個注音要按的鍵（含聲調，一聲按空白鍵）。 */
    function keysFor(zy) {
        const p = parse(zy);
        if (!p) {
            return [];
        }
        const keys = [p.initial, p.medial, p.final].filter(Boolean).map((s) => KEY_OF[s]);
        keys.push(KEY_OF[TONE_MARKS[p.tone]]);
        return keys;
    }

    /** 打字順序的符號（聲調一聲寫成「一聲」）。 */
    function typingSymbols(zy) {
        const p = parse(zy);
        if (!p) {
            return [];
        }
        const syms = [p.initial, p.medial, p.final].filter(Boolean);
        syms.push(p.tone === 1 ? "一聲" : TONE_MARKS[p.tone]);
        return syms;
    }

    // ---------- 讀音 ----------

    // 常用字裡辭典另有冷門讀音的，指定日常讀音（朗讀時語音也會念這個）。
    // 測試會檢查每一個都是辭典裡真的有的讀音。
    const MAIN = {
        跑: "ㄆㄠˇ", 頭: "ㄊㄡˊ", 看: "ㄎㄢˋ", 紅: "ㄏㄨㄥˊ", 黑: "ㄏㄟ", 家: "ㄐㄧㄚ", 錢: "ㄑㄧㄢˊ", 雪: "ㄒㄩㄝˇ",
        車: "ㄔㄜ", 肉: "ㄖㄡˋ", 三: "ㄙㄢ", 衣: "ㄧ", 雨: "ㄩˇ", 波: "ㄅㄛ", 我: "ㄨㄛˇ", 白: "ㄅㄞˊ", 來: "ㄌㄞˊ",
        雙: "ㄕㄨㄤ", 風: "ㄈㄥ", 湯: "ㄊㄤ", 椅: "ㄧˇ", 他: "ㄊㄚ", 綠: "ㄌㄩˋ", 多: "ㄉㄨㄛ"
    };

    /** 這個字的讀音：只有一個讀音，或在 MAIN 指定了日常讀音；其他破音字回傳 ""（不拿來出題）。 */
    function readingOf(ch) {
        const r = Data.READ[ch];
        if (typeof r === "string") {
            return r;
        }
        return Array.isArray(r) && r.includes(MAIN[ch]) ? MAIN[ch] : "";
    }

    /** 某個注音最常用的字（自己組字用）。 */
    function charOf(zy) {
        return Data.BEST[zy] || "";
    }

    function symbol(s) {
        return SYMBOLS.find((x) => x.s === s) || null;
    }

    /** 把例字字串變成 [[字, 注音], ...]，查不到讀音的字略過。 */
    function wordsOf(text) {
        return String(text || "")
            .split(/\s+/)
            .filter(Boolean)
            .map((c) => [c, readingOf(c)])
            .filter((x) => x[1]);
    }

    function lesson(id) {
        return LESSONS.find((l) => l.id === Number(id)) || null;
    }

    function confusion(id) {
        return CONFUSIONS.find((c) => c.id === id) || null;
    }

    function pairsOf(id) {
        return (Data.PAIRS[id] || []).map(([c1, z1, c2, z2]) => ({ a: [c1, z1], b: [c2, z2] }));
    }

    function lightWords() {
        return LIGHT_WORDS.filter((w) => Data.WORDS[w]).map((w) => [w, Data.WORDS[w]]);
    }

    /** 四聲練習的音節：[[音節, [一聲字, 二聲字, 三聲字, 四聲字]], ...] */
    function toneSets() {
        return Data.TONES;
    }

    /** 常用字庫（只有一個讀音）：[[字, 注音], ...] */
    function commonWords(limit) {
        return [...Data.COMMON].slice(0, limit || Data.COMMON.length).map((c) => [c, readingOf(c)]).filter((x) => x[1]);
    }

    // ---------- 出題 ----------

    function rngFrom(seed) {
        if (typeof seed === "function") {
            return seed;
        }
        if (seed === undefined || seed === null) {
            return Math.random;
        }
        let s = (Number(seed) >>> 0) || 1;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    function shuffle(list, rng) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rng() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }

    // 容易混的符號：出干擾選項時優先換成同一組的。
    const NEAR = {
        ㄅ: "ㄆㄇㄉ", ㄆ: "ㄅㄇㄊ", ㄇ: "ㄅㄆㄋ", ㄈ: "ㄏㄅㄆ", ㄉ: "ㄊㄋㄌ", ㄊ: "ㄉㄋㄌ", ㄋ: "ㄌㄉㄊ", ㄌ: "ㄋㄖㄉ",
        ㄍ: "ㄎㄏㄉ", ㄎ: "ㄍㄏㄊ", ㄏ: "ㄈㄍㄎ", ㄐ: "ㄑㄒㄓ", ㄑ: "ㄐㄒㄔ", ㄒ: "ㄐㄑㄕ",
        ㄓ: "ㄗㄔㄐ", ㄔ: "ㄘㄓㄑ", ㄕ: "ㄙㄖㄒ", ㄖ: "ㄌㄕㄙ", ㄗ: "ㄓㄘㄙ", ㄘ: "ㄔㄗㄙ", ㄙ: "ㄕㄗㄘ",
        ㄧ: "ㄩㄨ", ㄨ: "ㄩㄧ", ㄩ: "ㄧㄨ",
        ㄚ: "ㄛㄜㄞ", ㄛ: "ㄜㄡㄚ", ㄜ: "ㄛㄝㄦ", ㄝ: "ㄟㄜㄞ", ㄞ: "ㄟㄚㄢ", ㄟ: "ㄞㄝㄧ", ㄠ: "ㄡㄚㄛ", ㄡ: "ㄠㄛㄨ",
        ㄢ: "ㄤㄣㄚ", ㄣ: "ㄥㄢㄜ", ㄤ: "ㄢㄥㄚ", ㄥ: "ㄣㄤㄜ", ㄦ: "ㄜㄛㄡ"
    };

    /** 和 zy 只差一點點的其他注音（優先是真的有字的讀音），最多 n 個。 */
    function nearReadings(zy, n, rng, focus) {
        const p = parse(zy);
        if (!p) {
            return [];
        }
        const cands = [];
        const push = (q) => {
            const z = build(q.initial, q.medial, q.final, q.tone);
            if (z && z !== zy && parse(z) && !cands.includes(z)) {
                cands.push(z);
            }
        };
        const slots = ["initial", "medial", "final"];
        const focusSlots = slots.filter((k) => p[k] && (!focus || focus.includes(p[k])));
        const order = focusSlots.length ? focusSlots.concat(slots.filter((k) => !focusSlots.includes(k))) : slots;
        order.forEach((k) => {
            if (!p[k]) {
                return;
            }
            [...(NEAR[p[k]] || "")].forEach((alt) => {
                const q = { ...p };
                q[k] = alt;
                push(q);
            });
        });
        [1, 2, 3, 4].forEach((t) => push({ ...p, tone: t }));
        const real = cands.filter((z) => Data.BEST[z]);
        const fake = cands.filter((z) => !Data.BEST[z]);
        // 前面的（同一組、焦點符號）優先，但稍微打亂，免得每次都一樣。
        const pickFrom = (list) => {
            const head = shuffle(list.slice(0, 6), rng);
            return head.concat(list.slice(6));
        };
        return pickFrom(real).concat(pickFrom(fake)).slice(0, n);
    }

    /** 四選一的注音選項。 */
    function zyChoices(zy, rng, focus) {
        return shuffle([zy].concat(nearReadings(zy, 3, rng, focus)), rng);
    }

    const COMMON_SET = new Set([...Data.COMMON]);

    /** 四選一的字選項（聽音選字）：干擾字取相近讀音的常用字。 */
    function charChoices(ch, zy, rng) {
        const others = nearReadings(zy, 40, rng)
            .map((z) => Data.BEST[z])
            .filter((c) => c && c !== ch && COMMON_SET.has(c));
        const uniq = [...new Set(others)].slice(0, 3);
        if (uniq.length < 3) {
            // 相近讀音的常用字不夠：補韻母或聲母相同的常用字。
            const p = parse(zy);
            const near = shuffle([...Data.COMMON], rng).filter((c) => {
                const q = parse(readingOf(c));
                return c !== ch && q && !uniq.includes(c) && readingOf(c) !== zy && ((p.final && q.final === p.final) || (p.initial && q.initial === p.initial));
            });
            uniq.push(...near.slice(0, 3 - uniq.length));
        }
        return shuffle([ch].concat(uniq), rng);
    }

    /**
     * 一課的測驗（10 題）：
     *   listen 聽音選注音、read 看字選注音、which 「哪個字有這個符號」、tone 聽音選聲調（第 10 課）。
     */
    function lessonQuiz(id, seed) {
        const rng = rngFrom(seed);
        const les = lesson(id);
        if (!les) {
            return [];
        }
        const words = wordsOf(les.words);
        const focus = les.symbols;
        const qs = [];
        const pool = shuffle(words, rng);
        for (let i = 0; i < 10; i += 1) {
            const [ch, zy] = pool[i % pool.length];
            let type = ["listen", "read", "listen", "read", "which"][i % 5];
            if (les.id === 10) {
                type = i % 2 ? "tone" : "read";
            }
            if (type === "which") {
                const target = [...focus].find((s) => zy.includes(s));
                const others = shuffle(commonWords(400).filter(([, z]) => !z.includes(target)), rng).slice(0, 3);
                qs.push({ type, ch, zy, sym: target, options: shuffle([ch].concat(others.map((x) => x[0])), rng), answer: ch });
            } else if (type === "tone") {
                qs.push({ type, ch, zy, options: [1, 2, 3, 4], answer: parse(zy).tone });
            } else {
                qs.push({ type, ch, zy, options: zyChoices(zy, rng, focus), answer: zy });
            }
        }
        return qs;
    }

    /** 測驗分頁：type 是 read 看字選注音、listen 聽音選字、type 看字打注音；words 是 [[字, 注音]...]。 */
    function testQuiz(type, words, count, seed) {
        const rng = rngFrom(seed);
        const pool = shuffle(words, rng).slice(0, count || 10);
        return pool.map(([ch, zy]) => {
            if (type === "listen") {
                return { type, ch, zy, options: charChoices(ch, zy, rng), answer: ch };
            }
            if (type === "type") {
                return { type, ch, zy, answer: zy };
            }
            return { type: "read", ch, zy, options: zyChoices(zy, rng), answer: zy };
        });
    }

    /** 已學到第 n 課（含）的例字。 */
    function wordsUpTo(n) {
        return LESSONS.filter((l) => l.id <= n).flatMap((l) => wordsOf(l.words));
    }

    /** 測驗過關門檻：10 題答對 8 題。 */
    const PASS = 8;

    // ---------- 錯題本 ----------

    /**
     * 記錄一次作答。book 是 { 字: { zy, wrong, streak, last } }。
     * 答錯加進錯題本；已在錯題本的字連續答對 2 次就移出。回傳新的 book（不改原本的）。
     */
    function recordAnswer(book, ch, zy, correct, now) {
        const next = { ...(book || {}) };
        const item = next[ch];
        if (!correct) {
            next[ch] = { zy, wrong: (item ? item.wrong : 0) + 1, streak: 0, last: now || Date.now() };
        } else if (item) {
            const streak = item.streak + 1;
            if (streak >= 2) {
                delete next[ch];
            } else {
                next[ch] = { ...item, streak };
            }
        }
        return next;
    }

    /** 錯題本排序：錯最多次的在前，同次數最近錯的在前。 */
    function bookList(book) {
        return Object.entries(book || {})
            .map(([ch, v]) => ({ ch, ...v }))
            .sort((a, b) => b.wrong - a.wrong || b.last - a.last);
    }

    /** 讀回 localStorage 的錯題本：逐筆檢查欄位。 */
    function cleanBook(raw) {
        const out = {};
        if (!raw || typeof raw !== "object") {
            return out;
        }
        Object.entries(raw).forEach(([ch, v]) => {
            if (typeof ch === "string" && [...ch].length === 1 && v && parse(v.zy)) {
                out[ch] = {
                    zy: v.zy,
                    wrong: Math.max(1, Math.floor(Number(v.wrong) || 1)),
                    streak: Math.max(0, Math.min(1, Math.floor(Number(v.streak) || 0))),
                    last: Number(v.last) || 0
                };
            }
        });
        return out;
    }

    // ---------- 鍵盤練習 ----------

    /** 每分鐘字數：chars 個字花了 ms 毫秒。 */
    function perMinute(chars, ms) {
        if (!ms || ms <= 0) {
            return 0;
        }
        return Math.round((chars * 60000) / ms);
    }

    function accuracy(right, total) {
        return total ? Math.round((right / total) * 100) : 100;
    }

    /** 鍵位練習的符號範圍。 */
    function keyDrill(scope, seed) {
        const rng = rngFrom(seed);
        const all = SYMBOLS.map((x) => x.s);
        const pick = {
            initial: all.filter((s) => INITIALS.includes(s)),
            final: all.filter((s) => !INITIALS.includes(s)),
            tone: ["ˊ", "ˇ", "ˋ", "˙", "一聲"],
            all: all.concat(["ˊ", "ˇ", "ˋ", "˙"])
        }[scope] || all;
        return shuffle(pick, rng);
    }

    const api = {
        INITIALS, MEDIALS, FINALS, TONE_MARKS, TONE_NAMES, SYMBOLS, GROUPS, TONES, LESSONS, CONFUSIONS, KEYBOARD, KEY_OF, SYM_OF_CODE, PASS, LIGHT_WORDS, MAIN,
        parse, build, base, keysFor, typingSymbols, readingOf, charOf, symbol, wordsOf, lesson, confusion, pairsOf, lightWords, toneSets, commonWords,
        rngFrom, shuffle, nearReadings, zyChoices, charChoices, lessonQuiz, testQuiz, wordsUpTo, recordAnswer, bookList, cleanBook, perMinute, accuracy, keyDrill,
        data: Data
    };

    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.ZhuyinCore = api;
    }
})(typeof window !== "undefined" ? window : globalThis);
