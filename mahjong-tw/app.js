/*
 * 台灣麻將教學的畫面：分頁、課程與小測驗、練習題、速查表。
 * 算台數在 calc-ui.js、記分板在 game-ui.js；規則都在 core.js。
 */
(function () {
    "use strict";

    const UI = window.MahjongTwUI;
    const { Core, $, load, save, tileHtml, groupsHtml, icon } = UI;
    const { LESSONS, PRACTICE, practiceInput, practiceAsk } = window.MahjongTwLessons;
    const PROGRESS_KEY = "mahjong_tw_progress_v1";
    const PRACTICE_KEY = "mahjong_tw_practice_v1";
    const TABS = ["learn", "calc", "game", "practice", "table"];

    // ---------- 分頁 ----------

    function currentTab() {
        const hash = location.hash.replace("#", "");
        return TABS.includes(hash) ? hash : "learn";
    }

    function showTab() {
        const tab = currentTab();
        document.querySelectorAll("[data-tab]").forEach((button) => {
            const active = button.dataset.tab === tab;
            button.setAttribute("aria-selected", String(active));
            button.classList.toggle("active", active);
        });
        TABS.forEach((name) => { $(`panel-${name}`).hidden = name !== tab; });
        document.body.dataset.view = tab;
        if (tab === "table") renderTable();
    }

    document.querySelectorAll("[data-tab]").forEach((button) => {
        button.addEventListener("click", () => UI.go(button.dataset.tab));
    });
    document.querySelector("[data-go]").addEventListener("click", (event) => {
        event.preventDefault();
        UI.go(event.currentTarget.dataset.go);
    });
    window.addEventListener("hashchange", showTab);

    // ---------- 入門教學 ----------

    const savedProgress = load(PROGRESS_KEY) || {};
    const progress = {
        lesson: Number.isInteger(savedProgress.lesson) && savedProgress.lesson >= 0 && savedProgress.lesson < LESSONS.length ? savedProgress.lesson : 0,
        done: Array.isArray(savedProgress.done) ? savedProgress.done.filter((id) => LESSONS.some((lesson) => lesson.id === id)) : []
    };
    // 每課的作答狀態與目前顯示第幾題（不保存）
    const quizState = new Map();

    function renderBlock(block) {
        if (block.type === "p") return `<p>${block.text}</p>`;
        if (block.type === "tip") return `<p class="tip">${block.text}</p>`;
        if (block.type === "list") return `<ul>${block.items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
        if (block.type === "tiles" && block.title) {
            return `<section class="tile-sec${block.half ? " half" : ""}"><h4>${block.title}</h4><p>${block.label}</p><div class="tile-row">${groupsHtml(block.groups)}</div></section>`;
        }
        if (block.type === "tiles") return `<figure class="tile-figure"><div class="tile-row">${groupsHtml(block.groups)}</div><figcaption>${block.label}</figcaption></figure>`;
        return "";
    }

    // 連續標了 half 的牌例並排成兩欄
    function renderBlocks(blocks) {
        const html = [];
        for (let index = 0; index < blocks.length; index += 1) {
            if (blocks[index].half) {
                const row = [];
                while (index < blocks.length && blocks[index].half) row.push(renderBlock(blocks[index++]));
                index -= 1;
                html.push(`<div class="half-row">${row.join("")}</div>`);
            } else {
                html.push(renderBlock(blocks[index]));
            }
        }
        return html.join("");
    }

    function renderLessonList() {
        $("lesson-list").innerHTML = LESSONS.map((lesson, index) => {
            const done = progress.done.includes(lesson.id);
            const current = index === progress.lesson ? " aria-current=\"true\"" : "";
            return `<button type="button" data-lesson="${index}"${current} class="${done ? "done" : ""}"><span class="lesson-no">${done && index !== progress.lesson ? icon("check") : index + 1}</span><span><b>${lesson.title}</b><small>${lesson.brief}</small></span>${icon("chevron")}</button>`;
        }).join("");
        $("lesson-steps").innerHTML = LESSONS.map((lesson, index) => {
            const cls = index === progress.lesson ? "current" : (progress.done.includes(lesson.id) ? "done" : "");
            return `<li class="${cls}"><button type="button" data-lesson="${index}" aria-label="第 ${index + 1} 課 ${lesson.title}">${index + 1}</button><span>${lesson.short}</span></li>`;
        }).join("");
        const count = progress.done.length;
        $("progress-count").textContent = count;
        $("progress-total").textContent = LESSONS.length;
        $("progress-bar").style.width = `${(count / LESSONS.length) * 100}%`;
        $("progress-text").textContent = `已完成 ${count}／${LESSONS.length} 課（${Math.round((count / LESSONS.length) * 100)}%）`;
    }

    function lessonQuiz(lesson) {
        if (!quizState.has(lesson.id)) quizState.set(lesson.id, { items: lesson.quiz.map(() => ({ wrong: [], correct: false })), view: 0 });
        return quizState.get(lesson.id);
    }

    function renderQuiz(lesson) {
        const state = lessonQuiz(lesson);
        const item = lesson.quiz[state.view];
        const answer = state.items[state.view];
        const options = item.options.map((option, oIndex) => {
            const cls = answer.correct && oIndex === item.answer ? "right" : (answer.wrong.includes(oIndex) ? "wrong" : "");
            const mark = cls === "right" ? icon("check") : "";
            return `<button type="button" class="option ${cls}" data-q="${state.view}" data-o="${oIndex}"${answer.correct ? " disabled" : ""}>${mark}${String.fromCharCode(65 + oIndex)}. ${option}</button>`;
        }).join("");
        let feedback;
        if (answer.correct) {
            const next = state.items.findIndex((other, index) => !other.correct && index !== state.view);
            const more = next >= 0 ? `<button type="button" class="link" data-quiz-view="${next}">下一題 →</button>` : "";
            feedback = `<div class="quiz-feedback ok"><span class="badge-icon">${icon("check")}</span><p><b>回答正確！</b>${item.explain}</p>${more}</div>`;
        } else if (answer.wrong.length) {
            feedback = `<div class="quiz-feedback no"><span class="badge-icon">${icon("alert")}</span><p><b>再想想看</b>提示：回到上面的內容找找看。</p></div>`;
        } else {
            feedback = `<div class="quiz-feedback"><span class="badge-icon">${icon("bulb")}</span><p><b>第 ${state.view + 1}／${lesson.quiz.length} 題</b>全部答對就完成這一課。</p></div>`;
        }
        $("lesson-quiz").innerHTML = `<div class="quiz-q"><p class="quiz-label"><b>小試身手</b><span>${item.q}</span></p><div class="options">${options}</div></div>${feedback}`;
    }

    function renderLesson() {
        const lesson = LESSONS[progress.lesson];
        $("lesson-title").textContent = lesson.title;
        $("lesson-summary").textContent = lesson.summary;
        $("done-badge").hidden = !progress.done.includes(lesson.id);
        $("lesson-body").innerHTML = renderBlocks(lesson.blocks);
        $("lesson-body").scrollTop = 0;
        $("lesson-points").innerHTML = lesson.points.map((point) => `<li><span class="point-icon">${icon(point.icon)}</span><span><b>${point.title}</b><small>${point.desc}</small></span></li>`).join("");
        renderQuiz(lesson);
        $("lesson-prev").disabled = progress.lesson === 0;
        $("lesson-prev").innerHTML = "‹ 上一課";
        $("lesson-next").innerHTML = `${progress.lesson === LESSONS.length - 1 ? "去算台數" : "下一課"} ${icon("chevron")}`;
        renderLessonList();
    }

    function goLesson(index) {
        progress.lesson = Math.max(0, Math.min(LESSONS.length - 1, index));
        save(PROGRESS_KEY, progress);
        renderLesson();
    }

    ["lesson-list", "lesson-steps"].forEach((id) => {
        $(id).addEventListener("click", (event) => {
            const button = event.target.closest("[data-lesson]");
            if (button) goLesson(Number(button.dataset.lesson));
        });
    });
    $("lesson-quiz").addEventListener("click", (event) => {
        const lesson = LESSONS[progress.lesson];
        const state = lessonQuiz(lesson);
        const view = event.target.closest("[data-quiz-view]");
        if (view) {
            state.view = Number(view.dataset.quizView);
            renderQuiz(lesson);
            return;
        }
        const button = event.target.closest("[data-q]");
        if (!button) return;
        const qIndex = Number(button.dataset.q);
        const oIndex = Number(button.dataset.o);
        if (oIndex === lesson.quiz[qIndex].answer) state.items[qIndex].correct = true;
        else if (!state.items[qIndex].wrong.includes(oIndex)) state.items[qIndex].wrong.push(oIndex);
        if (state.items.every((item) => item.correct) && !progress.done.includes(lesson.id)) {
            progress.done.push(lesson.id);
            save(PROGRESS_KEY, progress);
            $("done-badge").hidden = false;
            renderLessonList();
        }
        renderQuiz(lesson);
    });
    $("lesson-prev").addEventListener("click", () => goLesson(progress.lesson - 1));
    $("lesson-next").addEventListener("click", () => {
        if (progress.lesson === LESSONS.length - 1) {
            UI.go("calc");
            return;
        }
        goLesson(progress.lesson + 1);
    });

    // ---------- 練習題 ----------

    const savedPractice = load(PRACTICE_KEY) || {};
    const practice = {
        mode: savedPractice.mode === "wait" ? "wait" : "tai",
        current: Number.isInteger(savedPractice.current) && savedPractice.current >= 0 && savedPractice.current < PRACTICE.length ? savedPractice.current : 0,
        solved: Array.isArray(savedPractice.solved) ? savedPractice.solved.filter((id) => PRACTICE.some((question) => question.id === id)) : [],
        level: [1, 2, 3, 4].includes(savedPractice.level) ? savedPractice.level : 2,
        streak: 0
    };
    let waitHand = null;
    let waitPicked = [];
    let waitChecked = false;

    function savePractice() {
        save(PRACTICE_KEY, { mode: practice.mode, current: practice.current, solved: practice.solved, level: practice.level });
    }

    function showPracticeMode() {
        document.querySelectorAll("[data-practice]").forEach((button) => {
            const active = button.dataset.practice === practice.mode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-selected", String(active));
        });
        $("practice-tai").hidden = practice.mode !== "tai";
        $("practice-wait").hidden = practice.mode !== "wait";
    }

    document.querySelectorAll("[data-practice]").forEach((button) => {
        button.addEventListener("click", () => {
            practice.mode = button.dataset.practice;
            savePractice();
            showPracticeMode();
        });
    });

    function practiceAnswer(question) {
        const calcInput = practiceInput(question);
        const result = Core.calculate(calcInput, Core.DEFAULT_TAI);
        const pay = Core.payments(result, calcInput, Core.DEFAULT_MONEY);
        const ask = practiceAsk(question);
        const value = ask.key === "pay" ? pay.list[0].tai : (ask.key === "dealer" ? result.dealerTotal : result.baseTotal);
        return { result, ask, value };
    }

    function renderQuestionList() {
        $("question-list").innerHTML = PRACTICE.map((question, index) => {
            const solved = practice.solved.includes(question.id);
            const current = index === practice.current ? " aria-current=\"true\"" : "";
            return `<button type="button" data-question="${index}"${current} class="${solved ? "done" : ""}" title="${question.title}">${index + 1}${solved ? icon("check") : ""}</button>`;
        }).join("");
    }

    function feltSection(label, inner, extra = "") {
        return `<div class="felt-section ${extra}"><span class="felt-pill">${label}</span>${inner}</div>`;
    }

    function detailRows(result) {
        return result.items.map((item) => `<tr><td>${item.name}${item.dealer ? " <span class=\"dealer-badge\">莊</span>" : ""}</td><td>${item.tai} 台</td></tr>`).join("")
            || "<tr><td>0 台（照樣可以胡，只拿底）</td><td></td></tr>";
    }

    function renderQuestion() {
        const question = PRACTICE[practice.current];
        const { ask } = practiceAnswer(question);
        $("question-number").textContent = `第 ${practice.current + 1} 題`;
        $("question-title").textContent = question.title;
        $("question-badge").hidden = !practice.solved.includes(question.id);
        const how = question.winType === "self" ? "自摸" : (question.discarderIsDealer ? "莊家放槍" : "閒家放槍");
        const chips = [`${question.round}風圈`, `座位：${question.seat}`, question.dealer ? "你是莊家" : "你是閒家", question.streak ? `莊家連${question.streak}拉${question.streak}` : "", how];
        $("question-context").innerHTML = chips.filter(Boolean).map((chip) => `<span class="chip-tag">${chip}</span>`).join("");
        const sections = [];
        if (question.flowers) sections.push(feltSection("花", `<div class="tile-row">${Array.from(question.flowers).map((tile) => tileHtml(tile)).join("")}</div>`));
        if (question.melds && question.melds.length) sections.push(feltSection("吃碰槓", `<div class="tile-row">${groupsHtml(question.melds.map((meld) => meld.tiles))}</div>`));
        const hand = Core.sortTiles(Core.parseTiles(question.hand)).map((tile) => tileHtml(tile)).join("");
        sections.push(feltSection("手牌", `<div class="tile-row"><span class="tile-group">${hand}</span></div>`, "grow"));
        sections.push(feltSection("胡的那張", `${tileHtml(Core.parseTiles(question.win)[0], "win")}<span class="win-tag">${question.winType === "self" ? "自摸" : "胡"}</span>`, "win-section"));
        $("question-table").innerHTML = sections.join("");
        $("answer-label").textContent = ask.text;
        $("answer-input").value = "";
        $("answer-form").hidden = false;
        $("answer-feedback").innerHTML = "";
        $("answer-card").className = "answer-card";
        $("answer-detail").innerHTML = "<h3>台數構成</h3><p class=\"placeholder\">對答案後，這裡會列出每一項台數。</p>";
        $("question-prev").disabled = practice.current === 0;
        $("question-next").disabled = practice.current === PRACTICE.length - 1;
        renderQuestionList();
    }

    function goQuestion(index) {
        practice.current = Math.max(0, Math.min(PRACTICE.length - 1, index));
        savePractice();
        renderQuestion();
    }

    $("question-list").addEventListener("click", (event) => {
        const button = event.target.closest("[data-question]");
        if (button) goQuestion(Number(button.dataset.question));
    });
    $("question-prev").addEventListener("click", () => goQuestion(practice.current - 1));
    $("question-next").addEventListener("click", () => goQuestion(practice.current + 1));
    $("answer-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const question = PRACTICE[practice.current];
        const { result, ask, value } = practiceAnswer(question);
        const guess = Number($("answer-input").value);
        const correct = guess === value;
        if (correct && !practice.solved.includes(question.id)) {
            practice.solved.push(question.id);
            savePractice();
        }
        const split = result.dealerTotal !== result.baseTotal;
        const headline = correct
            ? (split ? `答對了！兩個閒家各付 ${result.baseTotal} 台，莊家付 ${result.dealerTotal} 台。` : `答對了！就是 ${value} 台。`)
            : `不對喔，你填 ${guess} 台，答案是 ${value} 台。`;
        const explain = split
            ? `${ask.text.replace("？", "")}：${value} 台。閒家付 ${result.baseTotal} 台；莊家要多付莊家台，付 ${result.dealerTotal} 台（${result.baseTotal} 台＋${result.dealerTotal - result.baseTotal} 台）。`
            : `${ask.text.replace("？", "")}：${value} 台。右邊是每一項怎麼來的。`;
        $("answer-card").className = `answer-card ${correct ? "ok" : "no"}`;
        $("answer-form").hidden = correct;
        $("answer-feedback").innerHTML = `<p class="answer-head"><span class="badge-icon">${icon(correct ? "check" : "alert")}</span>${headline}</p><div class="answer-box"><div><span>總台數</span><strong>${value} 台</strong></div><p><b>這副牌的台數是 ${value} 台。</b>${explain}</p></div>`;
        const skipped = result.skipped.length ? `<p class="hint">沒有另外算：${result.skipped.map((item) => `${item.name}（${item.reason}）`).join("、")}</p>` : "";
        $("answer-detail").innerHTML = `<h3>台數構成</h3><table class="mj-table"><tbody>${detailRows(result)}<tr class="total-row"><td>總台數</td><td>${value} 台</td></tr></tbody></table>${skipped}`;
        $("question-badge").hidden = !practice.solved.includes(question.id);
        renderQuestionList();
    });

    function newWaitHand() {
        waitHand = Core.randomWaitHand(practice.level);
        waitPicked = [];
        waitChecked = false;
        renderWait();
    }

    function renderWait() {
        document.querySelectorAll("#wait-level button").forEach((button) => {
            const active = Number(button.dataset.value) === practice.level;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        $("wait-hand").innerHTML = `<span class="tile-group">${waitHand.tiles.map((tile) => tileHtml(tile)).join("")}</span>`;
        const suit = waitHand.tiles[0][0];
        $("wait-picks").innerHTML = Array.from({ length: 9 }, (_, index) => {
            const tile = `${suit}${index + 1}`;
            let cls = "";
            if (waitChecked) cls = waitHand.waits.includes(tile) ? (waitPicked.includes(tile) ? "right" : "missed") : (waitPicked.includes(tile) ? "wrong" : "");
            return `<button type="button" class="tile-pick ${cls}" data-wait="${tile}" aria-pressed="${waitPicked.includes(tile)}"${waitChecked ? " disabled" : ""}>${tileHtml(tile)}</button>`;
        }).join("");
        $("wait-check").disabled = waitChecked;
        $("wait-score").textContent = practice.streak ? `連續答對 ${practice.streak} 手` : "";
        if (!waitChecked) {
            $("wait-feedback").innerHTML = "";
            $("wait-detail").innerHTML = "";
        }
    }

    $("wait-picks").addEventListener("click", (event) => {
        const button = event.target.closest("[data-wait]");
        if (!button || waitChecked) return;
        const tile = button.dataset.wait;
        waitPicked = waitPicked.includes(tile) ? waitPicked.filter((item) => item !== tile) : [...waitPicked, tile];
        renderWait();
    });
    $("wait-level").addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        practice.level = Number(button.dataset.value);
        practice.streak = 0;
        savePractice();
        newWaitHand();
    });
    $("wait-next").addEventListener("click", newWaitHand);
    $("wait-check").addEventListener("click", () => {
        waitChecked = true;
        const answer = waitHand.waits;
        const correct = answer.length === waitPicked.length && answer.every((tile) => waitPicked.includes(tile));
        practice.streak = correct ? practice.streak + 1 : 0;
        renderWait();
        const names = answer.map((tile) => Core.tileName(tile)).join("、");
        $("wait-feedback").innerHTML = `<div class="status-bar ${correct ? "ok" : "no"}"><span class="status-icon">${icon(correct ? "check" : "alert")}</span><span>${correct ? `<b>答對了！</b>聽 ${names}。` : `<b>差一點</b>答案是：${names}（綠框是答案，紅框是選錯的）。`}</span></div>`;
        $("wait-detail").innerHTML = answer.map((tile) => {
            const parts = Core.decompose([...waitHand.tiles, tile]);
            const groups = [...parts.melds.map((meld) => meld.tiles), [parts.pair, parts.pair]];
            return `<div class="split-row"><b>胡 ${Core.tileName(tile)}</b><div class="tile-row">${groups.map((group) => `<span class="tile-group">${group.map((item) => tileHtml(item)).join("")}</span>`).join("")}</div></div>`;
        }).join("");
    });

    // ---------- 速查表 ----------

    // 速查表每一項前面的小牌字
    const RULE_GLYPHS = {
        dealer: "莊", streak: "連", zimo: "摸", menqing: "門", menqingZimo: "清", dudiao: "獨", pinghu: "平", quanqiuren: "求", banqiuren: "半",
        roundWind: "東", seatWind: "南", dragon: "中", xiaosanyuan: "中", dasanyuan: "中", xiaosixi: "北", dasixi: "東",
        seatFlower: "春", flowerSet: "花", wuhua: "無", qiqiangyi: "七", baxian: "八",
        pengpeng: "碰", an3: "暗", an4: "暗", an5: "暗", hunyise: "混", qingyise: "清", ziyise: "字", wuziwuhua: "無",
        gangshang: "槓", haidi: "海", hedi: "河", qianggang: "搶", tianhu: "天", dihu: "地", renhu: "人", tianting: "天", diting: "地"
    };
    const RED_GLYPHS = new Set(["dragon", "xiaosanyuan", "dasanyuan", "seatFlower", "flowerSet", "qiqiangyi", "baxian", "tianhu", "dihu", "renhu"]);
    const GROUP_ICONS = { 基本: "book", 風牌與三元牌: "wind", 花牌: "flower", 牌型: "grid", 特殊時機: "refresh" };
    let tableGroup = "";

    function glyph(id) {
        return `<span class="rule-glyph${RED_GLYPHS.has(id) ? " red" : ""}">${RULE_GLYPHS[id] || "台"}</span>`;
    }

    function renderTable() {
        const keyword = $("table-search").value.trim();
        const showCommon = $("table-show").value === "common";
        const tai = showCommon ? Core.DEFAULT_TAI : UI.profile().tai;
        $("table-groups").innerHTML = ["", ...Core.RULE_GROUPS].map((group) => `<button type="button" class="chip${group === tableGroup ? " active" : ""}" data-group="${group}">${group || "全部"}</button>`).join("");
        const rows = Core.RULE_GROUPS.filter((group) => !tableGroup || group === tableGroup).map((group) => {
            const rules = Core.RULES.filter((rule) => rule.group === group && (!keyword || `${rule.name}${rule.desc}${group}${(rule.excludes || []).join("")}`.includes(keyword)));
            if (!rules.length) return "";
            return `<tr class="group-row"><td colspan="4">${icon(GROUP_ICONS[group])}${group}</td></tr>${rules.map((rule) => {
                const value = tai[rule.id];
                const badge = value ? `<span class="tai-badge">${value}</span>` : "<span class=\"tai-badge off\">不算</span>";
                const unit = rule.unit && value ? `<small class="hint">${rule.unit}</small>` : "";
                const custom = !showCommon && value !== rule.tai ? `<span class="gold-badge">家規：常見值 <b>${rule.tai === 0 ? "不算" : `${rule.tai} 台`}</b></span>` : "";
                const excludes = rule.excludes ? rule.excludes.join("、") : "—";
                return `<tr><td><span class="rule-name">${glyph(rule.id)}${rule.name}</span></td><td>${badge}${unit}</td><td>${rule.desc}</td><td>${custom || `<span class="excludes">${excludes}</span>`}</td></tr>`;
            }).join("")}`;
        }).join("");
        $("rule-table").innerHTML = rows || "<tr><td colspan=\"4\" class=\"hint\">找不到符合的台數。</td></tr>";
        $("table-note").textContent = !showCommon && UI.isCustom() ? `目前顯示家規「${UI.profile().name}」的台數，金色標籤是常見值。` : "";
        renderCounted();
    }

    // 右側：算台數目前那一把算到、沒算到的項目
    function renderCounted() {
        const current = UI.calc && UI.calc.current();
        const result = current && current.result;
        if (!result) {
            $("counted-list").innerHTML = "<li class=\"empty\">到「算台數」選完一把，這裡會列出算到的台。</li>";
            $("counted-total").innerHTML = "";
            $("notcounted-list").innerHTML = "<li class=\"empty\">目前沒有。</li>";
            return;
        }
        $("counted-list").innerHTML = result.items.length
            ? result.items.map((item) => `<li>${glyph(item.id)}<span>${item.name}${item.dealer ? " <span class=\"dealer-badge\">莊</span>" : ""}</span><span class="red-pill">${item.tai} 台</span></li>`).join("")
            : "<li class=\"empty\">目前 0 台（照樣可以胡，只拿底）。</li>";
        const split = result.dealerTotal !== result.baseTotal;
        $("counted-total").innerHTML = `<span>台數總計${split ? `<small class="hint">（莊家付 ${result.dealerTotal} 台）</small>` : ""}</span><b>${result.baseTotal} 台</b>`;
        $("notcounted-list").innerHTML = result.skipped.length
            ? result.skipped.map((item) => `<li>${glyph(item.id)}<b>${item.name}</b><small>${item.reason}，不另計。</small></li>`).join("")
            : "<li class=\"empty\">這一把沒有被合併的台。</li>";
    }

    $("table-search").addEventListener("input", renderTable);
    $("table-show").addEventListener("change", renderTable);
    $("table-groups").addEventListener("click", (event) => {
        const button = event.target.closest("[data-group]");
        if (!button) return;
        tableGroup = button.dataset.group;
        renderTable();
    });
    $("table-rules").addEventListener("click", () => UI.openRules());
    UI.on("settings", renderTable);

    // ---------- 開始 ----------

    UI.hydrate();
    renderLesson();
    renderQuestion();
    showPracticeMode();
    newWaitHand();
    renderTable();
    showTab();
})();
