/*
 * 羽球計分純計算：比賽設定、每球紀錄、局數與比分、發球方與發球位置、報分文字。
 * Node 測試與瀏覽器共用。比賽只存「設定＋每一球誰得分」，其他全部從頭推算，
 * 所以復原就是拿掉最後一球，重新整理後也能接著記。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.BadmintonCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const TEAMS = ["a", "b"];
    const POINT_OPTIONS = [21, 15, 11];
    const GAME_OPTIONS = [3, 1];
    // 平分後最多打到幾分：21 分制 29:29 後先到 30 分；15、11 分制比照 BWF 試行規則。
    const CAP = { 21: 30, 15: 21, 11: 15 };
    const NAME_LIMIT = 16;
    const RALLY_LIMIT = 300;

    function other(team) {
        return team === "a" ? "b" : "a";
    }

    function defaultSettings() {
        return {
            mode: "singles",
            points: 21,
            games: 3,
            deuce: true,
            firstServer: "a",
            names: { a: ["", ""], b: ["", ""] }
        };
    }

    function cleanName(value) {
        return typeof value === "string" ? value.trim().slice(0, NAME_LIMIT) : "";
    }

    // 從 localStorage 讀回的設定可能不完整或被改過，逐欄檢查後才採用。
    function normalizeSettings(raw) {
        const settings = defaultSettings();
        if (!raw || typeof raw !== "object") {
            return settings;
        }
        if (raw.mode === "singles" || raw.mode === "doubles") {
            settings.mode = raw.mode;
        }
        if (POINT_OPTIONS.includes(raw.points)) {
            settings.points = raw.points;
        }
        if (GAME_OPTIONS.includes(raw.games)) {
            settings.games = raw.games;
        }
        if (typeof raw.deuce === "boolean") {
            settings.deuce = raw.deuce;
        }
        if (TEAMS.includes(raw.firstServer)) {
            settings.firstServer = raw.firstServer;
        }
        if (raw.names && typeof raw.names === "object") {
            for (const team of TEAMS) {
                const list = Array.isArray(raw.names[team]) ? raw.names[team] : [];
                settings.names[team] = [cleanName(list[0]), cleanName(list[1])];
            }
        }
        return settings;
    }

    function createMatch(settings, now) {
        return { settings: normalizeSettings(settings), rallies: [], startedAt: now, finishedAt: 0 };
    }

    function normalizeMatch(raw) {
        if (!raw || typeof raw !== "object" || !Array.isArray(raw.rallies)) {
            return null;
        }
        const finite = (value) => Number.isFinite(value) && value >= 0;
        const match = createMatch(raw.settings, finite(raw.startedAt) ? raw.startedAt : 0);
        for (const rally of raw.rallies.slice(0, RALLY_LIMIT)) {
            if (!rally || !TEAMS.includes(rally.w) || !finite(rally.t)) {
                break;
            }
            // 比賽已經結束還有多的球，代表資料被改過，後面的不採用。
            if (summarize(match).winner) {
                break;
            }
            match.rallies.push({ w: rally.w, t: rally.t });
        }
        if (summarize(match).winner) {
            match.finishedAt = finite(raw.finishedAt) && raw.finishedAt > 0
                ? raw.finishedAt
                : match.rallies[match.rallies.length - 1].t;
        }
        return match;
    }

    function capOf(settings) {
        return settings.deuce ? CAP[settings.points] : settings.points;
    }

    function gameWinner(score, settings) {
        const cap = capOf(settings);
        for (const team of TEAMS) {
            const mine = score[team];
            const theirs = score[other(team)];
            if (mine >= cap) {
                return team;
            }
            if (mine >= settings.points && (!settings.deuce || mine - theirs >= 2)) {
                return team;
            }
        }
        return null;
    }

    function gamesToWin(settings) {
        return Math.ceil(settings.games / 2);
    }

    // 局中休息與決勝局換邊的分數：21 分制是 11 分，其他分制取一半。
    function intervalAt(settings) {
        return Math.ceil(settings.points / 2);
    }

    function isDecider(index, settings) {
        return settings.games > 1 && index === settings.games - 1;
    }

    /*
     * 從每一球推算整場比賽。回傳：
     * games：每一局 { a, b, winner, firstServer, startedAt, endedAt }（最後一局可能進行中）
     * current：目前這一局的索引；server：下一球誰發；serveCourt：發球方站右區或左區
     * won：各隊已贏局數；winner：整場勝方或 null；switched：決勝局是否已在中段換邊
     */
    function summarize(match) {
        const settings = match.settings;
        const games = [];
        let game = { a: 0, b: 0, winner: null, firstServer: settings.firstServer, startedAt: match.startedAt, endedAt: 0, rallies: 0 };
        games.push(game);
        const won = { a: 0, b: 0 };
        let winner = null;
        let server = settings.firstServer;
        for (const rally of match.rallies) {
            if (winner) {
                break;
            }
            game[rally.w] += 1;
            game.rallies += 1;
            server = rally.w;
            const result = gameWinner(game, settings);
            if (result) {
                game.winner = result;
                game.endedAt = rally.t;
                won[result] += 1;
                if (won[result] >= gamesToWin(settings)) {
                    winner = result;
                } else {
                    // 上一局的勝方在下一局先發球。
                    game = { a: 0, b: 0, winner: null, firstServer: result, startedAt: rally.t, endedAt: 0, rallies: 0 };
                    games.push(game);
                    server = result;
                }
            }
        }
        const current = games.length - 1;
        const live = games[current];
        const half = intervalAt(settings);
        return {
            games,
            current,
            won,
            winner,
            server,
            serveCourt: live[server] % 2 === 0 ? "right" : "left",
            decider: isDecider(current, settings),
            switched: isDecider(current, settings) && (live.a >= half || live.b >= half)
        };
    }

    // 這一局開始時誰在左邊：每局換邊，所以奇數局和第一局相反；決勝局到中段再換一次。
    function leftTeam(summary, firstLeft) {
        let left = summary.current % 2 === 0 ? firstLeft : other(firstLeft);
        if (summary.switched) {
            left = other(left);
        }
        return left;
    }

    function addRally(match, team, now) {
        if (!TEAMS.includes(team) || summarize(match).winner) {
            return match;
        }
        const rallies = match.rallies.concat({ w: team, t: now });
        const next = { ...match, rallies };
        if (summarize(next).winner) {
            next.finishedAt = now;
        }
        return next;
    }

    function undo(match) {
        if (match.rallies.length === 0) {
            return match;
        }
        return { ...match, rallies: match.rallies.slice(0, -1), finishedAt: 0 };
    }

    // 某一隊再得 1 分就贏下這一局（局點）或整場（賽點）。
    function pointStatus(summary, settings, team) {
        if (summary.winner) {
            return "";
        }
        const live = summary.games[summary.current];
        const score = { a: live.a, b: live.b };
        score[team] += 1;
        if (gameWinner(score, settings) !== team) {
            return "";
        }
        return summary.won[team] + 1 >= gamesToWin(settings) ? "match" : "game";
    }

    /*
     * 剛打完的這一球帶出的事件，給畫面提示與語音報分用：
     * matchEnd（整場結束）、gameEnd（一局結束）、interval（局中休息）、changeEnds（決勝局換邊）。
     */
    function eventsAfter(before, after, settings) {
        const events = [];
        if (after.winner && !before.winner) {
            events.push("matchEnd");
            return events;
        }
        if (after.current > before.current) {
            events.push("gameEnd");
            return events;
        }
        const half = intervalAt(settings);
        const prev = before.games[before.current];
        const live = after.games[after.current];
        const reached = Math.max(live.a, live.b) === half && Math.max(prev.a, prev.b) === half - 1;
        if (reached && settings.points >= 15) {
            events.push("interval");
        }
        if (after.switched && !before.switched) {
            events.push("changeEnds");
        }
        return events;
    }

    function teamName(settings, team) {
        const names = settings.names[team].filter(Boolean);
        const count = settings.mode === "doubles" ? 2 : 1;
        const used = names.slice(0, count);
        if (used.length === 0) {
            return team === "a" ? "A 隊" : "B 隊";
        }
        return used.join("／");
    }

    // 報分照裁判慣例：發球方的分數先講；平手時講「平」。
    function callScore(summary, settings) {
        const live = summary.games[summary.current];
        const server = summary.server;
        const mine = live[server];
        const theirs = live[other(server)];
        let text = mine === theirs ? `${mine} 平` : `${mine} 比 ${theirs}`;
        const status = pointStatus(summary, settings, server);
        if (status === "match") {
            text += "，賽點";
        } else if (status === "game") {
            text += "，局點";
        }
        return text;
    }

    const GAME_LABELS = ["第一局", "第二局", "第三局"];

    function gameLabel(index, settings) {
        if (isDecider(index, settings)) {
            return "決勝局";
        }
        return settings.games === 1 ? "比賽" : GAME_LABELS[index] || `第 ${index + 1} 局`;
    }

    function announce(events, summary, settings) {
        if (events.includes("matchEnd")) {
            const last = summary.games[summary.games.length - 1];
            const w = summary.winner;
            const result = settings.games > 1 ? `局數 ${summary.won[w]} 比 ${summary.won[other(w)]}` : `${last[w]} 比 ${last[other(w)]}`;
            return `比賽結束，${teamName(settings, w)}獲勝，${result}`;
        }
        if (events.includes("gameEnd")) {
            const ended = summary.games[summary.current - 1];
            const w = ended.winner;
            return `${gameLabel(summary.current - 1, settings)}結束，${teamName(settings, w)} ${ended[w]} 比 ${ended[other(w)]} 獲勝`;
        }
        let text = callScore(summary, settings);
        if (events.includes("interval")) {
            text += "，局中休息";
        }
        if (events.includes("changeEnds")) {
            text += "，交換場地";
        }
        return text;
    }

    function formatDuration(ms) {
        const total = Math.max(0, Math.floor(ms / 1000));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const seconds = total % 60;
        const pad = (value) => String(value).padStart(2, "0");
        return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
    }

    return {
        TEAMS,
        POINT_OPTIONS,
        GAME_OPTIONS,
        other,
        defaultSettings,
        normalizeSettings,
        createMatch,
        normalizeMatch,
        capOf,
        gameWinner,
        gamesToWin,
        intervalAt,
        summarize,
        leftTeam,
        addRally,
        undo,
        pointStatus,
        eventsAfter,
        teamName,
        callScore,
        gameLabel,
        announce,
        formatDuration
    };
});
