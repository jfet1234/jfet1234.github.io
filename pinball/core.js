/*
 * 美式彈珠台：純計算核心（檯面幾何、物理、規則與計分）。
 * 本檔不處理畫面、音效或主題，可由瀏覽器與 Node 測試共用。
 * 座標：檯面寬 600、高 1000，y 往下為正；時間單位為秒。
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.PinballCore = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const WIDTH = 600;
    const HEIGHT = 1000;
    const CENTER_X = 285;
    const BALL_RADIUS = 10;
    const GRAVITY = 1500;
    const STEP = 1 / 120;
    const SUBSTEPS = 5;
    const MAX_SPEED = 3000;
    const BALLS_PER_GAME = 3;
    const BALL_SAVE_SECONDS = 10;
    const MULTIBALL_SAVE_SECONDS = 8;
    const LAUNCH_MIN = 1000;
    const LAUNCH_MAX = 2650;
    const PLUNGER_CHARGE_SECONDS = 1;
    const PLUNGER_TRAVEL = 24;
    const SHOOTER_FLOOR = 980;
    const SHOOTER_X = 570;
    const FLIPPER_UP_SPEED = 24;
    const FLIPPER_DOWN_SPEED = 16;
    const FLIPPER_BOUNCE = 0.3;
    const BUMPER_KICK = 950;
    const SLING_KICK = 650;
    const RAMP_MIN_IMPACT = 650;
    const RAMP_SPEED = 1500;
    const RAMP_COMBO_SECONDS = 5;
    const SAUCER_CAPTURE_SPEED = 1600;
    const SAUCER_HOLD_SECONDS = 1;
    const LOCKS_FOR_MULTIBALL = 3;
    const MAX_MULTIPLIER = 5;
    const TILT_LIMIT = 3;
    const TILT_WARNING = 1.8;
    const TILT_DECAY = 0.4;
    const BETWEEN_SECONDS = 2.5;
    const EXTRA_BALL_SCORES = [50000, 150000, 300000];

    // 計分（多球期間另乘 2）。bonus 是掉球時乘上倍率結算的累積加分。
    const SCORES = {
        bumper: 100,
        sling: 50,
        drop: 200,
        dropsComplete: 1000,
        lane: 300,
        laneRepeat: 100,
        lanesComplete: 2000,
        maxMultiplier: 5000,
        ramp: 500,
        orbit: 750,
        saucer: 1000,
        multiballSaucer: 2500,
        jackpot: 5000,
        skillShot: 5000
    };

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function segment(x1, y1, x2, y2, extra) {
        return Object.assign({ x1, y1, x2, y2, radius: 0, bounce: 0.45, kind: "wall" }, extra);
    }

    function polyline(points, extra) {
        return points.slice(1).map((point, index) => segment(points[index][0], points[index][1], point[0], point[1], extra));
    }

    function mirror(points) {
        return points.map(([x, y]) => [CENTER_X * 2 - x, y]);
    }

    function pathWithLengths(points) {
        let total = 0;
        const result = points.map(([x, y], index) => {
            if (index > 0) total += Math.hypot(x - points[index - 1][0], y - points[index - 1][1]);
            return { x, y, at: total };
        });
        return { points: result, length: total };
    }

    // 每局各自建立一份檯面，落靶狀態等可變資料就存在裡面。
    function buildTable() {
        const arc = [];
        for (let index = 0; index <= 40; index += 1) {
            const angle = -Math.PI * index / 40;
            arc.push([305 + 285 * Math.cos(angle), 285 + 285 * Math.sin(angle)]);
        }
        const leftGuide = [[60, 690], [60, 810], [197, 886]];
        // 外側回球導板：沿左右牆落下的球被導向擋板，不會直接從中間掉出
        const leftDeflector = [[20, 540], [34, 600], [54, 640]];
        const leftSling = [[110, 700], [110, 790], [170, 828]];
        const rightSling = mirror(leftSling);
        const walls = [
            ...polyline([[590, SHOOTER_FLOOR + 10], [590, 285]]),
            ...polyline(arc),
            ...polyline([[20, 285], [20, HEIGHT + 60]]),
            ...polyline([[550, HEIGHT + 60], [550, 340]]),
            ...polyline(leftGuide),
            ...polyline(mirror(leftGuide)),
            ...polyline(leftDeflector),
            ...polyline(mirror(leftDeflector)),
            // 三角彈弓：兩條邊是一般牆，斜邊是會踢球的面
            ...polyline([leftSling[0], leftSling[1], leftSling[2]], { bounce: 0.3 }),
            ...polyline([rightSling[0], rightSling[1], rightSling[2]], { bounce: 0.3 }),
            // 上方通道隔板
            ...[180, 250, 320, 390].map((x) => segment(x, 105, x, 160, { radius: 4, kind: "post" }))
        ];
        const shooterFloor = segment(550, SHOOTER_FLOOR, 590, SHOOTER_FLOOR, { bounce: 0.1, kind: "plunger", oneWay: { nx: 0, ny: -1 } });
        // 發射通道出口的單向閘門：只擋從上方掉回通道的球
        const gate = segment(550, 340, 590, 300, { oneWay: { nx: -Math.SQRT1_2, ny: -Math.SQRT1_2 }, kind: "gate" });
        walls.push(shooterFloor, gate);
        return {
            walls,
            shooterFloor,
            posts: [
                { x: 60, y: 690, r: 6, bounce: 0.5 },
                { x: CENTER_X * 2 - 60, y: 690, r: 6, bounce: 0.5 },
                { x: 126, y: 560, r: 5, bounce: 0.5 },
                { x: 174, y: 530, r: 5, bounce: 0.5 }
            ],
            slings: [
                Object.assign(segment(leftSling[0][0], leftSling[0][1], leftSling[2][0], leftSling[2][1], { kind: "sling", bounce: 0.5 }), { id: 0, cooldown: 0 }),
                Object.assign(segment(rightSling[0][0], rightSling[0][1], rightSling[2][0], rightSling[2][1], { kind: "sling", bounce: 0.5 }), { id: 1, cooldown: 0 })
            ],
            slingShapes: [leftSling, rightSling],
            bumpers: [
                { id: 0, x: 225, y: 255, r: 26, cooldown: 0 },
                { id: 1, x: 345, y: 255, r: 26, cooldown: 0 },
                { id: 2, x: 285, y: 345, r: 26, cooldown: 0 }
            ],
            dropTargets: [237, 272, 307].map((x, id) => Object.assign(segment(x, 470, x + 26, 470, { radius: 3, kind: "drop", bounce: 0.35 }), { id, down: false })),
            lanes: [215, 285, 355].map((x, id) => ({ id, x, top: 110, bottom: 165 })),
            rampEntry: segment(126, 560, 174, 530, { kind: "ramp", bounce: 0.4 }),
            rampPath: pathWithLengths([[150, 540], [158, 470], [150, 390], [128, 320], [95, 270], [60, 262], [38, 300], [34, 400], [38, 520], [52, 610], [85, 680]]),
            saucer: { x: 470, y: 450, r: 15 },
            orbitRight: { x1: 500, x2: 550, y1: 200, y2: 300 },
            orbitLeft: { x1: 20, x2: 80, y1: 230, y2: 330 },
            arc,
            leftGuide,
            rightGuide: mirror(leftGuide),
            leftDeflector,
            rightDeflector: mirror(leftDeflector),
            flippers: [
                { side: "left", x: 195, y: 898, length: 80, baseRadius: 12, tipRadius: 7, rest: 0.52, up: -0.47, angle: 0.52, omega: 0 },
                { side: "right", x: CENTER_X * 2 - 195, y: 898, length: 80, baseRadius: 12, tipRadius: 7, rest: Math.PI - 0.52, up: Math.PI + 0.47, angle: Math.PI - 0.52, omega: 0 }
            ]
        };
    }

    function createGame(options) {
        const settings = options || {};
        return {
            random: settings.random || Math.random,
            table: buildTable(),
            status: "ready",
            time: 0,
            score: 0,
            ballNumber: 0,
            ballsPerGame: BALLS_PER_GAME,
            extraBalls: 0,
            nextExtraIndex: 0,
            balls: [],
            nextBallId: 1,
            multiplier: 1,
            bonus: 0,
            lanes: [false, false, false],
            skillLane: 0,
            skillUntil: 0,
            locks: 0,
            multiball: false,
            multiballSaveUntil: 0,
            rampCombo: 0,
            lastRampAt: -99,
            orbitArmedAt: -99,
            ballSaveUntil: 0,
            ballSaveArmed: false,
            tilt: false,
            tiltMeter: 0,
            nudgeCooldown: 0,
            plungerCharge: 0,
            plungerHeld: false,
            autoLaunch: 0,
            autoLaunchTimer: 0,
            dropResetAt: 0,
            betweenTimer: 0,
            prevLeft: false,
            prevRight: false,
            events: [],
            stats: { bumpers: 0, ramps: 0, orbits: 0, drops: 0, saucers: 0, multiballs: 0, jackpots: 0 }
        };
    }

    function emit(game, type, data) {
        game.events.push(Object.assign({ type, time: game.time }, data));
    }

    function drainEvents(game) {
        const events = game.events;
        game.events = [];
        return events;
    }

    function startGame(game) {
        const fresh = createGame({ random: game.random });
        Object.keys(game).forEach((key) => { delete game[key]; });
        Object.assign(game, fresh);
        game.status = "playing";
        game.ballNumber = 1;
        emit(game, "gameStart");
        serveBall(game);
        return game;
    }

    function newBall(game, x, y, state) {
        const ball = { id: game.nextBallId, x, y, vx: 0, vy: 0, state, rampAt: 0, saucerTimer: 0, saucerImmune: 0, still: 0, laneInside: [false, false, false], orbitInside: false };
        game.nextBallId += 1;
        game.balls.push(ball);
        return ball;
    }

    function serveBall(game) {
        newBall(game, SHOOTER_X, SHOOTER_FLOOR - BALL_RADIUS - 1, "play");
        game.skillLane = Math.floor(game.random() * 3);
        game.ballSaveArmed = false;
        emit(game, "serve", { skillLane: game.skillLane });
    }

    function resetForNextBall(game) {
        game.multiplier = 1;
        game.bonus = 0;
        game.lanes = [false, false, false];
        game.tilt = false;
        game.tiltMeter = 0;
        game.rampCombo = 0;
        game.multiball = false;
        game.autoLaunch = 0;
        game.table.dropTargets.forEach((target) => { target.down = false; });
        game.dropResetAt = 0;
    }

    function award(game, points, bonusAdd) {
        if (game.tilt || game.status !== "playing") return 0;
        const earned = points * (game.multiball ? 2 : 1);
        game.score += earned;
        game.bonus += bonusAdd || 0;
        while (game.nextExtraIndex < EXTRA_BALL_SCORES.length && game.score >= EXTRA_BALL_SCORES[game.nextExtraIndex]) {
            game.nextExtraIndex += 1;
            game.extraBalls += 1;
            emit(game, "extraBall", { score: game.score });
        }
        return earned;
    }

    function raiseMultiplier(game, x, y) {
        if (game.multiplier >= MAX_MULTIPLIER) {
            const points = award(game, SCORES.maxMultiplier);
            emit(game, "multiplierMax", { points, x, y });
            return;
        }
        game.multiplier += 1;
        emit(game, "multiplier", { multiplier: game.multiplier, x, y });
    }

    function flipperTip(flipper) {
        return { x: flipper.x + Math.cos(flipper.angle) * flipper.length, y: flipper.y + Math.sin(flipper.angle) * flipper.length };
    }

    function rampPoint(table, distance) {
        const { points, length } = table.rampPath;
        const at = clamp(distance, 0, length);
        for (let index = 1; index < points.length; index += 1) {
            const end = points[index];
            if (at <= end.at) {
                const start = points[index - 1];
                const t = (at - start.at) / (end.at - start.at || 1);
                return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
            }
        }
        const last = points[points.length - 1];
        return { x: last.x, y: last.y };
    }

    function inShooterLane(ball) {
        return ball.x > 550 && ball.y > 330;
    }

    function atPlunger(ball) {
        return ball.state === "play" && ball.x > 550 && ball.y > SHOOTER_FLOOR - 60;
    }

    // ── 碰撞 ──────────────────────────────────────────────

    // 把球推出接觸面並反彈；回傳撞擊速度（法向、反彈前），沒有碰到就回傳 -1。
    function resolveContact(ball, cx, cy, radius, surface, svx, svy) {
        let nx = ball.x - cx;
        let ny = ball.y - cy;
        const dist = Math.hypot(nx, ny);
        const min = BALL_RADIUS + radius;
        if (dist >= min) return -1;
        if (dist < 1e-6) {
            nx = 0;
            ny = -1;
        } else {
            nx /= dist;
            ny /= dist;
        }
        ball.x = cx + nx * min;
        ball.y = cy + ny * min;
        ball.nx = nx;
        ball.ny = ny;
        const rvx = ball.vx - svx;
        const rvy = ball.vy - svy;
        const vn = rvx * nx + rvy * ny;
        if (vn >= 0) return 0;
        // 很慢的接觸視為滾動，不反彈，避免球在牆上抖動
        const bounce = -vn < 30 ? 0 : surface.bounce;
        const friction = surface.friction || 0.01;
        const tx = rvx - vn * nx;
        const ty = rvy - vn * ny;
        ball.vx = svx + tx * (1 - friction) - vn * bounce * nx;
        ball.vy = svy + ty * (1 - friction) - vn * bounce * ny;
        return -vn;
    }

    function closestOnSegment(ball, s) {
        const dx = s.x2 - s.x1;
        const dy = s.y2 - s.y1;
        const t = clamp(((ball.x - s.x1) * dx + (ball.y - s.y1) * dy) / (dx * dx + dy * dy), 0, 1);
        return { x: s.x1 + dx * t, y: s.y1 + dy * t, t };
    }

    function collideSegment(ball, s) {
        if (s.oneWay && (ball.x - s.x1) * s.oneWay.nx + (ball.y - s.y1) * s.oneWay.ny < 0) return -1;
        const point = closestOnSegment(ball, s);
        return resolveContact(ball, point.x, point.y, s.radius, s, 0, 0);
    }

    function collideFlipper(ball, flipper) {
        const tip = flipperTip(flipper);
        const s = { x1: flipper.x, y1: flipper.y, x2: tip.x, y2: tip.y };
        const point = closestOnSegment(ball, s);
        const radius = flipper.baseRadius + (flipper.tipRadius - flipper.baseRadius) * point.t;
        if (Math.hypot(ball.x - point.x, ball.y - point.y) >= BALL_RADIUS + radius) return -1;
        // 接觸點的表面速度 = 角速度 × 力臂
        const rx = point.x - flipper.x;
        const ry = point.y - flipper.y;
        return resolveContact(ball, point.x, point.y, radius, { bounce: FLIPPER_BOUNCE, friction: 0.02 }, -flipper.omega * ry, flipper.omega * rx);
    }

    function collideBall(ball, game) {
        const table = game.table;
        for (let pass = 0; pass < 2; pass += 1) {
            for (const wall of table.walls) {
                const impact = collideSegment(ball, wall);
                if (impact > 900 && pass === 0) emit(game, "wall", { impact, x: ball.x, y: ball.y });
            }
            for (const post of table.posts) {
                resolveContact(ball, post.x, post.y, post.r, post, 0, 0);
            }
        }
        for (const bumper of table.bumpers) {
            const impact = resolveContact(ball, bumper.x, bumper.y, bumper.r, { bounce: 0.6 }, 0, 0);
            if (impact < 0 || game.tilt) continue;
            const outward = ball.vx * ball.nx + ball.vy * ball.ny;
            if (outward < BUMPER_KICK) {
                ball.vx += ball.nx * (BUMPER_KICK - outward);
                ball.vy += ball.ny * (BUMPER_KICK - outward);
            }
            if (bumper.cooldown <= 0) {
                bumper.cooldown = 0.06;
                game.stats.bumpers += 1;
                const points = award(game, SCORES.bumper, 20);
                emit(game, "bumper", { id: bumper.id, points, x: bumper.x, y: bumper.y });
            }
        }
        for (const sling of table.slings) {
            const impact = collideSegment(ball, sling);
            if (impact < 120 || game.tilt) continue;
            ball.vx += ball.nx * SLING_KICK;
            ball.vy += ball.ny * SLING_KICK;
            if (sling.cooldown <= 0) {
                sling.cooldown = 0.08;
                const points = award(game, SCORES.sling, 10);
                emit(game, "sling", { id: sling.id, points, x: ball.x, y: ball.y });
            }
        }
        for (const target of table.dropTargets) {
            if (target.down) continue;
            const impact = collideSegment(ball, target);
            if (impact > 60) hitDropTarget(game, target);
        }
        const rampImpact = collideSegment(ball, table.rampEntry);
        if (rampImpact > RAMP_MIN_IMPACT) enterRamp(game, ball);
        for (const flipper of table.flippers) {
            collideFlipper(ball, flipper);
        }
    }

    function collideBalls(balls) {
        for (let i = 0; i < balls.length; i += 1) {
            const a = balls[i];
            if (a.state !== "play") continue;
            for (let j = i + 1; j < balls.length; j += 1) {
                const b = balls[j];
                if (b.state !== "play") continue;
                let nx = b.x - a.x;
                let ny = b.y - a.y;
                const dist = Math.hypot(nx, ny);
                if (dist >= BALL_RADIUS * 2 || dist < 1e-6) continue;
                nx /= dist;
                ny /= dist;
                const overlap = (BALL_RADIUS * 2 - dist) / 2;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;
                const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                if (relative >= 0) continue;
                const impulse = -relative * (1 + 0.9) / 2;
                a.vx -= impulse * nx;
                a.vy -= impulse * ny;
                b.vx += impulse * nx;
                b.vy += impulse * ny;
            }
        }
    }

    // ── 規則 ──────────────────────────────────────────────

    function hitDropTarget(game, target) {
        if (game.tilt) return;
        target.down = true;
        game.stats.drops += 1;
        const points = award(game, SCORES.drop, 100);
        emit(game, "drop", { id: target.id, points, x: (target.x1 + target.x2) / 2, y: target.y1 });
        if (game.table.dropTargets.every((item) => item.down)) {
            const bonus = award(game, SCORES.dropsComplete, 500);
            emit(game, "dropsComplete", { points: bonus, x: CENTER_X, y: 470 });
            raiseMultiplier(game, CENTER_X, 470);
            game.dropResetAt = game.time + 0.8;
        }
    }

    function triggerLane(game, index) {
        const lane = game.table.lanes[index];
        if (game.skillUntil > game.time && index === game.skillLane) {
            const points = award(game, SCORES.skillShot, 500);
            emit(game, "skillShot", { lane: index, points, x: lane.x, y: lane.top });
        }
        game.skillUntil = 0;
        const fresh = !game.lanes[index];
        game.lanes[index] = true;
        const points = award(game, fresh ? SCORES.lane : SCORES.laneRepeat, 100);
        emit(game, "lane", { lane: index, lit: fresh, points, x: lane.x, y: (lane.top + lane.bottom) / 2 });
        if (game.lanes.every(Boolean)) {
            const bonus = award(game, SCORES.lanesComplete, 500);
            emit(game, "lanesComplete", { points: bonus, x: CENTER_X, y: 140 });
            raiseMultiplier(game, CENTER_X, 140);
            game.lanes = [false, false, false];
        }
    }

    function enterRamp(game, ball) {
        ball.state = "ramp";
        ball.rampAt = 0;
        const start = rampPoint(game.table, 0);
        ball.x = start.x;
        ball.y = start.y;
        ball.vx = 0;
        ball.vy = 0;
        game.rampCombo = game.time - game.lastRampAt <= RAMP_COMBO_SECONDS ? game.rampCombo + 1 : 1;
        game.lastRampAt = game.time;
        game.stats.ramps += 1;
        const points = award(game, SCORES.ramp * game.rampCombo, 300);
        emit(game, "ramp", { combo: game.rampCombo, points, x: start.x, y: start.y });
        if (game.multiball && !game.tilt) {
            game.stats.jackpots += 1;
            const jackpot = award(game, SCORES.jackpot, 1000);
            emit(game, "jackpot", { points: jackpot, x: start.x, y: start.y });
        }
    }

    function captureSaucer(game, ball) {
        const saucer = game.table.saucer;
        ball.state = "saucer";
        ball.saucerTimer = SAUCER_HOLD_SECONDS;
        ball.x = saucer.x;
        ball.y = saucer.y;
        ball.vx = 0;
        ball.vy = 0;
        game.stats.saucers += 1;
        if (game.multiball) {
            const points = award(game, SCORES.multiballSaucer, 300);
            emit(game, "saucer", { points, locks: game.locks, x: saucer.x, y: saucer.y });
            return;
        }
        const points = award(game, SCORES.saucer, 300);
        if (!game.tilt) game.locks += 1;
        emit(game, "saucer", { points, locks: game.locks, x: saucer.x, y: saucer.y });
        if (game.locks >= LOCKS_FOR_MULTIBALL) startMultiball(game);
    }

    function startMultiball(game) {
        game.locks = 0;
        game.multiball = true;
        game.autoLaunch += 2;
        game.autoLaunchTimer = 0.6;
        game.multiballSaveUntil = game.time + MULTIBALL_SAVE_SECONDS;
        game.stats.multiballs += 1;
        emit(game, "multiball", { x: game.table.saucer.x, y: game.table.saucer.y });
    }

    function nudge(game) {
        if (game.status !== "playing" || game.tilt || game.nudgeCooldown > 0) return;
        game.nudgeCooldown = 0.3;
        const direction = game.random() < 0.5 ? -1 : 1;
        game.balls.forEach((ball) => {
            if (ball.state !== "play" || inShooterLane(ball)) return;
            ball.vx += direction * 120;
            ball.vy -= 180;
        });
        game.tiltMeter += 1;
        emit(game, "nudge", { direction });
        if (game.tiltMeter > TILT_LIMIT) {
            game.tilt = true;
            emit(game, "tilt");
        } else if (game.tiltMeter > TILT_WARNING) {
            emit(game, "tiltWarning");
        }
    }

    function flipperPressed(game, side) {
        emit(game, "flipper", { side });
        if (game.status !== "playing") return;
        const lanes = game.lanes;
        game.lanes = side === "left" ? [lanes[1], lanes[2], lanes[0]] : [lanes[2], lanes[0], lanes[1]];
    }

    function updateFlipper(flipper, pressed, dt) {
        const target = pressed ? flipper.up : flipper.rest;
        const maxStep = (pressed ? FLIPPER_UP_SPEED : FLIPPER_DOWN_SPEED) * dt;
        const delta = target - flipper.angle;
        const move = Math.abs(delta) <= maxStep ? delta : Math.sign(delta) * maxStep;
        flipper.angle += move;
        flipper.omega = move / dt;
    }

    function updatePlunger(game, held, dt) {
        const ready = game.balls.some(atPlunger);
        if (held && ready) {
            game.plungerCharge = Math.min(1, game.plungerCharge + dt / PLUNGER_CHARGE_SECONDS);
        }
        if (!held && game.plungerHeld) {
            if (ready && game.plungerCharge > 0) {
                const speed = LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * game.plungerCharge;
                game.balls.filter(atPlunger).forEach((ball) => {
                    ball.y = SHOOTER_FLOOR - BALL_RADIUS - 1;
                    ball.vy = -speed;
                    ball.vx = 0;
                });
                if (!game.ballSaveArmed && game.status === "playing") {
                    game.ballSaveArmed = true;
                    game.ballSaveUntil = game.time + BALL_SAVE_SECONDS;
                }
                game.skillUntil = game.time + 5;
                emit(game, "launch", { power: game.plungerCharge });
            }
            game.plungerCharge = 0;
        }
        if (!held && !ready) game.plungerCharge = 0;
        game.plungerHeld = held;
        const floor = SHOOTER_FLOOR + game.plungerCharge * PLUNGER_TRAVEL;
        game.table.shooterFloor.y1 = floor;
        game.table.shooterFloor.y2 = floor;
        // 球跟著拉桿一起往下，放開時不會卡進底板下方
        game.balls.forEach((ball) => {
            if (atPlunger(ball) && ball.y > floor - BALL_RADIUS) {
                ball.y = floor - BALL_RADIUS;
                ball.vy = Math.min(ball.vy, 0);
            }
        });
    }

    function updateAutoLaunch(game, dt) {
        if (game.autoLaunch <= 0) return;
        game.autoLaunchTimer -= dt;
        if (game.autoLaunchTimer > 0) return;
        if (game.balls.some((ball) => ball.state === "play" && ball.x > 550 && ball.y > 700)) return;
        const ball = newBall(game, SHOOTER_X, SHOOTER_FLOOR - BALL_RADIUS - 1, "play");
        ball.vy = -(LAUNCH_MAX - 100);
        game.autoLaunch -= 1;
        game.autoLaunchTimer = 0.9;
        emit(game, "launch", { power: 0.95, auto: true });
    }

    function updateSensors(game, ball, dt) {
        const table = game.table;
        // 上方通道：球心進入通道範圍的那一刻算一次
        table.lanes.forEach((lane, index) => {
            const inside = Math.abs(ball.x - lane.x) < 33 && ball.y > lane.top && ball.y < lane.bottom;
            if (inside && !ball.laneInside[index]) triggerLane(game, index);
            ball.laneInside[index] = inside;
        });
        const right = table.orbitRight;
        if (ball.vy < -200 && ball.x > right.x1 && ball.x < right.x2 && ball.y > right.y1 && ball.y < right.y2) {
            game.orbitArmedAt = game.time;
        }
        const left = table.orbitLeft;
        const inLeft = ball.x > left.x1 && ball.x < left.x2 && ball.y > left.y1 && ball.y < left.y2;
        if (inLeft && !ball.orbitInside && ball.vy > 0 && game.time - game.orbitArmedAt < 2) {
            game.orbitArmedAt = -99;
            game.stats.orbits += 1;
            const points = award(game, SCORES.orbit, 200);
            emit(game, "orbit", { points, x: 50, y: 280 });
        }
        ball.orbitInside = inLeft;
        if (ball.saucerImmune > 0) {
            ball.saucerImmune -= dt;
        } else {
            const saucer = table.saucer;
            const speed = Math.hypot(ball.vx, ball.vy);
            if (Math.hypot(ball.x - saucer.x, ball.y - saucer.y) < saucer.r - 1 && speed < SAUCER_CAPTURE_SPEED) {
                captureSaucer(game, ball);
            }
        }
    }

    function advanceBall(game, ball, dt) {
        ball.vy += GRAVITY * dt;
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > MAX_SPEED) {
            ball.vx *= MAX_SPEED / speed;
            ball.vy *= MAX_SPEED / speed;
        }
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        collideBall(ball, game);
        if (ball.state === "play") updateSensors(game, ball, dt);
    }

    function updateHeldBalls(game, dt) {
        const table = game.table;
        game.balls.forEach((ball) => {
            if (ball.state === "ramp") {
                ball.rampAt += RAMP_SPEED * dt;
                const point = rampPoint(table, ball.rampAt);
                ball.x = point.x;
                ball.y = point.y;
                if (ball.rampAt >= table.rampPath.length) {
                    ball.state = "play";
                    ball.vx = 0;
                    ball.vy = 250;
                    emit(game, "rampExit", { x: ball.x, y: ball.y });
                }
            } else if (ball.state === "saucer") {
                ball.saucerTimer -= dt;
                if (ball.saucerTimer <= 0) {
                    ball.state = "play";
                    ball.vx = -600;
                    ball.vy = 250;
                    ball.saucerImmune = 0.5;
                    emit(game, "saucerEject", { x: ball.x, y: ball.y });
                }
            }
        });
    }

    // 球卡住不動（不在發射台、不是被舉起的擋板托住）超過 3 秒就輕推一下。
    function checkStuck(game, ball, dt, left, right) {
        if (ball.state !== "play" || atPlunger(ball)) {
            ball.still = 0;
            return;
        }
        const cradled = game.table.flippers.some((flipper) => (flipper.side === "left" ? left : right)
            && Math.hypot(ball.x - flipper.x, ball.y - flipper.y) < 110);
        if (Math.hypot(ball.vx, ball.vy) > 12 || cradled) {
            ball.still = 0;
            return;
        }
        ball.still += dt;
        if (ball.still > 3) {
            ball.still = 0;
            ball.vx = (game.random() < 0.5 ? -1 : 1) * 200;
            ball.vy = -500;
            emit(game, "ballSearch", { x: ball.x, y: ball.y });
        }
    }

    function isLost(ball) {
        return ball.y > HEIGHT + 40;
    }

    function isOutOfBounds(ball) {
        return !Number.isFinite(ball.x) || !Number.isFinite(ball.y) || ball.x < 0 || ball.x > WIDTH || ball.y < -60;
    }

    function handleDrains(game) {
        const lost = [];
        game.balls = game.balls.filter((ball) => {
            if (isOutOfBounds(ball)) {
                // 不該發生；保險起見放回發射台，避免遊戲卡死
                Object.assign(ball, { x: SHOOTER_X, y: SHOOTER_FLOOR - BALL_RADIUS - 1, vx: 0, vy: 0, state: "play" });
                emit(game, "ballSearch", { x: ball.x, y: ball.y });
                return true;
            }
            if (isLost(ball)) {
                lost.push(ball);
                return false;
            }
            return true;
        });
        if (!lost.length || game.status !== "playing") return;
        lost.forEach((ball) => emit(game, "drain", { x: ball.x }));
        if (game.balls.length || game.autoLaunch > 0) {
            if (game.multiball && game.time < game.multiballSaveUntil && !game.tilt) {
                game.autoLaunch += lost.length;
                emit(game, "ballSaved", { multiball: true });
            }
            if (game.multiball && game.balls.length + game.autoLaunch <= 1) {
                game.multiball = false;
                emit(game, "multiballEnd");
            }
            return;
        }
        if (game.multiball && game.time < game.multiballSaveUntil && !game.tilt) {
            game.autoLaunch += 1;
            emit(game, "ballSaved", { multiball: true });
            return;
        }
        game.multiball = false;
        if (!game.tilt && game.ballSaveArmed && game.time < game.ballSaveUntil) {
            game.ballSaveUntil = 0;
            serveBall(game);
            game.ballSaveArmed = true;
            emit(game, "ballSaved", { multiball: false });
            return;
        }
        endBall(game);
    }

    function endBall(game) {
        const bonusTotal = game.tilt ? 0 : game.bonus * game.multiplier;
        emit(game, "ballEnd", { bonus: game.bonus, multiplier: game.multiplier, bonusTotal, tilt: game.tilt });
        game.score += bonusTotal;
        game.status = "between";
        game.betweenTimer = BETWEEN_SECONDS;
    }

    function finishBetween(game) {
        resetForNextBall(game);
        game.status = "playing";
        if (game.extraBalls > 0) {
            game.extraBalls -= 1;
            emit(game, "shootAgain");
            serveBall(game);
        } else if (game.ballNumber < game.ballsPerGame) {
            game.ballNumber += 1;
            serveBall(game);
        } else {
            game.status = "over";
            emit(game, "gameOver", { score: game.score });
        }
    }

    function step(game, dt, input) {
        const keys = input || {};
        const delta = dt || STEP;
        game.time += delta;
        const playing = game.status === "playing";
        const left = Boolean(keys.left) && !game.tilt;
        const right = Boolean(keys.right) && !game.tilt;
        if (left && !game.prevLeft) flipperPressed(game, "left");
        if (right && !game.prevRight) flipperPressed(game, "right");
        game.prevLeft = left;
        game.prevRight = right;
        updatePlunger(game, Boolean(keys.launch) && playing, delta);
        if (keys.nudge) nudge(game);
        game.nudgeCooldown = Math.max(0, game.nudgeCooldown - delta);
        game.tiltMeter = Math.max(0, game.tiltMeter - delta * TILT_DECAY);
        game.table.bumpers.forEach((bumper) => { bumper.cooldown -= delta; });
        game.table.slings.forEach((sling) => { sling.cooldown -= delta; });

        const sub = delta / SUBSTEPS;
        const [leftFlipper, rightFlipper] = game.table.flippers;
        for (let index = 0; index < SUBSTEPS; index += 1) {
            updateFlipper(leftFlipper, left, sub);
            updateFlipper(rightFlipper, right, sub);
            for (const ball of game.balls) {
                if (ball.state === "play") advanceBall(game, ball, sub);
            }
            if (game.balls.length > 1) collideBalls(game.balls);
        }
        updateHeldBalls(game, delta);
        game.balls.forEach((ball) => checkStuck(game, ball, delta, left, right));

        if (game.dropResetAt && game.time >= game.dropResetAt) {
            game.dropResetAt = 0;
            game.table.dropTargets.forEach((target) => { target.down = false; });
            emit(game, "dropsReset");
        }
        updateAutoLaunch(game, delta);
        handleDrains(game);
        if (game.status === "between") {
            game.betweenTimer -= delta;
            if (game.betweenTimer <= 0) finishBetween(game);
        }
        return game;
    }

    function activeBallCount(game) {
        return game.balls.length + game.autoLaunch;
    }

    return {
        WIDTH,
        HEIGHT,
        CENTER_X,
        BALL_RADIUS,
        STEP,
        BALLS_PER_GAME,
        BALL_SAVE_SECONDS,
        LOCKS_FOR_MULTIBALL,
        MAX_MULTIPLIER,
        EXTRA_BALL_SCORES,
        SCORES,
        buildTable,
        createGame,
        startGame,
        step,
        drainEvents,
        flipperTip,
        rampPoint,
        atPlunger,
        activeBallCount
    };
});
