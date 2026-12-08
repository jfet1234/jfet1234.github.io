/*
 * 碼表純計算：狀態轉換、經過時間、計圈與時間格式。Node 測試與瀏覽器共用。
 * 狀態只存「累積毫秒」與「這次開始的時間點」，重新整理頁面後也能接著算。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.StopwatchCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const MAX_LAPS = 999;

    function createState() {
        return { running: false, startedAt: 0, accumulated: 0, laps: [] };
    }

    // 從 localStorage 讀回的資料可能不完整或被改過，逐欄檢查後才採用。
    function normalize(raw) {
        const state = createState();
        if (!raw || typeof raw !== "object") {
            return state;
        }
        const finite = (value) => Number.isFinite(value) && value >= 0;
        state.accumulated = finite(raw.accumulated) ? raw.accumulated : 0;
        state.running = raw.running === true && finite(raw.startedAt) && raw.startedAt > 0;
        state.startedAt = state.running ? raw.startedAt : 0;
        if (Array.isArray(raw.laps)) {
            let previous = 0;
            for (const lap of raw.laps.slice(0, MAX_LAPS)) {
                if (!finite(lap) || lap < previous) {
                    break;
                }
                state.laps.push(lap);
                previous = lap;
            }
        }
        return state;
    }

    function elapsed(state, now) {
        if (!state.running) {
            return state.accumulated;
        }
        // 系統時間被往回調時不顯示負數。
        return state.accumulated + Math.max(0, now - state.startedAt);
    }

    function start(state, now) {
        if (state.running) {
            return state;
        }
        return { ...state, running: true, startedAt: now };
    }

    function stop(state, now) {
        if (!state.running) {
            return state;
        }
        return { ...state, running: false, startedAt: 0, accumulated: elapsed(state, now) };
    }

    function toggle(state, now) {
        return state.running ? stop(state, now) : start(state, now);
    }

    // 只在計時中記錄；laps 存的是每圈結束時的總時間。
    function lap(state, now) {
        if (!state.running || state.laps.length >= MAX_LAPS) {
            return state;
        }
        const total = elapsed(state, now);
        const last = state.laps[state.laps.length - 1] || 0;
        if (total <= last) {
            return state;
        }
        return { ...state, laps: [...state.laps, total] };
    }

    // 計時中不能重設，避免誤按把正在跑的時間清掉。
    function reset(state) {
        if (state.running) {
            return state;
        }
        return createState();
    }

    // 回傳由新到舊的圈數列表；兩圈以上才標出最快、最慢。
    function lapRows(laps) {
        const rows = laps.map((total, index) => ({
            index: index + 1,
            total,
            split: total - (index > 0 ? laps[index - 1] : 0),
            mark: ""
        }));
        if (rows.length >= 2) {
            const splits = rows.map((row) => row.split);
            const fastest = Math.min(...splits);
            const slowest = Math.max(...splits);
            if (fastest !== slowest) {
                rows.forEach((row) => {
                    if (row.split === fastest) {
                        row.mark = "fastest";
                    } else if (row.split === slowest) {
                        row.mark = "slowest";
                    }
                });
            }
        }
        return rows.reverse();
    }

    function parts(ms) {
        const value = Math.max(0, Math.floor(ms));
        const centis = Math.floor(value / 10) % 100;
        const totalSeconds = Math.floor(value / 1000);
        return {
            hours: Math.floor(totalSeconds / 3600),
            minutes: Math.floor(totalSeconds / 60) % 60,
            seconds: totalSeconds % 60,
            centis
        };
    }

    const pad = (number) => String(number).padStart(2, "0");

    // 未滿一小時顯示 MM:SS.cc，之後顯示 H:MM:SS.cc。
    function format(ms) {
        const p = parts(ms);
        const clock = p.hours > 0
            ? `${p.hours}:${pad(p.minutes)}:${pad(p.seconds)}`
            : `${pad(p.minutes)}:${pad(p.seconds)}`;
        return { clock, centis: pad(p.centis), text: `${clock}.${pad(p.centis)}` };
    }

    return { MAX_LAPS, createState, normalize, elapsed, start, stop, toggle, lap, reset, lapRows, parts, format };
});
