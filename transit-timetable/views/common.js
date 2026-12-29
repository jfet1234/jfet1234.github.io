// 五種版面共用的小片段。版面檔只負責排版，資料與動作都由 app.js 的 h 提供。
(function () {
    "use strict";
    window.TransitViews = {
        common(h) {
            const { core, icon, sys, paint, lineText, btn, tag, delay, planned, stops, esc } = h;
            const at = core.clock;
            const tone = (leg) => core.station(leg.from).sys;
            const names = (leg) => `${core.station(leg.from).name} → ${core.station(leg.to).name}`;
            const route = (leg) => `<span class="${lineText(leg.from)}">${names(leg)}</span>`;
            const hourText = (hour) => String(hour % 24).padStart(2, "0");
            // 時刻表的一格：分鐘，加上直達車、區間車終點或台鐵車次。
            const chip = (row, { now, next, open }) => {
                const key = core.eventKey(row);
                const cls = row === next ? " next" : now !== null && row.dep < now ? " past" : "";
                return btn("open", key, `<b>${at(row.dep).slice(3)}</b>${row.mark ? `<i>${esc(row.mark)}</i>` : ""}`, `min${cls}${open === key ? " on" : ""}`, `aria-label="${at(row.dep)} ${esc(core.eventName(row))}${row === next ? "，下一班" : ""}" aria-expanded="${open === key}"`);
            };
            const walkOf = (legs, i) => core.walk(legs[i - 1].to, legs[i].from);
            // 班次名稱後面接誤點標籤。
            const title = (row) => `<span class="name">${esc(core.eventName(row))}</span> ${delay(row)}`;
            const full = (row) => `<p class="small muted">${title(row)}${planned(row)}</p>`;
            return {
                title, full,
                at, tone, names, route, walkOf, hourText,
                minutes: (rows, state) => {
                    const shown = rows.find((row) => core.eventKey(row) === state.open);
                    return `<div class="mins">${rows.map((row) => chip(row, state)).join("")}</div>${shown ? `<div class="detail"><p class="small muted">${at(shown.dep)}　${esc(core.eventName(shown))}</p>${stops(shown)}</div>` : ""}`;
                },
                hourState: (hour, { now }) => now === null ? "" : hour === Math.floor(now / 60) ? " now" : hour < Math.floor(now / 60) ? " gone" : "",
                times: (ride) => ride.freq ? `約每 ${ride.freq.min}–${ride.freq.max} 分` : `${at(ride.dep)} – ${at(ride.arr)}`,
                depart: (ride) => ride.freq ? `約 ${at(ride.dep)}` : at(ride.dep),
                walkRow: (text, extra = "") => `<div class="walk">${icon.walk}<span class="grow">${text}</span>${extra}</div>`,
                walkText: (legs, i) => `步行約 ${walkOf(legs, i)} 分（估計）`,
                noticeBox: (text) => text ? `<p class="notice">${text}</p>` : "",
                empty: (legs) => `<p class="empty">${esc(h.noTrip(legs))}</p>`,
                noPlan: `<p class="empty">找不到接得上的班次，請換日期或時間。</p>`,
                leaveWord: (o) => `${o.name === "建議班次" ? "最晚出門" : `${o.name}・出門`}${h.dayWord(o.leave)}`,
                back: btn("page", "route", "‹ 回路線", "back"),
                legTabs: (legs, leg) => `<div class="row scroll">${legs.map((item, i) => btn("leg", i, `${core.SYSTEMS[tone(item)]}　${names(item)}`, `pill ${lineText(item.from)}${i === leg ? " on" : ""}`, `aria-pressed="${i === leg}"`)).join("")}</div>`,
                arriveText: (legs, leg, trip) => leg ? `${at(trip.legs[leg - 1].arr)} 到站，步行約 ${walkOf(legs, leg)} 分（估計）` : "",
                waitOf: (row) => h.left(row.dep) < 0 ? "已開走" : h.count(h.left(row.dep)).full,
                detail: (row, leg) => `<div class="detail">${full(row)}${stops(row, leg.to)}${row.pick || row.freq ? "" : btn("rebook", core.eventKey(row), "改搭這班，後面重新接", "more")}</div>`,
                freqCard: (group) => `<div class="card">${group.freq === "closed" ? "現在沒有營運" : `<b class="soon accent">約每 ${group.freq.min}–${group.freq.max} 分一班</b>`}<p class="small muted">文湖線官方只公布班距，沒有逐班時刻</p></div>`,
                freqRow: (row) => `<div class="card seg ${paint(row.from)}"><b>約每 ${row.freq.min}–${row.freq.max} 分一班</b><p class="small muted">官方沒有逐班時刻，以最長班距估計</p>${stops(row, row.to)}</div>`,
                swipe: (action, cards, index) => `<div class="swipe" data-swipe="${action}" data-i="${index}">${cards.map(([value, html]) => `<article class="ticket" data-v="${esc(value)}">${html}</article>`).join("")}</div>
                    ${cards.length > 1 ? `<div class="slide">${btn("slide", -1, icon.left, "icon", 'aria-label="上一張"')}${cards.length > 8 ? `<b class="page-note">${index + 1}／${cards.length}</b>` : `<span class="dots" role="img" aria-label="第 ${index + 1} 張，共 ${cards.length} 張">${cards.map((_, i) => `<i class="${i === index ? "on" : ""}"></i>`).join("")}</span>`}${btn("slide", 1, icon.right, "icon", 'aria-label="下一張"')}</div>` : ""}`,
                sys, tag
            };
        }
    };
}());
