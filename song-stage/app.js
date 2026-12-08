/*
 * 猜歌名 舞台版：流程與猜歌名（tools/song-quiz/app.js）相同，歌庫與計算共用 ../song-quiz/core.js；
 * 畫面改成深夜 KTV 黑膠舞台（唱盤、律動條、點歌卡、數字面板），設定與紀錄存在自己的儲存鍵。
 * 手機作答：從聚會手機服務（8769）開時用 party/client.js（PartyHost）連手機，手機畫面在 phone.js（重用猜歌名的手機模組）；答案檢查與計分都在這裡。
 */
(() => {
    "use strict";

    const Core = window.SongQuizCore;
    const STORAGE_KEY = "song_stage_v1";
    const GAME_ID = "song-stage";
    const API_URL = "https://www.youtube.com/iframe_api";
    const LOAD_TIMEOUT = 20000;
    // 每題「繼續播」「換一段」各最多幾次。
    const MAX_EXTRA = 3;
    // 打包版（build_netlify.py 加上 data-standalone，D-150）：沒有題庫管理與聚會手機服務。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    // 這些錯誤代表影片不存在或不允許嵌入，換一首並記下來；其他錯誤（網路）讓使用者重試。
    const BROKEN_CODES = new Set([2, 100, 101, 150]);

    const MODE_LABELS = { choice: "四選一", type: "自己打字", host: "主持人公布" };
    const MODE_INFO = {
        choice: "從四個歌名裡選一個。答對 3 分，每用一次提示扣 1 分。",
        type: "自己打歌名，可以猜 3 次；空白、標點、大小寫不計較，長歌名可以錯一兩個字。",
        host: "適合聚會：一台裝置放歌，大家搶答，主持人公布答案後判定有沒有人猜對。"
    };
    const FROM_LABELS = { random: "隨機段落", start: "從頭" };
    const SOURCE_LABELS = { list: "從歌單出題", explore: "YouTube 隨機探索" };
    const AFTER_LABELS = { auto: "自動播下一首", stay: "停在答案" };
    const AFTER_INFO = {
        auto: "答對、答錯或判定後，停 2 秒讓你看答案，接著自動換下一首並開始播。倒數時可以按「停在這題」把 MV 聽完。",
        stay: "答完後停在答案並播放 MV，自己按「下一題」再換歌。"
    };
    // 自動播下一首之前，先讓答案停留多久（毫秒）。
    const AUTO_DELAY = 2000;
    // 手機作答時多停一下，讓大家看自己的對錯與大螢幕的結果。
    const PARTY_AUTO_DELAY = 5000;
    // 自動播放後過這麼久還沒開始走，就當作瀏覽器擋住了有聲自動播放。
    const AUTOPLAY_STALL = 3000;
    // 隨機探索：最多拿幾首勾選的歌當起點去讀 YouTube 合輯（Mix），以及可以出題的影片長度（秒）。
    const EXPLORE_SEEDS = 4;
    const EXPLORE_EXTRA = 6;
    const MIN_LENGTH = 90;
    const MAX_LENGTH = 600;

    const $ = (id) => document.getElementById(id);
    const el = {
        body: document.body,
        setup: $("setup"),
        play: $("play"),
        review: $("review"),
        sourceList: $("source-list"),
        catList: $("cat-list"),
        bank: $("bank-button"),
        report: $("report-button"),
        allCats: $("all-cats"),
        clearCats: $("clear-cats"),
        poolInfo: $("pool-info"),
        modeList: $("mode-list"),
        modeInfo: $("mode-info"),
        countList: $("count-list"),
        clipList: $("clip-list"),
        fromList: $("from-list"),
        afterList: $("after-list"),
        afterInfo: $("after-info"),
        customPanel: $("custom-panel"),
        customEdit: $("custom-edit"),
        customClose: $("custom-close"),
        customCount: $("custom-count"),
        customInput: $("custom-input"),
        customStatus: $("custom-status"),
        customSave: $("custom-save"),
        playlistInput: $("playlist-input"),
        playlistButton: $("playlist-button"),
        bestInfo: $("best-info"),
        start: $("start-button"),
        progress: $("play-progress"),
        score: $("play-score"),
        end: $("end-button"),
        stage: $("stage"),
        stageStatus: $("stage-status"),
        stageTag: $("stage-tag"),
        controls: $("controls"),
        playButton: $("play-button"),
        playLabel: $("play-label"),
        continueButton: $("continue-button"),
        jump: $("jump-button"),
        worth: $("worth"),
        hint: $("hint-button"),
        hints: $("hints"),
        answerChoice: $("answer-choice"),
        answerType: $("answer-type"),
        guess: $("guess-input"),
        giveUp: $("give-up"),
        typeInfo: $("type-info"),
        answerHost: $("answer-host"),
        hostReveal: $("host-reveal"),
        reveal: $("reveal"),
        revealResult: $("reveal-result"),
        revealTitle: $("reveal-title"),
        revealArtist: $("reveal-artist"),
        revealVideo: $("reveal-video"),
        keep: $("keep-button"),
        hostJudge: $("host-judge"),
        judgeWrong: $("judge-wrong"),
        judgeRight: $("judge-right"),
        revealActions: $("reveal-actions"),
        revealLink: $("reveal-link"),
        next: $("next-button"),
        nextLabel: $("next-label"),
        autoNext: $("auto-next"),
        autoText: $("auto-text"),
        autoFill: $("auto-fill"),
        stay: $("stay-button"),
        shortcutPanel: $("shortcut-panel"),
        shortcutClose: $("shortcut-close"),
        reviewScore: $("review-score"),
        reviewScoreLabel: $("review-score-label"),
        reviewSummary: $("review-summary"),
        reviewBest: $("review-best"),
        reviewList: $("review-list"),
        back: $("back-button"),
        again: $("again-button"),
        importHost: $("import-player"),
        toast: $("toast"),
        phoneMode: $("phone-mode"),
        phoneNone: $("phone-none"),
        phoneOn: $("phone-on"),
        phoneReady: $("phone-ready"),
        phoneOff: $("phone-off"),
        phoneHint: $("phone-hint"),
        qrBox: $("qr-box"),
        qrUrl: $("qr-url"),
        joinedCount: $("joined-count"),
        playerList: $("player-list"),
        playerNote: $("player-note"),
        addPlayer: $("add-player"),
        partyLaunch: $("party-launch"),
        partyMessage: $("party-message"),
        hostNote: $("host-note"),
        hostTitle: $("host-title"),
        partyBoard: $("party-board"),
        partyTitle: $("party-title"),
        partyCount: $("party-count"),
        partyList: $("party-list"),
        buzzList: $("buzz-list"),
        judgePlayers: $("judge-players"),
        judgeRightLabel: $("judge-right-label"),
        reviewRank: $("review-rank")
    };

    let state = load();
    let game = null;
    let question = null;
    let loadToken = 0;
    let exploreToken = 0;
    let retryExplore = null;
    let autoTimer = 0;
    let toastTimer = 0;

    // 手機作答：只有從聚會手機服務（8769）開的主畫面連得上手機。
    const served = Boolean(window.PartyHost && window.PartyHost.served());
    let link = null;
    let partyState = null;
    let qrLoaded = false;
    let questionSeq = 0;
    let syncTimer = 0;
    // 已經收進來的手機輸入（題目|座位|時間），同一筆不會算兩次。
    const applied = new Set();

    function load() {
        try {
            return withParty(JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch (error) {
            return withParty(null);
        }
    }

    // 保存資料加上手機作答的欄位（phone、players）；normalizeState 是舞台版共用的，所以分開整理。
    function withParty(raw) {
        let base;
        try {
            base = Core.normalizeState(raw);
        } catch (error) {
            base = Core.createState();
        }
        return Object.assign(base, Core.normalizeParty(raw));
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (error) {
            // 無痕模式或空間不足時照常使用，只是不保存。
        }
    }

    function showToast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.toast.hidden = true;
        }, 3200);
    }

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    // 頂列與結算的分數用點歌機數字面板的樣子，補成三位數。
    function digits(value) {
        return String(value).padStart(3, "0");
    }

    function youtubeUrl(song, start) {
        const time = start ? `&t=${Math.floor(start)}s` : "";
        return `https://www.youtube.com/watch?v=${song.id}${time}`;
    }

    // ---------- YouTube 播放器 ----------

    let apiPromise = null;

    function loadApi() {
        if (window.YT && window.YT.Player) {
            return Promise.resolve(window.YT);
        }
        if (!apiPromise) {
            apiPromise = new Promise((resolve, reject) => {
                const previous = window.onYouTubeIframeAPIReady;
                window.onYouTubeIframeAPIReady = () => {
                    if (typeof previous === "function") {
                        previous();
                    }
                    resolve(window.YT);
                };
                const script = document.createElement("script");
                script.src = API_URL;
                script.async = true;
                script.onerror = () => reject(new Error("api"));
                document.head.appendChild(script);
                setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT);
            });
            apiPromise.catch(() => {
                apiPromise = null;
            });
        }
        return apiPromise;
    }

    // 出題用的播放器：先靜音載入影片拿到長度，停在片段起點；按播放才開聲音，播到終點自動暫停。
    const Player = (() => {
        let player = null;
        let readyPromise = null;
        let pending = null;
        let clip = null;

        function ensure() {
            if (!readyPromise) {
                readyPromise = loadApi().then((YT) => new Promise((resolve) => {
                    player = new YT.Player("yt-player", {
                        width: "100%",
                        height: "100%",
                        playerVars: {
                            controls: 0,
                            disablekb: 1,
                            fs: 0,
                            iv_load_policy: 3,
                            playsinline: 1,
                            rel: 0,
                            origin: location.origin
                        },
                        events: {
                            onReady: () => resolve(player),
                            onStateChange: handleState,
                            onError: handleError
                        }
                    });
                }));
                readyPromise.catch(() => {
                    readyPromise = null;
                });
            }
            return readyPromise;
        }

        function settle(ok, value) {
            if (!pending) {
                return;
            }
            const current = pending;
            pending = null;
            clearTimeout(current.timer);
            if (ok) {
                current.resolve(value);
            } else {
                current.reject(value);
            }
        }

        function handleState(event) {
            if (pending && event.data === window.YT.PlayerState.PLAYING) {
                const duration = player.getDuration();
                if (duration > 0) {
                    player.pauseVideo();
                    settle(true, { duration });
                }
            }
        }

        function handleError(event) {
            const error = Object.assign(new Error("player"), { code: event.data });
            if (pending) {
                settle(false, error);
            } else if (clip) {
                const done = clip.onError;
                stopClip();
                done(error);
            }
        }

        function stopClip() {
            if (clip) {
                clearInterval(clip.timer);
                clip = null;
            }
        }

        async function loadVideo(id) {
            await ensure();
            stopClip();
            settle(false, Object.assign(new Error("cancelled"), { cancelled: true }));
            return new Promise((resolve, reject) => {
                pending = {
                    resolve,
                    reject,
                    timer: setTimeout(() => settle(false, new Error("timeout")), LOAD_TIMEOUT)
                };
                player.mute();
                player.loadVideoById({ videoId: id, startSeconds: 0 });
            });
        }

        function cue(start) {
            if (player) {
                player.seekTo(start, true);
                player.pauseVideo();
            }
        }

        // 播 start～end；onTick 收到 0～1 的進度，播完呼叫 onDone。必須在點擊事件裡同步呼叫，瀏覽器才允許出聲。
        function playClip(start, end, handlers) {
            if (!player) {
                return;
            }
            stopClip();
            player.seekTo(start, true);
            player.unMute();
            player.setVolume(100);
            player.playVideo();
            const began = Date.now();
            const length = end - start;
            clip = {
                onError: handlers.onError,
                timer: setInterval(() => {
                    const now = player.getCurrentTime();
                    // seekTo 還沒生效時 currentTime 可能還在舊的位置。
                    const progress = now >= start - 0.5 ? Math.min(1, Math.max(0, (now - start) / length)) : 0;
                    handlers.onTick(progress);
                    const stuck = Date.now() - began > (length * 1000) + LOAD_TIMEOUT;
                    if (now >= end || stuck) {
                        player.pauseVideo();
                        stopClip();
                        handlers.onDone();
                    }
                }, 100)
            };
        }

        function playFrom(start) {
            if (!player) {
                return;
            }
            stopClip();
            player.seekTo(start, true);
            player.unMute();
            player.setVolume(100);
            player.playVideo();
        }

        function stop() {
            stopClip();
            settle(false, Object.assign(new Error("cancelled"), { cancelled: true }));
            if (player && typeof player.pauseVideo === "function") {
                player.pauseVideo();
            }
        }

        return { loadVideo, cue, playClip, playFrom, stop };
    })();

    // ---------- 設定畫面 ----------

    function setRadio(container, options, current, onPick) {
        container.replaceChildren(...options.map(([value, label]) => {
            const button = make("button", "", label);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.dataset.value = String(value);
            button.setAttribute("aria-checked", String(value === current));
            button.addEventListener("click", () => onPick(value));
            return button;
        }));
    }

    function currentPool() {
        return Core.buildPool(state.cats, state.custom, state.broken);
    }

    function renderSetup() {
        const chosen = new Set(state.cats);
        const broken = new Set(state.broken);
        const cats = Core.CATEGORIES.map((category) => ({
            id: category.id,
            name: category.name,
            count: category.songs.filter((song) => !broken.has(song.id)).length
        }));
        cats.push({
            id: Core.CUSTOM_ID,
            name: Core.CUSTOM_NAME,
            count: state.custom.filter((song) => !broken.has(song.id)).length
        });
        el.catList.replaceChildren(...cats.map((cat) => {
            const button = make("button", "chip");
            button.type = "button";
            button.dataset.cat = cat.id;
            button.setAttribute("aria-pressed", String(chosen.has(cat.id) && cat.count > 0));
            button.disabled = cat.count === 0;
            button.append(make("span", "", cat.name), make("small", "", cat.id === Core.CUSTOM_ID && !cat.count ? "還沒加歌" : `${cat.count} 首`));
            button.addEventListener("click", () => toggleCat(cat.id));
            return button;
        }));

        setRadio(el.sourceList, Core.SOURCES.map((source) => [source, SOURCE_LABELS[source]]), state.source, (value) => {
            state.source = value;
            save();
            renderSetup();
        });
        const pool = currentPool();
        if (!pool.length) {
            el.poolInfo.textContent = state.source === "explore" ? "至少選一個歌單當起點。" : "至少選一個歌單。";
        } else if (state.source === "explore") {
            el.poolInfo.textContent = `從勾選的 ${pool.length} 首歌出發，到 YouTube 找相關的歌，每局 ${state.count} 首都是歌單以外的歌。歌名從影片標題判斷，偶爾會不準。`;
        } else if (pool.length < state.count) {
            el.poolInfo.textContent = `共 ${pool.length} 首，不夠 ${state.count} 題，這局只出 ${pool.length} 題。`;
        } else {
            el.poolInfo.textContent = `共 ${pool.length} 首，每局隨機出 ${state.count} 首，出過的歌會先避開。`;
        }
        el.start.disabled = pool.length === 0;

        setRadio(el.modeList, Core.MODES.map((mode) => [mode, MODE_LABELS[mode]]), state.mode, (value) => {
            state.mode = value;
            save();
            renderSetup();
        });
        el.modeInfo.textContent = MODE_INFO[state.mode];
        setRadio(el.countList, Core.COUNTS.map((count) => [count, `${count} 題`]), state.count, (value) => {
            state.count = value;
            save();
            renderSetup();
        });
        setRadio(el.clipList, Core.CLIPS.map((clip) => [clip, `${clip} 秒`]), state.clip, (value) => {
            state.clip = value;
            save();
            renderSetup();
        });
        setRadio(el.fromList, Core.FROMS.map((from) => [from, FROM_LABELS[from]]), state.from, (value) => {
            state.from = value;
            save();
            renderSetup();
        });
        setRadio(el.afterList, Core.AFTERS.map((after) => [after, AFTER_LABELS[after]]), state.after, (value) => {
            state.after = value;
            save();
            renderSetup();
        });
        el.afterInfo.textContent = AFTER_INFO[state.after];

        renderPhone();
        el.customCount.textContent = state.custom.length ? `${state.custom.length} 首` : "還沒加歌";
        const best = state.best[state.count];
        el.bestInfo.textContent = Number.isInteger(best) ? `${state.count} 題最佳：${best} 分（滿分 ${state.count * Core.BASE_POINTS}）` : "";
    }

    function toggleCat(id) {
        state.cats = state.cats.includes(id) ? state.cats.filter((item) => item !== id) : state.cats.concat(id);
        save();
        renderSetup();
    }

    function saveCustom() {
        const { songs, errors } = Core.parseCustom(el.customInput.value);
        const firstTime = !state.custom.length && songs.length > 0;
        const ids = new Set(songs.map((song) => song.id));
        state.custom = songs;
        // 重新儲存的歌給它再一次機會（例如換了網址）。
        state.broken = state.broken.filter((id) => !ids.has(id));
        if (firstTime && !state.cats.includes(Core.CUSTOM_ID)) {
            state.cats = state.cats.concat(Core.CUSTOM_ID);
        }
        if (!songs.length) {
            state.cats = state.cats.filter((id) => id !== Core.CUSTOM_ID);
        }
        save();
        el.customInput.value = Core.formatCustom(songs);
        const problems = errors.slice(0, 3).map((error) => `第 ${error.line} 行${error.reason}`).join("；");
        const more = errors.length > 3 ? `等 ${errors.length} 行` : "";
        el.customStatus.textContent = `已儲存 ${songs.length} 首。${problems ? `略過：${problems}${more}。` : ""}`;
        renderSetup();
    }

    // ---------- 播放清單匯入 ----------

    function readPlaylist(YT, listId) {
        return new Promise((resolve, reject) => {
            const host = make("div");
            el.importHost.replaceChildren(host);
            let finished = false;
            let poll = 0;
            const done = (error, ids) => {
                if (finished) {
                    return;
                }
                finished = true;
                clearInterval(poll);
                clearTimeout(timer);
                try {
                    playlistPlayer.destroy();
                } catch (destroyError) {
                    // 已經壞掉的播放器不用再清。
                }
                el.importHost.replaceChildren();
                if (error) {
                    reject(error);
                } else {
                    resolve(ids);
                }
            };
            const timer = setTimeout(() => done(new Error("timeout")), LOAD_TIMEOUT);
            const playlistPlayer = new YT.Player(host, {
                width: 200,
                height: 200,
                playerVars: { listType: "playlist", list: listId, controls: 0, origin: location.origin },
                events: {
                    onReady: (event) => {
                        poll = setInterval(() => {
                            const ids = event.target.getPlaylist();
                            if (Array.isArray(ids) && ids.length) {
                                done(null, ids);
                            }
                        }, 300);
                    },
                    onError: () => done(new Error("playlist"))
                }
            });
        });
    }

    // 用 oEmbed 查影片標題與頻道；查不到（多半是不允許嵌入）回傳 null。
    async function fetchVideoInfo(id) {
        try {
            const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
            const response = await fetch(url);
            if (!response.ok) {
                return null;
            }
            return await response.json();
        } catch (error) {
            return null;
        }
    }

    async function fetchInfo(id) {
        const data = await fetchVideoInfo(id);
        return data ? Core.guessTitle(data.title, data.author_name) : null;
    }

    async function mapLimit(items, limit, run) {
        const results = new Array(items.length);
        let next = 0;
        const worker = async () => {
            while (next < items.length) {
                const index = next;
                next += 1;
                results[index] = await run(items[index]);
            }
        };
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
        return results;
    }

    async function importPlaylist() {
        const listId = Core.parsePlaylistId(el.playlistInput.value);
        if (!listId) {
            el.customStatus.textContent = "看不懂播放清單網址：要有「list=」那一段。";
            return;
        }
        el.playlistButton.disabled = true;
        el.customStatus.textContent = "讀取播放清單中…";
        try {
            const YT = await loadApi();
            const ids = await readPlaylist(YT, listId);
            const existing = new Set(Core.parseCustom(el.customInput.value).songs.map((song) => song.id));
            const room = Core.MAX_CUSTOM - existing.size;
            const fresh = ids.filter((id, index) => !existing.has(id) && ids.indexOf(id) === index).slice(0, Math.max(0, room));
            el.customStatus.textContent = `找到 ${ids.length} 首，查詢歌名中…`;
            const infos = await mapLimit(fresh, 6, fetchInfo);
            const lines = [];
            fresh.forEach((id, index) => {
                const info = infos[index];
                if (info) {
                    lines.push([`https://youtu.be/${id}`, info.title, info.artist].filter(Boolean).join(" | "));
                }
            });
            const skipped = fresh.length - lines.length;
            const current = el.customInput.value.replace(/\s+$/, "");
            el.customInput.value = current ? `${current}\n${lines.join("\n")}` : lines.join("\n");
            const notes = [];
            if (skipped) {
                notes.push(`${skipped} 首不能在別的網站播放，已略過`);
            }
            if (ids.length - fresh.length) {
                notes.push(`${ids.length - fresh.length} 首重複、已經在歌單裡或超過 ${Core.MAX_CUSTOM} 首上限`);
            }
            el.customStatus.textContent = `加入 ${lines.length} 首${notes.length ? `（${notes.join("；")}）` : ""}。確認歌名後按「儲存我的歌單」。`;
        } catch (error) {
            el.customStatus.textContent = "讀不到這個播放清單：要是「公開」或「不公開」的清單，而且要連得上 YouTube。";
        } finally {
            el.playlistButton.disabled = false;
        }
    }

    // ---------- 出題 ----------

    function showView(view) {
        el.body.dataset.view = view;
        el.setup.hidden = view !== "setup";
        el.play.hidden = view !== "play";
        el.review.hidden = view !== "review";
        el.body.classList.toggle("is-party", view !== "setup" && partyOn());
        window.scrollTo(0, 0);
    }

    // ---------- YouTube 隨機探索 ----------

    // 拿勾選的歌當起點，讀 YouTube 為它產生的合輯（RD＋影片 ID，約 50 首相關的歌），
    // 隨機挑沒出過、也不在內建歌庫與我的歌單裡的影片，用 oEmbed 查標題判斷歌名。
    async function explore(seeds, count, onProgress) {
        const YT = await loadApi();
        const need = count + EXPLORE_EXTRA;
        const known = Core.allSongs().concat(state.custom);
        const skip = new Set(known.map((song) => song.id).concat(state.played, state.broken));
        const titles = new Set(known.map((song) => Core.normalize(song.title)));
        const found = [];
        let reached = false;
        for (const seed of Core.shuffle(seeds).slice(0, EXPLORE_SEEDS)) {
            if (found.length >= need) {
                break;
            }
            let ids;
            try {
                ids = await readPlaylist(YT, `RD${seed.id}`);
            } catch (error) {
                continue;
            }
            reached = true;
            // 每個起點最多取三分之一，整局才會混到不同起點、不同風格的歌。
            const quota = found.length + Math.ceil(need / 3);
            const fresh = Core.shuffle(ids.filter((id, index) => !skip.has(id) && ids.indexOf(id) === index)).slice(0, need);
            fresh.forEach((id) => skip.add(id));
            const infos = await mapLimit(fresh, 6, fetchVideoInfo);
            fresh.forEach((id, index) => {
                const info = infos[index];
                if (!info || found.length >= Math.min(need, quota)) {
                    return;
                }
                const song = Core.songFromVideo(id, info.title, info.author_name);
                // 同一首歌常有 MV、歌詞版等好幾支影片，歌名相同的只留一支。
                if (song && !titles.has(Core.normalize(song.title))) {
                    titles.add(Core.normalize(song.title));
                    found.push(song);
                }
            });
            onProgress(found.length, need);
        }
        if (!reached) {
            throw new Error("offline");
        }
        return found;
    }

    function showExploreError(seeds, text) {
        setStatus("error", text);
        el.controls.hidden = false;
        el.playButton.disabled = false;
        el.playLabel.textContent = "重試";
        el.continueButton.disabled = true;
        el.jump.disabled = true;
        el.worth.textContent = "";
        el.hint.disabled = true;
        retryExplore = () => startExplore(seeds);
    }

    async function startExplore(seeds) {
        const token = ++exploreToken;
        retryExplore = null;
        game = null;
        question = null;
        showView("play");
        el.progress.textContent = "準備中";
        el.score.textContent = digits(0);
        el.hints.replaceChildren();
        el.controls.hidden = true;
        el.reveal.hidden = true;
        el.answerChoice.hidden = true;
        el.answerType.hidden = true;
        el.answerHost.hidden = true;
        setProgress(0);
        setStatus("loading", "到 YouTube 找歌中…");
        let found;
        try {
            found = await explore(seeds, state.count, (count, need) => {
                if (token === exploreToken) {
                    setStatus("loading", `到 YouTube 找歌中…（${Math.min(count, need)} / ${need}）`);
                }
            });
        } catch (error) {
            if (token === exploreToken) {
                showExploreError(seeds, "連不上 YouTube。確認網路後按「重試」。");
            }
            return;
        }
        if (token !== exploreToken || el.body.dataset.view !== "play") {
            return;
        }
        if (!found.length) {
            showExploreError(seeds, "這次沒找到可以出題的歌。按「重試」換幾首起點再找，或改勾別的歌單。");
            return;
        }
        if (found.length < state.count) {
            showToast(`只找到 ${found.length} 首可以出題的歌，這局出 ${found.length} 題。`);
        }
        beginGame(found, Core.pickSongs(found, state.count, []));
    }

    function startGame() {
        const pool = currentPool();
        if (!pool.length) {
            return;
        }
        if (partyOn() && !Core.cleanPlayers(state.players).length) {
            showToast("玩家名單至少要有一個名字。");
            return;
        }
        if (state.source === "explore") {
            startExplore(pool);
            return;
        }
        beginGame(pool, Core.pickSongs(pool, state.count, state.played));
    }

    function beginGame(pool, picked) {
        retryExplore = null;
        game = {
            pool,
            songs: picked.songs,
            used: new Set(picked.songs.map((song) => song.id)),
            index: 0,
            results: [],
            score: 0,
            mode: state.mode,
            clip: state.clip,
            from: state.from,
            after: state.after,
            count: state.count,
            party: false,
            players: [],
            scores: []
        };
        if (partyOn()) {
            game.party = true;
            game.players = partyPlayers();
            game.scores = game.players.map(() => 0);
        }
        if (picked.forArtists) {
            showToast("為了讓這局的歌手不重複，有幾首出過的歌重新洗進來。");
        } else if (picked.reshuffled) {
            showToast("選的歌單裡沒出過的歌不夠了，出過的歌重新洗進來。");
        }
        showView("play");
        loadQuestion();
    }

    const TAG_LABELS = { loading: "載入中", ready: "等待播放", playing: "播放中", revealed: "公布答案", error: "連線中斷" };

    function setStatus(status, text) {
        el.stage.dataset.status = status;
        el.stageStatus.textContent = text;
        // 舞台左上角的狀態：播放中・第 2 段・5 秒。
        const parts = [TAG_LABELS[status] || ""];
        if (question && question.heard.length && (status === "ready" || status === "playing")) {
            parts.push(`第 ${question.heard.length} 段`, `${game.clip} 秒`);
        }
        el.stageTag.textContent = parts.filter(Boolean).join("・");
    }

    function setProgress(value) {
        el.stage.style.setProperty("--clip", String(value));
    }

    function loadQuestion() {
        if (game.index >= game.songs.length) {
            finish();
            return;
        }
        const song = game.songs[game.index];
        question = {
            song,
            hints: 0,
            hintLevel: song.artist ? 0 : 1,
            continued: 0,
            jumped: 0,
            // 目前這一段（重複時播這段）與聽過的段落起點。
            segStart: 0,
            segEnd: 0,
            heard: [],
            tries: 0,
            played: false,
            done: false,
            start: 0,
            end: 0,
            choices: game.mode === "choice" ? Core.makeChoices(song, game.pool) : [],
            // 手機作答：題目編號（換了手機那邊就清掉上一題的輸入）、看過的提示、各座位的作答、搶答順序、公布後每人的結果。
            seq: ++questionSeq,
            hintTexts: [],
            answers: {},
            typing: {},
            buzz: [],
            judged: new Set(),
            rows: null
        };
        renderQuestion();
        sync();
        setStatus("loading", "載入中…");
        const token = ++loadToken;
        Player.loadVideo(song.id).then(({ duration }) => {
            if (token !== loadToken) {
                return;
            }
            question.duration = duration;
            // 探索來的影片太短（多半是片段）或太長（多半是合輯）就換一首。
            if (song.cat === Core.EXPLORE_ID && (duration < MIN_LENGTH || duration > MAX_LENGTH)) {
                handleLoadError({ code: "length" });
                return;
            }
            question.start = Core.clipStart(duration, game.clip, game.from, song);
            if (question.start >= duration - 1) {
                question.start = Math.max(0, Math.floor(duration - game.clip - 1));
            }
            question.end = Math.min(duration, question.start + game.clip);
            question.segStart = question.start;
            question.segEnd = question.end;
            question.heard = [question.start];
            Player.cue(question.start);
            setStatus("ready", "按「播放片段」聽聽看");
            setControls();
            sync();
            if (game.after === "auto") {
                autoPlay();
            }
        }).catch((error) => {
            if (token !== loadToken || error.cancelled) {
                return;
            }
            handleLoadError(error);
        });
    }

    function handleLoadError(error) {
        const song = question.song;
        const wrongLength = error.code === "length";
        if (BROKEN_CODES.has(error.code) || wrongLength) {
            state.broken = Core.remember(state.broken, song.id, Core.MAX_BROKEN);
            save();
            const reason = wrongLength ? "有一首影片不像一般的歌（太短或太長）" : "有一首歌在這裡不能播放";
            const replacement = Core.pickReplacement(game.pool.filter((item) => !state.broken.includes(item.id)), [...game.used], state.played);
            if (replacement) {
                game.songs[game.index] = replacement;
                game.used.add(replacement.id);
                showToast(`${reason}，自動換一首。`);
            } else {
                game.songs.splice(game.index, 1);
                showToast(`${reason}，也沒有別的歌可以換，少出一題。`);
            }
            loadQuestion();
            return;
        }
        question.failed = true;
        setStatus("error", "連不上 YouTube。確認網路後按「重試」。");
        setControls();
        sync();
    }

    // 只有內建歌庫（../song-quiz/bank.js）的歌能到題庫管理改；我的歌單、隨機探索找到的歌不是題庫的。
    function isBankSong(song) {
        return Boolean(song) && Core.CATEGORIES.some((category) => category.id === song.cat);
    }

    // 歌庫跟猜歌名共用，所以題庫管理的遊戲代號是 song-quiz。
    function openBank(opts) {
        if (STANDALONE) {
            return;
        }
        if (!window.HubBankLink) {
            showToast("讀不到題庫管理的連結，請從工具中心開這一頁。");
            return;
        }
        window.HubBankLink.open("song-quiz", opts);
        showToast("已在新分頁開題庫管理；改完存檔後重新整理這一頁就會用新的歌。");
    }

    function reportSong() {
        const song = question && question.song;
        if (isBankSong(song)) {
            openBank({ table: "songs", item: song.id });
        }
    }

    function renderQuestion() {
        el.progress.textContent = `第 ${game.index + 1} / ${game.songs.length} 題`;
        el.report.hidden = STANDALONE || !isBankSong(question.song);
        el.report.dataset.item = el.report.hidden ? "" : question.song.id;
        el.score.textContent = digits(game.score);
        el.hints.replaceChildren();
        el.controls.hidden = false;
        setProgress(0);
        el.reveal.hidden = true;
        el.hostJudge.hidden = true;
        el.revealActions.hidden = false;
        delete el.stage.dataset.result;
        el.answerChoice.hidden = game.mode !== "choice";
        el.answerType.hidden = game.mode !== "type" || game.party;
        el.answerHost.hidden = game.mode !== "host" && !game.party;
        el.judgePlayers.hidden = true;
        // 舞台版的公布區有標題：手機作答時換成「手機搶答／手機作答」。
        el.hostTitle.textContent = !game.party ? "主持人公布" : game.mode === "host" ? "手機搶答" : "手機作答";
        if (game.party) {
            el.hostNote.textContent = game.mode === "host"
                ? "大家在手機上按「搶答」，「搶答順序」照先後排；先按的人說出歌名，主持人按「公布答案」後點選誰答對。"
                : "大家在自己的手機上作答，這裡只顯示誰送出了。在線的人都送出後自動公布，也可以直接按「公布答案」。";
        } else {
            el.hostNote.textContent = "大家搶答，主持人按「公布答案」後判定有沒有人猜對。有人猜對就得分。";
        }
        el.guess.value = "";
        el.typeInfo.textContent = `可以猜 ${Core.MAX_TRIES} 次。`;
        el.answerChoice.replaceChildren(...question.choices.map((title, index) => {
            const button = make("button", "choice");
            button.type = "button";
            button.dataset.title = title;
            button.append(make("kbd", "", String(index + 1)), make("span", "", title));
            button.addEventListener("click", () => answerChoice(title));
            return button;
        }));
        setControls();
        renderBoard();
    }

    function setControls() {
        const ready = Boolean(question) && question.end > 0 && !question.done;
        const status = el.stage.dataset.status;
        const playing = status === "playing";
        el.playButton.disabled = !(ready || question.failed) || playing;
        if (question.failed) {
            el.playLabel.textContent = "重試";
        } else if (playing) {
            el.playLabel.textContent = "播放中…";
        } else {
            el.playLabel.textContent = question.played ? "↻ 重複" : "▶ 播放片段";
        }
        const canExtend = ready && question.played && !playing;
        el.continueButton.disabled = !canExtend || question.continued >= MAX_EXTRA || question.segEnd + 1 >= question.duration;
        el.jump.disabled = !canExtend || question.jumped >= MAX_EXTRA;
        const used = [
            question.continued ? `繼續播 ${question.continued} 次` : "",
            question.jumped ? `換一段 ${question.jumped} 次` : "",
            question.hintLevel > (question.song.artist ? 0 : 1) ? "看了提示" : ""
        ].filter(Boolean).join("、");
        el.worth.textContent = !question.played
            ? ""
            : `答對可得 ${Core.points(true, question.hints)} 分${used ? `（${used}）` : ""}。重複不扣分；繼續播、換一段、提示每次扣 1 分。`;
        el.hint.disabled = !ready || question.hintLevel >= 2;
        el.answerChoice.querySelectorAll("button").forEach((button) => {
            button.disabled = !ready || game.party;
        });
        el.answerType.querySelectorAll("input, button").forEach((node) => {
            node.disabled = !ready;
        });
        el.hostReveal.disabled = !ready;
    }

    function playClip() {
        if (!question) {
            if (retryExplore) {
                retryExplore();
            }
            return;
        }
        if (question.failed) {
            question.failed = false;
            loadQuestion();
            return;
        }
        if (question.done || !question.end) {
            return;
        }
        question.played = true;
        setStatus("playing", "播放中…");
        setControls();
        Player.playClip(question.segStart, question.segEnd, {
            onTick: (value) => {
                question.progress = value;
                setProgress(value);
            },
            onDone: () => {
                if (question && !question.done) {
                    setStatus("ready", "猜到了嗎？可以重複、繼續播，或換一段聽聽看。");
                    setControls();
                }
            },
            onError: (error) => {
                if (question && !question.done) {
                    handleLoadError(error);
                }
            }
        });
    }

    // 繼續播：從剛剛停下的地方往下播一段。
    function continueClip() {
        if (!question || el.continueButton.disabled) {
            return;
        }
        question.continued += 1;
        question.hints += 1;
        question.segStart = question.segEnd;
        question.segEnd = Math.min(question.duration, question.segStart + game.clip);
        question.heard.push(question.segStart);
        playClip();
        sync();
    }

    // 換一段：跳到歌曲裡還沒聽過的另一個段落。
    function jumpClip() {
        if (!question || el.jump.disabled) {
            return;
        }
        question.jumped += 1;
        question.hints += 1;
        question.segStart = Core.nextSegment(question.duration, game.clip, question.heard);
        question.segEnd = Math.min(question.duration, question.segStart + game.clip);
        question.heard.push(question.segStart);
        playClip();
        sync();
    }

    function showHint() {
        if (!question || el.hint.disabled) {
            return;
        }
        const song = question.song;
        const text = question.hintLevel === 0 ? `歌手：${song.artist}` : Core.hintText(song.title);
        question.hintLevel += 1;
        question.hints += 1;
        question.hintTexts.push(text);
        el.hints.append(make("span", "hint-chip", text));
        setControls();
        sync();
    }

    function answerChoice(title) {
        if (!question || question.done || !question.end || game.party) {
            return;
        }
        const correct = Core.normalize(title) === Core.normalize(question.song.title);
        el.answerChoice.querySelectorAll("button").forEach((button) => {
            const isAnswer = Core.normalize(button.dataset.title) === Core.normalize(question.song.title);
            button.dataset.result = isAnswer ? "answer" : button.dataset.title === title ? "wrong" : "";
        });
        reveal(correct, title);
    }

    function answerType(event) {
        event.preventDefault();
        if (!question || question.done) {
            return;
        }
        const guess = el.guess.value.trim();
        if (!guess) {
            el.guess.focus();
            return;
        }
        if (Core.isCorrect(guess, question.song.title)) {
            reveal(true, guess);
            return;
        }
        question.tries += 1;
        if (question.tries >= Core.MAX_TRIES) {
            reveal(false, guess);
            return;
        }
        el.typeInfo.textContent = `「${guess}」不對喔，還可以再猜 ${Core.MAX_TRIES - question.tries} 次。`;
        el.guess.select();
    }

    function reveal(correct, answer) {
        question.done = true;
        question.answer = answer || "";
        const song = question.song;
        state.played = Core.remember(state.played, song.id, Core.MAX_PLAYED);
        save();
        setStatus("revealed", "");
        Player.playFrom(question.segStart);
        setControls();
        el.controls.hidden = true;
        el.answerType.hidden = true;
        el.answerHost.hidden = true;
        el.revealTitle.textContent = song.title;
        el.revealArtist.textContent = song.artist;
        el.revealVideo.hidden = !song.video;
        el.revealVideo.textContent = song.video ? `YouTube 標題：${song.video}` : "";
        el.keep.hidden = song.cat !== Core.EXPLORE_ID;
        setKeepButton(song);
        el.revealLink.href = youtubeUrl(song, question.segStart);
        el.reveal.hidden = false;
        el.reveal.scrollIntoView({ block: "nearest", behavior: "smooth" });
        if (game.party) {
            revealParty();
            return;
        }
        if (correct === null) {
            // 主持人模式：先公布，再判定。
            el.revealResult.textContent = "答案是";
            el.revealResult.dataset.result = "";
            el.hostJudge.hidden = false;
            el.revealActions.hidden = true;
            el.judgeRight.focus();
            return;
        }
        record(correct);
    }

    function setKeepButton(song) {
        const kept = state.custom.some((item) => item.id === song.id);
        el.keep.disabled = kept;
        el.keep.textContent = kept ? "已在我的歌單" : "＋ 加入我的歌單";
    }

    // 探索到喜歡的歌可以收進我的歌單，下次從歌單出題也會出。
    function keepSong() {
        const song = question && question.song;
        if (!song || song.cat !== Core.EXPLORE_ID || state.custom.some((item) => item.id === song.id)) {
            return;
        }
        if (state.custom.length >= Core.MAX_CUSTOM) {
            showToast(`我的歌單最多 ${Core.MAX_CUSTOM} 首，已經滿了。`);
            return;
        }
        state.custom = state.custom.concat({ id: song.id, title: song.title, artist: song.artist, cat: Core.CUSTOM_ID });
        save();
        el.customInput.value = Core.formatCustom(state.custom);
        setKeepButton(song);
        showToast(`已把「${song.title}」加入我的歌單，歌名不對可以到設定畫面修改。`);
    }

    function record(correct) {
        const gained = Core.points(correct, question.hints);
        game.score += gained;
        game.results.push({ song: question.song, correct, points: gained, answer: question.answer, start: question.segStart });
        el.score.textContent = digits(game.score);
        el.revealResult.dataset.result = correct ? "correct" : "wrong";
        // 答對時舞台框亮金色、灑紙花；分數面板閃一下。
        el.stage.dataset.result = correct ? "correct" : "wrong";
        el.score.classList.remove("bump");
        void el.score.offsetWidth;
        el.score.classList.toggle("bump", gained > 0);
        if (correct) {
            el.revealResult.textContent = `答對！+${gained} 分`;
        } else if (game.mode === "type" && question.answer) {
            el.revealResult.textContent = `沒猜到（最後猜「${question.answer}」）`;
        } else if (game.mode === "host") {
            el.revealResult.textContent = "沒人猜對";
        } else {
            el.revealResult.textContent = question.answer ? "答錯了" : "沒猜到";
        }
        afterRecord();
    }

    // 記好分數之後：顯示「下一題」，設定是自動播下一首時開始倒數。
    function afterRecord() {
        el.hostJudge.hidden = true;
        el.judgePlayers.hidden = true;
        el.revealActions.hidden = false;
        el.nextLabel.textContent = game.index + 1 >= game.songs.length ? "看結果" : "下一題";
        el.next.focus();
        if (game.after === "auto") {
            startAutoNext();
        }
    }

    // ---------- 自動播下一首 ----------

    function startAutoNext() {
        stopAutoNext();
        const last = game.index + 1 >= game.songs.length;
        const delay = game.party ? PARTY_AUTO_DELAY : AUTO_DELAY;
        el.autoText.textContent = `${delay / 1000} 秒後${last ? "看結果" : "播下一首"}`;
        el.autoNext.style.setProperty("--auto-delay", `${delay}ms`);
        el.autoNext.hidden = false;
        el.stay.hidden = false;
        // 重新開始進度條動畫。
        el.autoFill.style.animation = "none";
        void el.autoFill.offsetWidth;
        el.autoFill.style.animation = "";
        autoTimer = setTimeout(() => {
            autoTimer = 0;
            nextQuestion();
        }, delay);
    }

    function stopAutoNext() {
        clearTimeout(autoTimer);
        autoTimer = 0;
        el.autoNext.hidden = true;
        el.stay.hidden = true;
    }

    // 停在這題：取消倒數，MV 繼續放，自己按「下一題」再換。
    function stayHere() {
        if (!autoTimer) {
            return;
        }
        stopAutoNext();
        el.next.focus();
    }

    // 自動播放片段；瀏覽器擋住有聲自動播放時（多半是手機），改回等使用者按播放。
    function autoPlay() {
        const token = loadToken;
        question.progress = 0;
        playClip();
        setTimeout(() => {
            if (token === loadToken && question && !question.done && el.stage.dataset.status === "playing" && !question.progress) {
                Player.stop();
                question.played = false;
                setStatus("ready", "瀏覽器沒讓它自動播放，請按「播放片段」。");
                setControls();
            }
        }, AUTOPLAY_STALL);
    }

    function nextQuestion() {
        if (!question || !question.done || !el.hostJudge.hidden) {
            return;
        }
        stopAutoNext();
        Player.stop();
        game.index += 1;
        loadQuestion();
    }

    function finish() {
        loadToken += 1;
        stopAutoNext();
        Player.stop();
        question = null;
        const results = game.results;
        if (!results.length) {
            game = null;
            showView("setup");
            renderSetup();
            sync();
            return;
        }
        el.reviewRank.hidden = !game.party;
        if (game.party) {
            finishParty(results);
            return;
        }
        const right = results.filter((item) => item.correct).length;
        el.reviewScoreLabel.textContent = "總分";
        el.reviewScore.textContent = digits(game.score);
        el.reviewSummary.textContent = `猜對 ${right} / ${results.length} 首，得 ${game.score} 分`;
        delete el.reviewBest.dataset.record;
        const complete = results.length === game.count;
        const best = state.best[game.count];
        if (!complete) {
            el.reviewBest.textContent = "提早結束的局不列入最佳紀錄。";
        } else if (!Number.isInteger(best) || game.score > best) {
            state.best[game.count] = game.score;
            save();
            el.reviewBest.textContent = Number.isInteger(best) ? `新紀錄！${game.count} 題之前最好是 ${best} 分。` : `${game.count} 題的第一筆紀錄。`;
            el.reviewBest.dataset.record = "new";
        } else {
            el.reviewBest.textContent = `${game.count} 題最佳：${best} 分。`;
        }
        el.reviewList.replaceChildren(...results.map((item, index) => {
            const row = make("li", "review-item");
            row.dataset.result = item.correct ? "correct" : "wrong";
            const song = make("div", "review-song");
            const meta = [item.song.artist, Core.categoryName(item.song.cat)].filter(Boolean).join("・");
            song.append(make("b", "", item.song.title), make("small", "", meta));
            row.append(
                make("span", "review-no", String(index + 1).padStart(2, "0")),
                song,
                make("span", "review-state", item.correct ? "答對" : "答錯"),
                make("span", "review-mark", item.correct ? `+${item.points}` : "0"),
                reviewLink(item)
            );
            return row;
        }));
        showView("review");
        el.again.focus();
    }

    function endGame() {
        if (!game) {
            // 還在找歌時按結束：放棄這次探索，回到設定。
            exploreToken += 1;
            retryExplore = null;
            showView("setup");
            renderSetup();
            sync();
            return;
        }
        if (game.results.length && !window.confirm("結束這局？已經作答的題目會計分。")) {
            return;
        }
        finish();
    }

    // ---------- 手機作答（聚會手機服務） ----------

    function partyOn() {
        return served && state.phone;
    }

    // 開始時的玩家：沒有手機認領的「玩家 N」只是預留的格子，拿掉；全部都是預留的就照原樣。
    function partyPlayers() {
        const names = Core.cleanPlayers(state.players);
        const joined = window.PartyHost.joined(partyState);
        const kept = names.filter((name) => !/^玩家\s*\d+$/.test(name) || joined.has(name));
        return kept.length ? kept : names;
    }

    function initParty() {
        if (!served) {
            return;
        }
        const carry = window.PartyHost.takeCarry();
        if (carry) {
            state = withParty(carry);
            save();
        }
        link = window.PartyHost.connect(GAME_ID, (next) => {
            if (next) {
                partyState = next;
                onParty();
            }
        }, onPartyJoin);
        sync();
    }

    function renderPhone() {
        const on = state.phone;
        el.phoneMode.setAttribute("aria-checked", String(on));
        el.phoneNone.hidden = on;
        el.phoneOn.hidden = !on;
        el.phoneOn.classList.toggle("is-split", on);
        el.setup.classList.toggle("has-phone", on);
        el.phoneReady.hidden = !(on && served);
        el.phoneOff.hidden = !(on && !served);
        if (on) {
            renderPlayers();
        }
        if (on && served) {
            loadQr();
            renderJoined();
        }
    }

    async function loadQr() {
        if (qrLoaded || !link) {
            return;
        }
        qrLoaded = true;
        try {
            const info = await link.info();
            if (info.qr && info.qr.length) {
                el.qrBox.innerHTML = info.qr[0];
                el.qrUrl.textContent = info.urls[0];
            } else {
                el.qrBox.textContent = "找不到區網位址，請確認電腦有連 Wi-Fi";
            }
        } catch (error) {
            qrLoaded = false;
            el.qrBox.textContent = error.message;
        }
    }

    function renderPlayers(focusIndex) {
        const showStatus = partyOn();
        const joined = window.PartyHost ? window.PartyHost.joined(partyState) : new Set();
        el.playerList.replaceChildren(...state.players.map((name, index) => {
            const row = make("div", "player-tag");
            const input = make("input", "player-input");
            input.type = "text";
            input.value = name;
            input.maxLength = Core.MAX_NAME;
            input.placeholder = `玩家 ${index + 1}`;
            input.setAttribute("aria-label", `第 ${index + 1} 位玩家`);
            input.addEventListener("input", () => {
                state.players[index] = input.value;
                save();
            });
            input.addEventListener("change", () => {
                state.players[index] = Core.cleanName(input.value);
                input.value = state.players[index];
                save();
                sync();
            });
            input.addEventListener("keydown", (event) => {
                if (event.key === "Enter" && !event.isComposing) {
                    event.preventDefault();
                    input.blur();
                }
            });
            const status = make("small", "player-status");
            status.hidden = !showStatus;
            const on = joined.has(Core.cleanName(name));
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
            const remove = make("button", "player-remove", "×");
            remove.type = "button";
            remove.setAttribute("aria-label", `移除 ${name || `第 ${index + 1} 位`}`);
            remove.disabled = state.players.length <= Core.MIN_PLAYERS;
            remove.addEventListener("click", () => {
                state.players.splice(index, 1);
                save();
                renderPlayers(Math.min(index, state.players.length - 1));
                renderJoined();
                sync();
            });
            row.append(input, status, remove);
            return row;
        }));
        el.playerNote.textContent = `${state.players.length} 人（最多 ${Core.MAX_PLAYERS}）`;
        // 名單排到第 4 列（10 人以上）時收起加入說明，寬螢幕設定頁才放得進一個畫面。
        el.phoneHint.hidden = !showStatus || state.players.length > 9;
        el.addPlayer.disabled = state.players.length >= Core.MAX_PLAYERS;
        if (focusIndex !== undefined && focusIndex >= 0) {
            const input = el.playerList.querySelectorAll("input")[focusIndex];
            if (input) {
                input.focus();
            }
        }
    }

    // 名單上標「已加入／未加入」與人數（照名字比對，名單順序變了也對得上）。
    function renderJoined() {
        if (!partyOn()) {
            return;
        }
        const joined = window.PartyHost.joined(partyState);
        const names = Core.cleanPlayers(state.players);
        const count = names.filter((name) => joined.has(name)).length;
        el.joinedCount.textContent = `已加入 ${count}／${names.length} 支手機`;
        el.playerList.querySelectorAll(".player-tag").forEach((row, index) => {
            const status = row.querySelector(".player-status");
            const on = joined.has(Core.cleanName(state.players[index] || ""));
            status.textContent = on ? "已加入" : "未加入";
            status.classList.toggle("is-on", on);
        });
    }

    // 手機自己輸入名字加入：頂替名單裡沒人用的空白或「玩家 N」，沒有就加在最後；開始後不收。
    function onPartyJoin(request) {
        if (el.body.dataset.view !== "setup" || !state.phone) {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const names = Core.cleanPlayers(state.players);
        const free = window.PartyHost.freeSlots(names, partyState);
        const result = window.PartyHost.checkJoin(Core.cleanName(request.name), names, Core.MAX_PLAYERS + free.length);
        if (result.error) {
            return result;
        }
        if (free.length) {
            names[free[0]] = result.name;
        } else if (names.length >= Core.MAX_PLAYERS) {
            return { error: `人數已滿（最多 ${Core.MAX_PLAYERS} 人）` };
        } else {
            names.push(result.name);
        }
        state.players = names;
        save();
        renderPlayers();
        renderJoined();
        sync();
        showToast(`${result.name} 用手機加入了`);
        return result;
    }

    function qidOf() {
        return question ? `q${question.seq}` : "";
    }

    function sync() {
        if (!link) {
            return;
        }
        clearTimeout(syncTimer);
        syncTimer = setTimeout(pushNow, 0);
    }

    function partyPhase() {
        if (!game) {
            return "loading";
        }
        if (game.finished) {
            return "finished";
        }
        if (!question) {
            return "loading";
        }
        if (question.done) {
            return "revealed";
        }
        return question.end > 0 && !question.failed ? "answering" : "loading";
    }

    // 送給手機的公開狀態：答案只在公布後才放進來，各人送了什麼也只在公布後才有。
    function publicView() {
        const phase = partyPhase();
        const view = { phase, mode: game ? game.mode : state.mode };
        if (!game) {
            return view;
        }
        Object.assign(view, { round: Math.min(game.index + 1, game.songs.length), rounds: game.songs.length, scores: game.scores.slice() });
        if (phase === "finished") {
            view.standings = game.standings;
            return view;
        }
        if (!question) {
            return view;
        }
        view.worth = Core.points(true, question.hints);
        view.hints = question.hintTexts.slice();
        if (game.mode === "choice") {
            view.choices = question.choices.slice();
        }
        if (game.mode === "host") {
            view.buzz = Core.buzzOrder(question.buzz);
        }
        if (phase === "revealed") {
            view.answer = { title: question.song.title, artist: question.song.artist };
            view.judged = Boolean(question.rows);
            if (question.rows) {
                view.rows = question.rows;
            }
        }
        return view;
    }

    // 打字作答：每人自己的猜測次數與對錯只給自己。
    function privateView() {
        const result = {};
        if (!game || !question || game.mode !== "type") {
            return result;
        }
        Object.entries(question.typing).forEach(([seat, item]) => {
            result[seat] = { tries: item.tries, left: Math.max(0, Core.MAX_TRIES - item.tries), wrong: item.wrong.slice(-Core.MAX_TRIES), correct: item.correct, done: item.done };
        });
        return result;
    }

    function pushNow() {
        const view = el.body.dataset.view;
        if (view === "setup" || !partyOn() || !game || !game.party) {
            const names = Core.cleanPlayers(state.players);
            const phase = partyOn() ? (view === "setup" ? "setup" : "loading") : "off";
            // 開了手機作答、還在設定名單時，手機可以自己輸入名字加入。
            const join = partyOn() && view === "setup" ? { max: Core.MAX_PLAYERS } : null;
            link.push({ phase, qid: "", accepting: false, once: false, seats: names.map((name) => ({ name })), public: { phase, mode: state.mode }, join });
            return;
        }
        const pub = publicView();
        link.push({
            phase: pub.phase,
            qid: qidOf(),
            accepting: pub.phase === "answering",
            once: game.mode !== "type",
            seats: (game.players.length ? game.players : Core.cleanPlayers(state.players)).map((name) => ({ name })),
            public: pub,
            private: privateView(),
            join: null
        });
    }

    function onParty() {
        if (el.body.dataset.view === "setup") {
            renderJoined();
            return;
        }
        if (!game || !game.party || !question) {
            return;
        }
        if (!question.done && question.end > 0 && !question.failed && partyState.inputs) {
            const qid = qidOf();
            let changed = false;
            for (const [key, item] of Object.entries(partyState.inputs)) {
                if (!item || item.qid !== qid) {
                    continue;
                }
                const mark = `${qid}|${key}|${item.at}`;
                if (applied.has(mark)) {
                    continue;
                }
                applied.add(mark);
                if (takeInput(Number(key), item)) {
                    changed = true;
                }
            }
            if (changed) {
                sync();
                if (allDone()) {
                    reveal(null, "");
                    return;
                }
            }
        }
        renderBoard();
    }

    // 收一筆手機輸入；有改變回傳 true。
    function takeInput(seat, item) {
        if (!Number.isInteger(seat) || seat < 0 || seat >= game.players.length) {
            return false;
        }
        if (game.mode === "choice") {
            const value = typeof item.value === "string" ? item.value : "";
            if (question.answers[seat] || !question.choices.includes(value)) {
                return false;
            }
            question.answers[seat] = { value, hints: question.hints };
            return true;
        }
        if (game.mode === "type") {
            const guess = Array.from(typeof item.value === "string" ? item.value.trim() : "").slice(0, 60).join("");
            const typing = question.typing[seat] || { tries: 0, wrong: [], correct: false, done: false, hints: 0, answer: "" };
            if (!guess || typing.done) {
                return false;
            }
            typing.tries += 1;
            typing.answer = guess;
            if (Core.isCorrect(guess, question.song.title)) {
                typing.correct = true;
                typing.done = true;
                typing.hints = question.hints;
            } else {
                typing.wrong.push(guess);
                typing.done = typing.tries >= Core.MAX_TRIES;
            }
            question.typing[seat] = typing;
            return true;
        }
        if (question.buzz.some((entry) => entry.seat === seat)) {
            return false;
        }
        question.buzz.push({ seat, at: Number(item.at) || 0 });
        return true;
    }

    function seatDone(seat) {
        if (game.mode === "choice") {
            return Boolean(question.answers[seat]);
        }
        return Boolean(question.typing[seat] && question.typing[seat].done);
    }

    // 四選一、打字：在線的人都送出（打字是答對或猜完）就自動公布。
    function allDone() {
        if (game.mode === "host") {
            return false;
        }
        const joined = window.PartyHost.joined(partyState);
        const online = game.players.map((name, seat) => (joined.has(name) ? seat : -1)).filter((seat) => seat >= 0);
        return online.length > 0 && online.every(seatDone);
    }

    // 公布：四選一、打字直接對答案計分；主持人公布（搶答）先露出答案，再由主持人點選誰答對。
    function revealParty() {
        stopAutoNext();
        if (game.mode === "choice") {
            el.answerChoice.querySelectorAll("button").forEach((button) => {
                button.dataset.result = Core.normalize(button.dataset.title) === Core.normalize(question.song.title) ? "answer" : "";
            });
        }
        if (game.mode === "host") {
            el.revealResult.textContent = "答案是";
            el.revealResult.dataset.result = "";
            el.hostJudge.hidden = false;
            el.revealActions.hidden = true;
            el.judgePlayers.hidden = false;
            renderJudge();
            renderBoard();
            sync();
            return;
        }
        const title = question.song.title;
        const rows = game.players.map((name, seat) => {
            if (game.mode === "choice") {
                const pick = question.answers[seat];
                const correct = Boolean(pick) && Core.normalize(pick.value) === Core.normalize(title);
                return { seat, sent: Boolean(pick), correct, points: Core.points(correct, pick ? pick.hints : 0), answer: pick ? pick.value : "" };
            }
            const typing = question.typing[seat];
            const correct = Boolean(typing && typing.correct);
            return { seat, sent: Boolean(typing && typing.tries), correct, points: Core.points(correct, typing ? typing.hints : 0), answer: typing ? typing.answer : "" };
        });
        settleParty(rows);
    }

    function judgeCandidates() {
        const order = Core.buzzOrder(question.buzz);
        return order.concat(game.players.map((name, seat) => seat).filter((seat) => !order.includes(seat)));
    }

    function renderJudge() {
        const order = Core.buzzOrder(question.buzz);
        el.judgePlayers.replaceChildren(...judgeCandidates().map((seat, index) => {
            const button = make("button");
            button.type = "button";
            button.dataset.seat = String(seat);
            button.setAttribute("aria-pressed", String(question.judged.has(seat)));
            const rank = order.indexOf(seat);
            if (rank >= 0) {
                button.append(make("small", "", `第 ${rank + 1}`));
            }
            button.append(game.players[seat]);
            if (index < 9) {
                button.title = `按 ${index + 1} 選取`;
            }
            button.addEventListener("click", () => toggleJudge(index));
            return button;
        }));
        const picked = [...question.judged].map((seat) => game.players[seat]);
        if (picked.length) {
            el.judgeRightLabel.textContent = `${picked.join("、")} 答對`;
        } else if (order.length) {
            el.judgeRightLabel.textContent = `${game.players[order[0]]} 答對`;
        } else {
            el.judgeRightLabel.textContent = "先點選誰答對";
        }
        el.judgeRight.disabled = !picked.length && !order.length;
    }

    function toggleJudge(index) {
        const seat = judgeCandidates()[index];
        if (seat === undefined || question.rows) {
            return;
        }
        if (question.judged.has(seat)) {
            question.judged.delete(seat);
        } else {
            question.judged.add(seat);
        }
        renderJudge();
    }

    // 主持人判定：沒點選人時，「答對」給第一個按搶答的人。
    function judgeParty(correct) {
        if (question.rows) {
            return;
        }
        const order = Core.buzzOrder(question.buzz);
        let winners = new Set();
        if (correct) {
            winners = question.judged.size ? new Set(question.judged) : new Set(order.slice(0, 1));
            if (!winners.size) {
                return;
            }
        }
        const rows = game.players.map((name, seat) => {
            const right = winners.has(seat);
            const rank = order.indexOf(seat);
            return { seat, sent: rank >= 0, correct: right, points: Core.points(right, question.hints), answer: rank >= 0 ? `第 ${rank + 1} 個按` : "" };
        });
        settleParty(rows);
    }

    function settleParty(rows) {
        rows.forEach((row) => {
            game.scores[row.seat] += row.points;
        });
        question.rows = rows;
        const right = rows.filter((row) => row.correct);
        game.results.push({ song: question.song, correct: right.length > 0, right: right.length, points: 0, answer: "", start: question.segStart });
        el.revealResult.dataset.result = right.length ? "correct" : "wrong";
        el.revealResult.textContent = right.length
            ? `${right.map((row) => game.players[row.seat]).join("、")} 答對`
            : game.mode === "host" ? "沒人猜對" : "沒人答對";
        renderBoard();
        sync();
        afterRecord();
    }

    function renderBoard() {
        const show = Boolean(game && game.party && question);
        el.partyBoard.hidden = !show;
        if (!show) {
            return;
        }
        const joined = window.PartyHost.joined(partyState);
        const order = Core.buzzOrder(question.buzz);
        const host = game.mode === "host";
        el.partyTitle.textContent = host ? "搶答順序" : "大家的作答";
        el.buzzList.hidden = !host;
        if (host) {
            if (order.length) {
                el.buzzList.replaceChildren(...order.map((seat, index) => {
                    const item = make("li");
                    item.append(make("span", "buzz-rank", String(index + 1)), game.players[seat]);
                    return item;
                }));
            } else {
                el.buzzList.replaceChildren(make("li", "buzz-empty", question.done ? "沒有人按搶答" : "還沒有人按搶答"));
            }
        }
        let sent = 0;
        let online = 0;
        el.partyList.replaceChildren(...game.players.map((name, seat) => {
            const item = make("li", "party-item");
            const isOnline = joined.has(name);
            online += isOnline ? 1 : 0;
            let tone;
            let text;
            const row = question.rows ? question.rows[seat] : null;
            if (row) {
                tone = row.correct ? "correct" : row.sent ? "wrong" : "none";
                text = row.correct ? `答對 +${row.points}` : row.sent ? (host ? "沒答對" : "答錯") : (host ? "沒搶答" : "沒作答");
                if (row.answer) {
                    text += `・${row.answer}`;
                }
            } else if (host) {
                const rank = order.indexOf(seat);
                tone = rank >= 0 ? "sent" : isOnline ? "wait" : "offline";
                text = rank >= 0 ? `第 ${rank + 1} 個按` : isOnline ? "還沒按" : "未連線";
            } else if (seatDone(seat)) {
                tone = "sent";
                text = "已送出";
            } else {
                tone = isOnline ? "wait" : "offline";
                text = isOnline ? "作答中" : "未連線";
            }
            if (tone === "sent") {
                sent += 1;
            }
            item.dataset.state = tone;
            item.dataset.seat = String(seat);
            item.append(make("span", "party-name", name), make("span", "party-score", `${game.scores[seat]} 分`), make("span", "party-state", text));
            return item;
        }));
        if (question.rows) {
            const right = question.rows.filter((row) => row.correct).length;
            el.partyCount.textContent = `${right}／${game.players.length} 人答對`;
        } else if (host) {
            el.partyCount.textContent = `${order.length} 人按了搶答・在線 ${online} 人`;
        } else {
            el.partyCount.textContent = `已送出 ${sent}／${online} 位在線`;
        }
    }

    // 結算的歌曲連結（單人與手機作答共用）。
    function reviewLink(item) {
        const songLink = make("a", "review-link", "YouTube ↗");
        songLink.href = youtubeUrl(item.song, item.start);
        songLink.target = "_blank";
        songLink.rel = "noopener";
        songLink.setAttribute("aria-label", `在 YouTube 開啟「${item.song.title}」`);
        return songLink;
    }

    function finishParty(results) {
        const ranking = Core.rankPlayers(game.players, game.scores);
        game.standings = ranking.map((row) => ({ seat: row.seat, name: row.name, score: row.score, rank: row.rank }));
        game.finished = true;
        const top = ranking.filter((row) => row.rank === 1 && row.score > 0).map((row) => row.name);
        // 數字面板改顯示最高分；排名用點歌榜的樣子列在下面。
        el.reviewScoreLabel.textContent = "最高分";
        el.reviewScore.textContent = digits(ranking.length ? ranking[0].score : 0);
        delete el.reviewBest.dataset.record;
        el.reviewSummary.textContent = top.length ? `${top.join("、")} 拿下第一名！` : "這局沒有人得分";
        el.reviewBest.textContent = `共 ${results.length} 首、${game.players.length} 位玩家。手機作答的局不列入最佳紀錄。`;
        el.reviewRank.replaceChildren(...ranking.map((row) => {
            const item = make("li");
            item.dataset.rank = String(row.rank);
            item.dataset.seat = String(row.seat);
            item.dataset.top = String(row.rank === 1 && row.score > 0);
            item.append(make("span", "rank-no", `第 ${row.rank} 名`), make("span", "rank-name", row.name), make("span", "rank-score", `${row.score} 分`));
            return item;
        }));
        el.reviewList.replaceChildren(...results.map((item, index) => {
            const row = make("li", "review-item");
            row.dataset.result = item.correct ? "correct" : "wrong";
            const song = make("div", "review-song");
            const meta = [item.song.artist, Core.categoryName(item.song.cat)].filter(Boolean).join("・");
            song.append(make("b", "", item.song.title), make("small", "", meta));
            row.append(
                make("span", "review-no", String(index + 1).padStart(2, "0")),
                song,
                make("span", "review-state", item.correct ? "有人答對" : "沒人答對"),
                make("span", "review-mark", `${item.right}／${game.players.length} 人`),
                reviewLink(item)
            );
            return row;
        }));
        showView("review");
        el.again.focus();
        sync();
    }

    // ---------- 事件 ----------

    el.allCats.addEventListener("click", () => {
        state.cats = Core.CATEGORIES.map((category) => category.id).concat(state.custom.length ? [Core.CUSTOM_ID] : []);
        save();
        renderSetup();
    });
    el.clearCats.addEventListener("click", () => {
        state.cats = [];
        save();
        renderSetup();
    });
    el.customSave.addEventListener("click", saveCustom);
    el.customEdit.addEventListener("click", openCustom);
    el.customClose.addEventListener("click", () => el.customPanel.close());
    el.playlistButton.addEventListener("click", importPlaylist);
    el.playlistInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            importPlaylist();
        }
    });
    if (el.bank) {
        el.bank.addEventListener("click", () => openBank({ table: "songs" }));
    }
    el.report.addEventListener("click", reportSong);
    el.start.addEventListener("click", startGame);
    el.playButton.addEventListener("click", playClip);
    el.continueButton.addEventListener("click", continueClip);
    el.jump.addEventListener("click", jumpClip);
    el.hint.addEventListener("click", showHint);
    el.answerType.addEventListener("submit", answerType);
    el.giveUp.addEventListener("click", giveUp);
    el.hostReveal.addEventListener("click", hostReveal);
    el.judgeRight.addEventListener("click", () => judge(true));
    el.judgeWrong.addEventListener("click", () => judge(false));
    el.stay.addEventListener("click", stayHere);
    document.querySelectorAll(".shortcut-open").forEach((button) => button.addEventListener("click", openShortcuts));
    el.shortcutClose.addEventListener("click", () => el.shortcutPanel.close());
    // 點對話框外面的灰色區域也關閉。
    el.shortcutPanel.addEventListener("click", (event) => {
        if (event.target === el.shortcutPanel) {
            el.shortcutPanel.close();
        }
    });
    el.next.addEventListener("click", nextQuestion);
    el.keep.addEventListener("click", keepSong);
    el.end.addEventListener("click", endGame);
    el.again.addEventListener("click", startGame);
    el.back.addEventListener("click", goBack);
    el.phoneMode.addEventListener("click", () => {
        state.phone = !state.phone;
        save();
        renderSetup();
        sync();
    });
    el.addPlayer.addEventListener("click", () => {
        if (state.players.length >= Core.MAX_PLAYERS) {
            return;
        }
        state.players.push("");
        save();
        renderPlayers(state.players.length - 1);
        renderJoined();
    });
    el.partyLaunch.addEventListener("click", () => {
        const carry = { ...state, phone: true, players: state.players.map(Core.cleanName) };
        const go = () => window.PartyHost.launch(el.partyLaunch, GAME_ID, el.partyMessage, carry);
        if (!window.PartyHost) {
            el.partyMessage.textContent = "讀不到聚會手機服務的程式（party/client.js），請從工具中心重新開這一頁。";
            return;
        }
        if (window.HubServices) {
            go();
            return;
        }
        // 工具中心的服務開關（services.js）只在 8765 有，用到時才載入。
        const script = document.createElement("script");
        script.src = "../../assets/services.js";
        script.onload = go;
        script.onerror = go;
        document.head.append(script);
    });

    // ---------- 快速鍵 ----------

    function giveUp() {
        if (question && !question.done && game.mode === "type" && !game.party && !el.giveUp.disabled) {
            reveal(false, "");
        }
    }

    function hostReveal() {
        if (question && !question.done && (game.mode === "host" || game.party) && !el.hostReveal.disabled) {
            reveal(null, "");
        }
    }

    function judge(correct) {
        if (!question || !question.done || el.hostJudge.hidden) {
            return;
        }
        if (game.party) {
            judgeParty(correct);
            return;
        }
        record(correct);
    }

    function focusGuess() {
        if (question && !question.done && game.mode === "type" && !game.party && !el.guess.disabled) {
            el.guess.focus();
        }
    }

    function goBack() {
        game = null;
        showView("setup");
        renderSetup();
        sync();
    }

    // 我的歌單用對話框編輯；打開時文字框換回目前存好的內容，沒按儲存的修改就不留。
    function openCustom() {
        if (!el.customPanel.open) {
            el.customInput.value = Core.formatCustom(state.custom);
            el.customStatus.textContent = "";
            el.customPanel.showModal();
        }
    }

    function openShortcuts() {
        if (!el.shortcutPanel.open) {
            el.shortcutPanel.showModal();
        }
    }

    const PLAY_KEYS = {
        h: showHint,
        c: continueClip,
        n: jumpClip,
        g: giveUp,
        a: hostReveal,
        o: () => judge(true),
        x: () => judge(false),
        s: stayHere,
        q: endGame,
        "/": focusGuess
    };

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || el.shortcutPanel.open || el.customPanel.open) {
            return;
        }
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
            // 在輸入框裡字母是打字用的；Esc 離開輸入框，快速鍵就能用。
            if (event.key === "Escape" && target === el.guess) {
                event.preventDefault();
                target.blur();
            }
            return;
        }
        if (event.key === "?") {
            event.preventDefault();
            openShortcuts();
            return;
        }
        if (event.repeat) {
            return;
        }
        // 焦點在按鈕或連結上時，空白鍵與 Enter 交給那個按鈕自己處理，避免按一次觸發兩件事。
        const onControl = target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement || (target instanceof HTMLElement && target.tagName === "SUMMARY");
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        const view = el.body.dataset.view;
        if (view === "setup") {
            if (key === "Enter" && !onControl && !el.start.disabled) {
                event.preventDefault();
                startGame();
            } else if (key === "e") {
                event.preventDefault();
                openBank({ table: "songs" });
            }
            return;
        }
        if (view === "review") {
            if (key === "Enter" && !onControl) {
                event.preventDefault();
                startGame();
            } else if (key === "b") {
                event.preventDefault();
                goBack();
            }
            return;
        }
        if (event.code === "Space") {
            if (!onControl) {
                event.preventDefault();
                if (!el.playButton.disabled) {
                    playClip();
                }
            }
            return;
        }
        if (key === "Enter" || key === "ArrowRight") {
            if ((key === "ArrowRight" || !onControl) && question && question.done) {
                event.preventDefault();
                nextQuestion();
            }
            return;
        }
        if (/^[1-9]$/.test(key) && game && game.party && question && question.done && !el.judgePlayers.hidden) {
            event.preventDefault();
            toggleJudge(Number(key) - 1);
            return;
        }
        if (/^[1-4]$/.test(key)) {
            if (game && game.mode === "choice" && !game.party && question && !question.done) {
                const button = el.answerChoice.querySelectorAll("button")[Number(key) - 1];
                if (button && !button.disabled) {
                    event.preventDefault();
                    button.click();
                }
            }
            return;
        }
        const action = PLAY_KEYS[key];
        if (action) {
            event.preventDefault();
            action();
        }
    });

    initParty();
    el.customInput.value = Core.formatCustom(state.custom);
    el.stay.hidden = true;
    renderSetup();
})();
