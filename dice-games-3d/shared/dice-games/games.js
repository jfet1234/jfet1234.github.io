/*
 * 骰子遊戲：8 個遊戲的流程與畫面。規則計算在 core.js，共用外框在 app.js。
 * 每個遊戲提供 reset()、render()（回傳 banner／felt／seats／side 的 HTML）、actions；
 * 有電腦玩家的遊戲另外提供 after()，輪到電腦時一次做一個動作。
 */
(function () {
    "use strict";

    const A = window.DiceApp;
    const Core = A.Core;
    const esc = A.esc;

    // ---------- 共用小工具 ----------

    // 有籌碼、可以上桌的玩家。
    function eligible() {
        return A.state.players.map((player, index) => (player.chips > 0 ? index : -1)).filter((index) => index >= 0);
    }

    function name(index) {
        return esc(A.playerName(index));
    }

    function isBot(index) {
        const player = A.state.players[index];
        return Boolean(player && player.bot);
    }

    function hint(text) {
        return `<p class="felt-hint">${text}</p>`;
    }

    function titleBox(title, sub, extraClass) {
        return `<div class="title-box${extraClass ? ` ${extraClass}` : ""}"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>`;
    }

    function bigButton(act, label, sub, options) {
        const opts = options || {};
        return `<button type="button" class="big-button${opts.cls ? ` ${opts.cls}` : ""}" data-act="${act}"${opts.primary === false ? "" : " data-primary"}${opts.disabled ? " disabled" : ""}>
            <span>${label}</span>${sub ? `<small>${sub}</small>` : ""}
        </button>`;
    }

    function panel(title, body, cls) {
        return `<section class="panel${cls ? ` ${cls}` : ""}"><h2>${title}</h2>${body}</section>`;
    }

    function rulesBox(text, anchor) {
        return `<section class="panel rules-note"><h2>規則</h2><p>${text}</p><a href="help.html#${anchor}">⌘ 看完整規則</a></section>`;
    }

    function delta(value) {
        const cls = value > 0 ? "up" : value < 0 ? "down" : "flat";
        return `<b class="delta ${cls}">${A.signed(value)}</b>`;
    }

    // 播放這次擲骰：fresh 標記哪些骰子要動畫，render 完就清掉，之後重畫不會再跳。
    async function show(g, fresh) {
        g.fresh = fresh === undefined ? true : fresh;
        const done = A.render();
        g.fresh = false;
        await done;
    }

    function isFresh(g, index) {
        if (!g.fresh) {
            return false;
        }
        return g.fresh === true || (g.fresh instanceof Set && g.fresh.has(index));
    }

    // 電腦的回合：一次做一個動作，做完重畫；重畫後 after() 會再檢查要不要繼續。
    function kick(game) {
        const g = game.g;
        if (g.busy || !game.botNeeded()) {
            return;
        }
        const token = A.epoch;
        g.busy = true;
        game.botTurn(token).finally(() => {
            g.busy = false;
            if (token === A.epoch) {
                A.render();
            }
        });
    }

    async function botPause(token, ms) {
        await A.sleep(ms);
        return token === A.epoch;
    }

    function chipSeat(index, extra) {
        const player = A.state.players[index];
        return Object.assign({
            name: A.playerName(index),
            sub: player.chips > 0 ? `籌碼 ${A.money(player.chips)}` : "籌碼用完",
            hue: A.hue(index),
            out: player.chips <= 0
        }, extra);
    }

    function tooFew() {
        return {
            banner: titleBox("人數不夠", "至少要 2 位有籌碼的玩家"),
            felt: hint("到「設定」新增玩家，或把籌碼重設。"),
            side: `${panel("怎麼辦", "<p class=\"muted\">籌碼用完的玩家不能上桌。到設定按「全部籌碼重設」就能再玩。</p>")}
                <button type="button" class="big-button" data-act="open-settings"><span>開啟設定</span></button>`
        };
    }

    // ---------- 自由擲骰 ----------

    const free = {
        g: null,
        reset() {
            this.g = { dice: [], tilts: [], sides: 6, history: [], fresh: false };
        },
        render() {
            const g = this.g;
            const s = A.state.free;
            const total = Core.sum(g.dice);
            const size = g.dice.length > 6 ? "md" : "lg";
            const felt = g.dice.length
                ? `<div class="dice-scatter">${g.dice.map((value, i) => A.die(value, { sides: g.sides, tilt: g.tilts[i], roll: isFresh(g, i), size })).join("")}</div>`
                : hint("選好骰子數量和面數，按「擲骰」。");
            const counts = Array.from({ length: Core.MAX_FREE_DICE }, (_, i) => i + 1)
                .map((n) => `<button type="button" class="pick" data-act="free-count" data-value="${n}" aria-pressed="${s.count === n}">${n}</button>`).join("");
            const sides = Core.SIDES
                .map((n) => `<button type="button" class="pick" data-act="free-sides" data-value="${n}" aria-pressed="${s.sides === n}">d${n}</button>`).join("");
            const history = g.history.length
                ? `<ol class="log">${g.history.slice(0, 7).map((item, i) => `<li><span>第 ${g.history.length - i} 次<small>${item.dice.length} 顆 d${item.sides}：${item.dice.join("・")}</small></span><b>${item.total}</b></li>`).join("")}</ol>`
                : "<p class=\"muted\">還沒有紀錄。</p>";
            return {
                banner: titleBox("自由擲骰", `${s.count} 顆 d${s.sides}${g.dice.length ? ` ・ <span class="reveal">總和 ${total}</span>` : ""}`),
                felt,
                side: `${panel("擲骰設定", `<h3>骰子數量</h3><div class="pick-grid cols-5">${counts}</div><h3>骰子面數</h3><div class="pick-grid cols-3">${sides}</div>`)}
                    ${panel("擲骰歷史", history, "grow")}
                    ${bigButton("free-roll", `擲 ${s.count} 顆`, "也可以按空白鍵")}`
            };
        },
        actions: {
            "free-count"(el) {
                A.state.free.count = Number(el.dataset.value);
                A.save();
                A.render();
            },
            "free-sides"(el) {
                A.state.free.sides = Number(el.dataset.value);
                A.save();
                A.render();
            },
            "free-roll"() {
                const g = free.g;
                const s = A.state.free;
                g.sides = s.sides;
                g.dice = Core.rollDice(A.rng, s.count, s.sides);
                g.tilts = g.dice.map(() => A.tilt());
                g.history.unshift({ dice: g.dice.slice(), sides: s.sides, total: Core.sum(g.dice) });
                g.history = g.history.slice(0, 30);
                show(g);
            }
        }
    };

    // ---------- 比大小 ----------

    const highlow = {
        g: null,
        reset() {
            this.g = { phase: "ready", players: [], dice: {}, leaders: [], round: 0, log: [], result: null, tilts: {}, fresh: false };
        },
        render() {
            const g = this.g;
            const n = A.state.settings.highLowDice;
            const seatsInPlay = g.phase === "ready" ? eligible() : g.players;
            if (g.phase === "ready" && seatsInPlay.length < 2) {
                return tooFew();
            }
            const pods = seatsInPlay.map((index) => {
                const dice = g.dice[index];
                let status = "等待";
                let cls = "";
                if (dice) {
                    if (g.phase === "done") {
                        status = g.result.winner === index ? "勝！" : "負";
                        cls = g.result.winner === index ? "is-win" : "is-lose";
                    } else if (g.phase === "tie") {
                        status = g.leaders.includes(index) ? "加賽" : "負";
                        cls = g.leaders.includes(index) ? "is-tie" : "is-lose";
                    }
                }
                const diceHtml = dice
                    ? dice.map((value, i) => A.die(value, { tilt: g.tilts[index][i], roll: isFresh(g, index), size: "md" })).join("")
                    : Array.from({ length: n }, () => "<span class=\"die-slot\"></span>").join("");
                return `<div class="pod ${cls}">
                    <div class="pod-head"><span class="avatar" style="--hue:${A.hue(index)}" aria-hidden="true">${esc(A.state.players[index].name.slice(0, 1))}</span><strong>${name(index)}</strong><em class="reveal">${status}</em></div>
                    <div class="pod-dice">${diceHtml}</div>
                    <p class="pod-sum">${dice ? `<span class="reveal">${dice.join(" ＋ ")} ＝ ${Core.sum(dice)}</span>` : "&nbsp;"}</p>
                    <small>籌碼 ${A.money(A.state.players[index].chips)}</small>
                </div>`;
            }).join("");
            let sub = `每人擲 ${n} 顆，點數和最大的人贏`;
            if (g.phase === "tie") {
                sub = `<span class="reveal">${g.leaders.map(name).join("、")} 同點，加賽！</span>`;
            } else if (g.phase === "done") {
                sub = `<span class="reveal">${name(g.result.winner)} 贏得底池 ${A.money(g.result.pot)}</span>`;
            }
            const log = g.log.length
                ? `<ol class="log">${g.log.slice(0, 6).map((item) => `<li><span>${item.text}<small>第 ${item.round} 局</small></span>${delta(item.delta)}</li>`).join("")}</ol>`
                : "<p class=\"muted\">還沒開始。</p>";
            const label = g.phase === "tie" ? "加賽" : g.phase === "done" ? "下一局" : "擲骰";
            const btnSub = g.phase === "tie" ? "平手的人再擲一次" : `${seatsInPlay.length} 位玩家同時擲骰`;
            return {
                banner: titleBox("比大小", sub),
                felt: `<div class="pods count-${seatsInPlay.length}">${pods}</div>`,
                side: `${panel("本局紀錄", log, "grow")}
                    ${bigButton("hl-roll", label, btnSub)}
                    ${rulesBox(`每人擲 ${n} 顆，點數和最高的人拿走底池（每人 ${A.money(A.state.settings.ante)}，籌碼不夠就押全部）。同點的人加賽。`, "highlow")}`
            };
        },
        actions: {
            "hl-roll"() {
                const g = highlow.g;
                const players = A.state.players;
                const n = A.state.settings.highLowDice;
                let contenders;
                if (g.phase === "tie") {
                    contenders = g.leaders;
                } else {
                    contenders = eligible();
                    if (contenders.length < 2) {
                        A.render();
                        return;
                    }
                    g.players = contenders;
                    g.dice = {};
                    g.tilts = {};
                    g.round += 1;
                    g.result = null;
                }
                for (const index of contenders) {
                    g.dice[index] = Core.rollDice(A.rng, n, 6);
                    g.tilts[index] = g.dice[index].map(() => A.tilt());
                }
                const sums = contenders.map((index) => Core.sum(g.dice[index]));
                const leaders = Core.highLowLeaders(sums).map((i) => contenders[i]);
                if (leaders.length > 1) {
                    g.phase = "tie";
                    g.leaders = leaders;
                } else {
                    const winner = leaders[0];
                    const ranks = players.map((_, index) => (g.players.includes(index) ? (index === winner ? 2 : 1) : null));
                    const result = Core.settlePot(players.map((player) => player.chips), ranks, A.state.settings.ante);
                    players.forEach((player, index) => {
                        player.chips += result.deltas[index];
                    });
                    g.phase = "done";
                    g.leaders = [];
                    g.result = { winner, pot: result.pot };
                    g.log.unshift({ round: g.round, text: `${name(winner)} ${Core.sum(g.dice[winner])} 點勝`, delta: result.deltas[winner] });
                    A.save();
                }
                show(g, new Set(contenders)).then(() => {
                    if (g.phase === "done" && !isBot(g.result.winner)) {
                        A.sound.win();
                    }
                });
            }
        }
    };

    // ---------- 十八仔 ----------

    const eighteen = {
        g: null,
        reset() {
            this.g = { phase: "ready", order: [], turn: 0, tries: 0, dice: null, ev: null, results: {}, log: [], round: 0, settle: null, tilts: [], busy: false, fresh: false };
        },
        options() {
            const s = A.state.settings;
            return { twoPairs: s.twoPairs, tripleReroll: s.tripleReroll };
        },
        seat() {
            return this.g.order[this.g.turn];
        },
        botNeeded() {
            return this.g.phase === "playing" && isBot(this.seat());
        },
        after() {
            kick(this);
        },
        async botTurn(token) {
            if (!(await botPause(token, this.g.dice ? 900 : 700))) {
                return;
            }
            await this.step(token);
        },
        // 擲一次；有點或三次都沒點就換下一位。
        async step(token) {
            const g = this.g;
            const seat = this.seat();
            g.dice = Core.rollDice(A.rng, 4, 6);
            g.tilts = g.dice.map(() => A.tilt());
            g.tries += 1;
            g.ev = Core.evaluateEighteen(g.dice, this.options());
            const done = g.ev.type !== "none" || g.tries >= 3;
            if (done) {
                g.results[seat] = { dice: g.dice.slice(), ev: g.ev };
            }
            await show(g);
            if (!done) {
                return;
            }
            if (!(await botPause(token, 1300))) {
                return;
            }
            g.turn += 1;
            g.tries = 0;
            g.dice = null;
            g.ev = null;
            if (g.turn >= g.order.length) {
                this.finish();
            }
        },
        finish() {
            const g = this.g;
            const players = A.state.players;
            const ranks = players.map((_, index) => (g.results[index] ? g.results[index].ev.rank : null));
            const result = Core.settlePot(players.map((player) => player.chips), ranks, A.state.settings.ante);
            players.forEach((player, index) => {
                player.chips += result.deltas[index];
            });
            g.settle = result;
            g.phase = "done";
            const text = result.winners.length
                ? `${result.winners.map(name).join("、")} ${g.results[result.winners[0]].ev.label}`
                : "大家都無點，這局不算";
            g.log.unshift({ round: g.round, text, delta: result.winners.length ? result.deltas[result.winners[0]] : 0 });
            A.save();
            if (result.winners.some((index) => !isBot(index))) {
                A.sound.win();
            }
        },
        render() {
            const g = this.g;
            const order = g.phase === "ready" ? eligible() : g.order;
            if (g.phase === "ready" && order.length < 2) {
                return tooFew();
            }
            const seat = this.seat();
            const playing = g.phase === "playing";
            const seats = A.seats(order.map((index) => {
                const result = g.results[index];
                let tag = "";
                if (result) {
                    tag = result.ev.label;
                } else if (playing && index === seat) {
                    tag = "擲骰中";
                }
                return chipSeat(index, {
                    active: playing && index === seat,
                    win: g.phase === "done" && g.settle.winners.includes(index),
                    tag
                });
            }));
            let banner;
            if (g.dice) {
                let title = g.ev.label;
                if (g.ev.points === 12) {
                    title = "十八！";
                } else if (g.ev.type === "yise") {
                    title = `${g.ev.label}！`;
                } else if (g.ev.type === "none") {
                    title = g.tries >= 3 ? "三次都無點" : "無點，再擲";
                }
                banner = titleBox(`<span class="reveal">${title}</span>`, `${name(seat)}・<span class="reveal">${g.dice.join("・")}</span>`, g.ev.points === 12 || g.ev.type === "yise" ? "is-big" : "");
            } else if (g.phase === "done") {
                banner = titleBox(g.settle.winners.length ? `${g.settle.winners.map(name).join("、")} 贏！` : "這局不算", g.settle.winners.length ? `底池 ${A.money(g.settle.pot)}` : "大家都無點，籌碼不動");
            } else {
                banner = titleBox("十八仔", playing ? `輪到 ${name(seat)}` : "擲 4 顆，有一對時看另外兩顆的點數");
            }
            let felt;
            if (g.dice) {
                felt = `<div class="dice-quad">${g.dice.map((value, i) => A.die(value, { tilt: g.tilts[i], roll: isFresh(g, i), size: "lg" })).join("")}</div>`;
            } else if (g.phase === "done" && g.settle.winners.length) {
                // 一局結束：桌上留著贏家那手。
                const best = g.results[g.settle.winners[0]];
                felt = `<div class="dice-quad">${best.dice.map((value, i) => A.die(value, { tilt: (i % 2 ? 8 : -8), size: "lg" })).join("")}</div>
                    <p class="felt-hint">${name(g.settle.winners[0])}：${best.ev.label}</p>`;
            } else {
                felt = hint(playing ? `${name(seat)} 準備擲骰` : "按「開始一局」，大家輪流擲。");
            }
            const round = order.map((index) => {
                const result = g.results[index];
                const change = g.phase === "done" ? delta(g.settle.deltas[index]) : "";
                return `<li><span>${name(index)}<small>${result ? `${result.dice.join("・")}` : "還沒擲"}</small></span><em>${result ? result.ev.label : "—"}</em>${change}</li>`;
            }).join("");
            const past = g.log.slice(g.phase === "done" ? 1 : 0, 4).map((item) => `<li><span>${item.text}<small>第 ${item.round} 局</small></span>${delta(item.delta)}</li>`).join("");
            let action;
            if (playing) {
                const human = !isBot(seat);
                action = `<p class="turn-note">${name(seat)} 的回合・剩 ${3 - g.tries} 次機會</p>
                    ${bigButton("e18-roll", human ? "擲骰" : "電腦擲骰中…", "4 顆骰子", { disabled: !human || g.busy })}`;
            } else {
                action = bigButton("e18-start", g.phase === "done" ? "下一局" : "開始一局", `每人底注 ${A.money(A.state.settings.ante)}`);
            }
            return {
                banner,
                seats,
                felt,
                side: `${panel(`本局紀錄${g.round ? `<small>第 ${g.round} 局</small>` : ""}`, `<ol class="log result-log">${round}</ol>${past ? `<h3>前幾局</h3><ol class="log">${past}</ol>` : ""}`, "grow")}
                    ${action}
                    ${rulesBox("出現一對時，另外兩顆加起來算點：12 叫「十八」最大，3（1＋2）叫「逼機」最小；四顆一樣叫「一色」，比十八還大。沒點最多擲 3 次。", "eighteen")}`
            };
        },
        actions: {
            "e18-start"() {
                const g = eighteen.g;
                const order = eligible();
                if (order.length < 2) {
                    A.render();
                    return;
                }
                Object.assign(g, { phase: "playing", order, turn: 0, tries: 0, dice: null, ev: null, results: {}, settle: null });
                g.round += 1;
                A.render();
            },
            "e18-roll"() {
                const g = eighteen.g;
                if (g.phase !== "playing" || g.busy || isBot(eighteen.seat())) {
                    return;
                }
                const token = A.epoch;
                g.busy = true;
                eighteen.step(token).finally(() => {
                    g.busy = false;
                    if (token === A.epoch) {
                        A.render();
                    }
                });
            }
        }
    };

    // ---------- 骰寶 ----------

    const CHIPS = [100, 500, 1000, 5000];

    function chipLabel(value) {
        return value >= 1000 ? `${value / 1000}K` : String(value);
    }

    const sicbo = {
        g: null,
        reset() {
            this.g = { bets: {}, lastBets: {}, dice: null, settle: null, chip: 100, tilts: [], fresh: false };
        },
        stake() {
            return Core.sum(Object.values(this.g.bets));
        },
        cell(bet, cls) {
            const g = this.g;
            const showing = !this.stake() && g.settle;
            const amount = g.bets[bet.key] || (showing ? g.lastBets[bet.key] || 0 : 0);
            const line = showing ? g.settle.lines.find((item) => item.key === bet.key) : null;
            const won = showing && g.dice && Core.sicboWins(g.dice, bet.key);
            const classes = ["bet", cls];
            if (amount) {
                classes.push("has-chip");
            }
            if (won) {
                classes.push("is-won");
            }
            if (line && !line.win) {
                classes.push("is-lost");
            }
            return `<button type="button" class="${classes.join(" ")}" data-act="sicbo-bet" data-key="${bet.key}" aria-label="${bet.label}，賠率 1 賠 ${bet.odds}${amount ? `，已押 ${amount}` : ""}">
                <strong>${bet.label}</strong><small>1:${bet.odds}</small>
                ${amount ? `<span class="chip">${chipLabel(amount)}</span>` : ""}
            </button>`;
        },
        render() {
            const g = this.g;
            const balance = A.state.sicboBalance;
            const bets = Core.SICBO_BETS;
            const stake = this.stake();
            const period = A.state.sicboHistory.length;
            const summary = g.dice ? Core.sicboSummary(g.dice) : null;
            const cup = g.dice
                ? `<div class="cup-dice">${g.dice.map((value, i) => A.die(value, { tilt: g.tilts[i], roll: isFresh(g, i), size: "sm" })).join("")}</div>
                    <p class="reveal">${g.dice.join("・")} ＝ ${summary.total}<b>${summary.size}</b></p>`
                : "<p class=\"muted\">押好注碼，按「確認下注」開盅</p>";
            const board = `<div class="board">
                <h2 class="board-title">骰寶押注盤</h2>
                <div class="bet-row big4">${bets.slice(0, 4).map((bet) => this.cell(bet, "bet-big")).join("")}</div>
                <h3>總點數</h3>
                <div class="bet-row totals">${bets.slice(4, 18).map((bet) => this.cell(bet, "bet-total")).join("")}</div>
                <div class="bet-row triples"><h3>圍骰</h3>${bets.slice(18).map((bet) => this.cell(bet, "bet-triple")).join("")}</div>
                <div class="chip-picker" role="radiogroup" aria-label="籌碼面額"><span>籌碼</span>${CHIPS.map((value) => `<button type="button" class="chip pick-chip" role="radio" aria-checked="${g.chip === value}" data-act="sicbo-chip" data-value="${value}">${chipLabel(value)}</button>`).join("")}<button type="button" class="link-button" data-act="sicbo-clear"${stake ? "" : " disabled"}>清除</button><button type="button" class="link-button" data-act="sicbo-repeat"${Object.keys(g.lastBets).length && !stake ? "" : " disabled"}>重複上局</button></div>
            </div>`;
            const trend = A.state.sicboHistory.length
                ? `<div class="trend">${A.state.sicboHistory.map((item) => `<span class="dot dot-${item === "大" ? "big" : item === "小" ? "small" : "triple"}">${item}</span>`).join("")}</div>`
                : "<p class=\"muted\">還沒開過。</p>";
            const chosen = Object.entries(g.bets).filter(([, amount]) => amount);
            const chosenHtml = chosen.length
                ? `<ol class="log">${chosen.map(([key, amount]) => `<li><span>${bets.find((bet) => bet.key === key).label}</span><b>${A.money(amount)}</b></li>`).join("")}</ol>`
                : g.settle
                    ? `<p class="result-line reveal">上一期 ${delta(g.settle.net)}<small>押 ${A.money(g.settle.stake)}，拿回 ${A.money(g.settle.returned)}</small></p>`
                    : "<p class=\"muted\">點押注盤下注，每點一次加一個籌碼。</p>";
            const action = balance < 100 && !stake
                ? bigButton("sicbo-refill", "補滿 10,000", "虛擬點數用完了")
                : bigButton("sicbo-roll", stake ? `確認下注 ${A.money(stake)}` : "確認下注", stake ? "開盅後立即結算" : "先在押注盤下注", { disabled: !stake });
            return {
                banner: `<div class="title-box cup-box"><h2>骰寶・第 ${period + (g.dice && !stake ? 0 : 1)} 期</h2>${cup}</div>`,
                felt: board,
                side: `${panel("投注資訊", `<p class="balance">餘額 <b>$ ${A.money(balance)}</b></p><h3>最近 20 期<small>紅＝大 金＝小 灰＝圍</small></h3>${trend}`)}
                    ${panel("已選注碼", chosenHtml, "grow")}
                    ${action}
                    <p class="side-note">大＝11～17、小＝4～10；開出圍骰時押大小單雙全輸。虛擬點數只供娛樂。</p>`
            };
        },
        actions: {
            "sicbo-chip"(el) {
                sicbo.g.chip = Number(el.dataset.value);
                A.render();
            },
            "sicbo-bet"(el) {
                const g = sicbo.g;
                const balance = A.state.sicboBalance;
                const add = Math.min(g.chip, balance - sicbo.stake());
                if (add <= 0) {
                    return;
                }
                g.bets[el.dataset.key] = (g.bets[el.dataset.key] || 0) + add;
                A.sound.chip();
                A.render();
            },
            "sicbo-clear"() {
                sicbo.g.bets = {};
                A.render();
            },
            "sicbo-repeat"() {
                const g = sicbo.g;
                const total = Core.sum(Object.values(g.lastBets));
                if (total <= A.state.sicboBalance) {
                    g.bets = Object.assign({}, g.lastBets);
                    A.render();
                }
            },
            "sicbo-refill"() {
                A.state.sicboBalance = 10000;
                A.save();
                A.render();
            },
            "sicbo-roll"() {
                const g = sicbo.g;
                const stake = sicbo.stake();
                if (!stake || stake > A.state.sicboBalance) {
                    return;
                }
                g.dice = Core.rollDice(A.rng, 3, 6);
                g.tilts = g.dice.map(() => A.tilt());
                g.settle = Core.settleSicbo(g.dice, g.bets);
                A.state.sicboBalance += g.settle.net;
                A.state.sicboHistory = A.state.sicboHistory.concat(Core.sicboSummary(g.dice).size).slice(-20);
                g.lastBets = g.bets;
                g.bets = {};
                A.save();
                show(g).then(() => {
                    if (g.settle.net > 0) {
                        A.sound.win();
                    }
                });
            }
        }
    };

    // ---------- 吹牛骰 ----------

    const liar = {
        g: null,
        reset() {
            const players = A.state.players;
            const human = players.findIndex((player) => !player.bot);
            const bots = players.map((player, index) => (player.bot ? index : -1)).filter((index) => index >= 0);
            this.g = {
                phase: "idle",
                seats: [human].concat(bots).map((index) => ({ player: index, dice: [], left: 5 })),
                turn: 0,
                bid: null,
                bidder: null,
                log: [],
                draft: null,
                reveal: null,
                winner: null,
                busy: false,
                fresh: false
            };
        },
        wild() {
            return A.state.settings.liarWild;
        },
        alive() {
            return this.g.seats.map((seat, i) => (seat.left > 0 ? i : -1)).filter((i) => i >= 0);
        },
        total() {
            return Core.sum(this.g.seats.map((seat) => seat.left));
        },
        nextAlive(from) {
            const seats = this.g.seats;
            for (let step = 1; step <= seats.length; step += 1) {
                const i = (from + step) % seats.length;
                if (seats[i].left > 0) {
                    return i;
                }
            }
            return from;
        },
        startRound(first) {
            const g = this.g;
            for (const seat of g.seats) {
                seat.dice = seat.left > 0 ? Core.rollDice(A.rng, seat.left, 6).sort((a, b) => a - b) : [];
            }
            Object.assign(g, { phase: "bidding", turn: first, bid: null, bidder: null, log: [], reveal: null });
            g.draft = Core.liarMinBid(this.alive().length, this.wild());
            show(g);
        },
        place(seatIndex, bid) {
            const g = this.g;
            g.bid = bid;
            g.bidder = seatIndex;
            g.log.push({ seat: seatIndex, text: `${bid.count} 個 ${bid.face}` });
            g.turn = this.nextAlive(seatIndex);
            const next = Core.liarNextBid(bid, this.wild());
            g.draft = next.count <= this.total() ? next : { count: bid.count, face: bid.face };
        },
        challenge(seatIndex) {
            const g = this.g;
            const all = [].concat(...g.seats.map((seat) => seat.dice));
            const actual = Core.liarCount(all, g.bid.face, this.wild());
            const loser = actual >= g.bid.count ? seatIndex : g.bidder;
            g.seats[loser].left -= 1;
            g.log.push({ seat: seatIndex, text: "開！", call: true });
            g.reveal = { challenger: seatIndex, actual, loser };
            g.phase = "reveal";
            const alive = this.alive();
            if (g.seats[0].left === 0 || alive.length === 1) {
                g.phase = "over";
                g.winner = alive.length === 1 ? alive[0] : null;
                if (g.winner === 0) {
                    A.sound.win();
                }
            }
        },
        botNeeded() {
            const g = this.g;
            return g.phase === "bidding" && g.turn !== 0;
        },
        after() {
            kick(this);
        },
        async botTurn(token) {
            const g = this.g;
            const seat = g.seats[g.turn];
            if (!(await botPause(token, 1100))) {
                return;
            }
            const level = A.state.players[seat.player].level;
            const decision = Core.liarDecide(seat.dice, g.bid, this.total(), this.alive().length, this.wild(), A.rng, level);
            if (decision.action === "challenge" && g.bid) {
                this.challenge(g.turn);
            } else {
                this.place(g.turn, decision.bid || Core.liarMinBid(this.alive().length, this.wild()));
            }
        },
        render() {
            const g = this.g;
            if (g.seats.length < 2) {
                return {
                    banner: titleBox("吹牛骰", "要有電腦對手才能玩"),
                    felt: hint("到「設定」把至少一位玩家改成「電腦」。"),
                    side: `<button type="button" class="big-button" data-act="open-settings"><span>開啟設定</span></button>`
                };
            }
            const wild = this.wild();
            const showAll = g.phase === "reveal" || g.phase === "over";
            const face = g.bid ? g.bid.face : 0;
            const hit = (value) => showAll && (value === face || (wild && value === 1 && face !== 1));
            const seatList = g.seats.map((seat, i) => {
                let extra = "";
                if (i > 0) {
                    if (seat.left === 0) {
                        extra = "<span class=\"out-note\">出局</span>";
                    } else if (showAll) {
                        extra = `<div class="mini-dice">${seat.dice.map((value) => A.die(value, { size: "xs", hit: hit(value), dim: !hit(value) })).join("")}</div>`;
                    } else {
                        extra = "<img class=\"cup\" src=\"assets/cup.png\" alt=\"骰盅蓋著\">";
                    }
                }
                const said = [...g.log].reverse().find((item) => item.seat === i);
                return {
                    name: i === 0 ? `你・${A.state.players[seat.player].name}` : A.playerName(seat.player),
                    sub: seat.left > 0 ? `剩 ${seat.left} 顆` : "出局",
                    hue: A.hue(seat.player),
                    active: g.phase === "bidding" && g.turn === i,
                    out: seat.left === 0,
                    tag: said && g.phase === "bidding" ? said.text : "",
                    extra
                };
            });
            const mine = g.seats[0];
            let banner;
            if (g.phase === "idle") {
                banner = titleBox("吹牛骰", `每人 5 顆，猜全桌有幾個某點數・1 ${wild ? "可" : "不可"}當萬用`);
            } else if (g.phase === "bidding") {
                const bidder = g.bid ? (g.bidder === 0 ? "你" : A.playerName(g.seats[g.bidder].player)) : "";
                banner = titleBox(g.bid ? `${esc(bidder)}：${g.bid.count} 個 ${g.bid.face}` : "還沒有人開口", `場上共 ${this.total()} 顆・1 ${wild ? "可" : "不可"}當萬用・輪到 ${g.turn === 0 ? "你" : esc(A.playerName(g.seats[g.turn].player))}`);
            } else {
                const r = g.reveal;
                const loserName = r.loser === 0 ? "你" : esc(A.playerName(g.seats[r.loser].player));
                banner = titleBox(`開！實際 ${r.actual} 個 ${face}`, `喊 ${g.bid.count} 個 ${face}・${loserName}輸，少一顆骰子`, "is-big");
            }
            let felt;
            if (g.phase === "idle") {
                felt = hint("按「開始」，每人擲 5 顆骰子蓋在骰盅裡。");
            } else if (mine.left === 0) {
                felt = `<div class="your-dice"><h3>你的骰子</h3><p class="muted">你已經出局。</p></div>`;
            } else {
                felt = `<div class="your-dice"><h3>你的骰子</h3><div class="dice-row">${mine.dice.map((value, i) => A.die(value, { size: "md", tilt: (i % 2 ? 6 : -6), roll: isFresh(g, i), hit: hit(value), dim: showAll && !hit(value) })).join("")}</div></div>`;
            }
            const log = g.log.length
                ? `<ol class="log">${g.log.map((item) => `<li${item.call ? " class=\"is-call\"" : ""}><span>${item.seat === 0 ? "你" : esc(A.playerName(g.seats[item.seat].player))}</span><b>${item.text}</b></li>`).slice(-8).join("")}</ol>`
                : "<p class=\"muted\">還沒有人喊。</p>";
            let action = "";
            if (g.phase === "idle") {
                action = bigButton("liar-start", "開始", `你和 ${g.seats.length - 1} 位電腦`);
            } else if (g.phase === "bidding" && g.turn === 0) {
                const faces = Core.liarFaces(wild);
                const valid = Core.liarValidBid(g.bid, g.draft, this.total(), wild);
                action = `<section class="panel bid-panel"><h2>你的操作</h2>
                    ${g.bid ? `<p class="muted">上一口：${g.bid.count} 個 ${g.bid.face}</p>` : "<p class=\"muted\">你先開口</p>"}
                    <div class="stepper"><span>數量</span><button type="button" class="pick" data-act="liar-count" data-step="-1" aria-label="少一個">−</button><b>${g.draft.count}</b><button type="button" class="pick" data-act="liar-count" data-step="1" aria-label="多一個">＋</button></div>
                    <div class="face-pick"><span>點數</span>${faces.map((f) => `<button type="button" class="pick" data-act="liar-face" data-value="${f}" aria-pressed="${g.draft.face === f}">${f}</button>`).join("")}</div>
                </section>
                ${bigButton("liar-bid", `喊：${g.draft.count} 個 ${g.draft.face}`, valid ? "要比上一口大" : "要比上一口大（數量多，或同數量點數大）", { disabled: !valid, primary: false })}
                ${bigButton("liar-call", "開！", "不相信上一口", { disabled: !g.bid, primary: false, cls: "is-red" })}`;
            } else if (g.phase === "bidding") {
                action = bigButton("liar-wait", "電腦想一下…", "", { disabled: true, primary: false });
            } else if (g.phase === "reveal") {
                action = bigButton("liar-next", "下一輪", "輸的人先開口");
            } else {
                const text = g.winner === 0 ? "你贏了！" : g.seats[0].left === 0 ? "你出局了" : "遊戲結束";
                action = `<p class="turn-note">${text}</p>${bigButton("liar-start", "再玩一次", "每人重新 5 顆")}`;
            }
            return {
                banner,
                seats: A.seats(seatList),
                felt,
                side: `${panel("喊價紀錄", log, "grow")}${action}
                    ${rulesBox(`輪流喊「全桌有幾個幾點」，每口要比上一口大；不信就「開」。猜錯或喊錯的人少一顆骰子，最後留下的人贏。${wild ? "1 可以當任何點數。" : ""}`, "liar")}`
            };
        },
        actions: {
            "liar-start"() {
                liar.reset();
                if (liar.g.seats.length >= 2) {
                    liar.startRound(0);
                }
            },
            "liar-count"(el) {
                const g = liar.g;
                g.draft.count = Math.min(liar.total(), Math.max(1, g.draft.count + Number(el.dataset.step)));
                A.render();
            },
            "liar-face"(el) {
                liar.g.draft.face = Number(el.dataset.value);
                A.render();
            },
            "liar-bid"() {
                const g = liar.g;
                if (g.phase !== "bidding" || g.turn !== 0 || !Core.liarValidBid(g.bid, g.draft, liar.total(), liar.wild())) {
                    return;
                }
                liar.place(0, Object.assign({}, g.draft));
                A.render();
            },
            "liar-call"() {
                const g = liar.g;
                if (g.phase !== "bidding" || g.turn !== 0 || !g.bid) {
                    return;
                }
                liar.challenge(0);
                A.render();
            },
            "liar-next"() {
                const g = liar.g;
                const loser = g.reveal.loser;
                liar.startRound(g.seats[loser].left > 0 ? loser : liar.nextAlive(loser));
            }
        }
    };

    // ---------- 博狀元 ----------

    // 6 顆骰子在碗裡的位置（百分比）。
    const BOWL_SPOTS = [[30, 36], [48, 28], [66, 38], [34, 64], [52, 70], [70, 62]];

    const scholar = {
        g: null,
        reset() {
            const order = A.state.players.map((_, index) => index);
            this.g = {
                order,
                turn: 0,
                stock: Core.scholarStock(),
                champion: null,
                tally: Object.fromEntries(order.map((index) => [index, {}])),
                last: null,
                log: [],
                phase: "playing",
                tilts: [],
                busy: false,
                fresh: false
            };
        },
        seat() {
            return this.g.order[this.g.turn];
        },
        botNeeded() {
            return this.g.phase === "playing" && isBot(this.seat());
        },
        after() {
            kick(this);
        },
        async botTurn(token) {
            if (!(await botPause(token, 900))) {
                return;
            }
            await this.roll(token);
        },
        async roll(token) {
            const g = this.g;
            const seat = this.seat();
            const dice = Core.rollDice(A.rng, 6, 6);
            const result = Core.evaluateScholar(dice);
            const applied = Core.applyScholar(g, seat, result);
            for (const key of applied.gained) {
                g.tally[seat][key] = (g.tally[seat][key] || 0) + 1;
            }
            if (applied.stolen !== null) {
                g.tally[applied.stolen].zhuangyuan -= 1;
            }
            g.last = { seat, dice, result, applied };
            g.tilts = dice.map(() => A.tilt());
            const gainedNames = applied.gained.map((key) => Core.SCHOLAR_AWARDS.find((award) => award.key === key).name);
            g.log.unshift({ seat, text: gainedNames.length ? gainedNames.join("＋") : result.awards.length ? `${result.title}（已發完）` : "沒中", stolen: applied.stolen });
            await show(g);
            if (gainedNames.length && !isBot(seat)) {
                A.sound.win();
            }
            if (Core.scholarFinished(g.stock)) {
                g.phase = "over";
                return;
            }
            if (!(await botPause(token, 700))) {
                return;
            }
            g.turn = (g.turn + 1) % g.order.length;
        },
        awardsOf(index) {
            const tally = this.g.tally[index];
            return Core.SCHOLAR_AWARDS.filter((award) => tally[award.key] > 0).map((award) => `${award.name}×${tally[award.key]}`).join(" ") || "—";
        },
        count(index) {
            return Core.sum(Object.values(this.g.tally[index]));
        },
        render() {
            const g = this.g;
            const seat = this.seat();
            const playing = g.phase === "playing";
            const last = g.last;
            let banner;
            if (last) {
                const r = last.result;
                const title = last.applied.gained.length ? r.title : r.awards.length ? `${r.title}（已發完）` : "沒中";
                const extra = last.applied.stolen !== null ? `・搶走 ${name(last.applied.stolen)} 的狀元` : "";
                banner = titleBox(`<span class="reveal">${title}</span>`, `${name(last.seat)}・<span class="reveal">${last.dice.join("・")}${extra}</span>`, r.rank ? "is-big" : "");
            } else {
                banner = titleBox("博狀元", "輪流擲 6 顆骰子，看 4 點（紅）有幾顆拿獎");
            }
            const felt = `<div class="bowl"><img src="assets/bowl.png" alt="" class="bowl-img">${last
                ? last.dice.map((value, i) => `<span class="bowl-spot" style="--bx:${BOWL_SPOTS[i][0]}%;--by:${BOWL_SPOTS[i][1]}%">${A.die(value, { tilt: g.tilts[i], roll: isFresh(g, i), size: "md" })}</span>`).join("")
                : ""}</div>`;
            const seats = A.seats(g.order.map((index) => ({
                name: A.playerName(index),
                sub: `得獎 ${this.count(index)} 個${g.champion && g.champion.seat === index ? "・狀元" : ""}`,
                hue: A.hue(index),
                active: playing && index === seat,
                win: g.phase === "over" && g.champion && g.champion.seat === index
            })));
            const stock = Core.SCHOLAR_AWARDS.map((award) => {
                const left = award.key === "zhuangyuan" ? (g.champion ? 0 : 1) : g.stock[award.key];
                const holder = award.key === "zhuangyuan" && g.champion ? `<small>${name(g.champion.seat)}・${g.champion.title}</small>` : "";
                return `<li><span>${award.name}${holder}</span><b class="${left ? "" : "gone"}">${left} / ${award.stock}</b></li>`;
            }).join("");
            const people = g.order.map((index) => `<li><span>${name(index)}<small>${this.awardsOf(index)}</small></span><b>${this.count(index)}</b></li>`).join("");
            let action;
            if (playing) {
                const human = !isBot(seat);
                action = bigButton("sch-roll", human ? "擲 6 顆骰子" : "電腦擲骰中…", `輪到 ${name(seat)}`, { disabled: !human || g.busy });
            } else {
                const champion = g.champion ? `${name(g.champion.seat)} 是狀元！` : "這次沒有人中狀元";
                action = `<p class="turn-note">獎項發完了・${champion}</p>${bigButton("sch-restart", "再博一次", "獎項重新放滿")}`;
            }
            return {
                banner,
                seats,
                felt,
                side: `${panel("獎項剩餘<small>共 63 個</small>", `<ol class="log stock">${stock}</ol>`)}
                    ${panel("每人得獎", `<ol class="log">${people}</ol>`, "grow")}
                    ${action}
                    <p class="side-note"><a href="help.html#scholar">⌘ 看博狀元完整規則</a></p>`
            };
        },
        actions: {
            "sch-roll"() {
                const g = scholar.g;
                if (g.phase !== "playing" || g.busy || isBot(scholar.seat())) {
                    return;
                }
                const token = A.epoch;
                g.busy = true;
                scholar.roll(token).finally(() => {
                    g.busy = false;
                    if (token === A.epoch) {
                        A.render();
                    }
                });
            },
            "sch-restart"() {
                scholar.reset();
                A.render();
            }
        }
    };

    // ---------- 快艇骰子 ----------

    const yacht = {
        g: null,
        reset() {
            const order = A.state.players.map((_, index) => index);
            this.g = {
                order,
                sheets: order.map(() => ({})),
                turn: 0,
                rollNo: 0,
                dice: [],
                held: [false, false, false, false, false],
                round: 1,
                phase: "playing",
                tilts: [],
                busy: false,
                fresh: false
            };
        },
        seat() {
            return this.g.order[this.g.turn];
        },
        botNeeded() {
            return this.g.phase === "playing" && isBot(this.seat());
        },
        after() {
            kick(this);
        },
        async roll() {
            const g = this.g;
            const fresh = new Set();
            g.dice = Array.from({ length: 5 }, (_, i) => {
                if (g.rollNo > 0 && g.held[i]) {
                    return g.dice[i];
                }
                fresh.add(i);
                return Core.rollDie(A.rng, 6);
            });
            g.tilts = g.dice.map((_, i) => (fresh.has(i) ? A.tilt() : g.tilts[i]));
            g.rollNo += 1;
            await show(g, fresh);
        },
        pick(key) {
            const g = this.g;
            g.sheets[g.turn][key] = Core.yachtScore(g.dice, key);
            g.rollNo = 0;
            g.dice = [];
            g.held = [false, false, false, false, false];
            g.turn += 1;
            if (g.turn >= g.order.length) {
                g.turn = 0;
                g.round += 1;
            }
            if (g.round > Core.YACHT_CATEGORIES.length) {
                g.phase = "over";
                const best = Math.max(...g.sheets.map((sheet) => Core.yachtTotals(sheet).total));
                if (g.sheets.some((sheet, i) => Core.yachtTotals(sheet).total === best && !isBot(g.order[i]))) {
                    A.sound.win();
                }
            }
        },
        async botTurn(token) {
            const g = this.g;
            if (!(await botPause(token, 800))) {
                return;
            }
            const sheet = g.sheets[g.turn];
            if (g.rollNo === 0) {
                await this.roll();
                return;
            }
            const keep = Core.yachtBotKeep(g.dice, sheet);
            const pickNow = g.rollNo >= 3 || keep.length === 5 || Core.yachtScore(g.dice, "yacht") || (Core.yachtScore(g.dice, "largeStraight") && Core.yachtOpen(sheet).includes("largeStraight"));
            if (pickNow) {
                this.pick(Core.yachtBotPick(g.dice, sheet));
                return;
            }
            g.held = g.dice.map((_, i) => keep.includes(i));
            A.render();
            if (!(await botPause(token, 600))) {
                return;
            }
            await this.roll();
        },
        best() {
            const g = this.g;
            const sheet = g.sheets[g.turn];
            let top = null;
            for (const key of Core.yachtOpen(sheet)) {
                const value = Core.yachtScore(g.dice, key);
                if (!top || value > top.value) {
                    top = { key, value };
                }
            }
            return top;
        },
        render() {
            const g = this.g;
            const seat = this.seat();
            const playing = g.phase === "playing";
            const human = playing && !isBot(seat);
            const rolled = g.rollNo > 0;
            const best = rolled ? this.best() : null;
            const catName = (key) => Core.YACHT_CATEGORIES.find((c) => c.key === key).name;
            const totals = g.sheets.map((sheet) => Core.yachtTotals(sheet));
            let banner;
            if (!playing) {
                const top = Math.max(...totals.map((t) => t.total));
                const winners = g.order.filter((_, i) => totals[i].total === top);
                banner = titleBox(`${winners.map(name).join("、")} 贏！`, `${top} 分`, "is-big");
            } else {
                banner = titleBox(`快艇骰子・第 ${Math.min(g.round, 13)} / 13 輪`, best && best.value ? `<span class="reveal">預估最高：${catName(best.key)} ${best.value} 分</span>` : `${name(seat)} 的回合`);
            }
            const canHold = human && rolled && g.rollNo < 3 && !g.busy;
            const dice = rolled
                ? `<div class="dice-row yacht-dice">${g.dice.map((value, i) => `<div class="hold-slot">${A.die(value, { size: "lg", tilt: g.tilts[i], roll: isFresh(g, i), held: g.held[i], act: canHold ? "yacht-hold" : "", index: i })}<small>${g.held[i] ? "已保留" : canHold ? "點一下保留" : ""}</small></div>`).join("")}</div>`
                : hint(playing ? `${name(seat)} 的回合，先擲第一次` : "遊戲結束");
            let control = "";
            if (playing) {
                const left = 3 - g.rollNo;
                control = `<div class="felt-actions">
                    ${bigButton("yacht-roll", human ? (rolled ? "再擲骰" : "擲骰") : "電腦擲骰中…", human ? (left > 0 ? `第 ${g.rollNo + 1} / 3 次・還可擲 ${left} 次` : "三次用完了，請記分") : "", { disabled: !human || left <= 0 || g.busy })}
                    <p class="felt-tip">${human && rolled ? "點骰子保留，在右邊計分表選一格記分。" : ""}</p>
                </div>`;
            } else {
                control = `<div class="felt-actions">${bigButton("yacht-restart", "再玩一局", "")}</div>`;
            }
            const head = g.order.map((index, i) => `<th scope="col" class="${playing && i === g.turn ? "is-turn" : ""}">${esc(A.state.players[index].name)}</th>`).join("");
            const row = (category) => {
                const cells = g.order.map((index, i) => {
                    const value = g.sheets[i][category.key];
                    if (typeof value === "number") {
                        return `<td>${value === 0 ? "—" : value}</td>`;
                    }
                    if (human && i === g.turn && rolled && !g.busy) {
                        const preview = Core.yachtScore(g.dice, category.key);
                        return `<td><button type="button" class="score-pick${preview ? "" : " is-zero"}" data-act="yacht-pick" data-key="${category.key}" aria-label="${category.name} 記 ${preview} 分">${preview}</button></td>`;
                    }
                    return "<td class=\"empty\"></td>";
                }).join("");
                return `<tr><th scope="row">${category.name}</th>${cells}</tr>`;
            };
            const sumRow = (label, pick, cls) => `<tr class="${cls}"><th scope="row">${label}</th>${totals.map((t) => `<td>${pick(t)}</td>`).join("")}</tr>`;
            const upper = Core.YACHT_CATEGORIES.filter((c) => c.upper).map(row).join("");
            const lower = Core.YACHT_CATEGORIES.filter((c) => !c.upper).map(row).join("");
            const sheet = `<table class="score-table">
                <thead><tr><th scope="col">項目</th>${head}</tr></thead>
                <tbody>
                    <tr class="section"><th colspan="${g.order.length + 1}">上半部</th></tr>
                    ${upper}
                    ${sumRow("小計", (t) => t.upper, "subtotal")}
                    ${sumRow(`加分<small>滿 ${Core.YACHT_BONUS_LINE}</small>`, (t) => (t.bonus ? `+${t.bonus}` : "—"), "subtotal")}
                    <tr class="section"><th colspan="${g.order.length + 1}">下半部</th></tr>
                    ${lower}
                    ${sumRow("總分", (t) => t.total, "total")}
                </tbody>
            </table>`;
            return {
                banner,
                felt: `${dice}${control}`,
                side: `${panel("計分表", sheet, "grow score-panel")}
                    <p class="side-note">葫蘆 25、小順 30、大順 40、快艇 50；上半部滿 63 分加 35。<a href="help.html#yacht">完整規則</a></p>`
            };
        },
        actions: {
            "yacht-roll"() {
                const g = yacht.g;
                if (g.phase !== "playing" || g.busy || isBot(yacht.seat()) || g.rollNo >= 3) {
                    return;
                }
                g.busy = true;
                yacht.roll().finally(() => {
                    g.busy = false;
                    A.render();
                });
            },
            "yacht-hold"(el) {
                const g = yacht.g;
                if (g.busy || g.rollNo === 0 || g.rollNo >= 3) {
                    return;
                }
                const i = Number(el.dataset.index);
                g.held[i] = !g.held[i];
                A.render();
                const again = document.querySelector(`.die[data-act="yacht-hold"][data-index="${i}"]`);
                if (again) {
                    again.focus();
                }
            },
            "yacht-pick"(el) {
                const g = yacht.g;
                if (g.busy || g.rollNo === 0 || isBot(yacht.seat())) {
                    return;
                }
                yacht.pick(el.dataset.key);
                A.render();
            },
            "yacht-restart"() {
                yacht.reset();
                A.render();
            }
        }
    };

    // ---------- 豬骰 ----------

    const pig = {
        g: null,
        reset() {
            const order = A.state.players.map((_, index) => index);
            this.g = { order, scores: order.map(() => 0), turn: 0, turnTotal: 0, rolls: [], last: null, bust: false, phase: "playing", log: [], winner: null, tilt: 0, busy: false, fresh: false };
        },
        seat() {
            return this.g.order[this.g.turn];
        },
        target() {
            return A.state.settings.pigTarget;
        },
        botNeeded() {
            return this.g.phase === "playing" && isBot(this.seat());
        },
        after() {
            kick(this);
        },
        async botTurn(token) {
            const g = this.g;
            if (!(await botPause(token, 800))) {
                return;
            }
            const level = A.state.players[this.seat()].level;
            const holdAt = [0, 15, 20, 25][level];
            if (g.turnTotal > 0 && Core.pigBotHolds(g.turnTotal, g.scores[g.turn], this.target(), holdAt)) {
                this.hold();
                return;
            }
            await this.roll(token);
        },
        async roll(token) {
            const g = this.g;
            const value = Core.rollDie(A.rng, 6);
            g.last = value;
            g.tilt = A.tilt();
            if (value === 1) {
                g.bust = true;
                g.log.unshift({ seat: this.seat(), text: `擲到 1，本回合 ${g.turnTotal} 分歸零`, bust: true });
                g.turnTotal = 0;
                g.rolls.push(1);
                await show(g);
                if (!(await botPause(token, 1400))) {
                    return;
                }
                this.endTurn();
                return;
            }
            g.turnTotal += value;
            g.rolls.push(value);
            await show(g);
        },
        hold() {
            const g = this.g;
            g.scores[g.turn] += g.turnTotal;
            g.log.unshift({ seat: this.seat(), text: `${g.rolls.join("・")} → 入帳 ${g.turnTotal} 分` });
            if (g.scores[g.turn] >= this.target()) {
                g.phase = "over";
                g.winner = this.seat();
                if (!isBot(g.winner)) {
                    A.sound.win();
                }
                return;
            }
            this.endTurn();
        },
        endTurn() {
            const g = this.g;
            g.turn = (g.turn + 1) % g.order.length;
            g.turnTotal = 0;
            g.rolls = [];
            g.last = null;
            g.bust = false;
        },
        render() {
            const g = this.g;
            const seat = this.seat();
            const playing = g.phase === "playing";
            const human = playing && !isBot(seat);
            const target = this.target();
            const banner = playing
                ? titleBox(g.bust ? "<span class=\"reveal\">擲到 1！歸零</span>" : "豬骰", g.bust ? `${name(seat)} 這回合白做工` : `擲到 1，本回合歸零・先到 ${target} 分贏`, g.bust ? "is-bad" : "")
                : titleBox(`${name(g.winner)} 贏！`, `先到 ${target} 分`, "is-big");
            const dieHtml = g.last
                ? A.die(g.last, { size: "xl", tilt: g.tilt, roll: isFresh(g, 0) })
                : "<span class=\"die-slot xl\"></span>";
            const shown = g.bust ? g.rolls.slice(0, -1) : g.rolls;
            const felt = `<div class="pig-stage">
                ${dieHtml}
                <p class="pig-number reveal">${g.last || "—"}</p>
                <p class="pig-turn reveal">本回合累積 <b>${g.turnTotal}</b> 分</p>
                <p class="muted reveal">${shown.length ? `這回合：${shown.join("・")}` : playing ? `輪到 ${name(seat)}` : ""}</p>
                <div class="pig-buttons">
                    ${playing ? `${bigButton("pig-roll", human ? "再擲" : "電腦擲骰中…", "繼續累積分數", { disabled: !human || g.busy })}
                    ${bigButton("pig-hold", "停手入帳", `把 ${g.turnTotal} 分加進總分`, { disabled: !human || g.busy || g.turnTotal === 0, primary: false })}` : bigButton("pig-restart", "再玩一局", "")}
                </div>
            </div>`;
            const seats = A.seats(g.order.map((index, i) => ({
                name: A.playerName(index),
                sub: `總分 ${g.scores[i]}`,
                hue: A.hue(index),
                active: playing && i === g.turn,
                win: g.winner === index
            })));
            const log = g.log.length
                ? `<ol class="log">${g.log.slice(0, 6).map((item) => `<li${item.bust ? " class=\"is-bust\"" : ""}><span>${name(item.seat)}<small>${item.text}</small></span></li>`).join("")}</ol>`
                : "<p class=\"muted\">還沒開始。</p>";
            const scores = g.order.map((index, i) => `<li><span>${name(index)}</span><b>${g.scores[i]}</b><i class="bar" style="--p:${Math.min(100, (g.scores[i] / target) * 100).toFixed(0)}%"></i></li>`).join("");
            return {
                banner,
                seats,
                felt,
                side: `${panel("本局紀錄", log, "grow")}
                    ${panel(`玩家分數<small>目標 ${target}</small>`, `<ol class="log scores">${scores}</ol>`)}
                    ${rulesBox("每回合可以一直擲，點數累加；擲到 1 這回合的分數全部歸零並換人。見好就收，按「停手入帳」。", "pig")}`
            };
        },
        actions: {
            "pig-roll"() {
                const g = pig.g;
                if (g.phase !== "playing" || g.busy || isBot(pig.seat())) {
                    return;
                }
                const token = A.epoch;
                g.busy = true;
                pig.roll(token).finally(() => {
                    g.busy = false;
                    if (token === A.epoch) {
                        A.render();
                    }
                });
            },
            "pig-hold"() {
                const g = pig.g;
                if (g.phase !== "playing" || g.busy || isBot(pig.seat()) || !g.turnTotal) {
                    return;
                }
                pig.hold();
                A.render();
            },
            "pig-restart"() {
                pig.reset();
                A.render();
            }
        }
    };

    const all = { free, highlow, eighteen, sicbo, liar, scholar, yacht, pig };
    for (const [id, game] of Object.entries(all)) {
        game.reset();
        A.register(id, game);
    }
    A.start();
})();
