/*
 * 注音教學介面：課程、符號表、拼讀、四聲、易混淆、測驗、鍵盤練習、錯題本、朗讀與錄音比對。
 * 資料與出題在 core.js，讀音在 readings.js；這裡只負責畫面與事件。
 */
(function () {
    "use strict";

    const Core = window.ZhuyinCore;
    const UI_KEY = "zhuyin_v1";
    const $ = (id) => document.getElementById(id);
    const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
    const TABS = ["course", "chart", "spell", "tones", "confuse", "test", "keys", "book"];
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    // ---------- 記住設定 ----------

    function readUi() {
        try {
            const value = JSON.parse(localStorage.getItem(UI_KEY) || "{}");
            return value && typeof value === "object" ? value : {};
        } catch {
            return {};
        }
    }

    const ui = readUi();
    ui.passed = Array.isArray(ui.passed) ? ui.passed.filter((id) => Core.lesson(id)).map(Number) : [];
    ui.best = ui.best && typeof ui.best === "object" ? ui.best : {};
    ui.book = Core.cleanBook(ui.book);
    ui.conf = ui.conf && typeof ui.conf === "object" ? ui.conf : {};
    ui.keyBest = ui.keyBest && typeof ui.keyBest === "object" ? ui.keyBest : {};
    ui.lesson = Core.lesson(ui.lesson) ? Number(ui.lesson) : 1;
    ui.sym = Core.symbol(ui.sym) ? ui.sym : "ㄅ";

    function saveUi() {
        try {
            localStorage.setItem(UI_KEY, JSON.stringify(ui));
        } catch {
            // 私密視窗或封鎖儲存時不記住，功能照常。
        }
    }

    // ---------- 語音（瀏覽器內建，不連網路服務） ----------

    const synth = window.speechSynthesis;
    let voices = [];

    function loadVoices() {
        const select = $("voice-select");
        if (!synth) {
            select.innerHTML = "<option>不支援朗讀</option>";
            select.disabled = true;
            showVoiceNotice();
            return;
        }
        const all = synth.getVoices();
        const tw = all.filter((v) => /^zh[-_]TW/i.test(v.lang));
        voices = tw.length ? tw : all.filter((v) => /^zh/i.test(v.lang) && !/HK|yue/i.test(v.lang));
        // 美佳是 macOS 的臺灣國語女聲，念得最標準，排第一。
        const rank = (v) => (/mei-?jia|美佳/i.test(v.name) ? 0 : v.localService ? 1 : 2);
        voices.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
        select.innerHTML = voices.length
            ? voices.map((v, i) => `<option value="${i}">${esc(v.name)}（${esc(v.lang)}）</option>`).join("")
            : "<option>找不到中文語音</option>";
        if (voices.length) {
            const saved = voices.findIndex((v) => v.voiceURI === ui.voice);
            select.value = String(saved >= 0 ? saved : 0);
        }
        select.disabled = !voices.length;
        showVoiceNotice();
    }

    function showVoiceNotice() {
        const notice = $("voice-notice");
        const banner = $("voice-banner");
        let text = "";
        if (!synth) {
            text = "這個瀏覽器不支援朗讀，聽不到示範音。請改用 Chrome、Safari 或 Edge。";
        } else if (!voices.length && synth.getVoices().length) {
            text = "找不到中文語音。到系統設定的「輔助使用 → 朗讀內容 → 系統聲音」下載「美佳」（中文（台灣）），再重新整理。";
        }
        notice.textContent = text;
        notice.hidden = !text;
        banner.textContent = text;
        banner.hidden = !text;
    }

    function currentVoice() {
        return voices[Number($("voice-select").value)] || null;
    }

    /** 念出中文；回傳 Promise，念完（或失敗）才 resolve。 */
    function speak(text, options = {}) {
        return new Promise((resolve) => {
            if (!synth || !text) {
                resolve();
                return;
            }
            synth.cancel();
            const u = new SpeechSynthesisUtterance(text);
            const voice = currentVoice();
            if (voice) {
                u.voice = voice;
                u.lang = voice.lang;
            } else {
                u.lang = "zh-TW";
            }
            const slow = options.slow ?? ui.slow;
            u.rate = slow ? 0.5 : 0.85;
            u.onend = u.onerror = () => resolve();
            synth.speak(u);
        });
    }

    /** 符號的念法：用代表字（ㄅ念「玻」）；單獨念很少見的符號改念例字。 */
    function symSay(s) {
        const sym = Core.symbol(s);
        if (sym) {
            return (sym.say || sym.alt)[0];
        }
        return "";
    }

    // ---------- 錄音比對（只存在記憶體，不存檔、不上傳） ----------

    const recorder = { media: null, stream: null, chunks: [], url: "", word: "", host: null, timer: 0, discard: false };

    function recSupported() {
        return Boolean(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    }

    function renderRec(host, word) {
        if (!host) {
            return;
        }
        if (recorder.host !== host || recorder.word !== word) {
            stopRecording(true);
            if (recorder.url) {
                URL.revokeObjectURL(recorder.url);
            }
            recorder.url = "";
        }
        recorder.host = host;
        recorder.word = word;
        if (!recSupported()) {
            host.innerHTML = `<span class="rec-note">錄音比對要用 http://127.0.0.1 開啟並允許麥克風</span>`;
            return;
        }
        const recording = recorder.media && recorder.media.state === "recording";
        host.innerHTML = `
            <button class="pill pill-green${recording ? " is-on" : ""}" type="button" data-rec-act="rec">${recording ? "■ 停止" : "● 錄音比對"}</button>
            <button class="pill" type="button" data-rec-act="both" ${recorder.url ? "" : "disabled"} title="先放示範，再放你的錄音">⇄ 示範＋我</button>
            <span class="rec-note" data-rec-msg>${recording ? "錄音中，最多 3 秒…" : recorder.url ? "比比看哪裡不一樣" : ""}</span>`;
    }

    async function startRecording() {
        try {
            recorder.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
            const msg = recorder.host && recorder.host.querySelector("[data-rec-msg]");
            if (msg) {
                msg.textContent = "沒有取得麥克風權限";
            }
            return;
        }
        recorder.chunks = [];
        recorder.media = new MediaRecorder(recorder.stream);
        recorder.media.ondataavailable = (e) => e.data.size && recorder.chunks.push(e.data);
        recorder.media.onstop = () => {
            recorder.stream.getTracks().forEach((t) => t.stop());
            if (recorder.discard) {
                recorder.discard = false;
                return;
            }
            if (recorder.url) {
                URL.revokeObjectURL(recorder.url);
            }
            recorder.url = URL.createObjectURL(new Blob(recorder.chunks, { type: recorder.media.mimeType || "audio/webm" }));
            renderRec(recorder.host, recorder.word);
        };
        recorder.media.start();
        recorder.timer = setTimeout(() => stopRecording(), 3000);
        renderRec(recorder.host, recorder.word);
    }

    function stopRecording(discard) {
        clearTimeout(recorder.timer);
        if (recorder.media && recorder.media.state === "recording") {
            recorder.discard = Boolean(discard);
            recorder.media.stop();
        }
    }

    function playMine() {
        return new Promise((resolve) => {
            if (!recorder.url) {
                resolve();
                return;
            }
            const audio = new Audio(recorder.url);
            audio.onended = audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
        });
    }

    // ---------- 共用畫法 ----------

    /** 橫式注音：focus 裡的符號加強調。 */
    function zyHtml(zy, focus) {
        return `<span class="zy">${[...String(zy)]
            .map((ch) => {
                if (ch === " ") {
                    return " ";
                }
                const tone = "ˊˇˋ˙".includes(ch);
                const hl = focus && focus.includes(ch) && !tone;
                return `<i class="${tone ? "tm" : ""}${hl ? " hl" : ""}">${esc(ch)}</i>`;
            })
            .join("")}</span>`;
    }

    /** 直式注音（國字右邊，像課本）：聲調寫在最後一個符號右邊，輕聲點在最上面。 */
    function zyVertical(zy) {
        const p = Core.parse(zy);
        if (!p) {
            return "";
        }
        const syms = [p.initial, p.medial, p.final].filter(Boolean);
        const mark = p.tone >= 2 && p.tone <= 4 ? Core.TONE_MARKS[p.tone] : "";
        return `<span class="zyv" aria-label="${esc(zy)}">
            <span class="zyv-col">${p.tone === 5 ? '<i class="zyv-dot">˙</i>' : ""}${syms.map((s) => `<i>${s}</i>`).join("")}</span>
            <span class="zyv-tone">${mark}</span>
        </span>`;
    }

    function wordCard(ch, zy, focus, extra) {
        return `<button class="wcard${extra || ""}" type="button" data-say="${esc(ch)}" title="點一下聽"><b>${esc(ch)}</b>${zyHtml(zy, focus)}</button>`;
    }

    // 點 data-say 念那個字／詞；點 data-say-sym 念符號的代表字。
    document.addEventListener("click", (e) => {
        const say = e.target.closest("[data-say]");
        if (say) {
            speak(say.dataset.say, { slow: say.dataset.slow === "1" ? true : undefined });
            return;
        }
        const sym = e.target.closest("[data-say-sym]");
        if (sym) {
            speak(symSay(sym.dataset.saySym));
        }
    });

    document.addEventListener("click", async (e) => {
        const button = e.target.closest("[data-rec-act]");
        if (!button) {
            return;
        }
        const act = button.dataset.recAct;
        if (act === "rec") {
            if (recorder.media && recorder.media.state === "recording") {
                stopRecording();
            } else {
                await startRecording();
            }
        } else if (act === "both") {
            await speak(recorder.word);
            await wait(350);
            await playMine();
        }
    });

    function addToBook(ch, zy, correct) {
        if (!ch || [...ch].length !== 1 || !zy) {
            return;
        }
        ui.book = Core.recordAnswer(ui.book, ch, zy, correct);
        saveUi();
        renderBookCount();
    }

    function renderBookCount() {
        const n = Object.keys(ui.book).length;
        const badge = $("book-count");
        badge.textContent = String(n);
        badge.hidden = !n;
    }

    function renderRing() {
        const n = ui.passed.length;
        $("ring-num").textContent = String(n);
        const c = 2 * Math.PI * 16;
        const fg = $("ring-fg");
        fg.style.strokeDasharray = `${c}`;
        fg.style.strokeDashoffset = `${c * (1 - n / 10)}`;
    }

    function unlocked(id) {
        return id === 1 || ui.passed.includes(id - 1) || ui.passed.includes(id);
    }

    // ---------- 鍵盤（大千式） ----------

    /** 畫鍵盤；compact 用在測驗的「看字打注音」。 */
    function kbHtml(compact) {
        return Core.KEYBOARD.map(
            (row, r) => `<div class="kb-row kb-row-${r}">${row
                .map(([code, label, sym]) => `<button class="key${code === "Space" ? " key-space" : ""}" type="button" data-code="${code}" tabindex="-1"><small>${esc(label)}</small><b>${esc(sym)}</b><em class="key-step"></em></button>`)
                .join("")}</div>`
        ).join("");
    }

    function markKeys(host, steps, done) {
        host.querySelectorAll(".key").forEach((k) => {
            const i = steps.indexOf(k.dataset.code);
            k.classList.toggle("is-next", i >= 0 && i >= done);
            k.classList.toggle("is-done", i >= 0 && i < done);
            k.querySelector(".key-step").textContent = i >= 0 ? String(i + 1) : "";
        });
    }

    function flashKey(host, code, ok) {
        const k = host.querySelector(`.key[data-code="${code}"]`);
        if (!k) {
            return;
        }
        const cls = ok ? "flash-ok" : "flash-bad";
        k.classList.remove("flash-ok", "flash-bad");
        void k.offsetWidth;
        k.classList.add(cls);
    }

    // ---------- 測驗（課程與測驗分頁共用） ----------

    const quizzes = { course: null, test: null };

    function startQuiz(ctx, host, qs, opts) {
        quizzes[ctx] = { ctx, host, qs, i: 0, right: 0, picked: null, typed: [], wrongs: [], opts };
        renderQuiz(ctx);
        autoPlay(ctx);
    }

    function autoPlay(ctx) {
        const q = quizzes[ctx];
        if (!q || q.i >= q.qs.length) {
            return;
        }
        const cur = q.qs[q.i];
        if (["listen", "tone", "listenChar"].includes(cur.type)) {
            setTimeout(() => speak(cur.ch), 250);
        }
    }

    const PROMPTS = {
        listen: "聽一聽，選出正確的注音",
        read: "這個字的注音是哪一個？",
        which: "哪一個字的注音裡有這個符號？",
        tone: "聽一聽，是第幾聲？",
        listenChar: "聽一聽，是哪一個字？",
        type: "看字打出注音（用大千式鍵盤或點下面的鍵）"
    };

    function renderQuiz(ctx) {
        const q = quizzes[ctx];
        const host = q.host;
        if (q.i >= q.qs.length) {
            renderQuizResult(ctx);
            return;
        }
        const cur = q.qs[q.i];
        const answered = q.picked !== null;
        const dots = q.qs
            .map((x, i) => `<i class="${i < q.i ? (x.ok ? "ok" : "bad") : i === q.i ? "now" : ""}"></i>`)
            .join("");
        let stage = "";
        if (cur.type === "listen" || cur.type === "tone" || cur.type === "listenChar") {
            stage = `<button class="big-play" type="button" data-say="${esc(cur.ch)}" aria-label="再聽一次">▶<small>再聽一次（空白鍵）</small></button>`;
            if (answered) {
                stage += `<div class="q-reveal"><b>${esc(cur.ch)}</b>${zyHtml(cur.zy)}</div>`;
            }
        } else if (cur.type === "which") {
            stage = `<div class="q-sym" data-say-sym="${esc(cur.sym)}">${esc(cur.sym)}</div>`;
        } else {
            stage = `<div class="q-char">${esc(cur.ch)}</div>`;
        }
        let opts = "";
        if (cur.type === "type") {
            const want = Core.typingSymbols(cur.zy);
            const slots = want.map((_, i) => `<span class="slot${q.typed[i] ? " filled" : ""}${answered ? (cur.ok ? " ok" : " bad") : ""}">${esc(q.typed[i] || "")}</span>`).join("");
            opts = `<div class="type-slots">${slots}</div>
                ${answered ? `<div class="q-feedback ${cur.ok ? "ok" : "bad"}">${cur.ok ? "答對！" : `正確是 ${zyHtml(cur.zy)}`}</div>` : '<p class="hint">打完聲調就送出；Backspace 刪一個。一聲按空白鍵。</p>'}
                <div class="kb kb-compact" data-quiz-kb="${ctx}">${kbHtml(true)}</div>`;
        } else {
            opts = `<div class="q-opts q-opts-${cur.type}">${cur.options
                .map((o, i) => {
                    const val = String(o);
                    let cls = "";
                    if (answered) {
                        if (val === String(cur.answer)) {
                            cls = " is-right";
                        } else if (val === String(q.picked)) {
                            cls = " is-wrong";
                        }
                    }
                    let label;
                    if (cur.type === "tone") {
                        label = `<b>${Core.TONE_NAMES[o]}</b><small>${o === 1 ? "不標" : Core.TONE_MARKS[o]}</small>`;
                    } else if (cur.type === "which" || cur.type === "listenChar") {
                        const z = Core.readingOf(val);
                        label = `<b class="opt-char">${esc(val)}</b>${answered && z ? zyHtml(z, cur.sym) : ""}`;
                    } else {
                        label = zyHtml(val);
                    }
                    return `<button class="opt${cls}" type="button" data-quiz-opt="${esc(val)}" data-ctx="${ctx}" ${answered ? "disabled" : ""}><kbd>${i + 1}</kbd>${label}</button>`;
                })
                .join("")}</div>`;
            if (answered) {
                opts += `<div class="q-feedback ${cur.ok ? "ok" : "bad"}">${cur.ok ? "答對！" : `正確答案：${esc(cur.ch)} ${zyHtml(cur.zy)}`}</div>`;
            }
        }
        host.innerHTML = `
            <div class="quiz paper">
                <div class="quiz-head">
                    <div><h2>${esc(q.opts.title)}</h2><p class="sub">${PROMPTS[cur.type]}</p></div>
                    <div class="quiz-meta"><span>第 ${q.i + 1}／${q.qs.length} 題・答對 ${q.right}</span><div class="dots">${dots}</div></div>
                </div>
                <div class="quiz-body">
                    <div class="quiz-stage">${stage}</div>
                    <div class="quiz-answer">${opts}</div>
                </div>
                <div class="quiz-foot">
                    <button class="pill" type="button" data-quiz-quit="${ctx}">結束測驗</button>
                    ${answered ? `<button class="pill pill-accent" type="button" data-quiz-next="${ctx}">${q.i + 1 < q.qs.length ? "下一題" : "看結果"}（Enter）</button>` : ""}
                </div>
            </div>`;
        if (cur.type === "type") {
            const kb = host.querySelector("[data-quiz-kb]");
            if (!answered) {
                markKeys(kb, [], 0);
            } else {
                markKeys(kb, Core.keysFor(cur.zy), 99);
            }
        }
    }

    function answerQuiz(ctx, value) {
        const q = quizzes[ctx];
        if (!q || q.picked !== null || q.i >= q.qs.length) {
            return;
        }
        const cur = q.qs[q.i];
        q.picked = value;
        cur.ok = String(value) === String(cur.answer);
        if (cur.ok) {
            q.right += 1;
        } else {
            q.wrongs.push({ ch: cur.ch, zy: cur.zy, picked: value, type: cur.type });
        }
        addToBook(cur.ch, cur.zy, cur.ok);
        renderQuiz(ctx);
        if (!cur.ok && cur.type !== "listen" && cur.type !== "tone" && cur.type !== "listenChar") {
            speak(cur.ch);
        }
    }

    function nextQuiz(ctx) {
        const q = quizzes[ctx];
        if (!q || q.picked === null) {
            return;
        }
        q.i += 1;
        q.picked = null;
        q.typed = [];
        renderQuiz(ctx);
        autoPlay(ctx);
    }

    function typeQuizKey(ctx, code) {
        const q = quizzes[ctx];
        if (!q || q.picked !== null) {
            return;
        }
        const cur = q.qs[q.i];
        const kb = q.host.querySelector("[data-quiz-kb]");
        if (code === "Backspace") {
            q.typed.pop();
            renderQuiz(ctx);
            return;
        }
        const sym = Core.SYM_OF_CODE[code];
        if (!sym) {
            return;
        }
        flashKey(kb, code, true);
        const isTone = ["一聲", "ˊ", "ˇ", "ˋ", "˙"].includes(sym);
        if (!isTone && q.typed.length >= 3) {
            return;
        }
        q.typed.push(sym);
        if (isTone) {
            const want = Core.typingSymbols(cur.zy);
            const ok = want.length === q.typed.length && want.every((s, i) => s === q.typed[i]);
            answerQuiz(ctx, ok ? cur.answer : q.typed.join(""));
            return;
        }
        renderQuiz(ctx);
    }

    function renderQuizResult(ctx) {
        const q = quizzes[ctx];
        const n = q.qs.length;
        const passLine = q.opts.pass;
        const passed = passLine ? q.right >= passLine : null;
        if (q.opts.onDone && !q.done) {
            q.opts.onDone(q.right, n);
        }
        const wrongs = q.wrongs
            .map((w) => `<li>${wordCard(w.ch, w.zy)}<span class="muted">你答 ${esc(w.picked)}</span></li>`)
            .join("");
        q.host.innerHTML = `
            <div class="quiz paper quiz-result">
                <h2>${esc(q.opts.title)}：${q.right}／${n}</h2>
                <p class="result-line ${passed === false ? "bad" : "ok"}">${passed === null ? (q.right === n ? "全部答對！" : "答錯的字已經放進錯題本。") : passed ? (q.opts.passText || "過關！") : `還差 ${passLine - q.right} 題才過關（要答對 ${passLine} 題），再試一次。`}</p>
                ${wrongs ? `<h3>答錯的字（點一下聽）</h3><ul class="wrong-list">${wrongs}</ul>` : ""}
                <div class="quiz-foot">
                    <button class="pill" type="button" data-quiz-quit="${ctx}">回去</button>
                    <button class="pill pill-accent" type="button" data-quiz-again="${ctx}">再考一次</button>
                </div>
            </div>`;
        q.done = true;
    }

    document.addEventListener("click", (e) => {
        const opt = e.target.closest("[data-quiz-opt]");
        if (opt) {
            answerQuiz(opt.dataset.ctx, opt.dataset.quizOpt);
            return;
        }
        const next = e.target.closest("[data-quiz-next]");
        if (next) {
            nextQuiz(next.dataset.quizNext);
            return;
        }
        const quit = e.target.closest("[data-quiz-quit]");
        if (quit) {
            quizzes[quit.dataset.quizQuit] = null;
            if (quit.dataset.quizQuit === "course") {
                renderCourse();
            } else {
                renderTest();
            }
            return;
        }
        const again = e.target.closest("[data-quiz-again]");
        if (again) {
            const ctx = again.dataset.quizAgain;
            if (ctx === "course") {
                startLessonQuiz();
            } else {
                startTest();
            }
            return;
        }
        const key = e.target.closest("[data-quiz-kb] .key");
        if (key) {
            typeQuizKey(key.closest("[data-quiz-kb]").dataset.quizKb, key.dataset.code);
        }
    });

    // ---------- 課程 ----------

    function renderLessonList() {
        $("lesson-list").innerHTML = `
            <h2>課程地圖</h2>
            <p class="sub">過關 ${ui.passed.length}／10 課</p>
            <ol>${Core.LESSONS.map((l) => {
                const done = ui.passed.includes(l.id);
                const open = unlocked(l.id);
                const state = done ? "done" : open ? "open" : "lock";
                return `<li><button class="lesson-item is-${state}${l.id === ui.lesson ? " is-current" : ""}" type="button" data-lesson="${l.id}">
                    <span class="li-mark" aria-hidden="true">${done ? "✓" : open ? "▶" : "🔒"}</span>
                    <span class="li-num">${l.id}</span>
                    <span class="li-text"><b>${esc(l.title)}</b><small>${esc(l.symbols || "四聲・輕聲")}</small></span>
                    ${ui.best[l.id] !== undefined ? `<span class="li-best">${ui.best[l.id]}/10</span>` : ""}
                </button></li>`;
            }).join("")}</ol>`;
    }

    function renderCourse() {
        renderLessonList();
        const host = $("course-main");
        if (quizzes.course && !quizzes.course.done) {
            quizzes.course.host = host;
            renderQuiz("course");
            return;
        }
        if (quizzes.course && quizzes.course.done) {
            quizzes.course.host = host;
            renderQuizResult("course");
            return;
        }
        const l = Core.lesson(ui.lesson);
        const words = Core.wordsOf(l.words);
        const open = unlocked(l.id);
        const symCards = l.symbols
            ? [...l.symbols]
                .map((s) => {
                    const sym = Core.symbol(s);
                    return `<button class="scard${s === ui.courseSym ? " is-on" : ""}" type="button" data-course-sym="${s}" data-say-sym="${s}"><b>${s}</b><small>念「${esc(symSay(s))}」</small></button>`;
                })
                .join("")
            : Core.TONES.map((t) => `<button class="scard scard-tone${String(t.tone) === ui.courseSym ? " is-on" : ""}" type="button" data-course-sym="${t.tone}"><b>${t.tone === 1 ? "ˉ" : t.mark}</b><small>${t.name}</small></button>`).join("");
        let tip = "";
        if (ui.courseSym && l.symbols.includes(ui.courseSym)) {
            const sym = Core.symbol(ui.courseSym);
            tip = `<b>${sym.s}</b>　${esc(sym.tip)}`;
        } else if (!l.symbols && ui.courseSym) {
            const t = Core.TONES[Number(ui.courseSym) - 1];
            tip = t ? `<b>${t.name}</b>　${esc(t.tip)}` : "";
        }
        host.innerHTML = `
            <div class="paper course-card">
                <div class="course-head">
                    <div>
                        <p class="eyebrow">第 ${l.id} 課</p>
                        <h2>${esc(l.title)}${l.symbols ? `<span class="head-syms">${esc(l.symbols)}</span>` : ""}</h2>
                        <p class="sub">${esc(l.note)}</p>
                    </div>
                    ${ui.best[l.id] !== undefined ? `<span class="badge">最佳 ${ui.best[l.id]}／10</span>` : ""}
                </div>
                <h3>${l.symbols ? "這課的符號（點一下聽念法）" : "四個聲調＋輕聲"}</h3>
                <div class="scards">${symCards}</div>
                <p class="sym-tip">${tip || "點上面的卡片，看怎麼發音。"}</p>
                <h3>例字（點一下聽；${l.symbols ? "這課的符號標成紅色" : "同一個音換聲調"}）</h3>
                <div class="wgrid">${words.map(([c, z]) => wordCard(c, z, l.symbols)).join("")}</div>
                <div class="course-actions">
                    ${open ? `<button class="pill pill-accent" type="button" id="lesson-quiz">開始本課測驗（10 題，答對 ${Core.PASS} 題過關）</button>` : `<span class="lock-note">🔒 先通過第 ${l.id - 1} 課的測驗，才能考這一課（內容可以先看）</span>`}
                    <button class="pill" type="button" id="lesson-spell">到「拼讀」練這課的字 →</button>
                </div>
            </div>`;
    }

    function startLessonQuiz() {
        const l = Core.lesson(ui.lesson);
        startQuiz("course", $("course-main"), Core.lessonQuiz(l.id), {
            title: `第 ${l.id} 課測驗`,
            pass: Core.PASS,
            passText: l.id < 10 ? `過關！第 ${l.id + 1} 課解鎖了。` : "全部 10 課都過關了！",
            onDone: (right) => {
                ui.best[l.id] = Math.max(ui.best[l.id] || 0, right);
                if (right >= Core.PASS && !ui.passed.includes(l.id)) {
                    ui.passed.push(l.id);
                }
                saveUi();
                renderLessonList();
                renderRing();
            }
        });
    }

    $("lesson-list").addEventListener("click", (e) => {
        const b = e.target.closest("[data-lesson]");
        if (!b) {
            return;
        }
        ui.lesson = Number(b.dataset.lesson);
        ui.courseSym = "";
        quizzes.course = null;
        saveUi();
        renderCourse();
    });

    $("course-main").addEventListener("click", (e) => {
        const s = e.target.closest("[data-course-sym]");
        if (s) {
            ui.courseSym = s.dataset.courseSym;
            const t = Core.TONES[Number(ui.courseSym) - 1];
            if (t && !Core.lesson(ui.lesson).symbols) {
                const set = Core.toneSets().find((x) => x[0] === "ㄇㄚ") || Core.toneSets()[0];
                if (t.tone <= 4) {
                    speak(set[1][t.tone - 1]);
                } else {
                    speak("媽媽");
                }
            }
            saveUi();
            renderCourse();
            return;
        }
        if (e.target.closest("#lesson-quiz")) {
            startLessonQuiz();
        } else if (e.target.closest("#lesson-spell")) {
            ui.spellSet = String(ui.lesson);
            ui.spellIdx = 0;
            openTab("spell");
        }
    });

    // ---------- 符號表 ----------

    function renderChart() {
        const col = (groups) =>
            groups
                .map((g) => {
                    const syms = Core.SYMBOLS.filter((x) => x.group === g);
                    return `<div class="crow"><span class="crow-name">${Core.GROUPS[g].name}</span><div class="crow-cards">${syms
                        .map((x) => `<button class="ccard${x.s === ui.sym ? " is-on" : ""}" type="button" data-sym="${x.s}"><b>${x.s}</b><small>${esc(symSay(x.s))}</small></button>`)
                        .join("")}</div></div>`;
                })
                .join("");
        const tones = `<div class="crow"><span class="crow-name">聲調</span><div class="crow-cards">${Core.TONES.map(
            (t) => `<button class="ccard ccard-tone${ui.sym === `t${t.tone}` ? " is-on" : ""}" type="button" data-sym="t${t.tone}"><b>${t.tone === 1 ? "ˉ" : t.mark}</b><small>${t.name}</small></button>`
        ).join("")}</div></div>`;
        $("chart-board").innerHTML = `
            <div class="paper chart-col"><h2>聲母 <small>21 個</small></h2>${col(["lip", "tip", "back", "front", "retro", "flat"])}</div>
            <div class="paper chart-col"><h2>介音・韻母 <small>3＋13 個</small></h2>${col(["medial", "single", "compound", "nasal", "er"])}${tones}</div>`;
        renderSymDetail();
    }

    function renderSymDetail() {
        const host = $("sym-detail");
        if (ui.sym.startsWith("t")) {
            const t = Core.TONES[Number(ui.sym.slice(1)) - 1];
            const set = Core.toneSets().find((x) => x[0] === "ㄇㄚ") || Core.toneSets()[0];
            const ex = t.tone <= 4 ? [[set[1][t.tone - 1], Core.build(...splitBase(set[0]), t.tone)]] : Core.lightWords().slice(0, 3);
            host.innerHTML = `
                <p class="eyebrow">聲調</p>
                <div class="detail-big">${t.tone === 1 ? "ˉ" : t.mark}</div>
                <h2>${t.name}</h2>
                <p>${esc(t.tip)}</p>
                <p class="muted">${t.tone === 1 ? "一聲不寫符號；打字時按空白鍵。" : t.tone === 5 ? "打字時按 7（˙），打在最後。" : `打字時按 ${t.tone === 2 ? "6" : t.tone === 3 ? "3" : "4"}。`}</p>
                <h3>例子</h3>
                <div class="wgrid wgrid-3">${ex.map(([c, z]) => wordCard(c, z)).join("")}</div>
                <button class="pill" type="button" data-open-tones>到「四聲」練習 →</button>`;
            return;
        }
        const sym = Core.symbol(ui.sym);
        const key = Core.KEYBOARD.flat().find((k) => k[2] === sym.s);
        const ex = Core.wordsOf(sym.ex);
        const say = sym.say || sym.alt;
        host.innerHTML = `
            <p class="eyebrow">${Core.GROUPS[sym.group].kind}・${Core.GROUPS[sym.group].name}</p>
            <div class="detail-big" data-say-sym="${sym.s}" title="點一下聽">${sym.s}</div>
            <div class="detail-say">
                <button class="pill pill-accent" type="button" data-say-sym="${sym.s}">▶ ${sym.say ? `念「${esc(say[0])}」` : `聽「${esc(say[0])}」`}</button>
                ${zyHtml(say[1], sym.s)}
            </div>
            <p>${esc(sym.tip)}</p>
            <p class="muted">鍵盤位置：大千式的 <kbd>${esc(key[1])}</kbd> 鍵</p>
            <h3>例字（點一下聽）</h3>
            <div class="wgrid wgrid-3">${ex.map(([c, z]) => wordCard(c, z, sym.s)).join("")}</div>
            <div class="rec" id="chart-rec"></div>`;
        renderRec($("chart-rec"), ex[0] ? ex[0][0] : say[0]);
    }

    function splitBase(b) {
        const p = Core.parse(b);
        return [p.initial, p.medial, p.final];
    }

    $("chart-board").addEventListener("click", (e) => {
        const b = e.target.closest("[data-sym]");
        if (!b) {
            return;
        }
        ui.sym = b.dataset.sym;
        saveUi();
        renderChart();
        if (ui.sym.startsWith("t")) {
            const t = Number(ui.sym.slice(1));
            const set = Core.toneSets().find((x) => x[0] === "ㄇㄚ") || Core.toneSets()[0];
            speak(t <= 4 ? set[1][t - 1] : "媽媽");
        } else {
            speak(symSay(ui.sym));
        }
    });

    $("sym-detail").addEventListener("click", (e) => {
        if (e.target.closest("[data-open-tones]")) {
            openTab("tones");
        }
    });

    // ---------- 拼讀 ----------

    const free = { i: "ㄍ", m: "ㄨ", f: "ㄤ", t: 1 };

    function spellWords() {
        const l = Core.lesson(ui.spellSet);
        return l ? Core.wordsOf(l.words) : [];
    }

    function currentSpell() {
        if (ui.spellSet === "free") {
            const zy = Core.build(free.i, free.m, free.f, free.t);
            return { ch: Core.charOf(zy), zy };
        }
        const words = spellWords();
        const idx = ((ui.spellIdx || 0) % words.length + words.length) % words.length;
        const [ch, zy] = words[idx];
        return { ch, zy, idx, total: words.length };
    }

    function partLabel(p, slot) {
        if (slot === "initial") {
            return p.medial || p.final ? "聲母" : "聲母（空韻）";
        }
        if (slot === "medial") {
            return p.final ? "介音" : "韻母";
        }
        return "韻母";
    }

    function renderSpell() {
        if (!ui.spellSet || (ui.spellSet !== "free" && !Core.lesson(ui.spellSet))) {
            ui.spellSet = "9";
        }
        $("spell-sets").innerHTML =
            Core.LESSONS.map((l) => `<button type="button" data-spell-set="${l.id}" aria-pressed="${String(ui.spellSet === String(l.id))}">${l.id}</button>`).join("") +
            `<button type="button" data-spell-set="free" aria-pressed="${String(ui.spellSet === "free")}">自己組</button>`;
        const cur = currentSpell();
        const p = Core.parse(cur.zy);
        const l = Core.lesson(ui.spellSet);
        $("spell-title").textContent = ui.spellSet === "free" ? "自己組一個音" : "把聲音排成一張字卡";
        $("spell-sub").innerHTML =
            ui.spellSet === "free"
                ? "從下面選聲母、介音、韻母和聲調，看看念起來是哪個字。"
                : `第 ${l.id} 課・${esc(l.title)}・第 ${cur.idx + 1}／${cur.total} 個字`;
        const slots = p ? ["initial", "medial", "final"].filter((k) => p[k]) : [];
        const cards = slots
            .map((k, i) => `${i ? '<span class="op">＋</span>' : ""}<div class="pcard" data-part="${i}"><small>${partLabel(p, k)}</small><b>${p[k]}</b><button class="mini-play" type="button" data-say-sym="${p[k]}" aria-label="聽${p[k]}">▶</button></div>`)
            .join("");
        const toneCard = p
            ? `<span class="op">＋</span><div class="pcard pcard-tone" data-part="${slots.length}"><small>聲調</small><b>${p.tone === 1 ? "ˉ" : Core.TONE_MARKS[p.tone]}</b><span class="tone-name">${Core.TONE_NAMES[p.tone]}</span></div>`
            : "";
        const result = cur.ch
            ? `<div class="rcard" data-part="result"><small>合起來</small><div class="rcard-body"><b>${esc(cur.ch)}</b>${zyVertical(cur.zy)}</div>${zyHtml(cur.zy)}<button class="mini-play mini-play-accent" type="button" data-say="${esc(cur.ch)}" aria-label="聽${esc(cur.ch)}">▶</button></div>`
            : `<div class="rcard rcard-empty"><small>合起來</small><div class="rcard-body"><b>？</b></div><p>${cur.zy ? `${zyHtml(cur.zy)} 沒有常用的字` : "先選符號"}</p></div>`;
        $("spell-row").innerHTML = `<div class="pcards">${cards}${toneCard}</div><span class="arrow" aria-hidden="true">→</span>${result}`;
        $("spell-tips").innerHTML = slots
            .map((k) => {
                const sym = Core.symbol(p[k]);
                return `<div class="tip-box"><b>${sym.s}</b><span>${esc(sym.tip)}</span><button class="mini-play" type="button" data-say-sym="${sym.s}" aria-label="聽${sym.s}">▶</button></div>`;
            })
            .join("");
        ["spell-prev", "spell-next"].forEach((id) => {
            $(id).hidden = ui.spellSet === "free";
        });
        ["spell-run", "spell-play", "spell-slow"].forEach((id) => {
            $(id).disabled = !cur.ch;
        });
        renderRec($("spell-rec"), cur.ch || "");
        if (ui.spellSet === "free") {
            const row = (label, key, list, none) =>
                `<div class="chip-row"><span>${label}</span><div>${none ? `<button type="button" class="chip" data-free="${key}" data-val="" aria-pressed="${String(!free[key])}">無</button>` : ""}${list
                    .map((s) => `<button type="button" class="chip" data-free="${key}" data-val="${s}" aria-pressed="${String(String(free[key]) === String(s))}">${s}</button>`)
                    .join("")}</div></div>`;
            $("spell-foot").innerHTML = `<div class="paper free-pad">
                ${row("聲母", "i", [...Core.INITIALS], true)}
                ${row("介音", "m", [...Core.MEDIALS], true)}
                ${row("韻母", "f", [...Core.FINALS], true)}
                <div class="chip-row"><span>聲調</span><div>${[1, 2, 3, 4].map((t) => `<button type="button" class="chip chip-wide" data-free="t" data-val="${t}" aria-pressed="${String(free.t === t)}">${Core.TONE_NAMES[t]} ${t === 1 ? "" : Core.TONE_MARKS[t]}</button>`).join("")}</div></div>
            </div>`;
        } else {
            const words = spellWords();
            $("spell-foot").innerHTML = `<span class="foot-label">這課的練習字</span><div class="wstrip">${words
                .map(([c, z], i) => `<button class="wcard${i === cur.idx ? " is-on" : ""}" type="button" data-spell-idx="${i}"><b>${esc(c)}</b>${zyHtml(z)}</button>`)
                .join("")}</div>`;
        }
    }

    let spellRunning = 0;

    async function runSpell() {
        const cur = currentSpell();
        if (!cur.ch) {
            return;
        }
        const run = ++spellRunning;
        const p = Core.parse(cur.zy);
        const syms = [p.initial, p.medial, p.final].filter(Boolean);
        const cards = [...document.querySelectorAll("#spell-row [data-part]")];
        const lit = (i) => cards.forEach((c, j) => c.classList.toggle("is-lit", j === i));
        for (let i = 0; i < syms.length; i += 1) {
            if (run !== spellRunning) {
                return;
            }
            lit(i);
            await speak(symSay(syms[i]));
            await wait(200);
        }
        if (run !== spellRunning) {
            return;
        }
        lit(cards.length - 1);
        await speak(cur.ch, { slow: true });
        await wait(250);
        if (run === spellRunning) {
            lit(-1);
        }
    }

    document.querySelector('[data-panel="spell"]').addEventListener("click", (e) => {
        const set = e.target.closest("[data-spell-set]");
        if (set) {
            ui.spellSet = set.dataset.spellSet;
            ui.spellIdx = 0;
            saveUi();
            renderSpell();
            return;
        }
        const idx = e.target.closest("[data-spell-idx]");
        if (idx) {
            ui.spellIdx = Number(idx.dataset.spellIdx);
            saveUi();
            renderSpell();
            speak(currentSpell().ch);
            return;
        }
        const f = e.target.closest("[data-free]");
        if (f) {
            const key = f.dataset.free;
            free[key] = key === "t" ? Number(f.dataset.val) : f.dataset.val;
            renderSpell();
            const cur = currentSpell();
            if (cur.ch) {
                speak(cur.ch);
            }
        }
    });

    $("spell-prev").addEventListener("click", () => {
        ui.spellIdx = (ui.spellIdx || 0) - 1;
        saveUi();
        renderSpell();
        speak(currentSpell().ch);
    });
    $("spell-next").addEventListener("click", () => {
        ui.spellIdx = (ui.spellIdx || 0) + 1;
        saveUi();
        renderSpell();
        speak(currentSpell().ch);
    });
    $("spell-run").addEventListener("click", runSpell);
    $("spell-play").addEventListener("click", () => speak(currentSpell().ch, { slow: false }));
    $("spell-slow").addEventListener("click", () => speak(currentSpell().ch, { slow: true }));

    // ---------- 四聲 ----------

    const toneQ = { cur: null, picked: null, streak: 0 };

    function contourSvg() {
        // 五度標記：1 最低、5 最高；每個聲調一欄。
        const y = (lv) => 150 - (lv - 1) * 30;
        const lines = Core.TONES.slice(0, 4)
            .map((t, i) => {
                const x0 = 40 + i * 62;
                const pts = t.contour.map((lv, j) => `${x0 + (j * 44) / (t.contour.length - 1)},${y(lv)}`).join(" ");
                return `<polyline points="${pts}" class="tline tline-${t.tone}"></polyline><text x="${x0 + 22}" y="182" class="tlabel">${t.name}</text>`;
            })
            .join("");
        const grid = [1, 2, 3, 4, 5].map((lv) => `<line x1="30" x2="290" y1="${y(lv)}" y2="${y(lv)}" class="tgrid"></line><text x="14" y="${y(lv) + 4}" class="tlv">${lv}</text>`).join("");
        return `<svg class="tone-svg" viewBox="0 0 300 190" role="img" aria-label="四個聲調的高低變化">${grid}${lines}</svg>`;
    }

    function renderTones() {
        $("tone-guide").innerHTML = `
            <h2>聲調怎麼念</h2>
            <p class="sub">聲音高低的變化（5 最高、1 最低）</p>
            ${contourSvg()}
            <ul class="tone-list">${Core.TONES.map((t) => `<li><b class="tmark">${t.tone === 1 ? "ˉ" : t.mark}</b><div><b>${t.name}</b>${t.tone === 1 ? "（不寫符號）" : ""}<small>${esc(t.tip)}</small></div></li>`).join("")}</ul>`;
        const sets = Core.toneSets();
        ui.toneSet = Math.max(0, Math.min(sets.length - 1, Number(ui.toneSet) || 0));
        const [b, chars] = sets[ui.toneSet];
        const parts = splitBase(b);
        $("tone-main").innerHTML = `
            <div class="tone-head">
                <div><h2>同一個音，四種聲調</h2><p class="sub">點卡片聽；同一個音換聲調就是不同的字</p></div>
                <div class="tone-nav">
                    <button class="pill" type="button" data-tone-step="-1" aria-label="上一組">◀</button>
                    <select id="tone-select" aria-label="選音節">${sets.map(([s, cs], i) => `<option value="${i}" ${i === ui.toneSet ? "selected" : ""}>${s}（${cs.join("")}）</option>`).join("")}</select>
                    <button class="pill" type="button" data-tone-step="1" aria-label="下一組">▶</button>
                </div>
            </div>
            <div class="tcards">${chars
                .map((c, i) => {
                    const zy = Core.build(...parts, i + 1);
                    return `<button class="tcard" type="button" data-say="${esc(c)}"><small>${Core.TONE_NAMES[i + 1]}</small><b>${esc(c)}</b>${zyHtml(zy)}</button>`;
                })
                .join("")}</div>
            <div class="tone-actions"><button class="pill pill-accent" type="button" id="tone-all">依序念一次</button></div>
            <h3>輕聲要放在詞裡聽（第二個字又短又輕）</h3>
            <div class="wgrid wgrid-5">${Core.lightWords().map(([w, z]) => `<button class="wcard wcard-word" type="button" data-say="${esc(w)}"><b>${esc(w)}</b>${zyHtml(z)}</button>`).join("")}</div>`;
        renderToneQuiz();
    }

    function newToneQ() {
        const sets = Core.toneSets();
        const [b, chars] = sets[Math.floor(Math.random() * sets.length)];
        const t = 1 + Math.floor(Math.random() * 4);
        toneQ.cur = { ch: chars[t - 1], zy: Core.build(...splitBase(b), t), tone: t };
        toneQ.picked = null;
    }

    function renderToneQuiz() {
        if (!toneQ.cur) {
            newToneQ();
        }
        const q = toneQ.cur;
        const answered = toneQ.picked !== null;
        const best = ui.toneBest || 0;
        $("tone-quiz").innerHTML = `
            <h2>聽聽看是第幾聲</h2>
            <p class="sub">連續答對 <b>${toneQ.streak}</b>・最佳 ${best}</p>
            <button class="big-play" type="button" data-say="${esc(q.ch)}">▶<small>再聽一次</small></button>
            ${answered ? `<div class="q-reveal"><b>${esc(q.ch)}</b>${zyHtml(q.zy)}</div>` : '<div class="q-reveal q-reveal-empty">？</div>'}
            <div class="q-opts q-opts-tone">${[1, 2, 3, 4]
                .map((t) => {
                    let cls = "";
                    if (answered) {
                        cls = t === q.tone ? " is-right" : t === toneQ.picked ? " is-wrong" : "";
                    }
                    return `<button class="opt${cls}" type="button" data-tone-pick="${t}" ${answered ? "disabled" : ""}><b>${Core.TONE_NAMES[t]}</b><small>${t === 1 ? "不標" : Core.TONE_MARKS[t]}</small></button>`;
                })
                .join("")}</div>
            ${answered ? `<div class="q-feedback ${toneQ.picked === q.tone ? "ok" : "bad"}">${toneQ.picked === q.tone ? "答對！" : `是${Core.TONE_NAMES[q.tone]}`}</div><button class="pill pill-accent" type="button" id="tone-next">下一題</button>` : ""}`;
    }

    document.querySelector('[data-panel="tones"]').addEventListener("click", async (e) => {
        const step = e.target.closest("[data-tone-step]");
        if (step) {
            const n = Core.toneSets().length;
            ui.toneSet = ((Number(ui.toneSet) || 0) + Number(step.dataset.toneStep) + n) % n;
            saveUi();
            renderTones();
            return;
        }
        if (e.target.closest("#tone-all")) {
            const [, chars] = Core.toneSets()[ui.toneSet];
            for (const c of chars) {
                await speak(c);
                await wait(250);
            }
            return;
        }
        const pick = e.target.closest("[data-tone-pick]");
        if (pick && toneQ.picked === null) {
            toneQ.picked = Number(pick.dataset.tonePick);
            const ok = toneQ.picked === toneQ.cur.tone;
            toneQ.streak = ok ? toneQ.streak + 1 : 0;
            if (toneQ.streak > (ui.toneBest || 0)) {
                ui.toneBest = toneQ.streak;
            }
            addToBook(toneQ.cur.ch, toneQ.cur.zy, ok);
            saveUi();
            renderToneQuiz();
            return;
        }
        if (e.target.closest("#tone-next")) {
            newToneQ();
            renderToneQuiz();
            speak(toneQ.cur.ch);
        }
    });

    document.querySelector('[data-panel="tones"]').addEventListener("change", (e) => {
        if (e.target.id === "tone-select") {
            ui.toneSet = Number(e.target.value);
            saveUi();
            renderTones();
        }
    });

    // ---------- 易混淆 ----------

    const confQ = { cur: null, picked: null, streak: 0 };

    function renderConfuse() {
        if (!Core.confusion(ui.confId)) {
            ui.confId = Core.CONFUSIONS[0].id;
        }
        $("confuse-list").innerHTML = `
            <h2>常搞混的音</h2>
            <p class="sub">選一組練習</p>
            <ul>${Core.CONFUSIONS.map((c) => {
                const st = ui.conf[c.id];
                return `<li><button class="conf-item${c.id === ui.confId ? " is-current" : ""}" type="button" data-conf="${c.id}"><b>${c.a}／${c.b}</b><small>${esc(c.title.split(" ")[1] || "")}</small>${st && st.total ? `<span class="li-best">${Core.accuracy(st.right, st.total)}%</span>` : ""}</button></li>`;
            }).join("")}</ul>`;
        const c = Core.confusion(ui.confId);
        const pairs = Core.pairsOf(c.id);
        $("confuse-main").innerHTML = `
            <h2>${esc(c.title)}</h2>
            <p class="conf-tip">${esc(c.tip)}</p>
            <p class="pair-legend">每一組左邊是 <b>${c.a}</b>、右邊是 <b>${c.b}</b>，聲調相同。點字聽聽看差在哪裡。</p>
            <div class="pairs">${pairs
                .map((p) => `<div class="pair">${wordCard(p.a[0], p.a[1], c.a)}<span class="vs">vs</span>${wordCard(p.b[0], p.b[1], c.b)}</div>`)
                .join("")}</div>`;
        renderConfQuiz();
    }

    function newConfQ() {
        const pairs = Core.pairsOf(ui.confId);
        const p = pairs[Math.floor(Math.random() * pairs.length)];
        const pickA = Math.random() < 0.5;
        confQ.cur = { pair: p, ans: pickA ? "a" : "b", id: ui.confId };
        confQ.picked = null;
    }

    function renderConfQuiz() {
        if (!confQ.cur || confQ.cur.id !== ui.confId) {
            newConfQ();
            confQ.streak = 0;
        }
        const q = confQ.cur;
        const c = Core.confusion(ui.confId);
        const target = q.pair[q.ans];
        const answered = confQ.picked !== null;
        const st = ui.conf[ui.confId] || { right: 0, total: 0 };
        const opt = (side) => {
            const [ch, zy] = q.pair[side];
            let cls = "";
            if (answered) {
                cls = side === q.ans ? " is-right" : side === confQ.picked ? " is-wrong" : "";
            }
            return `<button class="opt opt-pair${cls}" type="button" data-conf-pick="${side}" ${answered ? "disabled" : ""}><kbd>${side === "a" ? 1 : 2}</kbd><b class="opt-char">${esc(ch)}</b>${zyHtml(zy, side === "a" ? c.a : c.b)}</button>`;
        };
        $("confuse-quiz").innerHTML = `
            <h2>聽到的是哪一個？</h2>
            <p class="sub">連續答對 <b>${confQ.streak}</b>・這組正確率 ${st.total ? `${Core.accuracy(st.right, st.total)}%（${st.total} 題）` : "—"}</p>
            <button class="big-play" type="button" data-say="${esc(target[0])}">▶<small>再聽一次</small></button>
            <div class="q-opts q-opts-pair">${opt("a")}${opt("b")}</div>
            ${answered ? `<div class="q-feedback ${confQ.picked === q.ans ? "ok" : "bad"}">${confQ.picked === q.ans ? "答對！" : `是「${esc(target[0])}」`}</div><button class="pill pill-accent" type="button" id="conf-next">下一題（Enter）</button>` : ""}`;
    }

    function pickConf(side) {
        if (confQ.picked !== null || !confQ.cur) {
            return;
        }
        confQ.picked = side;
        const ok = side === confQ.cur.ans;
        confQ.streak = ok ? confQ.streak + 1 : 0;
        const st = ui.conf[ui.confId] || { right: 0, total: 0 };
        ui.conf[ui.confId] = { right: st.right + (ok ? 1 : 0), total: st.total + 1 };
        const [ch, zy] = confQ.cur.pair[confQ.cur.ans];
        addToBook(ch, zy, ok);
        saveUi();
        renderConfuse();
    }

    function nextConf() {
        newConfQ();
        renderConfQuiz();
        speak(confQ.cur.pair[confQ.cur.ans][0]);
    }

    document.querySelector('[data-panel="confuse"]').addEventListener("click", (e) => {
        const c = e.target.closest("[data-conf]");
        if (c) {
            ui.confId = c.dataset.conf;
            saveUi();
            confQ.cur = null;
            renderConfuse();
            return;
        }
        const pick = e.target.closest("[data-conf-pick]");
        if (pick) {
            pickConf(pick.dataset.confPick);
            return;
        }
        if (e.target.closest("#conf-next")) {
            nextConf();
        }
    });

    // ---------- 測驗分頁 ----------

    const TEST_TYPES = [
        { id: "read", name: "看字選注音", desc: "看到國字，從四個注音裡選出正確的。" },
        { id: "listen", name: "聽音選字", desc: "聽語音念一個字，從四個字裡選出聽到的。" },
        { id: "type", name: "看字打注音", desc: "看到國字，用大千式鍵盤把注音和聲調打出來。" }
    ];

    function testRanges() {
        const maxLesson = Math.max(1, ...ui.passed, ui.lesson);
        return [
            { id: "learned", name: `學過的課（第 1～${maxLesson} 課例字）`, words: () => Core.wordsUpTo(maxLesson) },
            { id: "c300", name: "常用字 300", words: () => Core.commonWords(300) },
            { id: "c1500", name: "常用字 1500", words: () => Core.commonWords(1500) },
            { id: "book", name: `錯題本（${Object.keys(ui.book).length} 個字）`, words: () => Core.bookList(ui.book).map((x) => [x.ch, x.zy]) }
        ];
    }

    function renderTest() {
        const host = $("test-host");
        if (quizzes.test) {
            quizzes.test.host = host;
            if (quizzes.test.done) {
                renderQuizResult("test");
            } else {
                renderQuiz("test");
            }
            return;
        }
        ui.testType = TEST_TYPES.some((t) => t.id === ui.testType) ? ui.testType : "read";
        const ranges = testRanges();
        ui.testRange = ranges.some((r) => r.id === ui.testRange) ? ui.testRange : "learned";
        ui.testCount = [10, 20].includes(ui.testCount) ? ui.testCount : 10;
        const bookEmpty = !Object.keys(ui.book).length;
        const last = ui.testLast;
        host.innerHTML = `
            <div class="paper test-setup">
                <div class="test-col">
                    <h2>測驗</h2>
                    <p class="sub">答錯的字會自動放進錯題本。</p>
                    <h3>題型</h3>
                    <div class="type-cards">${TEST_TYPES.map((t) => `<button class="type-card" type="button" data-test-type="${t.id}" aria-pressed="${String(ui.testType === t.id)}"><b>${t.name}</b><small>${t.desc}</small></button>`).join("")}</div>
                </div>
                <div class="test-col">
                    <h3>出題範圍</h3>
                    <div class="range-list">${ranges
                        .map((r) => `<button class="range-item" type="button" data-test-range="${r.id}" aria-pressed="${String(ui.testRange === r.id)}" ${r.id === "book" && bookEmpty ? "disabled" : ""}>${esc(r.name)}</button>`)
                        .join("")}</div>
                    <div class="test-bottom">
                        <span class="muted">題數</span>
                        <div class="seg" role="group" aria-label="題數">${[10, 20].map((n) => `<button type="button" data-test-count="${n}" aria-pressed="${String(ui.testCount === n)}">${n} 題</button>`).join("")}</div>
                        <button class="pill pill-accent pill-big" type="button" id="test-start">開始測驗</button>
                    </div>
                    <p class="muted">${last ? `上次：${esc(last.type)}・${esc(last.range)}・答對 ${last.right}／${last.n}` : "測驗中可以按數字鍵 1～4 作答、Enter 下一題、空白鍵再聽一次。"}</p>
                </div>
            </div>`;
    }

    function startTest() {
        const range = testRanges().find((r) => r.id === ui.testRange) || testRanges()[0];
        let words = range.words();
        if (!words.length) {
            words = Core.commonWords(300);
        }
        const count = Math.min(ui.testCount || 10, words.length);
        const qs = Core.testQuiz(ui.testType, words, count).map((q) => (q.type === "listen" ? { ...q, type: "listenChar" } : q));
        const type = TEST_TYPES.find((t) => t.id === ui.testType);
        startQuiz("test", $("test-host"), qs, {
            title: type.name,
            onDone: (right, n) => {
                ui.testLast = { type: type.name, range: range.name.replace(/（.*）/, ""), right, n };
                saveUi();
            }
        });
    }

    document.querySelector('[data-panel="test"]').addEventListener("click", (e) => {
        const t = e.target.closest("[data-test-type]");
        if (t) {
            ui.testType = t.dataset.testType;
            saveUi();
            renderTest();
            return;
        }
        const r = e.target.closest("[data-test-range]");
        if (r) {
            ui.testRange = r.dataset.testRange;
            saveUi();
            renderTest();
            return;
        }
        const c = e.target.closest("[data-test-count]");
        if (c) {
            ui.testCount = Number(c.dataset.testCount);
            saveUi();
            renderTest();
            return;
        }
        if (e.target.closest("#test-start")) {
            startTest();
        }
    });

    // ---------- 鍵盤練習 ----------

    const KEY_SCOPES = [
        { id: "all", name: "全部符號" },
        { id: "initial", name: "聲母" },
        { id: "final", name: "介音・韻母" },
        { id: "tone", name: "聲調" }
    ];
    const TYPE_RANGES = [
        { id: "learned", name: "學過的課" },
        { id: "c300", name: "常用字 300" },
        { id: "c1500", name: "常用字 1500" }
    ];

    const kb = { list: [], idx: 0, pos: 0, start: 0, errors: 0, presses: 0, done: false, end: 0 };

    function newKeysRound() {
        ui.keysMode = ui.keysMode === "type" ? "type" : "key";
        if (ui.keysMode === "key") {
            kb.list = Core.keyDrill(KEY_SCOPES.some((s) => s.id === ui.keysScope) ? ui.keysScope : "all");
        } else {
            const range = testRanges().find((r) => r.id === ui.keysRange) || testRanges()[0];
            kb.list = Core.shuffle(range.words(), Math.random).slice(0, 20);
        }
        Object.assign(kb, { idx: 0, pos: 0, start: 0, errors: 0, presses: 0, done: false, end: 0 });
    }

    function keysTarget() {
        if (kb.done || !kb.list.length) {
            return null;
        }
        if (ui.keysMode === "key") {
            const s = kb.list[kb.idx];
            return { sym: s, steps: [Core.KEY_OF[s === "一聲" ? "" : s]] };
        }
        const [ch, zy] = kb.list[kb.idx];
        return { ch, zy, steps: Core.keysFor(zy) };
    }

    function renderKeys() {
        if (!kb.list.length) {
            newKeysRound();
        }
        const mode = ui.keysMode;
        const t = keysTarget();
        const elapsed = kb.start ? (kb.end || Date.now()) - kb.start : 0;
        const right = kb.presses - kb.errors;
        const stats = mode === "key"
            ? `${kb.idx}／${kb.list.length} 個・正確率 ${Core.accuracy(right, kb.presses)}%`
            : `${kb.idx}／${kb.list.length} 字・每分鐘 ${Core.perMinute(kb.idx, elapsed)} 字・正確率 ${Core.accuracy(right, kb.presses)}%`;
        const bestKey = mode === "key" ? ui.keyBest[`key-${ui.keysScope || "all"}`] : ui.keyBest[`type-${ui.keysRange || "learned"}`];
        const bestText = bestKey ? (mode === "key" ? `最佳 ${(bestKey / 1000).toFixed(1)} 秒` : `最佳每分鐘 ${bestKey} 字`) : "";
        let stage;
        if (kb.done) {
            stage = `<div class="keys-done"><h2>完成！</h2><p>${mode === "key" ? `用了 ${(elapsed / 1000).toFixed(1)} 秒，` : `每分鐘 ${Core.perMinute(kb.list.length, elapsed)} 字，`}正確率 ${Core.accuracy(right, kb.presses)}%</p><button class="pill pill-accent" type="button" id="keys-again">再一輪（Enter）</button></div>`;
        } else if (mode === "key") {
            stage = `<div class="keys-target"><b>${esc(t.sym === "一聲" ? "一聲" : t.sym)}</b><small>${t.sym === "一聲" ? "一聲按空白鍵" : ["ˊ", "ˇ", "ˋ", "˙"].includes(t.sym) ? Core.TONE_NAMES[Core.TONE_MARKS.indexOf(t.sym)] : `念「${esc(symSay(t.sym))}」`}</small></div>`;
        } else {
            const syms = Core.typingSymbols(t.zy);
            stage = `<div class="keys-word"><b>${esc(t.ch)}</b>${ui.keysHideZy ? "" : `<div class="type-seq">${syms.map((s, i) => `<span class="${i < kb.pos ? "done" : i === kb.pos ? "now" : ""}">${esc(s)}</span>`).join("")}</div>`}</div>`;
        }
        const seg = (list, key, cur) => list.map((x) => `<button type="button" data-keys-set="${key}" data-val="${x.id}" aria-pressed="${String(cur === x.id)}">${x.name}</button>`).join("");
        $("keys-top").innerHTML = `
            <div class="paper keys-left">
                <h2>${mode === "key" ? "認鍵位" : "打字練習"}</h2>
                <div class="seg" role="group" aria-label="練習方式"><button type="button" data-keys-mode="key" aria-pressed="${String(mode === "key")}">認鍵位</button><button type="button" data-keys-mode="type" aria-pressed="${String(mode === "type")}">打字</button></div>
                <div class="seg seg-small" role="group" aria-label="範圍">${mode === "key" ? seg(KEY_SCOPES, "keysScope", ui.keysScope || "all") : seg(TYPE_RANGES, "keysRange", ui.keysRange || "learned")}</div>
                <label class="check"><input type="checkbox" id="keys-hint" ${ui.keysHint === false ? "" : "checked"}>鍵盤上亮出要按的鍵</label>
                ${mode === "type" ? `<label class="check"><input type="checkbox" id="keys-hidezy" ${ui.keysHideZy ? "checked" : ""}>隱藏注音（看字打）</label>` : ""}
            </div>
            <div class="paper keys-stage">${stage}</div>
            <div class="paper keys-right">
                <p class="stat">${stats}</p>
                <p class="muted">${bestText}</p>
                <p class="muted small">直接按實體鍵盤（不用切換輸入法，注音輸入法開著也可以）；也可以點下面的鍵。</p>
                <button class="pill" type="button" id="keys-restart">重新開始</button>
            </div>`;
        const kbHost = $("kb");
        if (!kbHost.children.length) {
            kbHost.innerHTML = kbHtml(false);
        }
        const hint = ui.keysHint !== false;
        markKeys(kbHost, t && hint ? t.steps : [], kb.pos);
        $("kb-hint-text").textContent = t && hint ? (mode === "key" ? "按亮起的鍵" : "依數字順序按亮起的鍵") : "";
    }

    function keysPress(code) {
        const t = keysTarget();
        const kbHost = $("kb");
        if (!t) {
            if (kb.done && code === "Enter") {
                newKeysRound();
                renderKeys();
            }
            return;
        }
        if (!Core.SYM_OF_CODE[code]) {
            return;
        }
        if (!kb.start) {
            kb.start = Date.now();
        }
        kb.presses += 1;
        const want = t.steps[kb.pos];
        if (code === want) {
            flashKey(kbHost, code, true);
            kb.pos += 1;
            if (kb.pos >= t.steps.length) {
                kb.pos = 0;
                kb.idx += 1;
                if (ui.keysMode === "type") {
                    speak(t.ch);
                }
                if (kb.idx >= kb.list.length) {
                    kb.done = true;
                    kb.end = Date.now();
                    const elapsed = kb.end - kb.start;
                    if (ui.keysMode === "key") {
                        const k = `key-${ui.keysScope || "all"}`;
                        if (!ui.keyBest[k] || elapsed < ui.keyBest[k]) {
                            ui.keyBest[k] = elapsed;
                        }
                    } else {
                        const k = `type-${ui.keysRange || "learned"}`;
                        const cpm = Core.perMinute(kb.list.length, elapsed);
                        if (!ui.keyBest[k] || cpm > ui.keyBest[k]) {
                            ui.keyBest[k] = cpm;
                        }
                    }
                    saveUi();
                }
            }
        } else {
            kb.errors += 1;
            flashKey(kbHost, code, false);
        }
        renderKeys();
    }

    document.querySelector('[data-panel="keys"]').addEventListener("click", (e) => {
        const m = e.target.closest("[data-keys-mode]");
        if (m) {
            ui.keysMode = m.dataset.keysMode;
            saveUi();
            newKeysRound();
            renderKeys();
            return;
        }
        const s = e.target.closest("[data-keys-set]");
        if (s) {
            ui[s.dataset.keysSet] = s.dataset.val;
            saveUi();
            newKeysRound();
            renderKeys();
            return;
        }
        if (e.target.closest("#keys-restart") || e.target.closest("#keys-again")) {
            newKeysRound();
            renderKeys();
            return;
        }
        const key = e.target.closest("#kb .key");
        if (key) {
            keysPress(key.dataset.code);
        }
    });

    document.querySelector('[data-panel="keys"]').addEventListener("change", (e) => {
        if (e.target.id === "keys-hint") {
            ui.keysHint = e.target.checked;
        } else if (e.target.id === "keys-hidezy") {
            ui.keysHideZy = e.target.checked;
        }
        saveUi();
        renderKeys();
    });

    // ---------- 錯題本 ----------

    function renderBook() {
        const list = Core.bookList(ui.book);
        const host = $("book-host");
        if (!list.length) {
            host.innerHTML = `<div class="paper book-empty"><h2>錯題本是空的</h2><p>在課程、四聲、易混淆或測驗答錯的字會放進來；同一個字連續答對 2 次就會移出。</p></div>`;
            return;
        }
        host.innerHTML = `
            <div class="paper book-head">
                <div><h2>錯題本・${list.length} 個字</h2><p class="sub">錯越多次的排越前面；在任何地方連續答對 2 次就移出。點字可以聽。</p></div>
                <div class="book-actions">
                    <button class="pill pill-accent" type="button" data-book-test="read">練習：看字選注音</button>
                    <button class="pill" type="button" data-book-test="listen">練習：聽音選字</button>
                    <button class="pill" type="button" data-book-test="type">練習：看字打注音</button>
                    <button class="pill" type="button" id="book-clear">清空</button>
                </div>
            </div>
            <ul class="book-list">${list
                .map((x) => `<li class="paper book-item">${wordCard(x.ch, x.zy)}<span class="muted">錯 ${x.wrong} 次${x.streak ? "・已對 1 次" : ""}</span><button class="x" type="button" data-book-del="${esc(x.ch)}" aria-label="移出${esc(x.ch)}">×</button></li>`)
                .join("")}</ul>`;
    }

    document.querySelector('[data-panel="book"]').addEventListener("click", (e) => {
        const del = e.target.closest("[data-book-del]");
        if (del) {
            delete ui.book[del.dataset.bookDel];
            saveUi();
            renderBookCount();
            renderBook();
            return;
        }
        if (e.target.closest("#book-clear")) {
            if (window.confirm("清空錯題本？")) {
                ui.book = {};
                saveUi();
                renderBookCount();
                renderBook();
            }
            return;
        }
        const t = e.target.closest("[data-book-test]");
        if (t) {
            ui.testType = t.dataset.bookTest;
            ui.testRange = "book";
            ui.testCount = 20;
            saveUi();
            quizzes.test = null;
            openTab("test");
            startTest();
        }
    });

    // ---------- 實體鍵盤 ----------

    document.addEventListener("keydown", (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) {
            return;
        }
        const tag = (e.target.tagName || "").toLowerCase();
        if (tag === "input" || tag === "select" || tag === "textarea") {
            return;
        }
        const tab = ui.tab;
        if (tab === "keys") {
            if (Core.SYM_OF_CODE[e.code] || e.code === "Enter") {
                e.preventDefault();
                keysPress(e.code);
            }
            return;
        }
        const ctx = tab === "course" ? "course" : tab === "test" ? "test" : null;
        const q = ctx && quizzes[ctx];
        if (q && !q.done) {
            const cur = q.qs[q.i];
            if (cur.type === "type" && q.picked === null) {
                if (Core.SYM_OF_CODE[e.code] || e.code === "Backspace") {
                    e.preventDefault();
                    typeQuizKey(ctx, e.code);
                }
                return;
            }
            if (q.picked === null && /^Digit[1-4]$/.test(e.code)) {
                const opt = cur.options[Number(e.code.slice(5)) - 1];
                if (opt !== undefined) {
                    e.preventDefault();
                    answerQuiz(ctx, opt);
                }
                return;
            }
            if (q.picked !== null && e.code === "Enter") {
                e.preventDefault();
                nextQuiz(ctx);
                return;
            }
            if (e.code === "Space" && ["listen", "tone", "listenChar"].includes(cur.type)) {
                e.preventDefault();
                speak(cur.ch);
            }
            return;
        }
        if (tab === "confuse" && confQ.cur) {
            if (confQ.picked === null && (e.code === "Digit1" || e.code === "Digit2")) {
                e.preventDefault();
                pickConf(e.code === "Digit1" ? "a" : "b");
            } else if (confQ.picked !== null && e.code === "Enter") {
                e.preventDefault();
                nextConf();
            } else if (e.code === "Space") {
                e.preventDefault();
                speak(confQ.cur.pair[confQ.cur.ans][0]);
            }
        }
    });

    // ---------- 分頁與啟動 ----------

    /** 量出分頁內容上方的高度，桌面版讓分頁填滿一個畫面。 */
    function fitPanel() {
        const panel = document.querySelector("[data-panel]:not([hidden])");
        if (panel) {
            const top = panel.getBoundingClientRect().top + window.scrollY;
            document.documentElement.style.setProperty("--zy-chrome", `${Math.round(top)}px`);
        }
    }

    window.addEventListener("resize", fitPanel);

    function openTab(tab) {
        if (!TABS.includes(tab)) {
            tab = "course";
        }
        document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
        document.querySelectorAll("[data-panel]").forEach((p) => {
            p.hidden = p.dataset.panel !== tab;
        });
        stopRecording(true);
        spellRunning += 1;
        if (synth) {
            synth.cancel();
        }
        ui.tab = tab;
        saveUi();
        ({
            course: renderCourse,
            chart: renderChart,
            spell: renderSpell,
            tones: renderTones,
            confuse: renderConfuse,
            test: renderTest,
            keys: renderKeys,
            book: renderBook
        })[tab]();
        fitPanel();
    }

    $("tabs").addEventListener("click", (e) => {
        const b = e.target.closest("[data-tab]");
        if (b) {
            openTab(b.dataset.tab);
        }
    });
    $("tabs").addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") {
            return;
        }
        e.stopPropagation();
        const tabs = [...document.querySelectorAll("#tabs [data-tab]")];
        const i = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
        const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        openTab(next.dataset.tab);
        next.focus();
    });

    $("voice-select").addEventListener("change", () => {
        const voice = currentVoice();
        ui.voice = voice ? voice.voiceURI : "";
        saveUi();
        speak("你好，我們來學注音。");
    });
    $("slow-toggle").checked = Boolean(ui.slow);
    $("slow-toggle").addEventListener("change", () => {
        ui.slow = $("slow-toggle").checked;
        saveUi();
    });

    if (synth) {
        loadVoices();
        if (typeof synth.addEventListener === "function") {
            synth.addEventListener("voiceschanged", loadVoices);
        } else {
            synth.onvoiceschanged = loadVoices;
        }
    } else {
        loadVoices();
    }

    renderRing();
    renderBookCount();
    openTab(ui.tab);
})();
