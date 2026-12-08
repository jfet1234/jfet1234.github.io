/*
 * 猜歌名：內建歌庫與純計算（YouTube 網址解析、自訂歌單、答案比對、選項、抽題、片段起點、計分、保存資料檢查）。
 * Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./bank.js"));
    } else {
        root.SongQuizCore = factory((root.HubBanks || {})["song-quiz"]);
    }
})(typeof self !== "undefined" ? self : this, function (bank) {
    "use strict";

    // 歌庫在同資料夾的 bank.js（由「題庫管理」工具維護，格式見 tools/party-banks/schemas.js）；瀏覽器要在本檔之前載入 bank.js。
    if (!bank || !Array.isArray(bank.categories) || !Array.isArray(bank.songs)) {
        throw new Error("猜歌名：歌庫檔 bank.js 沒有載入（要在 core.js 之前載入 bank.js）");
    }

    // 歌庫從 bank.js 來（categories 分類、songs 歌曲；猜歌名舞台版 song-stage 也讀同一份），組回原本的
    // { id, name, songs: [{ id, title, artist, cat }] }。影片在加入歌庫時用 YouTube oEmbed 確認、並從 localhost 實際嵌入播放過，
    // 多數是唱片公司或歌手的官方頻道。影片被下架或改成不能嵌入時，播放器會回報錯誤，app.js 會自動換一首並記下來不再出。
    const CATEGORIES = bank.categories.map((category) => ({
        id: category.id,
        name: category.name,
        songs: bank.songs.filter((song) => song.cat === category.id).map((song) => ({ id: song.id, title: song.title, artist: song.artist, cat: category.id }))
    }));

    const CUSTOM_ID = "custom";
    const CUSTOM_NAME = "我的歌單";
    const EXPLORE_ID = "explore";
    const EXPLORE_NAME = "YouTube 探索";
    const MAX_EXPLORE_TITLE = 20;
    const MAX_CUSTOM = 300;
    const MAX_TITLE = 40;
    const MAX_ARTIST = 30;
    const MAX_PLAYED = 400;
    const MAX_BROKEN = 200;
    const MAX_TRIES = 3;
    const BASE_POINTS = 3;
    const COUNTS = [5, 10, 15, 20];
    const CLIPS = [3, 5, 10, 15];
    const MODES = ["choice", "type", "host"];
    const FROMS = ["random", "start"];
    const SOURCES = ["list", "explore"];
    const AFTERS = ["auto", "stay"];

    const VIDEO_ID = /^[\w-]{11}$/;

    // 從網址或文字取出 YouTube 影片 ID；認得 watch?v=、youtu.be/、shorts/、embed/、live/ 與單獨的 11 碼 ID。
    function parseVideoId(text) {
        const value = String(text || "").trim();
        if (VIDEO_ID.test(value)) {
            return value;
        }
        const match = value.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})(?![\w-])/);
        return match ? match[1] : "";
    }

    // 播放清單 ID：list= 參數，或直接貼上的 PL／OL／RD 開頭 ID。
    function parsePlaylistId(text) {
        const value = String(text || "").trim();
        const match = value.match(/[?&]list=([\w-]{10,})/);
        if (match) {
            return match[1];
        }
        return /^(PL|OL|RD|UU|FL|LL)[\w-]{8,}$/.test(value) ? value : "";
    }

    // 開始時間：「1:05」「1:02:03」「65」「65s」，或網址裡的 t= / start=。回傳秒數，沒有則 null。
    function parseStart(text) {
        const value = String(text || "").trim();
        if (!value) {
            return null;
        }
        const param = value.match(/[?&#](?:t|start)=(\d+h)?(\d+m)?(\d+)s?(?![\w])/);
        if (param && /youtu|^\S+=/.test(value)) {
            return (parseInt(param[1] || "0", 10) * 3600) + (parseInt(param[2] || "0", 10) * 60) + parseInt(param[3], 10);
        }
        const clock = value.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
        if (clock) {
            return (parseInt(clock[1] || "0", 10) * 3600) + (parseInt(clock[2], 10) * 60) + parseInt(clock[3], 10);
        }
        const seconds = value.match(/^(\d+)s?$/);
        return seconds ? parseInt(seconds[1], 10) : null;
    }

    function formatStart(seconds) {
        const total = Math.max(0, Math.floor(seconds));
        const minutes = Math.floor(total / 60);
        return `${minutes}:${String(total % 60).padStart(2, "0")}`;
    }

    function clean(text, max) {
        return String(text || "").replace(/\s+/g, " ").trim().slice(0, max);
    }

    // 自訂歌單：一行一首，「網址或影片 ID | 歌名 | 歌手 | 開始時間」，歌手與開始時間可省略。
    // 也接受全形「｜」與 Tab。重複的影片只留第一首。
    function parseCustom(text) {
        const songs = [];
        const errors = [];
        const seen = new Set();
        String(text || "").split(/\r?\n/).forEach((raw, index) => {
            const line = raw.trim();
            if (!line || line.startsWith("#")) {
                return;
            }
            const parts = line.split(/\s*[|｜\t]\s*/);
            const id = parseVideoId(parts[0]);
            const title = clean(parts[1], MAX_TITLE);
            if (!id) {
                errors.push({ line: index + 1, reason: "看不懂影片網址" });
                return;
            }
            if (!title) {
                errors.push({ line: index + 1, reason: "少了歌名" });
                return;
            }
            if (seen.has(id)) {
                return;
            }
            if (songs.length >= MAX_CUSTOM) {
                errors.push({ line: index + 1, reason: `最多 ${MAX_CUSTOM} 首` });
                return;
            }
            seen.add(id);
            const song = { id, title, artist: clean(parts[2], MAX_ARTIST), cat: CUSTOM_ID };
            const start = parseStart(parts[3]) ?? parseStart(parts[0]);
            if (start !== null) {
                song.start = start;
            }
            songs.push(song);
        });
        return { songs, errors };
    }

    function formatCustom(songs) {
        return (songs || []).map((song) => {
            const parts = [`https://youtu.be/${song.id}`, song.title, song.artist || ""];
            if (typeof song.start === "number") {
                parts.push(formatStart(song.start));
            }
            while (parts.length > 2 && !parts[parts.length - 1]) {
                parts.pop();
            }
            return parts.join(" | ");
        }).join("\n");
    }

    let knownArtists = null;

    function isKnownArtist(text) {
        if (!knownArtists) {
            knownArtists = new Set(CATEGORIES.flatMap((category) => category.songs.map((song) => normalize(song.artist))));
        }
        return knownArtists.has(normalize(text));
    }

    // 頻道名稱常見的尾巴，拿掉後當作歌手。
    function cleanChannel(name) {
        return clean(String(name || "")
            .replace(/\s*-\s*Topic$/i, "")
            .replace(/VEVO$/i, "")
            .replace(/\s*(official\s*(channel|youtube)?|官方頻道|官方)\s*$/i, ""), MAX_ARTIST);
    }

    // 匯入播放清單時，從 YouTube 影片標題猜歌名：先找【】《》「」『』〈〉裡的字，再試「歌手 - 歌名」。
    // 猜不準沒關係，使用者匯入後可以在文字框裡改。
    // 標題裡說明出處的字（「電視劇《想見你》片尾曲」「電影主題曲」），旁邊括號裡的是劇名，不是歌名。
    const SOURCE_NOTE = /電視劇|电视剧|電影|电影|主題曲|主题曲|片尾曲|片頭曲|片头曲|插曲|戲劇|劇集|ost|廣告|广告|代言/i;

    function guessTitle(videoTitle, channel) {
        // 先拿掉整組寫著出處的括號（裡面可能還有《劇名》），例如「【電視劇《親愛的，熱愛的》主題曲】」。
        const title = String(videoTitle || "")
            .replace(/[【(（[［][^【】()（）[\]［］]*[】)）\]］]/g, (group) => (SOURCE_NOTE.test(group) ? " " : group))
            .replace(/\s+/g, " ")
            .trim();
        const artist = cleanChannel(channel);
        const tidy = (text) => {
            let name = String(text)
                .replace(/[(（[［].*?[)）\]］]/g, " ")
                .replace(/[【《「『〈][^】》」』〉]*[】》」』〉]/g, " ")
                .replace(/\b(official\s*(music\s*)?(video|mv|audio|lyric video)|music video|lyric video|lyrics?|mv|hd|4k|audio)\b/gi, " ")
                .replace(/(官方|完整版|高畫質|動態歌詞|歌詞版|字幕版|創作)/g, " ");
            // 歌名後面常接英文翻譯（例如「晴天 Sunny Day」），中文歌名在前時只留中文。
            const han = name.match(/^\s*([\p{Script=Han}\p{N}，、！？]*[\p{Script=Han}\p{N}！？])\s+[A-Za-z]/u);
            if (han) {
                name = han[1];
            }
            return clean(name, MAX_TITLE);
        };
        // 括號裡只寫「MV」「官方」之類的不算，換下一組括號。
        const brackets = [
            /[【《「『〈]\s*([^】》」』〉]+?)\s*[】》」』〉]/g,
            /\[\s*([^\]]+?)\s*\]/g,
            /"\s*([^"]+?)\s*"/g
        ];
        // 括號前面的字通常是歌手（「周杰倫 Jay Chou【晴天】」），比頻道名稱（常是唱片公司）準。
        const singer = (text) => clean(String(text).replace(/[\[［【][^\]］】]*[\]］】]/g, " ").replace(/[-–—|｜:：]+\s*$/, ""), MAX_ARTIST) || artist;
        for (const pattern of brackets) {
            for (const match of title.matchAll(pattern)) {
                // 開頭的括號多半是標籤（「[avex官方]」「【MV】」），不是歌名。
                if (match.index === 0) {
                    continue;
                }
                // 括號緊接著「電影主題曲」之類的字，裡面是劇名。
                const around = title.slice(Math.max(0, match.index - 4), match.index) + title.slice(match.index + match[0].length, match.index + match[0].length + 6);
                if (SOURCE_NOTE.test(around)) {
                    continue;
                }
                // 方括號裡的字幕、拼音標籤（「[Trad. Chinese]」「[Vietsub]」）不是歌名。
                if (/sub|pinyin|chinese|中字|字幕|lyrics|歌詞|歌词|official/i.test(match[1])) {
                    continue;
                }
                const prefix = title.slice(0, match.index);
                // 「歌手 - 歌名「一句歌詞」」：破折號後面已經有歌名時，括號裡多半是歌詞或說明。
                const dashed = prefix.match(/^(.*?)\s+[-–—]\s*(\S.*)$/);
                if (dashed && tidy(dashed[2])) {
                    return { title: tidy(dashed[2]), artist: singer(dashed[1]) };
                }
                const name = tidy(match[1]);
                if (name) {
                    return { title: name, artist: singer(prefix) };
                }
            }
        }
        // 「歌手 - 歌名」：通常歌名在最後一段；最後一段剛好是頻道名稱時改取前一段。
        const body = title.replace(/^\s*[\[［【][^\]］】]*[\]］】]\s*/, "");
        const pieces = body.split(/\s+[-–—|｜]\s+|\s*[~～]\s*/).filter((piece) => piece.trim());
        if (pieces.length >= 2) {
            const key = normalize(artist);
            const last = pieces[pieces.length - 1];
            // 最後一段是頻道名稱或內建歌庫裡的歌手（「落山風 ~ 江蕙」）時，歌名在前一段。
            const swap = (Array.from(key).length >= 2 && normalize(last).includes(key)) || isKnownArtist(last);
            const name = tidy(swap ? pieces[pieces.length - 2] : last);
            if (name) {
                return { title: name, artist: singer(swap ? last : pieces[0]) };
            }
        }
        return { title: tidy(body) || clean(title, MAX_TITLE), artist };
    }

    // 隨機探索時，這些影片多半不是原唱的歌曲（翻唱、現場、伴奏、合輯、教學、反應影片等），不拿來出題。
    const NOT_SONG = /翻唱|現場|演唱會|伴奏|純音樂|鋼琴|吉他|抖音|合輯|合集|歌單|串燒|精選|小時|分鐘|教學|翻彈|慢速|加速|預告|花絮|舞蹈|直播|專訪|\b(covers?|live|concert|reaction|karaoke|ktv|instrumental|piano|guitar|remix|dj|tiktok|playlist|medley|hours?|nonstop|tutorial|8d|sped up|slowed|shorts|trailer|teaser|behind|making|dance practice|interview)\b/i;

    function isLikelySong(videoTitle) {
        const title = String(videoTitle || "");
        return Boolean(title.trim()) && !NOT_SONG.test(title);
    }

    // 從 YouTube 影片資料做出一題；看起來不是歌、或猜出來的歌名太長（多半猜錯）就回傳 null。
    function songFromVideo(id, videoTitle, channel) {
        if (!VIDEO_ID.test(id) || !isLikelySong(videoTitle)) {
            return null;
        }
        const guess = guessTitle(videoTitle, channel);
        const length = Array.from(guess.title).length;
        if (!normalize(guess.title) || length > MAX_EXPLORE_TITLE) {
            return null;
        }
        return { id, title: guess.title, artist: guess.artist, cat: EXPLORE_ID, video: clean(videoTitle, 120) };
    }

    // 比對用：全形轉半形、轉小寫，去掉空白、標點與符號。
    function normalize(text) {
        return String(text || "")
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[\s\p{P}\p{S}]+/gu, "");
    }

    function distance(a, b) {
        const left = Array.from(a);
        const right = Array.from(b);
        let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
        for (let i = 1; i <= left.length; i += 1) {
            const current = [i];
            for (let j = 1; j <= right.length; j += 1) {
                current[j] = Math.min(
                    previous[j] + 1,
                    current[j - 1] + 1,
                    previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1)
                );
            }
            previous = current;
        }
        return previous[right.length];
    }

    // 匯入的歌名常是「張信哲 過火」「幾分傷心幾分痴-王傑」這種歌手和歌名黏在一起的寫法：
    // 用 - _ / | 或「中文旁邊的空白」切開，每一段都算答案。英文歌名裡的空白（Super Star）不切。
    function titleParts(title) {
        const text = String(title || "").replace(/[(（[［].*?[)）\]］]/g, " ");
        const parts = text
            .split(/\s*[-–—_/|｜]\s*|(?<=\p{Script=Han})\s+|\s+(?=\p{Script=Han})/u)
            .map((part) => normalize(part))
            .filter((part) => Array.from(part).length >= 2);
        return parts.length > 1 ? parts : [];
    }

    // 打字作答：忽略空白、標點、大小寫與全半形；4 個字以上可以錯 1 個字，8 個字以上可以錯 2 個字。
    // 歌名括號裡的副標（例如「(feat. xxx)」）可以不打。
    function isCorrect(guess, title) {
        const answer = normalize(guess);
        if (!answer) {
            return false;
        }
        const targets = new Set([normalize(title), normalize(String(title || "").replace(/[(（[［].*?[)）\]］]/g, "")), ...titleParts(title)]);
        for (const target of targets) {
            if (!target) {
                continue;
            }
            if (answer === target) {
                return true;
            }
            const length = Array.from(target).length;
            const allowed = length >= 8 ? 2 : length >= 4 ? 1 : 0;
            if (allowed && distance(answer, target) <= allowed) {
                return true;
            }
        }
        return false;
    }

    function allSongs() {
        return CATEGORIES.flatMap((category) => category.songs);
    }

    function categoryName(id) {
        if (id === CUSTOM_ID) {
            return CUSTOM_NAME;
        }
        if (id === EXPLORE_ID) {
            return EXPLORE_NAME;
        }
        const category = CATEGORIES.find((item) => item.id === id);
        return category ? category.name : "";
    }

    // 依勾選的分類組出題庫；壞掉（不能播放）的影片不出。同一支影片只留一次。
    function buildPool(cats, custom, broken) {
        const chosen = new Set(cats || []);
        const skip = new Set(broken || []);
        const seen = new Set();
        const pool = [];
        const add = (song) => {
            if (!skip.has(song.id) && !seen.has(song.id)) {
                seen.add(song.id);
                pool.push(song);
            }
        };
        CATEGORIES.forEach((category) => {
            if (chosen.has(category.id)) {
                category.songs.forEach(add);
            }
        });
        if (chosen.has(CUSTOM_ID)) {
            (custom || []).forEach(add);
        }
        return pool;
    }

    function shuffle(list, random) {
        const rand = random || Math.random;
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rand() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // 歌手比對用的名字：合唱拆成每一位（「A & B」「A、B」「A feat. B」），沒寫歌手的不算。
    function artistKeys(artist) {
        return String(artist || "")
            .split(/\s*(?:[&＆、,，/／+＋]|\bfeat\.?|\bft\.|×)\s*/i)
            .map(normalize)
            .filter(Boolean);
    }

    // 依序挑歌，同一局的歌手盡量不重複：先挑歌手還沒出現的，不夠再回頭補歌手重複的。
    function spreadArtists(groups, count, taken) {
        const artists = new Set(taken || []);
        const picked = [];
        const rest = [];
        for (const group of groups) {
            for (const song of group) {
                const keys = artistKeys(song.artist);
                if (keys.some((key) => artists.has(key))) {
                    rest.push(song);
                } else if (picked.length < count) {
                    keys.forEach((key) => artists.add(key));
                    picked.push(song);
                }
            }
        }
        return picked.concat(rest).slice(0, count);
    }

    // 抽題：同一局的歌手盡量不重複，其次先出沒出過的歌；
    // 要用到出過的歌時把它們重新洗進來（reshuffled = true；沒出過的歌其實夠、只是為了換歌手時 forArtists = true）。
    function pickSongs(pool, count, played, random, taken) {
        const playedSet = new Set(played || []);
        const fresh = shuffle(pool.filter((song) => !playedSet.has(song.id)), random);
        const old = shuffle(pool.filter((song) => playedSet.has(song.id)), random);
        const songs = spreadArtists([fresh, old], count, taken);
        const reshuffled = songs.some((song) => playedSet.has(song.id));
        return { songs, reshuffled, forArtists: reshuffled && fresh.length >= count };
    }

    // 從題庫補一首還沒用到的歌（影片壞掉時換歌用），歌手盡量避開這局已出的。
    function pickReplacement(pool, used, played, random) {
        const usedSet = new Set(used || []);
        const rest = pool.filter((song) => !usedSet.has(song.id));
        if (!rest.length) {
            return null;
        }
        const taken = pool.filter((song) => usedSet.has(song.id)).flatMap((song) => artistKeys(song.artist));
        return pickSongs(rest, 1, played, random, taken).songs[0];
    }

    // 四選一：正確答案加 3 個歌名不同的選項，先從同分類挑，不夠再從整個題庫與內建歌庫補。
    function makeChoices(answer, pool, random, size) {
        const total = size || 4;
        const used = new Set([normalize(answer.title)]);
        const options = [answer.title];
        const groups = [
            pool.filter((song) => song.cat === answer.cat),
            pool,
            allSongs()
        ];
        for (const group of groups) {
            for (const song of shuffle(group, random)) {
                if (options.length >= total) {
                    break;
                }
                const key = normalize(song.title);
                if (!used.has(key)) {
                    used.add(key);
                    options.push(song.title);
                }
            }
        }
        return shuffle(options, random);
    }

    // 片段起點：自訂歌曲有指定開始時間就用它；「從頭」是 0；隨機時落在全曲 25%～70% 之間，避開前奏與 MV 開頭的戲劇橋段。
    function clipStart(duration, clip, from, song, random) {
        if (song && typeof song.start === "number") {
            return song.start;
        }
        if (from === "start") {
            return 0;
        }
        const length = Number(duration) || 0;
        if (length <= 0) {
            return 30;
        }
        const low = length * 0.25;
        const high = Math.max(low, (length * 0.7) - clip);
        const rand = random || Math.random;
        return Math.floor(low + ((high - low) * rand()));
    }

    // 「換一段」：在全曲 10%～90% 之間挑一段，和聽過的段落起點至少差「片段長度＋5 秒」，才不會又聽到同一句。
    // 歌太短挑不出不重疊的段落時，就隨機挑一段。
    function nextSegment(duration, clip, heard, random) {
        const rand = random || Math.random;
        const length = Number(duration) || 0;
        if (length <= clip + 1) {
            return 0;
        }
        const low = Math.floor(length * 0.1);
        const high = Math.max(low, Math.floor((length * 0.9) - clip));
        const gap = clip + 5;
        for (let i = 0; i < 40; i += 1) {
            const start = Math.floor(low + ((high - low) * rand()));
            if ((heard || []).every((item) => Math.abs(item - start) >= gap)) {
                return start;
            }
        }
        return Math.floor(low + ((high - low) * rand()));
    }

    // 計分：答對得 3 分，每用一次提示（繼續播、換一段、看歌手、看字數）扣 1 分，最少 1 分；答錯或放棄 0 分。
    function points(correct, hints) {
        if (!correct) {
            return 0;
        }
        return Math.max(1, BASE_POINTS - (hints || 0));
    }

    function hintText(title) {
        const chars = Array.from(String(title || ""));
        return `${chars.length} 個字，第一個字是「${chars[0] || ""}」`;
    }

    function createState() {
        return {
            cats: CATEGORIES.map((category) => category.id),
            count: 10,
            clip: 5,
            mode: "choice",
            from: "random",
            source: "list",
            after: "auto",
            custom: [],
            played: [],
            broken: [],
            best: {}
        };
    }

    function normalizeState(raw) {
        const state = createState();
        if (!raw || typeof raw !== "object") {
            return state;
        }
        const catIds = new Set(CATEGORIES.map((category) => category.id).concat(CUSTOM_ID));
        if (Array.isArray(raw.cats)) {
            state.cats = raw.cats.filter((id) => catIds.has(id)).filter((id, index, list) => list.indexOf(id) === index);
        }
        if (COUNTS.includes(raw.count)) {
            state.count = raw.count;
        }
        if (CLIPS.includes(raw.clip)) {
            state.clip = raw.clip;
        }
        if (MODES.includes(raw.mode)) {
            state.mode = raw.mode;
        }
        if (FROMS.includes(raw.from)) {
            state.from = raw.from;
        }
        if (SOURCES.includes(raw.source)) {
            state.source = raw.source;
        }
        if (AFTERS.includes(raw.after)) {
            state.after = raw.after;
        }
        if (Array.isArray(raw.custom)) {
            const seen = new Set();
            state.custom = raw.custom
                .filter((song) => song && VIDEO_ID.test(song.id) && clean(song.title, MAX_TITLE))
                .filter((song) => !seen.has(song.id) && seen.add(song.id))
                .slice(0, MAX_CUSTOM)
                .map((song) => {
                    const item = { id: song.id, title: clean(song.title, MAX_TITLE), artist: clean(song.artist, MAX_ARTIST), cat: CUSTOM_ID };
                    if (Number.isFinite(song.start) && song.start >= 0) {
                        item.start = Math.floor(song.start);
                    }
                    return item;
                });
        }
        const ids = (list, max) => (Array.isArray(list) ? list.filter((id) => VIDEO_ID.test(id)).slice(-max) : []);
        state.played = ids(raw.played, MAX_PLAYED);
        state.broken = ids(raw.broken, MAX_BROKEN);
        if (raw.best && typeof raw.best === "object") {
            COUNTS.forEach((count) => {
                const value = raw.best[count];
                if (Number.isInteger(value) && value >= 0 && value <= count * BASE_POINTS) {
                    state.best[count] = value;
                }
            });
        }
        return state;
    }

    // 記錄出過的歌：移到最後面，超過上限時丟掉最舊的。
    function remember(list, id, max) {
        const next = (list || []).filter((item) => item !== id);
        next.push(id);
        return next.slice(-max);
    }

    // ---------- 手機作答（聚會手機服務，猜歌名舞台版不用） ----------

    // 玩家名單：每個名字一個座位、一支手機。上限和其他聚會遊戲一樣 12 人，名字最多 10 字（共用手機頁的輸入框也是 10 字）。
    const MAX_PLAYERS = 12;
    const MIN_PLAYERS = 1;
    const MAX_NAME = 10;
    const DEFAULT_PLAYERS = 4;

    function cleanName(name) {
        return Array.from((typeof name === "string" ? name : "").replace(/\s+/g, " ").trim()).slice(0, MAX_NAME).join("");
    }

    function defaultPlayers() {
        return Array.from({ length: DEFAULT_PLAYERS }, (_, index) => `玩家 ${index + 1}`);
    }

    // 編輯中的名單：保留空白格（主持人還沒打字），只限長度與人數。
    function normalizePlayers(list) {
        if (!Array.isArray(list) || !list.length) {
            return defaultPlayers();
        }
        return list.slice(0, MAX_PLAYERS).map((name) => Array.from(typeof name === "string" ? name : "").slice(0, MAX_NAME).join(""));
    }

    // 開始時用的名單：整理空白、拿掉空的與重複的。
    function cleanPlayers(list) {
        const names = [];
        (Array.isArray(list) ? list : []).forEach((name) => {
            const clean = cleanName(name);
            if (clean && !names.includes(clean)) {
                names.push(clean);
            }
        });
        return names.slice(0, MAX_PLAYERS);
    }

    // localStorage 裡手機作答的欄位（phone、players）；放在 normalizeState 外面，舞台版的保存資料不受影響。
    function normalizeParty(raw) {
        const data = raw && typeof raw === "object" ? raw : {};
        return { phone: data.phone === true, players: normalizePlayers(data.players) };
    }

    // 排名：分數高的在前，同分同名次（1、1、3）。
    function rankPlayers(names, scores) {
        const rows = names.map((name, seat) => ({ seat, name, score: (scores && scores[seat]) || 0 }));
        rows.sort((a, b) => b.score - a.score || a.seat - b.seat);
        rows.forEach((row, index) => {
            row.rank = index && rows[index - 1].score === row.score ? rows[index - 1].rank : index + 1;
        });
        return rows;
    }

    // 搶答順序：照伺服器收到的時間排，同時間照座位。
    function buzzOrder(entries) {
        return (entries || []).slice().sort((a, b) => a.at - b.at || a.seat - b.seat).map((entry) => entry.seat);
    }

    return {
        CATEGORIES,
        CUSTOM_ID,
        CUSTOM_NAME,
        EXPLORE_ID,
        EXPLORE_NAME,
        MAX_CUSTOM,
        MAX_TITLE,
        MAX_PLAYED,
        MAX_BROKEN,
        MAX_TRIES,
        BASE_POINTS,
        COUNTS,
        CLIPS,
        MODES,
        FROMS,
        SOURCES,
        AFTERS,
        parseVideoId,
        parsePlaylistId,
        parseStart,
        formatStart,
        parseCustom,
        formatCustom,
        cleanChannel,
        guessTitle,
        isLikelySong,
        songFromVideo,
        normalize,
        distance,
        titleParts,
        isCorrect,
        allSongs,
        categoryName,
        buildPool,
        shuffle,
        artistKeys,
        pickSongs,
        pickReplacement,
        makeChoices,
        clipStart,
        nextSegment,
        points,
        hintText,
        createState,
        normalizeState,
        remember,
        MAX_PLAYERS,
        MIN_PLAYERS,
        MAX_NAME,
        cleanName,
        defaultPlayers,
        normalizePlayers,
        cleanPlayers,
        normalizeParty,
        rankPlayers,
        buzzOrder
    };
});
