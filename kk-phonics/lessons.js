/*
 * KK 音標教室課程與常見不規則字：照規則排的 16 課，以及 150 個照規則一定念錯、要直接記的常用字。
 * 例字的 KK 都和 CMU 發音字典核對過（tests/measure-accuracy.cjs --check），課程例字也都照該課規則念得對。
 * Node 測試與瀏覽器共用；畫面在 app.js。
 *
 * 課程欄位：
 *   id／title   編號與標題
 *   goal        一句話說這課學什麼
 *   rules       規則說明（每條一句）
 *   focus       這課的重點音標（連到音標表）
 *   words       例字 [英文, KK]，也是測驗題庫
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.KKLessons = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const LESSONS = [
        {
            id: "short-a", title: "短母音 a", goal: "a 夾在子音中間，念 cat 的 æ。",
            rules: ["一個母音字母夾在子音中間（子音＋母音＋子音），念短音。", "短的 a 念 æ：嘴巴張大、嘴角往兩邊拉，介於 ㄝ 和 ㄚ 之間。"],
            focus: ["æ"],
            words: [["cat", "kæt"], ["bag", "bæg"], ["map", "mæp"], ["hat", "hæt"], ["man", "mæn"], ["jam", "dʒæm"], ["fan", "fæn"], ["cap", "kæp"], ["ran", "ræn"], ["dad", "dæd"], ["bad", "bæd"], ["sad", "sæd"]]
        },
        {
            id: "short-ei", title: "短母音 e、i", goal: "e 念 ɛ（bed），i 念 ɪ（sit）。",
            rules: ["一樣是子音＋母音＋子音，念短音。", "短的 e 念 ɛ，像「ㄝ」。", "短的 i 念 ɪ，比「一」短、放鬆，不要念成長的 i。"],
            focus: ["ɛ", "ɪ"],
            words: [["bed", "bɛd"], ["red", "rɛd"], ["ten", "tɛn"], ["pen", "pɛn"], ["leg", "lɛg"], ["net", "nɛt"], ["sit", "sɪt"], ["pig", "pɪg"], ["big", "bɪg"], ["win", "wɪn"], ["lip", "lɪp"], ["hit", "hɪt"]]
        },
        {
            id: "short-ou", title: "短母音 o、u", goal: "o 念 ɑ（hot），u 念 ʌ（cup）。",
            rules: ["短的 o 念 ɑ：嘴巴張最大的「ㄚ」。在 g、ng、ff、ss 前面常念 ɔ（dog、long）。", "短的 u 念 ʌ：短促的「ㄚ」，嘴巴比 ɑ 小。"],
            focus: ["ɑ", "ʌ"],
            words: [["hot", "hɑt"], ["top", "tɑp"], ["box", "bɑks"], ["pot", "pɑt"], ["dot", "dɑt"], ["job", "dʒɑb"], ["cup", "kʌp"], ["bus", "bʌs"], ["sun", "sʌn"], ["run", "rʌn"], ["mud", "mʌd"], ["nut", "nʌt"]]
        },
        {
            id: "digraph", title: "兩個字母念一個音", goal: "sh、ch、th、ck、ng 各念一個音。",
            rules: ["sh 念 ʃ（she）、ch 念 tʃ（chip）、ck 念 k（duck）。", "th 念 θ（舌頭伸出來吹氣，thin）；the、this 這類常用字念 ð（喉嚨震動）。", "ng 念 ŋ（ㄥ 的尾音），後面不要再念 g。"],
            focus: ["ʃ", "tʃ", "θ", "ŋ"],
            words: [["ship", "ʃɪp"], ["shop", "ʃɑp"], ["fish", "fɪʃ"], ["chip", "tʃɪp"], ["chin", "tʃɪn"], ["much", "mʌtʃ"], ["thin", "θɪn"], ["bath", "bæθ"], ["duck", "dʌk"], ["back", "bæk"], ["sing", "sɪŋ"], ["ring", "rɪŋ"]]
        },
        {
            id: "blend", title: "子音連在一起", goal: "st、bl、tr、nd 這類連在一起的子音，每個都要念到。",
            rules: ["兩三個子音連在一起時，每個子音都念，但中間不要加「ㄜ」：stop 不是「ㄙㄜ ㄊㄚ ㄆ」。", "k 前面的 n 念 ŋ（think、bank）。"],
            focus: ["s", "t", "ŋ"],
            words: [["stop", "stɑp"], ["flag", "flæg"], ["drum", "drʌm"], ["frog", "frɔg"], ["step", "stɛp"], ["crab", "kræb"], ["best", "bɛst"], ["hand", "hænd"], ["milk", "mɪlk"], ["think", "θɪŋk"], ["bank", "bæŋk"], ["jump", "dʒʌmp"]]
        },
        {
            id: "magic-ai", title: "字尾不念的 e：a＿e、i＿e", goal: "母音＋一個子音＋e，母音念字母本身的音，e 不念。",
            rules: ["a＿e 的 a 念 [e]（ㄟ）：cake、name。", "i＿e 的 i 念 [aɪ]（ㄞ）：bike、time。", "字尾的 e 自己不念，它的工作是讓前面的母音念長音。比比看 cap／cape、kit／kite。"],
            focus: ["e", "aɪ"],
            words: [["cake", "kek"], ["name", "nem"], ["gate", "get"], ["game", "gem"], ["cape", "kep"], ["bike", "baɪk"], ["time", "taɪm"], ["nine", "naɪn"], ["ride", "raɪd"], ["kite", "kaɪt"], ["five", "faɪv"], ["line", "laɪn"]]
        },
        {
            id: "magic-oue", title: "字尾不念的 e：o＿e、u＿e", goal: "o＿e 念 [o]，u＿e 念 [ju] 或 [u]。",
            rules: ["o＿e 的 o 念 [o]（ㄡ）：home、rope。", "u＿e 的 u 念 [ju]（一ㄨ）：cute；在 r、l、j 後面只念 [u]：rule、June。", "e＿e 比較少見，e 念 [i]：these。"],
            focus: ["o", "u"],
            words: [["home", "hom"], ["rope", "rop"], ["bone", "bon"], ["nose", "noz"], ["hole", "hol"], ["note", "not"], ["cute", "kjut"], ["tube", "tjub"], ["mule", "mjul"], ["rule", "rul"], ["June", "dʒun"], ["these", "ðiz"]]
        },
        {
            id: "soft-cg", title: "c 和 g 的兩種念法", goal: "c、g 後面是 e、i、y 時，念 s、dʒ。",
            rules: ["c 後面是 e、i、y 念 s（face、ice），其他念 k（cat、cup）。", "g 後面是 e、i、y 常念 dʒ（page、gym），其他念 g（go）；get、give、girl 是例外。"],
            focus: ["s", "dʒ"],
            words: [["face", "fes"], ["nice", "naɪs"], ["rice", "raɪs"], ["ice", "aɪs"], ["race", "res"], ["cent", "sɛnt"], ["page", "pedʒ"], ["cage", "kedʒ"], ["huge", "hjudʒ"], ["gem", "dʒɛm"], ["gym", "dʒɪm"], ["age", "edʒ"]]
        },
        {
            id: "team1", title: "母音組合：ee、ea、ai、ay、oa", goal: "兩個母音字母在一起，多半念第一個字母本身的音。",
            rules: ["ee、ea 念 [i]（長的「一」）：see、eat。", "ai、ay 念 [e]（ㄟ）：rain、day。ay 多在字尾。", "oa 念 [o]（ㄡ）：boat。"],
            focus: ["i", "e", "o"],
            words: [["see", "si"], ["tree", "tri"], ["feet", "fit"], ["eat", "it"], ["sea", "si"], ["meat", "mit"], ["rain", "ren"], ["wait", "wet"], ["day", "de"], ["play", "ple"], ["boat", "bot"], ["road", "rod"]]
        },
        {
            id: "team2", title: "母音組合：oo、ou、ow、oi、oy、aw", goal: "這些組合念成新的音，要一組一組記。",
            rules: ["oo 多半念長的 [u]（food）；ook 念短的 [ʊ]（book）。", "ou、ow 念 [aʊ]（ㄠ）：out、cow；ow 在字尾常念 [o]：snow。", "oi、oy 念 [ɔɪ]（ㄛ一）：coin、boy。au、aw 念 [ɔ]：saw。"],
            focus: ["u", "ʊ", "aʊ", "ɔɪ", "ɔ"],
            words: [["moon", "mun"], ["food", "fud"], ["book", "bʊk"], ["look", "lʊk"], ["out", "aʊt"], ["loud", "laʊd"], ["cow", "kaʊ"], ["snow", "sno"], ["coin", "kɔɪn"], ["boy", "bɔɪ"], ["saw", "sɔ"], ["draw", "drɔ"]]
        },
        {
            id: "r-vowel", title: "母音＋r", goal: "母音後面接 r，兩個合成一個新的音。",
            rules: ["ar 念 [ɑr]（car），or 念 [ɔr]（for）。", "er、ir、ur 三種拼法都念 [ɝ]（重重的ㄦ）：her、bird、turn；在不念重的音節念 [ɚ]（teacher）。", "air 念 [ɛr]，ear 念 [ɪr]（near）。"],
            focus: ["ɑr", "ɔr", "ɝ", "ɛr", "ɪr"],
            words: [["car", "kɑr"], ["star", "stɑr"], ["park", "pɑrk"], ["for", "fɔr"], ["corn", "kɔrn"], ["fork", "fɔrk"], ["her", "hɝ"], ["bird", "bɝd"], ["turn", "tɝn"], ["hurt", "hɝt"], ["hair", "hɛr"], ["near", "nɪr"]]
        },
        {
            id: "silent", title: "不念的字母", goal: "kn、wr、mb、igh 裡有字母不念。",
            rules: ["開頭的 kn 念 n（knee），wr 念 r（write）。", "字尾的 mb 只念 m（lamb）。", "igh 念 [aɪ]，gh 不念（light、night）。ph 念 f（phone）。"],
            focus: ["n", "r", "aɪ", "f"],
            words: [["knee", "ni"], ["know", "no"], ["knife", "naɪf"], ["write", "raɪt"], ["wrap", "ræp"], ["lamb", "læm"], ["light", "laɪt"], ["night", "naɪt"], ["high", "haɪ"], ["right", "raɪt"], ["phone", "fon"], ["photo", "ˋfoto"]]
        },
        {
            id: "two-syl", title: "兩個音節怎麼切", goal: "先找母音切音節，再看每個音節是長音還是短音。",
            rules: ["兩個子音夾在母音中間，從中間切：rab·bit、pic·nic，前面的母音念短音。", "只有一個子音時，常從它前面切：pa·per、mu·sic，前面的母音念字母本身的音（例外不少：river、seven）。", "兩個音節的字，重音多半在第一個音節。"],
            focus: ["æ", "e", "u"],
            words: [["rabbit", "ˋræbɪt"], ["picnic", "ˋpɪknɪk"], ["napkin", "ˋnæpkɪn"], ["muffin", "ˋmʌfɪn"], ["cactus", "ˋkæktəs"], ["paper", "ˋpepɚ"], ["tiger", "ˋtaɪgɚ"], ["music", "ˋmjuzɪk"], ["open", "ˋopən"], ["baby", "ˋbebɪ"], ["robot", "ˋrobət"], ["human", "ˋhjumən"]]
        },
        {
            id: "schwa", title: "重音在後面、輕輕的 ə", goal: "a-、be-、re-、to- 開頭的字重音常在後面，不念重的母音變成 ə。",
            rules: ["不念重的音節，母音常變成輕輕的 [ə]（ㄜ）：about 的 a、today 的 o。", "a-、be-、re-、to- 開頭的兩音節字，重音多半在後面：about、begin、return、today。", "be-、re- 不念重時念 [bɪ]、[rɪ]。"],
            focus: ["ə"],
            words: [["about", "əˋbaʊt"], ["ago", "əˋgo"], ["alone", "əˋlon"], ["away", "əˋwe"], ["today", "təˋde"], ["begin", "bɪˋgɪn"], ["before", "bɪˋfɔr"], ["return", "rɪˋtɝn"], ["sofa", "ˋsofə"], ["lemon", "ˋlɛmən"], ["problem", "ˋprɑbləm"], ["second", "ˋsɛkənd"]]
        },
        {
            id: "endings", title: "字尾 -s、-ed、-ing", goal: "字尾的 s 和 ed 有三種念法，看前面是什麼音。",
            rules: ["-s：前面是無聲的音（p、t、k、f）念 [s]（cats），有聲的音念 [z]（dogs），s、x、ch、sh 後面的 -es 念 [ɪz]（boxes）。", "-ed：t、d 後面念 [ɪd]（wanted），無聲的音後面念 [t]（jumped），其他念 [d]（played）。", "-ing 念 [ɪŋ]。字尾的 e 會先拿掉（make → making），短母音後面的子音會重複（stop → stopped）。"],
            focus: ["s", "z", "t", "d", "ŋ"],
            words: [["cats", "kæts"], ["dogs", "dɔgz"], ["boxes", "ˋbɑksɪz"], ["buses", "ˋbʌsɪz"], ["jumped", "dʒʌmpt"], ["played", "pled"], ["wanted", "ˋwɑntɪd"], ["hoped", "hopt"], ["stopped", "stɑpt"], ["playing", "ˋpleɪŋ"], ["making", "ˋmekɪŋ"], ["sitting", "ˋsɪtɪŋ"]]
        },
        {
            id: "suffix", title: "長字尾 -tion、-ture、-le、-ous", goal: "這些字尾有固定念法，看到就整組念。",
            rules: ["-tion 念 [ʃən]（nation），前面的音節念重。", "-ture 念 [tʃɚ]（picture）。", "子音後面的 -le 念 [əl]（table、apple）。-ous 念 [əs]（famous）。"],
            focus: ["ʃ", "tʃ", "ə"],
            words: [["nation", "ˋneʃən"], ["station", "ˋsteʃən"], ["action", "ˋækʃən"], ["picture", "ˋpɪktʃɚ"], ["nature", "ˋnetʃɚ"], ["future", "ˋfjutʃɚ"], ["table", "ˋtebəl"], ["little", "ˋlɪtəl"], ["apple", "ˋæpəl"], ["purple", "ˋpɝpəl"], ["famous", "ˋfeməs"], ["nervous", "ˋnɝvəs"]]
        }
    ];

    // 常見不規則字：常用字前 10000 名裡，照拼字規則一定念錯的字，依常用程度排序，每 15 個一組。
    // 每一行是一組（15 個）。
    const SIGHT_GROUPS = [
        [["the", "ðə"], ["of", "ʌv"], ["to", "tu"], ["you", "ju"], ["are", "ɑr"], ["from", "frʌm"], ["your", "jʊr"], ["have", "hæv"], ["one", "wʌn"], ["do", "du"], ["their", "ðɛr"], ["any", "ˋɛnɪ"], ["there", "ðɛr"], ["only", "ˋonlɪ"], ["business", "ˋbɪznɪs"]],
        [["who", "hu"], ["been", "bɪn"], ["would", "wʊd"], ["were", "wɝ"], ["some", "sʌm"], ["people", "ˋpipəl"], ["into", "ˋɪntu"], ["two", "tu"], ["most", "most"], ["should", "ʃʊd"], ["post", "post"], ["city", "ˋsɪtɪ"], ["where", "wɛr"], ["company", "ˋkʌmpənɪ"], ["group", "grup"]],
        [["many", "ˋmɛnɪ"], ["said", "sɛd"], ["does", "dʌz"], ["could", "kʊd"], ["great", "gret"], ["hotel", "hoˋtɛl"], ["travel", "ˋtrævəl"], ["area", "ˋɛrɪə"], ["family", "ˋfæməlɪ"], ["even", "ˋivən"], ["women", "ˋwɪmɪn"], ["both", "boθ"], ["water", "ˋwɔtɚ"], ["another", "əˋnʌðɚ"], ["money", "ˋmʌnɪ"]],
        [["every", "ˋɛvrɪ"], ["country", "ˋkʌntrɪ"], ["visit", "ˋvɪzɪt"], ["value", "ˋvælju"], ["science", "ˋsaɪəns"], ["english", "ˋɪŋglɪʃ"], ["library", "ˋlaɪˏbrɛrɪ"], ["model", "ˋmɑdəl"], ["movie", "ˋmuvɪ"], ["july", "dʒuˋlaɪ"], ["friend", "frɛnd"], ["come", "kʌm"], ["study", "ˋstʌdɪ"], ["again", "əˋgɛn"], ["topic", "ˋtɑpɪk"]],
        [["against", "əˋgɛnst"], ["give", "gɪv"], ["key", "ki"], ["body", "ˋbɑdɪ"], ["something", "ˋsʌmθɪŋ"], ["four", "fɔr"], ["given", "ˋgɪvən"], ["month", "mʌnθ"], ["become", "bɪˋkʌm"], ["put", "pʊt"], ["color", "ˋkʌlɚ"], ["once", "wʌns"], ["living", "ˋlɪvɪŋ"], ["says", "sɛz"], ["done", "dʌn"]],
        [["island", "ˋaɪlənd"], ["front", "frʌnt"], ["either", "ˋiðɚ"], ["europe", "ˋjʊrəp"], ["cover", "ˋkʌvɚ"], ["usually", "ˋjuʒʊəlɪ"], ["often", "ˋɔfən"], ["heart", "hɑrt"], ["knowledge", "ˋnɑlɪdʒ"], ["camera", "ˋkæmərə"], ["manager", "ˋmænɪdʒɚ"], ["none", "nʌn"], ["enough", "əˋnʌf"], ["among", "əˋmʌŋ"], ["monday", "ˋmʌnde"]],
        [["copy", "ˋkɑpɪ"], ["although", "ɔlˋðo"], ["river", "ˋrɪvɚ"], ["someone", "ˋsʌmˏwʌn"], ["anything", "ˋɛnɪˏθɪŋ"], ["anyone", "ˋɛnɪˏwʌn"], ["nothing", "ˋnʌθɪŋ"], ["woman", "ˋwʊmən"], ["move", "muv"], ["machine", "məˋʃin"], ["christmas", "ˋkrɪsməs"], ["wednesday", "ˋwɛnzde"], ["almost", "ˋɔlˏmost"], ["idea", "aɪˋdiə"], ["answer", "ˋænsɚ"]],
        [["police", "pəˋlis"], ["animal", "ˋænəməl"], ["probably", "ˋprɑbəblɪ"], ["blood", "blʌd"], ["beautiful", "ˋbjutəfəl"], ["son", "sʌn"], ["eye", "aɪ"], ["character", "ˋkærɪktɚ"], ["pretty", "ˋprɪtɪ"], ["debt", "dɛt"], ["break", "brek"], ["father", "ˋfɑðɚ"], ["restaurant", "ˋrɛstərənt"], ["poor", "pʊr"], ["sometimes", "ˋsʌmˏtaɪmz"]],
        [["interesting", "ˋɪntərɪstɪŋ"], ["diet", "ˋdaɪət"], ["whose", "huz"], ["listen", "ˋlɪsən"], ["coffee", "ˋkɔfɪ"], ["minute", "ˋmɪnɪt"], ["foot", "fʊt"], ["orange", "ˋɔrɪndʒ"], ["guitar", "gɪˋtɑr"], ["touch", "tʌtʃ"], ["breakfast", "ˋbrɛkfəst"], ["gone", "gɔn"], ["iron", "ˋaɪɚn"], ["bear", "bɛr"], ["ocean", "ˋoʃən"]],
        [["height", "haɪt"], ["toward", "tɔrd"], ["won", "wʌn"], ["wear", "wɛr"], ["clothes", "kloz"], ["lose", "luz"], ["chocolate", "ˋtʃɑkəlɪt"], ["sugar", "ˋʃʊgɚ"], ["doubt", "daʊt"], ["comfortable", "ˋkʌmfɚtəbəl"], ["piano", "piˋæno"], ["journey", "ˋdʒɝnɪ"], ["castle", "ˋkæsəl"], ["busy", "ˋbɪzɪ"], ["garage", "gəˋrɑʒ"]]
    ];
    const SIGHT = SIGHT_GROUPS.flat();

    return { LESSONS, SIGHT, SIGHT_GROUPS };
});
