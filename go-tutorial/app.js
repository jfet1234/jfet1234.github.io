/* 圍棋入門教學：課程導覽、棋盤呈現、示範／練習／畢業對局三種模式、本機進度與教學對手。 */
(() => {
    "use strict";

    const Core = window.GoTutorialCore;
    const Lessons = window.GoTutorialLessons;
    const { B, W, LESSONS } = Lessons;
    const STORAGE_KEY = "go_tutorial_progress_v1";
    const LAST = LESSONS.length - 1;
    const SVG = "http://www.w3.org/2000/svg";
    const $ = (id) => document.getElementById(id);
    const el = {
        progressCount: $("progress-count"),
        seal: $("seal"),
        sealCount: $("seal-count"),
        lessonList: $("lesson-list"),
        mobileLesson: $("mobile-lesson"),
        lessonSelect: $("lesson-select"),
        progressBar: $("progress-bar"),
        lessonNumber: $("lesson-number"),
        lessonTitle: $("lesson-title"),
        lessonCopy: $("lesson-copy"),
        board: $("board"),
        tabs: [...document.querySelectorAll("[data-mode]")],
        demoPanel: $("demo-panel"),
        demoStep: $("demo-step"),
        demoCopy: $("demo-copy"),
        demoNote: $("demo-note"),
        demoPrev: $("demo-prev"),
        demoNext: $("demo-next"),
        practicePanel: $("practice-panel"),
        practiceStep: $("practice-step"),
        practiceCopy: $("practice-copy"),
        feedback: $("feedback"),
        redo: $("redo"),
        practiceNext: $("practice-next"),
        gamePanel: $("game-panel"),
        gamePhase: $("game-phase"),
        gameStatus: $("game-status"),
        gameMoves: $("game-moves"),
        gameCaptures: $("game-captures"),
        gameResult: $("game-result"),
        gamePass: $("game-pass"),
        gameScore: $("game-score"),
        gameReset: $("game-reset"),
        gameNote: $("game-note"),
        gradSeal: $("grad-seal"),
        lessonPrev: $("lesson-prev"),
        lessonNext: $("lesson-next")
    };

    let saved = load();
    let lessonIndex = Math.min(Math.max(saved.lesson || 0, 0), LAST);
    let mode = "demo";
    let demoIndex = 0;
    let practiceIndex = 0;
    let practiceState = null;
    let practiceLocked = false;
    let practiceGhosts = [];
    let koTried = false;
    let game = null;
    let gameView = null;

    function load() {
        try {
            const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return {
                lesson: Number.isInteger(value?.lesson) ? value.lesson : 0,
                completed: Array.isArray(value?.completed) ? value.completed.filter((item) => Number.isInteger(item)) : []
            };
        } catch (error) {
            return { lesson: 0, completed: [] };
        }
    }

    function save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
        } catch (error) {
            // 無痕模式仍可照常使用。
        }
    }

    function samePoint(a, b) {
        return a[0] === b[0] && a[1] === b[1];
    }

    function hasPoint(list, row, col) {
        return (list || []).some((item) => item[0] === row && item[1] === col);
    }

    function starPoints(size) {
        return size === 9 ? [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]] : [];
    }

    function createPracticeState(item) {
        return {
            board: Core.copyBoard(item.board),
            toPlay: item.turn || B,
            ko: item.ko || null,
            passes: 0,
            moveNumber: 0
        };
    }

    // 線與星位用 SVG 畫，最外圈的線就是棋盤邊界；交叉點用絕對定位放在線的交會處。
    function renderBoard(value, options = {}) {
        const size = value.length;
        const edge = 5.8;
        const span = 100 - edge * 2;
        const at = (index) => edge + index / (size - 1) * span;
        const lines = document.createElementNS(SVG, "svg");
        lines.setAttribute("class", "board-lines");
        lines.setAttribute("viewBox", "0 0 100 100");
        lines.setAttribute("aria-hidden", "true");
        for (let index = 0; index < size; index += 1) {
            const horizontal = document.createElementNS(SVG, "line");
            horizontal.setAttribute("x1", edge);
            horizontal.setAttribute("x2", 100 - edge);
            horizontal.setAttribute("y1", at(index));
            horizontal.setAttribute("y2", at(index));
            const vertical = document.createElementNS(SVG, "line");
            vertical.setAttribute("y1", edge);
            vertical.setAttribute("y2", 100 - edge);
            vertical.setAttribute("x1", at(index));
            vertical.setAttribute("x2", at(index));
            lines.append(horizontal, vertical);
        }
        starPoints(size).forEach(([row, col]) => {
            const star = document.createElementNS(SVG, "circle");
            star.setAttribute("cx", at(col));
            star.setAttribute("cy", at(row));
            star.setAttribute("r", 0.75);
            lines.append(star);
        });

        const points = document.createElement("div");
        points.className = "board-points";
        points.style.setProperty("--step", `${span / (size - 1)}%`);
        for (let row = 0; row < size; row += 1) {
            for (let col = 0; col < size; col += 1) {
                const point = document.createElement(options.click ? "button" : "span");
                point.className = "point";
                point.style.left = `${at(col)}%`;
                point.style.top = `${at(row)}%`;
                if (options.click) {
                    point.type = "button";
                    point.setAttribute("aria-label", `第 ${row + 1} 橫、第 ${col + 1} 直`);
                    point.addEventListener("click", () => options.click(row, col));
                }
                const stone = value[row][col];
                if (stone) {
                    point.dataset.stone = stone === B ? "black" : "white";
                    point.append(Object.assign(document.createElement("i"), { className: "stone" }));
                } else if (hasPoint(options.ghosts, row, col)) {
                    point.append(Object.assign(document.createElement("i"), { className: "ghost" }));
                }
                if (hasPoint(options.territoryBlack, row, col)) {
                    point.dataset.territory = "black";
                } else if (hasPoint(options.territoryWhite, row, col)) {
                    point.dataset.territory = "white";
                }
                if (hasPoint(options.liberties, row, col)) {
                    point.classList.add("liberty");
                }
                if (hasPoint(options.marks, row, col)) {
                    point.classList.add("marked");
                }
                if (hasPoint(options.wrong, row, col)) {
                    point.classList.add("wrong");
                }
                if (options.last && samePoint(options.last, [row, col])) {
                    point.classList.add("last");
                }
                points.append(point);
            }
        }
        el.board.classList.toggle("is-clickable", Boolean(options.click));
        el.board.replaceChildren(lines, points);
    }

    function markComplete() {
        if (!saved.completed.includes(lessonIndex)) {
            saved.completed.push(lessonIndex);
            save();
        }
    }

    function renderCourse() {
        const done = saved.completed.length;
        el.progressCount.textContent = `${done} / ${LESSONS.length}`;
        el.seal.hidden = done === 0;
        el.sealCount.textContent = String(done);
        el.lessonList.replaceChildren(...LESSONS.map((lesson, index) => {
            const item = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "lesson-link";
            if (saved.completed.includes(index)) {
                button.dataset.done = "true";
            }
            if (index === lessonIndex) {
                button.setAttribute("aria-current", "step");
            }
            const node = document.createElement("span");
            node.className = "node";
            node.textContent = saved.completed.includes(index) && index !== lessonIndex ? "✓" : String(index + 1);
            node.setAttribute("aria-hidden", "true");
            const name = document.createElement("span");
            name.textContent = lesson.title;
            button.append(node, name);
            button.setAttribute("aria-label", `第 ${index + 1} 課：${lesson.title}${saved.completed.includes(index) ? "（已完成）" : ""}`);
            button.addEventListener("click", () => selectLesson(index));
            item.append(button);
            return item;
        }));
        el.lessonSelect.replaceChildren(...LESSONS.map((lesson, index) => {
            const option = new Option(`${index + 1}. ${lesson.title}${saved.completed.includes(index) ? " ✓" : ""}`, String(index));
            option.selected = index === lessonIndex;
            return option;
        }));
        el.mobileLesson.textContent = `第 ${lessonIndex + 1} 課／${LESSONS.length}`;
        el.progressBar.style.width = `${(lessonIndex + 1) / LESSONS.length * 100}%`;
    }

    function setMode(next) {
        mode = next;
        el.tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.mode === mode)));
        el.demoPanel.hidden = mode !== "demo";
        el.practicePanel.hidden = mode !== "practice";
        el.gamePanel.hidden = mode !== "game";
        if (mode === "demo") {
            renderDemo();
        } else if (mode === "practice") {
            renderPractice();
        } else {
            renderGame();
        }
    }

    // ── 示範 ──

    function demoNote(demo, ghosts) {
        const notes = [];
        if (demo.liberties?.length) {
            notes.push("綠點就是「氣」：和棋子相鄰、還沒有棋子的交叉點。");
        }
        if (demo.marks?.length) {
            notes.push("紅圈是這一步要注意的位置。");
        }
        if (ghosts.length) {
            notes.push("淡色圓點是剛被提走的棋子原本的位置。");
        }
        return notes.join("");
    }

    function renderDemo() {
        const lesson = LESSONS[lessonIndex];
        const demo = lesson.demo[demoIndex];
        const move = demo.engineMove;
        const ghosts = move ? Core.playMove(move.start, move.row, move.col).captured || [] : [];
        el.demoStep.textContent = `示範步驟 ${demoIndex + 1} / ${lesson.demo.length}`;
        el.demoCopy.textContent = demo.text;
        el.demoNote.textContent = demoNote(demo, ghosts);
        el.demoNote.hidden = !el.demoNote.textContent;
        el.demoPrev.disabled = demoIndex === 0;
        el.demoNext.textContent = demoIndex === lesson.demo.length - 1 ? "開始練習 →" : "下一步 →";
        renderBoard(demo.board, {
            marks: demo.marks,
            liberties: demo.liberties,
            ghosts,
            last: move ? [move.row, move.col] : null
        });
    }

    // ── 練習 ──

    function currentPractice() {
        return LESSONS[lessonIndex].practice[practiceIndex];
    }

    function resetPractice() {
        practiceIndex = 0;
        startQuestion();
        feedback("點棋盤上的交叉點作答。", "hint");
    }

    function startQuestion() {
        practiceLocked = false;
        practiceGhosts = [];
        koTried = false;
        practiceState = createPracticeState(currentPractice());
        el.practiceNext.hidden = true;
    }

    function renderPractice(wrong = []) {
        const item = currentPractice();
        const total = LESSONS[lessonIndex].practice.length;
        el.practiceStep.textContent = `動手練習　第 ${practiceIndex + 1} 題／${total}`;
        el.practiceCopy.textContent = item.text.replace(/^第\s*\d+\s*題／\d+：/, "");
        renderBoard(practiceState.board, {
            marks: item.marks,
            ghosts: practiceGhosts,
            wrong,
            click: practiceLocked ? null : practiceClick
        });
    }

    function feedback(message, type) {
        el.feedback.className = `feedback ${type}`;
        el.feedback.textContent = message;
    }

    function illegalMessage(result) {
        const words = {
            occupied: "這裡已經有棋子了，請找空的交叉點。",
            suicide: "這裡是禁著點：下完自己的棋沒有氣，也沒有提到對方。",
            ko: "這是打劫，不能立刻提回；要先在別處下一手。"
        };
        return words[result.reason] || "這手不能下，換個位置想想。";
    }

    function nextPractice() {
        practiceIndex += 1;
        if (practiceIndex >= LESSONS[lessonIndex].practice.length) {
            markComplete();
            practiceIndex = LESSONS[lessonIndex].practice.length - 1;
            practiceLocked = true;
            feedback("本課全部答對！可以重新練習，或繼續下一課。", "good");
            el.practiceNext.textContent = lessonIndex === LAST ? "開始畢業對局 →" : "下一課 →";
            el.practiceNext.hidden = false;
            renderCourse();
            renderPractice();
            renderFooter();
            return;
        }
        startQuestion();
        feedback("答對了！這是下一題。", "good");
        renderPractice();
    }

    function answerCorrect(result, message) {
        practiceState = result.state;
        practiceGhosts = result.captured || [];
        practiceLocked = true;
        renderPractice();
        const took = practiceGhosts.length ? `提走 ${practiceGhosts.length} 顆棋，淡色圓點是被提走的位置。` : "看一下落子後的棋形。";
        feedback(message || `答對了！${took}`, "good");
        window.setTimeout(() => {
            if (mode === "practice" && practiceLocked) {
                nextPractice();
            }
        }, 1400);
    }

    function wrongAnswer(message, row, col) {
        feedback(message, "bad");
        renderPractice([[row, col]]);
    }

    function handleKoPractice(item, row, col) {
        const target = [row, col];
        const result = Core.playMove(practiceState, row, col);
        if (samePoint(target, item.recapture)) {
            if (!result.legal && result.reason === "ko") {
                koTried = true;
                wrongAnswer("這是打劫，不能立刻提回。先在別處下一手，找劫材。", row, col);
                return;
            }
            wrongAnswer("這一點現在不應該能落子；請按「重新練習」。", row, col);
            return;
        }
        if (!result.legal) {
            wrongAnswer(illegalMessage(result), row, col);
            return;
        }
        if (!item.koThreatAnswers.some((answer) => samePoint(answer, target))) {
            wrongAnswer("這手可以下，但這題請在右下方的空點下一手當劫材。", row, col);
            return;
        }
        if (!koTried) {
            wrongAnswer("先點紅圈試著提回，親眼看規則擋住這手。", row, col);
            return;
        }
        const reply = Core.playMove(result.state, item.whiteReply[0], item.whiteReply[1]);
        if (!reply.legal) {
            throw new Error("打劫練習的白棋應手必須合法。");
        }
        answerCorrect(reply, "黑棋先找劫材，白棋在別處應了一手、沒有補劫。下一題就可以回去提回了。");
    }

    function practiceClick(row, col) {
        if (practiceLocked) {
            return;
        }
        const item = currentPractice();
        if (item.kind === "ko") {
            handleKoPractice(item, row, col);
            return;
        }
        const target = [row, col];
        if (item.ownEyes?.some((eye) => samePoint(eye, target))) {
            wrongAnswer("這會填掉自己的眼；先把另一邊的缺口圍起來。", row, col);
            return;
        }
        const result = Core.playMove(practiceState, row, col);
        if (!result.legal) {
            wrongAnswer(illegalMessage(result), row, col);
            return;
        }
        if (item.answers.some((answer) => samePoint(answer, target))) {
            answerCorrect(result);
            return;
        }
        wrongAnswer(`再想想：${(item.wrong || "這手可以下，但不是這題要找的位置。").replace(/^再想想：/, "")}`, row, col);
    }

    // ── 畢業對局 ──

    function newGame() {
        game = Core.createGame(9);
        gameView = { last: null, captures: { [B]: 0, [W]: 0 }, score: null, thinking: false };
    }

    function renderGame() {
        const ended = Boolean(gameView.score);
        el.gameMoves.textContent = `第 ${game.moveNumber} 手`;
        el.gameCaptures.textContent = `黑 ${gameView.captures[B]}　白 ${gameView.captures[W]}`;
        el.gamePass.disabled = ended || game.toPlay !== B || gameView.thinking;
        el.gameScore.disabled = ended || game.moveNumber < 2 || gameView.thinking;
        el.gameResult.hidden = !ended;
        el.gradSeal.hidden = !ended;
        el.gameNote.hidden = ended;
        if (ended) {
            const score = gameView.score;
            const difference = score.blackTotal - score.whiteTotal;
            el.gamePhase.textContent = "結算完成";
            el.gameStatus.textContent = difference === 0 ? "平手" : difference > 0 ? `黑棋勝 ${difference}` : `白棋勝 ${-difference}`;
            el.gameResult.textContent = `黑棋 ${score.blackStones} 子＋${score.blackTerritory} 目地＝${score.blackTotal}；白棋 ${score.whiteStones} 子＋${score.whiteTerritory} 目地＝${score.whiteTotal}。淡色塊是雙方圍到的地。（教學用簡化數子法，沒有貼目，盤上的棋一律當活棋算。）`;
        } else {
            el.gamePhase.textContent = "對局進行中";
            el.gameStatus.textContent = gameView.thinking ? "小電腦正在想……" : game.passes === 1 && gameView.last === "pass" ? "小電腦停一手。輪到你（黑棋）" : "輪到你（黑棋）";
        }
        renderBoard(game.board, {
            click: ended || gameView.thinking || game.toPlay !== B ? null : gameClick,
            marks: game.ko && !ended ? [[game.ko.row, game.ko.col]] : [],
            last: Array.isArray(gameView.last) ? gameView.last : null,
            territoryBlack: ended ? gameView.score.blackPoints : [],
            territoryWhite: ended ? gameView.score.whitePoints : []
        });
    }

    function finishGame() {
        gameView.score = Core.scoreArea(game.board);
        markComplete();
        renderCourse();
        renderGame();
    }

    function gameClick(row, col) {
        const result = Core.playMove(game, row, col);
        if (!result.legal) {
            el.gameStatus.textContent = illegalMessage(result);
            return;
        }
        game = result.state;
        gameView.captures[B] += result.captured.length;
        gameView.last = [row, col];
        gameView.thinking = true;
        renderGame();
        window.setTimeout(computerMove, 450);
    }

    function computerMove() {
        gameView.thinking = false;
        if (game.toPlay !== W || gameView.score) {
            return;
        }
        const move = Core.chooseBeginnerMove(game);
        if (move) {
            const result = Core.playMove(game, move.row, move.col);
            game = result.state;
            gameView.captures[W] += result.captured.length;
            gameView.last = [move.row, move.col];
        } else {
            game = Core.pass(game);
            gameView.last = "pass";
        }
        if (game.passes >= 2) {
            finishGame();
            return;
        }
        if (mode === "game") {
            renderGame();
        }
    }

    // ── 課程切換 ──

    function renderFooter() {
        const prev = LESSONS[lessonIndex - 1];
        const next = LESSONS[lessonIndex + 1];
        el.lessonPrev.textContent = prev ? `← 上一課：${prev.title}` : "";
        el.lessonPrev.hidden = !prev;
        el.lessonNext.textContent = next ? `下一課：${next.title} →` : "";
        el.lessonNext.hidden = !next;
    }

    function renderLesson() {
        const lesson = LESSONS[lessonIndex];
        saved.lesson = lessonIndex;
        save();
        el.lessonNumber.textContent = `第 ${lessonIndex + 1} 課`;
        el.lessonTitle.textContent = lesson.title;
        el.lessonCopy.textContent = lesson.copy;
        el.tabs.find((tab) => tab.dataset.mode === "game").hidden = lessonIndex !== LAST;
        demoIndex = 0;
        resetPractice();
        renderCourse();
        renderFooter();
        setMode("demo");
    }

    function selectLesson(index) {
        lessonIndex = Math.min(Math.max(index, 0), LAST);
        renderLesson();
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    el.tabs.forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));
    el.demoPrev.addEventListener("click", () => {
        demoIndex = Math.max(0, demoIndex - 1);
        renderDemo();
    });
    el.demoNext.addEventListener("click", () => {
        if (demoIndex < LESSONS[lessonIndex].demo.length - 1) {
            demoIndex += 1;
            renderDemo();
        } else {
            setMode("practice");
        }
    });
    el.redo.addEventListener("click", () => {
        resetPractice();
        renderPractice();
    });
    el.practiceNext.addEventListener("click", () => {
        if (lessonIndex === LAST) {
            setMode("game");
        } else {
            selectLesson(lessonIndex + 1);
        }
    });
    el.lessonSelect.addEventListener("change", () => selectLesson(Number(el.lessonSelect.value)));
    el.lessonPrev.addEventListener("click", () => selectLesson(lessonIndex - 1));
    el.lessonNext.addEventListener("click", () => selectLesson(lessonIndex + 1));
    el.gamePass.addEventListener("click", () => {
        game = Core.pass(game);
        gameView.last = "pass";
        gameView.thinking = true;
        renderGame();
        window.setTimeout(computerMove, 450);
    });
    el.gameScore.addEventListener("click", finishGame);
    el.gameReset.addEventListener("click", () => {
        newGame();
        renderGame();
    });

    newGame();
    renderLesson();
})();
