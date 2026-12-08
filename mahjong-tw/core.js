/*
 * 台灣麻將教學的純規則引擎：牌的表示、胡牌拆解、聽牌、台數計算、付錢與選牌自動判斷。
 * 牌用字串代號：數牌 m1～m9（萬）、p1～p9（筒）、s1～s9（條）；字牌與花牌直接用中文字。
 * Node 測試與瀏覽器共用，不碰 DOM。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.MahjongTwCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const SUITS = { m: "萬", p: "筒", s: "條" };
    const NUMERALS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    const WINDS = ["東", "南", "西", "北"];
    const DRAGONS = ["中", "發", "白"];
    const HONORS = [...WINDS, ...DRAGONS];
    const FLOWERS = ["春", "夏", "秋", "冬", "梅", "蘭", "竹", "菊"];
    const FLOWER_SETS = [["春", "夏", "秋", "冬"], ["梅", "蘭", "竹", "菊"]];
    // 正花：東位是春、梅，南位是夏、蘭，依此類推
    const SEAT_FLOWERS = { 東: ["春", "梅"], 南: ["夏", "蘭"], 西: ["秋", "竹"], 北: ["冬", "菊"] };
    const ALL_TILES = [
        ...["m", "p", "s"].flatMap((suit) => NUMERALS.slice(1).map((_, index) => `${suit}${index + 1}`)),
        ...HONORS
    ];
    const TILE_INDEX = new Map(ALL_TILES.map((tile, index) => [tile, index]));

    function isSuited(tile) {
        return /^[mps][1-9]$/.test(tile);
    }

    function isHonor(tile) {
        return HONORS.includes(tile);
    }

    function isFlower(tile) {
        return FLOWERS.includes(tile);
    }

    function tileName(tile) {
        if (isSuited(tile)) return `${NUMERALS[Number(tile[1])]}${SUITS[tile[0]]}`;
        return tile;
    }

    // "123m55p東東中" → ["m1","m2","m3","p5","p5","東","東","中"]；空白會被略過
    function parseTiles(text) {
        const tiles = [];
        let digits = [];
        for (const char of String(text).replace(/\s+/g, "")) {
            if (/[1-9]/.test(char)) {
                digits.push(char);
            } else if (SUITS[char]) {
                if (!digits.length) throw new Error(`「${char}」前面要有數字`);
                digits.forEach((digit) => tiles.push(`${char}${digit}`));
                digits = [];
            } else if (HONORS.includes(char) || FLOWERS.includes(char)) {
                if (digits.length) throw new Error(`數字 ${digits.join("")} 後面少了花色`);
                tiles.push(char);
            } else {
                throw new Error(`看不懂的牌：${char}`);
            }
        }
        if (digits.length) throw new Error(`數字 ${digits.join("")} 後面少了花色`);
        return tiles;
    }

    function sortTiles(tiles) {
        const order = (tile) => (TILE_INDEX.has(tile) ? TILE_INDEX.get(tile) : 100 + FLOWERS.indexOf(tile));
        return tiles.slice().sort((a, b) => order(a) - order(b));
    }

    function toCounts(tiles) {
        const counts = Array(ALL_TILES.length).fill(0);
        for (const tile of tiles) {
            if (!TILE_INDEX.has(tile)) throw new Error(`不能拿來胡牌的牌：${tile}`);
            counts[TILE_INDEX.get(tile)] += 1;
        }
        return counts;
    }

    // 數牌同花色才能組順子；index % 9 <= 6 代表後面還有兩張同花色
    function canChowFrom(index) {
        return index < 27 && index % 9 <= 6;
    }

    // 把 counts 全部拆成刻子或順子；all 為 true 時回傳所有拆法，否則只回傳第一種（找不到回傳 null）
    function splitMelds(counts, all) {
        const first = counts.findIndex((count) => count > 0);
        if (first === -1) return all ? [[]] : [];
        const found = [];
        const tryWith = (meld, indexes) => {
            indexes.forEach((index) => { counts[index] -= 1; });
            const rest = splitMelds(counts, all);
            indexes.forEach((index) => { counts[index] += 1; });
            if (!rest) return false;
            if (all) rest.forEach((melds) => found.push([meld, ...melds]));
            else found.push([meld, ...rest]);
            return !all;
        };
        if (counts[first] >= 3 && tryWith({ type: "pung", tiles: Array(3).fill(ALL_TILES[first]) }, [first, first, first])) return found[0];
        if (canChowFrom(first) && counts[first + 1] > 0 && counts[first + 2] > 0
            && tryWith({ type: "chow", tiles: [ALL_TILES[first], ALL_TILES[first + 1], ALL_TILES[first + 2]] }, [first, first + 1, first + 2])) return found[0];
        if (all) return found.length ? found : null;
        return null;
    }

    function validHandTiles(tiles) {
        return tiles.every((tile) => TILE_INDEX.has(tile)) && toCounts(tiles).every((count) => count <= 4);
    }

    // 拆成「n 組面子＋1 對眼」，回傳 { pair, melds } 或 null
    function decompose(tiles) {
        if (tiles.length % 3 !== 2 || !validHandTiles(tiles)) return null;
        const counts = toCounts(tiles);
        for (let index = 0; index < counts.length; index += 1) {
            if (counts[index] < 2) continue;
            counts[index] -= 2;
            const melds = splitMelds(counts, false);
            counts[index] += 2;
            if (melds) return { pair: ALL_TILES[index], melds };
        }
        return null;
    }

    // 所有不同的拆法（例如 111222333 萬可以拆成三副刻子或三副順子）
    function allDecompositions(tiles) {
        if (tiles.length % 3 !== 2 || !validHandTiles(tiles)) return [];
        const counts = toCounts(tiles);
        const result = [];
        for (let index = 0; index < counts.length; index += 1) {
            if (counts[index] < 2) continue;
            counts[index] -= 2;
            const options = splitMelds(counts, true) || [];
            counts[index] += 2;
            options.forEach((melds) => result.push({ pair: ALL_TILES[index], melds }));
        }
        return result;
    }

    function isWinning(tiles) {
        return decompose(tiles) !== null;
    }

    // 手上 3n+1 張，回傳所有能胡的牌（同一種牌最多 4 張，已經用完的不算）
    function waits(tiles) {
        if (tiles.length % 3 !== 1 || !validHandTiles(tiles)) return [];
        const counts = toCounts(tiles);
        return ALL_TILES.filter((tile, index) => counts[index] < 4 && isWinning([...tiles, tile]));
    }

    const RULE_GROUPS = ["基本", "風牌與三元牌", "花牌", "牌型", "特殊時機"];

    // 預設台數取台灣常見版本；預設 0 台的是部分家規才算的項目。excludes 只用來說明
    const RULES = [
        { id: "dealer", name: "莊家", tai: 1, group: "基本", desc: "莊家胡牌，或莊家放槍、閒家自摸時莊家要付，都多算這 1 台。" },
        { id: "streak", name: "連莊", tai: 2, group: "基本", unit: "每連一次", desc: "連 1 拉 1 算 2 台、連 2 拉 2 算 4 台，跟莊家台一樣只對莊家計。家規只算「連莊」不算「拉莊」的，改成 1。" },
        { id: "zimo", name: "自摸", tai: 1, group: "基本", desc: "最後一張是自己摸到的。三家都要付。" },
        { id: "menqing", name: "門清", tai: 1, group: "基本", desc: "整局沒有吃、碰、明槓，胡別人打的牌。暗槓不影響門清。" },
        { id: "menqingZimo", name: "門清自摸", tai: 3, group: "基本", desc: "門清又自摸，合起來算 3 台。", excludes: ["門清", "自摸"] },
        { id: "dudiao", name: "獨聽", tai: 1, group: "基本", desc: "只聽一張牌：邊張（12 聽 3）、中洞（13 聽 2）、單吊（只剩一張等眼）。雙碰不算。" },
        { id: "pinghu", name: "平胡", tai: 2, group: "基本", desc: "五副都是順子、沒有字牌也沒有花、聽兩面、胡別人打的牌。條件很多，少一項就不算。" },
        { id: "quanqiuren", name: "全求人", tai: 2, group: "基本", desc: "五副全部吃、碰、明槓，手上只剩一張單吊，胡別人打的牌。", excludes: ["獨聽"] },
        { id: "banqiuren", name: "半求人", tai: 1, group: "基本", desc: "跟全求人一樣只剩一張單吊，但最後是自己摸到。有些家規不算，或不另計自摸。", excludes: ["獨聽"] },
        { id: "roundWind", name: "圈風", tai: 1, group: "風牌與三元牌", desc: "有一副跟這一圈同方向的風牌刻子（東風圈的東）。" },
        { id: "seatWind", name: "門風", tai: 1, group: "風牌與三元牌", desc: "有一副跟自己座位同方向的風牌刻子。圈風和門風剛好同一張時算 2 台。" },
        { id: "dragon", name: "三元牌", tai: 1, group: "風牌與三元牌", unit: "每副", desc: "中、發、白的刻子或槓子，每副 1 台。" },
        { id: "xiaosanyuan", name: "小三元", tai: 4, group: "風牌與三元牌", desc: "中發白兩副刻子，第三種做眼。", excludes: ["三元牌"] },
        { id: "dasanyuan", name: "大三元", tai: 8, group: "風牌與三元牌", desc: "中發白三副都是刻子。", excludes: ["三元牌"] },
        { id: "xiaosixi", name: "小四喜", tai: 8, group: "風牌與三元牌", desc: "東南西北其中三種是刻子，第四種做眼。", excludes: ["圈風", "門風"] },
        { id: "dasixi", name: "大四喜", tai: 16, group: "風牌與三元牌", desc: "東南西北四種都是刻子。", excludes: ["圈風", "門風"] },
        { id: "seatFlower", name: "正花", tai: 1, group: "花牌", unit: "每張", desc: "跟自己座位對應的花：東位春梅、南位夏蘭、西位秋竹、北位冬菊。" },
        { id: "flowerSet", name: "花槓", tai: 2, group: "花牌", unit: "每組", desc: "春夏秋冬或梅蘭竹菊一整組四張。", excludes: ["這一組的正花"] },
        { id: "wuhua", name: "無花", tai: 0, group: "花牌", desc: "整副牌一張花都沒有。部分家規才算，預設不算。" },
        { id: "qiqiangyi", name: "七搶一", tai: 8, group: "花牌", desc: "自己有七張花，別人摸到第八張時搶過來直接胡，由被搶的人付。", excludes: ["牌型與時機"] },
        { id: "baxian", name: "八仙過海", tai: 8, group: "花牌", desc: "八張花全在自己手上，直接胡，視同自摸。", excludes: ["正花", "花槓", "牌型與時機"] },
        { id: "pengpeng", name: "碰碰胡", tai: 4, group: "牌型", desc: "五副都是刻子或槓子（可以碰）。" },
        { id: "an3", name: "三暗刻", tai: 2, group: "牌型", desc: "有三副自己摸齊的刻子（暗槓也算）。胡別人打的牌湊成的那副不算暗刻。" },
        { id: "an4", name: "四暗刻", tai: 5, group: "牌型", desc: "有四副暗刻。", excludes: ["三暗刻"] },
        { id: "an5", name: "五暗刻", tai: 8, group: "牌型", desc: "五副都是暗刻，只有自摸才做得到。", excludes: ["三暗刻", "四暗刻"] },
        { id: "hunyise", name: "混一色", tai: 4, group: "牌型", desc: "只有一種數牌（萬、筒、條其中一種）加上字牌。" },
        { id: "qingyise", name: "清一色", tai: 8, group: "牌型", desc: "整副只有一種數牌，沒有字牌。", excludes: ["混一色"] },
        { id: "ziyise", name: "字一色", tai: 16, group: "牌型", desc: "整副都是字牌。", excludes: ["碰碰胡", "混一色"] },
        { id: "wuziwuhua", name: "無字無花", tai: 0, group: "牌型", desc: "整副沒有字牌也沒有花。部分家規才算，預設不算。", excludes: ["無花"] },
        { id: "gangshang", name: "槓上開花", tai: 1, group: "特殊時機", desc: "槓牌後從牌尾補的那張剛好自摸。另計自摸。" },
        { id: "haidi", name: "海底撈月", tai: 1, group: "特殊時機", desc: "摸最後一張牌自摸。另計自摸。" },
        { id: "hedi", name: "河底撈魚", tai: 1, group: "特殊時機", desc: "胡最後一張被打出來的牌。" },
        { id: "qianggang", name: "搶槓", tai: 1, group: "特殊時機", desc: "別人碰過再加槓時，那張剛好是你要的，搶來胡。" },
        { id: "tianhu", name: "天胡", tai: 24, group: "特殊時機", desc: "莊家開局補完花就胡了。", excludes: ["門清", "自摸", "獨聽"] },
        { id: "dihu", name: "地胡", tai: 16, group: "特殊時機", desc: "閒家第一次摸牌就自摸，之前沒人吃碰槓。", excludes: ["門清", "自摸", "獨聽"] },
        { id: "renhu", name: "人胡", tai: 8, group: "特殊時機", desc: "閒家還沒摸第一張牌，就胡別人第一輪打出的牌。", excludes: ["門清", "獨聽"] },
        { id: "tianting", name: "天聽", tai: 0, group: "特殊時機", desc: "莊家打出第一張牌時就聽牌並宣告，之後胡牌。部分家規才算，預設不算。" },
        { id: "diting", name: "地聽", tai: 0, group: "特殊時機", desc: "閒家第一輪打牌時就聽牌並宣告，之後胡牌。部分家規才算，預設不算。" }
    ];
    const RULE_MAP = new Map(RULES.map((rule) => [rule.id, rule]));
    const DEFAULT_TAI = Object.fromEntries(RULES.map((rule) => [rule.id, rule.tai]));
    const DEFAULT_MONEY = { base: 100, perTai: 20 };

    // 規則開關：台數以外、各地做法不同的地方
    const OPTIONS = [
        { id: "dealerOnSelfDraw", name: "閒家自摸時，莊家多付莊家台", value: true, desc: "關掉的話，只有莊家胡或莊家放槍才算莊家台。" },
        { id: "banqiurenZimo", name: "半求人另計自摸", value: true, desc: "關掉的話，半求人已包含自摸，不再另加自摸台。" },
        { id: "pinghuFlowers", name: "平胡可以有花", value: false, desc: "打開的話，有花也能算平胡。" },
        { id: "pinghuZimo", name: "平胡可以自摸", value: false, desc: "打開的話，自摸也能算平胡。" },
        { id: "drawKeepsDealer", name: "流局時莊家連莊", value: true, desc: "記分板用。關掉的話，流局就換下一家當莊。" }
    ];
    const DEFAULT_OPTIONS = Object.fromEntries(OPTIONS.map((option) => [option.id, option.value]));

    // 只接受已知項目、0～99 的整數，其他一律用預設值
    function normalizeTai(saved) {
        const table = { ...DEFAULT_TAI };
        if (saved && typeof saved === "object") {
            for (const id of Object.keys(DEFAULT_TAI)) {
                const value = Number(saved[id]);
                if (saved[id] !== null && saved[id] !== "" && Number.isInteger(value) && value >= 0 && value <= 99) table[id] = value;
            }
        }
        return table;
    }

    function normalizeOptions(saved) {
        const options = { ...DEFAULT_OPTIONS };
        if (saved && typeof saved === "object") {
            for (const id of Object.keys(DEFAULT_OPTIONS)) {
                if (typeof saved[id] === "boolean") options[id] = saved[id];
            }
        }
        return options;
    }

    function normalizeMoney(saved) {
        const money = { ...DEFAULT_MONEY };
        if (saved && typeof saved === "object") {
            for (const key of ["base", "perTai"]) {
                const value = Number(saved[key]);
                if (saved[key] !== null && saved[key] !== "" && Number.isFinite(value) && value >= 0 && value <= 1000000) money[key] = value;
            }
        }
        return money;
    }

    function defaultInput() {
        return {
            winnerIsDealer: false,
            streak: 0,
            winType: "discard",
            discarderIsDealer: false,
            roundWind: "東",
            seatWind: "南",
            exposure: "closed",
            wait: "two",
            pinghu: false,
            windPungs: [],
            dragonPungs: [],
            pair: "",
            suit: "mixed",
            pengpeng: false,
            concealedPungs: 0,
            flowers: [],
            qiqiangyi: false,
            gangshang: false,
            haidi: false,
            hedi: false,
            qianggang: false,
            tianhu: false,
            dihu: false,
            renhu: false,
            tianting: false,
            diting: false
        };
    }

    // 「有 A 就不另計 B」的項目會放進 skipped，畫面上列在「沒有另外算」
    function calculate(rawInput, taiTable, rawOptions) {
        const input = { ...defaultInput(), ...rawInput };
        const tai = normalizeTai(taiTable);
        const options = normalizeOptions(rawOptions);
        const items = [];
        const skipped = [];
        const warnings = [];
        const self = input.winType === "self";
        const flowers = FLOWERS.filter((flower) => input.flowers.includes(flower));
        const windPungs = WINDS.filter((wind) => input.windPungs.includes(wind));
        const dragonPungs = DRAGONS.filter((dragon) => input.dragonPungs.includes(dragon));
        const honorPungs = windPungs.length + dragonPungs.length;

        function add(id, count = 1, extra = {}) {
            const rule = RULE_MAP.get(id);
            items.push({ id, name: extra.name || rule.name, tai: tai[id] * count, count, dealer: Boolean(extra.dealer), note: extra.note || "" });
        }

        // 只有在台數大於 0 時才值得說明「為什麼沒算」
        function skip(id, reason, name) {
            if (tai[id] > 0) skipped.push({ id, name: name || RULE_MAP.get(id).name, reason });
        }

        // 莊家台只在莊家有關時出現：莊家胡、莊家放槍，或閒家自摸（莊家也要付，可由家規關掉）
        if (input.winnerIsDealer || (!self && input.discarderIsDealer) || (self && options.dealerOnSelfDraw)) {
            const note = input.winnerIsDealer ? "你是莊家" : "只有莊家付錢時才加";
            add("dealer", 1, { dealer: true, note });
            const streak = Math.max(0, Math.min(20, Math.floor(Number(input.streak) || 0)));
            if (streak > 0) add("streak", streak, { dealer: true, name: `連${streak}拉${streak}`, note });
        }

        const flowerWin = input.qiqiangyi ? "qiqiangyi" : (flowers.length === 8 ? "baxian" : "");
        if (flowerWin) {
            add(flowerWin);
            warnings.push("花胡直接成立，手牌的牌型、自摸、門清等都不另計。");
            return finish(items, skipped, warnings, flowerWin);
        }

        // 時機類的條件不符就提醒並略過
        const timingNeeds = [
            ["gangshang", self, "槓上開花一定是自摸"],
            ["haidi", self, "海底撈月一定是自摸"],
            ["hedi", !self, "河底撈魚是胡別人打的牌，不能選自摸"],
            ["qianggang", !self, "搶槓是胡別人加槓的牌，不能選自摸"],
            ["tianhu", input.winnerIsDealer && self, "天胡只有莊家、而且是自摸"],
            ["dihu", !input.winnerIsDealer && self, "地胡只有閒家、而且是自摸"],
            ["renhu", !input.winnerIsDealer && !self, "人胡只有閒家、而且是胡別人打的牌"],
            ["tianting", input.winnerIsDealer, "天聽只有莊家才有"],
            ["diting", !input.winnerIsDealer, "地聽只有閒家才有"]
        ];
        const timing = {};
        for (const [id, ok, message] of timingNeeds) {
            if (!input[id] || tai[id] === 0) continue;
            if (ok) timing[id] = true;
            else warnings.push(`${message}，所以不算「${RULE_MAP.get(id).name}」。`);
        }
        const heavenly = timing.tianhu || timing.dihu;
        const closed = input.exposure === "closed";
        const allOpen = input.exposure === "allOpen";

        if (heavenly) {
            const name = RULE_MAP.get(timing.tianhu ? "tianhu" : "dihu").name;
            skip(closed ? "menqingZimo" : "zimo", `已含在${name}`);
            if (input.wait === "single") skip("dudiao", `已含在${name}`);
        } else if (closed && self && tai.menqingZimo > 0) {
            add("menqingZimo");
            skip("menqing", "已含在門清自摸");
            skip("zimo", "已含在門清自摸");
        } else {
            if (self) {
                if (allOpen && !options.banqiurenZimo) skip("zimo", "家規：半求人不另計自摸");
                else add("zimo");
            }
            if (closed && timing.renhu) skip("menqing", "已含在人胡");
            else if (closed) add("menqing");
        }
        if (allOpen) {
            add(self ? "banqiuren" : "quanqiuren");
            skip("dudiao", `${self ? "半求人" : "全求人"}本來就是單吊`);
        } else if (input.wait === "single" && !heavenly) {
            if (timing.renhu) skip("dudiao", "已含在人胡");
            else add("dudiao");
        }

        if (input.pinghu) {
            const reasons = [];
            if (self && !options.pinghuZimo) reasons.push("自摸");
            if (input.wait === "single") reasons.push("獨聽");
            if (allOpen) reasons.push("單吊");
            if (flowers.length && !options.pinghuFlowers) reasons.push("有花");
            if (input.suit === "hun" || input.suit === "zi" || honorPungs || isHonor(input.pair)) reasons.push("有字牌");
            if (input.pengpeng || input.concealedPungs > 0) reasons.push("有刻子");
            if (reasons.length) warnings.push(`平胡不能${reasons.join("、")}，這手不算平胡。`);
            else add("pinghu");
        }

        // 四喜、三元先判斷大牌，成立就不另計單副
        const windPair = WINDS.includes(input.pair);
        const sixi = windPungs.length === 4 ? "dasixi" : (windPungs.length === 3 && windPair ? "xiaosixi" : "");
        if (sixi) {
            add(sixi);
            if (windPungs.includes(input.roundWind)) skip("roundWind", `已含在${RULE_MAP.get(sixi).name}`);
            if (windPungs.includes(input.seatWind)) skip("seatWind", `已含在${RULE_MAP.get(sixi).name}`);
        } else {
            for (const wind of windPungs) {
                if (wind === input.roundWind) add("roundWind", 1, { name: `圈風（${wind}）` });
                if (wind === input.seatWind) add("seatWind", 1, { name: `門風（${wind}）` });
            }
        }
        const dragonPair = DRAGONS.includes(input.pair);
        const sanyuan = dragonPungs.length === 3 ? "dasanyuan" : (dragonPungs.length === 2 && dragonPair ? "xiaosanyuan" : "");
        if (sanyuan) {
            add(sanyuan);
            skip("dragon", `已含在${RULE_MAP.get(sanyuan).name}`);
        } else if (dragonPungs.length) {
            add("dragon", dragonPungs.length, { name: `三元牌（${dragonPungs.join("、")}）` });
        }

        for (const set of FLOWER_SETS) {
            const held = set.filter((flower) => flowers.includes(flower));
            const seat = held.filter((flower) => (SEAT_FLOWERS[input.seatWind] || []).includes(flower));
            if (held.length === 4) {
                add("flowerSet", 1, { name: `花槓（${set.join("")}）` });
                if (seat.length) skip("seatFlower", "已含在花槓", `正花（${seat.join("、")}）`);
            } else if (seat.length) {
                add("seatFlower", seat.length, { name: `正花（${seat.join("、")}）` });
            }
        }
        const noHonors = (input.suit === "mixed" || input.suit === "qing") && !honorPungs && !isHonor(input.pair);
        if (!flowers.length) {
            if (noHonors && tai.wuziwuhua > 0) {
                add("wuziwuhua");
                skip("wuhua", "已含在無字無花");
            } else {
                add("wuhua");
            }
        }

        // 字一色本來就是五副刻子，碰碰胡自動不另計
        if (input.suit === "zi") {
            add("ziyise");
            skip("pengpeng", "已含在字一色");
        } else {
            if (input.suit === "qing") add("qingyise");
            if (input.suit === "hun") add("hunyise");
            if (input.pengpeng) add("pengpeng");
        }
        const concealed = Math.max(0, Math.min(5, Math.floor(Number(input.concealedPungs) || 0)));
        if (concealed >= 3) add(`an${concealed}`);

        for (const id of ["gangshang", "haidi", "hedi", "qianggang", "tianhu", "dihu", "renhu", "tianting", "diting"]) {
            if (timing[id]) add(id);
        }

        checkConsistency(input, { honorPungs, concealed, allOpen, closed, self }, warnings);
        return finish(items, skipped, warnings, "");
    }

    // 前後矛盾的選法：照算，但提醒使用者檢查
    function checkConsistency(input, facts, warnings) {
        const honorPair = isHonor(input.pair);
        if (facts.honorPungs > 5) warnings.push("字牌刻子最多五副，請檢查選的字牌。");
        if (input.suit === "zi") {
            if (facts.honorPungs < 5) warnings.push(`字一色要五副都是字牌刻子，目前只選了 ${facts.honorPungs} 副。`);
            if (!honorPair) warnings.push("字一色的眼也要是字牌，請在「眼」選一種字牌。");
        }
        if (input.suit === "qing" && (facts.honorPungs || honorPair)) warnings.push("清一色不能有字牌；有字牌的話應該是混一色。");
        if (input.suit === "hun" && !facts.honorPungs && !honorPair) warnings.push("混一色要有字牌（刻子或眼），目前沒有選字牌。");
        if (facts.concealed === 5) {
            if (!facts.self) warnings.push("五暗刻只有自摸才做得到：胡別人打的那張湊成的刻子不算暗刻。");
            if (!input.pengpeng && input.suit !== "zi") warnings.push("五副都是暗刻一定是碰碰胡，記得勾碰碰胡。");
            if (!facts.closed) warnings.push("五暗刻不會有吃碰，應該是門清。");
        }
        if (facts.concealed > 0 && facts.allOpen) warnings.push("全部吃碰的牌不會有暗刻，請檢查暗刻數。");
        if (input.pengpeng && facts.concealed < 5 && facts.closed && facts.self) warnings.push("門清又碰碰胡又自摸，五副應該都是暗刻，記得把暗刻數設成 5。");
    }

    function finish(items, skipped, warnings, flowerWin) {
        const kept = items.filter((item) => item.tai > 0);
        const baseTotal = kept.filter((item) => !item.dealer).reduce((sum, item) => sum + item.tai, 0);
        const dealerTotal = baseTotal + kept.filter((item) => item.dealer).reduce((sum, item) => sum + item.tai, 0);
        return { items: kept, skipped, baseTotal, dealerTotal, warnings, flowerWin };
    }

    // 每個付錢的人付「底＋台數×台錢」
    function payments(result, rawInput, rawMoney) {
        const input = { ...defaultInput(), ...rawInput };
        const money = normalizeMoney(rawMoney);
        const pay = (who, tai) => ({ who, tai, amount: money.base + tai * money.perTai });
        let list;
        if (input.winType === "self") {
            list = input.winnerIsDealer
                ? ["閒家", "閒家", "閒家"].map((who) => pay(who, result.dealerTotal))
                : [pay("莊家", result.dealerTotal), pay("閒家", result.baseTotal), pay("閒家", result.baseTotal)];
        } else {
            const dealerInvolved = input.winnerIsDealer || input.discarderIsDealer;
            list = [pay(input.discarderIsDealer ? "放槍的莊家" : "放槍的人", dealerInvolved ? result.dealerTotal : result.baseTotal)];
        }
        return { list, total: list.reduce((sum, item) => sum + item.amount, 0) };
    }

    const MELD_TYPES = { chow: "吃", pung: "碰", kong: "明槓", ankong: "暗槓" };

    function rank(tile) {
        return Number(tile[1]);
    }

    // 胡的那張落在哪一組：順子的兩頭（不是邊張）才是兩面
    function isTwoSided(group, win) {
        if (group.type !== "chow") return false;
        const index = group.tiles.indexOf(win);
        if (index === 0) return rank(group.tiles[0]) !== 7;
        if (index === 2) return rank(group.tiles[0]) !== 1;
        return false;
    }

    /*
     * 選牌自動判斷。hand = { concealed: 胡牌前手上的牌, melds: [{ type, tiles }], win, flowers }，
     * context 是胡法、莊閒、圈風等表單上的情況。會試過所有拆法，以及胡的那張落在哪一組，取台數最高的一種。
     */
    function analyzeHand(hand, context, taiTable, rawOptions) {
        const concealed = hand.concealed || [];
        const melds = hand.melds || [];
        const flowers = (hand.flowers || []).filter(isFlower);
        const need = 16 - 3 * melds.length;
        const meldTiles = melds.flatMap((meld) => meld.tiles);
        const everything = [...concealed, ...meldTiles, ...(hand.win ? [hand.win] : [])];
        if (!validHandTiles(everything)) return { status: "invalid", need, message: "同一種牌最多只有 4 張，請檢查選的牌。" };
        if (melds.length > 5) return { status: "invalid", need, message: "吃碰槓最多五組。" };
        const ready = concealed.length === need ? waits(concealed) : [];
        if (concealed.length !== need || !hand.win) {
            return { status: "incomplete", need, waits: ready };
        }
        const decompositions = allDecompositions([...concealed, hand.win]);
        if (!decompositions.length) return { status: "notWinning", need, waits: ready };

        const waitType = ready.length === 1 ? "single" : "two";
        const self = context.winType === "self";
        const suited = everything.filter(isSuited);
        const suitSet = new Set(suited.map((tile) => tile[0]));
        const hasHonor = everything.some(isHonor);
        const suit = !suited.length ? "zi" : (suitSet.size === 1 ? (hasHonor ? "hun" : "qing") : "mixed");
        const openMelds = melds.filter((meld) => meld.type !== "ankong");
        const exposure = concealed.length === 1 && !melds.some((meld) => meld.type === "ankong")
            ? "allOpen"
            : (openMelds.length ? "open" : "closed");
        const exposedPungs = melds.filter((meld) => meld.type !== "chow");
        const ankongs = melds.filter((meld) => meld.type === "ankong").length;

        let best = null;
        for (const decomposition of decompositions) {
            const groups = [...decomposition.melds, { type: "pair", tiles: [decomposition.pair, decomposition.pair] }];
            const seen = new Set();
            groups.forEach((group, groupIndex) => {
                if (!group.tiles.includes(hand.win)) return;
                const key = `${group.type}:${group.tiles.join("")}`;
                if (seen.has(key)) return;
                seen.add(key);
                const pungTiles = [...exposedPungs.map((meld) => meld.tiles[0]), ...decomposition.melds.filter((meld) => meld.type === "pung").map((meld) => meld.tiles[0])];
                // 胡別人打的牌湊成的刻子不算暗刻
                const handPungs = decomposition.melds.filter((meld, index) => meld.type === "pung" && !(index === groupIndex && !self)).length;
                const allChows = decomposition.melds.every((meld) => meld.type === "chow") && melds.every((meld) => meld.type === "chow");
                const input = {
                    ...context,
                    exposure,
                    wait: waitType,
                    windPungs: WINDS.filter((wind) => pungTiles.includes(wind)),
                    dragonPungs: DRAGONS.filter((dragon) => pungTiles.includes(dragon)),
                    pair: isHonor(decomposition.pair) ? decomposition.pair : "",
                    suit,
                    pengpeng: decomposition.melds.every((meld) => meld.type === "pung") && melds.every((meld) => meld.type !== "chow"),
                    concealedPungs: handPungs + ankongs,
                    pinghu: allChows && !hasHonor && isTwoSided(group, hand.win),
                    flowers
                };
                const result = calculate(input, taiTable, rawOptions);
                const score = result.dealerTotal * 1000 + result.baseTotal;
                if (!best || score > best.score) {
                    best = { score, input, result, groups, winGroup: groupIndex, pair: decomposition.pair };
                }
            });
        }
        return {
            status: "ok",
            need,
            waits: ready,
            input: best.input,
            result: best.result,
            groups: best.groups,
            winGroup: best.winGroup,
            ways: decompositions.length
        };
    }

    // 聽牌練習：一種花色、n 組面子＋眼，抽掉一張讓你找聽什麼
    function randomWaitHand(level, random = Math.random) {
        const meldCount = { 1: 1, 2: 2, 3: 3, 4: 4 }[level] || 2;
        const suit = ["m", "p", "s"][Math.floor(random() * 3)];
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const counts = Array(10).fill(0);
            const pairRank = 1 + Math.floor(random() * 9);
            counts[pairRank] += 2;
            for (let index = 0; index < meldCount; index += 1) {
                if (random() < 0.7) {
                    const start = 1 + Math.floor(random() * 7);
                    [0, 1, 2].forEach((offset) => { counts[start + offset] += 1; });
                } else {
                    counts[1 + Math.floor(random() * 9)] += 3;
                }
            }
            if (counts.some((count) => count > 4)) continue;
            const full = counts.flatMap((count, rank) => Array(count).fill(`${suit}${rank}`));
            const removeAt = Math.floor(random() * full.length);
            const tiles = full.filter((_, index) => index !== removeAt);
            const found = waits(tiles);
            // 程度越高越偏好多面聽，比較有挑戰
            if (level >= 3 && found.length < 2 && attempt < 150) continue;
            return { tiles, waits: found };
        }
        return { tiles: parseTiles("23m"), waits: ["m1", "m4"] };
    }

    return {
        SUITS, WINDS, DRAGONS, HONORS, FLOWERS, FLOWER_SETS, SEAT_FLOWERS, ALL_TILES, RULES, RULE_GROUPS, DEFAULT_TAI, DEFAULT_MONEY,
        OPTIONS, DEFAULT_OPTIONS, MELD_TYPES,
        isSuited, isHonor, isFlower, tileName, parseTiles, sortTiles, decompose, allDecompositions, isWinning, waits,
        normalizeTai, normalizeOptions, normalizeMoney, defaultInput, calculate, payments, analyzeHand, randomWaitHand
    };
});
