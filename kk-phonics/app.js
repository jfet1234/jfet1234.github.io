/*
 * KK 音標教室介面：課程、拆單字、字母對照、音標表與說明、口腔側面圖、拼讀練習、聽力挑戰、語音與錄音。
 * 資料與出題在 core.js，拆單字規則在 decode.js，課程資料在 lessons.js；這裡只負責畫面與事件。
 */
(function () {
    "use strict";

    const Core = window.KKCore;
    const UI_KEY = "kk_phonics_v1";
    const $ = (id) => document.getElementById(id);
    const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
    ui.learned = Array.isArray(ui.learned) ? ui.learned.filter((id) => Core.get(id)) : [];
    ui.best = ui.best && typeof ui.best === "object" ? ui.best : {};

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
        if (!synth) {
            $("voice-select").innerHTML = "<option>不支援朗讀</option>";
            $("voice-select").disabled = true;
            return;
        }
        voices = synth.getVoices().filter((v) => /^en[-_]/i.test(v.lang) || v.lang === "en");
        // 美式優先，其次英式，其他英文放後面。
        const rank = (v) => (/en[-_]US/i.test(v.lang) ? 0 : /en[-_]GB/i.test(v.lang) ? 1 : 2);
        voices.sort((a, b) => rank(a) - rank(b) || Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
        const select = $("voice-select");
        select.innerHTML = voices.length
            ? voices.map((v, i) => `<option value="${i}">${esc(v.name)}（${esc(v.lang)}）</option>`).join("")
            : "<option>找不到英文語音</option>";
        if (voices.length) {
            const saved = voices.findIndex((v) => v.voiceURI === ui.voice);
            select.value = String(saved >= 0 ? saved : 0);
        }
        select.disabled = !voices.length;
        showVoiceNotice();
        if (typeof fitPanel === "function") {
            fitPanel();
        }
    }

    function showVoiceNotice() {
        const notice = $("voice-notice");
        if (!synth) {
            notice.textContent = "這個瀏覽器不支援朗讀，聽不到示範音。請改用 Safari、Chrome 或 Edge。";
            notice.hidden = false;
        } else if (!voices.length) {
            notice.textContent = "目前沒有英文語音。可以到系統設定的「輔助使用 → 語音內容」下載英文語音，再重新整理。";
            notice.hidden = false;
        } else {
            notice.hidden = true;
        }
    }

    function currentVoice() {
        return voices[Number($("voice-select").value)] || null;
    }

    /** 念出英文；回傳 Promise，念完（或失敗）才 resolve。 */
    function speak(text, options = {}) {
        return new Promise((resolve) => {
            if (!synth) {
                showVoiceNotice();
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
                u.lang = "en-US";
            }
            const slow = options.slow ?? ui.slow;
            u.rate = slow ? 0.55 : 0.9;
            u.onend = u.onerror = () => resolve();
            synth.speak(u);
        });
    }

    // ---------- 錄音比對（只存在記憶體，不存檔、不上傳） ----------

    const recorder = { media: null, stream: null, chunks: [], url: "", word: "", host: null, timer: 0 };

    function recSupported() {
        return Boolean(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    }

    function renderRec(host, word) {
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
            host.innerHTML = `<p class="rec-note">錄音比對需要用 <b>http://127.0.0.1</b> 或 <b>https</b> 網址開啟，且瀏覽器允許麥克風。</p>`;
            return;
        }
        const recording = recorder.media && recorder.media.state === "recording";
        host.innerHTML = `
            <span class="rec-label">跟著念「${esc(word)}」：</span>
            <button class="ghost rec-btn${recording ? " is-on" : ""}" type="button" data-rec-act="rec">${recording ? "■ 停止錄音" : "● 錄我的發音"}</button>
            <button class="ghost" type="button" data-rec-act="mine" ${recorder.url ? "" : "disabled"}>▶ 聽自己</button>
            <button class="ghost" type="button" data-rec-act="both" ${recorder.url ? "" : "disabled"}>⇄ 示範＋自己</button>
            <span class="rec-note" data-rec-msg>${recording ? "錄音中，最多 4 秒…" : recorder.url ? "錄好了，比比看哪裡不一樣。" : "錄音只留在這個頁面，關掉就消失。"}</span>`;
    }

    async function startRecording() {
        try {
            recorder.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
            const msg = recorder.host && recorder.host.querySelector("[data-rec-msg]");
            if (msg) {
                msg.textContent = "沒有取得麥克風權限，請在瀏覽器網址列旁允許麥克風。";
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
        recorder.timer = setTimeout(() => stopRecording(), 4000);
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
        } else if (act === "mine") {
            await playMine();
        } else if (act === "both") {
            await speak(recorder.word);
            await new Promise((r) => setTimeout(r, 350));
            await playMine();
        }
    });

    // ---------- 口腔側面圖與正面嘴型 ----------

    // 座標：臉朝左，viewBox 0 0 200 220。上顎由前到後的取樣點，用來讓高舌位貼近但不穿過上顎。
    const PALATE = [[46, 88], [56, 86], [70, 76], [90, 70], [110, 72], [128, 78], [146, 84]];

    function palateY(x) {
        for (let i = 1; i < PALATE.length; i += 1) {
            const [x0, y0] = PALATE[i - 1];
            const [x1, y1] = PALATE[i];
            if (x <= x1) {
                return y0 + ((Math.max(x, x0) - x0) / (x1 - x0)) * (y1 - y0);
            }
        }
        return PALATE[PALATE.length - 1][1];
    }

    // 母音的舌頭最高點：h 越大越高、b 越大越後面；jaw 是下巴往下的距離。
    function vowelTongue(t, jaw, rc) {
        const px = 74 + t.b * 52;
        const high = palateY(px) + 8;
        const low = 116;
        const peak = [px, low - t.h * (low - high) + jaw * 0.3];
        const tip = rc ? [64, 90 + jaw * 0.3] : [50, 112 + jaw];
        return { tip, peak, curl: Boolean(rc) };
    }

    function consTongue(place, manner, jaw) {
        switch (place) {
            case "dental":
                return { tip: [39, 105], peak: [92, 98] };
            case "alveolar":
                return { tip: [55, manner === "fric" ? 94 : 90], peak: [92, 99] };
            case "postalveolar":
                return { tip: [60, 96], peak: [80, 84] };
            case "retroflex":
                return { tip: [64, 88], peak: [100, 98], curl: true };
            case "palatal":
                return { tip: [50, 112], peak: [92, 78] };
            case "velar":
                return { tip: [50, 112 + jaw], peak: [128, 81] };
            default:
                return { tip: [50, 112 + jaw], peak: [96, 100 + jaw * 0.4] };
        }
    }

    const MARKS = {
        bilabial: [31, 105], labiodental: [42, 104], dental: [41, 104], alveolar: [55, 86],
        postalveolar: [70, 77], retroflex: [64, 82], palatal: [92, 70], velar: [128, 76], glottal: [150, 196]
    };

    function tonguePath(shape) {
        const [tx, ty] = shape.tip;
        const [px, py] = shape.peak;
        // 捲舌：舌尖朝上往後翹起。
        const front = shape.curl
            ? `M ${tx} ${ty} C ${tx - 3} ${ty + 4} ${tx - 1} ${ty + 10} ${tx + 6} ${ty + 12} C ${tx + 16} ${py} ${px - 16} ${py} ${px} ${py}`
            : `M ${tx} ${ty} C ${tx + 6} ${ty - 8} ${px - 22} ${py} ${px} ${py}`;
        const back = `C ${px + 18} ${py} 142 ${py + 10} 142 138 L 140 184 L 126 186 Q 84 152 ${tx + 3} ${ty + 10} Q ${tx - 4} ${ty + 6} ${tx} ${ty} Z`;
        return `${front} ${back}`;
    }

    /** 根據音標的某一個狀態（起點或終點）畫口腔側面圖。 */
    function sideSvg(item, phase) {
        const isCons = item.g === "cons";
        const lips = phase === "to" && item.lipsTo ? item.lipsTo : item.lips;
        const [round, open] = lips;
        const tongueCfg = phase === "to" && item.tongueTo ? item.tongueTo : item.tongue;
        const place = isCons ? item.tongue : typeof tongueCfg === "string" ? tongueCfg : null;
        const jaw = open * 14;
        const pro = Math.max(0, round) * 5;
        const nasal = item.manner === "nasal";

        let shape;
        if (isCons) {
            shape = consTongue(place, item.manner, jaw);
        } else if (place) {
            shape = consTongue(place, "approx", jaw);
        } else {
            shape = vowelTongue(tongueCfg, jaw, item.rc);
        }

        // 嘴唇：張嘴程度 0 時上下唇剛好碰在一起；唇齒音的下唇縮到上齒下方。
        const upperLip = { x: 33 - pro, y: 100 - open * 2 };
        let lowerLip = { x: 34 - pro, y: 110 + jaw };
        if (place === "labiodental") {
            lowerLip = { x: 41, y: 106 };
        }
        const mouthY = (upperLip.y + lowerLip.y) / 2;

        // 軟顎：一般音往上貼住咽喉後壁擋住鼻腔；鼻音時垂下，讓氣走鼻子。
        const palate = "M 46 88 Q 52 84 56 86 Q 64 78 70 76 Q 90 66 110 72 Q 122 75 128 78";
        const velum = nasal ? "Q 142 84 138 100" : "Q 148 78 156 86";

        const [px, py] = shape.peak;
        const mouthAir = `M 150 198 L 150 120 Q 148 ${py - 6} ${px} ${py - 7} Q ${shape.tip[0] + 14} ${py - 7} 12 ${mouthY}`;
        const noseAir = "M 150 198 L 150 100 Q 152 62 112 58 L 20 64";
        const closedLips = place === "bilabial" && item.manner === "stop";
        const air = nasal ? noseAir : closedLips ? "" : mouthAir;
        const voiced = isCons ? item.voiced : true;
        const mark = place ? MARKS[place] : null;
        const markLabel = place ? Core.PLACES[place] : "";

        return `
            <svg class="side" viewBox="0 0 200 220" role="img" aria-label="口腔側面圖${markLabel ? "：" + esc(markLabel) : ""}">
                <path class="head" d="M 96 6 C 60 4 40 20 36 40 L 20 60 Q 16 66 23 68 L 30 70 Q 27 82 29 94"/>
                <path class="head" d="M 30 ${116 + jaw} Q 29 ${132 + jaw} 40 ${144 + jaw} Q 66 ${160 + jaw} 104 ${156 + jaw * 0.5} Q 118 170 122 216"/>
                <path class="nasal" d="M 22 66 Q 70 50 140 54 Q 156 58 158 76"/>
                <path class="wall" d="M 158 62 Q 163 130 158 216"/>
                <path class="palate" d="${palate} ${velum}"/>
                <path class="teeth" d="M 42 89 L 48 89 L 49 102 Q 46 104 43 101 Z"/>
                <path class="teeth" d="M 43 ${111 + jaw} Q 46 ${108 + jaw} 49 ${111 + jaw} L 49 ${122 + jaw} L 43 ${122 + jaw} Z"/>
                <path class="tongue" d="${tonguePath(shape)}"/>
                <ellipse class="lip" cx="${upperLip.x}" cy="${upperLip.y}" rx="7.5" ry="5"/>
                <ellipse class="lip" cx="${lowerLip.x}" cy="${lowerLip.y}" rx="7.5" ry="5"/>
                ${air ? `<path class="air" d="${air}"/>` : ""}
                <g class="larynx">
                    <path d="M 142 198 L 157 198 M 142 202 L 157 202"/>
                    ${voiced ? '<path class="wave" d="M 162 194 q 3 -4 6 0 t 6 0 t 6 0"/>' : ""}
                </g>
                ${mark ? `<circle class="mark" cx="${mark[0]}" cy="${mark[1]}" r="4.5"/>` : ""}
            </svg>`;
    }

    /** 正面嘴型：嘴唇圓或展、張多大，唇齒音與齒間音另外畫牙齒、舌尖。 */
    function lipsSvg(item, phase) {
        const lips = phase === "to" && item.lipsTo ? item.lipsTo : item.lips;
        const [round, open] = lips;
        const rx = 30 - round * 10;
        const innerRy = Math.max(0.6, open * 15);
        const ry = innerRy + 7 + Math.max(0, round) * 3;
        const innerRx = Math.max(6, rx - 8 - Math.max(0, round) * 3);
        const place = item.g === "cons" ? item.tongue : null;
        let extra = "";
        if (place === "labiodental") {
            extra = `<rect class="teeth" x="${60 - innerRx * 0.7}" y="${45 - 4}" width="${innerRx * 1.4}" height="7" rx="1.5"/>`;
        } else if (open > 0.18) {
            extra = `<rect class="teeth" x="${60 - innerRx * 0.65}" y="${45 - innerRy}" width="${innerRx * 1.3}" height="${Math.min(6, innerRy * 0.55)}" rx="1.5"/>`;
        }
        if (place === "dental") {
            extra += `<ellipse class="tongue" cx="60" cy="47" rx="${innerRx * 0.6}" ry="4"/>`;
        }
        const desc = round > 0.4 ? "嘴唇圓" : round < -0.4 ? "嘴角拉開" : "嘴唇自然";
        const size = open < 0.05 ? "閉起" : open < 0.35 ? "微開" : open < 0.7 ? "半開" : "張大";
        return `
            <svg class="front" viewBox="0 0 120 90" role="img" aria-label="正面嘴型：${desc}、${size}">
                <ellipse class="lip" cx="60" cy="45" rx="${rx}" ry="${ry}"/>
                <ellipse class="mouth" cx="60" cy="45" rx="${innerRx}" ry="${innerRy}"/>
                ${extra}
            </svg>
            <p class="front-cap">${desc}・${size}</p>`;
    }

    // ---------- 音標表 ----------

    let currentId = Core.get(ui.sym) ? ui.sym : "i";
    let phaseTimer = 0;

    function symButton(id) {
        const item = Core.get(id);
        const classes = ["sym"];
        if (item.tag) {
            classes.push(`tag-${item.tag}`);
        }
        if (ui.learned.includes(id)) {
            classes.push("is-done");
        }
        return `<button type="button" class="${classes.join(" ")}" data-sym="${esc(id)}" aria-pressed="${id === currentId}">
            <span class="sym-kk">${esc(id)}</span><span class="sym-zh">${esc(item.s || item.zh.replace(/（.*）/, ""))}</span></button>`;
    }

    function renderBoard() {
        $("board").innerHTML = Core.GROUPS.map((group) => {
            let body;
            if (group.id === "cons") {
                body = Core.CONS_ROWS.map((row) => `<div class="cons-row">${row.map(symButton).join("")}</div>`).join("");
                body = `<div class="cons-grid">${body}</div>`;
            } else {
                body = `<div class="sym-grid">${Core.SYMBOLS.filter((s) => s.g === group.id).map((s) => symButton(s.id)).join("")}</div>`;
            }
            return `<div class="group"><h2>${group.name}</h2><p class="group-note">${group.note}</p>${body}</div>`;
        }).join("");
        $("learned-count").textContent = ui.learned.length;
        $("total-count").textContent = Core.SYMBOLS.length;
        $("learned-bar").style.width = `${(ui.learned.length / Core.SYMBOLS.length) * 100}%`;
    }

    /** 把 KK 切字後輸出；span 範圍內的音標加上強調。 */
    function kkHtml(kk, focusId, options = {}) {
        const tokens = Core.tokenize(kk) || [];
        const span = focusId ? Core.locate(tokens, focusId) : null;
        const html = tokens.map((tok, i) => {
            const hot = span && i >= span[0] && i < span[1];
            if (tok.k === "stress") {
                return `<span class="stress" title="${tok.t === "ˋ" ? "重音" : "次重音"}">${tok.t}</span>`;
            }
            if (options.clickable) {
                return `<button type="button" class="tok${hot ? " hot" : ""}" data-tok="${esc(tok.t)}">${esc(tok.t)}</button>`;
            }
            return `<span class="tok${hot ? " hot" : ""}">${esc(tok.t)}</span>`;
        }).join("");
        return `<span class="kk">[${html}]</span>`;
    }

    function mannerText(item) {
        if (item.g !== "cons") {
            const t = item.tongue;
            if (typeof t !== "object") {
                return "";
            }
            const h = t.h > 0.7 ? "高" : t.h > 0.4 ? "中" : "低";
            const b = t.b > 0.7 ? "後" : t.b > 0.35 ? "中" : "前";
            return `舌頭：${b}、${h}`;
        }
        return Core.MANNERS[item.manner];
    }

    function renderDetail() {
        clearInterval(phaseTimer);
        const item = Core.get(currentId);
        const learned = ui.learned.includes(item.id);
        const glide = Boolean(item.lipsTo);
        const pairs = Core.PAIRS.filter((p) => p.a === item.id || p.b === item.id);
        const voicedText = item.g === "cons" ? (item.voiced ? "聲帶震動（摸喉嚨會麻）" : "聲帶不震動（只有氣）") : "聲帶震動";
        const tags = [
            item.tag === "new" ? '<span class="badge badge-new">中文沒有</span>' : "",
            item.tag === "hard" ? '<span class="badge badge-hard">常搞混</span>' : "",
            item.pair ? `<button class="badge badge-link" type="button" data-sym="${esc(item.pair)}">配對：${esc(item.pair)}</button>` : ""
        ].join("");

        $("detail").innerHTML = `
            <div class="detail-head">
                <div class="big-kk">[${esc(item.id)}]</div>
                <div class="head-text">
                    <p class="eyebrow">${Core.GROUPS.find((g) => g.id === item.g).name}</p>
                    <p class="zh">像中文的 <b>${esc(item.zh)}</b></p>
                    <div class="badges">${tags}</div>
                </div>
                <button class="btn" type="button" data-say="${esc(item.ex[0][0])}">▶ 聽 ${esc(item.ex[0][0])}</button>
            </div>

            <div class="figure">
                <div class="fig-side" id="fig-side">${sideSvg(item, "from")}</div>
                <div class="fig-meta">
                    <div class="fig-front" id="fig-front">${lipsSvg(item, "from")}</div>
                    <ul class="facts">
                        ${item.g === "cons" ? `<li><b>位置</b>${esc(Core.PLACES[item.tongue])}</li>` : ""}
                        <li><b>方式</b>${esc(mannerText(item))}</li>
                        <li><b>聲帶</b>${voicedText}</li>
                    </ul>
                    ${glide ? `<div class="seg small" id="phase-seg" role="radiogroup" aria-label="滑音起點終點">
                        <button type="button" role="radio" data-phase="from" aria-checked="true">起點 ${esc(item.from === "a" ? "ㄚ" : item.from)}</button>
                        <button type="button" role="radio" data-phase="to" aria-checked="false">終點 ${esc(item.to)}</button>
                    </div>` : ""}
                </div>
            </div>
            <p class="fig-legend"><i class="lg lg-tongue"></i>舌頭 <i class="lg lg-air"></i>氣流${item.manner === "nasal" ? "（從鼻子）" : ""} <i class="lg lg-mark"></i>發音位置 <i class="lg lg-voice"></i>聲帶震動</p>

            <ol class="steps">
                <li><span>嘴巴</span>${esc(item.steps[0])}</li>
                <li><span>舌頭</span>${esc(item.steps[1])}</li>
                <li><span>聲音</span>${esc(item.steps[2])}</li>
            </ol>
            <p class="warn"><b>常見錯誤</b>${esc(item.warn)}</p>

            <h3>例字（點一下聽）</h3>
            <div class="examples">
                ${item.ex.map(([w, kk]) => `<button type="button" class="ex" data-say="${esc(w)}"><span class="ex-w">${esc(w)}</span>${kkHtml(kk, item.id)}</button>`).join("")}
            </div>

            ${pairs.length ? `<h3>容易搞混</h3><div class="pair-links">${pairs.map((p) => {
                const w = p.words[0];
                return `<div class="pair-link">
                    <button type="button" class="ghost" data-say="${esc(w[0])}">${esc(w[0])} ${kkHtml(w[1], p.a)}</button>
                    <span class="vs">vs</span>
                    <button type="button" class="ghost" data-say="${esc(w[2])}">${esc(w[2])} ${kkHtml(w[3], p.b)}</button>
                    <button type="button" class="link" data-quiz-pair="${esc(p.id)}">練習「${esc(p.title)}」→</button>
                </div>`;
            }).join("")}</div>` : ""}

            <div class="rec" data-rec="detail"></div>
            <div class="row between detail-foot">
                <button type="button" class="ghost" data-step="-1">← 上一個</button>
                <button type="button" class="learn${learned ? " is-done" : ""}" data-learn aria-pressed="${learned}">${learned ? "✓ 已學會" : "標記為學會"}</button>
                <button type="button" class="ghost" data-step="1">下一個 →</button>
            </div>`;

        renderRec($("detail").querySelector('[data-rec="detail"]'), item.ex[0][0]);
        if (glide && !reduceMotion) {
            let phase = "from";
            phaseTimer = setInterval(() => {
                phase = phase === "from" ? "to" : "from";
                setPhase(item, phase);
            }, 1400);
        }
    }

    function setPhase(item, phase) {
        $("fig-side").innerHTML = sideSvg(item, phase);
        $("fig-front").innerHTML = lipsSvg(item, phase);
        document.querySelectorAll("#phase-seg [data-phase]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.phase === phase)));
    }

    function selectSym(id, scroll) {
        if (!Core.get(id)) {
            return;
        }
        currentId = id;
        ui.sym = id;
        saveUi();
        document.querySelectorAll(".board [data-sym]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sym === id)));
        renderDetail();
        // 手機版說明在音標表上面；寬螢幕的說明卡比畫面高、不跟著捲，捲到下面點選時也捲回說明。
        const detailTop = $("detail").getBoundingClientRect().top;
        if (scroll && (window.matchMedia("(max-width: 900px)").matches || detailTop < 0)) {
            $("detail").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
    }

    $("board").addEventListener("click", (e) => {
        const b = e.target.closest("[data-sym]");
        if (b) {
            selectSym(b.dataset.sym, true);
        }
    });

    $("detail").addEventListener("click", (e) => {
        const target = e.target;
        const sym = target.closest("[data-sym]");
        const step = target.closest("[data-step]");
        const phase = target.closest("[data-phase]");
        const quizPair = target.closest("[data-quiz-pair]");
        if (sym) {
            selectSym(sym.dataset.sym, false);
        } else if (step) {
            const ids = Core.SYMBOLS.map((s) => s.id);
            const i = (ids.indexOf(currentId) + Number(step.dataset.step) + ids.length) % ids.length;
            selectSym(ids[i], false);
        } else if (target.closest("[data-learn]")) {
            const i = ui.learned.indexOf(currentId);
            if (i >= 0) {
                ui.learned.splice(i, 1);
            } else {
                ui.learned.push(currentId);
            }
            saveUi();
            renderBoard();
            renderDetail();
        } else if (phase) {
            clearInterval(phaseTimer);
            setPhase(Core.get(currentId), phase.dataset.phase);
        } else if (quizPair) {
            quiz.mode = "pair";
            quiz.pairs = [quizPair.dataset.quizPair];
            openTab("quiz");
            newQuestion(true);
        }
    });

    // 任何有 data-say 的按鈕都念出來。
    document.addEventListener("click", (e) => {
        const b = e.target.closest("[data-say]");
        if (b) {
            speak(b.dataset.say);
        }
    });

    // ---------- 拼讀練習 ----------

    const read = { level: [1, 2, 3, 0].includes(ui.level) ? ui.level : 1, index: Number.isInteger(ui.readIndex) ? ui.readIndex : 0 };

    function readList() {
        return Core.WORDS.filter((l) => !read.level || l.level === read.level).flatMap((l) => l.list);
    }

    function renderLevelSeg() {
        const levels = [[1, Core.LEVEL_NAMES[1]], [2, Core.LEVEL_NAMES[2]], [3, Core.LEVEL_NAMES[3]], [0, "全部"]];
        $("level-seg").innerHTML = levels.map(([v, name]) =>
            `<button type="button" role="radio" data-level="${v}" aria-checked="${read.level === v}">${name}</button>`).join("");
    }

    function renderRead() {
        const list = readList();
        read.index = ((read.index % list.length) + list.length) % list.length;
        const [word, kk] = list[read.index];
        $("read-count").textContent = `第 ${read.index + 1}／${list.length} 個`;
        $("read-kk").innerHTML = kkHtml(kk, null, { clickable: true });
        const hidden = $("hide-word").checked && !read.revealed;
        $("read-word").textContent = hidden ? "按這裡看答案" : word;
        $("read-word").classList.toggle("is-hidden", hidden);
        const parts = Core.stressParts(kk);
        $("read-syllables").innerHTML = parts.length > 1 || parts.some((p) => p.stress)
            ? parts.map((p) => `<span class="syl ${p.stress || "weak"}">${esc(p.text)}<small>${p.stress === "primary" ? "重" : p.stress === "secondary" ? "次重" : "輕"}</small></span>`).join("")
            : "";
        $("read-hint").textContent = "點上面任何一個音標，這裡會告訴你怎麼念。";
        renderRec(document.querySelector('[data-rec="read"]'), word);
        ui.level = read.level;
        ui.readIndex = read.index;
        saveUi();
    }

    function moveRead(delta) {
        read.index += delta;
        read.revealed = false;
        renderRead();
    }

    $("level-seg").addEventListener("click", (e) => {
        const b = e.target.closest("[data-level]");
        if (b) {
            read.level = Number(b.dataset.level);
            read.index = 0;
            read.revealed = false;
            renderLevelSeg();
            renderRead();
        }
    });
    $("read-kk").addEventListener("click", (e) => {
        const b = e.target.closest("[data-tok]");
        if (!b) {
            return;
        }
        document.querySelectorAll("#read-kk .tok").forEach((t) => t.classList.toggle("hot", t === b));
        // 母音後面接 r 時，提示用 r 組合的說明。
        const next = b.nextElementSibling;
        const combo = next && next.dataset.tok === "r" ? Core.get(b.dataset.tok + "r") : null;
        const item = combo || Core.get(b.dataset.tok);
        $("read-hint").innerHTML = `<b class="hint-kk">[${esc(item.id)}]</b> 像 <b>${esc(item.zh)}</b>：${esc(item.steps.join(""))}
            <button type="button" class="link" data-open-sym="${esc(item.id)}">看嘴型圖 →</button>`;
    });
    $("read-hint").addEventListener("click", (e) => {
        const b = e.target.closest("[data-open-sym]");
        if (b) {
            openTab("chart");
            selectSym(b.dataset.openSym, true);
        }
    });
    $("read-word").addEventListener("click", () => {
        read.revealed = true;
        renderRead();
        speak(readList()[read.index][0]);
    });
    $("hide-word").addEventListener("change", () => {
        ui.hideWord = $("hide-word").checked;
        read.revealed = false;
        renderRead();
    });
    $("read-play").addEventListener("click", () => speak(readList()[read.index][0]));
    $("read-prev").addEventListener("click", () => moveRead(-1));
    $("read-next").addEventListener("click", () => moveRead(1));
    $("read-random").addEventListener("click", () => {
        const n = readList().length;
        moveRead(1 + Math.floor(Math.random() * (n - 1)));
    });

    // ---------- 聽力挑戰 ----------

    const quiz = {
        mode: ui.quizMode === "fill" ? "fill" : "pair",
        pairs: Array.isArray(ui.quizPairs) ? ui.quizPairs.filter((id) => Core.PAIRS.some((p) => p.id === id)) : [],
        group: ["vowel", "cons", ""].includes(ui.quizGroup) ? ui.quizGroup : "",
        q: null, answered: false, right: 0, total: 0, streak: 0
    };

    function renderQuizFilters() {
        document.querySelectorAll("#mode-seg [data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === quiz.mode)));
        $("pair-filter").hidden = quiz.mode !== "pair";
        $("fill-filter").hidden = quiz.mode !== "fill";
        $("pair-filter").innerHTML = `<button type="button" class="chip" data-pair="" aria-pressed="${!quiz.pairs.length}">全部</button>` +
            Core.PAIRS.map((p) => `<button type="button" class="chip" data-pair="${esc(p.id)}" aria-pressed="${quiz.pairs.includes(p.id)}">${esc(p.a)}／${esc(p.b)}</button>`).join("");
        const groups = [["", "全部音標"], ["vowel", "母音與組合"], ["cons", "子音"]];
        $("fill-filter").innerHTML = groups.map(([v, name]) => `<button type="button" class="chip" data-group="${v}" aria-pressed="${quiz.group === v}">${name}</button>`).join("");
    }

    function fillIds() {
        if (!quiz.group) {
            return null;
        }
        return Core.SYMBOLS.filter((s) => (quiz.group === "cons" ? s.g === "cons" : s.g !== "cons")).map((s) => s.id);
    }

    function questionWord(q) {
        return q.type === "pair" ? q.options[q.answer].word : q.word;
    }

    function newQuestion(play) {
        quiz.q = quiz.mode === "pair" ? Core.pairQuestion(quiz.pairs) : Core.fillQuestion(fillIds());
        quiz.answered = false;
        ui.quizMode = quiz.mode;
        ui.quizPairs = quiz.pairs;
        ui.quizGroup = quiz.group;
        saveUi();
        renderQuestion();
        if (play) {
            speak(questionWord(quiz.q));
        }
    }

    function renderQuestion() {
        const q = quiz.q;
        $("quiz-feedback").hidden = true;
        $("quiz-next").hidden = true;
        if (q.type === "pair") {
            $("quiz-ask").textContent = "聽聽看，念的是哪一個字？";
            $("quiz-q").innerHTML = `<span class="muted">${esc(q.pair.title)}：${esc(q.pair.hint)}</span>`;
            $("quiz-options").innerHTML = q.options.map((o, i) =>
                `<button type="button" class="option" data-opt="${i}"><span class="opt-w">${esc(o.word)}</span>${kkHtml(o.kk, o.sym)}</button>`).join("");
        } else {
            $("quiz-ask").textContent = "聽聽看，問號的地方是哪個音標？";
            const html = q.tokens.map((tok, i) => {
                if (i === q.span[0]) {
                    return '<span class="tok blank">？</span>';
                }
                if (i > q.span[0] && i < q.span[1]) {
                    return "";
                }
                return tok.k === "stress" ? `<span class="stress">${tok.t}</span>` : `<span class="tok">${esc(tok.t)}</span>`;
            }).join("");
            $("quiz-q").innerHTML = `<span class="quiz-word">${esc(q.word)}</span><span class="kk">[${html}]</span>`;
            $("quiz-options").innerHTML = q.options.map((id) =>
                `<button type="button" class="option sym-opt" data-opt="${esc(id)}"><span class="opt-kk">${esc(id)}</span><span class="opt-zh">${esc(Core.get(id).zh)}</span></button>`).join("");
        }
        renderScore();
    }

    function renderScore() {
        const best = ui.best[quiz.mode] || 0;
        $("score").textContent = quiz.total
            ? `答對 ${quiz.right}／${quiz.total}・連續 ${quiz.streak}・最佳 ${best}`
            : `最佳連續答對 ${best}`;
    }

    function answer(choice) {
        if (quiz.answered) {
            return;
        }
        const q = quiz.q;
        quiz.answered = true;
        const correctKey = q.type === "pair" ? String(q.answer) : q.answer;
        const ok = String(choice) === correctKey;
        quiz.total += 1;
        if (ok) {
            quiz.right += 1;
            quiz.streak += 1;
            if (quiz.streak > (ui.best[quiz.mode] || 0)) {
                ui.best[quiz.mode] = quiz.streak;
                saveUi();
            }
        } else {
            quiz.streak = 0;
        }
        document.querySelectorAll("#quiz-options [data-opt]").forEach((b) => {
            b.disabled = true;
            if (b.dataset.opt === correctKey) {
                b.classList.add("is-right");
            } else if (b.dataset.opt === String(choice)) {
                b.classList.add("is-wrong");
            }
        });

        let body;
        if (q.type === "pair") {
            const [a, b] = q.options;
            body = `<p>${ok ? "答對了！" : `念的是 <b>${esc(q.options[q.answer].word)}</b>。`}${esc(q.pair.hint)}</p>
                <div class="row"><button type="button" class="ghost" data-say="${esc(a.word)}">▶ ${esc(a.word)}</button>
                <button type="button" class="ghost" data-say="${esc(b.word)}">▶ ${esc(b.word)}</button>
                <button type="button" class="link" data-open-sym="${esc(q.pair.a)}">看 ${esc(q.pair.a)} 的嘴型 →</button>
                <button type="button" class="link" data-open-sym="${esc(q.pair.b)}">看 ${esc(q.pair.b)} 的嘴型 →</button></div>`;
        } else {
            const item = q.item;
            body = `<p>${ok ? "答對了！" : `答案是 <b>[${esc(item.id)}]</b>。`}${esc(q.word)} ${kkHtml(q.kk, item.id)}：${esc(item.id)} 像 ${esc(item.zh)}。</p>
                <div class="row"><button type="button" class="ghost" data-say="${esc(q.word)}">▶ 再聽 ${esc(q.word)}</button>
                <button type="button" class="link" data-open-sym="${esc(item.id)}">看 ${esc(item.id)} 的嘴型 →</button></div>`;
        }
        const fb = $("quiz-feedback");
        fb.className = `feedback ${ok ? "is-right" : "is-wrong"}`;
        fb.innerHTML = body;
        fb.hidden = false;
        $("quiz-next").hidden = false;
        renderScore();
    }

    $("mode-seg").addEventListener("click", (e) => {
        const b = e.target.closest("[data-mode]");
        if (b && b.dataset.mode !== quiz.mode) {
            quiz.mode = b.dataset.mode;
            quiz.right = quiz.total = quiz.streak = 0;
            renderQuizFilters();
            newQuestion(false);
        }
    });
    $("pair-filter").addEventListener("click", (e) => {
        const b = e.target.closest("[data-pair]");
        if (!b) {
            return;
        }
        const id = b.dataset.pair;
        if (!id) {
            quiz.pairs = [];
        } else if (quiz.pairs.includes(id)) {
            quiz.pairs = quiz.pairs.filter((x) => x !== id);
        } else {
            quiz.pairs = [...quiz.pairs, id];
        }
        renderQuizFilters();
        newQuestion(false);
    });
    $("fill-filter").addEventListener("click", (e) => {
        const b = e.target.closest("[data-group]");
        if (b) {
            quiz.group = b.dataset.group;
            renderQuizFilters();
            newQuestion(false);
        }
    });
    $("quiz-options").addEventListener("click", (e) => {
        const b = e.target.closest("[data-opt]");
        if (b) {
            answer(b.dataset.opt);
        }
    });
    $("quiz-play").addEventListener("click", () => speak(questionWord(quiz.q)));
    $("quiz-next").addEventListener("click", () => newQuestion(true));
    $("quiz-feedback").addEventListener("click", (e) => {
        const b = e.target.closest("[data-open-sym]");
        if (b) {
            openTab("chart");
            selectSym(b.dataset.openSym, true);
        }
    });

    // ---------- 拆單字 ----------

    const Decode = window.KKDecode;
    const STRESS_NAME = { primary: "重", secondary: "次重", weak: "輕", only: "" };
    const word = { a: null, pick: -1, revealed: new Set(), samples: [] };

    /** 音標的簡短中文提示（音節卡用）。 */
    function nearZh(id) {
        const item = Core.get(id);
        return item ? item.s || item.zh.replace(/（.*）/, "") : id;
    }

    function chunkWhy(c) {
        if (!c.s) {
            return c.why || `${c.t} 在這裡不念。`;
        }
        return c.why || `${c.t} 念 ${c.s}。`;
    }

    function newSamples() {
        const list = Core.shuffle(Decode.WORD_LIST.filter((w) => w.length >= 4), Math.random);
        word.samples = list.slice(0, 8);
    }

    function renderTry() {
        $("word-try").innerHTML = `<span class="muted">試試看：</span>${word.samples.map((w) =>
            `<button type="button" class="chip" data-try="${esc(w)}">${esc(w)}</button>`).join("")}
            <button type="button" class="link" data-try-more>換一批</button>`;
    }

    function analyzeWord(text, speakIt) {
        const a = Decode.analyze(text);
        if (!a) {
            $("word-error").textContent = "只能輸入英文字母（一個單字，最多 24 個字母）。";
            $("word-error").hidden = false;
            return;
        }
        $("word-error").hidden = true;
        word.a = a;
        word.revealed = new Set();
        // 預設先看第一個例外，沒有就看第一個母音。
        const ex = a.chunks.findIndex((c) => c.exception);
        word.pick = ex >= 0 ? ex : a.chunks.findIndex((c) => Decode.syms(c.s).some((t) => Core.get(t) && Core.get(t).g !== "cons"));
        $("word-input").value = a.word;
        ui.word = a.word;
        saveUi();
        renderWord();
        if (speakIt) {
            speak(a.word);
        }
    }

    function isVowelChunk(c) {
        return Decode.syms(c.s).some((t) => Core.get(t) && Core.get(t).g !== "cons");
    }

    // 「照這五步拆」說明：原本寫在 index.html，搬到拆單字右側欄。
    const tipsEl = document.querySelector("[data-word-tips]");
    const WORD_TIPS = tipsEl ? tipsEl.innerHTML : "";
    if (tipsEl) {
        tipsEl.remove();
    }

    function renderWord() {
        const a = word.a;
        if (!a) {
            $("word-result").innerHTML = "";
            return;
        }
        const hide = $("word-hide").checked;
        const shown = (i) => !hide || word.revealed.has(i);
        const exceptions = a.chunks.filter((c) => c.exception).length;
        const status = !a.known
            ? `<p class="notice word-note">內建字典沒有這個字，下面是<b>照拼字規則猜的</b>念法。按「聽發音」用電腦語音對照；英文例外很多，猜錯很正常。</p>`
            : a.ruleOk
                ? `<p class="word-ok">✓ 這個字完全照規則念。</p>`
                : `<p class="notice word-note">這個字有 <b>${exceptions}</b> 個地方不照規則（橘色框），下面用字典的正確念法，點橘色框看照規則會念成什麼。</p>`;
        const homo = a.homograph
            ? `<p class="notice word-note">這個字有兩種念法：${a.homograph.map(([kk, note]) => `${kkHtml(kk)} ${esc(note)}`).join("；")}。下面拆的是第一種。</p>`
            : "";

        const blocks = a.syllables.map((s) => {
            const letters = s.chunks.map((i) => a.chunks[i].t).join("-");
            const tag = s.stress === "only" ? "單音節" : s.stress === "primary" ? "重音" : STRESS_NAME[s.stress];
            return `<div class="syl-group ${s.stress}">
                <div class="syl-top"><span class="syl-tag">${tag}</span><span class="syl-letters">${esc(letters)}</span></div>
                <div class="chunks">${s.chunks.map((i) => {
                    const c = a.chunks[i];
                    const vowel = isVowelChunk(c);
                    const cls = ["chunk", vowel ? "is-vowel" : c.s ? "is-cons" : "is-silent"];
                    if (c.exception) {
                        cls.push("is-exception");
                    }
                    const sound = shown(i) ? (c.s ? `[${esc(c.s)}]` : "不念") : "？";
                    const type = !shown(i) ? "" : c.exception ? "不照規則" : vowel ? "母音" : c.s ? "子音" : "";
                    return `<button type="button" class="${cls.join(" ")}" data-chunk="${i}" aria-pressed="${i === word.pick}">
                        <span class="chunk-t">${esc(c.t)}</span><span class="chunk-s">${sound}</span><span class="chunk-type">${type}</span></button>`;
                }).join("")}</div>
            </div>`;
        }).join("");

        const c = a.chunks[word.pick];
        let hint;
        if (c && shown(word.pick)) {
            const links = Decode.syms(c.s).map((t) => `<button type="button" class="ghost small" data-open-sym="${esc(t)}">看 ${esc(t)} 的嘴型 →</button>`).join("");
            hint = `<p class="rule-big"><b>${esc(c.t)}</b><span>→</span><b class="rule-kk">${c.s ? `[${esc(c.s)}]` : "不念"}</b></p>
                <p class="rule-text">${c.exception
                    ? `照規則會念 ${c.guess ? `[${esc(c.guess)}]` : "不念"}（${esc(chunkWhy({ ...c, s: c.guess }))}）但這個字實際念 ${c.s ? `[${esc(c.s)}]` : "不念"}，要特別記。`
                    : esc(chunkWhy(c))}</p>
                ${links ? `<div class="hint-links">${links}</div>` : ""}`;
        } else {
            hint = `<p class="rule-text">${c ? "先自己想想每一塊念什麼，再點那一塊看答案。" : "點上面任何一塊，看它為什麼這樣念。"}</p>`;
        }

        const allShown = !hide || word.revealed.size === a.chunks.length;
        const sylCards = a.syllables.map((s) => {
            const list = Decode.syms(s.kk);
            const how = s.stress === "only" ? "單音節" : s.stress === "primary" ? "重・大聲拉長" : s.stress === "secondary" ? "次重・稍微重一點" : "輕・快快帶過";
            return `<div class="syl-card ${s.stress}">
                <span class="syl-kk">${esc(s.kk || "—")}</span>
                <small>${how}</small>
                <span class="syl-zh">${list.map((t) => esc(nearZh(t))).join(" ＋ ") || "不念"}</span>
            </div>`;
        }).join("");
        const stat = (n, unit) => `<span class="stat"><b>${n}</b> ${unit}</span>`;

        $("word-result").innerHTML = `
            <div class="word-main">
                <div class="word-left">
                    <div class="word-head">
                        <p class="word-big">${esc(a.word)}</p>
                        <p class="word-stats">${stat(a.letters, "個字母")}<i>→</i>拆成 ${stat(a.chunks.length, "塊")}<i>→</i>${stat(a.sounds, "個音")}<i>→</i>${stat(a.sylCount, "個音節")}</p>
                    </div>
                    ${status}${homo}
                    <h3 class="step-title"><span class="step-no">1</span>字母怎麼切？每一塊對一個音</h3>
                    <div class="syl-row">${blocks}</div>
                    <h3 class="step-title"><span class="step-no">2</span>合起來念</h3>
                    ${allShown ? `<div class="combine">
                        <div class="kk-panel"><small>${esc(a.word)} 的 KK 音標</small><div class="word-kk">${kkHtml(a.kk)}</div></div>
                        <div class="syl-cards">${sylCards}</div>
                        <div class="say-btns">
                            <button class="btn big" type="button" data-word-say="normal">${ICON.play}聽發音</button>
                            <button class="ghost" type="button" data-word-say="slow">${ICON.play}慢慢念</button>
                        </div>
                    </div>` : '<p class="muted combine-wait">每一塊都猜完（或按「全部顯示答案」）後，這裡會把音合起來。</p>'}
                </div>
                <aside class="word-side">
                    <h3 class="side-title">發音小規則</h3>
                    <div class="hint-box word-hint">${hint}</div>
                    ${hide && !allShown ? '<button type="button" class="ghost" data-word-reveal>全部顯示答案</button>' : ""}
                    <p class="chunk-legend"><span><i class="lg-chunk is-vowel"></i>母音（決定音節）</span><span><i class="lg-chunk is-cons"></i>子音</span><span><i class="lg-chunk is-silent"></i>不念</span>${a.known && !a.ruleOk ? '<span><i class="lg-chunk is-exception"></i>不照規則</span>' : ""}</p>
                    <details class="word-tips"${word.tipsOpen ? " open" : ""}>${WORD_TIPS}</details>
                    <div class="rec" data-rec="word"></div>
                </aside>
            </div>`;
        renderRec(document.querySelector('[data-rec="word"]'), a.word);
    }

    $("word-form").addEventListener("submit", (e) => {
        e.preventDefault();
        analyzeWord($("word-input").value, true);
    });
    $("word-result").addEventListener("toggle", (e) => {
        if (e.target.matches(".word-tips")) {
            word.tipsOpen = e.target.open;
        }
    }, true);
    $("word-hide").addEventListener("change", () => {
        ui.wordHide = $("word-hide").checked;
        saveUi();
        word.revealed = new Set();
        renderWord();
    });
    document.querySelector('[data-panel="word"]').addEventListener("click", (e) => {
        const t = e.target;
        const tryBtn = t.closest("[data-try]");
        const chunkBtn = t.closest("[data-chunk]");
        const say = t.closest("[data-word-say]");
        const open = t.closest("[data-open-sym]");
        if (tryBtn) {
            analyzeWord(tryBtn.dataset.try, true);
        } else if (t.closest("[data-try-more]")) {
            newSamples();
            renderTry();
        } else if (chunkBtn) {
            const i = Number(chunkBtn.dataset.chunk);
            // 先自己猜：點一下就翻開這一塊。
            word.revealed.add(i);
            word.pick = i;
            renderWord();
        } else if (t.closest("[data-word-reveal]")) {
            word.a.chunks.forEach((_, i) => word.revealed.add(i));
            renderWord();
        } else if (say) {
            speak(word.a.word, say.dataset.wordSay === "slow" ? { slow: true } : {});
        } else if (open) {
            openTab("chart");
            selectSym(open.dataset.openSym, true);
        }
    });

    // ---------- 課程：規則課程與常見不規則字 ----------

    const Lessons = window.KKLessons;
    const LESSON_IDS = Lessons.LESSONS.map((l) => l.id);
    ui.lessonsDone = Array.isArray(ui.lessonsDone) ? ui.lessonsDone.filter((id) => LESSON_IDS.includes(id)) : [];
    ui.lessonBest = ui.lessonBest && typeof ui.lessonBest === "object" ? ui.lessonBest : {};
    ui.sight = ui.sight && typeof ui.sight === "object" ? ui.sight : {};
    const PASS = 5;
    const course = {
        track: ui.track === "sight" ? "sight" : "rules",
        lesson: Math.max(0, LESSON_IDS.indexOf(ui.lessonId)),
        group: Number.isInteger(ui.sightGroup) && ui.sightGroup >= 0 && ui.sightGroup < Lessons.SIGHT_GROUPS.length ? ui.sightGroup : 0,
        mode: "view", quiz: [], qi: 0, right: 0, answered: false, pick: "",
        queue: [], card: null, choices: [], cardRight: 0, cardTotal: 0
    };

    const unlocked = (i) => i === 0 || ui.lessonsDone.includes(LESSON_IDS[i - 1]);
    const sightLevel = (w) => Math.min(3, Number(ui.sight[w]) || 0);
    const groupKnown = (g) => Lessons.SIGHT_GROUPS[g].filter(([w]) => sightLevel(w) >= 2).length;

    /** 小的字母塊：讓學習者看到這個字怎麼拆、哪裡不照規則。labels 為 true 時每塊下面標類型。 */
    function miniChunks(word, options = {}) {
        const a = Decode.analyze(word);
        if (!a) {
            return "";
        }
        const blocks = a.chunks.map((c) => {
            const type = c.exception ? "不照規則" : isVowelChunk(c) ? "母音" : c.s ? "子音" : "";
            const cls = ["chunk", isVowelChunk(c) ? "is-vowel" : c.s ? "is-cons" : "is-silent"];
            if (c.exception) {
                cls.push("is-exception");
            }
            return `<span class="${cls.join(" ")}"><span class="chunk-t">${esc(c.t)}</span><span class="chunk-s">${c.s ? `[${esc(c.s)}]` : "不念"}</span>${options.labels ? `<span class="chunk-type">${type}</span>` : ""}</span>`;
        }).join("");
        return `<div class="mini-chunks">${blocks}</div>`;
    }

    const ICON = {
        check: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        lock: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="9" width="10" height="8" rx="2" fill="currentColor"/><path d="M7 9V7a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
        play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4.5v11l9-5.5z" fill="currentColor"/></svg>',
        cross: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
        chevron: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };

    function renderCourseList() {
        document.querySelectorAll("#course-seg [data-track]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.track === course.track)));
        if (course.track === "rules") {
            const done = ui.lessonsDone.length;
            $("course-progress-text").innerHTML = `完成 <b>${done}</b> / ${LESSON_IDS.length} 課`;
            $("course-bar").style.width = `${(done / LESSON_IDS.length) * 100}%`;
            $("course-hint").textContent = "照順序學，每課測驗答對 5 題就過關、解鎖下一課。";
            $("course-list").innerHTML = Lessons.LESSONS.map((l, i) => {
                const isDone = ui.lessonsDone.includes(l.id);
                const open = unlocked(i);
                const current = i === course.lesson;
                const state = isDone ? "已完成" : !open ? "未解鎖" : current ? "進行中" : "可以學";
                const mark = isDone ? ICON.check : open ? `<span>${i + 1}</span>` : ICON.lock;
                const cls = ["lesson-item", isDone ? "is-done" : "", open ? "" : "is-locked", current && !isDone && open ? "is-current" : ""].filter(Boolean).join(" ");
                return `<button type="button" class="${cls}" data-lesson="${i}" aria-pressed="${current}">
                    <span class="lesson-mark">${mark}</span>
                    <span class="lesson-text"><small>第 ${i + 1} 課</small><b>${esc(l.title)}</b></span>
                    <span class="pill">${state}</span></button>`;
            }).join("");
        } else {
            const known = Lessons.SIGHT.filter(([w]) => sightLevel(w) >= 2).length;
            $("course-progress-text").innerHTML = `熟悉 <b>${known}</b> / ${Lessons.SIGHT.length} 字`;
            $("course-bar").style.width = `${(known / Lessons.SIGHT.length) * 100}%`;
            $("course-hint").textContent = "這些常用字照規則一定念錯，要直接記。連續答對兩次算熟悉。";
            $("course-list").innerHTML = Lessons.SIGHT_GROUPS.map((g, i) => {
                const k = groupKnown(i);
                return `<button type="button" class="lesson-item${k === g.length ? " is-done" : ""}" data-group="${i}" aria-pressed="${i === course.group}">
                    <span class="lesson-mark">${k === g.length ? ICON.check : `<span>${i + 1}</span>`}</span>
                    <span class="lesson-text"><small>第 ${i + 1} 組</small><b>${esc(g.slice(0, 4).map((x) => x[0]).join("、"))} …</b></span>
                    <span class="pill">熟 ${k} / ${g.length}</span></button>`;
            }).join("");
        }
    }

    function renderCourseMain() {
        if (course.track === "rules") {
            if (course.mode === "view") {
                renderLessonView();
            } else {
                renderLessonQuiz();
            }
        } else if (course.mode === "view") {
            renderSightView();
        } else {
            renderSightCard();
        }
    }

    function renderCourse() {
        renderCourseList();
        renderCourseMain();
    }

    /** 選中的例字：字母塊＋播放。 */
    function decompRow(word, kk) {
        return `<div class="decomp">
            <span class="decomp-label"><b>${esc(word)}</b> ${kkHtml(kk)}<small>的發音分解</small></span>
            ${miniChunks(word.toLowerCase())}
            <button type="button" class="btn" data-say="${esc(word)}">${ICON.play}播放發音</button>
            <button type="button" class="link" data-open-word="${esc(word.toLowerCase())}">完整拆解 →</button>
        </div>`;
    }

    // 規則課程

    function renderLessonView() {
        const i = course.lesson;
        const l = Lessons.LESSONS[i];
        const best = ui.lessonBest[l.id];
        const open = unlocked(i);
        const done = ui.lessonsDone.includes(l.id);
        const pick = l.words.find(([w]) => w === course.pick) || l.words[0];
        $("course-main").innerHTML = `
            <div class="lesson-top">
                <div>
                    <span class="pill ${done ? "pill-done" : open ? "pill-accent" : "pill-muted"}">第 ${i + 1} 課・${done ? "已完成" : open ? "可開始" : "未解鎖"}</span>
                    <h2 class="lesson-title">${esc(l.title)}</h2>
                    <p class="lesson-goal">${esc(l.goal)}</p>
                </div>
                <div class="lesson-cta">
                    <button type="button" class="btn big" data-lesson-start ${open ? "" : "disabled"}>開始測驗</button>
                    <small class="muted">${open ? (best !== undefined ? `最佳成績 ${best} / 6・答對 ${PASS} 題過關` : `6 題，答對 ${PASS} 題過關`) : `先通過第 ${i} 課才能考`}</small>
                </div>
            </div>
            <div class="rule-cards">${l.rules.map((r, k) => `<div class="rule-card"><span class="rule-no">${k + 1}</span><p>${esc(r)}</p></div>`).join("")}</div>
            <div class="focus-strip">
                <span class="focus-q">這課的重點音</span>
                ${l.focus.map((id) => `<button type="button" class="focus-sym" data-open-sym="${esc(id)}" title="看 ${esc(id)} 的嘴型"><b>${esc(id)}</b><span>像 ${esc(Core.get(id).zh)}</span></button>`).join("")}
            </div>
            <p class="sec-title">例字（點一下聽）</p>
            <div class="lesson-words">${l.words.map(([w, kk]) =>
                `<button type="button" class="word-chip" data-lesson-word="${esc(w)}" aria-pressed="${pick[0] === w}"><b>${esc(w)}</b>${kkHtml(kk)}</button>`).join("")}</div>
            ${decompRow(pick[0], pick[1])}`;
    }

    function startLessonQuiz() {
        course.mode = "quiz";
        course.quiz = Decode.lessonQuiz(Lessons.LESSONS[course.lesson]);
        course.qi = 0;
        course.right = 0;
        course.answered = false;
        renderLessonQuiz();
        speakIfListen();
    }

    function speakIfListen() {
        const q = course.quiz[course.qi];
        if (course.mode === "quiz" && q && q.type === "listen") {
            speak(q.word);
        }
    }

    function renderLessonQuiz() {
        const total = course.quiz.length;
        if (course.mode === "done") {
            const pass = course.right >= PASS;
            const next = course.lesson + 1 < LESSON_IDS.length;
            $("course-main").innerHTML = `
                <div class="result ${pass ? "is-pass" : "is-fail"}">
                    <span class="result-icon">${pass ? ICON.check : ICON.cross}</span>
                    <p class="eyebrow">第 ${course.lesson + 1} 課測驗結果</p>
                    <h2 class="lesson-title">${course.right} / ${total} ${pass ? "過關！" : "差一點"}</h2>
                    <p class="lesson-goal">${pass ? (next ? `下一課「${esc(Lessons.LESSONS[course.lesson + 1].title)}」已解鎖。` : "16 課全部完成，接著練「常見不規則字」。") : `答對 ${PASS} 題才過關。回去看一下例字和規則，再考一次。`}</p>
                    <div class="row center">
                        ${pass && next ? '<button type="button" class="btn big" data-lesson-next>下一課 →</button>' : ""}
                        ${pass && !next ? '<button type="button" class="btn big" data-track-go="sight">練常見不規則字 →</button>' : ""}
                        <button type="button" class="${pass ? "ghost" : "btn big"}" data-lesson-start>再考一次</button>
                        <button type="button" class="ghost" data-lesson-back>回到這課</button>
                    </div>
                </div>`;
            return;
        }
        const q = course.quiz[course.qi];
        let body;
        if (q.type === "read") {
            body = `<p class="quiz-ask">這個字怎麼念？</p>
                <p class="course-word">${esc(q.word)}</p>
                <div class="course-options">${q.options.map((kk) =>
                    `<button type="button" class="option" data-course-opt="${esc(kk)}">${kkHtml(kk)}</button>`).join("")}</div>`;
        } else {
            body = `<p class="quiz-ask">聽聽看，念的是哪一個字？</p>
                <button type="button" class="btn big listen-btn" data-say="${esc(q.word)}">${ICON.play}再聽一次</button>
                <div class="course-options">${q.options.map(([w]) =>
                    `<button type="button" class="option" data-course-opt="${esc(w)}"><span class="opt-w">${esc(w)}</span></button>`).join("")}</div>`;
        }
        $("course-main").innerHTML = `
            <div class="quiz-head">
                <span>第 ${course.lesson + 1} 課測驗・第 ${course.qi + 1} / ${total} 題・答對 ${course.right}</span>
                <span class="dots">${course.quiz.map((_, k) => `<i class="${k < course.qi ? "is-past" : k === course.qi ? "is-now" : ""}"></i>`).join("")}</span>
            </div>
            <div class="course-q">${body}</div>
            <div class="fb" id="course-feedback" hidden></div>
            <div class="quiz-foot">
                <button type="button" class="ghost" data-lesson-back>← 不考了，回到這課</button>
                <button type="button" class="btn big" id="course-next" hidden>${course.qi + 1 < total ? "下一題 →" : "看結果 →"}</button>
            </div>`;
    }

    function markOptions(key, choice) {
        document.querySelectorAll("#course-main [data-course-opt]").forEach((b) => {
            b.disabled = true;
            if (b.dataset.courseOpt === key) {
                b.classList.add("is-right");
            } else if (b.dataset.courseOpt === choice) {
                b.classList.add("is-wrong");
            }
        });
    }

    function answerLesson(choice) {
        if (course.answered) {
            return;
        }
        course.answered = true;
        const q = course.quiz[course.qi];
        const key = q.type === "read" ? q.kk : q.word;
        const ok = choice === key;
        if (ok) {
            course.right += 1;
        }
        markOptions(key, choice);
        const l = Lessons.LESSONS[course.lesson];
        const fb = $("course-feedback");
        fb.className = `fb ${ok ? "is-right" : "is-wrong"}`;
        fb.innerHTML = `
            <div class="fb-head">
                <span class="fb-icon">${ok ? ICON.check : ICON.cross}</span>
                <h3>${ok ? "答對了！" : "差一點，"}<b>${esc(q.word)}</b> 念 ${kkHtml(q.kk)}</h3>
                <button type="button" class="btn" data-say="${esc(q.word)}">${ICON.play}聽正確發音</button>
            </div>
            <div class="fb-body"><span class="fb-label">拆解發音</span>${miniChunks(q.word.toLowerCase(), { labels: true })}</div>
            <p class="fb-tip">${esc(l.goal)}</p>`;
        fb.hidden = false;
        $("course-next").hidden = false;
        if (q.type === "read") {
            speak(q.word);
        }
    }

    function nextLessonQuestion() {
        course.qi += 1;
        course.answered = false;
        if (course.qi >= course.quiz.length) {
            course.mode = "done";
            const l = Lessons.LESSONS[course.lesson];
            ui.lessonBest[l.id] = Math.max(ui.lessonBest[l.id] || 0, course.right);
            if (course.right >= PASS && !ui.lessonsDone.includes(l.id)) {
                ui.lessonsDone.push(l.id);
            }
            saveUi();
            renderCourseList();
        }
        renderLessonQuiz();
        speakIfListen();
    }

    // 常見不規則字

    function renderSightView() {
        const g = Lessons.SIGHT_GROUPS[course.group];
        const label = (lv) => (lv >= 2 ? "熟" : lv === 1 ? "練過" : "新");
        const pick = g.find(([w]) => w === course.pick) || g[0];
        $("course-main").innerHTML = `
            <div class="lesson-top">
                <div>
                    <span class="pill pill-accent">常見不規則字・第 ${course.group + 1} 組</span>
                    <h2 class="lesson-title">要直接記的 ${g.length} 個字</h2>
                    <p class="lesson-goal">這些字照拼字規則會念錯。練習時，選項裡常有「照規則念」的錯誤念法，小心別上當。</p>
                </div>
                <div class="lesson-cta">
                    <button type="button" class="btn big" data-sight-start>開始練習</button>
                    <small class="muted">熟悉 ${groupKnown(course.group)} / ${g.length}・答錯的字會再出現</small>
                </div>
            </div>
            <div class="lesson-words sight-words">${g.map(([w, kk]) => {
                const lv = sightLevel(w);
                return `<button type="button" class="word-chip sight-word lv-${Math.min(lv, 2)}" data-sight-word="${esc(w)}" aria-pressed="${pick[0] === w}"><b>${esc(w)}</b>${kkHtml(kk)}<small>${label(lv)}</small></button>`;
            }).join("")}</div>
            ${decompRow(pick[0], pick[1])}`;
    }

    function startSight() {
        const g = Lessons.SIGHT_GROUPS[course.group];
        // 還不熟的字排前面，同一級打散。
        course.queue = Core.shuffle(g, Math.random).sort((a, b) => sightLevel(a[0]) - sightLevel(b[0]));
        course.mode = "cards";
        course.cardRight = 0;
        course.cardTotal = 0;
        nextSightCard();
    }

    function nextSightCard() {
        course.card = course.queue.shift() || null;
        course.answered = false;
        if (!course.card) {
            course.mode = "done";
            renderCourseList();
        } else {
            course.choices = Decode.kkChoices(course.card[0], course.card[1]);
        }
        renderSightCard();
    }

    function renderSightCard() {
        const g = Lessons.SIGHT_GROUPS[course.group];
        if (course.mode === "done") {
            const k = groupKnown(course.group);
            const next = course.group + 1 < Lessons.SIGHT_GROUPS.length;
            const all = k === g.length;
            $("course-main").innerHTML = `
                <div class="result ${all ? "is-pass" : "is-fail"}">
                    <span class="result-icon">${all ? ICON.check : ICON.play}</span>
                    <p class="eyebrow">第 ${course.group + 1} 組練完了</p>
                    <h2 class="lesson-title">答對 ${course.cardRight} / ${course.cardTotal} 次</h2>
                    <p class="lesson-goal">這組熟悉 ${k} / ${g.length} 個字。${all ? "整組都熟了！" : "還不熟的字多練幾次，連續答對兩次就算熟悉。"}</p>
                    <div class="row center">
                        <button type="button" class="${all ? "ghost" : "btn big"}" data-sight-start>再練一次</button>
                        ${next ? `<button type="button" class="${all ? "btn big" : "ghost"}" data-sight-next>下一組 →</button>` : ""}
                        <button type="button" class="ghost" data-lesson-back>看這組的字</button>
                    </div>
                </div>`;
            return;
        }
        const [w] = course.card;
        $("course-main").innerHTML = `
            <div class="quiz-head">
                <span>第 ${course.group + 1} 組・還剩 ${course.queue.length + 1} 張・答對 ${course.cardRight} / ${course.cardTotal}</span>
                <button type="button" class="link" data-lesson-back>單字列表</button>
            </div>
            <div class="course-q">
                <p class="quiz-ask">這個字怎麼念？</p>
                <p class="course-word">${esc(w)}</p>
                <div class="course-options radio">${course.choices.map((kk) =>
                    `<button type="button" class="option" data-course-opt="${esc(kk)}"><i class="radio-dot"></i>${kkHtml(kk)}</button>`).join("")}</div>
            </div>
            <div class="fb" id="course-feedback" hidden></div>
            <div class="quiz-foot">
                <button type="button" class="ghost" data-lesson-back>← 不練了</button>
                <button type="button" class="btn big" id="course-next" hidden>下一張 →</button>
            </div>`;
    }

    function answerSight(choice) {
        if (course.answered) {
            return;
        }
        course.answered = true;
        const [w, kk] = course.card;
        const ok = choice === kk;
        course.cardTotal += 1;
        if (ok) {
            course.cardRight += 1;
            ui.sight[w] = sightLevel(w) + 1;
        } else {
            ui.sight[w] = 0;
            // 答錯的字隔幾張再出現。
            course.queue.splice(Math.min(3, course.queue.length), 0, course.card);
        }
        saveUi();
        markOptions(kk, choice);
        const a = Decode.analyze(w);
        const strip = (x) => x.replace(/[ˋˏ]/g, "");
        const trap = !ok && a && strip(choice) === strip(a.guessKK);
        const odd = a ? a.chunks.filter((c) => c.exception) : [];
        const oddText = odd.map((c) => `${esc(c.t)}`).join("、");
        const title = ok ? "答對了！" : trap ? "你選的是照規則念的念法" : "不對";
        const line = `<b>${esc(w)}</b> 實際念 ${kkHtml(kk)}${oddText ? `，這個字的 <b class="hot">${oddText}</b> 不照規則` : ""}。${ok ? "" : "等一下會再考一次。"}`;
        const fb = $("course-feedback");
        fb.className = `fb ${ok ? "is-right" : "is-wrong"}`;
        fb.innerHTML = `
            <div class="fb-head">
                <span class="fb-icon">${ok ? ICON.check : ICON.cross}</span>
                <div><h3>${title}</h3><p>${line}</p></div>
                <button type="button" class="btn" data-say="${esc(w)}">${ICON.play}聽正確發音</button>
            </div>
            ${a ? `<div class="compare">
                <div class="compare-side is-rule"><small>照規則的念法（錯誤）</small>${kkHtml(a.guessKK)}<span>${odd.map((c) => `${esc(c.t)} 照規則念 ${c.guess ? `[${esc(c.guess)}]` : "不念"}`).join("、")}</span></div>
                <div class="compare-side is-real"><small>實際的念法（正確）</small>${kkHtml(kk)}<span>${odd.map((c) => `${esc(c.t)} 實際念 ${c.s ? `[${esc(c.s)}]` : "不念"}`).join("、")}</span></div>
            </div>` : ""}
            <div class="fb-body"><span class="fb-label">字母對應的發音</span>${miniChunks(w, { labels: true })}</div>`;
        fb.hidden = false;
        $("course-next").hidden = false;
        speak(w);
    }

    $("course-seg").addEventListener("click", (e) => {
        const b = e.target.closest("[data-track]");
        if (b && b.dataset.track !== course.track) {
            course.track = b.dataset.track;
            course.mode = "view";
            course.pick = "";
            ui.track = course.track;
            saveUi();
            renderCourse();
        }
    });
    $("course-list").addEventListener("click", (e) => {
        const lesson = e.target.closest("[data-lesson]");
        const group = e.target.closest("[data-group]");
        if (lesson) {
            course.lesson = Number(lesson.dataset.lesson);
            ui.lessonId = LESSON_IDS[course.lesson];
        } else if (group) {
            course.group = Number(group.dataset.group);
            ui.sightGroup = course.group;
        } else {
            return;
        }
        course.mode = "view";
        course.pick = "";
        saveUi();
        renderCourse();
        if (window.matchMedia("(max-width: 900px)").matches) {
            $("course-main").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
    });
    $("course-main").addEventListener("click", (e) => {
        const t = e.target;
        const wordBtn = t.closest("[data-lesson-word]") || t.closest("[data-sight-word]");
        const opt = t.closest("[data-course-opt]");
        const openSym = t.closest("[data-open-sym]");
        const openWord = t.closest("[data-open-word]");
        const trackGo = t.closest("[data-track-go]");
        if (wordBtn) {
            course.pick = wordBtn.dataset.lessonWord || wordBtn.dataset.sightWord;
            speak(course.pick);
            renderCourseMain();
        } else if (opt) {
            if (course.track === "rules") {
                answerLesson(opt.dataset.courseOpt);
            } else {
                answerSight(opt.dataset.courseOpt);
            }
        } else if (t.closest("#course-next")) {
            if (course.track === "rules") {
                nextLessonQuestion();
            } else {
                nextSightCard();
            }
        } else if (t.closest("[data-lesson-start]")) {
            startLessonQuiz();
        } else if (t.closest("[data-sight-start]")) {
            startSight();
        } else if (t.closest("[data-lesson-next]")) {
            course.lesson += 1;
            ui.lessonId = LESSON_IDS[course.lesson];
            course.mode = "view";
            course.pick = "";
            saveUi();
            renderCourse();
        } else if (t.closest("[data-sight-next]")) {
            course.group += 1;
            ui.sightGroup = course.group;
            course.mode = "view";
            course.pick = "";
            saveUi();
            renderCourse();
        } else if (t.closest("[data-lesson-back]")) {
            course.mode = "view";
            renderCourse();
        } else if (trackGo) {
            course.track = trackGo.dataset.trackGo;
            course.mode = "view";
            ui.track = course.track;
            saveUi();
            renderCourse();
        } else if (openSym) {
            openTab("chart");
            selectSym(openSym.dataset.openSym, true);
        } else if (openWord) {
            openTab("word");
            analyzeWord(openWord.dataset.openWord, false);
        }
    });

    // ---------- 字母對照 ----------

    let letterIndex = Math.max(0, Core.LETTERS.findIndex((x) => x.l === ui.letter));

    /** KK 片段拆成可以點的音標按鈕，點了跳到音標表。 */
    function symLinks(frag) {
        return Core.unitsOf(frag).map((id) =>
            `<button type="button" class="abc-sym" data-open-sym="${esc(id)}" title="看 ${esc(id)} 的嘴型圖">${esc(id)}</button>`).join("");
    }

    function zhOf(frag) {
        const item = Core.get(frag);
        return item ? item.zh : Core.unitsOf(frag).map((id) => Core.get(id).zh.replace(/（.*）/, "")).join(" ＋ ");
    }

    function renderAbcBoard() {
        $("abc-board").innerHTML = Core.LETTERS.map((x, i) =>
            `<button type="button" class="sym abc-letter" data-letter="${i}" aria-pressed="${i === letterIndex}">
                <span class="sym-kk">${x.l}${x.l.toLowerCase()}</span><span class="sym-zh">[${esc(x.name)}]</span></button>`).join("");
        $("abc-look").innerHTML = Core.LOOKALIKES.map((x) =>
            `<div class="look-row">${symLinks(x.sym)}<span class="look-say">${esc(x.say)}</span>
                <button type="button" class="link" data-say="${esc(x.ex[0])}">${esc(x.ex[0])} ${kkHtml(x.ex[1], x.sym)}</button></div>`).join("");
        $("abc-shapes").innerHTML = Core.SHAPES.map((x) =>
            `<div class="shape">
                <div class="shape-head">${symLinks(x.sym).replace(/abc-sym/g, "abc-sym big")}<span class="shape-look">${esc(x.look)}</span></div>
                <p class="shape-zh">像 ${esc(Core.get(x.sym).zh)}</p>
                <div class="shape-spell">${x.spell.map(([spell, word, kk]) =>
                    `<button type="button" class="ex" data-say="${esc(word)}"><span class="ex-w">${esc(spell)} → ${esc(word)}</span>${kkHtml(kk, x.sym)}</button>`).join("")}</div>
            </div>`).join("");
    }

    /** 例字裡對應這個音的字母加上底線（cake 的 a）。 */
    function markWord(word, frag) {
        const a = Decode.analyze(word.toLowerCase());
        if (!a) {
            return esc(word);
        }
        let done = false;
        return a.chunks.map((c) => {
            const hit = !done && c.s && frag.includes(c.s);
            done = done || hit;
            return hit ? `<u>${esc(c.t)}</u>` : esc(c.t);
        }).join("");
    }

    function renderAbcDetail() {
        const x = Core.LETTERS[letterIndex];
        $("abc-detail").innerHTML = `
            <div class="abc-head">
                <div class="abc-big">${x.l}${x.l.toLowerCase()}</div>
                <div class="head-text">
                    <p class="eyebrow">字母 ${letterIndex + 1} / 26</p>
                    <p class="zh">字母本身念 ${kkHtml(x.name)}</p>
                </div>
                <button class="btn" type="button" data-say="${esc(x.l)}">${ICON.play}聽字母 ${x.l}</button>
            </div>
            <p class="sec-title">在單字裡常念成</p>
            <ul class="abc-sounds">
                ${x.sounds.map(([frag, spell, word, kk]) => `
                    <li>
                        <span class="abc-syms">${symLinks(frag)}</span>
                        <span class="spell-chip">${esc(spell)}</span>
                        <button type="button" class="abc-word" data-say="${esc(word)}"><span class="ex-w">${markWord(word, frag)}</span>${kkHtml(kk, frag)}</button>
                        <span class="abc-zh">像 ${esc(zhOf(frag))}</span>
                    </li>`).join("")}
            </ul>
            <p class="warn"><b>拼字提醒</b>${esc(x.note)}</p>
            <div class="row between detail-foot">
                <button type="button" class="ghost" data-letter-step="-1">← ${Core.LETTERS[(letterIndex + 25) % 26].l}</button>
                <span class="muted abc-tip">點音標看嘴型，點單字聽發音</span>
                <button type="button" class="ghost" data-letter-step="1">${Core.LETTERS[(letterIndex + 1) % 26].l} →</button>
            </div>`;
    }

    function selectLetter(i, scroll) {
        letterIndex = (i + 26) % 26;
        ui.letter = Core.LETTERS[letterIndex].l;
        saveUi();
        document.querySelectorAll("#abc-board [data-letter]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.letter) === letterIndex)));
        renderAbcDetail();
        if (scroll && window.matchMedia("(max-width: 900px)").matches) {
            $("abc-detail").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
    }

    document.querySelector('[data-panel="abc"]').addEventListener("click", (e) => {
        const letter = e.target.closest("[data-letter]");
        const step = e.target.closest("[data-letter-step]");
        const open = e.target.closest("[data-open-sym]");
        if (letter) {
            selectLetter(Number(letter.dataset.letter), true);
        } else if (step) {
            selectLetter(letterIndex + Number(step.dataset.letterStep), false);
        } else if (open) {
            openTab("chart");
            selectSym(open.dataset.openSym, true);
        }
    });

    // ---------- 分頁、語音設定與啟動 ----------

    /** 量出分頁內容上方的高度，桌面版讓分頁至少填滿一個畫面（清單較長時整頁往下捲）。 */
    function fitPanel() {
        const panel = document.querySelector("[data-panel]:not([hidden])");
        if (panel) {
            const top = panel.getBoundingClientRect().top + window.scrollY;
            document.documentElement.style.setProperty("--kk-chrome", `${Math.round(top + 18)}px`);
        }
    }

    window.addEventListener("resize", fitPanel);

    function openTab(tab) {
        document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
        document.querySelectorAll("[data-panel]").forEach((p) => {
            p.hidden = p.dataset.panel !== tab;
        });
        stopRecording(true);
        if (synth) {
            synth.cancel();
        }
        ui.tab = tab;
        saveUi();
        if (tab === "course") {
            renderCourse();
        } else if (tab === "word") {
            renderWord();
        } else if (tab === "abc") {
            renderAbcDetail();
        } else if (tab === "chart") {
            renderDetail();
        } else if (tab === "read") {
            renderRead();
        } else if (tab === "quiz") {
            renderQuizFilters();
            if (!quiz.q) {
                newQuestion(false);
            }
        }
        if (tab !== "chart") {
            clearInterval(phaseTimer);
        }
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
        speak("Hello");
    });
    $("slow-toggle").checked = Boolean(ui.slow);
    $("slow-toggle").addEventListener("change", () => {
        ui.slow = $("slow-toggle").checked;
        saveUi();
    });
    $("hide-word").checked = Boolean(ui.hideWord);

    if (synth) {
        loadVoices();
        if (typeof synth.addEventListener === "function") {
            synth.addEventListener("voiceschanged", loadVoices);
        } else {
            synth.onvoiceschanged = loadVoices;
        }
    } else {
        loadVoices();
        showVoiceNotice();
    }


    renderBoard();
    renderAbcBoard();
    renderLevelSeg();
    $("word-hide").checked = Boolean(ui.wordHide);
    newSamples();
    renderTry();
    if (Decode.analyze(ui.word || "")) {
        analyzeWord(ui.word, false);
    } else {
        analyzeWord("computer", false);
    }
    // 第一次開啟從課程開始；之前用過的記得上次的分頁。
    openTab(["course", "word", "abc", "chart", "read", "quiz"].includes(ui.tab) ? ui.tab : "course");
})();
