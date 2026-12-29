// 版面 4「總覽儀表板」：主路線一張深藍大卡，其他路線與收藏站排成格子，一屏看完。
(function () {
    "use strict";
    window.TransitViews.dashboard = function (h) {
        const { core, esc, icon, sys, paint, lineText, btn, tag, stops, count } = h;
        const { title, full, at, names, route: legName, depart, walkOf, walkText, noticeBox, empty, noPlan, leaveWord, back, legTabs, arriveText, waitOf, detail, freqCard, freqRow, hourText, hourState, minutes } = window.TransitViews.common(h);
        const wait = (row) => row ? count(h.left(row.dep)).full : "—";

        return {
            table({ hours, state, hour }) {
                const most = Math.max(...hours.map((item) => item.rows.length));
                const main = hours.find((item) => item.hour === hour);
                return `<div class="tile wide hour now"><div class="line"><b class="figure grow">${hourText(hour)} 時</b><span class="muted small">${main.rows.length} 班</span></div>${minutes(main.rows, state)}</div>
                    <div class="hour-grid">${hours.map((item) => btn("hour", item.hour, `<b>${hourText(item.hour)}</b><span class="small muted">${item.rows.length} 班</span><i style="width:${Math.round(item.rows.length / most * 100)}%"></i>`, `tile${item.hour === hour ? " on" : ""}${hourState(item.hour, state)}`, `aria-pressed="${item.hour === hour}" aria-label="${hourText(item.hour)} 時，${item.rows.length} 班"`)).join("")}</div>`;
            },
            ownRoutes: true,
            route({ legs, trips, picked, notice }) {
                const all = h.overview();
                const hero = picked ? `<div class="hero"><div class="line"><span class="figure">${count(h.left(picked.dep)).text}</span><span class="grow">${count(h.left(picked.dep)).unit}</span><b class="nowrap">${at(picked.dep)} → ${at(picked.arr)}</b></div>
                    <div class="hero-legs">${legs.map((leg, i) => (i ? `<span class="hero-walk">${icon.walk}${walkOf(legs, i)} 分</span>` : "") + btn("seg", i, `<b>${depart(picked.legs[i])}</b> ${sys(leg.from)} ›${h.delay(picked.legs[i])}`, "", `aria-label="${names(leg)} 的班次"`)).join("")}</div></div>` : `<div class="wide">${empty(legs)}</div>`;
                return `${noticeBox(notice)}<div class="grid">${hero}
                    ${trips.filter((trip) => trip !== picked).slice(0, 2).map((trip) => btn("trip", trip.id, `<span class="line small muted"><span class="grow">換這班</span>${at(trip.arr)} 到</span><span class="line"><b class="figure grow">${at(trip.dep)}</b><span class="nowrap small">${wait(trip)}</span></span>`, "tile")).join("")}
                    ${picked ? `<div class="wide actions">${h.bell(picked.dep, picked)}</div>` : ""}
                    ${all.routes.length ? `<h2 class="sub wide">其他路線</h2>` : ""}${all.routes.map((item) => btn("route", item.id, `<span class="line"><b class="grow">${esc(item.name)}</b>${item.trip ? `<span class="muted nowrap">${at(item.trip.dep)} → ${at(item.trip.arr)}</span><b class="accent nowrap">${wait(item.trip)}</b>` : `<span class="muted">查不到班次</span>`}</span>`, "tile wide")).join("")}
                    ${all.stations.length ? `<h2 class="sub wide">收藏站點</h2>` : ""}${all.stations.map(({ station, groups }) => btn("go", station.id, `<span class="line small">${sys(station.id)}<b class="grow ${lineText(station.id)}">${esc(core.label(station))}</b></span>${groups.map((group) => `<span class="line small"><span class="grow muted">${esc(group.title)}</span><b class="nowrap">${group.freq ? group.freq === "closed" ? "—" : `約 ${group.freq.max} 分` : wait(group.rows[0])}</b>${h.delay(group.rows[0])}</span>`).join("")}`, "tile")).join("")}</div>`;
            },
            plan({ legs, result, chosen, before, after, notice }) {
                if (!chosen) return notice + noPlan;
                return `${notice}<div class="grid"><div class="hero"><div class="line"><b class="grow">${leaveWord(chosen)}</b><span class="nowrap">${h.lateText(chosen.late)}</span></div><div class="line"><span class="figure grow">${at(chosen.leave)}</span><b class="nowrap">${at(chosen.end)} 到目的地</b></div></div>
                    ${legs.map((leg, i) => `${i ? `<div class="tile wide"><div class="line">${icon.walk}<span class="grow">轉乘${walkText(legs, i)}</span>${h.wait(legs, chosen, i)}</div></div>` : ""}<div class="tile wide"><div class="line">${sys(leg.from)}<b class="grow">${legName(leg)}</b>${h.delay(chosen.legs[i])}<span class="nowrap">${depart(chosen.legs[i])} – ${at(chosen.legs[i].arr)}</span></div></div>`).join("")}
                    ${result.options.map((o, i) => o === chosen ? "" : btn("option", i, `<span class="line small"><b class="grow">${o.name}</b>出門</span><b class="figure">${at(o.leave)}</b><span class="line small ${o.late > 0 ? "bad" : "good"}">${h.lateText(o.late)}${h.dayWord(o.leave)}</span>`, "tile")).join("")}
                    <p class="wide small muted center">含步行：到車站 ${before} 分、到目的地 ${after} 分</p><div class="wide actions">${h.bell(chosen.leave, chosen)}</div></div>`;
            },
            segment({ legs, leg, trip, rows, open }) {
                return `${back}${legTabs(legs, leg)}<div class="grid">${leg ? `<div class="hero"><b class="line">${arriveText(legs, leg, trip)}</b></div>` : ""}${rows.map((row) => {
                    if (row.freq) return `<div class="wide">${freqRow(row)}</div>`;
                    const key = core.eventKey(row);
                    const shown = open === key;
                    return `<div class="tile${row.pick ? " on" : ""}${shown ? " wide" : ""}">${btn("open", key, `<span class="line"><b class="figure grow">${at(row.dep)}</b><span class="pick">${row.pick ? "接好" : ""}</span></span><span class="line small"><span class="grow muted">${at(row.arr)}</span>${row.margin ? tag(row.margin) : waitOf(row)}</span>${h.delay(row)}`, "fill", `aria-expanded="${shown}"`)}${shown ? detail(row, legs[leg]) : ""}</div>`;
                }).join("")}</div>`;
            },
            board({ groups, open, more, station }) {
                return `<div class="cols">${groups.map((group) => `<div class="grid">${group.freq ? `<h2 class="sub wide line">${sys(station.id)}${esc(group.title)}</h2><div class="wide">${freqCard(group)}</div>` : ""}${group.rows.map((row, i) => {
                    const key = core.eventKey(row);
                    const shown = open === key;
                    const head = i ? `<span class="line"><b class="figure grow">${wait(row)}</b><span class="muted small nowrap">${at(row.dep)}</span></span><span class="line small"><span class="grow">${title(row)}</span></span>`
                        : `<span class="line">${sys(station.id)}<b class="grow">${esc(group.title)}</b><span class="nowrap">${at(row.dep)}</span></span><span class="line"><b class="figure nowrap">${wait(row)}</b><span class="grow end">${title(row)}</span></span>`;
                    return `<div class="${i ? "tile" : "hero"}${shown ? " wide" : ""}">${btn("open", key, head, "fill", `aria-expanded="${shown}"`)}${shown ? (h.planned(row) ? full(row) : "") + stops(row) : ""}</div>`;
                }).join("")}</div>`).join("")}</div>${groups.some((group) => group.rows.length > 2) ? btn("more", "", more ? "收起" : "每個方向看 12 班", "more") : ""}`;
            }
        };
    };
}());
