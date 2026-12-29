// 版面 1「彩色卡片」。只負責排版：資料與動作都由 app.js 的 h 提供，其他版面照同一組函式另外寫。
(function () {
    "use strict";
    window.TransitViews.cards = function (h) {
        const { core, esc, sys, paint, lineText, btn, tag, stops, count } = h;
        const { title, full, at, route: legName, times, walkRow, walkText, noticeBox, empty, noPlan, leaveWord, back, legTabs, arriveText, waitOf, detail, freqCard, freqRow, hourText, hourState, minutes } = window.TransitViews.common(h);

        function big(minutes, small) {
            const c = count(minutes);
            return `<div class="cd-main"><span class="small">${small}</span><span class="num${c.long ? " long" : ""}">${c.text}</span></div>`;
        }

        return {
            table({ hours, state }) {
                return hours.map(({ hour, rows }) => `<div class="hour${hourState(hour, state)}"><b class="hour-no">${hourText(hour)}</b><div>${minutes(rows, state)}</div></div>`).join("");
            },

            route({ legs, trips, picked, more, notice }) {
                if (!picked) return empty(legs);
                const c = count(h.left(picked.dep));
                return `<div class="two"><div>
                    ${noticeBox(notice)}
                    <div class="cd">${big(h.left(picked.dep), c.unit)}
                        <div class="cd-box"><span class="small">出發</span><b>${picked.legs[0].freq ? "約 " : ""}${at(picked.dep)}</b></div>
                        <div class="cd-box"><span class="small">抵達</span><b>${at(picked.arr)}</b></div></div>
                    ${legs.map((leg, i) => (i ? walkRow(walkText(legs, i)) : "")
                        + btn("seg", i, `<span class="line">${sys(leg.from)}<b class="grow">${legName(leg)}</b>${h.delay(picked.legs[i])}<b class="nowrap">${times(picked.legs[i])}</b></span>`, `card seg ${paint(leg.from)}`)).join("")}
                    <div class="actions">${h.bell(picked.dep, picked)}</div>
                </div><div>
                    <h2 class="sub">其他班次</h2>
                    ${trips.slice(0, more ? 6 : 2).map((trip) => btn("trip", trip.id, `<span class="line"><b class="accent nowrap">${count(h.left(trip.dep)).full}</b><span class="grow">${at(trip.dep)} 出發</span><span class="muted nowrap">${at(trip.arr)} 到</span></span>`, `card${trip.dep === picked.dep ? " on" : ""}`, `aria-pressed="${trip.dep === picked.dep}"`)).join("")}
                    ${trips.length > 2 ? btn("more", "", more ? "收起" : "看更多班次", "more") : ""}
                </div></div>`;
            },

            plan({ legs, result, chosen, before, after, notice }) {
                if (!chosen) return notice + noPlan;
                const ok = chosen.late <= 0;
                return `${notice}<div class="cd">
                        <div class="cd-main"><span class="small">${leaveWord(chosen)}</span><span class="num clock">${at(chosen.leave)}</span></div>
                        <div class="cd-box"><span class="small">到目的地</span><b>${at(chosen.end)}</b><span class="small ${ok ? "good" : "bad"}">${h.lateText(chosen.late)}</span></div></div>
                    ${walkRow(`步行 ${before} 分到車站`)}
                    ${legs.map((leg, i) => (i ? walkRow(walkText(legs, i), h.wait(legs, chosen, i)) : "")
                        + `<div class="card seg ${paint(leg.from)}"><span class="line">${sys(leg.from)}<b class="grow">${legName(leg)}</b>${h.delay(chosen.legs[i])}<b class="nowrap">${times(chosen.legs[i])}</b></span></div>`).join("")}
                    ${walkRow(`步行 ${after} 分到目的地`)}
                    <div class="actions">${h.bell(chosen.leave, chosen)}</div>
                    ${result.options.length > 1 ? `<h2 class="sub">其他選擇</h2>` : ""}
                    ${result.options.map((o, i) => o === chosen ? "" : btn("option", i, `<span class="line"><b class="nowrap">${o.name}</b><span class="grow">${h.dayWord(o.leave)} ${at(o.leave)} 出門</span><span class="nowrap ${o.late > 0 ? "bad" : "good"}">${h.lateText(o.late)}</span></span>`, "card")).join("")}`;
            },

            segment({ legs, leg, trip, rows, open }) {
                return `${back}${legTabs(legs, leg)}${leg ? walkRow(arriveText(legs, leg, trip)) : ""}<div class="cols">${rows.map((row) => {
                    if (row.freq) return freqRow(row);
                    const key = core.eventKey(row);
                    const shown = open === key;
                    return `<div class="card seg ${paint(legs[leg].from)}">${btn("open", key, `<span class="line"><b class="time">${at(row.dep)}</b><span class="muted nowrap">→ ${at(row.arr)}</span><span class="grow pick">${row.pick ? "接好的這班" : ""}</span>${h.delay(row)}${row.margin ? tag(row.margin) : `<b class="nowrap">${waitOf(row)}</b>`}</span>`, "fill", `aria-expanded="${shown}"`)}${shown ? detail(row, legs[leg]) : ""}</div>`;
                }).join("")}</div>`;
            },

            board({ groups, open, more, station }) {
                return `<div class="cols">${groups.map((group) => `<section><h2 class="sub line">${sys(station.id)}<span class="grow">${esc(group.title)}</span></h2>
                    ${group.freq ? freqCard(group) : ""}
                    ${group.rows.map((row, i) => {
                        const key = core.eventKey(row);
                        const shown = open === key;
                        return `<div class="card seg ${paint(station.id)}">${btn("open", key, `<span class="line"><b class="accent nowrap wait${i ? "" : " soon"}">${count(h.left(row.dep)).full}</b><span class="grow">${title(row)}</span><span class="muted nowrap">${at(row.dep)}</span></span>`, "fill", `aria-expanded="${shown}"`)}${shown ? (h.planned(row) ? full(row) : "") + stops(row) : ""}</div>`;
                    }).join("")}
                    ${!group.freq && !group.rows.length ? `<div class="card muted">查不到接下來的班次</div>` : ""}</section>`).join("")}</div>
                    ${groups.some((group) => group.rows.length > 2) ? btn("more", "", more ? "收起" : "每個方向看 12 班", "more") : ""}`;
            }
        };
    };
}());
