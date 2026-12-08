/*
 * 猜 Logo：畫面與互動。題庫在 data.js（使用者的修改與停用在 bank.js，載入後用 Core.applyBank 套上去），純計算在 core.js。
 * 題目用 canvas 畫：模糊用 CSS blur、局部放大用裁切、剪影把有顏色的像素換成深色。
 * 手機連線用 party/client.js（PartyHost，聚會手機服務 8769），手機畫面在 phone.js；答案檢查與計分都在主畫面。
 */
(function () {
    "use strict";

    const Core = window.LogoQuizCore;
    // data.js 套上 bank.js 的修改，停用的題目拿掉（window.LogoQuizData 本身不動）。
    const DATA = { items: Core.applyBank(window.LogoQuizData.items) };
    const STORE_KEY = "logo_quiz_v1";
    const LETTERS = ["A", "B", "C", "D"];
    const BY_ID = Object.fromEntries(DATA.items.map((item) => [item.id, item]));
    // 測試用：網址加 ?seed=數字 讓出題固定。
    const SEED = Number(new URLSearchParams(location.search).get("seed")) || 0;
    const rng = SEED ? Core.seeded(SEED) : Math.random;

    const $ = (id) => document.getElementById(id);
    const els = {};
    [
        "flap-0", "flap-1", "flap-2", "flap-3", "setup", "game", "result",
        "cat-list", "mode-list", "answer-list", "player-mode-list", "name-list", "names-label", "names-note",
        "count-select", "seconds-select", "level-select", "big-toggle", "big-state", "textzoom-toggle", "textzoom-state", "sound-toggle", "sound-state", "pool-note", "start",
        "ticket-kicker", "ticket-title", "ticket-badge", "gate-no", "gate-cat", "countdown", "countdown-num", "canvas-box", "logo-canvas",
        "pause-cover", "reveal-meter", "reveal-fill", "ticket-caption",
        "pane-choice", "choice-list", "pane-type", "type-score", "type-streak", "type-input", "type-feedback", "hint-first", "hint-length",
        "type-skip", "pane-host", "host-list", "host-none", "host-reveal", "pane-reveal", "reveal-title", "reveal-mark", "reveal-who",
        "reveal-points", "reveal-change", "reveal-names", "reveal-note", "next", "pause", "quit",
        "passports-heading", "passport-list", "turn-line", "turn-cheer",
        "result-title", "result-sub", "podium", "log-body", "result-total", "again", "to-setup", "quit-dialog", "keys-dialog", "sound",
        "bank-button", "flag-button",
        "phone-toggle", "phone-state", "phone-box", "phone-ready", "phone-off", "qr-button", "qr-box", "joined-count", "party-launch", "party-message",
        "qr-dialog", "qr-big", "qr-url", "toast", "host-tip", "buzz-list", "pane-phone", "phone-title", "phone-count", "phone-options", "phone-list",
        "phone-reveal", "reveal-rows", "proxy-dialog", "proxy-title", "proxy-note", "proxy-choices", "proxy-form", "proxy-input", "proxy-feedback",
        "proxy-skip", "proxy-close"
    ].forEach((id) => {
        els[id] = $(id);
    });

    // 打包版（build_netlify.py 加上 data-standalone，D-150）：沒有題庫管理與聚會手機服務，只在大螢幕玩。
    const STANDALONE = document.documentElement.hasAttribute("data-standalone");
    let settings = load();
    if (STANDALONE) {
        settings.phone = false;
    }
    let game = null;
    let frame = 0;

    // ---------- 手機連線（聚會手機服務） ----------

    const GAME_ID = "logo-quiz";
    // 這一頁是不是聚會手機服務（8769）開的：只有這樣才連得上手機。
    const served = Boolean(window.PartyHost) && (window.PartyHost.served() || location.pathname.startsWith(`/${GAME_ID}/`));
    let link = null;
    let party = null;
    let qrInfo = null;
    let gameNo = 0;
    let syncTimer = 0;
    let toastTimer = 0;

    if (served) {
        // 從工具中心按「啟動手機連線」換過來的：收下帶過來的設定。
        const carry = window.PartyHost.takeCarry();
        if (carry) {
            settings = Core.sanitize(carry);
            save();
        }
    }

    // ---------- 保存 ----------

    function load() {
        try {
            return Core.sanitize(JSON.parse(localStorage.getItem(STORE_KEY) || "{}"));
        } catch (error) {
            return Core.sanitize({});
        }
    }

    function save() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(settings));
        } catch (error) {
            // 無痕模式或空間不足時只是不記住設定。
        }
    }

    // ---------- 共用 ----------

    function setFlaps(texts) {
        texts.forEach((text, i) => {
            els["flap-" + i].firstElementChild.textContent = text;
        });
    }

    function show(view) {
        document.body.dataset.view = view;
        ["setup", "game", "result"].forEach((id) => {
            els[id].hidden = id !== view;
        });
        window.scrollTo(0, 0);
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function playerNames() {
        return settings.names[settings.players];
    }

    function playerWord() {
        return settings.players === "teams" ? "隊" : "人";
    }

    // ---------- 音效（Web Audio 合成） ----------

    let audio = null;

    function beep(kind) {
        if (!settings.sound) {
            return;
        }
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            const notes = { right: [660, 880], wrong: [220, 165], tick: [990], timeout: [330, 247, 196] }[kind] || [440];
            notes.forEach((freq, i) => {
                const osc = audio.createOscillator();
                const gain = audio.createGain();
                const start = audio.currentTime + i * 0.12;
                osc.type = kind === "wrong" || kind === "timeout" ? "triangle" : "sine";
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(kind === "tick" ? 0.05 : 0.14, start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + (kind === "tick" ? 0.08 : 0.22));
                osc.connect(gain).connect(audio.destination);
                osc.start(start);
                osc.stop(start + 0.25);
            });
        } catch (error) {
            // 沒有音效裝置時安靜地玩。
        }
    }

    // ---------- 設定畫面 ----------

    function renderSetup() {
        setFlaps(["猜 Logo 報到櫃台", Core.PLAYER_MODES.find((m) => m.id === settings.players).name, settings.big ? "大字投影" : "機場大廳", "準備登機"]);
        document.body.dataset.skin = "airport";

        els["cat-list"].replaceChildren(...Core.CATEGORIES.map((cat) => {
            const count = DATA.items.filter((item) => item.cat === cat.id).length;
            const label = el("label", "check-card");
            const input = el("input");
            input.type = "checkbox";
            input.value = cat.id;
            input.checked = settings.cats.includes(cat.id);
            input.addEventListener("change", () => {
                const next = Core.CATEGORIES.map((c) => c.id).filter((id) => (id === cat.id ? input.checked : settings.cats.includes(id)));
                if (!next.length) {
                    input.checked = true;
                    return;
                }
                settings.cats = next;
                save();
                renderPoolNote();
            });
            label.append(input, el("i", "box"), el("span", "", cat.name), el("small", "", `${count} 題`));
            return label;
        }));

        radios(els["mode-list"], "mode", Core.MODES.concat(Core.MIX), settings.mode, (value) => {
            settings.mode = value;
        });
        radios(els["answer-list"], "answer", Core.ANSWERS, settings.answer, (value) => {
            settings.answer = value;
        });
        radios(els["player-mode-list"], "players", Core.PLAYER_MODES, settings.players, (value) => {
            settings.players = value;
            renderNames();
            sync();
            setFlaps(["猜 Logo 報到櫃台", Core.PLAYER_MODES.find((m) => m.id === value).name, settings.big ? "大字投影" : "機場大廳", "準備登機"]);
        });

        fillSelect(els["count-select"], Core.COUNTS.map((n) => [n, n + " 題"]), settings.count, (value) => {
            settings.count = Number(value);
            renderPoolNote();
        });
        fillSelect(els["seconds-select"], Core.SECONDS.map((n) => [n, n + " 秒"]), settings.seconds, (value) => {
            settings.seconds = Number(value);
        });
        fillSelect(els["level-select"], Core.LEVELS.map((l) => [l.id, l.name]), settings.level, (value) => {
            settings.level = Number(value);
            renderPoolNote();
        });
        els["big-toggle"].checked = settings.big;
        els["textzoom-toggle"].checked = settings.textZoom;
        els["sound-toggle"].checked = settings.sound;
        els["phone-toggle"].checked = settings.phone;
        renderToggles();
        renderNames();
        renderPoolNote();
        renderPhone();
    }

    function radios(box, name, list, current, onPick) {
        box.replaceChildren(...list.map((option) => {
            const label = el("label", "radio-card");
            const input = el("input");
            input.type = "radio";
            input.name = name;
            input.value = option.id;
            input.checked = option.id === current;
            input.addEventListener("change", () => {
                onPick(option.id);
                save();
            });
            label.append(input, el("i", "dot"), el("span", "", option.name));
            return label;
        }));
    }

    function fillSelect(select, options, current, onPick) {
        select.replaceChildren(...options.map(([value, text]) => {
            const option = el("option", "", text);
            option.value = String(value);
            option.selected = value === current;
            return option;
        }));
        select.onchange = () => {
            onPick(select.value);
            save();
        };
    }

    function renderToggles() {
        els["big-state"].textContent = settings.big ? "開" : "關";
        els["textzoom-state"].textContent = settings.textZoom ? "開" : "關";
        els["sound-state"].textContent = settings.sound ? "開" : "關";
        els["phone-state"].textContent = settings.phone ? "開" : "關";
    }

    function renderNames() {
        const mode = settings.players;
        const list = settings.names[mode];
        els["names-label"].textContent = mode === "teams" ? "隊伍名稱" : "玩家名單";
        els["names-note"].textContent = mode === "solo" ? "" : `${list.length} ${playerWord()}，最多 ${Core.MAX_PLAYERS} ${playerWord()}`;
        const chips = list.map((name, index) => {
            const chip = el("span", "name-chip");
            chip.style.setProperty("--who", `var(--hub-logo-team-${index})`);
            const input = el("input");
            input.value = name;
            input.maxLength = 12;
            input.setAttribute("aria-label", `${mode === "teams" ? "隊伍" : "玩家"} ${index + 1} 名稱`);
            input.addEventListener("change", () => {
                const value = input.value.trim();
                if (value && !list.some((other, i) => i !== index && other === value)) {
                    list[index] = value;
                } else {
                    input.value = list[index];
                }
                save();
                renderJoined();
                sync();
            });
            chip.append(el("i", "who-dot"), input);
            if (phoneSetup()) {
                // 名字旁標這個名字有沒有手機在用（照名字比對）。
                chip.append(el("small", "chip-status"));
            }
            const min = mode === "teams" ? 2 : 1;
            if (mode !== "solo" && list.length > min) {
                const remove = el("button", "chip-x");
                remove.type = "button";
                remove.setAttribute("aria-label", `移除 ${name}`);
                remove.innerHTML = '<svg class="icon"><use href="#i-x"/></svg>';
                remove.addEventListener("click", () => {
                    list.splice(index, 1);
                    save();
                    renderNames();
                    sync();
                });
                chip.append(remove);
            }
            return chip;
        });
        if (mode !== "solo" && list.length < Core.MAX_PLAYERS) {
            const add = el("button", "name-add");
            add.type = "button";
            add.innerHTML = `<svg class="icon"><use href="#i-plus"/></svg>新增${mode === "teams" ? "隊伍" : "玩家"}`;
            add.addEventListener("click", () => {
                const pool = mode === "teams" ? ["紅隊", "藍隊", "綠隊", "黃隊", "紫隊", "粉紅隊"] : ["爸爸", "媽媽", "哥哥", "姊姊", "弟弟", "妹妹", "阿公", "阿嬤"];
                list.push(pool.find((name) => !list.includes(name)) || `玩家 ${list.length + 1}`);
                save();
                renderNames();
                sync();
                const inputs = els["name-list"].querySelectorAll("input");
                inputs[inputs.length - 1].select();
            });
            chips.push(add);
        }
        els["name-list"].replaceChildren(...chips);
        // 名字框會排成兩行時，設定頁改用緊湊的排法（見 styles.css 的 .is-crowded）。
        document.querySelector(".setup-grid").classList.toggle("is-crowded", chips.length > 3);
        renderJoined();
    }

    // ---------- 設定頁的手機連線 ----------

    // 設定頁要不要顯示「已加入／未加入」：打開用手機作答、而且是聚會手機服務開的。
    function phoneSetup() {
        return settings.phone && served;
    }

    // 這個座位現在有沒有手機在用（名字要對得上，名單剛改過時舊狀態不算）。
    function joinedSeat(index, name) {
        const seats = party && Array.isArray(party.seats) ? party.seats : [];
        const seat = seats[index];
        return Boolean(seat && seat.online && seat.name === name);
    }

    function renderJoined() {
        if (!phoneSetup()) {
            return;
        }
        const list = playerNames();
        const word = settings.players === "teams" ? "隊" : "人";
        let count = 0;
        els["name-list"].querySelectorAll(".name-chip").forEach((chip, index) => {
            const on = joinedSeat(index, list[index]);
            count += on ? 1 : 0;
            const status = chip.querySelector(".chip-status");
            if (status) {
                status.textContent = on ? "已加入" : "未加入";
                status.classList.toggle("is-on", on);
            }
        });
        els["joined-count"].textContent = `已加入 ${count}／${list.length} 支手機`;
        els["joined-count"].title = `${list.length} ${word}，一個名字一支手機`;
    }

    function renderPhone() {
        const on = settings.phone;
        els["phone-box"].hidden = !on;
        els["phone-ready"].hidden = !(on && served);
        els["phone-off"].hidden = !(on && !served);
        if (on && served) {
            loadQr();
        }
        renderJoined();
    }

    async function loadQr() {
        if (qrInfo || !link) {
            return;
        }
        try {
            qrInfo = await link.info();
        } catch (error) {
            els["qr-box"].textContent = "連不上";
            return;
        }
        if (qrInfo.qr && qrInfo.qr.length) {
            els["qr-box"].innerHTML = qrInfo.qr[0];
            els["qr-big"].innerHTML = qrInfo.qr[0];
            els["qr-url"].textContent = qrInfo.urls[0];
        } else {
            els["qr-box"].textContent = "沒有 Wi-Fi";
            els["qr-big"].textContent = "找不到區網位址，請確認電腦有連 Wi-Fi";
        }
    }

    // 可以給手機頂替的格子：「玩家 N」「第 N 隊」或空白、還沒有手機的；單人模式那一格沒手機就可以頂替。
    function freeSlots(list) {
        if (settings.players === "solo") {
            const seat = party && party.seats ? party.seats[0] : null;
            return list.length && !(seat && seat.claimed) ? [0] : [];
        }
        return window.PartyHost.freeSlots(list, party);
    }

    function joinMax(list) {
        const max = settings.players === "solo" ? 1 : Core.MAX_PLAYERS;
        return max + freeSlots(list).length;
    }

    // 手機自己輸入名字加入：只有開了用手機作答、還在設定頁時收；先頂替可以頂替的格子，沒有才加在最後。
    function onPartyJoin(request) {
        if (!settings.phone) {
            return { error: "主持人沒有打開「用手機作答」" };
        }
        if (document.body.dataset.view !== "setup") {
            return { error: "這局已經開始，請等下一局再加入" };
        }
        const list = playerNames();
        const name = String(request.name || "").trim().slice(0, 12);
        const free = freeSlots(list);
        const result = window.PartyHost.checkJoin(name, list, (settings.players === "solo" ? 1 : Core.MAX_PLAYERS) + free.length);
        if (result.error) {
            return result;
        }
        if (free.length) {
            list[free[0]] = result.name;
        } else {
            list.push(result.name);
        }
        save();
        renderNames();
        sync();
        toast(`${result.name} 用手機加入了`);
        return result;
    }

    function toast(message) {
        clearTimeout(toastTimer);
        els.toast.textContent = message;
        els.toast.hidden = false;
        toastTimer = setTimeout(() => {
            els.toast.hidden = true;
        }, 2600);
    }

    function renderPoolNote() {
        const size = Core.deckSize(DATA.items, settings);
        els["pool-note"].textContent = size >= settings.count
            ? `目前的主題與難度共有 ${size} 題可以出。`
            : `目前的主題與難度只有 ${size} 題，請多勾幾個主題或調高難度。`;
        els["pool-note"].classList.toggle("warn", size < settings.count);
        els.start.disabled = size < settings.count;
    }

    els["big-toggle"].addEventListener("change", () => {
        settings.big = els["big-toggle"].checked;
        renderToggles();
        save();
        setFlaps(["猜 Logo 報到櫃台", Core.PLAYER_MODES.find((m) => m.id === settings.players).name, settings.big ? "大字投影" : "機場大廳", "準備登機"]);
    });
    els["textzoom-toggle"].addEventListener("change", () => {
        settings.textZoom = els["textzoom-toggle"].checked;
        renderToggles();
        save();
    });
    els["sound-toggle"].addEventListener("change", () => {
        settings.sound = els["sound-toggle"].checked;
        renderToggles();
        save();
    });
    els["phone-toggle"].addEventListener("change", () => {
        settings.phone = els["phone-toggle"].checked;
        renderToggles();
        save();
        renderNames();
        renderPhone();
        sync();
    });
    els["qr-button"].addEventListener("click", () => {
        if (qrInfo) {
            els["qr-dialog"].showModal();
        }
    });
    // 工具中心（8765）開的：啟動聚會手機服務並換過去，目前的設定一起帶過去。
    els["party-launch"].addEventListener("click", () => {
        if (!window.PartyHost) {
            els["party-message"].textContent = "讀不到聚會手機服務的程式（party/client.js），請重新整理";
            return;
        }
        window.PartyHost.launch(els["party-launch"], GAME_ID, els["party-message"], { ...settings, phone: true });
    });

    // ---------- 圖片處理 ----------

    const imageCache = new Map();

    function loadImage(src) {
        if (!imageCache.has(src)) {
            imageCache.set(src, new Promise((resolve, reject) => {
                const img = new Image();
                img.decoding = "async";
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error("圖片載入失敗：" + src));
                img.src = src;
            }));
        }
        return imageCache.get(src);
    }

    // 把 Logo 畫到一張 800 寬的底圖：品牌圖切掉四周空白並留邊，國旗整面鋪滿。
    function makeBase(img, item) {
        const isFlag = item.cat === "flag";
        const probe = document.createElement("canvas");
        const pw = 240;
        const ph = Math.max(1, Math.round(pw * (img.naturalHeight || img.height || 1) / (img.naturalWidth || img.width || 1)));
        probe.width = pw;
        probe.height = ph;
        const pctx = probe.getContext("2d", { willReadFrequently: true });
        pctx.drawImage(img, 0, 0, pw, ph);
        let box = { x: 0, y: 0, w: pw, h: ph };
        if (!isFlag) {
            box = contentBox(pctx.getImageData(0, 0, pw, ph)) || box;
        }
        const sx = box.x / pw * (img.naturalWidth || img.width);
        const sy = box.y / ph * (img.naturalHeight || img.height);
        const sw = box.w / pw * (img.naturalWidth || img.width);
        const sh = box.h / ph * (img.naturalHeight || img.height);
        const pad = isFlag ? 0 : 0.08;
        const width = 800;
        const inner = width * (1 - pad * 2);
        let dw = inner;
        let dh = inner * sh / sw;
        const maxH = isFlag ? 800 : inner * 0.75;
        if (dh > maxH) {
            dh = maxH;
            dw = maxH * sw / sh;
        }
        const height = isFlag ? Math.round(dh) : Math.round(dh + width * pad * 2);
        const canvas = document.createElement("canvas");
        canvas.width = isFlag ? Math.round(dw) : width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, sw, sh, (canvas.width - dw) / 2, (height - dh) / 2, dw, dh);
        return canvas;
    }

    // 找出不是透明、也不是接近白色背景的範圍。
    function contentBox(data) {
        const { width, height } = data;
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                const i = (y * width + x) * 4;
                const a = data.data[i + 3];
                const r = data.data[i];
                const g = data.data[i + 1];
                const b = data.data[i + 2];
                if (a > 24 && !(r > 244 && g > 244 && b > 244)) {
                    minX = Math.min(minX, x);
                    maxX = Math.max(maxX, x);
                    minY = Math.min(minY, y);
                    maxY = Math.max(maxY, y);
                }
            }
        }
        if (maxX < 0) {
            return null;
        }
        return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    }

    // 剪影：白色（低彩度、高亮度）留淺色，其他有顏色的像素一律換成深色。
    function makeSilhouette(base, item) {
        const canvas = document.createElement("canvas");
        canvas.width = base.width;
        canvas.height = base.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(base, 0, 0);
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const dark = hexToRgb(getCss("--hub-logo-ink"));
        const light = hexToRgb(getCss("--hub-logo-paper"));
        const px = image.data;
        for (let i = 0; i < px.length; i += 4) {
            const a = px[i + 3];
            if (a < 16) {
                continue;
            }
            const max = Math.max(px[i], px[i + 1], px[i + 2]);
            const min = Math.min(px[i], px[i + 1], px[i + 2]);
            const isWhite = max > 215 && max - min < 40;
            const target = isWhite ? light : dark;
            px[i] = target[0];
            px[i + 1] = target[1];
            px[i + 2] = target[2];
            px[i + 3] = item.cat === "flag" ? 255 : a;
        }
        ctx.putImageData(image, 0, 0);
        return canvas;
    }

    // 局部放大的起點：從 Logo 有內容的地方挑一點（同一題固定）。
    function pickFocus(base, seed) {
        const ctx = base.getContext("2d", { willReadFrequently: true });
        const data = ctx.getImageData(0, 0, base.width, base.height).data;
        const local = Core.seeded(Math.round(seed[0] * 1e6) + Math.round(seed[1] * 1e3));
        for (let tries = 0; tries < 400; tries += 1) {
            const fx = 0.12 + local() * 0.76;
            const fy = 0.12 + local() * 0.76;
            const x = Math.floor(fx * base.width);
            const y = Math.floor(fy * base.height);
            const i = (y * base.width + x) * 4;
            const max = Math.max(data[i], data[i + 1], data[i + 2]);
            const min = Math.min(data[i], data[i + 1], data[i + 2]);
            if (data[i + 3] > 120 && !(max > 235 && max - min < 20)) {
                return [fx, fy];
            }
        }
        return seed;
    }

    function getCss(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    function hexToRgb(hex) {
        const value = hex.replace("#", "");
        const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
        return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
    }

    // ---------- 畫題目 ----------

    function sizeCanvas() {
        const canvas = els["logo-canvas"];
        const box = els["canvas-box"].getBoundingClientRect();
        const ratio = window.devicePixelRatio || 1;
        const w = Math.max(1, Math.round(box.width * ratio));
        const h = Math.max(1, Math.round(box.height * ratio));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        return { w, h, ratio };
    }

    // progress：0 剛開始，1 時間到。
    function draw(progress, revealed) {
        const q = game && game.current;
        if (!q || !q.base) {
            return;
        }
        const { w, h, ratio } = sizeCanvas();
        const canvas = els["logo-canvas"];
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, w, h);
        const mode = revealed ? "direct" : q.mode;
        const src = mode === "silhouette" ? q.silhouette : q.base;
        const isFlag = q.item.cat === "flag";
        // 留一點邊，國旗再加細框。
        const margin = 6 * ratio;
        const scale = Math.min((w - margin * 2) / src.width, (h - margin * 2) / src.height);
        const dw = src.width * scale;
        const dh = src.height * scale;
        const dx = (w - dw) / 2;
        const dy = (h - dh) / 2;
        let blur = 0;
        if (mode === "zoom") {
            const zoom = 1 + 3 * Math.pow(Math.max(0, 1 - progress / 0.92), 1.6);
            const sw = src.width / zoom;
            const sh = src.height / zoom;
            const cx = Math.min(Math.max(q.focus[0] * src.width, sw / 2), src.width - sw / 2);
            const cy = Math.min(Math.max(q.focus[1] * src.height, sh / 2), src.height - sh / 2);
            ctx.drawImage(src, cx - sw / 2, cy - sh / 2, sw, sh, dx, dy, dw, dh);
            els["reveal-fill"].style.width = `${Math.round((1 - (zoom - 1) / 3) * 100)}%`;
            els["ticket-caption"].textContent = q.swapped
                ? `Logo 上有品牌文字，改用局部放大・${zoom.toFixed(1)}×`
                : `只露出一部分・放大 ${zoom.toFixed(1)}×，慢慢拉遠`;
        } else {
            ctx.drawImage(src, dx, dy, dw, dh);
        }
        if (mode === "blur") {
            const clear = Math.min(1, progress / 0.95);
            blur = Math.max(0, 0.055 * Math.pow(1 - clear, 1.4)) * Math.max(dw, dh) / ratio;
            els["reveal-fill"].style.width = `${Math.round(clear * 100)}%`;
        }
        canvas.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : "none";
        if (isFlag) {
            ctx.strokeStyle = "rgba(26, 48, 69, 0.28)";
            ctx.lineWidth = Math.max(1, ratio);
            ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
        }
    }

    const CAPTIONS = {
        direct: "完整 Logo，選出答案",
        blur: "隨時間漸漸變清楚",
        zoom: "只露出一部分，慢慢拉遠",
        silhouette: "只看形狀：有顏色的地方都變成深色"
    };

    // ---------- 一局 ----------

    function startGame() {
        const players = playerNames().slice();
        const deck = Core.buildDeck(DATA.items, settings, rng);
        game = {
            players,
            deck,
            index: -1,
            log: [],
            streak: 0,
            current: null,
            playersMode: settings.players,
            answer: settings.answer,
            seconds: settings.seconds,
            // 用手機作答：只有聚會手機服務開的主畫面才有作用。
            phone: settings.phone && Boolean(link),
            no: (gameNo += 1)
        };
        settings.recent = Core.remember(settings.recent, deck.map((q) => q.id));
        save();
        document.body.dataset.skin = settings.big ? "stage" : "airport";
        document.body.dataset.answer = settings.answer;
        document.body.dataset.players = settings.players;
        els.toast.hidden = true;
        renderSound();
        show("game");
        // 先把整局的圖載好，題目之間不用等。
        deck.forEach((q) => loadImage(BY_ID[q.id].img).catch(() => {}));
        nextQuestion();
    }

    async function nextQuestion() {
        cancelAnimationFrame(frame);
        game.index += 1;
        if (game.index >= game.deck.length) {
            finish();
            return;
        }
        const plan = game.deck[game.index];
        const item = BY_ID[plan.id];
        const q = {
            item,
            mode: plan.mode,
            swapped: plan.swapped,
            options: plan.options,
            focus: plan.focus,
            turn: Core.turnOf(game.index, game.players.length, game.answer),
            // 四選一、打字開了手機作答：大家同時在自己的手機上作答，各自計分（marks 每人一筆）。
            multi: game.phone && game.answer !== "host",
            marks: game.players.map(() => ({ done: false, correct: false, left: 0, hints: 0, picked: null, rec: null, how: "" })),
            buzz: [],
            qid: `${game.no}-${game.index + 1}`,
            hints: 0,
            hintText: [],
            elapsed: 0,
            started: 0,
            paused: false,
            done: false,
            lastTick: -1
        };
        if (q.multi) {
            q.turn = -1;
        }
        game.current = q;
        try {
            const img = await loadImage(item.img);
            q.base = makeBase(img, item);
            q.silhouette = q.mode === "silhouette" ? makeSilhouette(q.base, item) : null;
            if (q.mode === "zoom") {
                q.focus = pickFocus(q.base, plan.focus);
            }
        } catch (error) {
            // 圖檔不見（例如品牌圖還沒下載）：換下一題，不算分。
            game.deck.splice(game.index, 1);
            game.index -= 1;
            nextQuestion();
            return;
        }
        renderQuestion();
        q.started = performance.now();
        loop();
        sync();
    }

    function renderQuestion() {
        const q = game.current;
        const n = game.index + 1;
        const total = game.deck.length;
        const cat = Core.categoryOf(q.item.cat);
        const who = q.turn >= 0 ? game.players[q.turn] : "";
        const turnText = game.answer === "host" ? "搶答時間" : q.multi ? "手機作答" : game.players.length === 1 ? "單人挑戰" : `輪到${who}`;
        setFlaps([`第 ${n}／${total} 題`, turnText, Core.modeName(q.mode), `剩 ${game.seconds} 秒`]);
        els["ticket-kicker"].textContent = `登機證・${cat.name}`;
        els["ticket-title"].textContent = q.item.cat === "flag" ? "猜猜看這面國旗" : "猜猜看這個 Logo";
        els["ticket-badge"].textContent = Core.modeName(q.mode);
        // 題目都來自 data.js（套上 bank.js），都可以到題庫管理改；title 不寫答案，免得滑鼠移上去就露餡。
        els["flag-button"].hidden = !window.HubBankLink || !q.item.id;
        els["gate-no"].textContent = String(n).padStart(2, "0");
        els["gate-cat"].textContent = cat.name;
        els["ticket-caption"].textContent = q.swapped
            ? "Logo 上有品牌文字，改用局部放大"
            : q.mode === "direct" && q.item.cat === "flag" ? "完整國旗，選出答案" : CAPTIONS[q.mode];
        els["reveal-meter"].hidden = !(q.mode === "blur" || q.mode === "zoom");
        els["reveal-fill"].style.width = "0%";
        els["pause-cover"].hidden = true;
        els.pause.querySelector("span").textContent = "暫停";
        els.pause.disabled = false;
        document.body.dataset.state = "asking";

        els["pane-reveal"].hidden = true;
        els["pane-choice"].hidden = q.multi || game.answer !== "choice";
        els["pane-type"].hidden = q.multi || game.answer !== "type";
        els["pane-host"].hidden = game.answer !== "host";
        els["pane-phone"].hidden = !q.multi;
        document.body.dataset.phone = game.phone ? "on" : "";

        if (q.multi) {
            renderPhonePane(true);
        } else if (game.answer === "choice") {
            els["choice-list"].replaceChildren(...q.options.map((id, i) => {
                const option = BY_ID[id];
                const button = el("button", "stub");
                button.type = "button";
                button.dataset.id = id;
                button.style.setProperty("--stub", `var(--hub-logo-opt-${i})`);
                button.innerHTML = `<b class="stub-letter">${LETTERS[i]}</b><span class="stub-text"><strong></strong><small></small></span>`;
                button.querySelector("strong").textContent = option.zh;
                const sub = button.querySelector("small");
                sub.textContent = option.en && option.en !== option.zh ? option.en : "";
                sub.hidden = !sub.textContent;
                button.addEventListener("click", () => answerChoice(id));
                return button;
            }));
        } else if (game.answer === "type") {
            els["type-input"].value = "";
            els["type-input"].disabled = false;
            els["type-feedback"].textContent = "";
            els["type-feedback"].className = "type-feedback";
            els["hint-first"].disabled = false;
            els["hint-length"].disabled = false;
            els["type-score"].textContent = Core.totals(game.players, game.log)[Math.max(0, q.turn)];
            els["type-streak"].textContent = game.streak;
            if (!matchMedia("(pointer: coarse)").matches) {
                els["type-input"].focus();
            }
        } else {
            els["host-list"].replaceChildren(...game.players.map((name, i) => {
                const button = el("button", "btn btn-team");
                button.type = "button";
                button.style.setProperty("--who", `var(--hub-logo-team-${i})`);
                button.textContent = `${name}答對`;
                if (i < 6) {
                    const key = el("kbd", "key", String(i + 1));
                    button.append(key);
                }
                button.addEventListener("click", () => settle({ player: i, correct: true }));
                return button;
            }));
            renderBuzz(false);
        }
        renderPassports();
    }

    // ---------- 手機同時作答（大螢幕） ----------

    // 現在的剩餘秒數（手機送來時用，不等下一個畫面更新）。
    function liveLeft() {
        const q = game.current;
        const extra = q.paused ? 0 : performance.now() - q.started;
        return Math.max(0, game.seconds - (q.elapsed + extra) / 1000);
    }

    // 作答狀態：大螢幕只顯示誰送出了，看不到內容。
    function renderPhonePane(fresh) {
        const q = game.current;
        const isType = game.answer === "type";
        if (fresh) {
            els["phone-title"].textContent = isType ? "大家用手機打答案" : "大家用手機選答案";
            els["phone-options"].hidden = isType;
            els["phone-options"].replaceChildren(...(isType ? [] : q.options.map((id, i) => {
                const item = el("li", "phone-option");
                item.style.setProperty("--stub", `var(--hub-logo-opt-${i})`);
                item.append(el("b", "", LETTERS[i]), el("span", "", BY_ID[id].zh));
                return item;
            })));
        }
        let sent = 0;
        els["phone-list"].dataset.count = game.players.length;
        els["pane-phone"].dataset.count = game.players.length;
        els["phone-list"].replaceChildren(...game.players.map((name, i) => {
            const mark = q.marks[i];
            const online = joinedSeat(i, name);
            const row = el("li", "phone-row");
            row.style.setProperty("--who", `var(--hub-logo-team-${i})`);
            let state = "沒連手機";
            if (mark.done) {
                sent += 1;
                state = mark.how === "proxy" ? "已代答" : "已送出";
                row.classList.add("is-sent");
            } else if (mark.rec && mark.rec.tries) {
                state = "作答中";
            } else if (online) {
                state = "還沒送出";
            } else {
                row.classList.add("is-off");
            }
            row.append(el("i", "who-dot"), el("strong", "", name), el("small", "phone-state", state));
            if (!mark.done && !online && !q.done) {
                const proxy = el("button", "proxy-open", "代答");
                proxy.type = "button";
                proxy.setAttribute("aria-label", `替 ${name} 代答`);
                proxy.addEventListener("click", () => openProxy(i));
                row.append(proxy);
            }
            return row;
        }));
        els["phone-count"].textContent = `已送出 ${sent}／${game.players.length}`;
    }

    // 主持人公布：搶答順序（手機按「搶答」），最先按的人的按鈕先選好，按 Enter 就是判他答對。
    function renderBuzz(focusFirst) {
        const q = game.current;
        const on = game.phone;
        els["buzz-list"].hidden = !on;
        els["host-tip"].textContent = on ? (q.buzz.length ? `Enter＝${game.players[q.buzz[0]]}答對` : "等大家按手機搶答") : "誰先答對就按誰";
        if (!on) {
            return;
        }
        els["buzz-list"].replaceChildren(...(q.buzz.length ? q.buzz.map((seat, order) => {
            const item = el("li", "buzz-item");
            item.style.setProperty("--who", `var(--hub-logo-team-${seat})`);
            item.append(el("b", "", String(order + 1)), el("span", "", game.players[seat]));
            return item;
        }) : [el("li", "buzz-empty", "還沒有人搶答")]));
        els["host-list"].querySelectorAll(".btn-team").forEach((button, i) => {
            const order = q.buzz.indexOf(i);
            button.classList.toggle("is-first", order === 0);
            button.dataset.order = order >= 0 ? String(order + 1) : "";
        });
        if (focusFirst && q.buzz.length && !q.done) {
            const active = document.activeElement;
            if (!active || !active.matches("input, select, textarea")) {
                els["host-list"].querySelectorAll(".btn-team")[q.buzz[0]].focus({ preventScroll: true });
            }
        }
    }

    // 有手機的人都送出了就公布；沒有手機在線時等時間到或主持人按公布（代答完全部人也公布）。
    function checkAllDone() {
        const q = game && game.current;
        if (!q || q.done || !q.multi) {
            return;
        }
        const marks = q.marks;
        const online = game.players.map((name, i) => joinedSeat(i, name));
        const allDone = marks.every((mark) => mark.done);
        const onlineDone = online.some(Boolean) && online.every((on, i) => !on || marks[i].done);
        if (allDone || onlineDone) {
            settleAll({});
        }
    }

    function markDone(i, data) {
        const q = game.current;
        Object.assign(q.marks[i], { done: true, left: Math.ceil(liveLeft()) }, data);
    }

    // 收手機送來的內容（聚會手機服務的 inputs）：答案檢查在這裡做。
    function takeInputs() {
        const q = game && game.current;
        if (!q || q.done || !game.phone || !party || !party.inputs || !q.base) {
            return false;
        }
        let changed = false;
        if (game.answer === "host") {
            const order = Core.buzzOrder(party.inputs, q.qid, game.players.length);
            order.forEach((seat) => {
                if (!q.buzz.includes(seat)) {
                    q.buzz.push(seat);
                    changed = true;
                }
            });
            if (changed) {
                beep("tick");
                renderBuzz(true);
            }
            return changed;
        }
        Object.entries(party.inputs).forEach(([key, input]) => {
            const i = Number(key);
            const mark = q.marks[i];
            if (!input || input.qid !== q.qid || !mark || mark.done) {
                return;
            }
            if (game.answer === "choice") {
                const pick = Core.pickIndex(input.value, q.options.length);
                if (pick >= 0) {
                    markDone(i, { picked: q.options[pick], correct: q.options[pick] === q.item.id, how: "phone" });
                    changed = true;
                }
                return;
            }
            const before = mark.rec;
            const rec = Core.applyTyped(q.item, before, input.value);
            if (rec === before) {
                return;
            }
            mark.rec = rec;
            mark.hints = rec.hints.length;
            if (rec.status !== "typing") {
                markDone(i, { correct: rec.status === "right", how: "phone" });
            }
            changed = true;
        });
        if (changed) {
            beep("tick");
            renderPhonePane(false);
        }
        return changed;
    }

    // ---------- 主持人代答（沒有手機的人） ----------

    let proxySeat = -1;

    function openProxy(i) {
        const q = game && game.current;
        if (!q || q.done || q.marks[i].done) {
            return;
        }
        proxySeat = i;
        const isType = game.answer === "type";
        els["proxy-title"].textContent = `替 ${game.players[i]} 代答`;
        els["proxy-note"].textContent = isType ? "他說出答案，主持人打進來；答錯可以再試，代答不能用提示。" : "他說出要選哪一個，主持人替他按。";
        els["proxy-choices"].hidden = isType;
        els["proxy-form"].hidden = !isType;
        els["proxy-feedback"].textContent = "";
        els["proxy-feedback"].className = "type-feedback";
        els["proxy-choices"].replaceChildren(...(isType ? [] : q.options.map((id, n) => {
            const button = el("button", "stub");
            button.type = "button";
            button.style.setProperty("--stub", `var(--hub-logo-opt-${n})`);
            button.innerHTML = '<b class="stub-letter"></b><span class="stub-text"><strong></strong></span>';
            button.querySelector("b").textContent = LETTERS[n];
            button.querySelector("strong").textContent = BY_ID[id].zh;
            button.addEventListener("click", () => {
                const live = game.current;
                if (live === q && !q.done && !q.marks[i].done) {
                    markDone(i, { picked: id, correct: id === q.item.id, how: "proxy" });
                    els["proxy-dialog"].close();
                    afterMark();
                }
            });
            return button;
        })));
        els["proxy-input"].value = "";
        els["proxy-dialog"].showModal();
        if (isType) {
            els["proxy-input"].focus();
        }
    }

    function afterMark() {
        renderPhonePane(false);
        sync();
        checkAllDone();
    }

    els["proxy-form"].addEventListener("submit", (event) => {
        event.preventDefault();
        const q = game && game.current;
        const i = proxySeat;
        if (!q || q.done || i < 0 || q.marks[i].done) {
            els["proxy-dialog"].close();
            return;
        }
        const value = els["proxy-input"].value.trim();
        if (!value) {
            return;
        }
        if (Core.isCorrect(q.item, value)) {
            q.marks[i].rec = { n: 0, tries: 1, hints: [], last: value, status: "right" };
            markDone(i, { correct: true, how: "proxy" });
            els["proxy-dialog"].close();
            afterMark();
            return;
        }
        els["proxy-feedback"].textContent = `「${value}」不對，再想想。`;
        els["proxy-feedback"].className = "type-feedback wrong";
        els["proxy-input"].select();
    });
    els["proxy-skip"].addEventListener("click", () => {
        const q = game && game.current;
        const i = proxySeat;
        if (q && !q.done && i >= 0 && !q.marks[i].done) {
            markDone(i, { correct: false, how: "proxy" });
            afterMark();
        }
        els["proxy-dialog"].close();
    });
    els["proxy-close"].addEventListener("click", () => els["proxy-dialog"].close());

    function remaining() {
        const q = game.current;
        return Math.max(0, game.seconds - q.elapsed / 1000);
    }

    function loop() {
        const q = game && game.current;
        if (!q || q.done) {
            return;
        }
        const now = performance.now();
        if (!q.paused) {
            q.elapsed += now - q.started;
        }
        q.started = now;
        const left = remaining();
        const shown = Math.ceil(left);
        els["countdown-num"].textContent = shown;
        els["flap-3"].firstElementChild.textContent = `剩 ${shown} 秒`;
        els.countdown.classList.toggle("urgent", shown <= 5);
        els["flap-3"].classList.toggle("urgent", shown <= 5);
        els.countdown.style.setProperty("--left", (left / game.seconds).toFixed(4));
        if (shown <= 5 && shown > 0 && shown !== q.lastTick && !q.paused) {
            q.lastTick = shown;
            beep("tick");
        }
        draw(1 - left / game.seconds, false);
        if (left <= 0) {
            if (q.multi) {
                settleAll({ timeout: true });
            } else {
                settle({ player: q.turn, correct: false, timeout: true });
            }
            return;
        }
        frame = requestAnimationFrame(loop);
    }

    function answerChoice(id) {
        const q = game.current;
        if (!q || q.done || q.paused) {
            return;
        }
        const correct = id === q.item.id;
        els["choice-list"].querySelectorAll(".stub").forEach((button) => {
            button.disabled = true;
            if (button.dataset.id === q.item.id) {
                button.classList.add("is-right");
            } else if (button.dataset.id === id) {
                button.classList.add("is-wrong");
            }
        });
        settle({ player: q.turn, correct, picked: id });
    }

    function submitTyped(event) {
        event.preventDefault();
        const q = game && game.current;
        if (!q || q.done || q.paused) {
            return;
        }
        const value = els["type-input"].value;
        if (!value.trim()) {
            return;
        }
        if (Core.isCorrect(q.item, value)) {
            settle({ player: q.turn, correct: true, typed: value });
            return;
        }
        beep("wrong");
        els["type-feedback"].textContent = `「${value.trim()}」不對，再想想。`;
        els["type-feedback"].className = "type-feedback wrong";
        els["type-input"].select();
    }

    function useHint(kind) {
        const q = game && game.current;
        if (!q || q.done || q.paused) {
            return;
        }
        q.hints += 1;
        if (kind === "first") {
            q.hintText.push(`第一個字是「${Core.hintFirst(q.item)}」`);
            els["hint-first"].disabled = true;
        } else {
            q.hintText.push(`中文名稱共 ${Core.hintLength(q.item)} 個字`);
            els["hint-length"].disabled = true;
        }
        els["type-feedback"].textContent = `提示：${q.hintText.join("，")}（−${Core.HINT_COST * q.hints} 分）`;
        els["type-feedback"].className = "type-feedback hint";
        els["type-input"].focus();
    }

    // 一題結束：記分、公布答案。
    function settle(result) {
        const q = game.current;
        if (!q || q.done) {
            return;
        }
        q.done = true;
        cancelAnimationFrame(frame);
        els["flap-3"].classList.remove("urgent");
        const left = Math.ceil(remaining());
        q.leftAtEnd = left;
        const pts = result.correct ? Core.points(left, q.hints) : 0;
        const before = result.player >= 0 ? Core.totals(game.players, game.log)[result.player] : 0;
        const entry = {
            id: q.item.id,
            mode: q.mode,
            player: result.player,
            correct: result.correct,
            timeout: Boolean(result.timeout),
            skipped: Boolean(result.skipped),
            nobody: Boolean(result.nobody),
            picked: result.picked || null,
            left: result.correct ? left : null,
            hints: q.hints,
            points: pts
        };
        game.log.push(entry);
        game.streak = result.correct ? game.streak + 1 : 0;
        beep(result.correct ? "right" : result.timeout ? "timeout" : "wrong");
        canvasReveal();
        renderReveal(entry, before);
        renderPassports();
        sync();
    }

    // 手機同時作答的一題結束：每個人各自記分（剩餘秒數用各自送出時的時間），公布每個人的對錯與得分。
    function settleAll(reason) {
        const q = game.current;
        if (!q || q.done) {
            return;
        }
        q.done = true;
        cancelAnimationFrame(frame);
        if (els["proxy-dialog"].open) {
            els["proxy-dialog"].close();
        }
        els["flap-3"].classList.remove("urgent");
        q.leftAtEnd = Math.ceil(remaining());
        const before = Core.totals(game.players, game.log);
        const results = game.players.map((name, i) => {
            const mark = q.marks[i];
            const correct = mark.done && mark.correct;
            return {
                player: i,
                correct,
                points: correct ? Core.points(mark.left, mark.hints) : 0,
                left: correct ? mark.left : null,
                hints: mark.hints,
                picked: mark.picked,
                typed: mark.rec ? mark.rec.last : "",
                status: !mark.done ? (mark.rec && mark.rec.tries ? "wrong" : "none") : correct ? "right" : mark.rec && mark.rec.status === "skip" ? "skip" : mark.how === "proxy" && game.answer === "type" ? "skip" : "wrong",
                how: mark.how
            };
        });
        const entry = {
            id: q.item.id,
            mode: q.mode,
            player: -1,
            correct: results.some((result) => result.correct),
            timeout: Boolean(reason.timeout),
            skipped: false,
            nobody: !results.some((result) => result.correct),
            picked: null,
            left: null,
            hints: 0,
            points: results.reduce((sum, result) => sum + result.points, 0),
            results
        };
        game.log.push(entry);
        game.streak = entry.correct ? game.streak + 1 : 0;
        beep(entry.correct ? "right" : reason.timeout ? "timeout" : "wrong");
        canvasReveal();
        renderRevealAll(entry, before);
        renderPassports();
        sync();
    }

    // 某人這題的作答內容（公布時給大螢幕與手機看）。
    function answerText(result) {
        if (result.picked) {
            const index = game.current ? game.current.options.indexOf(result.picked) : -1;
            return `選 ${index >= 0 ? LETTERS[index] + "・" : ""}${BY_ID[result.picked].zh}`;
        }
        if (result.status === "skip") {
            return "放棄";
        }
        if (result.typed) {
            return `答「${result.typed}」`;
        }
        return "沒作答";
    }

    function renderRevealAll(entry, before) {
        const item = BY_ID[entry.id];
        const rights = entry.results.filter((result) => result.correct).length;
        document.body.dataset.state = entry.correct ? "right" : "wrong";
        els["ticket-title"].textContent = `${item.zh}・${entry.correct ? `${rights} 人答對` : entry.timeout ? "時間到" : "公布答案"}`;
        els["ticket-badge"].textContent = "公布答案";
        els.pause.disabled = true;
        setFlaps([`第 ${game.index + 1}／${game.deck.length} 題`, `${rights}／${game.players.length} 答對`, "公布答案", `剩 ${entry.timeout ? 0 : game.current.leftAtEnd} 秒`]);
        ["pane-choice", "pane-type", "pane-host", "pane-phone"].forEach((id) => {
            els[id].hidden = true;
        });
        els["pane-reveal"].hidden = false;
        els["pane-reveal"].classList.toggle("is-wrong", !entry.correct);
        els["reveal-title"].textContent = entry.correct ? (rights === game.players.length ? "全員登機！" : "公布答案") : entry.timeout ? "時間到，飛機起飛了" : "這題沒人答對";
        els["reveal-mark"].innerHTML = `<svg class="icon"><use href="#${entry.correct ? "i-check" : "i-x"}"/></svg>`;
        ["reveal-who", "reveal-points", "reveal-change"].forEach((id) => {
            els[id].hidden = true;
        });
        els["reveal-rows"].hidden = false;
        els["reveal-rows"].replaceChildren(...entry.results.map((result, i) => {
            const row = el("li", result.correct ? "reveal-row is-right" : "reveal-row");
            row.style.setProperty("--who", `var(--hub-logo-team-${i})`);
            const mark = el("span", "row-mark");
            mark.innerHTML = `<svg class="icon"><use href="#${result.correct ? "i-check" : "i-x"}"/></svg>`;
            row.append(mark, el("strong", "", game.players[i]), el("span", "row-text", answerText(result)), el("b", "row-points", result.correct ? `＋${result.points}` : "＋0"), el("small", "row-total", `${before[i] + result.points} 分`));
            return row;
        }));
        els["reveal-names"].textContent = [item.zh, item.en !== item.zh ? item.en : ""].filter(Boolean).join("・");
        els["reveal-note"].textContent = noteOf(item);
        els.next.innerHTML = `${game.index + 1 >= game.deck.length ? "看結算" : "下一題"}<svg class="icon"><use href="#i-next"/></svg><kbd class="key">Enter</kbd>`;
        if (!matchMedia("(pointer: coarse)").matches) {
            els.next.focus({ preventScroll: true });
        }
    }

    function canvasReveal() {
        els["logo-canvas"].style.filter = "none";
        els["reveal-meter"].hidden = true;
        els["pause-cover"].hidden = true;
        draw(1, true);
        els["canvas-box"].classList.remove("pop");
        void els["canvas-box"].offsetWidth;
        els["canvas-box"].classList.add("pop");
        els["ticket-caption"].textContent = game.current.item.cat === "flag" ? "完整國旗已顯示" : "完整 Logo 已顯示";
    }

    function renderReveal(entry, before) {
        const item = BY_ID[entry.id];
        const name = entry.player >= 0 ? game.players[entry.player] : "";
        document.body.dataset.state = entry.correct ? "right" : "wrong";
        els["ticket-title"].textContent = `${item.zh}・${entry.correct ? "答對！" : entry.timeout ? "時間到" : "公布答案"}`;
        els["ticket-badge"].textContent = "公布答案";
        els.pause.disabled = true;
        setFlaps([`第 ${game.index + 1}／${game.deck.length} 題`, entry.correct ? `${name}答對` : entry.timeout ? "時間到" : name ? `${name}答錯` : "沒人答對", "公布答案", `剩 ${entry.timeout ? 0 : game.current.leftAtEnd} 秒`]);

        els["pane-choice"].hidden = true;
        els["pane-type"].hidden = true;
        els["pane-host"].hidden = true;
        els["pane-phone"].hidden = true;
        els["pane-reveal"].hidden = false;
        els["reveal-rows"].hidden = true;
        ["reveal-who", "reveal-points", "reveal-change"].forEach((id) => {
            els[id].hidden = false;
        });
        els["pane-reveal"].classList.toggle("is-wrong", !entry.correct);
        els["reveal-title"].textContent = entry.correct ? "已登機！" : entry.timeout ? "時間到，飛機起飛了" : "差一點！";
        els["reveal-mark"].innerHTML = `<svg class="icon"><use href="#${entry.correct ? "i-check" : "i-x"}"/></svg>`;
        let who = "";
        if (game.answer === "choice" && entry.picked) {
            const pickedIndex = game.current.options.indexOf(entry.picked);
            who = `${game.players.length > 1 ? name : "你"}選 ${LETTERS[pickedIndex]}・${BY_ID[entry.picked].zh}`;
        } else if (entry.correct && game.answer === "type") {
            who = `${game.players.length > 1 ? name : "你"}答「${entry.correct ? els["type-input"].value.trim() : ""}」`;
        } else if (entry.correct) {
            who = `${name}答對`;
        } else if (entry.skipped) {
            who = "跳過這一題";
        } else if (entry.nobody) {
            who = "這題沒人答對";
        } else if (entry.timeout) {
            who = "沒有在時間內答對";
        }
        els["reveal-who"].textContent = who;
        els["reveal-points"].textContent = entry.correct ? `＋${entry.points}` : "＋0";
        els["reveal-points"].classList.toggle("zero", !entry.correct);
        els["reveal-change"].textContent = entry.player >= 0 && game.players.length > 0
            ? `${game.players.length > 1 ? name + " " : ""}${before} 分 → ${before + entry.points} 分${entry.hints ? `（用了 ${entry.hints} 次提示）` : ""}`
            : "";
        els["reveal-names"].textContent = [item.zh, item.en !== item.zh ? item.en : ""].filter(Boolean).join("・");
        els["reveal-note"].textContent = noteOf(item);
        els.next.innerHTML = `${game.index + 1 >= game.deck.length ? "看結算" : "下一題"}<svg class="icon"><use href="#i-next"/></svg><kbd class="key">Enter</kbd>`;
        if (!matchMedia("(pointer: coarse)").matches) {
            els.next.focus({ preventScroll: true });
        }
    }

    function noteOf(item) {
        if (item.cat === "flag") {
            const capital = item.capital && item.capital !== "—" ? `首都：${item.capital}` : "";
            return [item.cont, capital, item.note].filter(Boolean).join("・");
        }
        return [item.country ? `${item.country}品牌` : "", item.note].filter(Boolean).join("・");
    }

    function renderPassports() {
        const scores = Core.totals(game.players, game.log);
        const q = game.current;
        els["passports-heading"].textContent = game.playersMode === "teams" ? "參賽隊伍" : game.players.length === 1 ? "我的護照" : "家庭旅客";
        els["passport-list"].dataset.count = game.players.length;
        els["passport-list"].replaceChildren(...game.players.map((name, i) => {
            const card = el("div", "passport");
            card.style.setProperty("--who", `var(--hub-logo-team-${i})`);
            if (q && !q.done && q.turn === i && game.players.length > 1) {
                card.classList.add("is-turn");
            }
            const stamps = Core.stamps(i, game.log, BY_ID);
            card.innerHTML = '<span class="passport-spine">護照</span><span class="passport-main"><strong></strong><b></b></span><span class="stamps"></span>';
            card.querySelector("strong").textContent = name;
            card.querySelector("b").textContent = `${scores[i]} 分`;
            card.querySelector(".stamps").replaceChildren(...stamps.map((cat) => el("i", "stamp", Core.categoryOf(cat).stamp)));
            return card;
        }));
        if (!q) {
            return;
        }
        if (q.done) {
            els["turn-line"].textContent = game.index + 1 >= game.deck.length ? "最後一題了" : "準備下一題";
            els["turn-cheer"].textContent = game.log[game.log.length - 1].correct ? "漂亮！" : "下一題加油！";
        } else if (game.answer === "host") {
            els["turn-line"].textContent = game.phone ? "手機按搶答，主持人判定" : "主持人判定誰先答對";
            els["turn-cheer"].textContent = "大家一起搶答！";
        } else if (q.multi) {
            els["turn-line"].textContent = "大家同時用手機作答";
            els["turn-cheer"].textContent = "答得越快分越高！";
        } else if (game.players.length > 1) {
            els["turn-line"].textContent = `輪到${game.players[q.turn]}${game.answer === "type" ? "作答" : "選答案"}`;
            els["turn-cheer"].textContent = game.playersMode === "teams" ? "隊友可以幫忙想！" : "全家一起猜！";
        } else {
            els["turn-line"].textContent = `連對 ${game.streak} 題`;
            els["turn-cheer"].textContent = "加油！";
        }
    }

    // ---------- 題庫管理（HubBankLink，tools/party-banks/link.js） ----------

    function openBank(opts) {
        if (!window.HubBankLink) {
            return;
        }
        window.HubBankLink.open("logo-quiz", opts);
    }

    els["bank-button"].addEventListener("click", () => openBank());
    // 「這題有問題」：先暫停（主持人要切到別的分頁），再到題庫管理定位這一題。
    els["flag-button"].addEventListener("click", () => {
        const q = game && game.current;
        if (!q) {
            return;
        }
        if (!q.done && !q.paused) {
            togglePause();
        }
        openBank({ item: q.item.id });
    });

    function togglePause() {
        const q = game && game.current;
        if (!q || q.done) {
            return;
        }
        q.paused = !q.paused;
        els["pause-cover"].hidden = !q.paused;
        els.pause.querySelector("span").textContent = q.paused ? "繼續" : "暫停";
        els.pause.querySelector("use").setAttribute("href", q.paused ? "#i-play" : "#i-pause");
        if (game.answer === "type" && !q.multi) {
            els["type-input"].disabled = q.paused;
            if (!q.paused) {
                els["type-input"].focus();
            }
        }
        // 暫停時手機也不收作答。
        sync();
    }

    // ---------- 結算 ----------

    function finish() {
        cancelAnimationFrame(frame);
        const played = game.log.length;
        document.body.dataset.state = "";
        document.body.dataset.skin = "airport";
        const ranking = Core.ranking(game.players, game.log);
        const solo = game.players.length === 1;
        let bestNote = "";
        if (solo && played === game.deck.length) {
            const key = String(game.deck.length);
            const previous = settings.best[key];
            if (previous === undefined || ranking[0].score > previous) {
                settings.best[key] = ranking[0].score;
                bestNote = previous === undefined ? "（第一次紀錄）" : `（新紀錄！之前最高 ${previous} 分）`;
            } else {
                bestNote = `（${key} 題最高 ${previous} 分）`;
            }
            save();
        }
        setFlaps(["航班抵達", `${played} 題完成`, Core.PLAYER_MODES.find((m) => m.id === game.playersMode).name, "最終結算"]);
        els["result-sub"].textContent = `${played} 題完整登機紀錄・${Core.ANSWERS.find((a) => a.id === game.answer).name}・每題 ${game.seconds} 秒`;
        els.podium.replaceChildren(...ranking.map((entry) => {
            const card = el("div", "passport podium-card");
            card.style.setProperty("--who", `var(--hub-logo-team-${entry.index})`);
            if (entry.rank === 1 && !solo) {
                card.classList.add("is-winner");
            }
            const stamps = Core.stamps(entry.index, game.log, BY_ID);
            card.innerHTML = '<span class="passport-spine">護照</span><span class="passport-main"><strong></strong><b></b></span><span class="stamps"></span>';
            card.querySelector("strong").textContent = entry.name;
            card.querySelector("b").textContent = `${entry.score} 分${solo ? bestNote : entry.rank === 1 ? "・冠軍" : `・第 ${entry.rank} 名`}`;
            card.querySelector(".stamps").replaceChildren(...stamps.map((cat) => el("i", "stamp", Core.categoryOf(cat).stamp)));
            if (entry.rank === 1 && !solo) {
                const star = el("span", "winner-star");
                star.innerHTML = '<svg class="icon"><use href="#i-star"/></svg>';
                card.prepend(star);
            }
            return card;
        }));
        els["log-body"].replaceChildren(...game.log.map((entry, i) => {
            const item = BY_ID[entry.id];
            const row = el("tr", entry.correct ? "" : "is-miss");
            const thumb = el("td", "thumb-cell");
            const img = el("img", item.cat === "flag" ? "thumb flag" : "thumb");
            img.src = item.img;
            img.alt = "";
            img.loading = "lazy";
            thumb.append(img);
            if (entry.results) {
                // 手機同時作答：誰答對、各得幾分寫在「誰答」，結果寫幾人答對。
                const rights = entry.results.filter((result) => result.correct);
                const best = rights.reduce((max, result) => Math.max(max, result.left), 0);
                row.append(
                    el("td", "num", String(i + 1)),
                    thumb,
                    el("td", "name", item.zh),
                    el("td", "", Core.categoryOf(item.cat).name),
                    el("td", "", Core.modeName(entry.mode)),
                    el("td", "who-cell", rights.length ? rights.map((result) => `${game.players[result.player]} +${result.points}`).join("、") : "—"),
                    el("td", rights.length ? "ok" : "bad", `${rights.length}／${entry.results.length} 答對`),
                    el("td", "num", rights.length ? `${best} 秒` : "—"),
                    el("td", "num pts", entry.points ? `+${entry.points}` : "0")
                );
                return row;
            }
            const result = entry.correct ? "答對" : entry.timeout ? "超時" : entry.skipped ? "跳過" : entry.nobody ? "沒人答對" : "答錯";
            row.append(
                el("td", "num", String(i + 1)),
                thumb,
                el("td", "name", item.zh),
                el("td", "", Core.categoryOf(item.cat).name),
                el("td", "", Core.modeName(entry.mode)),
                el("td", "", entry.player >= 0 ? game.players[entry.player] : "—"),
                el("td", entry.correct ? "ok" : "bad", result),
                el("td", "num", entry.correct ? `${entry.left} 秒` : "—"),
                el("td", "num pts", entry.points ? `+${entry.points}` : "0")
            );
            return row;
        }));
        els["result-total"].textContent = solo
            ? `${game.players[0]} ${ranking[0].score} 分${bestNote}`
            : ranking.map((entry) => `${entry.name} ${entry.score} 分${entry.rank === 1 ? "（勝）" : ""}`).join("・");
        game.current = null;
        show("result");
        sync();
    }

    // ---------- 事件 ----------

    els.start.addEventListener("click", startGame);
    els.next.addEventListener("click", () => {
        if (game && game.current && game.current.done) {
            nextQuestion();
        }
    });
    els["pane-type"].addEventListener("submit", submitTyped);
    els["hint-first"].addEventListener("click", () => useHint("first"));
    els["hint-length"].addEventListener("click", () => useHint("length"));
    els["type-skip"].addEventListener("click", () => {
        const q = game && game.current;
        if (q && !q.done && !q.paused) {
            settle({ player: q.turn, correct: false, skipped: true });
        }
    });
    els["host-none"].addEventListener("click", () => settle({ player: -1, correct: false, nobody: true }));
    els["phone-reveal"].addEventListener("click", () => settleAll({}));
    els["host-reveal"].addEventListener("click", () => settle({ player: -1, correct: false, nobody: true }));
    els.pause.addEventListener("click", togglePause);
    els.quit.addEventListener("click", () => openQuit());
    els["quit-dialog"].addEventListener("close", () => {
        if (els["quit-dialog"].returnValue === "end") {
            // 正在進行的這題不算。
            if (game && game.current && !game.current.done) {
                game.current.done = true;
            }
            finish();
        } else if (game && game.current && game.current.paused) {
            togglePause();
        }
    });
    els.again.addEventListener("click", startGame);
    els["to-setup"].addEventListener("click", () => {
        renderSetup();
        show("setup");
        sync();
    });

    // ---------- 快速鍵 ----------
    // 用 event.code（實體鍵位）判斷，開著注音輸入法也能用。

    let keysPaused = false;
    let escArmed = 0;

    function openKeys() {
        const q = game && game.current;
        keysPaused = Boolean(document.body.dataset.view === "game" && q && !q.done && !q.paused);
        if (keysPaused) {
            togglePause();
        }
        els["keys-dialog"].showModal();
    }

    els["keys-dialog"].addEventListener("close", () => {
        if (keysPaused && game && game.current && game.current.paused) {
            togglePause();
        }
        keysPaused = false;
    });
    document.querySelectorAll("[data-keys-open]").forEach((button) => button.addEventListener("click", openKeys));

    function renderSound() {
        els.sound.setAttribute("aria-pressed", String(settings.sound));
        els.sound.querySelector("span").textContent = settings.sound ? "音效" : "靜音";
        els.sound.classList.toggle("is-off", !settings.sound);
    }

    function toggleSound() {
        settings.sound = !settings.sound;
        els["sound-toggle"].checked = settings.sound;
        renderToggles();
        renderSound();
        save();
    }

    els.sound.addEventListener("click", toggleSound);

    function openQuit() {
        if (game && game.current && !game.current.done && !game.current.paused) {
            togglePause();
        }
        els["quit-dialog"].showModal();
    }

    const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"];
    const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6"];
    const CHOICE_KEYS = ["KeyA", "KeyB", "KeyC", "KeyD"];

    function digitIndex(code) {
        const i = DIGITS.indexOf(code);
        return i >= 0 ? i : NUMPAD.indexOf(code);
    }

    document.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
            return;
        }
        // 對話框開著時交給對話框（Esc 關閉）；? 也可以關掉快速鍵一覽。
        if (els["keys-dialog"].open) {
            if (event.key === "?") {
                event.preventDefault();
                els["keys-dialog"].close();
            }
            return;
        }
        // 代答與 QR code 視窗：交給視窗本身（Esc 關閉、Enter 送出）。
        if (els["proxy-dialog"].open || els["qr-dialog"].open) {
            return;
        }
        // 結束這局：Enter 或再按一次 Q 結束並結算，Esc 繼續玩（對話框本身處理）。
        if (els["quit-dialog"].open) {
            if ((event.code === "Enter" || event.code === "NumpadEnter" || event.code === "KeyQ") && !event.repeat) {
                event.preventDefault();
                els["quit-dialog"].close("end");
            }
            return;
        }
        const code = event.code;
        const view = document.body.dataset.view;
        const target = event.target;
        const inField = target.matches && target.matches("input, select, textarea");
        const onButton = target.closest && target.closest("button, a, label");
        const enter = code === "Enter" || code === "NumpadEnter";
        const take = () => {
            event.preventDefault();
            return !event.repeat;
        };
        if (event.key === "?" && !(inField && target === els["type-input"])) {
            if (take()) {
                openKeys();
            }
            return;
        }
        if (view === "setup") {
            if (enter && !inField && !onButton && !els.start.disabled && take()) {
                startGame();
            } else if (code === "KeyE" && !STANDALONE && !inField && take()) {
                els["bank-button"].click();
            }
            return;
        }
        if (view === "result") {
            if (((enter && !onButton) || code === "KeyR") && take()) {
                startGame();
            } else if ((code === "Escape" || code === "KeyS") && take()) {
                els["to-setup"].click();
            }
            return;
        }
        const q = game && game.current;
        if (!q) {
            return;
        }
        // 打字框裡：Enter 送出（表單本身處理）、↑↓ 提示、Esc 連按兩下跳過，其他鍵照常打字。
        if (target === els["type-input"]) {
            if (code === "ArrowUp" && !q.done && take()) {
                if (!els["hint-first"].disabled) {
                    useHint("first");
                }
            } else if (code === "ArrowDown" && !q.done && take()) {
                if (!els["hint-length"].disabled) {
                    useHint("length");
                }
            } else if (code === "Escape" && !q.done && take()) {
                if (Date.now() - escArmed < 2000) {
                    escArmed = 0;
                    els["type-skip"].click();
                } else {
                    escArmed = Date.now();
                    els["type-feedback"].textContent = "再按一次 Esc 跳過這一題";
                    els["type-feedback"].className = "type-feedback hint";
                }
            }
            return;
        }
        if (inField) {
            return;
        }
        if (code === "KeyQ") {
            if (take()) {
                openQuit();
            }
            return;
        }
        if (code === "KeyM") {
            if (take()) {
                toggleSound();
            }
            return;
        }
        if (q.done) {
            // 焦點在「下一題」按鈕上時，Enter 和空白鍵交給按鈕本身（不然會跳兩題）。
            if ((((enter || code === "Space") && target !== els.next) || code === "ArrowRight") && take()) {
                nextQuestion();
            }
            return;
        }
        if (code === "KeyP") {
            if (take()) {
                togglePause();
            }
            return;
        }
        if (q.paused) {
            return;
        }
        if (q.multi) {
            // 手機同時作答：大螢幕不收答案，Enter 提早公布。
            if (enter && !onButton && take()) {
                settleAll({});
            }
            return;
        }
        if (game.answer === "choice") {
            let index = CHOICE_KEYS.indexOf(code);
            if (index < 0) {
                index = digitIndex(code);
            }
            if (index >= 0 && q.options[index] && take()) {
                answerChoice(q.options[index]);
            }
        } else if (game.answer === "host") {
            const index = digitIndex(code);
            if (index >= 0 && index < game.players.length && take()) {
                settle({ player: index, correct: true });
            } else if ((code === "Digit0" || code === "Numpad0") && take()) {
                settle({ player: -1, correct: false, nobody: true });
            } else if (enter && !onButton && take()) {
                settle({ player: -1, correct: false, nobody: true });
            }
        } else if (game.answer === "type") {
            // 焦點不在打字框時，按字母或數字就回到打字框。
            if (/^(Key[A-Z]|Digit\d)$/.test(code) && !event.repeat) {
                els["type-input"].focus();
            }
        }
    });

    window.addEventListener("resize", () => {
        const q = game && game.current;
        if (q && q.base && document.body.dataset.view === "game") {
            draw(q.done ? 1 : 1 - remaining() / game.seconds, q.done);
        }
    });

    // ---------- 和聚會手機服務同步 ----------

    function sync() {
        if (!link) {
            return;
        }
        clearTimeout(syncTimer);
        syncTimer = setTimeout(pushNow, 0);
    }

    function seatsOf(names) {
        return names.map((name) => ({ name }));
    }

    function pushNow() {
        const view = document.body.dataset.view;
        if (view === "setup" || !game) {
            const names = playerNames();
            const phone = settings.phone;
            // 開了用手機作答、還在設定頁時，手機可以自己輸入名字加入。
            link.push({ phase: phone ? "setup" : "off", qid: "", accepting: false, once: false, seats: seatsOf(names), public: { phase: phone ? "setup" : "off" }, join: phone && view === "setup" ? { max: joinMax(names) } : null });
            return;
        }
        const seats = seatsOf(game.players);
        if (!game.phone) {
            link.push({ phase: "off", qid: "", accepting: false, once: false, seats, public: { phase: "off" }, join: null });
            return;
        }
        if (view === "result") {
            const standings = Core.ranking(game.players, game.log).map((entry) => ({ seat: entry.index, rank: entry.rank, score: entry.score }));
            link.push({ phase: "finished", qid: `${game.no}-end`, accepting: false, once: false, seats, public: { phase: "finished", standings, total: game.players.length }, join: null });
            return;
        }
        const q = game.current;
        if (!q || !q.base) {
            return;
        }
        const scores = Core.totals(game.players, game.log);
        const base = { n: game.index + 1, total: game.deck.length, answer: game.answer, cat: Core.categoryOf(q.item.cat).name, mode: Core.modeName(q.mode), scores };
        if (!q.done) {
            const pub = { phase: "asking", ...base, paused: q.paused, seconds: game.seconds };
            const priv = {};
            if (game.answer === "choice") {
                // 選項的名字可以給手機（不標哪個對）；答案只在公布後才放進 public。
                pub.options = q.options.map((id) => ({ zh: BY_ID[id].zh, en: BY_ID[id].en && BY_ID[id].en !== BY_ID[id].zh ? BY_ID[id].en : "" }));
                q.marks.forEach((mark, i) => {
                    if (mark.done) {
                        priv[String(i)] = { picked: q.options.indexOf(mark.picked), how: mark.how };
                    }
                });
            } else if (game.answer === "type") {
                q.marks.forEach((mark, i) => {
                    const rec = mark.rec;
                    if (rec || mark.done) {
                        // 提示與「答錯了」只給這支手機自己看。
                        priv[String(i)] = {
                            status: mark.done ? (mark.correct ? "right" : "skip") : rec.status,
                            tries: rec ? rec.tries : 0,
                            last: rec ? rec.last : "",
                            hints: (rec ? rec.hints : []).map((kind) => (kind === "first" ? `第一個字是「${Core.hintFirst(q.item)}」` : `中文名稱共 ${Core.hintLength(q.item)} 個字`)),
                            used: rec ? rec.hints : [],
                            n: rec ? rec.n : 0,
                            how: mark.how
                        };
                    }
                });
            } else {
                pub.buzz = q.buzz.slice();
            }
            link.push({ phase: "asking", qid: q.qid, accepting: !q.paused, once: game.answer !== "type", seats, public: pub, private: priv, join: null });
            return;
        }
        const entry = game.log[game.log.length - 1];
        const results = entry.results || game.players.map((name, i) => ({
            player: i,
            correct: entry.correct && entry.player === i,
            points: entry.player === i ? entry.points : 0,
            status: entry.player === i ? (entry.correct ? "right" : "wrong") : "none"
        }));
        const pub = {
            phase: "reveal",
            ...base,
            answerName: { zh: q.item.zh, en: q.item.en && q.item.en !== q.item.zh ? q.item.en : "" },
            results: results.map((result) => ({ correct: result.correct, points: result.points, text: entry.results ? answerText(result) : "" })),
            winner: entry.results ? -1 : entry.player,
            buzz: q.buzz.slice(),
            last: game.index + 1 >= game.deck.length
        };
        link.push({ phase: "reveal", qid: q.qid, accepting: false, once: true, seats, public: pub, join: null });
    }

    function onParty(state) {
        if (state) {
            party = state;
        }
        const view = document.body.dataset.view;
        if (view === "setup") {
            renderJoined();
            return;
        }
        const q = game && game.current;
        if (view !== "game" || !q || q.done) {
            return;
        }
        if (q.multi) {
            const changed = takeInputs();
            renderPhonePane(false);
            if (changed) {
                sync();
            }
            checkAllDone();
        } else if (game.answer === "host" && game.phone) {
            if (takeInputs()) {
                sync();
            }
        }
    }

    function initParty() {
        if (!served) {
            if (STANDALONE) {
                return;
            }
            // 工具中心（8765）才有 HubServices（啟動聚會手機服務用）；聚會手機服務上沒有這個檔。
            const script = document.createElement("script");
            script.src = "../../assets/services.js";
            document.head.append(script);
            return;
        }
        link = window.PartyHost.connect(GAME_ID, onParty, onPartyJoin);
        sync();
    }

    initParty();
    renderSetup();
    show("setup");
    window.LogoQuizApp = { get game() { return game; }, get settings() { return settings; }, get party() { return party; } };
})();
