"use strict";

// Git 指令教室：純計算的 Git 模擬器與課程資料。Node 與瀏覽器共用，不碰真的 Git。
// 檔案內容只用版本字串（v1、v2…）表示，夠用來看出「哪一區是哪一版」。
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.GitLabCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    const CONFLICT = "衝突";
    const MAX_FILES = 12;
    const FILE_PATTERN = /^[\w.\-一-鿿]{1,30}$/;
    const BRANCH_PATTERN = /^[A-Za-z0-9][\w./-]{0,29}$/;

    const copy = (value) => JSON.parse(JSON.stringify(value));
    const keysOf = (...objects) => [...new Set(objects.flatMap((object) => Object.keys(object || {})))].sort();

    function createState() {
        return { seq: 0, ver: 0, dir: "demo", files: {}, repo: null, remote: null, objects: {} };
    }

    // ---------- 指令解析 ----------

    // 拆字：支援 "..."、'...'、“...”、「...」包起來的字串；引號沒關回傳 null。
    function tokenize(line) {
        const closers = { "\"": "\"", "'": "'", "“": "”", "「": "」" };
        const tokens = [];
        let current = "";
        let has = false;
        let quote = null;
        for (const ch of String(line).replace(/　/g, " ").trim()) {
            if (quote) {
                if (ch === quote) {
                    quote = null;
                } else {
                    current += ch;
                }
                continue;
            }
            if (closers[ch]) {
                quote = closers[ch];
                has = true;
                continue;
            }
            if (/\s/.test(ch)) {
                if (has) {
                    tokens.push(current);
                    current = "";
                    has = false;
                }
                continue;
            }
            current += ch;
            has = true;
        }
        if (quote) {
            return null;
        }
        if (has) {
            tokens.push(current);
        }
        return tokens;
    }

    function normalize(line) {
        const tokens = tokenize(line);
        return tokens ? tokens.join(" ") : String(line).trim();
    }

    // ---------- 物件與參照 ----------

    function makeId(state, seed) {
        let text = `${state.seq}:${seed}`;
        for (;;) {
            let hash = 0x811c9dc5;
            for (const ch of text) {
                hash ^= ch.codePointAt(0);
                hash = Math.imul(hash, 0x01000193) >>> 0;
            }
            const id = hash.toString(16).padStart(8, "0").slice(0, 7);
            if (!state.objects[id]) {
                return id;
            }
            text += "+";
        }
    }

    function nextVersion(state) {
        state.ver += 1;
        return `v${state.ver}`;
    }

    function addCommit(state, { msg, parents, tree, lane, author }) {
        state.seq += 1;
        const id = makeId(state, msg);
        state.objects[id] = { id, msg, parents, tree: copy(tree), lane, author, seq: state.seq };
        return id;
    }

    const headId = (repo) => (repo ? repo.branches[repo.head] || null : null);
    const treeOf = (state, id) => (id ? state.objects[id].tree : {});

    function ancestors(state, id) {
        const seen = new Set();
        const queue = id ? [id] : [];
        while (queue.length) {
            const current = queue.shift();
            if (seen.has(current)) {
                continue;
            }
            seen.add(current);
            queue.push(...state.objects[current].parents);
        }
        return seen;
    }

    const isAncestor = (state, older, newer) => Boolean(older) && ancestors(state, newer).has(older);

    function mergeBase(state, a, b) {
        const fromA = ancestors(state, a);
        const queue = [b];
        const seen = new Set();
        while (queue.length) {
            const current = queue.shift();
            if (fromA.has(current)) {
                return current;
            }
            if (seen.has(current)) {
                continue;
            }
            seen.add(current);
            queue.push(...state.objects[current].parents);
        }
        return null;
    }

    function countOnly(state, from, notIn) {
        const exclude = ancestors(state, notIn);
        return [...ancestors(state, from)].filter((id) => !exclude.has(id)).length;
    }

    // ---------- 狀態 ----------

    function statusOf(state) {
        const repo = state.repo;
        const head = treeOf(state, headId(repo));
        const index = repo.index;
        const work = state.files;
        const conflicts = repo.merge ? repo.merge.conflicts.slice() : [];
        const result = { staged: [], unstaged: [], untracked: [], conflicts };
        for (const name of keysOf(head, index)) {
            if (conflicts.includes(name)) {
                continue;
            }
            if (!(name in head)) {
                result.staged.push({ name, kind: "new" });
            } else if (!(name in index)) {
                result.staged.push({ name, kind: "deleted" });
            } else if (head[name] !== index[name]) {
                result.staged.push({ name, kind: "modified" });
            }
        }
        for (const name of keysOf(index, work)) {
            if (conflicts.includes(name)) {
                continue;
            }
            if (!(name in index)) {
                result.untracked.push(name);
            } else if (!(name in work)) {
                result.unstaged.push({ name, kind: "deleted" });
            } else if (work[name] !== index[name]) {
                result.unstaged.push({ name, kind: "modified" });
            }
        }
        return result;
    }

    function isDirty(state) {
        const status = statusOf(state);
        return status.staged.length > 0 || status.unstaged.length > 0 || status.conflicts.length > 0;
    }

    function prompt(state) {
        const repo = state.repo;
        return repo ? `~/${state.dir} (${repo.head}) $` : `~/${state.dir} $`;
    }

    // ---------- 執行結果 ----------

    const ok = (lines, explain, extra = {}) => ({ ok: true, lines, explain, flow: [], touch: [], ...extra });
    const fail = (lines, explain, extra = {}) => ({ ok: false, lines, explain, flow: [], touch: [], ...extra });
    const KIND_WORD = { new: "new file", modified: "modified", deleted: "deleted" };
    const KIND_ZH = { new: "新增", modified: "修改", deleted: "刪除" };
    const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

    function notRepo() {
        return fail(
            ["fatal: not a git repository (or any of the parent directories): .git"],
            "這個資料夾還不是 Git 儲存庫。新專案先打 git init；要下載別人的專案用 git clone。"
        );
    }

    // ---------- 一般指令（不是 Git） ----------

    function checkFileName(name) {
        if (!FILE_PATTERN.test(name)) {
            return fail([`無效的檔名：${name}`], "檔名用英數字、中文、點、底線或連字號，不要有空白或斜線，最多 30 個字。");
        }
        return null;
    }

    function cmdTouch(state, args) {
        if (!args.length) {
            return fail(["usage: touch 檔名"], "touch 後面要接檔名，例如 touch README.md。");
        }
        const created = [];
        for (const name of args) {
            const bad = checkFileName(name);
            if (bad) {
                return bad;
            }
            if (!(name in state.files)) {
                if (Object.keys(state.files).length >= MAX_FILES) {
                    return fail([`檔案太多了（最多 ${MAX_FILES} 個）`], "練習用的資料夾最多放 12 個檔案，先用 rm 刪掉一些。");
                }
                state.files[name] = nextVersion(state);
                created.push(name);
            }
        }
        if (!created.length) {
            return ok([], "檔案已經存在，touch 不會改內容。要模擬修改檔案請用 edit 檔名。");
        }
        const tracked = state.repo ? "Git 還沒追蹤它（未追蹤），要用 git add 才會被記錄。" : "現在還不是 Git 儲存庫，Git 完全不知道這個檔案。";
        return ok([], `在工作目錄新增了 ${created.join("、")}（這一步不是 Git 指令，等於你在編輯器裡建立檔案）。${tracked}`, { touch: ["work"] });
    }

    function cmdEdit(state, args) {
        if (args.length !== 1) {
            return fail(["usage: edit 檔名"], "edit 一次改一個檔案，例如 edit README.md。");
        }
        const name = args[0];
        const bad = checkFileName(name);
        if (bad) {
            return bad;
        }
        const repo = state.repo;
        const wasConflict = Boolean(repo && repo.merge && repo.merge.conflicts.includes(name));
        if (!(name in state.files) && Object.keys(state.files).length >= MAX_FILES) {
            return fail([`檔案太多了（最多 ${MAX_FILES} 個）`], "練習用的資料夾最多放 12 個檔案，先用 rm 刪掉一些。");
        }
        const existed = name in state.files;
        const version = nextVersion(state);
        state.files[name] = version;
        if (wasConflict) {
            return ok([], `你打開 ${name}，決定好要留哪些內容，並刪掉 <<<<<<< ======= >>>>>>> 衝突標記，存成 ${version}。接著用 git add ${name} 告訴 Git「這個衝突解決了」。`, { touch: ["work"] });
        }
        const what = existed ? `修改了 ${name}，工作目錄裡變成 ${version}` : `新增了 ${name}（${version}）`;
        const hint = state.repo ? "暫存區和儲存庫還是舊的，要 git add 才會進暫存區。" : "";
        return ok([], `${what}（模擬在編輯器裡存檔，不是 Git 指令）。${hint}`, { touch: ["work"] });
    }

    function cmdRm(state, args) {
        if (args.length !== 1) {
            return fail(["usage: rm 檔名"], "rm 一次刪一個檔案。");
        }
        const name = args[0];
        if (!(name in state.files)) {
            return fail([`rm: ${name}: No such file or directory`], `工作目錄沒有 ${name}。`);
        }
        delete state.files[name];
        const hint = state.repo && name in state.repo.index ? "Git 會看到「已刪除」，一樣要 git add 才會把刪除放進暫存區。" : "";
        return ok([], `從工作目錄刪掉 ${name}。${hint}`, { touch: ["work"] });
    }

    function cmdCat(state, args) {
        const name = args[0];
        if (!name || !(name in state.files)) {
            return fail([`cat: ${name || ""}: No such file or directory`], "工作目錄沒有這個檔案，可以用 ls 看有哪些。");
        }
        const content = state.files[name];
        if (content === CONFLICT) {
            return ok(["<<<<<<< HEAD", "（main 這邊的內容）", "=======", "（另一個分支的內容）", ">>>>>>> feature"], "這就是衝突標記：上面是你目前分支的版本，下面是要合併進來的版本。用 edit 改成你要的樣子。");
        }
        return ok([`（${name} 的內容：${content}）`], `${name} 在工作目錄裡是 ${content}。`);
    }

    // ---------- Git 指令 ----------

    function gitInit(state) {
        if (state.repo) {
            return ok([`Reinitialized existing Git repository in ~/${state.dir}/.git/`], "這裡本來就是 Git 儲存庫了，再打一次 git init 不會怎樣。");
        }
        state.repo = { index: {}, branches: { main: null }, head: "main", remoteUrl: null, tracking: {}, upstream: {}, merge: null };
        const existing = Object.keys(state.files).length;
        const hint = existing ? "原本就在資料夾裡的檔案現在是「未追蹤」。" : "";
        return ok(
            [`Initialized empty Git repository in ~/${state.dir}/.git/`],
            `把這個資料夾變成 Git 儲存庫：Git 建了一個隱藏的 .git 資料夾來放所有歷史。目前在 main 分支，還沒有任何提交。${hint}`,
            { touch: ["local", "stage"] }
        );
    }

    function gitStatus(state) {
        const repo = state.repo;
        const status = statusOf(state);
        const lines = [`On branch ${repo.head}`];
        const id = headId(repo);
        if (!id) {
            lines.push("", "No commits yet");
        }
        const upstream = upstreamLine(state);
        if (upstream) {
            lines.push(upstream);
        }
        if (status.conflicts.length) {
            lines.push("You have unmerged paths.", "  (fix conflicts and run \"git commit\")", "", "Unmerged paths:");
            status.conflicts.forEach((name) => lines.push(`        both modified:   ${name}`));
        }
        if (status.staged.length) {
            lines.push("", "Changes to be committed:");
            status.staged.forEach((item) => lines.push(`        ${(KIND_WORD[item.kind] + ":").padEnd(12)}${item.name}`));
        }
        if (status.unstaged.length) {
            lines.push("", "Changes not staged for commit:");
            status.unstaged.forEach((item) => lines.push(`        ${(KIND_WORD[item.kind] + ":").padEnd(12)}${item.name}`));
        }
        if (status.untracked.length) {
            lines.push("", "Untracked files:");
            status.untracked.forEach((name) => lines.push(`        ${name}`));
        }
        const parts = [];
        if (status.conflicts.length) {
            parts.push(`${status.conflicts.join("、")} 有衝突，要用 edit 修好再 git add`);
        }
        if (status.staged.length) {
            parts.push(`暫存區有 ${status.staged.length} 個變更等著提交（綠色那段）`);
        }
        if (status.unstaged.length) {
            parts.push(`${status.unstaged.map((item) => item.name).join("、")} 改過但還沒 git add`);
        }
        if (status.untracked.length) {
            parts.push(`${status.untracked.join("、")} 是新檔案，Git 還沒追蹤`);
        }
        if (!parts.length) {
            lines.push("", "nothing to commit, working tree clean");
            return ok(lines, "工作目錄、暫存區和最新提交三邊一模一樣，沒有要處理的東西。");
        }
        return ok(lines, `git status 不會改任何東西，只是告訴你現況：${parts.join("；")}。`);
    }

    function upstreamLine(state) {
        const repo = state.repo;
        const id = headId(repo);
        if (!repo.upstream[repo.head]) {
            return "";
        }
        const ref = `origin/${repo.head}`;
        const tracked = repo.tracking[ref] || null;
        const ahead = countOnly(state, id, tracked);
        const behind = countOnly(state, tracked, id);
        if (!ahead && !behind) {
            return `Your branch is up to date with '${ref}'.`;
        }
        if (ahead && behind) {
            return `Your branch and '${ref}' have diverged, and have ${ahead} and ${behind} different commits each, respectively.`;
        }
        if (ahead) {
            return `Your branch is ahead of '${ref}' by ${plural(ahead, "commit")}.`;
        }
        return `Your branch is behind '${ref}' by ${plural(behind, "commit")}, and can be fast-forwarded.`;
    }

    function gitAdd(state, args) {
        const repo = state.repo;
        if (!args.length) {
            return fail(["Nothing specified, nothing added.", "hint: Maybe you wanted to say 'git add .'?"], "git add 後面要說加入哪個檔案；全部加入用 git add .");
        }
        let names;
        if (args.some((arg) => arg === "." || arg === "-A" || arg === "--all")) {
            names = keysOf(state.files, repo.index);
        } else {
            for (const name of args) {
                if (!(name in state.files) && !(name in repo.index)) {
                    return fail([`fatal: pathspec '${name}' did not match any files`], `找不到 ${name}，先用 ls 或 git status 確認檔名。`);
                }
            }
            names = args;
        }
        const conflicts = repo.merge ? repo.merge.conflicts : [];
        const stillMarked = names.filter((name) => conflicts.includes(name) && state.files[name] === CONFLICT);
        if (stillMarked.length) {
            return fail(
                [`${stillMarked.join(", ")}: 檔案裡還有衝突標記`],
                `${stillMarked.join("、")} 還有 <<<<<<< ======= >>>>>>> 衝突標記。真的 Git 會照樣收下，但那等於把亂掉的檔案提交出去；先用 edit ${stillMarked[0]} 修好再 add。`
            );
        }
        const moved = [];
        const resolved = [];
        for (const name of names) {
            const before = name in repo.index ? repo.index[name] : undefined;
            if (name in state.files) {
                repo.index[name] = state.files[name];
            } else {
                delete repo.index[name];
            }
            const after = name in repo.index ? repo.index[name] : undefined;
            if (conflicts.includes(name)) {
                resolved.push(name);
            } else if (before !== after) {
                moved.push(name);
            }
        }
        if (repo.merge) {
            repo.merge.conflicts = conflicts.filter((name) => !resolved.includes(name));
        }
        if (!moved.length && !resolved.length) {
            return ok([], "沒有新的變更可以加入，暫存區本來就和工作目錄一樣。", { flow: ["add"] });
        }
        const parts = [];
        if (moved.length) {
            parts.push(`把 ${moved.join("、")} 目前的樣子複製到暫存區`);
        }
        if (resolved.length) {
            const left = repo.merge.conflicts.length;
            parts.push(`標記 ${resolved.join("、")} 的衝突已解決${left ? `（還剩 ${left} 個）` : "，可以 git commit 完成合併了"}`);
        }
        return ok([], `${parts.join("；")}。暫存區就是「下一次提交要放什麼」的清單，之後再改檔案不會影響已經 add 的版本。`, { flow: ["add"], touch: ["work", "stage"] });
    }

    function parseCommitArgs(args) {
        const options = { all: false, message: null, missingMessage: false };
        for (let i = 0; i < args.length; i += 1) {
            const arg = args[i];
            if (arg === "--all") {
                options.all = true;
            } else if (arg.startsWith("--message=")) {
                options.message = arg.slice(10);
            } else if (arg === "--message") {
                options.message = args[i + 1] ?? null;
                options.missingMessage = options.message === null;
                i += 1;
            } else if (/^-[am]+$/.test(arg)) {
                if (arg.includes("a")) {
                    options.all = true;
                }
                if (arg.includes("m")) {
                    options.message = args[i + 1] ?? null;
                    options.missingMessage = options.message === null;
                    i += 1;
                }
            } else {
                return { error: arg };
            }
        }
        return options;
    }

    function gitCommit(state, args) {
        const repo = state.repo;
        const options = parseCommitArgs(args);
        if (options.error) {
            return fail([`error: unknown option '${options.error}'`], "這裡支援 git commit -m \"說明\" 和 git commit -am \"說明\"。說明有空白時要用引號包起來。");
        }
        if (options.missingMessage) {
            return fail(["error: switch `m' requires a value"], "-m 後面要接這次提交的說明，例如 git commit -m \"修正錯字\"。");
        }
        if (repo.merge && repo.merge.conflicts.length) {
            return fail(
                ["error: Committing is not possible because you have unmerged files.", "hint: Fix them up in the work tree, and then use 'git add <file>'", "fatal: Exiting because of an unresolved conflict."],
                `${repo.merge.conflicts.join("、")} 還有衝突沒解決。先 edit 修好、git add，再 commit。`
            );
        }
        if (options.all) {
            for (const name of Object.keys(repo.index)) {
                if (name in state.files) {
                    repo.index[name] = state.files[name];
                } else {
                    delete repo.index[name];
                }
            }
        }
        const status = statusOf(state);
        if (!status.staged.length && !repo.merge) {
            const lines = [`On branch ${repo.head}`];
            let explain;
            if (status.unstaged.length || status.untracked.length) {
                lines.push("no changes added to commit (use \"git add\" and/or \"git commit -a\")");
                explain = "暫存區是空的，所以沒有東西可以提交。先用 git add 把要提交的檔案放進暫存區。";
                if (!status.unstaged.length && status.untracked.length) {
                    explain += "注意：-a 只會加入 Git 已經追蹤的檔案，新檔案一定要先 git add。";
                }
            } else {
                lines.push("nothing to commit, working tree clean");
                explain = "沒有任何變更，不用提交。";
            }
            return fail(lines, explain);
        }
        let message = options.message;
        if (message === null) {
            if (!repo.merge) {
                return fail(["（真的 Git 會在這裡開文字編輯器讓你寫說明）"], "請加上 -m \"說明\"，例如 git commit -m \"新增登入頁\"。說明要寫「這次改了什麼」，以後翻歷史才看得懂。");
            }
            message = `Merge branch '${repo.merge.name}'`;
        }
        if (!message.trim()) {
            return fail(["Aborting commit due to empty commit message."], "提交說明不能是空的。");
        }
        const parent = headId(repo);
        const parents = parent ? [parent] : [];
        const merging = repo.merge;
        if (merging) {
            parents.push(merging.theirs);
        }
        const changed = status.staged.length;
        const id = addCommit(state, { msg: message, parents, tree: repo.index, lane: repo.head, author: "你" });
        repo.branches[repo.head] = id;
        repo.merge = null;
        const root = parent ? "" : " (root-commit)";
        const lines = [`[${repo.head}${root} ${id}] ${message}`];
        if (changed) {
            lines.push(` ${plural(changed, "file")} changed`);
        }
        let explain;
        if (merging) {
            explain = `建立合併提交 ${id}，它有兩個「父提交」：${repo.head} 原本的最新提交和 ${merging.name}。兩條線在這裡會合，合併完成。`;
        } else {
            explain = `把暫存區拍成一張快照，存成提交 ${id}「${message}」。${repo.head} 分支標籤往前移到這個新提交，HEAD 跟著它。${parent ? "" : "這是這個儲存庫的第一個提交。"}`;
            if (options.all) {
                explain = `-a 先把已追蹤檔案的修改自動 add，再提交。${explain}`;
            }
        }
        return ok(lines, explain, { flow: options.all ? ["add", "commit"] : ["commit"], touch: ["stage", "local"] });
    }

    function decorations(state, id) {
        const repo = state.repo;
        const refs = [];
        for (const [name, target] of Object.entries(repo.branches)) {
            if (target === id) {
                refs.push(name === repo.head ? `HEAD -> ${name}` : name);
            }
        }
        refs.sort((a, b) => (a.startsWith("HEAD") ? -1 : b.startsWith("HEAD") ? 1 : a.localeCompare(b)));
        for (const [name, target] of Object.entries(repo.tracking)) {
            if (target === id) {
                refs.push(name);
            }
        }
        return refs.length ? ` (${refs.join(", ")})` : "";
    }

    function gitLog(state, args) {
        const repo = state.repo;
        const oneline = args.includes("--oneline");
        const all = args.includes("--all");
        const unknown = args.find((arg) => !["--oneline", "--all", "--graph"].includes(arg));
        if (unknown) {
            return fail([`fatal: unrecognized argument: ${unknown}`], "這裡支援 git log、git log --oneline、git log --oneline --all。");
        }
        const id = headId(repo);
        if (!id && !all) {
            return fail([`fatal: your current branch '${repo.head}' does not have any commits yet`], "還沒有任何提交，所以沒有歷史可以看。先 git add、git commit。");
        }
        const starts = all ? [...Object.values(repo.branches), ...Object.values(repo.tracking)].filter(Boolean) : [id];
        const seen = new Set();
        starts.forEach((start) => ancestors(state, start).forEach((item) => seen.add(item)));
        const commits = [...seen].map((item) => state.objects[item]).sort((a, b) => b.seq - a.seq);
        const lines = [];
        for (const commit of commits) {
            const decor = decorations(state, commit.id);
            if (oneline) {
                lines.push(`${commit.id}${decor} ${commit.msg}`);
            } else {
                lines.push(`commit ${commit.id}${decor}`);
                if (commit.parents.length > 1) {
                    lines.push(`Merge: ${commit.parents.join(" ")}`);
                }
                lines.push(`Author: ${commit.author}`, "", `    ${commit.msg}`, "");
            }
        }
        if (!oneline && lines.length) {
            lines.pop();
        }
        return ok(lines, `由新到舊列出 ${commits.length} 個提交。每個提交有一個編號（雜湊值），括號裡是指向它的分支標籤。${oneline ? "" : "加 --oneline 會精簡成一行一個。"}和下面的提交圖對照看看。`);
    }

    function gitDiff(state, args) {
        const repo = state.repo;
        const staged = args.includes("--staged") || args.includes("--cached");
        const from = staged ? treeOf(state, headId(repo)) : repo.index;
        const to = staged ? repo.index : state.files;
        const lines = [];
        const names = staged ? keysOf(from, to) : Object.keys(from).sort();
        for (const name of names) {
            const before = from[name];
            const after = to[name];
            if (before === after) {
                continue;
            }
            lines.push(`diff --git a/${name} b/${name}`);
            if (before === undefined) {
                lines.push("new file", `+ ${name} ${after}`);
            } else if (after === undefined) {
                lines.push("deleted file", `- ${name} ${before}`);
            } else {
                lines.push(`- ${name} ${before}`, `+ ${name} ${after === CONFLICT ? "（衝突標記）" : after}`);
            }
        }
        if (!lines.length) {
            const explain = staged
                ? "暫存區和最新提交一樣，沒有已暫存的變更。"
                : "工作目錄和暫存區一樣。注意：git diff 只比「還沒 add」的修改；已經 add 的要用 git diff --staged 看，新檔案（未追蹤）也不會出現。";
            return ok([], explain);
        }
        const explain = staged
            ? "git diff --staged 比較「暫存區」和「最新提交」：也就是下一次 commit 會改到什麼。減號是舊的、加號是新的。"
            : "git diff 比較「工作目錄」和「暫存區」：也就是改了但還沒 add 的部分。減號是舊的、加號是新的。";
        return ok(lines, explain);
    }

    function gitRestore(state, args) {
        const repo = state.repo;
        const staged = args.includes("--staged") || args.includes("-S");
        const names = args.filter((arg) => !arg.startsWith("-"));
        if (!names.length) {
            return fail(["fatal: you must specify path(s) to restore"], staged ? "例如 git restore --staged notes.txt。" : "例如 git restore README.md。");
        }
        if (repo.merge) {
            return fail(["error: 合併進行中"], "合併還沒完成時，請用 edit 解決衝突，或用 git merge --abort 放棄這次合併。");
        }
        const head = treeOf(state, headId(repo));
        const targets = names.includes(".") ? keysOf(staged ? head : {}, repo.index) : names;
        for (const name of targets) {
            const known = staged ? name in repo.index || name in head : name in repo.index;
            if (!known) {
                return fail([`error: pathspec '${name}' did not match any file(s) known to git`], `Git 沒有追蹤 ${name}。${name in state.files ? "新檔案還沒 add 過，restore 沒有舊版可以還原；不要的話直接 rm。" : ""}`);
            }
        }
        const changed = [];
        for (const name of targets) {
            if (staged) {
                const before = repo.index[name];
                if (name in head) {
                    repo.index[name] = head[name];
                } else {
                    delete repo.index[name];
                }
                if (before !== repo.index[name]) {
                    changed.push(name);
                }
            } else if (state.files[name] !== repo.index[name]) {
                state.files[name] = repo.index[name];
                changed.push(name);
            }
        }
        if (!changed.length) {
            return ok([], "沒有東西需要還原。");
        }
        if (staged) {
            return ok([], `把 ${changed.join("、")} 從暫存區拿出來（取消 add）。工作目錄裡的檔案不受影響，修改都還在。`, { flow: ["unstage"], touch: ["stage", "work"] });
        }
        return ok([], `丟掉 ${changed.join("、")} 在工作目錄的修改，換回暫存區裡的版本。注意：這些修改沒有提交過，丟了就找不回來。`, { flow: ["back"], touch: ["work"] });
    }

    function gitBranch(state, args) {
        const repo = state.repo;
        const flags = args.filter((arg) => arg.startsWith("-"));
        const names = args.filter((arg) => !arg.startsWith("-"));
        if (flags.includes("-d") || flags.includes("-D")) {
            const name = names[0];
            if (!name) {
                return fail(["fatal: branch name required"], "例如 git branch -d feature。");
            }
            if (!(name in repo.branches)) {
                return fail([`error: branch '${name}' not found.`], `沒有叫 ${name} 的分支，用 git branch 看看有哪些。`);
            }
            if (name === repo.head) {
                return fail([`error: Cannot delete branch '${name}' checked out at '~/${state.dir}'`], "不能刪掉你現在所在的分支。先 git switch 到別的分支。");
            }
            const target = repo.branches[name];
            if (flags.includes("-d") && target && !isAncestor(state, target, headId(repo))) {
                return fail(
                    [`error: The branch '${name}' is not fully merged.`, `hint: If you are sure you want to delete it, run 'git branch -D ${name}'`],
                    `${name} 上有還沒合併到 ${repo.head} 的提交，刪了標籤那些提交就不容易找回來。確定不要了再用 -D 強制刪除。`
                );
            }
            delete repo.branches[name];
            return ok([`Deleted branch ${name} (was ${target || "空"}).`], `刪掉 ${name} 這個分支標籤。提交本身還在（已經合併進 ${repo.head} 了），只是少了一個名字指著它。`, { touch: ["local"] });
        }
        if (!names.length) {
            const lines = Object.keys(repo.branches).sort().map((name) => `${name === repo.head ? "*" : " "} ${name}`);
            if (flags.includes("-a")) {
                Object.keys(repo.tracking).sort().forEach((name) => lines.push(`  remotes/${name}`));
            }
            return ok(lines, `列出本機分支，星號 * 是你現在所在的分支（HEAD 指的那個）。${flags.includes("-a") ? "remotes/ 開頭的是遠端追蹤分支，代表上次 fetch 時遠端的樣子。" : "加 -a 可以連遠端追蹤分支一起看。"}`);
        }
        const name = names[0];
        const created = createBranch(state, name);
        if (created) {
            return created;
        }
        return ok([], `在目前的提交 ${headId(repo)} 貼上一個新標籤 ${name}。只是建立，還沒切過去：HEAD 仍然在 ${repo.head}。要切換用 git switch ${name}。`, { touch: ["local"] });
    }

    // 建立分支；失敗時回傳錯誤結果，成功回傳 null。
    function createBranch(state, name) {
        const repo = state.repo;
        if (!BRANCH_PATTERN.test(name) || name.includes("..") || name.endsWith("/") || name.endsWith(".")) {
            return fail([`fatal: '${name}' is not a valid branch name`], "分支名稱用英文、數字、-、_、/，例如 feature、fix-typo、feature/login。");
        }
        if (name in repo.branches) {
            return fail([`fatal: a branch named '${name}' already exists`], `已經有 ${name} 分支了，要切過去用 git switch ${name}。`);
        }
        const id = headId(repo);
        if (!id) {
            return fail([`fatal: not a valid object name: '${repo.head}'`], "還沒有任何提交，分支沒有地方可以貼。先完成第一次 commit。");
        }
        repo.branches[name] = id;
        return null;
    }

    function switchTo(state, name, created) {
        const repo = state.repo;
        if (repo.merge) {
            return fail(["error: you need to resolve your current index first"], "合併還沒完成，先解決衝突並 commit，或 git merge --abort。");
        }
        if (name === repo.head && !created) {
            return ok([`Already on '${name}'`], `你本來就在 ${name}。`);
        }
        const from = treeOf(state, headId(repo));
        const to = treeOf(state, repo.branches[name]);
        const blocked = keysOf(from, to).filter((file) => from[file] !== to[file] && (state.files[file] !== from[file] || repo.index[file] !== from[file]));
        if (blocked.length) {
            return fail(
                ["error: Your local changes to the following files would be overwritten by checkout:", ...blocked.map((file) => `        ${file}`), "Please commit your changes or stash them before you switch branches.", "Aborting"],
                `${blocked.join("、")} 有還沒提交的修改，而兩個分支的這個檔案內容不同，切過去會蓋掉你的修改。先 commit（或 git restore 丟掉修改）再切換。`
            );
        }
        const changed = [];
        for (const file of keysOf(from, to)) {
            if (from[file] === to[file]) {
                continue;
            }
            changed.push(file);
            if (file in to) {
                state.files[file] = to[file];
                repo.index[file] = to[file];
            } else {
                delete state.files[file];
                delete repo.index[file];
            }
        }
        const previous = repo.head;
        repo.head = name;
        const lines = [created ? `Switched to a new branch '${name}'` : `Switched to branch '${name}'`];
        if (repo.upstream[name]) {
            const line = upstreamLine(state);
            if (line) {
                lines.push(line);
            }
        }
        let explain = created ? `建立 ${name} 分支並切過去（等於 git branch ${name} 加 git switch ${name}）。` : `從 ${previous} 切到 ${name}，HEAD 現在指向 ${name}。`;
        if (changed.length) {
            explain += `工作目錄跟著換成 ${name} 的內容：${changed.join("、")} 變了。`;
        } else if (!created) {
            explain += "兩個分支的檔案目前一樣，所以工作目錄看不出變化。";
        }
        explain += "接下來的 commit 都會記在這個分支上。";
        return ok(lines, explain, { flow: ["back"], touch: ["work", "stage", "local"] });
    }

    function gitSwitch(state, args, command) {
        const repo = state.repo;
        const createFlag = command === "checkout" ? "-b" : "-c";
        const creating = args.includes(createFlag) || (command === "switch" && args.includes("--create"));
        const names = args.filter((arg) => !arg.startsWith("-"));
        const name = names[0];
        if (!name) {
            return fail([`fatal: missing branch name`], creating ? `例如 git ${command} ${createFlag} feature。` : `例如 git ${command} main。`);
        }
        if (creating) {
            if (repo.merge) {
                return fail(["error: you need to resolve your current index first"], "合併還沒完成，先解決衝突並 commit，或 git merge --abort。");
            }
            const created = createBranch(state, name);
            if (created) {
                return created;
            }
            return switchTo(state, name, true);
        }
        if (!(name in repo.branches)) {
            const remoteRef = `origin/${name}`;
            if (repo.tracking[remoteRef]) {
                repo.branches[name] = repo.tracking[remoteRef];
                repo.upstream[name] = true;
                const result = switchTo(state, name, true);
                result.lines.splice(1, 0, `branch '${name}' set up to track '${remoteRef}'.`);
                result.explain = `本機沒有 ${name}，但遠端有，所以 Git 自動建立一個追蹤 ${remoteRef} 的本機分支並切過去。`;
                return result;
            }
            if (command === "checkout" && name in repo.index) {
                return gitRestore(state, [name]);
            }
            const hint = command === "switch" ? `要建立新分支請用 git switch -c ${name}。` : `要建立新分支請用 git checkout -b ${name}。`;
            return fail([`fatal: invalid reference: ${name}`], `沒有叫 ${name} 的分支。${hint}`);
        }
        return switchTo(state, name, false);
    }

    function resolveRef(state, name) {
        const repo = state.repo;
        if (name in repo.branches) {
            return repo.branches[name];
        }
        if (name in repo.tracking) {
            return repo.tracking[name];
        }
        return undefined;
    }

    // 合併 theirs 到目前分支。fast-forward、三方合併、衝突都在這裡處理。
    function mergeInto(state, theirs, name) {
        const repo = state.repo;
        const ours = headId(repo);
        if (!theirs || theirs === ours || isAncestor(state, theirs, ours)) {
            return ok(["Already up to date."], `${name} 的提交都已經在 ${repo.head} 裡了，不用合併。`);
        }
        if (isDirty(state)) {
            return fail(
                ["error: Your local changes would be overwritten by merge.", "Please commit your changes or stash them before you merge.", "Aborting"],
                "還有沒提交的修改，合併可能會蓋掉它們。先 commit（或 git restore 丟掉修改）再合併。"
            );
        }
        const from = treeOf(state, ours);
        const target = treeOf(state, theirs);
        if (!ours || isAncestor(state, ours, theirs)) {
            for (const file of keysOf(from, target)) {
                if (file in target) {
                    state.files[file] = target[file];
                    repo.index[file] = target[file];
                } else {
                    delete state.files[file];
                    delete repo.index[file];
                }
            }
            repo.branches[repo.head] = theirs;
            const short = ours ? `${ours}..${theirs}` : theirs;
            return ok(
                [`Updating ${short}`, "Fast-forward"],
                `Fast-forward（快轉）：${repo.head} 沒有自己的新提交，所以 Git 不用做合併，直接把 ${repo.head} 標籤往前移到 ${theirs}，工作目錄也換成最新內容。`,
                { flow: ["back"], touch: ["work", "stage", "local"] }
            );
        }
        const base = treeOf(state, mergeBase(state, ours, theirs));
        const result = {};
        const conflicts = [];
        for (const file of keysOf(base, from, target)) {
            const b = base[file];
            const o = from[file];
            const t = target[file];
            if (o === t) {
                if (o !== undefined) {
                    result[file] = o;
                }
            } else if (o === b) {
                if (t !== undefined) {
                    result[file] = t;
                }
            } else if (t === b) {
                if (o !== undefined) {
                    result[file] = o;
                }
            } else {
                conflicts.push(file);
            }
        }
        for (const file of keysOf(from, target)) {
            if (conflicts.includes(file)) {
                state.files[file] = CONFLICT;
                if (file in from) {
                    repo.index[file] = from[file];
                }
            } else if (file in result) {
                state.files[file] = result[file];
                repo.index[file] = result[file];
            } else {
                delete state.files[file];
                delete repo.index[file];
            }
        }
        repo.merge = { theirs, name, conflicts };
        if (conflicts.length) {
            return fail(
                [...conflicts.map((file) => `Auto-merging ${file}`), ...conflicts.map((file) => `CONFLICT (content): Merge conflict in ${file}`), "Automatic merge failed; fix conflicts and then commit the result."],
                `合併衝突：兩邊都改了 ${conflicts.join("、")}，Git 不知道要留哪一邊，所以停下來讓你決定。檔案裡會出現 <<<<<<< ======= >>>>>>> 標記。接著：edit 修好 → git add → git commit。不想合了可以 git merge --abort。`,
                { flow: ["back"], touch: ["work", "local"], conflict: true }
            );
        }
        const message = `Merge branch '${name}'`;
        const parents = [ours, theirs];
        const id = addCommit(state, { msg: message, parents, tree: repo.index, lane: repo.head, author: "你" });
        repo.branches[repo.head] = id;
        repo.merge = null;
        return ok(
            ["Merge made by the 'ort' strategy."],
            `兩邊各有新提交，但改的是不同檔案，Git 自動合併，並建立合併提交 ${id}「${message}」（真的 Git 會先開編輯器讓你確認說明）。它有兩個父提交，所以提交圖上兩條線在這裡會合。`,
            { flow: ["back"], touch: ["work", "stage", "local"] }
        );
    }

    function gitMerge(state, args) {
        const repo = state.repo;
        if (args.includes("--abort")) {
            if (!repo.merge) {
                return fail(["fatal: There is no merge to abort (MERGE_HEAD missing)."], "現在沒有進行中的合併。");
            }
            const tree = treeOf(state, headId(repo));
            for (const file of keysOf(state.files, repo.index, tree)) {
                if (file in tree) {
                    state.files[file] = tree[file];
                    repo.index[file] = tree[file];
                } else if (file in repo.index) {
                    delete state.files[file];
                    delete repo.index[file];
                }
            }
            repo.merge = null;
            return ok([], "放棄這次合併，工作目錄和暫存區回到合併前的樣子。", { flow: ["back"], touch: ["work", "stage"] });
        }
        if (repo.merge) {
            return fail(["error: Merging is not possible because you have unmerged files."], "上一次合併還沒完成。先解決衝突並 commit，或 git merge --abort。");
        }
        const name = args.find((arg) => !arg.startsWith("-"));
        if (!name) {
            return fail(["fatal: No remote for the current branch."], "要說合併哪個分支進來，例如 git merge feature。");
        }
        const theirs = resolveRef(state, name);
        if (theirs === undefined) {
            return fail([`merge: ${name} - not something we can merge`], `沒有叫 ${name} 的分支。`);
        }
        if (name === repo.head) {
            return ok(["Already up to date."], "不能把分支合併到自己身上。先 git switch 到要接收的分支（通常是 main），再 git merge 另一個分支。");
        }
        return mergeInto(state, theirs, name);
    }

    function gitRemote(state, args) {
        const repo = state.repo;
        if (!args.length || args[0] === "-v") {
            if (!repo.remoteUrl) {
                return ok([], "還沒有設定遠端。用 git remote add origin 網址 加一個。");
            }
            const lines = args[0] === "-v" ? [`origin\t${repo.remoteUrl} (fetch)`, `origin\t${repo.remoteUrl} (push)`] : ["origin"];
            return ok(lines, "origin 是遠端的名字（慣例），後面是它的網址。");
        }
        if (args[0] !== "add" || args.length !== 3) {
            return fail(["usage: git remote add <name> <url>"], "例如 git remote add origin https://github.com/you/demo.git。");
        }
        const [, name, url] = args;
        if (name !== "origin") {
            return fail([`（這個練習只支援叫 origin 的遠端）`], "遠端名字慣例用 origin，請改成 git remote add origin 網址。");
        }
        if (repo.remoteUrl) {
            return fail(["error: remote origin already exists."], "已經設定過 origin 了，用 git remote -v 看網址。");
        }
        repo.remoteUrl = url;
        if (!state.remote) {
            state.remote = { url, branches: {} };
        }
        return ok([], `記下遠端網址，取名 origin。這一步只是「存通訊錄」，還沒傳任何東西；之後 git push 才會上傳。`, { touch: ["remote"] });
    }

    function needRemote(state) {
        if (!state.repo.remoteUrl || !state.remote) {
            return fail(
                ["fatal: No configured push destination.", "Either specify the URL from the command-line or configure a remote repository using", "    git remote add <name> <url>"],
                "還沒設定遠端。先 git remote add origin 網址（例如 GitHub 上建好的空儲存庫）。"
            );
        }
        return null;
    }

    function gitPush(state, args) {
        const repo = state.repo;
        const missing = needRemote(state);
        if (missing) {
            return missing;
        }
        const setUpstream = args.includes("-u") || args.includes("--set-upstream");
        const positional = args.filter((arg) => !arg.startsWith("-"));
        if (positional[0] && positional[0] !== "origin") {
            return fail([`fatal: '${positional[0]}' does not appear to be a git repository`], "遠端的名字是 origin，例如 git push -u origin main。");
        }
        const branch = positional[1] || repo.head;
        if (!positional[1] && !repo.upstream[branch]) {
            return fail(
                [`fatal: The current branch ${branch} has no upstream branch.`, "To push the current branch and set the remote as upstream, use", "", `    git push --set-upstream origin ${branch}`],
                `Git 還不知道 ${branch} 要推到遠端的哪個分支。第一次推送用 git push -u origin ${branch}，-u 會記住對應關係，之後只要打 git push。`
            );
        }
        const local = repo.branches[branch];
        if (!local) {
            return fail([`error: src refspec ${branch} does not match any`, `error: failed to push some refs to '${repo.remoteUrl}'`], branch in repo.branches ? "還沒有任何提交可以推送，先 commit。" : `本機沒有 ${branch} 分支。`);
        }
        const remote = state.remote.branches[branch] || null;
        const lines = [`To ${repo.remoteUrl}`];
        if (remote === local) {
            if (setUpstream) {
                repo.upstream[branch] = true;
            }
            repo.tracking[`origin/${branch}`] = local;
            return ok(["Everything up-to-date"], "遠端已經是最新的，沒有東西要推送。");
        }
        if (remote && !isAncestor(state, remote, local)) {
            return fail(
                [...lines, ` ! [rejected]        ${branch} -> ${branch} (fetch first)`, `error: failed to push some refs to '${repo.remoteUrl}'`, "hint: Updates were rejected because the remote contains work that you do not", "hint: have locally. ... You may want to first integrate the remote changes", "hint: (e.g., 'git pull ...') before pushing again."],
                "推送被拒絕：遠端有你本機沒有的提交（例如同事先推了），直接推會蓋掉別人的工作。先 git pull 把遠端的變更合併進來，再 git push。",
                { flow: ["push"] }
            );
        }
        state.remote.branches[branch] = local;
        repo.tracking[`origin/${branch}`] = local;
        lines.push(remote ? `   ${remote}..${local}  ${branch} -> ${branch}` : ` * [new branch]      ${branch} -> ${branch}`);
        let explain = `把本機 ${branch} 的新提交上傳到遠端，遠端的 ${branch} 現在指向 ${local}，origin/${branch} 也跟著更新。`;
        if (setUpstream) {
            repo.upstream[branch] = true;
            lines.push(`branch '${branch}' set up to track 'origin/${branch}'.`);
            explain += `-u 記住了 ${branch} ↔ origin/${branch}，以後在這個分支直接 git push、git pull 就好。`;
        }
        if (branch !== "main") {
            explain += "實務上接著會到 GitHub 開 Pull Request，請同事看過再合併進 main。";
        }
        return ok(lines, explain, { flow: ["push"], touch: ["local", "remote"] });
    }

    function fetchAll(state) {
        const repo = state.repo;
        const lines = [];
        for (const [branch, id] of Object.entries(state.remote.branches)) {
            const ref = `origin/${branch}`;
            const before = repo.tracking[ref];
            if (before === id) {
                continue;
            }
            lines.push(before ? `   ${before}..${id}  ${branch.padEnd(10)} -> ${ref}` : ` * [new branch]      ${branch.padEnd(10)} -> ${ref}`);
            repo.tracking[ref] = id;
        }
        return lines.length ? [`From ${repo.remoteUrl}`, ...lines] : [];
    }

    function gitFetch(state) {
        const missing = needRemote(state);
        if (missing) {
            return missing;
        }
        const lines = fetchAll(state);
        if (!lines.length) {
            return ok([], "遠端沒有新東西。");
        }
        return ok(lines, "從遠端下載新的提交，更新 origin/… 這些「遠端追蹤分支」。只下載、不合併：你的分支和工作目錄都沒變。看看提交圖，origin 標籤往前了；確認後再 git merge 或直接 git pull。", { flow: ["fetch"], touch: ["local"] });
    }

    function gitPull(state, args) {
        const repo = state.repo;
        const missing = needRemote(state);
        if (missing) {
            return missing;
        }
        const positional = args.filter((arg) => !arg.startsWith("-"));
        const branch = positional[1] || repo.head;
        if (!positional[1] && !repo.upstream[repo.head]) {
            return fail(
                ["There is no tracking information for the current branch.", "Please specify which branch you want to merge with.", "", `    git branch --set-upstream-to=origin/<branch> ${repo.head}`],
                `${repo.head} 還沒有對應的遠端分支。可以打 git pull origin main 指定，或第一次推送時用 git push -u origin ${repo.head}。`
            );
        }
        if (repo.merge) {
            return fail(["error: Pulling is not possible because you have unmerged files."], "上一次合併還沒完成，先解決衝突並 commit。");
        }
        const fetched = fetchAll(state);
        const theirs = repo.tracking[`origin/${branch}`];
        if (!theirs) {
            return fail([`fatal: couldn't find remote ref ${branch}`], `遠端沒有 ${branch} 分支。`);
        }
        const merged = mergeInto(state, theirs, `origin/${branch}`);
        merged.lines = [...fetched, ...merged.lines];
        merged.flow = ["fetch", "pull", ...merged.flow.filter((item) => item !== "back")];
        merged.touch = [...new Set(["local", ...merged.touch])];
        merged.explain = `git pull ＝ git fetch（下載）＋ git merge（合併）。${merged.explain}`;
        return merged;
    }

    function gitClone(state, args) {
        const url = args.find((arg) => !arg.startsWith("-"));
        if (!url) {
            return fail(["fatal: You must specify a repository to clone."], "例如 git clone https://github.com/team/shop.git。");
        }
        const name = (url.split("/").pop() || "repo").replace(/\.git$/, "") || "repo";
        if (state.repo) {
            return fail([`fatal: destination path '${name}' already exists and is not an empty directory.`], "這個練習一次只放一個專案。要重新開始請按「重來這一課」。");
        }
        if (!state.remote || !Object.keys(state.remote.branches).length) {
            return fail([`fatal: repository '${url}' not found`], "找不到這個遠端儲存庫。練習 clone 請用第 6 課。");
        }
        state.dir = name;
        const main = state.remote.branches.main || Object.values(state.remote.branches)[0];
        const tracking = {};
        Object.entries(state.remote.branches).forEach(([branch, id]) => {
            tracking[`origin/${branch}`] = id;
        });
        state.repo = { index: copy(treeOf(state, main)), branches: { main }, head: "main", remoteUrl: url, tracking, upstream: { main: true }, merge: null };
        state.files = copy(treeOf(state, main));
        state.remote.url = url;
        const count = ancestors(state, main).size;
        return ok(
            [`Cloning into '${name}'...`, `Receiving objects: 100% (${count}/${count}), done.`],
            `把整個遠端專案（${count} 個提交的完整歷史）下載到新資料夾 ${name}，自動設好 origin、建立 main 並追蹤 origin/main。之後在這個資料夾裡工作就好。`,
            { flow: ["pull"], touch: ["work", "stage", "local", "remote"] }
        );
    }

    // 模擬同事：在遠端 main 上直接多一個提交。
    function teammate(state, args) {
        if (!state.remote || !state.remote.branches.main) {
            return fail(["（遠端還沒有 main，同事沒有東西可以改）"], "先 git push 把 main 推上去，同事才能在上面工作。");
        }
        const name = args[0] || "team.txt";
        const bad = checkFileName(name);
        if (bad) {
            return bad;
        }
        const parent = state.remote.branches.main;
        const tree = copy(treeOf(state, parent));
        const existed = name in tree;
        tree[name] = nextVersion(state);
        const msg = existed ? `同事：修改 ${name}` : `同事：新增 ${name}`;
        const id = addCommit(state, { msg, parents: [parent], tree, lane: "main", author: "同事" });
        state.remote.branches.main = id;
        return ok(
            [`（同事推送了 ${id}「${msg}」到 origin/main）`],
            `模擬同事在他的電腦提交並推送到遠端（這不是 Git 指令）。現在遠端的 main 比你的新，但你的電腦還不知道，要 git fetch 或 git pull 才看得到。`,
            { flow: [], touch: ["remote"] }
        );
    }

    const HELP_LINES = [
        "Git 指令：",
        "  git init / clone 網址          建立或下載儲存庫",
        "  git status / log --oneline     看狀態、看歷史",
        "  git add 檔名|.                 放進暫存區",
        "  git commit -m \"說明\"           提交（-am 自動 add 已追蹤檔案）",
        "  git diff [--staged]            看差異",
        "  git restore [--staged] 檔名    還原修改／取消暫存",
        "  git branch [名稱] / -d 名稱    列出、建立、刪除分支",
        "  git switch [-c] 分支           切換（-c 建立並切換）",
        "  git merge 分支 / --abort       合併／放棄合併",
        "  git remote add origin 網址     設定遠端",
        "  git push [-u origin 分支]      推送",
        "  git fetch / git pull           下載／下載並合併",
        "模擬操作（不是 Git）：",
        "  touch 檔名  edit 檔名  rm 檔名  cat 檔名  ls  clear",
        "  teammate [檔名]                模擬同事推送一個提交"
    ];

    const GIT_COMMANDS = {
        status: (state) => gitStatus(state),
        add: gitAdd,
        commit: gitCommit,
        log: gitLog,
        diff: gitDiff,
        restore: gitRestore,
        branch: gitBranch,
        switch: (state, args) => gitSwitch(state, args, "switch"),
        checkout: (state, args) => gitSwitch(state, args, "checkout"),
        merge: gitMerge,
        remote: gitRemote,
        push: gitPush,
        fetch: (state) => gitFetch(state),
        pull: gitPull
    };

    function runTokens(state, tokens) {
        const [command, ...args] = tokens;
        switch (command) {
            case "touch":
                return cmdTouch(state, args);
            case "edit":
                return cmdEdit(state, args);
            case "rm":
                return cmdRm(state, args);
            case "cat":
                return cmdCat(state, args);
            case "ls": {
                const names = Object.keys(state.files).sort();
                return ok(names.length ? [names.join("  ")] : [], names.length ? "列出工作目錄裡的檔案（不含隱藏的 .git）。" : "資料夾是空的。");
            }
            case "clear":
                return ok([], "", { clear: true });
            case "help":
                return ok(HELP_LINES, "可以用的指令。打錯也沒關係，這是模擬的，不會動到你電腦上真的檔案。");
            case "teammate":
                return teammate(state, args);
            case "git":
                break;
            default:
                return fail([`zsh: command not found: ${command}`], "這個練習只認得 git 指令和 touch、edit、rm、cat、ls、clear、teammate。打 help 看全部。");
        }
        const [sub, ...rest] = args;
        if (!sub || sub === "help" || sub === "--help") {
            return ok(HELP_LINES, "常用的 Git 指令。");
        }
        if (sub === "init") {
            return gitInit(state);
        }
        if (sub === "clone") {
            return gitClone(state, rest);
        }
        const handler = GIT_COMMANDS[sub];
        if (!handler) {
            return fail([`git: '${sub}' is not a git command. See 'git --help'.`], "這個練習沒有這個 Git 指令，打 help 看支援哪些。");
        }
        if (!state.repo) {
            return notRepo();
        }
        return handler(state, rest);
    }

    // 執行一行指令，回傳新的狀態與結果；原本的 state 不會被改動。
    function execute(state, line) {
        const next = copy(state);
        const tokens = tokenize(line);
        let result;
        if (tokens === null) {
            result = fail(["（引號沒有關起來）"], "說明有空白時用成對的引號包起來，例如 git commit -m \"第一次提交\"。");
        } else if (!tokens.length) {
            result = ok([], "");
        } else {
            result = runTokens(next, tokens);
        }
        return { state: next, result };
    }

    function runAll(state, lines) {
        let current = state;
        for (const line of lines) {
            const { state: next, result } = execute(current, line);
            if (!result.ok && !result.conflict) {
                throw new Error(`課程準備指令失敗：${line}（${result.lines.join(" / ")}）`);
            }
            current = next;
        }
        return current;
    }

    // ---------- 畫面資料 ----------

    function view(state) {
        const repo = state.repo;
        const work = Object.keys(state.files).sort().map((name) => {
            const content = state.files[name];
            let kind = "plain";
            if (repo) {
                if (repo.merge && repo.merge.conflicts.includes(name)) {
                    kind = "conflict";
                } else if (!(name in repo.index)) {
                    kind = "untracked";
                } else if (repo.index[name] !== content) {
                    kind = "modified";
                } else {
                    kind = "clean";
                }
            }
            return { name, ver: content, kind };
        });
        if (repo) {
            Object.keys(repo.index).filter((name) => !(name in state.files)).forEach((name) => work.push({ name, ver: repo.index[name], kind: "deleted" }));
            work.sort((a, b) => (a.name < b.name ? -1 : 1));
        }
        const result = { initialized: Boolean(repo), dir: state.dir, prompt: prompt(state), work, stage: null, local: null, remote: null };
        if (repo) {
            const id = headId(repo);
            const head = treeOf(state, id);
            result.stage = keysOf(head, repo.index).map((name) => {
                let kind = "same";
                if (!(name in repo.index)) {
                    kind = "deleted";
                } else if (!(name in head)) {
                    kind = "new";
                } else if (head[name] !== repo.index[name]) {
                    kind = "modified";
                }
                return { name, ver: name in repo.index ? repo.index[name] : head[name], kind };
            });
            const tracked = repo.upstream[repo.head] ? repo.tracking[`origin/${repo.head}`] || null : null;
            result.local = {
                branch: repo.head,
                commit: id ? { id, msg: state.objects[id].msg } : null,
                count: id ? ancestors(state, id).size : 0,
                branches: Object.keys(repo.branches).length,
                files: Object.keys(head).sort().map((name) => ({ name, ver: head[name] })),
                upstream: repo.upstream[repo.head] ? `origin/${repo.head}` : null,
                ahead: repo.upstream[repo.head] ? countOnly(state, id, tracked) : 0,
                behind: repo.upstream[repo.head] ? countOnly(state, tracked, id) : 0,
                merge: repo.merge ? { name: repo.merge.name, conflicts: repo.merge.conflicts.slice() } : null
            };
        }
        if (state.remote && (repo ? repo.remoteUrl : true)) {
            const known = new Set();
            if (repo) {
                [...Object.values(repo.branches), ...Object.values(repo.tracking)].filter(Boolean).forEach((id) => ancestors(state, id).forEach((item) => known.add(item)));
            }
            const main = state.remote.branches.main || null;
            result.remote = {
                url: repo && repo.remoteUrl ? repo.remoteUrl : state.remote.url,
                connected: Boolean(repo && repo.remoteUrl),
                branches: Object.entries(state.remote.branches).sort(([a], [b]) => (a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b))).map(([name, id]) => ({ name, id, msg: state.objects[id].msg, author: state.objects[id].author })),
                files: Object.entries(treeOf(state, main)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, ver]) => ({ name, ver })),
                unfetched: repo ? Object.values(state.remote.branches).reduce((total, id) => total + [...ancestors(state, id)].filter((item) => !known.has(item)).length, 0) : 0
            };
        }
        return result;
    }

    // 提交圖：本機分支與遠端追蹤分支看得到的提交，依建立順序由左到右，每個分支一條橫線。
    function graph(state) {
        const repo = state.repo;
        if (!repo) {
            return { nodes: [], lanes: [], edges: [] };
        }
        const visible = new Set();
        const tips = [...Object.values(repo.branches), ...Object.values(repo.tracking)].filter(Boolean);
        tips.forEach((id) => ancestors(state, id).forEach((item) => visible.add(item)));
        const commits = [...visible].map((id) => state.objects[id]).sort((a, b) => a.seq - b.seq);
        const lanes = ["main"];
        commits.forEach((commit) => {
            if (!lanes.includes(commit.lane)) {
                lanes.push(commit.lane);
            }
        });
        const used = lanes.filter((lane) => commits.some((commit) => commit.lane === lane));
        const nodes = commits.map((commit, index) => {
            const refs = [];
            Object.entries(repo.branches).forEach(([name, id]) => {
                if (id === commit.id) {
                    refs.push({ label: name, kind: name === repo.head ? "head" : "branch" });
                }
            });
            refs.sort((a, b) => (a.kind === "head" ? -1 : b.kind === "head" ? 1 : a.label.localeCompare(b.label)));
            Object.entries(repo.tracking).forEach(([name, id]) => {
                if (id === commit.id) {
                    refs.push({ label: name, kind: "remote" });
                }
            });
            return { id: commit.id, msg: commit.msg, author: commit.author, x: index, lane: used.indexOf(commit.lane), laneName: commit.lane, parents: commit.parents.slice(), refs };
        });
        const position = new Map(nodes.map((node) => [node.id, node]));
        const edges = [];
        nodes.forEach((node) => node.parents.forEach((parent) => {
            if (position.has(parent)) {
                edges.push({ from: parent, to: node.id });
            }
        }));
        return { nodes, lanes: used, edges, unborn: !headId(repo) };
    }

    // ---------- 課程 ----------

    const LESSONS = [
        {
            id: "first-commit",
            title: "第一次提交",
            summary: "建立儲存庫，把檔案從工作目錄一路送進儲存庫。",
            learned: ["git init", "git status", "git add", "git commit -m", "git log"],
            setup: [],
            steps: [
                { cmd: "git init", say: "先把這個空資料夾變成 Git 儲存庫。看右邊：「本機儲存庫」出現了，暫存區也準備好了。" },
                { cmd: "touch README.md", say: "新增一個檔案。touch 不是 Git 指令，是模擬你在編輯器裡建立檔案。它會出現在「工作目錄」，標成「未追蹤」：Git 看到了，但還沒開始管它。" },
                { cmd: "git status", say: "隨時想知道現況就打 git status，這是最常用的指令。它不會改任何東西。" },
                { cmd: "git add README.md", say: "把檔案放進暫存區：意思是「下一次提交要包含它」。注意箭頭從工作目錄流到暫存區。", match: /^git add (README\.md|\.|-A)$/ },
                { cmd: "git commit -m \"建立 README\"", say: "提交：把暫存區拍成快照，存進儲存庫。-m 後面是這次改了什麼的說明。下面的提交圖會長出第一個點。", match: /^git commit -m .+/ },
                { cmd: "git log --oneline", say: "看歷史紀錄。每個提交都有一個編號，括號裡的 HEAD -> main 表示你現在在 main 分支的這個提交上。", match: /^git log( --oneline)?$/ }
            ]
        },
        {
            id: "change-restore",
            title: "修改與還原",
            summary: "看懂三個區域的版本差異，學會比較與反悔。",
            learned: ["git diff", "git diff --staged", "git restore", "git restore --staged"],
            setup: ["git init", "touch README.md", "git add .", "git commit -m \"建立 README\""],
            steps: [
                { cmd: "edit README.md", say: "修改 README.md（模擬存檔）。看右邊：工作目錄變成新版本，暫存區和儲存庫還是舊的，所以標成「已修改」。" },
                { cmd: "git diff", say: "git diff 比較「工作目錄」和「暫存區」，也就是改了還沒 add 的部分。" },
                { cmd: "git add README.md", say: "放進暫存區。現在暫存區和工作目錄一樣了，但和儲存庫不同。", match: /^git add (README\.md|\.|-A)$/ },
                { cmd: "git diff", say: "再打一次 git diff：什麼都沒有！因為已經 add 了，工作目錄和暫存區一樣。" },
                { cmd: "git diff --staged", say: "要看已經 add 的變更，要加 --staged：比較「暫存區」和「最新提交」。", match: /^git diff --(staged|cached)$/ },
                { cmd: "git commit -m \"更新 README\"", say: "提交，三區又一致了。", match: /^git commit -m .+/ },
                { cmd: "edit README.md", say: "又改了一次，但這次改壞了，想放棄。" },
                { cmd: "git restore README.md", say: "git restore 用暫存區的版本蓋回工作目錄。小心：沒提交過的修改丟了就找不回來。", match: /^git (restore|checkout) (-- )?README\.md$/ },
                { cmd: "touch notes.txt", say: "新增一個筆記檔，等一下示範「add 錯了怎麼辦」。" },
                { cmd: "git add .", say: "用 git add . 一次加入全部，結果 notes.txt 也被加進去了。", match: /^git add (\.|-A|notes\.txt)$/ },
                { cmd: "git restore --staged notes.txt", say: "把 notes.txt 從暫存區拿出來（取消 add）。檔案還在工作目錄，只是不會被提交。", match: /^git restore (--staged|-S) notes\.txt$/ }
            ]
        },
        {
            id: "branch-merge",
            title: "分支與合併",
            summary: "開分支做新功能，做完合併回 main。",
            learned: ["git branch", "git switch", "git merge", "git branch -d"],
            setup: ["git init", "touch README.md", "git add .", "git commit -m \"建立 README\""],
            steps: [
                { cmd: "git branch feature", say: "建立 feature 分支。分支只是一個指向提交的標籤，所以建立分支幾乎不花成本。提交圖上同一個點多了 feature 標籤。" },
                { cmd: "git switch feature", say: "切換到 feature。HEAD（你現在的位置）改指向 feature。也可以用舊指令 git checkout feature。", match: /^git (switch|checkout) feature$/ },
                { cmd: "touch login.js", say: "在 feature 上開發新功能：新增 login.js。" },
                { cmd: "git add .", say: "加入暫存區。", match: /^git add (login\.js|\.|-A)$/ },
                { cmd: "git commit -m \"新增登入功能\"", say: "提交。提交圖上 feature 多了一個點，main 還留在原地。", match: /^git commit -m .+/ },
                { cmd: "git switch main", say: "回到 main。注意工作目錄的 login.js 不見了：因為它只存在 feature 分支上。別擔心，檔案沒有被刪掉。", match: /^git (switch|checkout) main$/ },
                { cmd: "git merge feature", say: "把 feature 合併進 main。main 自己沒有新提交，所以是 Fast-forward：main 標籤直接往前移。login.js 回來了。" },
                { cmd: "git branch -d feature", say: "功能合併完，刪掉 feature 標籤。提交還在，main 已經包含它們。" }
            ]
        },
        {
            id: "conflict",
            title: "解決衝突",
            summary: "兩個分支改到同一個檔案時，自己決定要留什麼。",
            learned: ["git commit -am", "合併衝突", "git merge --abort"],
            setup: ["git init", "touch README.md", "git add .", "git commit -m \"建立 README\"", "git switch -c feature", "edit README.md", "git commit -am \"feature 改 README\"", "git switch main"],
            steps: [
                { cmd: "edit README.md", say: "已經幫你準備好：feature 分支改過 README.md。現在你在 main 也改同一個檔案。" },
                { cmd: "git commit -am \"main 改 README\"", say: "-am ＝ -a 加 -m：自動把「已追蹤檔案」的修改 add 進來再提交，省一步。看提交圖：main 和 feature 分岔成兩條線了。", match: /^git commit (-am|-a -m|-m .+ -a) .+/ },
                { cmd: "git merge feature", say: "合併 feature：兩邊都改了 README.md，Git 沒辦法自動決定，出現衝突（紅字是正常的）。", fail: true },
                { cmd: "git status", say: "看狀態：README.md 是 both modified（兩邊都改了）。合併暫停中，等你處理。" },
                { cmd: "cat README.md", say: "看一下檔案內容：Git 把兩邊的版本都放進去，用 <<<<<<< ======= >>>>>>> 隔開。" },
                { cmd: "edit README.md", say: "打開檔案，決定要留哪一邊（或兩邊都留），刪掉衝突標記後存檔。" },
                { cmd: "git add README.md", say: "用 git add 告訴 Git：「這個衝突我解決了」。", match: /^git add (README\.md|\.|-A)$/ },
                { cmd: "git commit -m \"合併 feature\"", say: "提交，完成合併。這個合併提交有兩個父提交，提交圖上兩條線會合了。（也可以只打 git commit，用預設說明。）", match: /^git commit( -m .+)?$/ }
            ]
        },
        {
            id: "remote-sync",
            title: "推送與同步",
            summary: "把提交推到 GitHub，和同事的變更同步。",
            learned: ["git remote add", "git push -u", "git pull", "推送被拒絕"],
            setup: ["git init", "touch README.md", "git add .", "git commit -m \"建立 README\""],
            steps: [
                { cmd: "git remote add origin https://github.com/you/demo.git", say: "假設你已經在 GitHub 建好一個空的儲存庫。先告訴 Git 遠端網址，取名 origin（大家都這樣取）。", match: /^git remote add origin \S+$/ },
                { cmd: "git push -u origin main", say: "第一次推送。-u 會記住 main 對應 origin/main，以後只要打 git push。看右邊：遠端有內容了。", match: /^git push (-u|--set-upstream) origin main$/ },
                { cmd: "teammate", say: "teammate 不是 Git 指令，是模擬同事在他的電腦提交並推送。遠端的 main 現在比你新，但你的電腦還不知道。", match: /^teammate( \S+)?$/ },
                { cmd: "edit README.md", say: "你這邊也在工作：修改 README.md。" },
                { cmd: "git commit -am \"更新 README\"", say: "提交到本機。", match: /^git commit (-am|-a -m|-m .+ -a) .+/ },
                { cmd: "git push", say: "推送……被拒絕了！因為遠端有你沒有的提交（同事的），直接推會蓋掉他的工作。", fail: true, match: /^git push( origin main)?$/ },
                { cmd: "git pull", say: "git pull ＝ fetch（下載）＋ merge（合併）。同事改的是別的檔案，Git 會自動合併並建立合併提交。", match: /^git pull( origin main)?$/ },
                { cmd: "git push", say: "再推一次，這次成功了。養成習慣：推之前先 pull。", match: /^git push( origin main)?$/ }
            ]
        },
        {
            id: "clone-flow",
            title: "加入現有專案",
            summary: "clone 下載專案，開分支修改再推上去。",
            learned: ["git clone", "git switch -c", "git push -u origin 分支", "git fetch"],
            setup: ["git init", "touch README.md app.js", "git add .", "git commit -m \"專案開始\"", "edit app.js", "git commit -am \"加入購物車\"", "git remote add origin https://github.com/team/shop.git", "git push -u origin main", "@forget"],
            steps: [
                { cmd: "git clone https://github.com/team/shop.git", say: "你剛加入團隊，專案已經在 GitHub 上了。用 git clone 把整個專案和完整歷史下載下來，origin 也會自動設好。", match: /^git clone \S+$/ },
                { cmd: "git switch -c fix-typo", say: "不要直接在 main 上改。用 git switch -c 建立分支並切過去，一個指令做兩件事。", match: /^git (switch -c|checkout -b) fix-typo$/ },
                { cmd: "edit app.js", say: "修正 app.js 裡的錯字。" },
                { cmd: "git commit -am \"修正錯字\"", say: "提交。", match: /^git commit (-am|-a -m|-m .+ -a) .+/ },
                { cmd: "git push -u origin fix-typo", say: "把分支推上去。實務上接著會到 GitHub 開 Pull Request，請同事檢查後再合併。", match: /^git push (-u|--set-upstream) origin fix-typo$/ },
                { cmd: "teammate", say: "這時候同事把別的修改推到了 main（模擬）。", match: /^teammate( \S+)?$/ },
                { cmd: "git fetch", say: "git fetch 只下載、不合併：提交圖上的 origin/main 往前了，但你的 main 和工作目錄都沒動。適合先看看別人改了什麼。" },
                { cmd: "git switch main", say: "回到 main。git status 的訊息會告訴你：main 落後 origin/main 1 個提交。", match: /^git (switch|checkout) main$/ },
                { cmd: "git pull", say: "把遠端的新提交合併進來。main 沒有自己的新提交，所以是 Fast-forward。" }
            ]
        }
    ];

    function lessonById(id) {
        return LESSONS.find((lesson) => lesson.id === id) || null;
    }

    function lessonState(lesson) {
        let state = createState();
        for (const line of lesson.setup) {
            // @forget：清掉本機，只留遠端，給 clone 課程用。
            state = line === "@forget" ? { ...copy(state), repo: null, files: {}, dir: "demo" } : runAll(state, [line]);
        }
        return state;
    }

    function stepMatches(step, line, result) {
        const normalized = normalize(line);
        const matched = step.match ? step.match.test(normalized) : normalized === normalize(step.cmd);
        if (!matched) {
            return false;
        }
        return step.fail ? !result.ok : result.ok;
    }

    return {
        CONFLICT,
        LESSONS,
        createState,
        tokenize,
        normalize,
        execute,
        runAll,
        statusOf,
        view,
        graph,
        prompt,
        lessonById,
        lessonState,
        stepMatches
    };
});
