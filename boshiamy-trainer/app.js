/*
 * 嘸蝦米教室介面：教學、字根地圖、字根練習、拆字練習、打字實戰、查碼、進度、匯入碼表。
 * 資料在 data.js 與 codes.js，判斷與出題在 core.js；這裡只負責畫面與事件。
 * 按鍵：實體鍵盤（要在英文輸入模式）或畫面上的鍵盤；空白鍵送出，數字鍵選字，Backspace 刪一碼，Esc 清除。
 */
(function () {
    "use strict";

    const Core = window.BoshiamyCore;
    const STORE_KEY = "boshiamy_trainer_v1";
    const DB_NAME = "boshiamy_trainer";
    const $ = (id) => document.getElementById(id);
    const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
    const GROUP_NAME = Object.fromEntries(Core.GROUPS.map((g) => [g.id, g.name]));

    // ---------- 記住進度 ----------

    function readState() {
        try {
            const value = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
            return value && typeof value === "object" ? value : {};
        } catch {
            return {};
        }
    }

    const state = readState();
    const obj = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
    state.lessonsDone = Array.isArray(state.lessonsDone) ? state.lessonsDone : [];
    state.lessonBest = obj(state.lessonBest);
    state.roots = obj(state.roots);
    state.chars = obj(state.chars);
    state.mistakes = obj(state.mistakes);
    state.days = Array.isArray(state.days) ? state.days : [];
    state.typing = Array.isArray(state.typing) ? state.typing : [];

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(state));
        } catch {
            // 私密視窗或封鎖儲存時不記住，功能照常。
        }
    }

    function markToday() {
        const today = Core.dayKey();
        if (!state.days.includes(today)) {
            state.days.push(today);
            state.days = state.days.slice(-400);
        }
    }

    function recordRoot(root, ok) {
        state.roots[root] = Core.record(state.roots[root], ok);
        markToday();
        save();
    }

    function recordChar(ch, ok) {
        state.chars[ch] = Core.record(state.chars[ch], ok);
        if (!ok) state.mistakes[ch] = (state.mistakes[ch] || 0) + 1;
        else if (state.mistakes[ch] && state.chars[ch].streak >= 3) delete state.mistakes[ch];
        markToday();
        save();
    }

    // ---------- 碼表（內建＋匯入，匯入的存在 IndexedDB） ----------

    let table = Core.makeTable(null);
    let tableInfo = null;

    function openDb() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                reject(new Error("no indexedDB"));
                return;
            }
            const request = indexedDB.open(DB_NAME, 1);
            request.onupgradeneeded = () => request.result.createObjectStore("tables");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function dbDo(mode, run) {
        const db = await openDb();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction("tables", mode);
                const request = run(tx.objectStore("tables"));
                tx.oncomplete = () => resolve(request && request.result);
                tx.onerror = () => reject(tx.error);
            });
        } finally {
            db.close();
        }
    }

    function useImported(saved) {
        if (saved && Array.isArray(saved.entries) && saved.entries.length) {
            table = Core.makeTable(new Map(saved.entries));
            tableInfo = { name: saved.name, chars: saved.chars, codes: saved.entries.length, at: saved.at };
        } else {
            table = Core.makeTable(null);
            tableInfo = null;
        }
        renderTableStatus();
    }

    async function loadImported() {
        try {
            useImported(await dbDo("readonly", (store) => store.get("user")));
        } catch {
            useImported(null);
        }
    }

    function renderTableStatus() {
        $("table-status").innerHTML = tableInfo
            ? `目前使用：<strong>內建字碼＋匯入的碼表</strong>（${esc(tableInfo.name || "未命名")}，${tableInfo.chars.toLocaleString()} 字、${tableInfo.codes.toLocaleString()} 個碼，${esc(new Date(tableInfo.at).toLocaleDateString("zh-TW"))} 匯入）`
            : `目前使用：<strong>內建字碼</strong>（${Core.BUILTIN.size} 個常用字）`;
        $("table-remove").hidden = !tableInfo;
    }

    $("table-file").addEventListener("change", async (event) => {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        const feedback = $("table-feedback");
        try {
            const parsed = Core.parseCin(await file.text());
            if (!parsed.entries.size) {
                feedback.className = "feedback bad";
                feedback.textContent = "這個檔案讀不到字碼。請確認是 .cin 格式（%chardef begin 到 %chardef end 之間，一行「碼 字」）。";
                return;
            }
            const saved = { name: parsed.name || file.name, chars: parsed.chars, entries: [...parsed.entries], at: Date.now() };
            try {
                await dbDo("readwrite", (store) => store.put(saved, "user"));
                feedback.textContent = `匯入完成：${parsed.chars.toLocaleString()} 個字。`;
            } catch {
                feedback.textContent = `已讀入 ${parsed.chars.toLocaleString()} 個字，但瀏覽器不能儲存，重新整理後要再匯入一次。`;
            }
            feedback.className = "feedback ok";
            useImported(saved);
            refreshAfterTable();
        } catch {
            feedback.className = "feedback bad";
            feedback.textContent = "讀檔失敗，請再試一次。";
        }
    });

    $("table-remove").addEventListener("click", async () => {
        if (!confirm("要移除匯入的碼表嗎？之後只會用內建的常用字。")) return;
        try {
            await dbDo("readwrite", (store) => store.delete("user"));
        } catch {
            // 沒辦法刪也沒關係，畫面先改回內建。
        }
        useImported(null);
        $("table-feedback").className = "feedback";
        $("table-feedback").textContent = "已移除匯入的碼表。";
        refreshAfterTable();
    });

    function refreshAfterTable() {
        renderLookup();
        renderCodeLookup();
        if (typing.custom) loadText();
    }

    // ---------- 共用畫面元件 ----------

    function glyphHtml(root) {
        const label = Core.rootLabel(root);
        return label === root ? esc(root) : `<span class="part">${esc(label)}</span>`;
    }

    /** 拆字說明：每個字根一塊，下面寫鍵位；截掉的變淡，補碼另外標。 */
    function explainHtml(ch, { keys = true } = {}) {
        const info = Core.explain(ch);
        const codes = table.codesFor(ch);
        if (!info) {
            if (!codes.length) return `<p class="muted">沒有「${esc(ch)}」的字碼。</p>`;
            return `<div class="explain-codes">${codesHtml(codes)}</div>`;
        }
        const chips = info.roots.map((r) => `
            <span class="chip${r.used ? "" : " cut"}" title="${r.used ? "" : "截長：這個字根不取"}">
                <span class="chip-glyph">${glyphHtml(r.root)}</span>
                <span class="chip-key">${keys ? (r.used ? r.key : "略") : "?"}</span>
            </span>`);
        const fills = info.fill.map((f) => `
            <span class="chip fill" title="補碼：最後一筆 ${esc(f.stroke)}">
                <span class="chip-glyph"><span class="part">補 ${esc(f.stroke.split(" ")[0])}</span></span>
                <span class="chip-key">${keys ? f.key : "?"}</span>
            </span>`);
        const tail = keys ? `<span class="equals">＝</span><span class="code">${esc(info.code)}</span>` : "";
        const others = codes.filter((c) => c !== info.code);
        const eq = `<span class="eq-char">${esc(ch)}</span><span class="equals">＝</span>${info.roots.map((r) => `<span class="${r.used ? "" : "eq-cut"}">${glyphHtml(r.root)}</span>`).join('<span class="plus">＋</span>')}`;
        return `<div class="explain-eq">${eq}</div><div class="explain-row">${[...chips, ...fills].join('<span class="plus">＋</span>')}${tail}</div>
            ${keys && others.length ? `<div class="explain-codes">其他也能打出這個字的碼：${codesHtml(others)}</div>` : ""}
            ${keys && info.cut ? '<p class="muted small">字根超過四個：取前三個，再跳到最後一個。</p>' : ""}`;
    }

    function codesHtml(codes) {
        return codes.map((c, i) => `<code class="${i === 0 ? "shortest" : ""}">${esc(c)}</code>${i === 0 && codes.length > 1 ? '<span class="tag">（最短）</span>' : ""}`).join(" ");
    }

    /** 畫面上的鍵盤；extra 為 true 時多一排標點、刪除與空白鍵。 */
    function renderKeyboard(container, { extra = false, label = null } = {}) {
        const rows = Core.ROWS.map((row) => `<div class="kb-row">${row.split("").map((k) => `
            <button type="button" class="key" data-key="${k}">
                <span class="key-letter">${k}</span>${label ? `<span class="key-roots">${label(k)}</span>` : ""}
            </button>`).join("")}</div>`);
        if (extra) {
            rows.push(`<div class="kb-row">
                ${[",", ".", "'", "[", "]"].map((k) => `<button type="button" class="key small-key" data-key="${esc(k)}"><span class="key-letter">${esc(k)}</span></button>`).join("")}
                <button type="button" class="key wide-key" data-key="Backspace" aria-label="刪除一碼"><span class="key-letter">⌫</span></button>
                <button type="button" class="key space-key" data-key=" " aria-label="空白鍵"><span class="key-letter">空白</span></button>
            </div>`);
        }
        container.innerHTML = rows.join("");
    }

    function flashKey(container, key, cls) {
        const button = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
        if (!button) return;
        button.classList.remove(cls);
        void button.offsetWidth;
        button.classList.add(cls);
    }

    function clearMarks(container) {
        container.querySelectorAll(".key").forEach((k) => k.classList.remove("show-answer", "pressed-ok", "pressed-bad"));
    }

    /** 打碼區：顯示已打的碼與候選字（跟真的輸入法一樣）。 */
    function composeHtml(code) {
        const caps = code.split("").map((k) => `<kbd>${esc(k)}</kbd>`).join("");
        const slot = code.length < Core.MAX_CODE ? '<span class="slot" aria-hidden="true"></span>' : "";
        const list = code ? table.candidates(code).slice(0, 10) : [];
        const cands = list.length
            ? `<div class="cands">${list.map((ch, i) => `<button type="button" class="pick${i === 0 ? " first" : ""}" data-pick="${i}" aria-label="選第 ${i} 個：${esc(ch)}"><small>${i}</small>${esc(ch)}</button>`).join("")}</div>`
            : `<div class="cands"><span class="compose-empty">${code ? "打完按空白鍵送出" : "打字根，按空白鍵送出"}</span></div>`;
        return `<div class="caps">${caps}${slot}</div>${cands}`;
    }

    /** 畫面鍵盤標出已經打進去的鍵。 */
    function markTyped(container, code) {
        if (!container) return;
        const set = new Set(code.split(""));
        container.querySelectorAll(".key").forEach((k) => k.classList.toggle("typed", set.has(k.dataset.key)));
    }

    // 點候選字等於按那個數字鍵
    document.addEventListener("click", (event) => {
        const pick = event.target.closest("[data-pick]");
        if (pick) handleKey(pick.dataset.pick);
    });

    // ---------- 分頁 ----------

    const TABS = ["learn", "map", "roots", "split", "type", "lookup", "stats"];
    let tab = TABS.includes(state.tab) ? state.tab : "learn";

    function showTab(name) {
        tab = name;
        state.tab = name;
        save();
        document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
        document.querySelectorAll("[data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== name; });
        if (name === "stats") renderStats();
        if (name === "roots" && !roots.current) nextRoot();
        if (name === "split" && !split.current) nextSplit();
        if (name === "type") renderPassage();
    }

    document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.addEventListener("click", (event) => {
        showTab(b.dataset.tab);
        // 用滑鼠點的話把焦點拿掉，接著打字時分頁按鈕不會一直亮著焦點框
        if (event.detail > 0) b.blur();
    }));

    // ---------- 教學 ----------

    const lessons = Core.LESSONS;
    let lessonIndex = Math.max(0, lessons.findIndex((l) => l.id === state.lessonId));
    const quiz = { index: 0, code: "", missed: new Set(), wrongNow: false, done: false };

    function renderLessonList() {
        $("lesson-list").innerHTML = lessons.map((l, i) => `
            <li><button type="button" data-lesson="${i}" class="${i === lessonIndex ? "current" : ""}">
                <span class="check${state.lessonsDone.includes(l.id) ? " done" : ""}" aria-hidden="true">${state.lessonsDone.includes(l.id) ? "✓" : i + 1}</span>
                <span class="lesson-name"><small>第 ${i + 1} 課</small>${esc(l.title)}</span>
            </button></li>`).join("");
        $("lesson-progress").textContent = `${state.lessonsDone.filter((id) => lessons.some((l) => l.id === id)).length}／${lessons.length}`;
    }

    $("lesson-list").addEventListener("click", (event) => {
        const button = event.target.closest("[data-lesson]");
        if (button) openLesson(Number(button.dataset.lesson));
    });

    function openLesson(i) {
        lessonIndex = i;
        state.lessonId = lessons[i].id;
        save();
        const l = lessons[i];
        $("lesson-number").textContent = `第 ${i + 1} 課`;
        $("lesson-title").textContent = l.title;
        $("lesson-body").innerHTML = l.body.map((p) => `<p>${esc(p)}</p>`).join("");
        $("lesson-examples").innerHTML = l.examples.map((ch) => {
            const body = Core.explain(ch)
                ? explainHtml(ch)
                : `<div class="example-key"><span class="muted small">「${esc(ch)}」打</span><span class="key-badge">${esc(table.codesFor(ch)[0] || "")}</span></div>`;
            return `<div class="example${Core.explain(ch) ? "" : " compact"}"><span class="example-char han">${esc(ch)}</span>${body}</div>`;
        }).join("");
        $("lesson-tip").hidden = !l.tip;
        $("lesson-tip").textContent = l.tip || "";
        $("lesson-next").hidden = i >= lessons.length - 1;
        renderLessonList();
        restartQuiz();
    }

    function restartQuiz() {
        Object.assign(quiz, { index: 0, code: "", missed: new Set(), wrongNow: false, done: false, feedback: "" });
        renderQuiz();
    }

    function renderQuiz() {
        const l = lessons[lessonIndex];
        $("lesson-done").hidden = !state.lessonsDone.includes(l.id);
        $("lesson-quiz-count").textContent = quiz.done ? `答對 ${l.quiz.length - quiz.missed.size}／${l.quiz.length}（第一次就對）` : `第 ${quiz.index + 1}／${l.quiz.length} 題`;
        if (quiz.done) {
            $("lesson-drill").innerHTML = `<p class="feedback ok">${quiz.missed.size ? "做完了！打錯的字再多練幾次。" : "全部第一次就答對！"}</p>`;
            return;
        }
        const q = l.quiz[quiz.index];
        const prompt = q.type === "key"
            ? `<p class="prompt-label">「${glyphHtml(q.root)}」在哪個鍵？直接按那個字母。</p><div class="big-glyph">${glyphHtml(q.root)}</div>`
            : `<p class="prompt-label">打出這個字的碼，按空白鍵送出</p><div class="big-glyph han">${esc(q.char)}</div><div class="compose">${composeHtml(quiz.code)}</div>`;
        $("lesson-drill").innerHTML = `${prompt}<p class="feedback center ${quiz.wrongNow ? "bad" : "ok"}">${quiz.feedback || ""}</p>`;
        markTyped($("lesson-keyboard"), quiz.code);
    }

    function answerText(q) {
        if (q.type === "key") {
            const note = Core.NOTES[q.root];
            return `${esc(Core.rootLabel(q.root))} 在 ${q.want}${note ? `（${esc(note)}）` : ""}`;
        }
        return `${esc(q.char)} ＝ ${esc(q.want)}`;
    }

    function quizAnswer(ok, q) {
        const l = lessons[lessonIndex];
        if (q.type === "code" && /\p{Script=Han}/u.test(q.char)) recordChar(q.char, ok);
        if (q.type === "key") recordRoot(q.root, ok);
        if (!ok) {
            quiz.missed.add(quiz.index);
            quiz.wrongNow = true;
            const detail = q.type === "code" && Core.explain(q.char) ? `<div class="explain">${explainHtml(q.char)}</div>` : "";
            quiz.feedback = `✗ 正確是 ${answerText(q)}，再打一次。${detail}`;
            quiz.code = "";
            renderQuiz();
            return;
        }
        quiz.wrongNow = false;
        quiz.feedback = `✓ ${answerText(q)}`;
        quiz.code = "";
        quiz.index += 1;
        if (quiz.index >= l.quiz.length) {
            quiz.done = true;
            if (!state.lessonsDone.includes(l.id)) state.lessonsDone.push(l.id);
            const score = l.quiz.length - quiz.missed.size;
            state.lessonBest[l.id] = Math.max(state.lessonBest[l.id] || 0, score);
            save();
            renderLessonList();
        }
        renderQuiz();
    }

    function lessonKey(key) {
        if (quiz.done) return false;
        const q = lessons[lessonIndex].quiz[quiz.index];
        if (q.type === "key") {
            if (!/^[A-Z]$/.test(key)) return false;
            quizAnswer(key === q.want, q);
            return true;
        }
        const result = compose(quiz, key, (code, select) => {
            quizAnswer(Core.judge(table, q.char, code, select).ok, q);
        });
        if (result) renderQuiz();
        return result;
    }

    $("lesson-restart").addEventListener("click", restartQuiz);
    $("lesson-next").addEventListener("click", () => openLesson(Math.min(lessons.length - 1, lessonIndex + 1)));

    /**
     * 共用打碼：字母與標點加進碼、Backspace 刪一碼、Esc 清除、空白鍵或數字送出。
     * 送出時呼叫 submit(碼, 選第幾個字)。回傳 true 代表這個鍵有用到。
     */
    function compose(target, key, submit) {
        if (Core.CODE_KEYS.test(key)) {
            if (target.code.length < Core.MAX_CODE) target.code += key;
            return true;
        }
        if (key === "Backspace") {
            target.code = target.code.slice(0, -1);
            return true;
        }
        if (key === "Escape") {
            target.code = "";
            return true;
        }
        if ((key === " " || /^[0-9]$/.test(key)) && target.code) {
            submit(target.code, key === " " ? 0 : Number(key));
            return true;
        }
        return key === " ";
    }

    // ---------- 字根地圖 ----------

    let mapKey = "A";

    function mapLabel(k) {
        const g = Core.KEYS[k];
        const list = [...g.shape, ...g.sound, ...g.meaning, ...g.other, ...($("map-quick").checked ? g.quick : [])];
        return list.slice(0, 6).map((r) => (Core.rootLabel(r) === r ? esc(r) : "")).filter(Boolean).join(" ");
    }

    function renderMap() {
        renderKeyboard($("map-keyboard"), { label: mapLabel });
        $("map-keyboard").querySelectorAll(".key").forEach((b) => b.classList.toggle("selected", b.dataset.key === mapKey));
        renderMapDetail();
    }

    function renderMapDetail(highlight = "") {
        const g = Core.KEYS[mapKey];
        const groups = Core.GROUPS.filter((group) => group.id !== "quick" || $("map-quick").checked)
            .filter((group) => g[group.id].length)
            .map((group) => `
                <div class="group">
                    <h3>${esc(group.name)}<span class="muted small">　${esc(group.hint)}</span></h3>
                    <div class="roots">${g[group.id].map((r) => `
                        <span class="root${r === highlight ? " hit" : ""}">
                            <span class="root-glyph">${glyphHtml(r)}</span>
                            ${Core.NOTES[r] ? `<span class="root-note">${esc(Core.NOTES[r])}</span>` : ""}
                        </span>`).join("")}</div>
                </div>`).join("");
        const samples = [...Core.DECOMP.values()].filter((d) => d.roots.some((r) => r.key === mapKey && r.used)).slice(0, 8);
        $("map-detail").innerHTML = `
            <div class="detail-head"><span class="detail-key">${mapKey}</span><span class="muted">${countRoots(mapKey)} 個字根</span></div>
            ${groups}
            ${samples.length ? `<div class="group"><h3>用到這個鍵的字</h3><div class="sample-chars">${samples.map((d) => `<button type="button" class="sample" data-char="${esc(d.char)}"><span class="han">${esc(d.char)}</span><code>${esc(d.code)}</code></button>`).join("")}</div></div>` : ""}`;
    }

    function countRoots(k) {
        const g = Core.KEYS[k];
        return g.shape.length + g.sound.length + g.meaning.length + g.other.length;
    }

    // 字根總表：照鍵盤排列，每個鍵列出全部字根，顏色代表形音義分組。
    function renderChart() {
        const quick = $("map-quick").checked;
        const groups = Core.GROUPS.filter((group) => group.id !== "quick" || quick);
        $("chart-legend").innerHTML = groups.map((group) => `<span class="lg ${group.id}"><i aria-hidden="true"></i><span><b>${esc(group.name)}</b><small>${esc(group.hint)}</small></span></span>`).join("");
        $("chart-grid").innerHTML = Core.ROWS.map((row) => `<div class="chart-row">${row.split("").map((k) => {
            const roots = groups.flatMap((group) => Core.KEYS[k][group.id].map((r) => {
                const label = Core.rootLabel(r);
                const text = label === r ? esc(r) : `<small>${esc(label)}</small>`;
                return `<span class="cr ${group.id}" data-root="${esc(r)}" title="${esc(label)}（${esc(group.name)}）">${text}</span>`;
            }));
            return `<button type="button" class="chart-key" data-key="${k}" aria-label="${k} 鍵：${esc(groups.flatMap((g) => Core.KEYS[k][g.id].map(Core.rootLabel)).join("、"))}">
                <span class="chart-letter">${k}</span><span class="chart-roots">${roots.join("")}</span>
            </button>`;
        }).join("")}</div>`).join("") + `
            <div class="chart-fill"><strong>補碼（不足三碼時看最後一筆）</strong>${Object.entries(Core.LAST_STROKE).map(([k, v]) => `<span><b>${k}</b> ${esc(v)}</span>`).join("")}</div>`;
    }

    function setMapView(view) {
        state.mapView = view;
        save();
        setSeg("map-view", view);
        $("map-chart").hidden = view !== "chart";
        $("map-print").hidden = view !== "chart";
        $("map-tools").hidden = view === "chart";
        $("map-keys").hidden = view === "chart";
    }

    $("map-view").addEventListener("click", (event) => {
        const button = event.target.closest("[data-value]");
        if (button) setMapView(button.dataset.value);
    });

    $("chart-grid").addEventListener("click", (event) => {
        const button = event.target.closest("[data-key]");
        if (!button) return;
        const rootEl = event.target.closest("[data-root]");
        mapKey = button.dataset.key;
        setMapView("keys");
        renderMap();
        if (rootEl) renderMapDetail(rootEl.dataset.root);
        $("map-detail").scrollIntoView({ block: "start", behavior: "smooth" });
    });

    $("map-print").addEventListener("click", () => window.print());

    // 深色模式印出來會是白紙淺色字：列印時暫時切成淺色，印完換回來。
    let themeBeforePrint = null;
    window.addEventListener("beforeprint", () => {
        themeBeforePrint = document.documentElement.dataset.theme || "";
        document.documentElement.dataset.theme = "light";
    });
    window.addEventListener("afterprint", () => {
        if (themeBeforePrint !== null) document.documentElement.dataset.theme = themeBeforePrint;
        themeBeforePrint = null;
    });

    $("map-keyboard").addEventListener("click", (event) => {
        const button = event.target.closest("[data-key]");
        if (!button) return;
        mapKey = button.dataset.key;
        renderMap();
    });

    $("map-detail").addEventListener("click", (event) => {
        const button = event.target.closest("[data-char]");
        if (!button) return;
        $("lookup-input").value = button.dataset.char;
        renderLookup();
        showTab("lookup");
    });

    $("map-quick").addEventListener("change", () => {
        state.mapQuick = $("map-quick").checked;
        save();
        renderMap();
        renderChart();
    });

    $("map-search").addEventListener("input", () => {
        const text = $("map-search").value.trim();
        const out = $("map-result");
        if (!text) {
            out.textContent = "";
            renderMapDetail();
            return;
        }
        const hit = [...Core.ROOT_INDEX.entries()].find(([r]) => r === text) ||
            [...Core.ROOT_INDEX.entries()].find(([r]) => Core.rootLabel(r).includes(text));
        if (!hit) {
            out.textContent = Core.DECOMP.has(text) || table.has(text)
                ? `「${text}」不是字根，是一個字；到「查碼」可以看它的拆法。`
                : `找不到「${text}」這個字根。`;
            return;
        }
        const [r, info] = hit;
        if (info.group === "quick" && !$("map-quick").checked) {
            $("map-quick").checked = true;
            renderChart();
        }
        mapKey = info.key;
        out.textContent = `「${Core.rootLabel(r)}」在 ${info.key} 鍵（${GROUP_NAME[info.group]}）。`;
        renderKeyboard($("map-keyboard"), { label: mapLabel });
        $("map-keyboard").querySelectorAll(".key").forEach((b) => b.classList.toggle("selected", b.dataset.key === mapKey));
        renderMapDetail(r);
    });

    // ---------- 字根練習 ----------

    const roots = { current: null, shownAt: 0, waiting: false, right: 0, total: 0, streak: 0, times: [] };

    function rootPool() {
        const range = state.rootsRange || "all";
        const quick = Boolean(state.rootsQuick);
        if (range === "weak") {
            const weak = Core.rootList({ quick }).filter((item) => {
                const s = state.roots[item.root];
                return s && s.wrong > 0 && Core.level(s) < 3;
            });
            if (weak.length >= 3) return { list: weak, note: `常錯的字根 ${weak.length} 個` };
            return { list: Core.rootList({ quick }), note: "常錯的字根還不到 3 個，先練全部" };
        }
        const keys = range === "all" ? null : Core.ROWS[Number(range)].split("");
        return { list: Core.rootList({ keys, quick }), note: "" };
    }

    function nextRoot() {
        const { list, note } = rootPool();
        const avoid = roots.current;
        const pick = Core.pickWeighted(list, (item) => state.roots[item.root], Math.random, list.find((item) => avoid && item.root === avoid.root));
        roots.current = pick;
        roots.shownAt = performance.now();
        roots.waiting = false;
        $("roots-glyph").innerHTML = glyphHtml(pick.root);
        $("roots-glyph").classList.toggle("small-glyph", Core.rootLabel(pick.root) !== pick.root);
        $("roots-sub").textContent = note || `${GROUP_NAME[pick.group]}的字根`;
        clearMarks($("roots-keyboard"));
    }

    function renderRootScore() {
        $("roots-streak").textContent = roots.streak;
        $("roots-acc").textContent = roots.total ? `${Math.round((roots.right / roots.total) * 100)}%` : "—";
        const recent = roots.times.slice(-20);
        $("roots-time").textContent = recent.length ? `${(recent.reduce((a, b) => a + b, 0) / recent.length / 1000).toFixed(1)} 秒` : "—";
    }

    function rootKey(key) {
        if (!/^[A-Z]$/.test(key) || !roots.current) return false;
        const item = roots.current;
        const note = Core.NOTES[item.root] ? `（${Core.NOTES[item.root]}）` : "";
        const feedback = $("roots-feedback");
        if (roots.waiting) {
            // 答錯後要按一次正確的鍵才換題，讓手指記住位置。
            if (key === item.key) nextRoot();
            else flashKey($("roots-keyboard"), key, "pressed-bad");
            return true;
        }
        const ok = key === item.key;
        recordRoot(item.root, ok);
        roots.total += 1;
        if (ok) {
            roots.right += 1;
            roots.streak += 1;
            roots.times.push(performance.now() - roots.shownAt);
            feedback.className = "feedback center ok";
            feedback.textContent = `✓ ${Core.rootLabel(item.root)} → ${item.key}${note}`;
            flashKey($("roots-keyboard"), key, "pressed-ok");
            nextRoot();
        } else {
            roots.streak = 0;
            roots.waiting = true;
            feedback.className = "feedback center bad";
            feedback.textContent = `✗ ${Core.rootLabel(item.root)} 在 ${item.key}${note}，按一次 ${item.key} 繼續`;
            flashKey($("roots-keyboard"), key, "pressed-bad");
            $("roots-keyboard").querySelector(`[data-key="${item.key}"]`).classList.add("show-answer");
        }
        renderRootScore();
        return true;
    }

    function setSeg(id, value) {
        document.querySelectorAll(`#${id} [data-value]`).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === value)));
    }

    $("roots-range").addEventListener("click", (event) => {
        const button = event.target.closest("[data-value]");
        if (!button) return;
        state.rootsRange = button.dataset.value;
        save();
        setSeg("roots-range", state.rootsRange);
        nextRoot();
    });

    $("roots-quick").addEventListener("change", () => {
        state.rootsQuick = $("roots-quick").checked;
        save();
        nextRoot();
    });

    // ---------- 拆字練習 ----------

    const split = { current: null, code: "", hint: 0, waiting: false, right: 0, total: 0, streak: 0 };

    function splitPool() {
        const mode = state.splitMode || "decomp";
        if (mode === "mistakes") return Object.keys(state.mistakes).filter((ch) => table.has(ch));
        if (mode === "all") return [...Core.BUILTIN.keys()];
        return [...Core.DECOMP.keys()];
    }

    function nextSplit() {
        const pool = splitPool();
        $("split-pool").textContent = `題庫 ${pool.length} 字`;
        Object.assign(split, { code: "", hint: 0, waiting: false });
        $("split-feedback").textContent = "";
        $("split-explain").innerHTML = "";
        $("split-next").hidden = true;
        $("split-hint").disabled = false;
        if (!pool.length) {
            split.current = null;
            $("split-glyph").textContent = "";
            $("split-compose").innerHTML = "";
            $("split-feedback").className = "feedback center";
            $("split-feedback").textContent = "錯字本是空的，太好了！換成其他題目練習吧。";
            return;
        }
        split.current = Core.pickWeighted(pool, (ch) => state.chars[ch], Math.random, split.current);
        $("split-glyph").textContent = split.current;
        renderSplitCompose();
    }

    function renderSplitCompose() {
        $("split-compose").innerHTML = composeHtml(split.code);
        markTyped($("split-keyboard"), split.code);
    }

    function splitSubmit(code, select) {
        const ch = split.current;
        const result = Core.judge(table, ch, code, select);
        const feedback = $("split-feedback");
        split.code = "";
        if (split.waiting) {
            // 看過答案後要自己打對一次才換題。
            if (result.ok) nextSplit();
            else {
                feedback.className = "feedback center bad";
                feedback.textContent = `還不對，照下面的拆法再打一次（${result.valid.join("、")}）。`;
                renderSplitCompose();
            }
            return;
        }
        recordChar(ch, result.ok);
        split.total += 1;
        if (result.ok) {
            split.right += 1;
            split.streak += 1;
            nextSplit();
            feedback.className = "feedback center ok";
            feedback.textContent = `✓ 上一題：${ch} ＝ ${code}${result.short ? `；也可以打簡碼 ${result.short}` : ""}`;
        } else {
            split.streak = 0;
            reveal(result.output ? `✗ 打成了「${result.output}」` : "✗ 這個碼打不出這個字");
        }
        renderSplitScore();
    }

    function reveal(message) {
        split.waiting = true;
        $("split-feedback").className = "feedback center bad";
        $("split-feedback").textContent = `${message}。照拆法再打一次，或按「下一題」。`;
        $("split-explain").innerHTML = explainHtml(split.current);
        $("split-next").hidden = false;
        $("split-hint").disabled = true;
        renderSplitCompose();
    }

    function renderSplitScore() {
        $("split-streak").textContent = split.streak;
        $("split-acc").textContent = split.total ? `${Math.round((split.right / split.total) * 100)}%` : "—";
    }

    function splitKey(key) {
        if (!split.current) return false;
        const used = compose(split, key, splitSubmit);
        if (used) renderSplitCompose();
        return used;
    }

    $("split-hint").addEventListener("click", () => {
        if (!split.current) return;
        split.hint += 1;
        const info = Core.explain(split.current);
        const codes = table.codesFor(split.current);
        let html = "";
        if (split.hint === 1) {
            html = info
                ? `<p class="muted center">拆成 ${info.roots.length} 個字根${info.fill.length ? `，再補 ${info.fill.length} 碼` : ""}，一共 ${info.code.length} 碼。</p>`
                : `<p class="muted center">最短的碼有 ${codes[0].length} 碼。</p>`;
        } else if (split.hint === 2 && info) {
            html = explainHtml(split.current, { keys: false });
        } else {
            html = explainHtml(split.current);
            $("split-hint").disabled = true;
        }
        $("split-explain").innerHTML = html;
    });

    $("split-skip").addEventListener("click", () => {
        if (!split.current || split.waiting) return;
        recordChar(split.current, false);
        split.total += 1;
        split.streak = 0;
        renderSplitScore();
        reveal("答案在下面");
    });

    $("split-next").addEventListener("click", nextSplit);

    $("split-mode").addEventListener("click", (event) => {
        const button = event.target.closest("[data-value]");
        if (!button) return;
        state.splitMode = button.dataset.value;
        save();
        setSeg("split-mode", state.splitMode);
        split.current = null;
        nextSplit();
    });

    // ---------- 打字實戰 ----------

    const typing = { units: [], pos: 0, code: "", started: 0, ended: 0, firstTry: 0, typed: 0, wrongChars: new Set(), timer: 0, custom: "" };

    function fillTextSelect() {
        $("type-text").innerHTML = Core.TEXTS.map((t, i) => `<option value="${i}">${esc(t.title)}</option>`).join("") +
            '<option value="custom">自訂文字…</option>';
        const saved = state.textIndex;
        $("type-text").value = saved === "custom" || (Number(saved) >= 0 && Number(saved) < Core.TEXTS.length) ? String(saved) : "0";
    }

    function loadText() {
        const value = $("type-text").value;
        $("type-custom").hidden = value !== "custom";
        const text = value === "custom" ? typing.custom || state.customText || "" : Core.TEXTS[Number(value)].text;
        typing.custom = value === "custom" ? text : "";
        typing.units = Core.textUnits(text, table, $("type-punct").checked).map((u) => ({ ...u, state: "" }));
        Object.assign(typing, { pos: 0, code: "", started: 0, ended: 0, firstTry: 0, typed: 0, wrongChars: new Set() });
        clearInterval(typing.timer);
        advance();
        $("type-result").hidden = true;
        $("type-feedback").textContent = value === "custom" && !text ? "先貼上要練的文字。" : "";
        $("type-feedback").className = "feedback center";
        renderPassage();
        renderTypeScore();
    }

    function advance() {
        while (typing.pos < typing.units.length && typing.units[typing.pos].skip) typing.pos += 1;
    }

    function renderPassage() {
        const showCode = $("type-hint").checked;
        $("type-passage").innerHTML = typing.units.map((u, i) => {
            const cls = ["u", u.state, i === typing.pos ? "now" : "", u.skip ? "skip" : "", u.punct ? "punct" : ""].filter(Boolean).join(" ");
            const code = showCode && !u.skip ? `<small>${esc((table.codesFor(u.ch)[0]) || "")}</small>` : "";
            return `<span class="${cls}">${esc(u.ch)}${code}</span>`;
        }).join("");
        $("type-compose").innerHTML = typing.pos < typing.units.length ? composeHtml(typing.code) : "";
        markTyped($("type-keyboard"), typing.code);
        const now = $("type-passage").querySelector(".now");
        if (now && now.scrollIntoView && tab === "type") now.scrollIntoView({ block: "nearest" });
    }

    function renderTypeScore() {
        const total = typing.units.filter((u) => !u.skip).length;
        const done = typing.units.filter((u) => !u.skip && (u.state === "ok" || u.state === "fixed")).length;
        const ms = typing.started ? (typing.ended || performance.now()) - typing.started : 0;
        const sec = Math.floor(ms / 1000);
        $("type-time").textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
        $("type-speed").textContent = typing.started && done ? Core.speed(done, ms) : "—";
        $("type-acc").textContent = typing.typed ? `${Math.round((typing.firstTry / typing.typed) * 100)}%` : "—";
        $("type-progress").textContent = `${done}／${total}`;
    }

    function typeSubmit(code, select) {
        const unit = typing.units[typing.pos];
        if (!unit) return;
        const result = Core.judge(table, unit.ch, code, select);
        typing.code = "";
        const feedback = $("type-feedback");
        const firstAttempt = unit.state !== "wrong";
        if (!unit.punct) recordChar(unit.ch, result.ok && firstAttempt);
        if (result.ok) {
            if (firstAttempt) typing.firstTry += 1;
            typing.typed += 1;
            unit.state = firstAttempt ? "ok" : "fixed";
            feedback.className = "feedback center ok";
            feedback.textContent = result.short ? `「${unit.ch}」也可以打簡碼 ${result.short}` : "";
            typing.pos += 1;
            advance();
            if (typing.pos >= typing.units.length) finishTyping();
        } else {
            if (firstAttempt) typing.wrongChars.add(unit.ch);
            unit.state = "wrong";
            feedback.className = "feedback center bad";
            feedback.innerHTML = `✗ ${result.output ? `打成了「${esc(result.output)}」` : "這個碼打不出來"}，「${esc(unit.ch)}」是 ${table.codesFor(unit.ch).map((c) => `<code>${esc(c)}</code>`).join(" ")}`;
        }
        renderPassage();
        renderTypeScore();
    }

    function finishTyping() {
        typing.ended = performance.now();
        clearInterval(typing.timer);
        const total = typing.units.filter((u) => !u.skip).length;
        const ms = typing.ended - typing.started;
        const wpm = Core.speed(total, ms);
        const acc = typing.typed ? Math.round((typing.firstTry / typing.typed) * 100) : 0;
        const title = $("type-text").value === "custom" ? "自訂文字" : Core.TEXTS[Number($("type-text").value)].title;
        state.typing.unshift({ at: Date.now(), title, chars: total, wpm, acc, ms: Math.round(ms) });
        state.typing = state.typing.slice(0, 30);
        const best = Math.max(0, ...state.typing.slice(1).map((t) => t.wpm));
        save();
        const wrong = [...typing.wrongChars];
        $("type-result").hidden = false;
        $("type-result").innerHTML = `
            <span class="result-icon" aria-hidden="true">✓</span>
            <div>
                <h3>打完了！${wpm > best && state.typing.length > 1 ? '<span class="badge ok">新紀錄</span>' : ""}</h3>
                <p>${total} 個字，用了 ${(ms / 1000).toFixed(1)} 秒，每分鐘 <strong>${wpm}</strong> 字，第一次就打對 <strong>${acc}%</strong>。</p>
                ${wrong.length ? `<p>打錯的字（已加進錯字本）：${wrong.map((ch) => `<span class="han wrong-char">${esc(ch)}</span>`).join(" ")}</p>` : "<p>全部第一次就打對！</p>"}
                <p class="muted small">按空白鍵或「重新開始」再打一次。</p>
            </div>`;
    }

    function typeKey(key) {
        if (!typing.units.length) return false;
        if (typing.pos >= typing.units.length) {
            if (key === " ") {
                loadText();
                return true;
            }
            return false;
        }
        if (!typing.started && Core.CODE_KEYS.test(key)) {
            typing.started = performance.now();
            typing.timer = setInterval(renderTypeScore, 500);
        }
        const used = compose(typing, key, typeSubmit);
        if (used) {
            $("type-compose").innerHTML = composeHtml(typing.code);
            markTyped($("type-keyboard"), typing.code);
        }
        return used;
    }

    $("type-text").addEventListener("change", () => {
        state.textIndex = $("type-text").value;
        save();
        loadText();
    });
    $("type-punct").addEventListener("change", () => {
        state.punct = $("type-punct").checked;
        save();
        loadText();
    });
    $("type-hint").addEventListener("change", () => {
        state.showCode = $("type-hint").checked;
        save();
        renderPassage();
    });
    $("type-restart").addEventListener("click", loadText);
    $("type-custom-use").addEventListener("click", () => {
        typing.custom = $("type-custom-input").value.trim();
        state.customText = typing.custom.slice(0, 2000);
        save();
        loadText();
    });

    // ---------- 查碼 ----------

    function renderLookup() {
        const text = $("lookup-input").value;
        const chars = [...new Set(Array.from(text).filter((ch) => /\p{Script=Han}/u.test(ch) || Core.PUNCT[ch]))].slice(0, 40);
        $("lookup-result").innerHTML = chars.length ? chars.map((ch) => {
            const codes = table.codesFor(ch);
            const body = codes.length
                ? explainHtml(ch)
                : `<p class="muted">${table.imported ? "匯入的碼表裡也沒有這個字。" : "內建字碼沒有這個字；匯入 .cin 碼表後就能查。"}</p>`;
            return `<div class="lookup-item"><span class="example-char han">${esc(ch)}</span><div>${body}</div></div>`;
        }).join("") : '<p class="muted">輸入中文字，馬上顯示字碼與拆法。</p>';
    }

    function renderCodeLookup() {
        const code = $("lookup-code").value.trim().toUpperCase();
        const out = $("lookup-code-result");
        if (!code) {
            out.textContent = "";
            return;
        }
        const list = table.candidates(code);
        out.innerHTML = list.length
            ? list.slice(0, 30).map((ch, i) => `<span class="cand"><small>${i}</small><span class="han">${esc(ch)}</span></span>`).join("")
            : `<span class="muted">${table.imported ? "沒有這個碼。" : "內建的常用字沒有這個碼；匯入碼表後可以查全部。"}</span>`;
    }

    $("lookup-input").addEventListener("input", renderLookup);
    $("lookup-code").addEventListener("input", renderCodeLookup);

    // ---------- 進度 ----------

    function keyLevel(k) {
        const list = Core.rootList({ keys: [k] });
        const stats = list.map((item) => state.roots[item.root]).filter((s) => s && s.seen);
        if (!stats.length) return { lv: 0, acc: null, seen: 0 };
        const seen = stats.reduce((a, s) => a + s.seen, 0);
        const wrong = stats.reduce((a, s) => a + s.wrong, 0);
        const mastered = list.filter((item) => Core.level(state.roots[item.root]) === 3).length;
        const ratio = mastered / list.length;
        return { lv: ratio >= 0.8 ? 3 : ratio >= 0.4 ? 2 : 1, acc: (seen - wrong) / seen, seen };
    }

    function renderStats() {
        const allRoots = Core.rootList();
        const masteredRoots = allRoots.filter((item) => Core.level(state.roots[item.root]) === 3).length;
        const masteredChars = Object.values(state.chars).filter((s) => Core.level(s) === 3).length;
        const best = state.typing.length ? Math.max(...state.typing.map((t) => t.wpm)) : 0;
        const cards = [
            ["連續練習", `${Core.dayStreak(state.days)} 天`, "jade", '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
            ["課程完成", `${state.lessonsDone.filter((id) => lessons.some((l) => l.id === id)).length}／${lessons.length}`, "amber", '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>'],
            ["熟練的字根", `${masteredRoots}／${allRoots.length}`, "jade", '<path d="M6 19v-5M12 19V9M18 19V5"/>'],
            ["熟練的字", `${masteredChars}`, "amber", '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>'],
            ["最快打字", best ? `${best} 字／分` : "—", "coral", '<path d="M13 3 6 13.5h5.5L10.5 21 18 10h-5.5z"/>']
        ];
        $("stat-cards").innerHTML = cards.map(([label, value, tone, icon]) => `
            <div class="stat ${tone}">
                <span class="stat-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></span>
                <span class="stat-text"><span class="stat-label">${label}</span><strong>${value}</strong></span>
            </div>`).join("");

        renderKeyboard($("stats-keyboard"), { label: (k) => {
            const info = keyLevel(k);
            return info.acc == null ? "" : `${Math.round(info.acc * 100)}%`;
        } });
        $("stats-keyboard").querySelectorAll(".key").forEach((b) => b.classList.add(`lv${keyLevel(b.dataset.key).lv}`));

        const mistakes = Object.entries(state.mistakes).sort((a, b) => b[1] - a[1]);
        $("mistakes-list").innerHTML = mistakes.length
            ? mistakes.map(([ch, n]) => `<button type="button" class="mistake" data-char="${esc(ch)}" title="查拆法"><span class="han mistake-char">${esc(ch)}</span><span class="mistake-text"><span>字碼：<code>${esc(table.codesFor(ch)[0] || "")}</code></span><small>錯 ${n} 次</small></span></button>`).join("")
            : '<p class="muted">還沒有打錯的字。</p>';
        $("mistakes-practice").disabled = !mistakes.length;
        $("mistakes-clear").disabled = !mistakes.length;

        $("typing-history").innerHTML = state.typing.length ? `
            <div class="table-wrap"><table>
                <thead><tr><th>時間</th><th>文章</th><th>字數</th><th>速度</th><th>正確率</th></tr></thead>
                <tbody>${state.typing.map((t) => `<tr>
                    <td>${esc(new Date(t.at).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }))}</td>
                    <td>${esc(t.title)}</td><td>${t.chars}</td><td>${t.wpm} 字／分</td><td>${t.acc}%</td></tr>`).join("")}</tbody>
            </table></div>` : '<p class="muted">打完一篇打字實戰就會記在這裡。</p>';
    }

    $("mistakes-list").addEventListener("click", (event) => {
        const button = event.target.closest("[data-char]");
        if (!button) return;
        $("lookup-input").value = button.dataset.char;
        renderLookup();
        showTab("lookup");
    });

    $("mistakes-practice").addEventListener("click", () => {
        state.splitMode = "mistakes";
        save();
        setSeg("split-mode", "mistakes");
        split.current = null;
        showTab("split");
        nextSplit();
    });

    $("mistakes-clear").addEventListener("click", () => {
        if (!confirm("要清空錯字本嗎？")) return;
        state.mistakes = {};
        save();
        renderStats();
    });

    $("reset-progress").addEventListener("click", () => {
        if (!confirm("要清除所有練習紀錄嗎？課程進度、熟練度、錯字本與打字紀錄都會刪掉（匯入的碼表保留）。")) return;
        Object.assign(state, { lessonsDone: [], lessonBest: {}, roots: {}, chars: {}, mistakes: {}, days: [], typing: [] });
        save();
        renderLessonList();
        renderQuiz();
        renderStats();
    });

    // ---------- 按鍵 ----------

    function handleKey(key) {
        if (tab === "learn") return lessonKey(key);
        if (tab === "roots") return rootKey(key);
        if (tab === "split") return splitKey(key);
        if (tab === "type") return typeKey(key);
        return false;
    }

    function normalizeKey(event) {
        if (event.key === "Backspace" || event.key === "Escape" || event.key === " ") return event.key;
        if (event.key.length !== 1) return "";
        return event.key.toUpperCase();
    }

    document.addEventListener("keydown", (event) => {
        const target = event.target;
        if (target.closest && target.closest("input, textarea, select")) return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.isComposing || event.key === "Process" || event.keyCode === 229) {
            $("ime-notice").hidden = !["learn", "roots", "split", "type"].includes(tab);
            return;
        }
        // 按鈕有焦點時，空白鍵留給練習用，不要觸發按鈕。
        const key = normalizeKey(event);
        if (!key) return;
        if (handleKey(key)) {
            $("ime-notice").hidden = true;
            event.preventDefault();
        }
    });

    // 畫面上的鍵盤
    ["lesson", "roots", "split", "type"].forEach((name) => {
        const container = $(`${name}-keyboard`);
        if (!container) return;
        container.addEventListener("click", (event) => {
            const button = event.target.closest("[data-key]");
            if (button) handleKey(button.dataset.key);
        });
    });

    // 教學的測驗也要有畫面鍵盤：放在測驗下面
    const lessonKeyboard = document.createElement("div");
    lessonKeyboard.className = "keyboard";
    lessonKeyboard.id = "lesson-keyboard";
    $("lesson-quiz").appendChild(lessonKeyboard);
    renderKeyboard(lessonKeyboard, { extra: true });
    lessonKeyboard.addEventListener("click", (event) => {
        const button = event.target.closest("[data-key]");
        if (button) handleKey(button.dataset.key);
    });

    // ---------- 開始 ----------

    $("map-quick").checked = Boolean(state.mapQuick);
    $("roots-quick").checked = Boolean(state.rootsQuick);
    $("type-punct").checked = Boolean(state.punct);
    $("type-hint").checked = Boolean(state.showCode);
    $("type-custom-input").value = state.customText || "";
    typing.custom = state.customText || "";
    setSeg("roots-range", state.rootsRange || "all");
    setSeg("split-mode", state.splitMode || "decomp");
    renderKeyboard($("roots-keyboard"));
    renderKeyboard($("split-keyboard"), { extra: true });
    renderKeyboard($("type-keyboard"), { extra: true });
    fillTextSelect();
    renderMap();
    renderChart();
    setMapView(state.mapView === "keys" ? "keys" : "chart");
    openLesson(lessonIndex);
    loadText();
    renderLookup();
    renderTableStatus();
    showTab(tab);
    loadImported().then(refreshAfterTable);
})();
