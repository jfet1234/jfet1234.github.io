/*
 * 美式彈珠台：畫面、點陣顯示板、輸入、音效與存檔。
 * 規則與物理都在 core.js；主題配色在 themes.js。
 */
(function () {
    "use strict";

    const Core = window.PinballCore;
    const Themes = window.PinballThemes;
    const STORAGE_KEY = "pinball_arcade_v1";
    const MAX_HIGH_SCORES = 5;
    const DMD_W = 128;
    const DMD_H = 32;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const $ = (id) => document.getElementById(id);
    const els = {
        root: document.body,
        table: $("table"),
        dmd: $("dmd"),
        tableWrap: $("table-wrap"),
        startOverlay: $("start-overlay"),
        pauseOverlay: $("pause-overlay"),
        overOverlay: $("over-overlay"),
        startButton: $("start-button"),
        resumeButton: $("resume-button"),
        restartButton: $("restart-button"),
        againButton: $("again-button"),
        pauseButton: $("pause-button"),
        soundButton: $("sound-button"),
        themeSelect: $("theme-select"),
        themeCards: $("theme-cards"),
        launchButton: $("launch-button"),
        nudgeButton: $("nudge-button"),
        finalScore: $("final-score"),
        finalNote: $("final-note"),
        statScore: $("stat-score"),
        statBall: $("stat-ball"),
        statMultiplier: $("stat-multiplier"),
        statLocks: $("stat-locks"),
        statMode: $("stat-mode"),
        statHigh: $("stat-high"),
        highScores: $("high-scores"),
        laneNames: $("lane-names")
    };

    // ── 存檔 ──────────────────────────────────────────────

    function loadSave() {
        const fallback = { version: 1, theme: "neon", sound: true, highScores: [] };
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
            if (!raw || typeof raw !== "object") return fallback;
            return {
                version: 1,
                theme: Themes.getTheme(raw.theme).id,
                sound: raw.sound !== false,
                highScores: Array.isArray(raw.highScores)
                    ? raw.highScores.filter((item) => item && Number.isFinite(item.score)).slice(0, MAX_HIGH_SCORES)
                    : []
            };
        } catch (error) {
            return fallback;
        }
    }

    function persist() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.save));
        } catch (error) {
            // 無痕模式或儲存空間滿了：遊戲照玩，只是不記錄
        }
    }

    function recordHighScore(score) {
        if (score <= 0) return -1;
        const entry = { score, theme: state.theme.id, date: new Date().toISOString().slice(0, 10) };
        const list = state.save.highScores.concat(entry).sort((a, b) => b.score - a.score).slice(0, MAX_HIGH_SCORES);
        state.save.highScores = list;
        persist();
        return list.indexOf(entry);
    }

    const state = {
        save: loadSave(),
        theme: null,
        game: Core.createGame(),
        input: { left: false, right: false, launch: false, nudge: false },
        keys: new Set(),
        pointers: new Map(),
        lastPointerDown: 0,
        paused: false,
        accumulator: 0,
        lastFrame: 0,
        scale: 1,
        dpr: 1,
        staticLayer: null,
        rampLayer: null,
        flashes: new Map(),
        particles: [],
        popups: [],
        trails: new Map(),
        ambient: [],
        shake: { x: 0, y: 0 },
        messages: [],
        message: null,
        dmdKey: "",
        statsKey: "",
        attractIndex: 0
    };

    // ── 主題 ──────────────────────────────────────────────

    function applyTheme(id, options) {
        state.theme = Themes.getTheme(id);
        state.save.theme = state.theme.id;
        const c = state.theme.colors;
        const style = document.documentElement.style;
        style.setProperty("--pb-bg-top", c.bgTop);
        style.setProperty("--pb-bg-bottom", c.bgBottom);
        style.setProperty("--pb-panel", c.panel);
        style.setProperty("--pb-panel-line", c.panelLine);
        style.setProperty("--pb-accent", c.accent);
        style.setProperty("--pb-accent-glow", c.accentGlow);
        style.setProperty("--pb-gold", c.gold);
        style.setProperty("--pb-wall", c.wall);
        style.setProperty("--pb-text", c.text);
        style.setProperty("--pb-text-soft", c.textSoft);
        style.setProperty("--pb-dmd", c.dmd);
        style.setProperty("--pb-dmd-bg", c.dmdBg);
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", c.bgBottom);
        els.themeSelect.value = state.theme.id;
        els.themeCards.querySelectorAll(".theme-card").forEach((card) => {
            card.setAttribute("aria-pressed", String(card.dataset.theme === state.theme.id));
        });
        els.laneNames.textContent = state.theme.lanes.join(" ");
        document.querySelectorAll("[data-word]").forEach((node) => {
            node.textContent = state.theme.words[node.dataset.word];
        });
        Sound.theme = state.theme.sound;
        state.ambient = [];
        state.dmdKey = "";
        if (!options || options.save !== false) persist();
        rebuildLayers();
    }

    function buildThemeCards() {
        els.themeSelect.innerHTML = Themes.THEMES.map((theme) => `<option value="${theme.id}">${theme.name}</option>`).join("");
        els.themeCards.innerHTML = Themes.THEMES.map((theme) => `
            <button class="theme-card" type="button" data-theme="${theme.id}" aria-pressed="false">
                <canvas width="120" height="200" aria-hidden="true"></canvas>
                <span class="theme-card-name">${theme.name}</span>
                <span class="theme-card-tagline">${theme.tagline}</span>
            </button>`).join("");
        els.themeCards.querySelectorAll(".theme-card").forEach((card) => {
            const theme = Themes.getTheme(card.dataset.theme);
            const canvas = card.querySelector("canvas");
            const ctx = canvas.getContext("2d");
            ctx.scale(canvas.width / Core.WIDTH, canvas.height / Core.HEIGHT);
            drawStatic(ctx, theme, state.game.table);
            drawPreviewParts(ctx, theme, state.game.table);
            card.addEventListener("click", () => applyTheme(theme.id));
        });
    }

    // ── 繪圖：靜態層 ──────────────────────────────────────

    function mulberry(seed) {
        let value = seed;
        return function () {
            value |= 0;
            value = value + 0x6D2B79F5 | 0;
            let t = Math.imul(value ^ value >>> 15, 1 | value);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    function outlinePath(ctx, table) {
        ctx.beginPath();
        ctx.moveTo(20, Core.HEIGHT);
        table.arc.slice().reverse().forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.lineTo(590, Core.HEIGHT);
        ctx.closePath();
    }

    function strokePoints(ctx, points) {
        ctx.beginPath();
        points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
    }

    function drawDecor(ctx, theme) {
        const c = theme.colors;
        const random = mulberry(theme.id.length * 977);
        ctx.save();
        if (theme.decor === "grid") {
            const sun = ctx.createLinearGradient(0, 470, 0, 640);
            sun.addColorStop(0, c.gold);
            sun.addColorStop(1, c.accent);
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = sun;
            ctx.beginPath();
            ctx.arc(285, 600, 110, Math.PI, 0);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.fillStyle = c.bgBottom;
            for (let y = 520, gap = 4; y < 600; y += 16, gap += 2) ctx.fillRect(170, y, 230, gap);
            ctx.strokeStyle = c.decor;
            ctx.lineWidth = 1.2;
            for (let index = -8; index <= 8; index += 1) strokePoints(ctx, [[285, 600], [285 + index * 70, Core.HEIGHT]]);
            for (let y = 606, gap = 6; y < Core.HEIGHT; y += gap, gap *= 1.35) strokePoints(ctx, [[20, y], [590, y]]);
            ctx.strokeStyle = c.decorAlt;
            ctx.lineWidth = 1;
            for (let index = 0; index < 5; index += 1) strokePoints(ctx, [[40, 120 + index * 90], [560, 80 + index * 90]]);
        } else if (theme.decor === "stars") {
            const nebula = ctx.createRadialGradient(200, 420, 10, 200, 420, 260);
            nebula.addColorStop(0, c.decorAlt);
            nebula.addColorStop(1, "transparent");
            ctx.fillStyle = nebula;
            ctx.fillRect(0, 0, Core.WIDTH, Core.HEIGHT);
            ctx.fillStyle = c.decor;
            for (let index = 0; index < 170; index += 1) {
                ctx.globalAlpha = 0.3 + random() * 0.7;
                ctx.beginPath();
                ctx.arc(random() * Core.WIDTH, random() * Core.HEIGHT, 0.5 + random() * 1.4, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 0.5;
            ctx.fillStyle = c.decorAlt;
            ctx.beginPath();
            ctx.arc(420, 600, 46, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = c.decor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(420, 600, 80, 16, -0.35, 0, Math.PI * 2);
            ctx.stroke();
        } else if (theme.decor === "bubbles") {
            ctx.fillStyle = c.decorAlt;
            for (let index = 0; index < 5; index += 1) {
                ctx.globalAlpha = 0.5;
                ctx.beginPath();
                const x = 80 + index * 110;
                ctx.moveTo(x - 20, 0);
                ctx.lineTo(x + 20, 0);
                ctx.lineTo(x + 90, Core.HEIGHT);
                ctx.lineTo(x + 30, Core.HEIGHT);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
            ctx.strokeStyle = c.decor;
            ctx.lineWidth = 1.4;
            for (let index = 0; index < 60; index += 1) {
                ctx.beginPath();
                ctx.arc(random() * Core.WIDTH, random() * Core.HEIGHT, 2 + random() * 7, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.strokeStyle = c.decorAlt;
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            [[150, 1.1], [235, 0.8], [335, 0.9], [420, 1.2]].forEach(([x, height]) => {
                ctx.beginPath();
                ctx.moveTo(x, Core.HEIGHT);
                for (let y = 0; y < 200 * height; y += 10) ctx.lineTo(x + Math.sin(y / 18) * 10, Core.HEIGHT - y);
                ctx.stroke();
            });
        } else if (theme.decor === "leaves") {
            ctx.strokeStyle = c.decorAlt;
            ctx.lineWidth = 1;
            for (let y = 380; y < 700; y += 26) {
                const offset = (y / 26) % 2 ? 0 : 26;
                for (let x = 140 + offset; x < 440; x += 52) ctx.strokeRect(x, y, 50, 24);
            }
            ctx.fillStyle = c.decor;
            for (let index = 0; index < 26; index += 1) {
                const side = index % 2 ? 1 : -1;
                const x = side > 0 ? 560 - random() * 70 : 30 + random() * 70;
                const y = 200 + random() * 700;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(side * (0.6 + random()));
                ctx.beginPath();
                ctx.ellipse(0, 0, 24 + random() * 14, 8 + random() * 4, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            ctx.globalAlpha = 0.35;
            ctx.strokeStyle = c.gold;
            ctx.lineWidth = 2;
            strokePoints(ctx, [[215, 650], [285, 560], [355, 650], [215, 650]]);
            strokePoints(ctx, [[245, 650], [285, 600], [325, 650]]);
        }
        ctx.restore();
    }

    function glowStroke(ctx, theme, width, draw) {
        ctx.save();
        ctx.strokeStyle = theme.colors.wall;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = theme.colors.wallGlow;
        ctx.shadowBlur = 10;
        draw();
        ctx.restore();
    }

    function label(ctx, text, x, y, size, color, angle) {
        ctx.save();
        ctx.translate(x, y);
        if (angle) ctx.rotate(angle);
        ctx.font = `800 ${size}px "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = color;
        ctx.fillText(text, 0, 0);
        ctx.restore();
    }

    function drawStatic(ctx, theme, table) {
        const c = theme.colors;
        ctx.fillStyle = c.bgBottom;
        ctx.fillRect(0, 0, Core.WIDTH, Core.HEIGHT);
        ctx.save();
        outlinePath(ctx, table);
        const gradient = ctx.createLinearGradient(0, 0, 0, Core.HEIGHT);
        gradient.addColorStop(0, c.bgTop);
        gradient.addColorStop(1, c.bgBottom);
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.clip();
        drawDecor(ctx, theme);
        // 發射通道
        ctx.fillStyle = c.bgBottom;
        ctx.globalAlpha = 0.7;
        ctx.fillRect(550, 330, 40, Core.HEIGHT);
        ctx.globalAlpha = 1;
        ctx.restore();

        glowStroke(ctx, theme, 4, () => {
            strokePoints(ctx, [[20, Core.HEIGHT], ...table.arc.slice().reverse(), [590, Core.HEIGHT]]);
            strokePoints(ctx, [[550, Core.HEIGHT], [550, 340]]);
            strokePoints(ctx, table.leftGuide);
            strokePoints(ctx, table.rightGuide);
            strokePoints(ctx, table.leftDeflector);
            strokePoints(ctx, table.rightDeflector);
        });
        glowStroke(ctx, theme, 8, () => {
            [180, 250, 320, 390].forEach((x) => strokePoints(ctx, [[x, 105], [x, 160]]));
        });
        ctx.save();
        ctx.strokeStyle = c.wall;
        ctx.globalAlpha = 0.6;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 2;
        strokePoints(ctx, [[550, 340], [590, 300]]);
        ctx.restore();

        ctx.fillStyle = c.wall;
        table.posts.forEach((post) => {
            ctx.beginPath();
            ctx.arc(post.x, post.y, post.r, 0, Math.PI * 2);
            ctx.fill();
        });

        table.slingShapes.forEach((shape) => {
            ctx.beginPath();
            shape.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.closePath();
            ctx.fillStyle = c.sling;
            ctx.fill();
            ctx.strokeStyle = c.wall;
            ctx.lineWidth = 2;
            ctx.stroke();
        });

        const saucer = table.saucer;
        ctx.fillStyle = c.bgBottom;
        ctx.beginPath();
        ctx.arc(saucer.x, saucer.y, saucer.r + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = c.gold;
        ctx.lineWidth = 3;
        ctx.stroke();

        const entry = table.rampEntry;
        ctx.save();
        ctx.strokeStyle = c.rampEdge;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        strokePoints(ctx, [[entry.x1, entry.y1], [entry.x2, entry.y2]]);
        ctx.restore();

        label(ctx, theme.words.ramp, 196, 585, 15, c.textSoft, -0.56);
        label(ctx, theme.words.saucer, saucer.x, saucer.y + 34, 13, c.textSoft);
        label(ctx, theme.words.orbit, 524, 400, 13, c.textSoft, -Math.PI / 2);
        label(ctx, theme.words.drops, 285, 495, 12, c.textSoft);
        label(ctx, theme.title, 285, 985, 18, c.textSoft);
    }

    // 主題卡預覽：補上彈跳柱與擋板，不必跑整個動態層
    function drawPreviewParts(ctx, theme, table) {
        table.bumpers.forEach((bumper) => drawBumper(ctx, theme, bumper, 0));
        table.flippers.forEach((flipper) => drawFlipper(ctx, theme, flipper));
        drawRampShape(ctx, theme, table);
    }

    function drawRampShape(ctx, theme, table) {
        const points = table.rampPath.points;
        const trace = () => {
            ctx.beginPath();
            points.forEach((point, index) => (index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
        };
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        trace();
        ctx.strokeStyle = theme.colors.rampEdge;
        ctx.lineWidth = 30;
        ctx.stroke();
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = 25;
        ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = theme.colors.ramp;
        ctx.stroke();
        ctx.restore();
    }

    function rebuildLayers() {
        const canvas = els.table;
        const rect = els.tableWrap.getBoundingClientRect();
        if (!rect.width) return;
        state.dpr = Math.min(2, window.devicePixelRatio || 1);
        state.scale = rect.width / Core.WIDTH;
        canvas.width = Math.round(rect.width * state.dpr);
        canvas.height = Math.round(rect.width * Core.HEIGHT / Core.WIDTH * state.dpr);
        const make = () => {
            const layer = document.createElement("canvas");
            layer.width = canvas.width;
            layer.height = canvas.height;
            const ctx = layer.getContext("2d");
            ctx.setTransform(state.dpr * state.scale, 0, 0, state.dpr * state.scale, 0, 0);
            return { layer, ctx };
        };
        const base = make();
        drawStatic(base.ctx, state.theme, state.game.table);
        state.staticLayer = base.layer;
        // 坡道要蓋在球上方，又要能透出底下的檯面，另外畫成一層
        const ramp = make();
        drawRampShape(ramp.ctx, state.theme, state.game.table);
        state.rampLayer = ramp.layer;
        const dmdRect = els.dmd.getBoundingClientRect();
        els.dmd.width = Math.round(dmdRect.width * state.dpr);
        els.dmd.height = Math.round(dmdRect.height * state.dpr);
        state.dmdKey = "";
    }

    // ── 繪圖：動態層 ──────────────────────────────────────

    function flash(key) {
        return state.flashes.get(key) || 0;
    }

    function blink(period) {
        return Math.floor(performance.now() / period) % 2 === 0;
    }

    function drawLight(ctx, x, y, r, on, color, text, textColor) {
        const c = state.theme.colors;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        if (on) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 14;
        }
        ctx.fillStyle = on ? color : c.lightOff;
        ctx.fill();
        ctx.restore();
        if (text) label(ctx, text, x, y + 1, r * 1.05, on ? textColor || c.bgBottom : c.textSoft);
    }

    function drawInsert(ctx, x, y, w, h, on, color, text) {
        const c = state.theme.colors;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
        if (on) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 12;
        }
        ctx.fillStyle = on ? color : c.lightOff;
        ctx.fill();
        ctx.restore();
        label(ctx, text, x, y + 1, h * 0.62, on ? c.bgBottom : c.textSoft);
    }

    function drawBumper(ctx, theme, bumper, lit) {
        const c = theme.colors;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bumper.x, bumper.y, bumper.r, 0, Math.PI * 2);
        ctx.fillStyle = c.bumperCap;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = c.bumperRing;
        if (lit) {
            ctx.shadowColor = c.bumperRing;
            ctx.shadowBlur = 24 * lit;
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bumper.x, bumper.y, bumper.r - 8 + lit * 3, 0, Math.PI * 2);
        ctx.fillStyle = lit > 0.3 ? c.ballLight : c.bumper;
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(bumper.x, bumper.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = c.bumperCap;
        ctx.fill();
    }

    function drawFlipper(ctx, theme, flipper) {
        const tip = Core.flipperTip(flipper);
        const angle = flipper.angle;
        const nx = -Math.sin(angle);
        const ny = Math.cos(angle);
        ctx.beginPath();
        ctx.moveTo(flipper.x + nx * flipper.baseRadius, flipper.y + ny * flipper.baseRadius);
        ctx.lineTo(tip.x + nx * flipper.tipRadius, tip.y + ny * flipper.tipRadius);
        ctx.arc(tip.x, tip.y, flipper.tipRadius, angle + Math.PI / 2, angle - Math.PI / 2, true);
        ctx.lineTo(flipper.x - nx * flipper.baseRadius, flipper.y - ny * flipper.baseRadius);
        ctx.arc(flipper.x, flipper.y, flipper.baseRadius, angle - Math.PI / 2, angle + Math.PI / 2, true);
        ctx.closePath();
        ctx.fillStyle = theme.colors.flipper;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = theme.colors.flipperEdge;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(flipper.x, flipper.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = theme.colors.flipperEdge;
        ctx.fill();
    }

    function drawBall(ctx, ball) {
        const c = state.theme.colors;
        const trail = state.trails.get(ball.id) || [];
        if (!reducedMotion) {
            trail.forEach((point, index) => {
                ctx.globalAlpha = (index + 1) / (trail.length + 1) * 0.25;
                ctx.fillStyle = c.wall;
                ctx.beginPath();
                ctx.arc(point.x, point.y, Core.BALL_RADIUS * (0.5 + index / trail.length / 2), 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
        }
        const gradient = ctx.createRadialGradient(ball.x - 3, ball.y - 4, 1, ball.x, ball.y, Core.BALL_RADIUS);
        gradient.addColorStop(0, c.ballLight);
        gradient.addColorStop(1, c.ballDark);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, Core.BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();
    }

    function drawArrow(ctx, x, y, angle, on, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -11);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-10, 11);
        ctx.closePath();
        if (on) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 14;
        }
        ctx.fillStyle = on ? color : state.theme.colors.lightOff;
        ctx.fill();
        ctx.restore();
    }

    function drawDynamic(ctx) {
        const game = state.game;
        const table = game.table;
        const theme = state.theme;
        const c = theme.colors;
        const now = game.time;

        if (theme.decor === "bubbles" && !reducedMotion) {
            ctx.strokeStyle = c.decor;
            ctx.lineWidth = 1.5;
            state.ambient.forEach((bubble) => {
                ctx.beginPath();
                ctx.arc(bubble.x + Math.sin(bubble.y / 30) * 4, bubble.y, bubble.r, 0, Math.PI * 2);
                ctx.stroke();
            });
        }

        // 上方通道燈
        const atPlunger = game.balls.some(Core.atPlunger);
        const skillActive = game.status === "playing" && (atPlunger || game.skillUntil > now);
        table.lanes.forEach((lane, index) => {
            const lit = game.lanes[index] || flash(`lane${index}`) > 0;
            const skill = skillActive && index === game.skillLane && blink(180);
            drawLight(ctx, lane.x, 135, 13, lit || skill, skill && !game.lanes[index] ? c.accent : c.gold, theme.lanes[index]);
        });

        table.bumpers.forEach((bumper) => drawBumper(ctx, theme, bumper, flash(`bumper${bumper.id}`)));

        table.slings.forEach((sling) => {
            const lit = flash(`sling${sling.id}`);
            ctx.save();
            ctx.strokeStyle = lit ? c.ballLight : c.slingFace;
            ctx.lineWidth = 5;
            ctx.lineCap = "round";
            if (lit) {
                ctx.shadowColor = c.slingFace;
                ctx.shadowBlur = 20;
            }
            strokePoints(ctx, [[sling.x1, sling.y1], [sling.x2, sling.y2]]);
            ctx.restore();
        });

        table.dropTargets.forEach((target) => {
            ctx.save();
            if (target.down) {
                ctx.strokeStyle = c.lightOff;
                ctx.lineWidth = 2;
                strokePoints(ctx, [[target.x1, target.y1], [target.x2, target.y2]]);
            } else {
                ctx.fillStyle = flash(`drop${target.id}`) ? c.ballLight : c.accent;
                ctx.shadowColor = c.accentGlow;
                ctx.shadowBlur = 10;
                ctx.fillRect(target.x1, target.y1 - 5, target.x2 - target.x1, 10);
            }
            ctx.restore();
        });

        // 倍率燈、鎖球燈、坡道與迴圈箭頭、再來一球
        [2, 3, 4, 5].forEach((value, index) => {
            drawInsert(ctx, 225 + index * 40, 640, 34, 18, game.multiplier >= value, c.gold, `${value}×`);
        });
        const lockOn = (index) => (game.multiball ? blink(150) : game.locks > index);
        [[442, 418], [470, 410], [498, 418]].forEach(([x, y], index) => drawLight(ctx, x, y, 7, lockOn(index), c.accent));
        if (flash("saucer")) {
            ctx.save();
            ctx.strokeStyle = c.gold;
            ctx.lineWidth = 4;
            ctx.shadowColor = c.gold;
            ctx.shadowBlur = 20;
            ctx.beginPath();
            ctx.arc(table.saucer.x, table.saucer.y, table.saucer.r + 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        const comboLive = game.status === "playing" && now - game.lastRampAt <= 5;
        drawArrow(ctx, 198, 612, -2.13, flash("ramp") > 0 || (game.multiball && blink(200)) || (comboLive && blink(260)), game.multiball ? c.gold : c.accent);
        drawArrow(ctx, 524, 470, -Math.PI / 2, flash("orbit") > 0, c.accent);
        const saveOn = game.status === "playing" && ((game.ballSaveArmed && now < game.ballSaveUntil) || !game.ballSaveArmed);
        drawInsert(ctx, 285, 812, 92, 18, (saveOn && blink(400)) || game.extraBalls > 0, c.accent, "SHOOT AGAIN");

        // 發射拉桿與力道
        const floor = table.shooterFloor.y1;
        ctx.fillStyle = c.textSoft;
        ctx.fillRect(564, floor + 4, 12, Core.HEIGHT - floor);
        ctx.fillStyle = c.accent;
        ctx.fillRect(553, floor, 34, 6);
        if (game.plungerCharge > 0) {
            ctx.fillStyle = c.gold;
            ctx.fillRect(592, Core.HEIGHT - 10 - game.plungerCharge * 140, 6, game.plungerCharge * 140);
        }

        table.flippers.forEach((flipper) => drawFlipper(ctx, theme, flipper));
        game.balls.filter((ball) => ball.state !== "ramp").forEach((ball) => drawBall(ctx, ball));
        if (state.rampLayer) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(state.rampLayer, state.shake.x * state.dpr, state.shake.y * state.dpr);
            ctx.restore();
        }
        game.balls.filter((ball) => ball.state === "ramp").forEach((ball) => drawBall(ctx, ball));

        state.particles.forEach((particle) => {
            ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
            ctx.fillStyle = particle.color;
            ctx.fillRect(particle.x - 2, particle.y - 2, 4, 4);
        });
        ctx.globalAlpha = 1;
        state.popups.forEach((popup) => {
            ctx.globalAlpha = Math.min(1, popup.life * 2);
            label(ctx, popup.text, popup.x, popup.y, 16, c.gold);
        });
        ctx.globalAlpha = 1;

        if (game.tilt && blink(300)) {
            label(ctx, "TILT", 285, 520, 90, c.accent);
        }
    }

    function render() {
        const canvas = els.table;
        const ctx = canvas.getContext("2d");
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!state.staticLayer) return;
        ctx.drawImage(state.staticLayer, state.shake.x * state.dpr, state.shake.y * state.dpr);
        const unit = state.dpr * state.scale;
        ctx.setTransform(unit, 0, 0, unit, state.shake.x * state.dpr, state.shake.y * state.dpr);
        drawDynamic(ctx);
    }

    // ── 點陣顯示板 ────────────────────────────────────────

    const GLYPHS = {
        A: "01110100011000111111100011000110001", B: "11110100011000111110100011000111110",
        C: "01110100011000010000100001000101110", D: "11110100011000110001100011000111110",
        E: "11111100001000011110100001000011111", F: "11111100001000011110100001000010000",
        G: "01110100011000010111100011000101111", H: "10001100011000111111100011000110001",
        I: "01110001000010000100001000010001110", J: "00111000100001000010000101001001100",
        K: "10001100101010011000101001001010001", L: "10000100001000010000100001000011111",
        M: "10001110111010110101100011000110001", N: "10001100011100110101100111000110001",
        O: "01110100011000110001100011000101110", P: "11110100011000111110100001000010000",
        Q: "01110100011000110001101011001001101", R: "11110100011000111110101001001010001",
        S: "01111100001000001110000010000111110", T: "11111001000010000100001000010000100",
        U: "10001100011000110001100011000101110", V: "10001100011000110001100010101000100",
        W: "10001100011000110101101011010101010", X: "10001100010101000100010101000110001",
        Y: "10001100010101000100001000010000100", Z: "11111000010001000100010001000011111",
        0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110",
        2: "01110100010000100010001000100011111", 3: "11111000100010000010000011000101110",
        4: "00010001100101010010111110001000010", 5: "11111100001111000001000011000101110",
        6: "00110010001000011110100011000101110", 7: "11111000010001000100010000100001000",
        8: "01110100011000101110100011000101110", 9: "01110100011000101111000010001001100",
        " ": "00000000000000000000000000000000000", "!": "00100001000010000100001000000000100",
        ".": "00000000000000000000000000110001100", ",": "00000000000000000000011000010001000",
        ":": "00000011000110000000011000110000000", "-": "00000000000000011111000000000000000",
        "×": "00000100010101000100010101000100000", "+": "00000001000010011111001000010000000",
        "?": "01110100010000100010001000000000100", "/": "00001000100001000100010000100010000",
        "'": "00100001000100000000000000000000000", "*": "00000001001010101110101010010000000"
    };

    function textWidth(text, size) {
        return text.length * 6 * size - size;
    }

    function drawText(bits, text, x, y, size) {
        const chars = String(text).toUpperCase();
        for (let index = 0; index < chars.length; index += 1) {
            const glyph = GLYPHS[chars[index]] || GLYPHS["?"];
            for (let row = 0; row < 7; row += 1) {
                for (let col = 0; col < 5; col += 1) {
                    if (glyph[row * 5 + col] !== "1") continue;
                    for (let dy = 0; dy < size; dy += 1) {
                        for (let dx = 0; dx < size; dx += 1) {
                            const px = x + (index * 6 + col) * size + dx;
                            const py = y + row * size + dy;
                            if (px >= 0 && px < DMD_W && py >= 0 && py < DMD_H) bits[py * DMD_W + px] = 1;
                        }
                    }
                }
            }
        }
    }

    function centered(bits, text, y, size) {
        const big = size === 2 && textWidth(text, 2) > DMD_W ? 1 : size;
        drawText(bits, text, Math.floor((DMD_W - textWidth(text, big)) / 2), big === size ? y : y + 3, big);
    }

    function formatScore(value) {
        return Math.round(value).toLocaleString("en-US");
    }

    function dmdContent() {
        const game = state.game;
        const theme = state.theme;
        if (state.message) {
            const message = state.message;
            const lines = [message.text, message.sub].filter(Boolean);
            const invert = !reducedMotion && message.age < 0.12;
            return { key: `m|${lines.join("|")}|${invert}`, lines, invert };
        }
        if (game.status === "ready") {
            const pages = [
                [theme.title, "PRESS START"],
                ["HIGH SCORE", formatScore(state.save.highScores[0] ? state.save.highScores[0].score : 0)],
                ["PINBALL", `LANES ${theme.lanes.join("")}`]
            ];
            const page = pages[Math.floor(performance.now() / 2500) % pages.length];
            return { key: `r|${page.join("|")}`, lines: page };
        }
        if (game.status === "over") {
            return { key: `o|${game.score}`, lines: ["GAME OVER", formatScore(game.score)] };
        }
        let status = "";
        if (game.tilt) status = "TILT";
        else if (game.multiball) status = `${theme.words.multiball} ×2`;
        else if (game.balls.some(Core.atPlunger)) status = "HOLD + RELEASE";
        else status = `${theme.words.lock} ${game.locks}/${Core.LOCKS_FOR_MULTIBALL}`;
        return {
            key: `p|${game.score}|${game.ballNumber}|${game.multiplier}|${status}|${game.extraBalls}`,
            score: formatScore(game.score),
            left: `BALL ${game.ballNumber}${game.extraBalls ? "+" : ""}`,
            right: `×${game.multiplier}`,
            status
        };
    }

    function renderDmd() {
        const content = dmdContent();
        if (content.key === state.dmdKey) return;
        state.dmdKey = content.key;
        const bits = new Uint8Array(DMD_W * DMD_H);
        if (content.lines) {
            if (content.lines.length === 1) {
                centered(bits, content.lines[0], 9, 2);
            } else {
                centered(bits, content.lines[0], 1, content.lines[0].length <= 10 ? 2 : 1);
                centered(bits, content.lines[1], content.lines[0].length <= 10 ? 19 : 12, content.lines[0].length <= 10 ? 1 : 2);
            }
            if (content.invert) bits.forEach((bit, index) => { bits[index] = bit ? 0 : 1; });
        } else {
            drawText(bits, content.left, 1, 1, 1);
            drawText(bits, content.right, DMD_W - textWidth(content.right, 1) - 1, 1, 1);
            centered(bits, content.score, 9, 2);
            centered(bits, content.status, 25, 1);
        }
        const canvas = els.dmd;
        const ctx = canvas.getContext("2d");
        const c = state.theme.colors;
        const pitch = canvas.width / DMD_W;
        const radius = pitch * 0.38;
        ctx.fillStyle = c.dmdBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const offsetY = (canvas.height - pitch * DMD_H) / 2;
        [[0, c.dmdOff], [1, c.dmd]].forEach(([value, color]) => {
            ctx.beginPath();
            for (let index = 0; index < bits.length; index += 1) {
                if (bits[index] !== value) continue;
                const x = (index % DMD_W + 0.5) * pitch;
                const y = offsetY + (Math.floor(index / DMD_W) + 0.5) * pitch;
                ctx.moveTo(x + radius, y);
                ctx.arc(x, y, radius, 0, Math.PI * 2);
            }
            ctx.fillStyle = color;
            ctx.fill();
        });
    }

    function showMessage(text, sub, duration, priority) {
        const message = { text, sub, duration: duration || 1.4, priority: priority || 1, age: 0 };
        if (!state.message || priority >= state.message.priority + 1) {
            state.message = message;
        } else if (state.messages.length < 3) {
            state.messages.push(message);
        }
    }

    // ── 音效（Web Audio 即時合成，不需音檔）──────────────

    const Sound = {
        ctx: null,
        master: null,
        noiseBuffer: null,
        theme: { wave: "square", pitch: 1 },
        ensure() {
            if (!state.save.sound) return null;
            if (!this.ctx) {
                const AudioCtor = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtor) return null;
                this.ctx = new AudioCtor();
                this.master = this.ctx.createGain();
                this.master.gain.value = 0.28;
                this.master.connect(this.ctx.destination);
                const length = this.ctx.sampleRate * 0.5;
                this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
                const data = this.noiseBuffer.getChannelData(0);
                for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
            }
            if (this.ctx.state === "suspended") this.ctx.resume();
            return this.ctx;
        },
        tone(freq, duration, options) {
            const ctx = this.ensure();
            if (!ctx) return;
            const opts = options || {};
            const start = ctx.currentTime + (opts.delay || 0);
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = opts.wave || this.theme.wave;
            osc.frequency.setValueAtTime(freq * this.theme.pitch, start);
            if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to * this.theme.pitch, start + duration);
            gain.gain.setValueAtTime(opts.volume || 0.3, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
            osc.connect(gain);
            gain.connect(this.master);
            osc.start(start);
            osc.stop(start + duration + 0.02);
        },
        noise(duration, options) {
            const ctx = this.ensure();
            if (!ctx) return;
            const opts = options || {};
            const source = ctx.createBufferSource();
            source.buffer = this.noiseBuffer;
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.frequency.value = opts.freq || 1200;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(opts.volume || 0.4, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
            source.connect(filter);
            filter.connect(gain);
            gain.connect(this.master);
            source.start();
            source.stop(ctx.currentTime + duration);
        },
        arpeggio(notes, step, options) {
            notes.forEach((note, index) => this.tone(note, step * 1.6, Object.assign({ delay: index * step }, options)));
        },
        play(type, event) {
            if (!state.save.sound) return;
            switch (type) {
                case "flipper": this.noise(0.05, { freq: 300, volume: 0.35 }); break;
                case "bumper": this.tone(620 + event.id * 90, 0.12, { to: 300, volume: 0.25 }); break;
                case "sling": this.tone(330, 0.08, { to: 220, volume: 0.22 }); break;
                case "drop": this.tone(880, 0.08, { volume: 0.18 }); break;
                case "lane": this.tone(event.lit ? 1046 : 784, 0.1, { volume: 0.18 }); break;
                case "ramp": this.arpeggio([523, 659, 784, 1046].slice(0, 2 + Math.min(2, event.combo)), 0.06, { volume: 0.2 }); break;
                case "orbit": this.tone(400, 0.35, { to: 1200, volume: 0.18 }); break;
                case "saucer": this.tone(180, 0.4, { to: 90, volume: 0.3 }); break;
                case "saucerEject": this.noise(0.1, { freq: 600, volume: 0.3 }); break;
                case "launch": this.noise(0.25, { freq: 900, volume: 0.25 + event.power * 0.2 }); break;
                case "multiball": this.arpeggio([392, 523, 659, 784, 1046, 1318], 0.09, { volume: 0.22 }); break;
                case "jackpot": this.arpeggio([784, 988, 1175, 1568], 0.08, { volume: 0.25 }); break;
                case "skillShot":
                case "extraBall":
                case "shootAgain": this.arpeggio([659, 784, 988, 1318], 0.07, { volume: 0.22 }); break;
                case "dropsComplete":
                case "lanesComplete": this.arpeggio([523, 784, 1046], 0.07, { volume: 0.2 }); break;
                case "drain": this.tone(400, 0.6, { to: 80, volume: 0.25 }); break;
                case "ballSaved": this.arpeggio([784, 659, 784], 0.08, { volume: 0.2 }); break;
                case "nudge": this.noise(0.12, { freq: 150, volume: 0.5 }); break;
                case "tiltWarning": this.tone(220, 0.25, { wave: "square", volume: 0.2 }); break;
                case "tilt": this.tone(110, 0.9, { wave: "sawtooth", volume: 0.3 }); break;
                case "gameOver": this.arpeggio([523, 392, 330, 262], 0.18, { volume: 0.22 }); break;
                case "wall": this.noise(0.04, { freq: 2000, volume: Math.min(0.25, event.impact / 8000) }); break;
                default: break;
            }
        }
    };

    // ── 事件 → 畫面效果、訊息與音效 ──────────────────────

    function spark(x, y, color, count) {
        if (reducedMotion) return;
        for (let index = 0; index < count; index += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 120 + Math.random() * 260;
            state.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.4, maxLife: 0.4, color });
        }
        if (state.particles.length > 240) state.particles.splice(0, state.particles.length - 240);
    }

    function popup(event) {
        if (!event.points || event.x === undefined) return;
        state.popups.push({ text: `+${event.points.toLocaleString("en-US")}`, x: event.x, y: event.y - 20, life: 0.9 });
    }

    function handleEvent(event) {
        const theme = state.theme;
        const words = theme.words;
        const c = theme.colors;
        const game = state.game;
        Sound.play(event.type, event);
        popup(event);
        switch (event.type) {
            case "bumper":
                state.flashes.set(`bumper${event.id}`, 1);
                spark(event.x, event.y, c.bumperRing, 6);
                break;
            case "sling":
                state.flashes.set(`sling${event.id}`, 1);
                spark(event.x, event.y, c.slingFace, 4);
                break;
            case "drop":
                state.flashes.set(`drop${event.id}`, 1);
                break;
            case "lane":
                state.flashes.set(`lane${event.lane}`, 1);
                break;
            case "dropsComplete":
                showMessage(`${words.drops}!`, `BONUS ×${Math.min(Core.MAX_MULTIPLIER, game.multiplier)}`, 1.5, 2);
                break;
            case "lanesComplete":
                showMessage(theme.lanes.join(" "), "COMPLETE", 1.5, 2);
                break;
            case "multiplierMax":
                showMessage("MAX BONUS", `+${formatScore(event.points)}`, 1.5, 2);
                break;
            case "ramp":
                state.flashes.set("ramp", 1);
                showMessage(event.combo > 1 ? `${words.ramp} ×${event.combo}` : words.ramp, `+${formatScore(event.points)}`, 1.2, 1);
                break;
            case "orbit":
                state.flashes.set("orbit", 1);
                showMessage(words.orbit, `+${formatScore(event.points)}`, 1.2, 1);
                break;
            case "saucer":
                state.flashes.set("saucer", 1);
                spark(event.x, event.y, c.gold, 10);
                if (!game.multiball || event.locks > 0) {
                    showMessage(words.saucer, `${words.lock} ${event.locks}/${Core.LOCKS_FOR_MULTIBALL}`, 1.2, 2);
                } else {
                    showMessage(words.saucer, `+${formatScore(event.points)}`, 1.2, 2);
                }
                break;
            case "multiball":
                showMessage(words.multiball, "ALL SCORES ×2", 2.4, 4);
                spark(event.x, event.y, c.gold, 30);
                break;
            case "jackpot":
                showMessage(words.jackpot, `+${formatScore(event.points)}`, 2, 4);
                spark(event.x, event.y, c.gold, 30);
                break;
            case "skillShot":
                showMessage("SKILL SHOT", `+${formatScore(event.points)}`, 2, 4);
                spark(event.x, event.y, c.gold, 20);
                break;
            case "extraBall":
                showMessage("EXTRA BALL", "", 2, 4);
                break;
            case "shootAgain":
                showMessage("SHOOT AGAIN", "", 1.8, 3);
                break;
            case "ballSaved":
                showMessage("BALL SAVED", event.multiball ? "" : "SHOOT AGAIN", 1.6, 3);
                break;
            case "nudge":
                if (!reducedMotion) state.shake.x = event.direction * 6;
                break;
            case "tiltWarning":
                showMessage("DANGER", "DANGER", 1.2, 4);
                break;
            case "tilt":
                showMessage("TILT", "", 2.5, 5);
                break;
            case "ballEnd":
                if (event.tilt) {
                    showMessage("TILT", "NO BONUS", 2.4, 5);
                } else {
                    showMessage(`BONUS ${formatScore(event.bonus)} ×${event.multiplier}`, formatScore(event.bonusTotal), 2.4, 5);
                }
                break;
            case "serve":
                if (game.ballNumber > 0) showMessage(`BALL ${game.ballNumber}`, `SKILL: ${theme.lanes[event.skillLane]}`, 1.6, 3);
                break;
            case "gameOver":
                finishGame();
                break;
            default:
                break;
        }
    }

    function finishGame() {
        const score = state.game.score;
        const best = state.save.highScores[0] ? state.save.highScores[0].score : 0;
        const rank = recordHighScore(score);
        els.finalScore.textContent = formatScore(score);
        if (rank === 0 && score > best) {
            els.finalNote.textContent = "新的最高分！";
        } else if (rank > 0) {
            els.finalNote.textContent = `進入排行榜第 ${rank + 1} 名`;
        } else {
            els.finalNote.textContent = `最高分 ${formatScore(state.save.highScores[0] ? state.save.highScores[0].score : 0)}`;
        }
        showOverlay("over");
        renderHighScores();
    }

    // ── 側欄 ──────────────────────────────────────────────

    function renderHighScores() {
        const list = state.save.highScores;
        if (!list.length) {
            els.highScores.innerHTML = '<li class="empty">還沒有紀錄，玩一局吧！</li>';
        } else {
            els.highScores.innerHTML = list.map((item) => `
                <li><strong>${formatScore(item.score)}</strong><span>${Themes.getTheme(item.theme).name}・${item.date}</span></li>`).join("");
        }
        els.statHigh.textContent = formatScore(list[0] ? list[0].score : 0);
    }

    function updateStats() {
        const game = state.game;
        const words = state.theme.words;
        const mode = game.tilt ? "TILT（本球不計分）"
            : game.multiball ? `${words.multiball}：分數 ×2`
                : game.status === "between" ? "結算中"
                    : game.status === "over" ? "遊戲結束"
                        : game.status === "ready" ? "等待開始" : "一般";
        const ball = game.status === "ready" ? "—" : `${game.ballNumber} / ${game.ballsPerGame}${game.extraBalls ? `（+${game.extraBalls}）` : ""}`;
        const key = [game.score, ball, game.multiplier, game.locks, mode].join("|");
        if (key === state.statsKey) return;
        state.statsKey = key;
        els.statScore.textContent = formatScore(game.score);
        els.statBall.textContent = ball;
        els.statMultiplier.textContent = `×${game.multiplier}`;
        els.statLocks.textContent = `${game.locks} / ${Core.LOCKS_FOR_MULTIBALL}`;
        els.statMode.textContent = mode;
    }

    // ── 流程 ──────────────────────────────────────────────

    function showOverlay(name) {
        els.startOverlay.hidden = name !== "start";
        els.pauseOverlay.hidden = name !== "pause";
        els.overOverlay.hidden = name !== "over";
    }

    function startGame() {
        Sound.ensure();
        Core.startGame(state.game);
        state.message = null;
        state.messages = [];
        state.paused = false;
        state.trails.clear();
        state.statsKey = "";
        showOverlay(null);
        els.pauseButton.disabled = false;
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    }

    function setPaused(paused) {
        if (state.game.status === "ready" || state.game.status === "over") return;
        state.paused = paused;
        showOverlay(paused ? "pause" : null);
        els.pauseButton.textContent = paused ? "▶ 繼續" : "⏸ 暫停";
        if (!paused) {
            state.lastFrame = performance.now();
            if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        }
    }

    function update(dt) {
        const game = state.game;
        if (!state.paused) {
            state.accumulator += dt;
            while (state.accumulator >= Core.STEP) {
                Core.step(game, Core.STEP, state.input);
                state.input.nudge = false;
                state.accumulator -= Core.STEP;
            }
            Core.drainEvents(game).forEach(handleEvent);
        }
        const frozen = state.paused;
        if (!frozen) {
            state.flashes.forEach((value, key) => {
                const next = value - dt * 4;
                if (next <= 0) state.flashes.delete(key); else state.flashes.set(key, next);
            });
            state.particles = state.particles.filter((particle) => {
                particle.life -= dt;
                particle.x += particle.vx * dt;
                particle.y += particle.vy * dt;
                return particle.life > 0;
            });
            state.popups = state.popups.filter((item) => {
                item.life -= dt;
                item.y -= 40 * dt;
                return item.life > 0;
            });
            game.balls.forEach((ball) => {
                const trail = state.trails.get(ball.id) || [];
                trail.push({ x: ball.x, y: ball.y });
                if (trail.length > 5) trail.shift();
                state.trails.set(ball.id, trail);
            });
            if (state.trails.size > game.balls.length) {
                const alive = new Set(game.balls.map((ball) => ball.id));
                state.trails.forEach((_, id) => { if (!alive.has(id)) state.trails.delete(id); });
            }
            state.shake.x *= 0.82;
            state.shake.y *= 0.82;
            if (state.theme.decor === "bubbles" && !reducedMotion) {
                if (state.ambient.length < 14 && Math.random() < dt * 3) {
                    state.ambient.push({ x: 40 + Math.random() * 500, y: Core.HEIGHT, r: 2 + Math.random() * 5, speed: 30 + Math.random() * 50 });
                }
                state.ambient = state.ambient.filter((bubble) => {
                    bubble.y -= bubble.speed * dt;
                    return bubble.y > 20;
                });
            }
            if (state.message) {
                state.message.age += dt;
                if (state.message.age >= state.message.duration) state.message = state.messages.shift() || null;
            }
        }
    }

    function frame(now) {
        const dt = Math.min(0.1, (now - (state.lastFrame || now)) / 1000);
        state.lastFrame = now;
        update(dt);
        render();
        renderDmd();
        updateStats();
        requestAnimationFrame(frame);
    }

    // ── 輸入 ──────────────────────────────────────────────

    const KEY_LEFT = new Set(["ArrowLeft", "KeyZ"]);
    const KEY_RIGHT = new Set(["ArrowRight", "Slash"]);
    const KEY_LAUNCH = new Set(["Space", "ArrowDown", "Enter"]);
    const KEY_NUDGE = new Set(["ShiftLeft", "ShiftRight"]);

    function syncKeys() {
        const has = (set) => [...state.keys].some((code) => set.has(code));
        const pointerSides = [...state.pointers.values()];
        state.input.left = has(KEY_LEFT) || pointerSides.includes("left");
        state.input.right = has(KEY_RIGHT) || pointerSides.includes("right");
        state.input.launch = has(KEY_LAUNCH) || pointerSides.includes("launch");
    }

    function isTyping(target) {
        return target && (target.tagName === "SELECT" || target.tagName === "INPUT" || target.tagName === "TEXTAREA");
    }

    window.addEventListener("keydown", (event) => {
        if (isTyping(event.target)) return;
        const code = event.code;
        const status = state.game.status;
        const gameKey = KEY_LEFT.has(code) || KEY_RIGHT.has(code) || KEY_LAUNCH.has(code) || KEY_NUDGE.has(code);
        if (code === "KeyP" || code === "Escape") {
            if (status !== "ready" && status !== "over") {
                event.preventDefault();
                setPaused(!state.paused);
            }
            return;
        }
        if (!gameKey) return;
        if (event.target && event.target.tagName === "BUTTON" && (code === "Space" || code === "Enter") && status !== "playing" && status !== "between") return;
        event.preventDefault();
        if ((status === "ready" || status === "over") && (code === "Space" || code === "Enter")) {
            if (!event.repeat) startGame();
            return;
        }
        if (state.paused) return;
        Sound.ensure();
        if (KEY_NUDGE.has(code) && !event.repeat) state.input.nudge = true;
        state.keys.add(code);
        syncKeys();
    });

    window.addEventListener("keyup", (event) => {
        state.keys.delete(event.code);
        syncKeys();
    });

    window.addEventListener("blur", () => {
        state.keys.clear();
        state.pointers.clear();
        syncKeys();
    });

    // 手指滑出元素時仍要收到放開事件；不支援或指標已失效時就略過
    function capture(element, pointerId) {
        try {
            element.setPointerCapture(pointerId);
        } catch (error) {
            // 沒有捕捉也能玩，只是滑出範圍放開時要靠 pointercancel
        }
    }

    els.table.addEventListener("pointerdown", (event) => {
        if (state.paused || state.game.status === "ready" || state.game.status === "over") return;
        event.preventDefault();
        Sound.ensure();
        const rect = els.table.getBoundingClientRect();
        const side = event.clientX - rect.left < rect.width / 2 ? "left" : "right";
        const now = performance.now();
        // 兩指幾乎同時點下＝搖檯
        if (event.pointerType === "touch" && state.pointers.size === 1 && now - state.lastPointerDown < 120) state.input.nudge = true;
        state.lastPointerDown = now;
        state.pointers.set(event.pointerId, side);
        syncKeys();
        capture(els.table, event.pointerId);
    });

    ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
        els.table.addEventListener(type, (event) => {
            state.pointers.delete(event.pointerId);
            syncKeys();
        });
    });

    els.table.addEventListener("contextmenu", (event) => event.preventDefault());

    els.launchButton.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        Sound.ensure();
        if (state.game.status === "ready" || state.game.status === "over") {
            startGame();
            return;
        }
        state.pointers.set(`launch${event.pointerId}`, "launch");
        syncKeys();
        capture(els.launchButton, event.pointerId);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
        els.launchButton.addEventListener(type, (event) => {
            state.pointers.delete(`launch${event.pointerId}`);
            syncKeys();
        });
    });
    els.nudgeButton.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (!state.paused) state.input.nudge = true;
    });

    els.startButton.addEventListener("click", startGame);
    els.againButton.addEventListener("click", startGame);
    els.restartButton.addEventListener("click", startGame);
    els.resumeButton.addEventListener("click", () => setPaused(false));
    els.pauseButton.addEventListener("click", () => setPaused(!state.paused));
    els.themeSelect.addEventListener("change", () => {
        applyTheme(els.themeSelect.value);
        els.themeSelect.blur();
    });
    els.soundButton.addEventListener("click", () => {
        state.save.sound = !state.save.sound;
        persist();
        updateSoundButton();
        if (state.save.sound) Sound.play("lane", { lit: true });
    });

    function updateSoundButton() {
        els.soundButton.setAttribute("aria-pressed", String(state.save.sound));
        els.soundButton.textContent = state.save.sound ? "🔊 音效" : "🔇 靜音";
    }

    document.addEventListener("visibilitychange", () => {
        if (document.hidden && state.game.status !== "ready" && state.game.status !== "over" && !state.paused) setPaused(true);
    });

    // ── 啟動 ──────────────────────────────────────────────

    buildThemeCards();
    applyTheme(state.save.theme, { save: false });
    updateSoundButton();
    renderHighScores();
    showOverlay("start");
    els.pauseButton.disabled = true;
    new ResizeObserver(() => rebuildLayers()).observe(els.tableWrap);
    requestAnimationFrame(frame);

    // 給自動測試讀取狀態用
    window.__PINBALL__ = {
        get game() { return state.game; },
        get theme() { return state.theme.id; },
        get message() { return state.message; },
        get paused() { return state.paused; },
        input: state.input,
        startGame,
        setTheme: (id) => applyTheme(id)
    };
})();
