/*
 * KK 音標教室「拆單字」：照拼字規則把英文單字拆成字母塊、每塊對一個音、切音節、猜重音，組成 KK。
 * 內建字典（core.js 全部例字＋這裡的常見不規則字）有的字，再用編輯距離把正確 KK 對回每個字母塊，
 * 標出不照規則的地方。Node 測試與瀏覽器共用；畫面在 app.js。
 *
 * 字母塊欄位：
 *   t     字母
 *   k     種類：c 子音、x 單一母音字母（看上下文決定長短）、v 母音組合、r 母音＋r、syl 自帶母音的字尾（tion…）、e0 不念
 *   s     音（KK 字串，可能是幾個音標，例如 ks、ʃən）；不念是空字串
 *   why   規則說明
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./core.js"), require("./lessons.js"));
    } else {
        root.KKDecode = factory(root.KKCore, root.KKLessons);
    }
})(typeof self !== "undefined" ? self : this, function (Core, Lessons) {
    "use strict";

    const isV = (ch) => Boolean(ch) && "aeiou".includes(ch);
    const isLetter = (ch) => Boolean(ch) && ch >= "a" && ch <= "z";
    const isC = (ch) => isLetter(ch) && !isV(ch);
    const hasVowel = (text) => /[aeiou]/.test(text) || /.y/.test(text);

    const VOWEL_SYMS = new Set(Core.SYMBOLS.filter((s) => s.g !== "cons" && s.g !== "rv").map((s) => s.id));
    const VOICELESS = new Set(["p", "t", "k", "f", "θ", "s", "ʃ", "tʃ"]);
    const SINGLE = { b: "b", c: "k", d: "d", f: "f", g: "g", h: "h", j: "dʒ", k: "k", l: "l", m: "m", n: "n", p: "p", q: "k", r: "r", s: "s", t: "t", v: "v", w: "w", x: "ks", y: "j", z: "z" };
    const LONG = { a: "e", e: "i", i: "aɪ", o: "o", u: "ju", y: "aɪ" };
    const SHORT = { a: "æ", e: "ɛ", i: "ɪ", o: "ɑ", u: "ʌ", y: "ɪ" };
    const LONG_NAME = { a: "ㄟ", e: "長的一", i: "ㄞ", o: "ㄡ", u: "一ㄨ", y: "ㄞ" };
    const ONSETS = new Set(["pl", "pr", "bl", "br", "tr", "dr", "kl", "kr", "gl", "gr", "fl", "fr", "θr", "ʃr", "sp", "st", "sk", "sm", "sn", "sl", "sw", "tw", "kw", "dw", "pj", "bj", "kj", "mj", "fj", "vj", "hj", "spr", "str", "skr", "spl", "skw"]);
    const HOW = new Set(["how", "now", "cow", "wow", "vow", "brow", "allow", "eyebrow"]);
    const S_AS_Z = new Set(["is", "his", "has", "was", "as", "does", "says", "hers", "ours", "yours", "theirs"]);
    const G_HARD = /(^|be|for)get|giv|gift|girl|gear|geese|tiger|finger|hunger|anger|eager|bigger|begin|gether|burger/;
    const TH_VOICED = new Set(["the", "this", "that", "these", "those", "they", "them", "their", "there", "then", "than", "though", "thus", "with"]);

    // 常見的不規則字（照規則一定念錯），補進字典；KK 寫法與 core.js 相同。
    const EXTRA = [
        ["the", "ðə"], ["of", "ʌv"], ["to", "tu"], ["do", "du"], ["you", "ju"], ["was", "wɑz"], ["said", "sɛd"], ["two", "tu"],
        ["are", "ɑr"], ["have", "hæv"], ["give", "gɪv"], ["come", "kʌm"], ["some", "sʌm"], ["done", "dʌn"], ["does", "dʌz"],
        ["what", "wɑt"], ["where", "wɛr"], ["there", "ðɛr"], ["their", "ðɛr"], ["been", "bɪn"], ["could", "kʊd"],
        ["would", "wʊd"], ["should", "ʃʊd"], ["friend", "frɛnd"], ["people", "ˋpipəl"], ["eye", "aɪ"], ["buy", "baɪ"],
        ["money", "ˋmʌnɪ"], ["many", "ˋmɛnɪ"], ["any", "ˋɛnɪ"], ["again", "əˋgɛn"], ["says", "sɛz"], ["break", "brek"],
        ["great", "gret"], ["heart", "hɑrt"], ["laugh", "læf"], ["enough", "əˋnʌf"], ["though", "ðo"], ["through", "θru"],
        ["thought", "θɔt"], ["island", "ˋaɪlənd"], ["answer", "ˋænsɚ"], ["ocean", "ˋoʃən"], ["sugar", "ˋʃʊgɚ"],
        ["busy", "ˋbɪzɪ"], ["move", "muv"], ["other", "ˋʌðɚ"], ["brother", "ˋbrʌðɚ"], ["front", "frʌnt"], ["month", "mʌnθ"],
        ["son", "sʌn"], ["head", "hɛd"], ["bread", "brɛd"], ["key", "ki"], ["four", "fɔr"], ["your", "jʊr"], ["door", "dɔr"],
        ["bear", "bɛr"], ["wear", "wɛr"], ["learn", "lɝn"], ["early", "ˋɝlɪ"], ["here", "hɪr"], ["care", "kɛr"],
        ["night", "naɪt"], ["eight", "et"], ["phone", "fon"], ["know", "no"], ["write", "raɪt"], ["knee", "ni"],
        ["make", "mek"], ["time", "taɪm"], ["like", "laɪk"], ["play", "ple"], ["green", "grin"], ["school", "skul"],
        ["family", "ˋfæməlɪ"], ["animal", "ˋænəməl"], ["important", "ɪmˋpɔrtənt"], ["remember", "rɪˋmɛmbɚ"],
        ["together", "təˋgɛðɚ"], ["potato", "pəˋteto"], ["tomato", "təˋmeto"], ["kitchen", "ˋkɪtʃɪn"], ["table", "ˋtebəl"],
        ["apple", "ˋæpəl"], ["little", "ˋlɪtəl"], ["paper", "ˋpepɚ"], ["tiger", "ˋtaɪgɚ"], ["seven", "ˋsɛvən"],
        ["lemon", "ˋlɛmən"], ["river", "ˋrɪvɚ"], ["station", "ˋsteʃən"], ["question", "ˋkwɛstʃən"], ["picture", "ˋpɪktʃɚ"],
        ["nature", "ˋnetʃɚ"], ["playing", "ˋpleɪŋ"], ["played", "pled"], ["wanted", "ˋwɑntɪd"], ["jumped", "dʒʌmpt"],
        ["boxes", "ˋbɑksɪz"], ["dogs", "dɔgz"], ["cats", "kæts"], ["night", "naɪt"], ["light", "laɪt"], ["high", "haɪ"],
        ["girl", "gɝl"], ["give", "gɪv"], ["change", "tʃendʒ"], ["city", "ˋsɪtɪ"], ["face", "fes"], ["nice", "naɪs"],
        ["huge", "hjudʒ"], ["cute", "kjut"], ["rule", "rul"], ["window", "ˋwɪndo"], ["snow", "sno"], ["town", "taʊn"],
        ["cloud", "klaʊd"], ["coin", "kɔɪn"], ["toy", "tɔɪ"], ["new", "nju"], ["few", "fju"], ["true", "tru"],
        ["fruit", "frut"], ["field", "fild"], ["happy", "ˋhæpɪ"], ["sky", "skaɪ"], ["hello", "həˋlo"], ["open", "ˋopən"],
        ["begin", "bɪˋgɪn"], ["before", "bɪˋfɔr"], ["return", "rɪˋtɝn"], ["decide", "dɪˋsaɪd"], ["after", "ˋæftɚ"],
        ["dinner", "ˋdɪnɚ"], ["summer", "ˋsʌmɚ"], ["winter", "ˋwɪntɚ"], ["sister", "ˋsɪstɚ"], ["number", "ˋnʌmbɚ"],
        ["special", "ˋspɛʃəl"], ["delicious", "dɪˋlɪʃəs"], ["famous", "ˋfeməs"], ["music", "ˋmjuzɪk"], ["basic", "ˋbesɪk"],
        ["exam", "ɪgˋzæm"], ["queen", "kwin"], ["thank", "θæŋk"], ["drink", "drɪŋk"], ["long", "lɔŋ"], ["sing", "sɪŋ"],
        ["walk", "wɔk"], ["talk", "tɔk"], ["all", "ɔl"], ["small", "smɔl"], ["want", "wɑnt"], ["wash", "wɑʃ"],
        ["find", "faɪnd"], ["child", "tʃaɪld"], ["old", "old"], ["cold", "kold"], ["full", "fʊl"], ["push", "pʊʃ"]
    ];

    // 同一個拼法有兩種念法的字：分析用第一種，畫面另外提醒。
    const HOMOGRAPHS = {
        read: [["rid", "現在式「讀」"], ["rɛd", "過去式「讀過」"]],
        live: [["lɪv", "動詞「住」"], ["laɪv", "形容詞「現場的」"]],
        close: [["kloz", "動詞「關」"], ["klos", "形容詞「近的」"]],
        wind: [["wɪnd", "名詞「風」"], ["waɪnd", "動詞「捲、上發條」"]],
        tear: [["tɪr", "名詞「眼淚」"], ["tɛr", "動詞「撕」"]],
        lead: [["lid", "動詞「帶領」"], ["lɛd", "名詞「鉛」"]],
        use: [["juz", "動詞「使用」"], ["jus", "名詞「用途」"]],
        minute: [["ˋmɪnɪt", "名詞「分鐘」"], ["maɪˋnjut", "形容詞「微小的」"]],
        present: [["ˋprɛzənt", "名詞「禮物、現在」"], ["prɪˋzɛnt", "動詞「呈現」"]],
        record: [["ˋrɛkɚd", "名詞「紀錄」"], ["rɪˋkɔrd", "動詞「記錄」"]],
        bow: [["baʊ", "動詞「鞠躬」"], ["bo", "名詞「弓、蝴蝶結」"]],
        house: [["haʊs", "名詞「房子」"], ["haʊz", "動詞「收容」"]],
        excuse: [["ɪkˋskjuz", "動詞「原諒」"], ["ɪkˋskjus", "名詞「藉口」"]]
    };

    // ---------- 字典 ----------

    const DICT = new Map();
    function addWord(word, kk) {
        const key = word.toLowerCase();
        if (!DICT.has(key) && Core.tokenize(kk)) {
            DICT.set(key, kk);
        }
    }
    Core.SYMBOLS.forEach((s) => s.ex.forEach(([w, kk]) => addWord(w, kk)));
    Core.PAIRS.forEach((p) => p.words.forEach((w) => {
        addWord(w[0], w[1]);
        addWord(w[2], w[3]);
    }));
    Core.WORDS.forEach((l) => l.list.forEach(([w, kk]) => addWord(w, kk)));
    Core.LETTERS.forEach((x) => x.sounds.forEach((s) => addWord(s[2], s[3])));
    Core.SHAPES.forEach((x) => x.spell.forEach((s) => addWord(s[1], s[2])));
    EXTRA.forEach(([w, kk]) => addWord(w, kk));
    Lessons.LESSONS.forEach((l) => l.words.forEach(([w, kk]) => addWord(w, kk)));
    Lessons.SIGHT.forEach(([w, kk]) => addWord(w, kk));
    Object.entries(HOMOGRAPHS).forEach(([w, list]) => DICT.set(w, list[0][0]));

    const SIBILANT = new Set(["s", "z", "ʃ", "ʒ", "tʃ", "dʒ"]);

    /** 查字典；字典字的變化形（plays、making、stopped、stories）由原形推出念法。回傳 {kk, from} 或 null。 */
    function lookup(w) {
        if (DICT.has(w)) {
            return { kk: DICT.get(w), from: "" };
        }
        const make = (stem, add) => {
            const kk = DICT.get(stem);
            if (!kk) {
                return null;
            }
            const plain = kk.replace(/[ˋˏ]/g, "");
            const tokens = Core.tokenize(plain).map((t) => t.t);
            const last = tokens[tokens.length - 1];
            let tail;
            if (add === "s") {
                tail = SIBILANT.has(last) ? "ɪz" : VOICELESS.has(last) ? "s" : "z";
            } else if (add === "ed") {
                tail = last === "t" || last === "d" ? "ɪd" : VOICELESS.has(last) ? "t" : "d";
            } else {
                tail = add;
            }
            let out = kk + tail;
            const vowels = Core.tokenize(out).filter((t) => VOWEL_SYMS.has(t.t)).length;
            if (!/[ˋˏ]/.test(kk) && vowels > 1) {
                out = "ˋ" + out;
            }
            return { kk: out, from: stem };
        };
        const tries = [];
        if (/ies$/.test(w)) {
            tries.push([w.slice(0, -3) + "y", "s"]);
        }
        if (/ied$/.test(w)) {
            tries.push([w.slice(0, -3) + "y", "d"]);
        }
        if (/es$/.test(w)) {
            tries.push([w.slice(0, -2), "s"]);
        }
        if (/s$/.test(w)) {
            tries.push([w.slice(0, -1), "s"]);
        }
        if (/ed$/.test(w)) {
            tries.push([w.slice(0, -2), "ed"], [w.slice(0, -1), "ed"]);
            if (w[w.length - 3] === w[w.length - 4]) {
                tries.push([w.slice(0, -3), "ed"]);
            }
        }
        if (/ing$/.test(w)) {
            tries.push([w.slice(0, -3), "ɪŋ"], [w.slice(0, -3) + "e", "ɪŋ"]);
            if (w[w.length - 4] === w[w.length - 5]) {
                tries.push([w.slice(0, -4), "ɪŋ"]);
            }
        }
        if (/ly$/.test(w)) {
            tries.push([w.slice(0, -2), "lɪ"]);
        }
        for (const [stem, add] of tries) {
            const r = stem.length >= 2 && make(stem, add);
            if (r) {
                return r;
            }
        }
        return null;
    }

    // ---------- 第一步：切成字母塊 ----------

    function chunk(t, k, s, why) {
        return { t, k, s, why };
    }

    /** 把小寫單字切成字母塊；音先填規則固定的部分，要看上下文的留到第二步。 */
    function segment(w) {
        const vce = /[aeiou][^aeiouwxy]e$/;
        const team = (stem) => isV(stem[stem.length - 4]);
        // 複數、第三人稱 -s／-es／-ies：先拆前面的字，再接 s（games → game＋s）。
        if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) {
            if (w.endsWith("ies") && w.length > 4) {
                const out = segment(w.slice(0, -3) + "y");
                const y = out[out.length - 1];
                if (y && y.t === "y" && y.k === "x") {
                    y.t = "ie";
                    y.letter = "y";
                    y.yEnd = true;
                    return out.concat(chunk("s", "s", null, ""));
                }
            }
            if (/(s|x|z|ch|sh)es$/.test(w) && hasVowel(w.slice(0, -2))) {
                return segment(w.slice(0, -2)).concat(chunk("es", "syl", "ɪz", "s、x、z、ch、sh 後面的 -es 念 ɪz，多一個音節。"));
            }
            const stem = w.slice(0, -1);
            if (stem.length >= 3 && hasVowel(stem)) {
                const out = segment(stem);
                const last = out[out.length - 1];
                if (/(c|g|s|z)e$/.test(stem) && last.k === "e0" && last.t === "e") {
                    // places、pages、uses：e 和 s 合成 -es，念 ɪz。
                    out[out.length - 1] = Object.assign(chunk("es", "syl", "ɪz", "ce、ge、se、ze 後面的 -s 和 e 合起來念 ɪz，多一個音節。"), { magicE: true });
                    return out;
                }
                return out.concat(chunk("s", "s", null, ""));
            }
        }
        // 過去式 -ed：hoped → hope＋d、stopped → stop＋p＋ed、studied → study＋ed、jumped → jump＋ed。
        if (w.endsWith("ed") && w.length > 3) {
            const stem = w.slice(0, -2);
            const last = stem[stem.length - 1];
            const okStem = hasVowel(stem) && (isC(last) || last === "y" || last === "w") && !(last === "r" && isC(stem[stem.length - 2]));
            if (w.endsWith("ied") && w.length > 4 && isC(w[w.length - 4])) {
                const out = segment(w.slice(0, -3) + "y");
                const y = out[out.length - 1];
                if (y && y.t === "y" && y.k === "x") {
                    y.t = "ie";
                    y.letter = "y";
                    y.yEnd = true;
                    return out.concat(chunk("d", "c", "d", "-ed 念 d。"));
                }
            }
            const eStem = w.slice(0, -1);
            if (okStem && ((vce.test(eStem) && !team(eStem)) || /[^aeiou][cgvz]e$/.test(eStem) || /[rln]se$/.test(eStem))) {
                const out = segment(w.slice(0, -1));
                if (out[out.length - 1].k === "e0") {
                    out[out.length - 1] = Object.assign(chunk("ed", "ed", "", ""), { magicE: true });
                    return out;
                }
            }
            if (okStem && isC(last) && stem[stem.length - 2] === last && last !== "s" && last !== "l" && hasVowel(stem.slice(0, -1))) {
                const out = segment(stem.slice(0, -1));
                out[out.length - 1].dbl = true;
                return out.concat(chunk(last, "e0", "", `兩個 ${last} 只念一次，這個不念。`), chunk("ed", "ed", "", ""));
            }
            if (okStem) {
                return segment(stem).concat(chunk("ed", "ed", "", ""));
            }
        }
        // -ment、-ly、-ful、-less、-ness、-ty：先拆前面的字（statement → state＋ment），字尾不念重。
        const suf = w.match(/^(.{3,}?)(ments|ment|ness|less|ful|ly|ty)$/);
        if (suf && hasVowel(suf[1]) && !/pply$/.test(w) && !(suf[2] === "ly" && suf[1].length < 4) && !(suf[2] === "ty" && suf[1].length < 4)) {
            const head = segment(suf[1]);
            const tailChunks = segmentStem(suf[2]).map((c) => Object.assign(c, { suf: true }));
            return head.concat(tailChunks);
        }
        return segmentStem(w);
    }

    function segmentStem(w) {
        let end = w.length;
        const tail = [];
        // 字尾 -ing：前面還要有母音才算字尾（sing、king 不算）。
        if (w.endsWith("ing") && w.length > 4 && hasVowel(w.slice(0, -3))) {
            tail.push(chunk("ing", "syl", "ɪŋ", "字尾 -ing 念 ɪŋ。"));
            end -= 3;
        }

        const s = w.slice(0, end);
        const out = [];
        let i = 0;
        const at = (text, j = i) => s.startsWith(text, j);
        const next = (n) => s[i + n];
        // r 組合後面不能接母音或 r，否則 r 屬於下一個音節（very、carry）。
        const rOk = (len) => !isV(s[i + len]) && s[i + len] !== "y" && s[i + len] !== "r";
        const push = (len, k, snd, why) => {
            out.push(chunk(s.slice(i, i + len), k, snd, why));
            i += len;
        };

        while (i < end) {
            const ch = s[i];
            const prev = s[i - 1];
            const left = end - i;

            // 開頭不念的字母
            if (i === 0 && (at("kn") || at("gn"))) {
                push(1, "e0", "", `開頭的 ${ch}n，${ch} 不念。`);
                continue;
            }
            if (i === 0 && at("wr")) {
                push(1, "e0", "", "開頭的 wr，w 不念。");
                continue;
            }
            if (i === 0 && /^(hour|honest|honor|heir)/.test(s)) {
                push(1, "e0", "", "這個字開頭的 h 不念。");
                continue;
            }
            if (i === 0 && at("rh")) {
                push(2, "c", "r", "開頭的 rh 念 r，h 不念。");
                continue;
            }
            if (i === 0 && at("who")) {
                push(2, "c", "h", "who 開頭的 wh 念 h。");
                continue;
            }

            // 自帶母音的字尾
            if (at("ssion")) {
                out.push(chunk("s", "e0", "", "-ssion 的第一個 s 不念。"));
                i += 1;
                push(4, "syl", "ʃən", "-ssion 念 ʃən（discussion、mission）。");
                continue;
            }
            if (at("tion")) {
                if (prev === "s") {
                    push(4, "syl", "tʃən", "s 後面的 -tion 念 tʃən（question）。");
                    continue;
                }
                push(4, "syl", "ʃən", "-tion 念 ʃən（ㄒㄜㄣ），是一個音節。");
                continue;
            }
            if (at("sion")) {
                const v = isV(prev);
                push(4, "syl", v ? "ʒən" : "ʃən", v ? "母音後面的 -sion 念 ʒən。" : "子音後面的 -sion 念 ʃən。");
                continue;
            }
            if (at("gion") || at("gious") || at("geous")) {
                const len = at("gion") ? 4 : 5;
                push(len, "syl", len === 4 ? "dʒən" : "dʒəs", `-${s.slice(i, i + len)} 念 ${len === 4 ? "dʒən" : "dʒəs"}（region、religious）。`);
                continue;
            }
            if (at("cian")) {
                push(4, "syl", "ʃən", "-cian 念 ʃən。");
                continue;
            }
            if (at("cious") || at("tious")) {
                push(5, "syl", "ʃəs", `-${s.slice(i, i + 5)} 念 ʃəs。`);
                continue;
            }
            if ((at("tial") || at("cial")) && left === 4) {
                push(4, "syl", "ʃəl", `字尾 -${s.slice(i, i + 4)} 念 ʃəl。`);
                continue;
            }
            if (at("ture")) {
                push(4, "syl", "tʃɚ", "-ture 念 tʃɚ（ㄑㄦ）。");
                continue;
            }
            if (i === 0 && at("sure")) {
                push(4, "syl", "ʃʊr", "sure 念 ʃʊr，s 念 ʃ。");
                continue;
            }
            if (at("sure") && i > 0 && isV(prev)) {
                push(4, "syl", "ʒɚ", "母音後面的 -sure 念 ʒɚ。");
                continue;
            }
            if (at("ous") && left === 3 && i > 0) {
                push(3, "syl", "əs", "字尾 -ous 念 əs，輕輕帶過。");
                continue;
            }
            if (at("le") && left === 2 && isC(prev) && i >= 2 && hasVowel(s.slice(0, i - 1))) {
                push(2, "syl", "əl", "子音後面的字尾 -le 念 əl，自己算一個音節。");
                continue;
            }

            if (at("iew")) {
                push(3, "v", "ju", "iew 念 一ㄨ（view、review）。");
                continue;
            }
            if (at("alf")) {
                push(2, "v", "æ", "alf 的 l 不念，a 念 æ（half、calf）。");
                continue;
            }
            if (at("eau")) {
                push(3, "v", "ju", "eau 念 一ㄨ（beautiful）。");
                continue;
            }
            // 母音＋gh
            if (at("eigh")) {
                push(4, "v", "e", "eigh 念 ㄟ，gh 不念。");
                continue;
            }
            if (at("igh")) {
                push(3, "v", "aɪ", "igh 念 ㄞ，gh 不念。");
                continue;
            }
            if (at("ough") && left === 4) {
                const thr = s.slice(0, i).endsWith("thr");
                const uf = !thr && "rtn".includes(prev);
                push(4, "v", thr ? "u" : uf ? "ʌf" : "o", thr ? "through 的 ough 念 u。" : uf ? "rough、tough、enough 的 ough 念 ʌf。" : "字尾的 ough 常念 ㄡ（though、dough）；through、enough 是例外。");
                continue;
            }
            if (at("augh") || at("ough")) {
                push(4, "v", "ɔ", `${s.slice(i, i + 4)} 常念 ɔ，gh 不念（例外很多：enough、through、though）。`);
                continue;
            }

            // 母音＋r
            if (at("ear") && rOk(3)) {
                const cons = isC(s[i + 3]) && i + 3 < end;
                push(3, "v", cons ? "ɝ" : "ɪr", cons ? "ear 後面還有子音時念 ɝ（learn、earth）。" : "ear 念 ɪr（hear、near）。");
                continue;
            }
            if (at("eer") && rOk(3)) {
                push(3, "v", "ɪr", "eer 念 ɪr。");
                continue;
            }
            if (at("air") && rOk(3)) {
                push(3, "v", "ɛr", "air 念 ɛr。");
                continue;
            }
            if (at("oar") && rOk(3)) {
                push(3, "v", "ɔr", "oar 念 ɔr（board、roar）。");
                continue;
            }
            if (at("oor") && rOk(3)) {
                push(3, "v", "ɔr", "oor 念 ɔr（door、floor）。");
                continue;
            }
            if (at("our") && rOk(3)) {
                if (isC(w[i + 3])) {
                    push(3, "v", "ɔr", "our 後面還有子音時多半念 ɔr（course、court、source）；journal 是例外。");
                } else {
                    push(3, "v", "aʊr", "字尾的 our 念 aʊr（hour、our）；four、your 是例外。");
                }
                continue;
            }
            if (left === 3 && /^(are|ire|ore|ere|ure)$/.test(s.slice(i))) {
                const map = { are: ["ɛr", "字尾 are 念 ɛr（care、share）。"], ire: ["aɪr", "字尾 ire 念 aɪr（fire、tire）。"], ore: ["ɔr", "字尾 ore 念 ɔr（more、store）。"], ere: ["ɪr", "字尾 ere 念 ɪr（here）。"], ure: ["rjl".includes(prev) ? "ʊr" : "jʊr", "字尾 ure 念 jʊr（cure、pure）。"] };
                const [snd, why] = map[s.slice(i)];
                push(3, "v", snd, why);
                continue;
            }
            if (at("ar") && rOk(2)) {
                if (prev === "w") {
                    push(2, "v", "ɔr", "w 後面的 ar 念 ɔr（war、warm）。");
                } else {
                    push(2, "r", "ɑr", "");
                }
                continue;
            }
            if (at("or") && rOk(2)) {
                if (prev === "w") {
                    push(2, "v", "ɝ", "w 後面的 or 念 ɝ（work、word、world）。");
                } else {
                    push(2, "r", "ɔr", "");
                }
                continue;
            }
            if ((at("er") || at("ir") || at("ur") || at("yr")) && rOk(2)) {
                push(2, "r", "ɝ", "");
                continue;
            }

            // 母音組合
            const two = s.slice(i, i + 2);
            const team = {
                ee: ["i", "ee 念長的 i（一——）。"],
                ea: ["i", "ea 多半念長的 i；head、bread 是例外，念 ɛ。"],
                ai: ["e", "ai 念 ㄟ。"],
                ay: ["e", "ay 念 ㄟ。"],
                oa: ["o", "oa 念 ㄡ。"],
                oi: ["ɔɪ", "oi 念 ㄛ一。"],
                oy: ["ɔɪ", "oy 念 ㄛ一。"],
                au: ["ɔ", "au 念 ɔ。"],

                ou: ["aʊ", "ou 多半念 ㄠ（out、house）；例外很多（you、could）。"],
                ui: ["u", "ui 念 ㄨ（fruit、juice）。"],
                eu: ["ju", "eu 念 一ㄨ。"],
                uy: ["aɪ", "uy 念 ㄞ。"]
            };
            if (two === "ou" && /^(ng|ble|ple)/.test(w.slice(i + 2))) {
                push(2, "v", "ʌ", "ou 在 ng、ble、ple 前面念 ʌ（young、double、couple）。");
                continue;
            }
            if (two === "ea" && /^(d($|y|s|er|ing|ed)|th($|s|er|y)|lth|lt|vy|ven|sure|nt|ther|lous|fe?r?$)/.test(w.slice(i + 2))) {
                push(2, "v", "ɛ", "ea 在 d、th、lth、v、sure 前面常念 ɛ（head、death、health、heavy、measure）。");
                continue;
            }
            if (two === "ui" && /^l/.test(w.slice(i + 2))) {
                push(2, "v", "ɪ", "uil 的 ui 念 ɪ（build、guilty）。");
                continue;
            }
            if (team[two]) {
                push(2, "v", team[two][0], team[two][1]);
                continue;
            }
            if (two === "aw" && !isV(s[i + 2])) {
                push(2, "v", "ɔ", "aw 念 ɔ。");
                continue;
            }
            if (two === "oo") {
                const k = s[i + 2] === "k" || /(^|[^a-z])(g|w|h|st)ood/.test(" " + w.slice(0, i + 3) + "d") && s[i + 2] === "d";
                push(2, "v", k ? "ʊ" : "u", k ? "ook 的 oo 念短的 ʊ（book、look）。" : "oo 多半念長的 u（food、moon）；book、good 念短的 ʊ。");
                continue;
            }
            if (two === "ow") {
                const ownO = s[i + 2] === "n" && (i === 0 || prev === "n" || prev === "h" || /^(gr|bl|thr|fl)$/.test(s.slice(Math.max(0, i - 3), i)));
                const out1 = !ownO && ("nlde".includes(s[i + 2] || "_") || HOW.has(w));
                push(2, "v", out1 ? "aʊ" : "o", out1 ? "ow 念 ㄠ（town、how）。" : "ow 在字尾常念 ㄡ（snow、window）；how、now 念 ㄠ。");
                continue;
            }
            if (two === "ew" || two === "ue") {
                const plain = "rlj".includes(prev) || (prev === "h" && s[i - 2] === "c");
                push(2, "v", plain ? "u" : "ju", plain ? `r、l、j 後面的 ${two} 念 u。` : `${two} 念 一ㄨ（new、few）。`);
                continue;
            }
            if (two === "ie") {
                const last = left === 2;
                const multi = last && hasVowel(s.slice(0, i));
                push(2, "v", multi ? "ɪ" : last ? "aɪ" : "i", multi ? "多音節字尾的 ie 念 ɪ（movie、cookie）。" : last ? "字尾 ie 念 ㄞ（pie、tie）。" : "ie 在字中間念長的 i（field、piece）。");
                continue;
            }
            if (two === "ei") {
                push(2, "v", prev === "c" ? "i" : "e", prev === "c" ? "c 後面的 ei 念長的 i（receive）。" : "ei 念 ㄟ。");
                continue;
            }
            if (two === "ey" && left === 2) {
                push(2, "ey", null, "");
                continue;
            }
            if (two === "oe" && left === 2) {
                push(2, "v", "o", "字尾 oe 念 ㄡ。");
                continue;
            }
            if (two === "ye" && left === 2 && i > 0) {
                push(2, "v", "aɪ", "字尾 ye 念 ㄞ。");
                continue;
            }
            if (at("alk")) {
                push(2, "v", "ɔ", "alk 的 al 念 ɔ，l 不念（talk、walk）。");
                continue;
            }

            // 子音組合
            if (at("tch")) {
                push(3, "c", "tʃ", "tch 念 tʃ，t 不另外念。");
                continue;
            }
            if (at("dge")) {
                push(3, "c", "dʒ", "dge 念 dʒ，e 不念。");
                continue;
            }
            if (at("sh")) {
                push(2, "c", "ʃ", "sh 兩個字母念一個音 ʃ。");
                continue;
            }
            if (at("ch")) {
                const k = prev === "s" || (i === 0 && s[i + 2] === "r") || /tech|mech|chem|archi|chor|chara|chao|psych|orch|stomach|^aches?$|headache|^echo/.test(w);
                push(2, "c", k ? "k" : "tʃ", k ? "sch、chr 的 ch 念 k（school、Christmas）。" : "ch 兩個字母念一個音 tʃ。");
                continue;
            }
            if (at("ph")) {
                push(2, "c", "f", "ph 念 f。");
                continue;
            }
            if (at("wh")) {
                push(2, "c", "w", "wh 念 w。");
                continue;
            }
            if (at("th")) {
                push(2, "th", null, "");
                continue;
            }
            if (at("ck")) {
                push(2, "c", "k", "ck 念一個 k。");
                continue;
            }
            if (at("ng") && !"eiy".includes(s[i + 2] || w[i + 2] || "_")) {
                const g = i + 2 < end && (isV(s[i + 2]) || s[i + 2] === "l" || s[i + 2] === "r") && !/^(er|ing)/.test(s.slice(i + 2));
                push(2, "c", g ? "ŋg" : "ŋ", g ? "ng 後面接母音時念 ŋg（English、finger）。" : "ng 念 ŋ（ㄥ 的尾音），不要再念 g。");
                continue;
            }
            if (at("nk")) {
                push(1, "c", "ŋ", "k 前面的 n 念 ŋ（think、bank）。");
                continue;
            }
            if (at("qu")) {
                push(2, "c", "kw", "qu 念 kw。");
                continue;
            }
            if (at("sc") && "eiy".includes(s[i + 2] || "_")) {
                push(2, "c", "s", "sc 後面接 e、i、y 念 s，c 不念（science、scene）。");
                continue;
            }
            if (at("gua") && i > 0) {
                push(2, "c", "gw", "gu 後面接 a 時，u 念 w（language）。");
                continue;
            }
            if (at("gu") && "eiy".includes(s[i + 2] || "_") && i + 2 < end) {
                push(2, "c", "g", "gu 後面接 e、i、y，u 不念（guess、guide）。");
                continue;
            }
            if (at("gh")) {
                if (i === 0) {
                    push(2, "c", "g", "開頭的 gh 念 g。");
                } else {
                    push(2, "e0", "", "gh 在這裡不念。");
                }
                continue;
            }
            if (at("mb") && left === 2) {
                out.push(chunk("m", "c", "m", ""));
                i += 1;
                push(1, "e0", "", "字尾 mb 的 b 不念。");
                continue;
            }
            if (at("gn") && left === 2) {
                push(1, "e0", "", "字尾 gn 的 g 不念。");
                continue;
            }
            if (i > 0 && (/^ci[aou]/.test(s.slice(i)) || /^ti[ao]/.test(s.slice(i)))) {
                push(2, "c", "ʃ", `${s.slice(i, i + 2)} 後面接母音時念 ʃ，i 不另外念（special、patient）。`);
                continue;
            }

            // 字尾不念的 e
            if (ch === "e" && left === 1 && i > 0 && !isV(prev) && hasVowel(s.slice(0, i))) {
                push(1, "e0", "", "字尾的 e 不念。");
                continue;
            }

            // 單一母音字母
            if (isV(ch)) {
                push(1, "x", null, "");
                continue;
            }
            if (ch === "y") {
                const cons = (i === 0 || isV(prev)) && isV(s[i + 1]);
                push(1, cons ? "c" : "x", cons ? "j" : null, cons ? "母音前面的 y 是子音，念 j（一）。" : "");
                continue;
            }

            // 雙子音念一次
            if (s[i + 1] === ch) {
                if (ch === "c" && "eiy".includes(s[i + 2] || "_")) {
                    push(2, "c", "ks", "cc 後面接 e、i 念 ks。");
                } else {
                    const snd = ch === "c" ? "k" : SINGLE[ch];
                    push(1, "c", snd, `兩個 ${ch} 只念一次 ${snd}，第二個不念。`);
                    out[out.length - 1].dbl = true;
                    push(1, "e0", "", `兩個 ${ch} 只念一次，這個不念。`);
                }
                continue;
            }

            // 單一子音
            if (ch === "c") {
                const soft = "eiy".includes(s[i + 1] || w[i + 1] || "_");
                push(1, "c", soft ? "s" : "k", soft ? "c 後面是 e、i、y 念 s。" : "c 後面不是 e、i、y 念 k。");
                continue;
            }
            if (ch === "g") {
                const soft = "eiy".includes(s[i + 1] || w[i + 1] || "_") && !G_HARD.test(w);
                push(1, "c", soft ? "dʒ" : "g", soft ? "g 後面是 e、i、y 常念 dʒ（有例外）。" : "");
                continue;
            }
            if (ch === "x") {
                if (i === 0) {
                    push(1, "c", "z", "開頭的 x 念 z。");
                } else if (i === 1 && prev === "e" && isV(s[i + 1])) {
                    push(1, "c", "gz", "ex 後面接母音時，x 念 gz（exam）。");
                } else {
                    push(1, "c", "ks", "x 一個字母念兩個音 ks。");
                }
                continue;
            }
            if (ch === "s") {
                push(1, "s", null, "");
                continue;
            }
            if (SINGLE[ch]) {
                push(1, "c", SINGLE[ch], ch === "j" ? "j 念 dʒ（ㄐ）。" : ch === "q" ? "q 念 k。" : "");
                continue;
            }
            push(1, "e0", "", "");
        }
        return out.concat(tail);
    }

    // ---------- 第二步：依上下文決定音、切音節、猜重音 ----------

    const isNucleusKind = (k) => k === "x" || k === "v" || k === "r" || k === "syl" || k === "ey";
    const firstSym = (snd) => (Core.tokenize(snd) || [])[0];
    const lastSym = (snd) => {
        const t = Core.tokenize(snd) || [];
        return t.length ? t[t.length - 1].t : "";
    };

    /** 把音拆成音標陣列（不含重音符號）。 */
    function syms(snd) {
        return (Core.tokenize(snd || "") || []).filter((t) => t.k === "sym").map((t) => t.t);
    }

    const hasVowelSym = (list) => list.some((t) => VOWEL_SYMS.has(t));

    function guessStress(w, chunks, allNuclei) {
        // 字尾音節（-ing、-ed、-es、-ment、-ly…）不念重，先拿掉再判斷。
        const isSuffix = (c) => c.suf || (c.k === "syl" && /^(ing|ed|es)$/.test(c.t));
        let nuclei = allNuclei;
        while (nuclei.length > 1 && isSuffix(chunks[nuclei[nuclei.length - 1]])) {
            nuclei = nuclei.slice(0, -1);
        }
        const n = nuclei.length;
        if (n <= 1) {
            return 0;
        }
        const suffix = w.match(/(ic|ics|ical|ity|ial|ian|ious|ience|ient)$/);
        if (suffix) {
            // 字尾 i 所在音節的前一個音節念重。
            const start = w.length - suffix[0].length;
            let pos = 0;
            const idx = nuclei.findIndex((ci) => {
                const at = chunks.slice(0, ci).reduce((sum, c) => sum + c.t.length, 0);
                pos = at;
                return at >= start;
            });
            if (idx > 0) {
                return idx - 1;
            }
            void pos;
        }
        const tionIdx = nuclei.findIndex((ci) => chunks[ci].k === "syl" && /^(tion|sion|cian|cious|tious|tial|cial)$/.test(chunks[ci].t));
        if (tionIdx > 0) {
            return tionIdx - 1;
        }
        const first = chunks[nuclei[0]];
        const lead = chunks.slice(0, nuclei[0]).map((c) => c.t).join("");
        const after = chunks[nuclei[0] + 1];
        const lastNuc = chunks[nuclei[n - 1]];
        if (first.k === "x") {
            const pre = lead + first.t;
            const doubled = after && after.dbl;
            const between = chunks.slice(nuclei[0] + 1, nuclei[1]).filter((c) => c.k !== "e0").map((c) => c.t).join("");
            const suffixLast = lastNuc.k === "syl" && /^(le|ing|ed|es|ture|ous)$/.test(lastNuc.t) || (lastNuc.t === "y" && n === 2);
            // a- 開頭：a＋一個子音、雙子音、或 gr／cr／pr… 再接母音（about、account、agree）
            const aStart = pre === "a" && nuclei[0] === 0 && !suffixLast && (doubled || (n === 2 && (between.length === 1 || /^(gr|cr|br|tr|dr|fl|pl|bl|cl|gl|str)$/.test(between))));
            const two = !doubled && ((["be", "de", "re", "pre"].includes(pre) && (n === 2 || pre !== "re")) || (pre === "to" && after && "dngm".includes(after.t[0])));
            const exV = pre === "e" && after && after.s === "gz";
            const longPre = n >= 3 && ["im", "dis", "mis", "un", "com"].includes(pre + (after ? after.t : ""));
            if (aStart || two || exV || longPre) {
                return 1;
            }
            // 兩個音節：第一個像字首（pro-、com-、in-…），第二個是長母音（a＿e、ee、oa…）時，重音在後面（provide、complete）。
            const PRE2 = ["pro", "com", "con", "sup", "sub", "ad", "ex", "in", "en", "em", "im", "dis", "mis", "un", "per", "ob"];
            const second = chunks[nuclei[1]];
            const rest = chunks.slice(nuclei[1] + 1);
            const restCore = rest.filter((c) => !c.suf && !(c.k === "s" && c === rest[rest.length - 1] && rest.length > 1) && !(c.k === "syl" && /^(ing|es)$/.test(c.t)));
            const endsE = restCore.length >= 2 && (restCore[restCore.length - 1].magicE || (restCore[restCore.length - 1].k === "e0" && restCore[restCore.length - 1].t === "e"));
            const longSecond = second.k === "v" ||
                (second.k === "x" && endsE && restCore.filter((c) => c.k !== "e0" && !c.magicE).length === 1) ||
                (second.k === "x" && second.t === "i" && /^gn/.test(rest.map((c) => c.t).join("")));
            if (n === 2 && longSecond && (PRE2.includes(pre + (after ? after.t : "")) || PRE2.includes(pre))) {
                return 1;
            }
        }
        let pick = n === 2 ? 0 : n - 3;
        // 字尾音節不念重，往前移。
        while (pick > 0 && ["ing", "ed", "es", "le", "ture", "ous", "ful", "ly"].includes(chunks[nuclei[pick]].t)) {
            pick -= 1;
        }
        return Math.max(0, pick);
    }

    const SHORT_SYMS = new Set(["æ", "ɛ", "ɪ", "ɑ", "ʌ", "ʊ", "ɔ"]);

    /**
     * 把音節切開：回傳每個字母塊屬於第幾個音節。
     * visual 是畫面用的課本切法：雙子音從中間切（hap·py），短母音後面的子音留在前一個音節（lem·on、chick·en）。
     */
    function syllabify(chunks, soundsOf, visual = false) {
        const nuclei = [];
        chunks.forEach((c, i) => {
            if (hasVowelSym(soundsOf(i))) {
                nuclei.push(i);
            }
        });
        const syl = chunks.map(() => 0);
        if (!nuclei.length) {
            return { nuclei, syl };
        }
        for (let n = 0; n < nuclei.length; n += 1) {
            const from = n === 0 ? 0 : nuclei[n];
            for (let i = from; i < chunks.length; i += 1) {
                syl[i] = n;
            }
            if (n === 0) {
                continue;
            }
            // 兩個母音中間的子音：最後能當開頭的子音群歸到下一個音節，其餘留在前一個。
            const between = [];
            for (let i = nuclei[n - 1] + 1; i < nuclei[n]; i += 1) {
                between.push(i);
            }
            const sounded = between.filter((i) => soundsOf(i).length);
            let take = 0;
            let sum = [];
            for (let j = sounded.length - 1; j >= 0; j -= 1) {
                const cand = soundsOf(sounded[j]).concat(sum);
                if (sum.length === 0 && cand.length === 1) {
                    take = 1;
                    sum = cand;
                    continue;
                }
                if (ONSETS.has(cand.join(""))) {
                    take += 1;
                    sum = cand;
                    continue;
                }
                break;
            }
            if (visual && sounded.length) {
                const prevSounds = soundsOf(nuclei[n - 1]);
                const short = SHORT_SYMS.has(prevSounds[prevSounds.length - 1]);
                const dbl = between.findIndex((i) => chunks[i].dbl);
                if (dbl >= 0) {
                    take = sounded.length - sounded.indexOf(between[dbl]) - 1;
                    // 雙子音：第一個留在前面，第二個（不念）開始下一個音節。
                    between.forEach((i) => {
                        syl[i] = i > between[dbl] ? n : n - 1;
                    });
                    continue;
                }
                if (short && take === sounded.length) {
                    take -= 1;
                }
            }
            // 從「第一個歸到下一個音節的有聲字母塊」開始屬於下一個音節；前面的（含不念的字母）留在前一個。
            const split = take ? sounded[sounded.length - take] : nuclei[n];
            between.forEach((i) => {
                syl[i] = i >= split ? n : n - 1;
            });
        }
        return { nuclei, syl };
    }

    /** 依上下文決定單一母音、r 組合、th、s、-ed 的音。 */
    function resolve(w, chunks) {
        const isConsChunk = (c) => c && (c.k === "c" || c.k === "th" || c.k === "s");
        const stemVowelGroups = chunks.filter((c) => isNucleusKind(c.k) && c.t !== "ing" && c.t !== "ed" && c.t !== "es").length;

        // th 與 s 先決定（不影響母音）。
        chunks.forEach((c, i) => {
            if (c.k === "th") {
                const nextC = chunks[i + 1];
                const voiced = (i === 0 && TH_VOICED.has(w)) || (nextC && nextC.k === "e0" && i + 2 === chunks.length) ||
                    (i > 0 && nextC && nextC.k === "r" && nextC.t === "er" && isNucleusKind(chunks[i - 1].k));
                c.k = "c";
                c.s = voiced ? "ð" : "θ";
                c.why = voiced ? "th 在這裡念 ð（舌頭伸出來、喉嚨震動）：the、this、mother 這類字。" : "th 念 θ（舌頭伸出來吹氣）。";
            }
        });

        // 母音塊的初步長短（重音還沒定之前，r 組合與單母音先記「候選」）。
        const nucleiIdx = chunks.map((c, i) => (isNucleusKind(c.k) || (c.k === "ed") ? i : -1)).filter((i) => i >= 0);

        // -ed：t、d 後面念 ɪd，無聲子音後面念 t，其他念 d。
        chunks.forEach((c, i) => {
            if (c.k === "ed") {
                const before = chunks.slice(0, i).filter((x) => x.s !== "" && x.k !== "e0").pop();
                const lastSound = before && before.k === "s" ? "s" : before && before.s ? lastSym(before.s) : "";
                if (lastSound === "t" || lastSound === "d") {
                    c.k = "syl";
                    c.s = "ɪd";
                    c.why = "t、d 後面的 -ed 念 ɪd，多一個音節。";
                } else {
                    c.k = "c";
                    c.s = VOICELESS.has(lastSound) ? "t" : "d";
                    c.why = VOICELESS.has(lastSound) ? "無聲子音後面的 -ed 念 t，不多一個音節。" : "-ed 念 d，不多一個音節。";
                }
            }
        });
        void nucleiIdx;

        const nuclei = chunks.map((c, i) => (isNucleusKind(c.k) ? i : -1)).filter((i) => i >= 0);
        const stress = guessStress(w, chunks, nuclei);
        const stressedChunk = nuclei[stress];

        nuclei.forEach((ci, n) => {
            const c = chunks[ci];
            const stressed = ci === stressedChunk || nuclei.length === 1;
            if (c.k === "ey") {
                c.s = nuclei.length === 1 ? "e" : "ɪ";
                c.why = nuclei.length === 1 ? "ey 念 ㄟ（they、grey）。" : "多音節字尾的 ey 念 ɪ（money、monkey）。";
                return;
            }
            if (c.k === "r") {
                if (stressed) {
                    c.why = c.s === "ɑr" ? "ar 念 ɑr（ㄚㄦ）。" : c.s === "ɔr" ? "or 念 ɔr（ㄛㄦ）。" : `${c.t} 在重音節念 ɝ（重重的ㄦ）；er、ir、ur 念法一樣。`;
                } else {
                    c.s = "ɚ";
                    c.why = `${c.t} 在輕音節念 ɚ（輕輕的ㄦ）。`;
                }
                return;
            }
            if (c.k !== "x") {
                return;
            }
            const L = c.letter || c.t;
            const after = chunks.slice(ci + 1);
            const nextNuc = nuclei[n + 1];
            const between = chunks.slice(ci + 1, nextNuc ?? chunks.length).filter((x) => x.k !== "e0");
            const prevC = chunks[ci - 1];
            const isLast = ci === chunks.length - 1 || after.every((x) => x.k === "e0" || (x.k === "s" && x === chunks[chunks.length - 1]));

            // 字尾 y（含 -ies、-ied 的 ie）
            if (L === "y" && (isLast || c.yEnd)) {
                const long = nuclei.length === 1 || stressed;
                c.s = long ? "aɪ" : "ɪ";
                c.why = nuclei.length === 1 ? "單音節字尾的 y 念 ㄞ（my、sky、flies）。" : long ? "重音節字尾的 y 念 ㄞ（reply、apply）。" : "多音節字尾不念重的 y 念 ɪ（happy、city、stories）。";
                return;
            }

            // 字尾的 e（the、be、he）：只有這一個母音時念長音。
            // magic e：母音＋一個子音＋不念的 e（cake、bike、home、cute）。
            const magic = after.length >= 2 && isConsChunk(after[0]) && after[0].t.length === 1 &&
                ((after[1].k === "e0" && after[1].t === "e" && (after.length === 2 || (after[2] && after[2].t === "s" && after.length === 3))) ||
                    (after[1].magicE && after.length === 2));
            const magicEd = !magic && stemVowelGroups === 1 && after.length === 2 && isConsChunk(after[0]) && after[0].t.length === 1 && after[0].s !== "ks" &&
                (after[1].t === "ed" || after[1].magicE);

            if (L === "a" && after[0] && after[0].t === "n" && after[1] && after[1].s === "dʒ") {
                c.s = "e";
                c.why = "ange 的 a 念 ㄟ（change、strange）。";
                return;
            }
            if (L === "o" && (/^ve$/.test(after.map((x) => x.t).join("")) || /^ther/.test(after.map((x) => x.t).join("")))) {
                c.s = "ʌ";
                c.why = "ove、other 的 o 常念 ʌ（love、mother、other）；stove、move 是例外。";
                return;
            }
            if ((magic || magicEd) && !stressed && nuclei.length > 1 && (L === "i" || L === "e" || (L === "a" && /^(g|c)$/.test(after[0].t)))) {
                c.s = "ɪ";
                c.why = `不念重的 ${L}＿e（service、office、active、message）念短的 ɪ。`;
                return;
            }
            if ((magic || magicEd) && L === "i" && after[0].t === "v" && !stressed) {
                c.s = "ɪ";
                c.why = "不念重的 -ive 念 ɪv（active）。";
                return;
            }
            if (magic || magicEd) {
                c.s = L === "u" && prevC && "rlj".includes(prevC.t.slice(-1)) ? "u" : LONG[L];
                c.why = `${L}＿e：${L} 後面隔一個子音再接 e，${L} 念字母本身的音 [${c.s}]（${LONG_NAME[L]}），字尾的 e 不念。`;
                return;
            }
            if (!stressed) {
                if (L === "o" && isLast) {
                    c.s = "o";
                    c.why = "字尾的 o 念 ㄡ。";
                } else if (L === "i" || L === "y") {
                    c.s = "ɪ";
                    c.why = `輕音節的 ${L} 念短的 ɪ。`;
                } else if (L === "e" && n === 0 && ["be", "de", "re", "pre", "e"].includes(chunks.slice(0, ci + 1).map((x) => x.t).join(""))) {
                    c.s = "ɪ";
                    c.why = "be-、de-、re- 這類字首的 e 念 ɪ。";
                } else {
                    c.s = "ə";
                    c.why = `輕音節的 ${L} 念輕輕的 ə（ㄜ），不要念清楚。`;
                }
                return;
            }

            // 重音節：看後面有沒有子音收尾。
            // -tion、-ture 這類字尾自帶開頭子音，也算在中間的子音裡。
            const sylOnset = nextNuc !== undefined && chunks[nextNuc].k === "syl" && !VOWEL_SYMS.has(syms(chunks[nextNuc].s)[0]);
            const count = between.length + (sylOnset ? 1 : 0);
            const one = count === 1 && (between.length === 0 || (between[0].t.length === 1 && !between[0].dbl && between[0].s !== "ks" && between[0].s !== "gz"));
            // s、x、ch、sh 後面的 -es（buses、boxes）不讓前面變開音節。
            const esNext = nextNuc !== undefined && chunks[nextNuc].t === "es" && !chunks[nextNuc].magicE;
            const open = !esNext && ((nextNuc !== undefined && (count === 0 || one)) || (nextNuc === undefined && between.length === 0));
            // 後面是 ia、io 這種兩個母音連著的音節時，前面是長音（media、radio）。
            const hiatus = nextNuc !== undefined && chunks[nextNuc].t === "i" && chunks[nextNuc + 1] && isNucleusKind(chunks[nextNuc + 1].k);
            const nextT = after.map((x) => x.t).join("");

            if (L === "a" && (/^(ll|l[^aeiouy])/.test(nextT) || /^l$/.test(nextT))) {
                c.s = "ɔ";
                c.why = "all、al＋子音的 a 念 ɔ（ball、small、salt）。";
                return;
            }
            if (L === "a" && prevC && /^(w|wh|qu)$/.test(prevC.t) && !open && !/^[gkx]/.test(nextT)) {
                c.s = "ɑ";
                c.why = "w、qu 後面的 a 常念 ɑ（want、wash、watch）。";
                return;
            }
            if (L === "i" && /^(nd|ld|gn)(s|ed|er|ing)?$/.test(nextT)) {
                c.s = "aɪ";
                c.why = "ind、ild 的 i 念 ㄞ（find、child）。";
                return;
            }
            if (L === "o" && /^(ld|lt)$/.test(nextT)) {
                c.s = "o";
                c.why = "old、olt 的 o 念 ㄡ（cold、bolt）。";
                return;
            }
            if (open && sylOnset && (L === "i" || L === "e") && between.length === 0) {
                c.s = SHORT[L];
                c.why = `-sion、-cious、-cial 前面的 ${L} 念短音 [${c.s}]（vision、delicious、special）。`;
                return;
            }
            if (open && L === "e" && nextNuc !== undefined && !hiatus) {
                c.s = "ɛ";
                c.why = "重音節的 e 後面只有一個子音、再接母音時，多半念短的 ɛ（seven、very、never）；少數念 i（even）。";
                return;
            }
            if (open) {
                c.s = L === "u" && prevC && /[rlj]$/.test(prevC.t) ? "u" : LONG[L];
                c.why = nextNuc === undefined
                    ? `字尾的 ${L} 後面沒有子音，念字母本身的音 [${c.s}]（go、he、hi）。`
                    : `重音節的 ${L} 後面只有一個子音、再接母音（開音節），規則是念字母本身的音 [${c.s}]；例外不少（river、seven）。`;
                return;
            }
            if (L === "o" && /^(ng|ff|ss|st|th|gs?$|ft)/.test(nextT)) {
                c.s = "ɔ";
                c.why = "o 在 ng、ff、ss、st、g 前面常念 ɔ（long、dog、off）。";
                return;
            }
            if (L === "u" && prevC && /^[pbf]$/.test(prevC.t) && /^(ll|sh)/.test(nextT)) {
                c.s = "ʊ";
                c.why = "pull、full、push 這類字的 u 念短的 ʊ。";
                return;
            }
            c.s = SHORT[L];
            c.why = `${L} 後面有子音收尾（閉音節），念短音 [${c.s}]。`;
        });

        // s：開頭念 s；字尾看前一個音有沒有聲帶震動；夾在母音中間念 z。
        chunks.forEach((c, i) => {
            if (c.k !== "s") {
                return;
            }
            c.k = "c";
            const before = chunks.slice(0, i).filter((x) => x.s).pop();
            const prevChunk = chunks[i - 1];
            const after = chunks.slice(i + 1).filter((x) => x.k !== "e0");
            const isEnd = i === chunks.length - 1;
            void after;
            if (i === 0 || !before) {
                c.s = "s";
                c.why = "";
                return;
            }
            const lastSound = lastSym(before.s);
            if (isEnd) {
                const vowelBefore = VOWEL_SYMS.has(lastSound) || lastSound === "r";
                let z;
                if (S_AS_Z.has(w)) {
                    z = true;
                } else if (VOICELESS.has(lastSound)) {
                    z = false;
                } else if (vowelBefore) {
                    z = !(prevChunk && prevChunk.k === "x") || (nuclei.length > 1 && !/us$/.test(w));
                } else {
                    z = true;
                }
                if (prevChunk && prevChunk.k === "e0" && chunks[i - 1].t === "e" && i === chunks.length - 1) {
                    const b2 = chunks.slice(0, i - 1).filter((x) => x.s).pop();
                    z = b2 ? !VOICELESS.has(lastSym(b2.s)) : z;
                }
                c.s = z ? "z" : "s";
                c.why = z ? "字尾的 s 前面是有聲的音，念 z（dogs、days、is）。" : "字尾的 s 前面是無聲的音，念 s（cats、books）。";
                return;
            }
            const nextChunk = chunks[i + 1];
            const prevOpen = prevChunk && (prevChunk.k === "x" || (prevChunk.k === "v" && !/[ɝɚr]$/.test(prevChunk.s)));
            const nextVowel = nextChunk && (nextChunk.k === "e0" || (isNucleusKind(nextChunk.k) && VOWEL_SYMS.has(syms(nextChunk.s)[0] || "ə")));
            const betweenV = prevOpen && nextVowel && !(nextChunk.t === "es" && !nextChunk.magicE);
            if (betweenV && !(nextChunk.k === "e0" && /^(a|ou)$/.test(prevChunk.t))) {
                c.s = "z";
                c.why = "兩個母音中間的 s 常念 z（music、nose、easy）。";
            } else {
                c.s = "s";
                c.why = "";
            }
        });
        return { stress: nuclei.indexOf(stressedChunk) };
    }

    // ---------- 正確 KK 對回字母塊 ----------

    /** 編輯距離對齊：把正確 KK 的每個音標分給字母塊。 */
    function alignReal(chunks, realKK) {
        const guess = [];
        chunks.forEach((c, ci) => syms(c.s).forEach((t) => guess.push({ t, ci })));
        const real = syms(realKK);
        const n = guess.length;
        const m = real.length;
        const cost = (a, b) => (a === b ? 0 : VOWEL_SYMS.has(a) === VOWEL_SYMS.has(b) ? 1 : 2.5);
        const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
        for (let i = 1; i <= n; i += 1) {
            for (let j = 1; j <= m; j += 1) {
                d[i][j] = Math.min(d[i - 1][j - 1] + cost(guess[i - 1].t, real[j - 1]), d[i - 1][j] + 1, d[i][j - 1] + 1);
            }
        }
        const ops = [];
        let i = n;
        let j = m;
        while (i > 0 || j > 0) {
            if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + cost(guess[i - 1].t, real[j - 1])) {
                ops.push(["sub", i - 1, j - 1]);
                i -= 1;
                j -= 1;
            } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
                ops.push(["del", i - 1, -1]);
                i -= 1;
            } else {
                ops.push(["ins", -1, j - 1]);
                j -= 1;
            }
        }
        ops.reverse();
        const realOf = chunks.map(() => []);
        let lastChunk = -1;
        ops.forEach((op, k) => {
            if (op[0] === "sub") {
                realOf[guess[op[1]].ci].push(real[op[2]]);
                lastChunk = guess[op[1]].ci;
            } else if (op[0] === "del") {
                lastChunk = guess[op[1]].ci;
            } else {
                // 多出來的音：先找前後兩個有音字母塊之間不念的字母（recipe 的 e），沒有就給前一塊。
                const nextOp = ops.slice(k + 1).find((o) => o[0] !== "ins");
                const nextChunk = nextOp ? guess[nextOp[1]].ci : chunks.length;
                const vowel = VOWEL_SYMS.has(real[op[2]]);
                let target = -1;
                for (let c = lastChunk + 1; c < nextChunk; c += 1) {
                    if (chunks[c].k === "e0" && (!vowel || /[aeiouy]/.test(chunks[c].t))) {
                        target = c;
                        break;
                    }
                }
                if (target < 0) {
                    target = lastChunk >= 0 ? lastChunk : Math.min(nextChunk, chunks.length - 1);
                }
                realOf[target].push(real[op[2]]);
            }
        });
        return realOf.map((list) => list.join(""));
    }

    /** 從 KK 字串讀出重音在第幾個母音（0 起算）。 */
    function stressFromKK(kk) {
        const tokens = Core.tokenize(kk) || [];
        let vowels = 0;
        let primary = -1;
        const secondary = [];
        let pending = null;
        tokens.forEach((t) => {
            if (t.k === "stress") {
                pending = t.t;
                return;
            }
            if (VOWEL_SYMS.has(t.t)) {
                if (pending === "ˋ") {
                    primary = vowels;
                } else if (pending === "ˏ") {
                    secondary.push(vowels);
                }
                pending = null;
                vowels += 1;
            }
        });
        return { primary, secondary, vowels };
    }

    /** 依音節組成 KK 字串，重音符號放在重音節開頭。 */
    function buildKK(chunks, sounds, syl, stressSyl, secondary = []) {
        let out = "";
        let current = -1;
        chunks.forEach((c, i) => {
            const snd = sounds[i];
            if (!snd) {
                return;
            }
            if (syl[i] !== current) {
                current = syl[i];
                if (current === stressSyl && countSyl(syl, sounds) > 1) {
                    out += "ˋ";
                } else if (secondary.includes(current)) {
                    out += "ˏ";
                }
            }
            out += snd;
        });
        return out;
    }

    function countSyl(syl, sounds) {
        return new Set(syl.filter((_, i) => hasVowelSym(syms(sounds[i])))).size;
    }

    const stripStress = (kk) => kk.replace(/[ˋˏ]/g, "");

    /**
     * 拆解一個單字。回傳 null 表示不是英文字母組成。
     * 結果：{ word, chunks: [{t, k, s, guess, why, syl, exception}], syllables: [{chunks, stress}], kk, guessKK,
     *         known（字典有）, ruleOk（規則念對）, letters, sounds, homograph }
     */
    function analyze(input) {
        const word = String(input || "").trim().toLowerCase().replace(/[’']/g, "");
        if (!/^[a-z]{1,24}$/.test(word)) {
            return null;
        }
        const chunks = segment(word);
        const { stress } = resolve(word, chunks);
        chunks.forEach((c) => {
            c.s = c.s || "";
            c.guess = c.s;
        });
        const guessSounds = chunks.map((c) => c.s);
        const g = syllabify(chunks, (i) => syms(guessSounds[i]));
        const guessStressSyl = stress >= 0 && g.nuclei.length ? g.syl[chunks.findIndex((c, i) => g.nuclei.includes(i) && g.nuclei.indexOf(i) === stress)] : 0;
        const guessKK = buildKK(chunks, guessSounds, g.syl, guessStressSyl);

        const found = lookup(word);
        const realKK = found ? found.kk : "";
        let sounds = guessSounds;
        let syl = syllabify(chunks, (i) => syms(guessSounds[i]), true).syl;
        let stressSyl = guessStressSyl;
        let secondary = [];
        if (realKK) {
            sounds = alignReal(chunks, realKK);
            const r = syllabify(chunks, (i) => syms(sounds[i]), true);
            syl = r.syl;
            const st = stressFromKK(realKK);
            // 第 k 個母音音標所在的音節
            const sylOfVowel = [];
            chunks.forEach((c, i) => syms(sounds[i]).forEach((t) => {
                if (VOWEL_SYMS.has(t)) {
                    sylOfVowel.push(syl[i]);
                }
            }));
            stressSyl = st.primary >= 0 ? sylOfVowel[st.primary] : (r.nuclei.length > 1 ? -1 : 0);
            secondary = st.secondary.map((k) => sylOfVowel[k]);
            chunks.forEach((c, i) => {
                c.s = sounds[i];
                c.exception = c.s !== c.guess;
            });
        }
        const sylCount = Math.max(1, new Set(syl.filter((_, i) => hasVowelSym(syms(sounds[i])))).size);
        const syllables = [];
        chunks.forEach((c, i) => {
            c.syl = syl[i];
            const last = syllables[syllables.length - 1];
            if (last && last.index === syl[i]) {
                last.chunks.push(i);
            } else {
                syllables.push({ index: syl[i], chunks: [i] });
            }
        });
        syllables.forEach((s) => {
            s.stress = sylCount === 1 ? "only" : s.index === stressSyl ? "primary" : secondary.includes(s.index) ? "secondary" : "weak";
            s.kk = s.chunks.map((i) => chunks[i].s).join("");
        });
        const symbols = syms(chunks.map((c) => c.s).join(""));
        return {
            word,
            chunks,
            syllables,
            kk: realKK || guessKK,
            guessKK,
            known: Boolean(realKK),
            from: found ? found.from : "",
            ruleOk: realKK ? stripStress(realKK) === stripStress(guessKK) : null,
            letters: word.length,
            sounds: symbols.length,
            sylCount,
            homograph: HOMOGRAPHS[word] || null
        };
    }

    const WORD_LIST = [...DICT.keys()].sort();

    // ---------- 出題：看字選 KK 的干擾選項 ----------

    // 容易念錯成的音：母音長短互換、相近子音。
    const CONFUSE = {
        æ: ["e", "ɑ", "ɛ"], e: ["æ", "ɛ"], ɛ: ["i", "ɪ", "æ"], i: ["ɛ", "ɪ"], ɪ: ["aɪ", "i"], aɪ: ["ɪ", "i"],
        ɑ: ["o", "ʌ", "ɔ"], o: ["ɑ", "aʊ", "ʌ"], ʌ: ["ɑ", "o", "u"], u: ["ʊ", "o", "ʌ"], ʊ: ["u", "ʌ"], aʊ: ["o", "u", "ʌ"],
        ɔɪ: ["o", "aɪ"], ɔ: ["aʊ", "o", "ɑ"], ə: ["e", "æ", "o"], ɝ: ["ɑr", "ɛr", "ɪr"], ɚ: ["ɑr", "ɔr"],
        θ: ["t", "s"], ð: ["d", "z"], ʃ: ["s", "tʃ"], tʃ: ["k", "ʃ"], ŋ: ["n", "ŋg"], s: ["z", "k"], z: ["s"],
        dʒ: ["g"], k: ["s", "tʃ"], g: ["dʒ"]
    };

    /**
     * 產生「看起來合理但念錯」的 KK，依優先順序：照規則念（不規則字最容易犯）、不念的字母念出來、
     * 母音長短念錯或重音放錯、子音念錯。
     */
    function kkVariants(word, kk, random = Math.random) {
        const a = analyze(word);
        const plain = stripStress(kk);
        const seen = new Set([kk]);
        const take = (list) => Core.shuffle(list, random).filter((v) => {
            if (!v || seen.has(v) || !Core.tokenize(v)) {
                return false;
            }
            seen.add(v);
            return true;
        });
        const differs = (v) => stripStress(v) !== plain;

        const rule = a && differs(a.guessKK) ? [a.guessKK] : [];
        const silent = [];
        if (a) {
            a.chunks.forEach((c, i) => {
                const doubled = i > 0 && a.chunks[i - 1].t === c.t;
                if (!c.s && /^[a-z]$/.test(c.t) && SINGLE[c.t] && c.t !== "e" && !doubled) {
                    silent.push(a.chunks.map((x, j) => (j === i ? SINGLE[c.t] : x.s)).join(""));
                }
            });
        }
        const vowel = [];
        const cons = [];
        const tokens = Core.tokenize(kk) || [];
        tokens.forEach((t, i) => {
            if (t.k !== "sym") {
                return;
            }
            (CONFUSE[t.t] || []).forEach((rep) => {
                const parts = tokens.map((x) => x.t);
                parts[i] = rep;
                (VOWEL_SYMS.has(t.t) ? vowel : cons).push(parts.join(""));
            });
        });
        // 重音放錯：把重音符號移到別的音節前面。
        const stress = [];
        const units = (Core.tokenize(plain) || []).map((t) => t.t);
        const vowelsAt = units.map((t, i) => (VOWEL_SYMS.has(t) ? i : -1)).filter((i) => i >= 0);
        if (vowelsAt.length > 1) {
            const primary = stressFromKK(kk).primary;
            vowelsAt.forEach((vi, k) => {
                if (k === primary) {
                    return;
                }
                // 母音前面最多帶一個子音當開頭。
                const at = vi > 0 && !VOWEL_SYMS.has(units[vi - 1]) && (k === 0 || vi - 1 > vowelsAt[k - 1]) ? vi - 1 : vi;
                stress.push(units.slice(0, k === 0 ? 0 : at).join("") + "ˋ" + units.slice(k === 0 ? 0 : at).join(""));
            });
        }
        return [...take(rule), ...take(silent), ...take(vowel.concat(stress)), ...take(cons)];
    }

    /** 看字選 KK：正解＋兩個干擾選項，打散。 */
    function kkChoices(word, kk, random = Math.random) {
        const wrong = kkVariants(word, kk, random).slice(0, 2);
        return Core.shuffle([kk, ...wrong], random);
    }

    /** 一課的測驗：6 題，看字選念法與聽音選字交錯。 */
    function lessonQuiz(lesson, random = Math.random) {
        const words = Core.shuffle(lesson.words, random).slice(0, 6);
        return words.map(([w, kk], i) => {
            if (i % 2 === 0) {
                return { type: "read", word: w, kk, options: kkChoices(w.toLowerCase(), kk, random) };
            }
            const others = Core.shuffle(lesson.words.filter((x) => x[0] !== w), random).slice(0, 2);
            return { type: "listen", word: w, kk, options: Core.shuffle([[w, kk], ...others], random) };
        });
    }

    return { analyze, segment, lookup, kkVariants, kkChoices, lessonQuiz, DICT, WORD_LIST, HOMOGRAPHS, syms };
});
