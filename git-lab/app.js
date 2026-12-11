"use strict";

// Git 指令教室：課程、終端機、四區圖解與提交圖。Git 的行為全部在 core.js。
(function () {
    const Core = window.GitLabCore;
    const STORE_KEY = "git_lab_v1";
    const MAX_SAVED = 300;
    const MAX_LOG = 400;
    const FREE = "free";
    const FREE_CHIPS = ["git status", "git add .", "git commit -m \"更新\"", "git log --oneline", "touch 新檔.txt", "edit README.md", "git switch -c feature", "git merge feature", "teammate", "help"];
    const KIND_LABEL = {
        untracked: "未追蹤",
        modified: "已修改",
        conflict: "衝突",
        deleted: "已刪除",
        new: "新增",
        same: ""
    };
    const STAGE_LABEL = { new: "新增", modified: "修改", deleted: "刪除", same: "" };

    const $ = (selector) => document.querySelector(selector);
    const els = {
        tabs: $("#lesson-tabs"),
        stepCount: $("#step-count"),
        progress: $("#progress-bar"),
        stepTitle: $("#step-title"),
        stepSay: $("#step-say"),
        stepAction: $("#step-action"),
        stepCmd: $("#step-cmd"),
        done: $("#lesson-done"),
        doneLearned: $("#done-learned"),
        nextLesson: $("#next-lesson"),
        freeChips: $("#free-chips"),
        reset: $("#reset-button"),
        terminal: $("#terminal"),
        form: $("#command-form"),
        input: $("#command-input"),
        prompt: $("#prompt"),
        explain: $("#explain"),
        graph: $("#graph")
    };

    const app = {
        lesson: FREE,
        sim: Core.createState(),
        cmds: [],
        step: 0,
        done: new Set(),
        history: [],
        historyIndex: 0,
        drawn: new Set()
    };

    // ---------- 保存 ----------

    function load() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
            if (saved && typeof saved === "object") {
                return {
                    lesson: typeof saved.lesson === "string" ? saved.lesson : null,
                    cmds: Array.isArray(saved.cmds) ? saved.cmds.filter((line) => typeof line === "string").slice(0, MAX_SAVED) : [],
                    done: Array.isArray(saved.done) ? saved.done.filter((id) => Core.lessonById(id)) : []
                };
            }
        } catch (error) {
            // 讀不到就從頭開始。
        }
        return { lesson: null, cmds: [], done: [] };
    }

    function save() {
        try {
            const cmds = app.cmds.length <= MAX_SAVED ? app.cmds : [];
            localStorage.setItem(STORE_KEY, JSON.stringify({ lesson: app.lesson, cmds, done: [...app.done] }));
        } catch (error) {
            // 無痕模式等情況存不了，不影響操作。
        }
    }

    // ---------- 課程 ----------

    const currentLesson = () => (app.lesson === FREE ? null : Core.lessonById(app.lesson));

    function startLesson(id, replay = []) {
        const lesson = Core.lessonById(id);
        app.lesson = lesson ? lesson.id : FREE;
        app.sim = lesson ? Core.lessonState(lesson) : Core.createState();
        app.cmds = [];
        app.step = 0;
        app.drawn = new Set();
        els.terminal.textContent = "";
        if (lesson) {
            const index = Core.LESSONS.indexOf(lesson) + 1;
            logLine(`# 第 ${index} 課：${lesson.title}——${lesson.summary}`, "comment");
            if (lesson.setup.length) {
                const setup = lesson.setup.filter((line) => !line.startsWith("@"));
                logLine(`# 已經幫你做好：${setup.join("；")}`, "comment");
            }
        } else {
            logLine("# 自由練習：想打什麼就打什麼，打 help 看可以用的指令。", "comment");
        }
        replay.forEach((line) => runCommand(line, true));
        setExplain(replay.length ? "已接續上次的進度。" : lesson ? "照著左邊的步驟，在下面輸入指令。" : "從 git init 開始，或任意練習。");
        render();
        save();
    }

    function stepNow() {
        const lesson = currentLesson();
        return lesson && app.step < lesson.steps.length ? lesson.steps[app.step] : null;
    }

    // ---------- 終端機 ----------

    function logLine(text, kind = "out") {
        const line = document.createElement("div");
        line.className = `line line-${kind}`;
        line.textContent = text;
        els.terminal.append(line);
        while (els.terminal.childElementCount > MAX_LOG) {
            els.terminal.firstElementChild.remove();
        }
    }

    function logCommand(promptText, command) {
        const line = document.createElement("div");
        line.className = "line line-cmd";
        const promptSpan = document.createElement("span");
        promptSpan.className = "line-prompt";
        promptSpan.textContent = `${promptText} `;
        line.append(promptSpan, command);
        els.terminal.append(line);
    }

    function setExplain(text) {
        els.explain.textContent = text;
    }

    function runCommand(line, replaying) {
        const command = line.trim();
        if (!command) {
            return;
        }
        const step = stepNow();
        logCommand(Core.prompt(app.sim), command);
        const { state, result } = Core.execute(app.sim, command);
        app.sim = state;
        app.cmds.push(command);
        if (result.clear) {
            els.terminal.textContent = "";
        }
        result.lines.forEach((text) => logLine(text, result.ok ? "out" : "err"));
        let explain = result.explain;
        if (step) {
            if (Core.stepMatches(step, command, result)) {
                app.step += 1;
                const lesson = currentLesson();
                if (app.step >= lesson.steps.length && !app.done.has(lesson.id)) {
                    app.done.add(lesson.id);
                }
            } else if (!result.clear) {
                explain += `（這一步要打的是 ${step.cmd}${step.fail ? "，而且它應該會失敗" : ""}。打錯沒關係，畫面亂掉就按「重來這一課」。）`;
            }
        }
        if (!replaying) {
            setExplain(explain);
            render();
            animate(result);
            save();
        }
    }

    // ---------- 畫面 ----------

    function render() {
        renderTabs();
        renderStep();
        const view = Core.view(app.sim);
        renderZones(view);
        renderGraph();
        els.prompt.textContent = view.prompt;
        els.terminal.scrollTop = els.terminal.scrollHeight;
    }

    function renderTabs() {
        els.tabs.textContent = "";
        const items = [...Core.LESSONS.map((lesson, index) => ({ id: lesson.id, label: `${index + 1} ${lesson.title}` })), { id: FREE, label: "自由練習" }];
        for (const item of items) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "lesson-tab";
            button.setAttribute("role", "tab");
            button.dataset.lesson = item.id;
            button.setAttribute("aria-selected", String(item.id === app.lesson));
            button.textContent = item.label;
            if (app.done.has(item.id)) {
                const mark = document.createElement("span");
                mark.className = "tab-done";
                mark.textContent = "✓";
                mark.setAttribute("aria-label", "已完成");
                button.append(mark);
            }
            els.tabs.append(button);
        }
    }

    function renderStep() {
        const lesson = currentLesson();
        els.freeChips.hidden = Boolean(lesson);
        els.reset.textContent = lesson ? "重來這一課" : "清空重來";
        if (!lesson) {
            els.stepCount.textContent = "自由練習";
            els.progress.style.width = "0";
            els.stepTitle.textContent = "隨你練習";
            els.stepSay.textContent = "沒有指定步驟，想試什麼就打什麼。下面是常用指令，點一下會貼到終端機。teammate 可以模擬同事推送（要先設好遠端並 push 過）。";
            els.stepAction.hidden = true;
            els.done.hidden = true;
            return;
        }
        const total = lesson.steps.length;
        const finished = app.step >= total;
        els.stepCount.textContent = finished ? `完成 ${total}／${total} 步` : `第 ${app.step + 1}／${total} 步`;
        els.progress.style.width = `${(Math.min(app.step, total) / total) * 100}%`;
        els.stepTitle.textContent = lesson.title;
        els.stepAction.hidden = finished;
        els.done.hidden = !finished;
        if (finished) {
            els.stepSay.textContent = lesson.summary;
            els.doneLearned.textContent = `學會了：${lesson.learned.join("、")}`;
            const index = Core.LESSONS.indexOf(lesson);
            els.nextLesson.textContent = index < Core.LESSONS.length - 1 ? `下一課：${Core.LESSONS[index + 1].title}` : "去自由練習";
            return;
        }
        const step = lesson.steps[app.step];
        els.stepSay.textContent = step.say;
        els.stepCmd.textContent = step.cmd;
    }

    function fileItem(name, ver, kind, label) {
        const item = document.createElement("li");
        item.className = `file is-${kind}`;
        const title = document.createElement("span");
        title.className = "file-name";
        title.textContent = name;
        const version = document.createElement("span");
        version.className = "file-ver";
        version.textContent = ver;
        item.append(title, version);
        if (label) {
            const badge = document.createElement("span");
            badge.className = "file-badge";
            badge.textContent = label;
            item.append(badge);
        }
        item.title = `${name}：${ver}${label ? `（${label}）` : ""}`;
        return item;
    }

    function fillList(name, items, empty) {
        const list = document.querySelector(`[data-list="${name}"]`);
        list.textContent = "";
        if (!items.length && empty) {
            const item = document.createElement("li");
            item.className = "file-empty";
            item.textContent = empty;
            list.append(item);
        }
        items.forEach((item) => list.append(item));
    }

    function setNote(name, text, tone = "") {
        const note = document.querySelector(`[data-note="${name}"]`);
        note.textContent = text;
        note.className = `zone-note${tone ? ` is-${tone}` : ""}`;
        note.hidden = !text;
    }

    function setHead(name, parts) {
        const head = document.querySelector(`[data-head="${name}"]`);
        head.textContent = "";
        parts.forEach(([text, cls]) => {
            const span = document.createElement("span");
            span.className = cls;
            span.textContent = text;
            head.append(span);
        });
        head.hidden = !parts.length;
    }

    function renderZones(view) {
        document.querySelectorAll(".zone").forEach((zone) => zone.classList.toggle("is-off", !view.initialized && zone.dataset.zone !== "work" && zone.dataset.zone !== "remote"));

        fillList("work", view.work.map((file) => fileItem(file.name, file.ver === Core.CONFLICT ? "<<<>>>" : file.ver, file.kind, KIND_LABEL[file.kind])), "（空的資料夾）");
        if (!view.initialized) {
            setNote("work", "還不是 Git 儲存庫：Git 還沒在看這個資料夾。");
        } else if (view.work.some((file) => file.kind === "conflict")) {
            setNote("work", "衝突檔案要用 edit 修好再 git add。", "danger");
        } else if (view.work.some((file) => file.kind !== "clean")) {
            setNote("work", "有變更還沒放進暫存區。");
        } else {
            setNote("work", view.work.length ? "和暫存區一致。" : "");
        }

        if (!view.stage) {
            fillList("stage", [], "（git init 後才有）");
            setNote("stage", "");
        } else {
            const changes = view.stage.filter((file) => file.kind !== "same").length;
            fillList("stage", view.stage.map((file) => fileItem(file.name, file.ver, `stage-${file.kind}`, STAGE_LABEL[file.kind])), "（空的）");
            setNote("stage", changes ? `${changes} 個變更等著 git commit。` : view.stage.length ? "和最新提交一樣，沒有要提交的變更。" : "");
        }

        if (!view.local) {
            setHead("local", []);
            fillList("local", [], "（git init 或 git clone 後才有）");
            setNote("local", "");
        } else {
            const local = view.local;
            const parts = [[`HEAD → ${local.branch}`, "pill pill-head"]];
            if (local.commit) {
                parts.push([`${local.commit.id} ${local.commit.msg}`, "head-commit"]);
                parts.push([`共 ${local.count} 個提交`, "head-meta"]);
            } else {
                parts.push(["還沒有提交", "head-meta"]);
            }
            setHead("local", parts);
            fillList("local", local.files.map((file) => fileItem(file.name, file.ver, "plain", "")), local.commit ? "" : "（第一次 commit 後才有內容）");
            if (local.merge) {
                setNote("local", local.merge.conflicts.length ? `合併 ${local.merge.name} 中：${local.merge.conflicts.join("、")} 有衝突。` : `合併 ${local.merge.name} 中：衝突都解決了，git commit 完成合併。`, "danger");
            } else if (local.upstream && (local.ahead || local.behind)) {
                const text = [local.ahead ? `領先 ${local.upstream} ${local.ahead} 個提交（可以 push）` : "", local.behind ? `落後 ${local.behind} 個（要 pull）` : ""].filter(Boolean).join("，");
                setNote("local", text, "warn");
            } else if (local.upstream) {
                setNote("local", `和 ${local.upstream} 同步。`);
            } else {
                setNote("local", "");
            }
        }

        if (!view.remote) {
            setHead("remote", []);
            fillList("remote", [], "");
            setNote("remote", "還沒有遠端。用 git remote add origin 網址 設定。");
        } else {
            const remote = view.remote;
            const parts = [[remote.url, "head-url"]];
            remote.branches.forEach((branch) => parts.push([`${branch.name} → ${branch.id}`, "pill pill-remote"]));
            setHead("remote", parts);
            fillList("remote", remote.files.map((file) => fileItem(file.name, file.ver, "plain", "")), remote.branches.length ? "" : "（空的，等你 git push）");
            if (!remote.connected) {
                setNote("remote", "GitHub 上已經有這個專案，用 git clone 下載。");
            } else if (remote.unfetched) {
                setNote("remote", `有 ${remote.unfetched} 個提交你的電腦還不知道（git fetch／pull）。`, "warn");
            } else {
                setNote("remote", "");
            }
        }
    }

    // ---------- 提交圖 ----------

    const SVG_NS = "http://www.w3.org/2000/svg";
    const STEP_X = 76;
    const GUTTER = 72;
    const TAG_H = 18;

    function svg(tag, attrs, parent) {
        const node = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
        if (parent) {
            parent.append(node);
        }
        return node;
    }

    const textWidth = (text, size) => [...text].reduce((total, ch) => total + (ch.charCodeAt(0) > 255 ? size : size * 0.62), 0);

    function shorten(text, max) {
        const chars = [...text];
        return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
    }

    function renderGraph() {
        const data = Core.graph(app.sim);
        els.graph.textContent = "";
        if (!data.nodes.length) {
            const empty = document.createElement("p");
            empty.className = "graph-empty";
            empty.textContent = app.sim.repo ? "還沒有提交。第一次 git commit 之後，這裡會出現第一個點。" : "還不是 Git 儲存庫，沒有提交歷史。";
            els.graph.append(empty);
            app.drawn = new Set();
            return;
        }
        const tagRows = data.lanes.map((_, lane) => Math.max(0, ...data.nodes.filter((node) => node.lane === lane).map((node) => node.refs.length)));
        const laneY = [];
        let cursor = 8;
        tagRows.forEach((rows) => {
            cursor += rows * (TAG_H + 3) + 16;
            laneY.push(cursor);
            cursor += 40;
        });
        // 每個提交上方的標籤寬度不同，相鄰兩個提交至少隔開半個標籤寬，標籤才不會疊在一起。
        const refText = (ref) => (ref.kind === "head" ? `HEAD → ${ref.label}` : ref.label);
        const tagWidth = data.nodes.map((node) => Math.max(0, ...node.refs.map((ref) => textWidth(refText(ref), 11) + 12)));
        const xs = [];
        data.nodes.forEach((node, index) => {
            xs.push(index ? xs[index - 1] + Math.max(STEP_X, (tagWidth[index - 1] + tagWidth[index]) / 2 + 8) : GUTTER + Math.max(16, tagWidth[0] / 2));
        });
        const width = xs[xs.length - 1] + Math.max(40, tagWidth[tagWidth.length - 1] / 2 + 10);
        const root = svg("svg", { width, height: cursor, viewBox: `0 0 ${width} ${cursor}`, role: "img", "aria-label": `提交圖：${data.nodes.length} 個提交` });
        const at = new Map(data.nodes.map((node, index) => [node.id, { x: xs[index], y: laneY[node.lane], node }]));

        data.lanes.forEach((name, lane) => {
            const label = svg("text", { x: 6, y: laneY[lane] + 4, class: "lane-name" }, root);
            label.textContent = shorten(name, 9);
        });

        const edges = svg("g", { class: "edges" }, root);
        data.edges.forEach((edge) => {
            const from = at.get(edge.from);
            const to = at.get(edge.to);
            const secondParent = to.node.parents[0] !== edge.from;
            const lane = secondParent ? from.node.lane : to.node.lane;
            const d = from.y === to.y
                ? `M${from.x},${from.y} L${to.x},${to.y}`
                : `M${from.x},${from.y} C${from.x + STEP_X * 0.6},${from.y} ${to.x - STEP_X * 0.6},${to.y} ${to.x},${to.y}`;
            svg("path", { d, class: `edge lane-c${lane % 4}` }, edges);
        });

        const drawn = new Set();
        data.nodes.forEach((node) => {
            const { x, y } = at.get(node.id);
            const group = svg("g", { class: `commit${app.drawn.size && !app.drawn.has(node.id) ? " is-new" : ""}`, transform: `translate(${x},${y})` }, root);
            const title = svg("title", {}, group);
            title.textContent = `${node.id}「${node.msg}」（${node.author}${node.parents.length > 1 ? "，合併提交" : ""}）`;
            svg("circle", { r: node.parents.length > 1 ? 10 : 8, class: `dot lane-c${node.lane % 4}${node.author !== "你" ? " is-other" : ""}` }, group);
            const id = svg("text", { y: 23, class: "commit-id" }, group);
            id.textContent = node.id;
            const msg = svg("text", { y: 37, class: "commit-msg" }, group);
            msg.textContent = shorten(node.msg, 6);
            node.refs.forEach((ref, index) => {
                const text = refText(ref);
                const w = textWidth(text, 11) + 12;
                const top = -14 - (index + 1) * (TAG_H + 3) + 3;
                const left = -w / 2;
                const tag = svg("g", { class: `ref ref-${ref.kind}` }, group);
                svg("rect", { x: left, y: top, width: w, height: TAG_H, rx: 4 }, tag);
                const label = svg("text", { x: left + w / 2, y: top + 13 }, tag);
                label.textContent = text;
            });
            drawn.add(node.id);
        });
        app.drawn = drawn;
        els.graph.append(root);
        els.graph.scrollLeft = els.graph.scrollWidth;
    }

    // ---------- 動畫 ----------

    function pulse(element, className) {
        element.classList.remove(className);
        void element.getBoundingClientRect();
        element.classList.add(className);
    }

    function animate(result) {
        result.flow.forEach((flow) => document.querySelectorAll(`[data-flow="${flow}"]`).forEach((element) => pulse(element, "is-active")));
        result.touch.forEach((zone) => {
            const element = document.querySelector(`[data-zone="${zone}"]`);
            if (element) {
                pulse(element, "is-flash");
            }
        });
    }

    // ---------- 事件 ----------

    function fillInput(text) {
        els.input.value = text;
        els.input.focus();
        els.input.setSelectionRange(text.length, text.length);
    }

    els.form.addEventListener("submit", (event) => {
        event.preventDefault();
        const line = els.input.value;
        if (!line.trim()) {
            return;
        }
        app.history.push(line.trim());
        app.historyIndex = app.history.length;
        els.input.value = "";
        runCommand(line, false);
    });

    els.input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            if (!app.history.length) {
                return;
            }
            event.preventDefault();
            app.historyIndex = Math.max(0, Math.min(app.history.length, app.historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
            fillInput(app.history[app.historyIndex] || "");
        } else if (event.key === "Tab" && !event.shiftKey) {
            const step = stepNow();
            if (step && els.input.value.trim() !== step.cmd) {
                event.preventDefault();
                fillInput(step.cmd);
            }
        }
    });

    els.stepCmd.addEventListener("click", () => {
        const step = stepNow();
        if (step) {
            fillInput(step.cmd);
        }
    });

    els.tabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-lesson]");
        if (button && button.dataset.lesson !== app.lesson) {
            startLesson(button.dataset.lesson);
            els.input.focus();
        }
    });

    els.reset.addEventListener("click", () => {
        startLesson(app.lesson);
        els.input.focus();
    });

    els.nextLesson.addEventListener("click", () => {
        const index = Core.LESSONS.findIndex((lesson) => lesson.id === app.lesson);
        startLesson(index >= 0 && index < Core.LESSONS.length - 1 ? Core.LESSONS[index + 1].id : FREE);
        els.input.focus();
    });

    FREE_CHIPS.forEach((text) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cmd-chip";
        button.textContent = text;
        button.addEventListener("click", () => fillInput(text));
        els.freeChips.append(button);
    });

    els.terminal.addEventListener("click", () => {
        if (!window.getSelection().toString()) {
            els.input.focus();
        }
    });

    window.addEventListener("toolshub:themechange", () => renderGraph());

    const saved = load();
    app.done = new Set(saved.done);
    startLesson(saved.lesson && (saved.lesson === FREE || Core.lessonById(saved.lesson)) ? saved.lesson : Core.LESSONS[0].id, saved.cmds);
})();
