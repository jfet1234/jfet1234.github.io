// 版面 3「旅程時間軸」：路線是直式節點，看板是兩個方向分列時間軸左右。
(function () {
    "use strict";
    window.TransitViews.timeline = function (h) {
        const { core, esc, icon, sys, paint, lineText, btn, tag, stops, count } = h;
        const { title, full, at, depart, walkText, noticeBox, empty, noPlan, back, legTabs, waitOf, detail, freqCard, freqRow, hourText, hourState, minutes } = window.TransitViews.common(h);
        const node = (time, title, note, cls = "", act = "") => {
            const inner = `<time>${time}</time><span class="axis" aria-hidden="true"></span><span class="node-text"><b class="line">${title}</b><span class="line small muted">${note}</span></span>`;
            return act ? btn(act[0], act[1], inner, `node ${cls}`, act[2] || "") : `<div class="node ${cls}">${inner}</div>`;
        };
        const name = (id) => `<span class="${lineText(id)}">${core.label(core.station(id))}</span>`;
        const rideNote = (leg, ride) => `${sys(leg.from)} ${ride.freq ? `約每 ${ride.freq.min}–${ride.freq.max} 分一班` : `坐 ${ride.arr - ride.dep} 分`} ${h.delay(ride)}`;
        // 車程節點、轉乘步行節點交錯；最後一段的到站由外面接。
        const journey = (legs, trip, link) => legs.map((leg, i) => node(depart(trip.legs[i]), name(leg.from), `${rideNote(leg, trip.legs[i])}${link ? " ›" : ""}`, paint(leg.from), link ? ["seg", i] : "")
            + (i < legs.length - 1 ? node(at(trip.legs[i].arr), name(leg.to), `${icon.walk}${walkText(legs, i + 1)} ${h.wait(legs, trip, i + 1)}`, "foot-path") : "")).join("");

        return {
            table({ hours, state }) {
                return `<div class="track">${hours.map(({ hour, rows }) => `<div class="node hour${hourState(hour, state)}"><time>${hourText(hour)}</time><span class="axis" aria-hidden="true"></span><div class="node-text">${minutes(rows, state)}</div></div>`).join("")}</div>`;
            },
            boardRows: 5,
            route({ legs, trips, picked, notice }) {
                if (!picked) return empty(legs);
                return `${noticeBox(notice)}<div class="row scroll">${trips.map((trip) => btn("trip", trip.id, `<b>${at(trip.dep)}</b><span class="small">${count(h.left(trip.dep)).full}後</span>`, `chip${trip === picked ? " on" : ""}`, `aria-pressed="${trip === picked}"`)).join("")}</div>
                    <div class="two"><div class="track">${journey(legs, picked, true)}${node(at(picked.arr), name(legs[legs.length - 1].to), `抵達，全程 ${core.duration(picked.arr - picked.dep)}`, "last")}</div>
                    <div><div class="sum line"><b class="grow">${h.left(picked.dep) > 0 ? `${count(h.left(picked.dep)).full}後出發` : "現在出發"}</b><span class="nowrap">${at(picked.dep)} → ${at(picked.arr)}</span></div><div class="actions">${h.bell(picked.dep, picked)}</div></div></div>`;
            },
            plan({ legs, result, chosen, before, after, notice }) {
                if (!chosen) return notice + noPlan;
                return `${notice}<div class="row scroll">${result.options.map((o, i) => btn("option", i, `<b>${o.name}</b><span class="small">${at(o.leave)} 出門</span>`, `chip${o === chosen ? " on" : ""}`, `aria-pressed="${o === chosen}"`)).join("")}</div>
                    <div class="track">${node(at(chosen.leave), `${chosen.name === "建議班次" ? "最晚這時出門" : "出門"}${h.dayWord(chosen.leave)}`, `${icon.walk}步行 ${before} 分`, "foot-path")}${journey(legs, chosen, false)}
                    ${node(at(chosen.arr), name(legs[legs.length - 1].to), `${icon.walk}步行 ${after} 分`, "foot-path")}${node(at(chosen.end), "到目的地", `<span class="${chosen.late > 0 ? "bad" : "good"}">${h.lateText(chosen.late)}</span>`, "last")}</div>
                    <div class="actions">${h.bell(chosen.leave, chosen)}</div>`;
            },
            segment({ legs, leg, trip, rows, open }) {
                const start = leg ? node(at(trip.legs[leg - 1].arr), "到站，開始轉乘", `${icon.walk}${walkText(legs, leg)}`, "foot-path") : "";
                return `${back}${legTabs(legs, leg)}<div class="track">${start}${rows.map((row) => {
                    if (row.freq) return freqRow(row);
                    const key = core.eventKey(row);
                    return node(at(row.dep), `${row.margin ? tag(row.margin) : waitOf(row)}<span class="pick">${row.pick ? "接好的這班" : ""}</span>`, `${at(row.arr)} 到　${row.margin ? `${row.gap} 分可轉乘 ${h.delay(row)}` : title(row)}`, paint(legs[leg].from), ["open", key, `aria-expanded="${open === key}"`])
                        + (open === key ? `<div class="branch ${paint(legs[leg].from)}">${detail(row, legs[leg])}</div>` : "");
                }).join("")}</div>`;
            },
            board({ groups, open, more, station }) {
                if (groups.some((group) => group.freq)) return groups.map((group) => `<h2 class="sub line">${sys(station.id)}${esc(group.title)}</h2>${freqCard(group)}`).join("");
                const rows = groups.flatMap((group, side) => group.rows.map((row) => ({ row, left: groups.length > 1 && side === 0 }))).sort((a, b) => a.row.dep - b.row.dep);
                const text = (row) => `<em>${count(h.left(row.dep)).full}</em> <span class="small">${row.train ? `${row.cls} ` : row.kind ? "直達 " : ""}${esc(core.station(row.target).name)}</span> ${h.delay(row)}`;
                const heads = groups.length > 1 ? [groups[0].title, groups.slice(1).map((group) => group.title).join("／")] : ["", groups[0]?.title || ""];
                return `<div class="middle ${paint(station.id)}"><div class="mid head"><span class="mid-left">${esc(heads[0])}</span><time>${at(rows.length ? rows[0].row.dep - h.left(rows[0].row.dep) : 0)}</time><span class="mid-right">${esc(heads[1])}</span></div>
                    ${rows.map(({ row, left }) => { const key = core.eventKey(row); return btn("open", key, `<span class="mid-left">${left ? text(row) : ""}</span><time>${at(row.dep)}</time><span class="mid-right">${left ? "" : text(row)}</span>`, "mid", `aria-expanded="${open === key}"`) + (open === key ? `<div class="mid-open">${full(row)}${stops(row)}</div>` : ""); }).join("")}</div>
                    ${rows.length ? btn("more", "", more ? "收起" : "每個方向看 12 班", "more") : `<p class="empty">查不到接下來的班次</p>`}`;
            }
        };
    };
}());
