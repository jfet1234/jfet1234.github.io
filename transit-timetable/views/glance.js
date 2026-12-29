// 版面 2「一眼倒數」：一個超大的數字當主角，其他都是細列，分頁在最下面。
(function () {
    "use strict";
    window.TransitViews.glance = function (h) {
        const { core, esc, sys, paint, lineText, btn, tag, count } = h;
        const { title, full, at, route: legName, depart, walkOf, noticeBox, empty, noPlan, leaveWord, back, legTabs, arriveText, waitOf, detail, freqCard, freqRow, hourText, hourState, minutes } = window.TransitViews.common(h);
        const huge = (minutes) => {
            const c = count(minutes);
            return `<div class="huge${c.long ? " long" : ""}"><b>${c.text}</b>${c.long ? "" : "<span>分</span>"}</div>`;
        };
        const bar = (parts) => `<div class="bar-line" aria-hidden="true">${parts.map(([size, cls]) => `<i class="${cls}" style="flex-grow:${Math.max(size, 1)}"></i>`).join("")}</div>`;
        const ride = (legs, trip) => legs.flatMap((leg, i) => [...(i ? [[trip.legs[i].dep - trip.legs[i - 1].arr, "gap"]] : []), [trip.legs[i].arr - trip.legs[i].dep, paint(leg.from)]]);

        return {
            table({ hours, state }) {
                return hours.map(({ hour, rows }) => `<div class="hour${hourState(hour, state)}"><b class="hour-no">${hourText(hour)}</b><div>${minutes(rows, state)}</div></div>`).join("");
            },
            boardRows: 4,
            route({ legs, trips, picked, more, notice }) {
                if (!picked) return empty(legs);
                return `<div class="two"><div>${noticeBox(notice)}${huge(h.left(picked.dep))}
                    <p class="big-line">${depart(picked.legs[0])} 出發　→　${at(picked.arr)} 抵達</p>${bar(ride(legs, picked))}
                    ${legs.map((leg, i) => btn("seg", i, `<span class="line"><b class="time">${depart(picked.legs[i])}</b>${sys(leg.from)}<span class="grow">${legName(leg)}</span>${h.delay(picked.legs[i])}<span class="muted nowrap">${i ? `走 ${walkOf(legs, i)} 分` : `${picked.legs[i].arr - picked.legs[i].dep} 分`} ›</span></span>`, "thin")).join("")}
                    <div class="actions">${h.bell(picked.dep, picked)}</div></div><div>
                    ${trips.filter((trip) => trip !== picked).slice(0, more ? 5 : 2).map((trip) => btn("trip", trip.id, `<span class="line"><b class="soon">${count(h.left(trip.dep)).full}</b><span class="grow">${at(trip.dep)} → ${at(trip.arr)}</span><span class="muted small nowrap">換這班</span></span>`, "thin")).join("")}
                    ${trips.length > 3 ? btn("more", "", more ? "收起" : "看更多班次", "more") : ""}</div></div>`;
            },
            plan({ legs, result, chosen, before, after, notice }) {
                if (!chosen) return notice + noPlan;
                return `${notice}<p class="over">${leaveWord(chosen)}</p><div class="huge clock"><b>${at(chosen.leave)}</b></div>
                    <p class="big-line">${at(chosen.end)} 到目的地　<span class="${chosen.late > 0 ? "bad" : "good"}">${h.lateText(chosen.late)}</span></p>
                    ${bar([[before, "gap"], ...ride(legs, chosen), [after, "gap"]])}
                    ${legs.map((leg, i) => `<div class="thin line"><b class="time">${depart(chosen.legs[i])}</b>${sys(leg.from)}<span class="grow">到 <span class="${lineText(leg.to)}">${core.station(leg.to).name}</span></span>${h.delay(chosen.legs[i])}${i ? h.wait(legs, chosen, i) : `<span class="muted nowrap">${at(chosen.legs[i].arr)} 到</span>`}</div>`).join("")}
                    <div class="actions">${h.bell(chosen.leave, chosen)}</div>
                    ${result.options.map((o, i) => o === chosen ? "" : btn("option", i, `<span class="line"><b class="soon">${at(o.leave)}</b><span class="grow">${o.name}${h.dayWord(o.leave)}</span><span class="nowrap ${o.late > 0 ? "bad" : "good"}">${h.lateText(o.late)}</span></span>`, "thin")).join("")}`;
            },
            segment({ legs, leg, trip, rows, open }) {
                const main = rows.find((row) => row.pick) || rows[0];
                if (!main || main.freq) return `${back}${legTabs(legs, leg)}${main ? freqRow(main) : ""}`;
                return `${back}${legTabs(legs, leg)}<div class="two"><div>${huge(leg ? main.gap : h.left(main.dep))}
                    <p class="big-line">${leg ? "可以轉乘" : `${at(main.dep)} → ${at(main.arr)}`}　${main.margin ? tag(main.margin) : ""}</p>${leg ? `<p class="center small muted">${arriveText(legs, leg, trip)}</p>` : ""}</div><div>
                    ${rows.map((row) => { const key = core.eventKey(row); return btn("open", key, `<span class="line"><b class="soon">${at(row.dep)}</b><span class="muted nowrap">${row.margin ? `${row.gap} 分` : waitOf(row)}</span><span class="grow pick">${row.pick ? "接好的這班" : ""}</span>${h.delay(row)}${row.margin ? tag(row.margin) : ""}</span>`, "thin", `aria-expanded="${open === key}"`) + (open === key ? detail(row, legs[leg]) : ""); }).join("")}</div></div>`;
            },
            board({ groups, open, more, station, card }) {
                const main = groups.find((group) => group.dir === card) || groups[0];
                const others = groups.filter((group) => group !== main);
                const first = main.rows[0];
                return `<div class="two"><div><p class="over">${sys(station.id)} ${esc(main.title)}</p>
                    ${main.freq ? freqCard(main) : first ? `${huge(h.left(first.dep))}<p class="big-line">${at(first.dep)}　${title(first)}</p>` : `<p class="empty">查不到接下來的班次</p>`}
                    ${others.map((group) => btn("card", group.dir, `<span class="line"><b class="soon">${group.freq ? "" : group.rows[0] ? count(h.left(group.rows[0].dep)).full : "—"}</b><span class="grow">${esc(group.title)}</span><span class="nowrap small">換方向</span></span>`, "turn")).join("")}</div><div>
                    ${main.rows.map((row, i) => { const key = core.eventKey(row); return btn("open", key, `<span class="line"><b class="soon">${count(h.left(row.dep)).full}</b><span class="grow">${title(row)}</span><span class="muted nowrap">${at(row.dep)}</span></span>`, "thin", `aria-expanded="${open === key}"`) + (open === key ? (h.planned(row) ? full(row) : "") + h.stops(row) : ""); }).join("")}
                    ${main.rows.length ? btn("more", "", more ? "收起" : "看 12 班", "more") : ""}</div></div>`;
            }
        };
    };
}());
