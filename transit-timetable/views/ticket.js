// 版面 5「車票卡滑動」：每班、每個方向一張車票，左右滑切換，沿線各站印在票面。
(function () {
    "use strict";
    window.TransitViews.ticket = function (h) {
        const { core, esc, icon, sys, paint, lineText, btn, tag, stops, count } = h;
        const { title, at, route: legName, times, depart, walkRow, walkText, noticeBox, empty, noPlan, back, legTabs, arriveText, waitOf, freqCard, freqRow, swipe, hourText, minutes } = window.TransitViews.common(h);
        const face = (top, bottom) => `<div class="stub">${top}</div><div class="tear" aria-hidden="true"></div><div class="face">${bottom}</div>`;
        const ends = (from, a, to, b) => `<div class="ends"><div><b>${a}</b><span class="small muted">${esc(from)}</span></div>${icon.right}<div><b>${b}</b><span class="small muted">${esc(to)}</span></div></div>`;
        const figure = (minutes, word, extra = "") => { const c = count(minutes); return `<div class="line"><b class="figure${c.long ? " long" : ""}">${c.text}</b><b class="grow">${word || c.unit}</b>${extra}</div>`; };

        return {
            table({ hours, state, hour }) {
                return swipe("hour", hours.map((item) => [item.hour, face(
                    `<div class="line"><b class="figure">${hourText(item.hour)}</b><b class="grow">時</b><span class="muted">${item.rows.length} 班</span></div>`, minutes(item.rows, state)
                )]), hours.findIndex((item) => item.hour === hour));
            },
            route({ legs, trips, picked, notice, name }) {
                if (!picked) return empty(legs);
                const cards = trips.map((trip) => [trip.id, face(
                    `<div class="line small"><b class="grow">${name}</b><span class="muted nowrap">全程 ${core.duration(trip.arr - trip.dep)}</span></div>${figure(h.left(trip.dep))}${ends(core.station(legs[0].from).name, depart(trip.legs[0]), core.station(legs[legs.length - 1].to).name, at(trip.arr))}`,
                    legs.map((leg, i) => (i ? walkRow(walkText(legs, i)) : "") + btn("seg", i, `<span class="line">${sys(leg.from)}<b class="grow">${legName(leg)}</b>${h.delay(trip.legs[i])}<span class="nowrap">${times(trip.legs[i])}</span></span>`, "print")).join("")
                )]);
                return `${noticeBox(notice)}${swipe("trip", cards, trips.indexOf(picked))}<div class="actions">${h.bell(picked.dep, picked)}</div>`;
            },
            plan({ legs, result, chosen, before, after, notice, name }) {
                if (!chosen) return notice + noPlan;
                const cards = result.options.map((o, i) => [i, face(
                    `<div class="line small"><b class="grow">${o.name}${h.dayWord(o.leave)}</b><b class="nowrap ${o.late > 0 ? "bad" : "good"}">${h.lateText(o.late)}</b></div><div class="line"><b class="figure">${at(o.leave)}</b><b class="grow">${o.name === "建議班次" ? "最晚出門" : "出門"}</b></div><div class="line"><span class="grow muted">${name}</span><b class="nowrap">${at(o.end)} 到目的地</b></div>`,
                    `${walkRow(`步行 ${before} 分到車站`)}${legs.map((leg, k) => `${k ? walkRow(walkText(legs, k), h.wait(legs, o, k)) : ""}<div class="line print">${sys(leg.from)}<b class="grow">${legName(leg)}</b>${h.delay(o.legs[k])}<span class="nowrap">${times(o.legs[k])}</span></div>`).join("")}${walkRow(`步行 ${after} 分到目的地`)}`
                )]);
                return `${notice}${swipe("option", cards, result.options.indexOf(chosen))}<div class="actions">${h.bell(chosen.leave, chosen)}</div>`;
            },
            segment({ legs, leg, trip, rows, card }) {
                const head = `${back}${legTabs(legs, leg)}${leg ? `<p class="page-note">${arriveText(legs, leg, trip)}</p>` : ""}`;
                if (rows[0]?.freq) return head + freqRow(rows[0]);
                const keys = rows.map(core.eventKey);
                const index = keys.includes(card) ? keys.indexOf(card) : Math.max(0, rows.findIndex((row) => row.pick));
                return head + swipe("card", rows.map((row, i) => [keys[i], face(
                    `<div class="line small">${sys(legs[leg].from)}<b class="grow">${esc(core.eventName(row))}</b><span class="pick">${row.pick ? "接好的這班" : ""}</span></div>${row.margin ? `<div class="line"><b class="figure">${row.gap}</b><b class="grow">分可轉乘</b>${h.delay(row)}${tag(row.margin)}</div>` : h.left(row.dep) < 0 ? `<b class="figure long">${waitOf(row)}</b>` : figure(h.left(row.dep), "", h.delay(row))}${ends(core.station(legs[leg].from).name, at(row.dep), core.station(legs[leg].to).name, at(row.arr))}`,
                    `${h.planned(row) ? `<p class="small muted">${h.planned(row)}</p>` : ""}${stops(row, legs[leg].to)}${row.pick ? "" : btn("rebook", keys[i], "改搭這班，後面重新接", "more")}`
                )]), index);
            },
            board({ groups, station, card }) {
                const index = Math.max(0, groups.findIndex((group) => group.dir === card));
                return swipe("card", groups.map((group) => {
                    const [first, ...next] = group.rows;
                    const top = `<div class="line small">${sys(station.id)}<b class="grow"><span class="${lineText(station.id)}">${esc(core.label(station))}</span>　${esc(group.title)}</b></div>`;
                    if (group.freq) return [group.dir, face(top, freqCard(group))];
                    if (!first) return [group.dir, face(top, `<p class="muted">查不到接下來的班次</p>`)];
                    return [group.dir, face(`${top}${figure(h.left(first.dep), h.left(first.dep) >= 60 ? "後開" : "分後開")}<div class="line"><span class="grow">${title(first)}</span><b class="nowrap">${at(first.dep)}</b></div><div class="line small"><span class="muted">接著</span><b class="grow">${next.map((row) => at(row.dep)).join("　")}</b></div>`,
                        `<p class="small muted">這班車沿線各站${h.planned(first)}</p>${stops(first)}`)];
                }), index);
            },
            boardRows: 5
        };
    };
}());
