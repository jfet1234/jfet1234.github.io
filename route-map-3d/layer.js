/*
 * 路線 3D 地圖的立體道路圖層：MapLibre 自訂圖層（custom layer），用 Three.js（vendor/，r186）畫在地圖裡。
 * 地圖本身負責平面道路、路名、3D 建物；這裡只畫「離開地面」的東西：高架橋面、匝道坡段、橋墩、護欄、
 * 路線箭頭地毯、車子、門架招牌；岔路的「走這條／不要走」用地圖標記（Marker）。
 * 跟車時每一格用 map.jumpTo 讓地圖相機跟在車子後面（中心高度跟著車子，在高架上也不會沉到橋下）。
 * 模型座標：X＝東、Y＝上、Z＝南（公尺，原點在路口），經 model 矩陣轉到地圖的 Mercator 座標。
 * 幾何做法沿用已移除的路口 3D 預習 scene.js。
 */
import * as THREE from "./vendor/three.module.js";

const G = () => window.Route3DGeo;

function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function color(name) {
    return new THREE.Color(cssVar(name) || "gray");
}

function v3(p, lift) {
    return new THREE.Vector3(p.x, (p.h || 0) + (lift || 0), -p.y);
}

// ---------- 幾何 ----------

class Builder {
    constructor() {
        this.pos = [];
        this.col = [];
    }

    tri(a, b, c, rgb) {
        this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        for (let i = 0; i < 3; i += 1) this.col.push(rgb.r, rgb.g, rgb.b);
    }

    quad(a, b, c, d, rgb) {
        this.tri(a, b, c, rgb);
        this.tri(a, c, d, rgb);
    }

    box(x, z, w, d, y0, y1, rgb, angle) {
        const c = Math.cos(angle || 0);
        const s = Math.sin(angle || 0);
        const corner = (u, v, y) => new THREE.Vector3(x + u * c - v * s, y, z + u * s + v * c);
        const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
        for (let i = 0; i < 4; i += 1) {
            const [u0, w0] = pts[i];
            const [u1, w1] = pts[(i + 1) % 4];
            this.quad(corner(u0, w0, y0), corner(u1, w1, y0), corner(u1, w1, y1), corner(u0, w0, y1), rgb);
        }
        this.quad(corner(-w / 2, -d / 2, y1), corner(w / 2, -d / 2, y1), corner(w / 2, d / 2, y1), corner(-w / 2, d / 2, y1), rgb);
    }

    get empty() {
        return this.pos.length === 0;
    }

    mesh(material) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, material);
        m.castShadow = true;
        m.receiveShadow = true;
        return m;
    }
}

// off：固定的位移（左正右負），或 (i) => 第 i 點的位移。
function offsetLine(pts, off) {
    const at = typeof off === "function" ? off : () => off;
    const n = pts.length;
    if (n < 2) return pts.slice();
    const segN = [];
    for (let i = 1; i < n; i += 1) {
        const dx = pts[i].x - pts[i - 1].x;
        const dy = pts[i].y - pts[i - 1].y;
        const len = Math.hypot(dx, dy) || 1;
        segN.push({ x: -dy / len, y: dx / len });
    }
    return pts.map((p, i) => {
        const a = segN[Math.max(0, i - 1)];
        const b = segN[Math.min(segN.length - 1, i)];
        let nx = a.x + b.x;
        let ny = a.y + b.y;
        const len = Math.hypot(nx, ny);
        if (len < 1e-6) {
            nx = b.x;
            ny = b.y;
        } else {
            nx /= len;
            ny /= len;
        }
        const miter = 1 / Math.max(0.4, nx * b.x + ny * b.y);
        const o = at(i);
        return { x: p.x + nx * o * miter, y: p.y + ny * o * miter, h: p.h };
    });
}

function cumulative(pts) {
    const s = [0];
    for (let i = 1; i < pts.length; i += 1) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return s;
}

function subLine(pts, s, from, to) {
    const out = [];
    const at = (target) => {
        let i = 1;
        while (i < pts.length - 1 && s[i] < target) i += 1;
        const a = pts[i - 1];
        const b = pts[i];
        const t = s[i] > s[i - 1] ? Math.max(0, Math.min(1, (target - s[i - 1]) / (s[i] - s[i - 1]))) : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t };
    };
    out.push(at(from));
    for (let i = 0; i < pts.length; i += 1) if (s[i] > from && s[i] < to) out.push(pts[i]);
    out.push(at(to));
    return out;
}

function strip(builder, line, w, lift, rgb) {
    if (line.length < 2) return;
    const l = offsetLine(line, w / 2);
    const r = offsetLine(line, -w / 2);
    for (let i = 1; i < line.length; i += 1) builder.quad(v3(l[i - 1], lift), v3(r[i - 1], lift), v3(r[i], lift), v3(l[i], lift), rgb);
}

// ---------- 貼圖 ----------

function signTexture(sign, text) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 320;
    const g = canvas.getContext("2d");
    g.fillStyle = cssVar(sign.fast ? "--hub-r3-sign-fast" : "--hub-r3-sign-city");
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = text;
    g.lineWidth = 10;
    g.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    g.fillStyle = text;
    const right = sign.angle > 20;
    g.save();
    g.translate(right ? canvas.width - 150 : 150, 170);
    g.rotate(sign.angle * Math.PI / 180);
    g.lineWidth = 26;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(0, 80);
    g.lineTo(0, -40);
    g.stroke();
    g.beginPath();
    g.moveTo(-55, -20);
    g.lineTo(0, -95);
    g.lineTo(55, -20);
    g.closePath();
    g.fill();
    g.restore();
    const textLeft = right ? 60 : 280;
    const width = (right ? canvas.width - 280 : canvas.width - 60) - textLeft;
    const font = (px) => `700 ${px}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    g.textBaseline = "middle";
    const rows = sign.exit ? { exit: 72, main: 170, sub: 262 } : { main: sign.sub ? 135 : 160, sub: 240 };
    if (sign.exit) {
        g.font = font(50);
        const label = `出口 ${sign.exit}`;
        g.lineWidth = 6;
        g.strokeRect(textLeft, rows.exit - 36, g.measureText(label).width + 36, 72);
        g.fillText(label, textLeft + 18, rows.exit + 2);
    }
    let px = sign.exit ? 80 : 100;
    g.font = font(px);
    while (g.measureText(sign.text).width > width && px > 40) {
        px -= 6;
        g.font = font(px);
    }
    g.fillText(sign.text, textLeft, rows.main);
    if (sign.sub) {
        let sp = 46;
        g.font = font(sp);
        while (g.measureText(sign.sub).width > width && sp > 28) {
            sp -= 4;
            g.font = font(sp);
        }
        g.globalAlpha = 0.9;
        g.fillText(sign.sub, textLeft, rows.sub);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
}

// 沉浸模式的路線：中間亮、兩邊發光淡出，上面一排淡淡的箭頭。
function glowTexture(route, core) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext("2d");
    const band = g.createLinearGradient(0, 0, 64, 0);
    band.addColorStop(0, "rgba(0,0,0,0)");
    band.addColorStop(0.16, route);
    band.addColorStop(0.84, route);
    band.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = 0.35;
    g.fillStyle = band;
    g.fillRect(0, 0, 64, 64);
    g.globalAlpha = 1;
    g.fillStyle = route;
    g.fillRect(14, 0, 36, 64);
    g.globalAlpha = 0.55;
    g.fillStyle = core;
    g.fillRect(24, 0, 16, 64);
    g.globalAlpha = 0.5;
    g.strokeStyle = core;
    g.lineWidth = 5;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(22, 42);
    g.lineTo(32, 30);
    g.lineTo(42, 42);
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
}

// 車道導航外觀的路線：一條車道寬的綠色半透明帶，兩邊亮邊，中間淡淡的箭頭。
function laneTexture(route, edge) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext("2d");
    g.globalAlpha = 0.5;
    g.fillStyle = route;
    g.fillRect(0, 0, 64, 64);
    g.globalAlpha = 0.75;
    g.fillRect(0, 0, 8, 64);
    g.fillRect(56, 0, 8, 64);
    g.globalAlpha = 0.95;
    g.fillStyle = edge;
    g.fillRect(0, 0, 3, 64);
    g.fillRect(61, 0, 3, 64);
    g.globalAlpha = 0.3;
    g.strokeStyle = edge;
    g.lineWidth = 4;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(22, 42);
    g.lineTo(32, 31);
    g.lineTo(42, 42);
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
}

// 路面上漆的車道箭頭（白色，透明底）：kinds 是 straight／left／right／uturn 的組合，箭頭朝貼圖上方。
function arrowTexture(kinds, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 256;
    const g = canvas.getContext("2d");
    g.fillStyle = paint;
    g.strokeStyle = paint;
    g.lineWidth = 20;
    g.lineCap = "butt";
    g.lineJoin = "round";
    const head = (x, y, dir) => {
        // dir：up、left、right、down；箭頭尖在 (x, y)。
        const k = 34;
        g.beginPath();
        if (dir === "up") g.moveTo(x, y), g.lineTo(x - k, y + k * 1.5), g.lineTo(x + k, y + k * 1.5);
        else if (dir === "down") g.moveTo(x, y), g.lineTo(x - k, y - k * 1.5), g.lineTo(x + k, y - k * 1.5);
        else if (dir === "left") g.moveTo(x, y), g.lineTo(x + k * 1.5, y - k), g.lineTo(x + k * 1.5, y + k);
        else g.moveTo(x, y), g.lineTo(x - k * 1.5, y - k), g.lineTo(x - k * 1.5, y + k);
        g.closePath();
        g.fill();
    };
    const stemTop = kinds.includes("straight") ? 60 : 130;
    g.beginPath();
    g.moveTo(64, 250);
    g.lineTo(64, stemTop);
    g.stroke();
    if (kinds.includes("straight")) head(64, 8, "up");
    if (kinds.includes("left")) {
        g.beginPath();
        g.moveTo(64, 175);
        g.quadraticCurveTo(64, 120, 38, 120);
        g.stroke();
        head(4, 120, "left");
    }
    if (kinds.includes("right")) {
        g.beginPath();
        g.moveTo(64, 175);
        g.quadraticCurveTo(64, 120, 90, 120);
        g.stroke();
        head(124, 120, "right");
    }
    if (kinds.includes("uturn")) {
        g.beginPath();
        g.moveTo(64, 150);
        g.lineTo(64, 110);
        g.arc(40, 110, 24, 0, Math.PI, true);
        g.lineTo(16, 140);
        g.stroke();
        head(16, 190, "down");
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
}

// 路線服務的車道指示 → 路面箭頭種類；none（沒畫箭頭）回傳空的。
function arrowKinds(indications) {
    const out = new Set();
    (indications || []).forEach((x) => {
        const v = String(x);
        if (v === "uturn") out.add("uturn");
        else if (/left/.test(v)) out.add("left");
        else if (/right/.test(v)) out.add("right");
        else if (v === "straight") out.add("straight");
    });
    return ["straight", "left", "right", "uturn"].filter((k) => out.has(k));
}

function chevronTexture(route, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext("2d");
    g.fillStyle = route;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = paint;
    g.lineWidth = 9;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(14, 44);
    g.lineTo(32, 22);
    g.lineTo(50, 44);
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
}

// ---------- 圖層 ----------

export function createRoadLayer(map, hooks) {
    const on = hooks || {};
    const maplibregl = window.maplibregl;
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    const world = new THREE.Group();
    scene.add(world);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.6);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);

    let renderer = null;
    let model = null;          // Matrix4：模型公尺 → Mercator
    let data = null;
    let car = null;
    let carpet = null;
    let ghost = null;          // 路線的「透視」層：被高架、建物擋住也看得到
    let raised = [];           // 每條離地的路一個物件：{ mesh, segs, half, opacity, target }
    let fadeAt = null;         // 上次判斷淡化時車子的位置
    let fadeTime = 0;          // 上次判斷淡化的時間（視線檢查每 0.15 秒一次）
    let eye = null;            // 地圖鏡頭在場景裡的位置（每一格從投影矩陣反算）
    let low = 0;               // 低角度跟車的程度（0 一般、1 在高架底下），慢慢變
    let lowTarget = 0;
    const raycaster = new THREE.Raycaster();
    let markers = [];
    let palette = null;
    let playing = false;
    let rate = 1;
    let follow = true;
    let s = 0;
    let s0 = 0;
    let s1 = 0;
    let hold = 0;
    let lastTime = 0;
    let finished = false;
    let cam = null;            // 跟車相機（平滑用）
    let look = "standard";     // standard 一般、immersive 沉浸模式藍調（發光路線、白色車）、lane 沉浸模式車道導航（綠色車道帶、皮卡）
    let extraInfo = null;      // load 帶進來的 { fast, sign }，換外觀重建時用
    let groundInfo = null;     // 沉浸模式畫的平面道路統計（測試用）
    let laneInfo = null;       // 車道導航外觀畫的路面箭頭、槽化線（測試用）
    let signState = null;      // 門架招牌：{ parts, at（路線上的位置）, opacity }，車道導航外觀開過去時淡掉
    let speedInfo = null;      // 車道導航外觀的速限與測速照相：{ limitAt(s) → km/h 或 0, cameras: [{ s, limit, section }] }
    let cameraCount = 0;       // 這一幕畫了幾支測速照相（測試用）

    function readPalette() {
        const im = look === "immersive";
        const ln = look === "lane";
        const pick = (std, imm, lane) => (ln ? lane || imm : im ? imm : std);
        palette = {
            concrete: color(pick("--hub-r3-concrete", "--hub-r3i-concrete", "--hub-r3l-concrete")),
            pillar: color(pick("--hub-r3-pillar", "--hub-r3i-pillar", "--hub-r3l-pillar")),
            deck: color(pick("--hub-r3-asphalt-fast", "--hub-r3i-deck", "--hub-r3l-deck")),
            paint: color(pick("--hub-r3-paint", "--hub-r3i-paint", "--hub-r3l-paint")),
            paintCss: cssVar(pick("--hub-r3-paint", "--hub-r3i-paint", "--hub-r3l-paint")),
            yellow: color(pick("--hub-r3-paint-yellow", "--hub-r3-paint-yellow", "--hub-r3l-yellow")),
            car: color(pick("--hub-r3-car", "--hub-r3i-car", "--hub-r3l-car")),
            trim: color("--hub-r3l-car-trim"),
            glass: color(pick("--hub-r3-glass", "--hub-r3i-glass", "--hub-r3l-glass")),
            tail: color(pick("--hub-r3i-tail", "--hub-r3i-tail", "--hub-r3l-tail")),
            head: color("--hub-r3l-head"),
            asphalt: color(pick("--hub-r3i-asphalt", "--hub-r3i-asphalt", "--hub-r3l-asphalt")),
            curb: color(pick("--hub-r3i-curb", "--hub-r3i-curb", "--hub-r3l-curb")),
            zebra: color(pick("--hub-r3i-zebra", "--hub-r3i-zebra", "--hub-r3l-zebra")),
            route: cssVar(pick("--hub-r3-route", "--hub-r3i-route", "--hub-r3l-route")),
            routePaint: cssVar(pick("--hub-r3-route-paint", "--hub-r3i-route-core", "--hub-r3l-route-edge")),
            signText: cssVar("--hub-r3-sign-text"),
            sky: color(pick("--hub-r3-sky", "--hub-r3i-hemi-sky", "--hub-r3l-hemi-sky")),
            ground: color(pick("--hub-r3-ground", "--hub-r3i-hemi-ground", "--hub-r3l-hemi-ground"))
        };
        hemi.color = palette.sky.clone();
        hemi.groundColor = palette.ground.clone();
        // 夜間：太陽小一點，高架才不會白得刺眼；車道導航是深灰底，稍微亮一點。
        sun.intensity = im ? 1.3 : ln ? 1.7 : 2.2;
    }

    function clearWorld() {
        world.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) {
                (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                    if (m.map) m.map.dispose();
                    m.dispose();
                });
            }
        });
        world.clear();
        markers.forEach((m) => m.remove());
        markers = [];
        car = null;
        carpet = null;
        ghost = null;
        signState = null;
        raised = [];
        fadeAt = null;
        low = 0;
        lowTarget = 0;
    }

    // 只畫離開地面的路段（橋面、坡道、地下道）；平面道路地圖已經有。
    // 每條路各自一個物件，才能只把擋住車子或路線的那條淡掉。
    function buildRaised(roads, junctions) {
        const RAISED = 0.35;
        const up = (p) => p.h > RAISED || p.h < -RAISED;
        roads.forEach((r) => {
            const pts = r.pts;
            if (!pts.some(up)) return;
            const b = new Builder();
            const half = r.width / 2;
            const lift = 0.05 + r.rank * 0.01;
            const L = offsetLine(pts, half);
            const R = offsetLine(pts, -half);
            for (let i = 1; i < pts.length; i += 1) {
                if (!up(pts[i - 1]) && !up(pts[i])) continue;
                b.quad(v3(L[i - 1], lift), v3(R[i - 1], lift), v3(R[i], lift), v3(L[i], lift), palette.deck);
                [L, R].forEach((edge) => {
                    const a = edge[i - 1];
                    const c = edge[i];
                    const bottom = (p) => (p.h > 2.2 ? p.h - 1.1 : 0);
                    b.quad(new THREE.Vector3(a.x, bottom(a), -a.y), new THREE.Vector3(c.x, bottom(c), -c.y), new THREE.Vector3(c.x, c.h + lift, -c.y), new THREE.Vector3(a.x, a.h + lift, -a.y), palette.concrete);
                    b.quad(new THREE.Vector3(a.x, a.h + lift, -a.y), new THREE.Vector3(c.x, c.h + lift, -c.y), new THREE.Vector3(c.x, c.h + 0.95, -c.y), new THREE.Vector3(a.x, a.h + 0.95, -a.y), palette.concrete);
                });
                if (pts[i - 1].h > 2.2 && pts[i].h > 2.2) {
                    const drop = (p) => new THREE.Vector3(p.x, p.h - 1.1, -p.y);
                    b.quad(drop(L[i - 1]), drop(L[i]), drop(R[i]), drop(R[i - 1]), palette.pillar);
                }
            }
            const sAll = cumulative(pts);
            const total = sAll[sAll.length - 1];
            for (let d = 16; d < total; d += 32) {
                const p = subLine(pts, sAll, d, d + 0.01)[0];
                if (p.h <= 3) continue;
                const k = Math.min(sAll.length - 1, Math.max(1, sAll.findIndex((v) => v >= d)));
                const dx = pts[k].x - pts[k - 1].x;
                const dy = pts[k].y - pts[k - 1].y;
                const len = Math.hypot(dx, dy) || 1;
                (r.width > 14 ? [-r.width / 4, r.width / 4] : [0]).forEach((o) => {
                    b.box(p.x + (-dy / len) * o, -(p.y + (dx / len) * o), 1.6, 1.6, 0, p.h - 1.1, palette.pillar, Math.atan2(-dy, dx));
                });
            }
            // 橋面上的標線（路口附近斷開）。
            const junctionS = [];
            r.nodes.forEach((n, i) => {
                if (junctions.has(n)) junctionS.push(sAll[i]);
            });
            const clear = (a2, b2) => junctionS.every((js) => b2 < js - 9 || a2 > js + 9);
            const paint = (line, dashed, rgb, w) => {
                const s2 = cumulative(line);
                const len = s2[s2.length - 1];
                const onLen = r.fast ? 6 : 4;
                const step = dashed ? onLen + (r.fast ? 9 : 6) : 6;
                for (let d = 0; d < len; d += step) {
                    const e = Math.min(len, d + (dashed ? onLen : step));
                    if (e - d < 0.5 || !clear(d * total / (len || 1), e * total / (len || 1))) continue;
                    const piece = subLine(line, s2, d, e);
                    if (!up(piece[0]) && !up(piece[piece.length - 1])) continue;
                    strip(b, piece, w, lift + 0.035, rgb);
                }
            };
            const carriage = r.lanes * r.laneWidth;
            paint(offsetLine(pts, carriage / 2), false, palette.paint, 0.15);
            paint(offsetLine(pts, -carriage / 2), false, palette.paint, 0.15);
            if (r.oneway) {
                for (let k = 1; k < r.lanes; k += 1) paint(offsetLine(pts, carriage / 2 - k * r.laneWidth), true, palette.paint, 0.15);
            } else if (r.lanes >= 2) {
                paint(offsetLine(pts, 0.12), false, palette.yellow, 0.12);
                paint(offsetLine(pts, -0.12), false, palette.yellow, 0.12);
            }
            if (b.empty) return;
            const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
            world.add(mesh);
            const segs = [];
            for (let i = 1; i < pts.length; i += 1) {
                if (up(pts[i - 1]) || up(pts[i])) segs.push([pts[i - 1], pts[i]]);
            }
            raised.push({ mesh, segs, half: r.width / 2, name: r.name || (r.link ? "匝道" : ""), opacity: 1, target: 1 });
        });
    }

    // 沉浸模式：平面道路也立體畫出（路面、路緣、車道線、斑馬線），全部合成一個物件。
    // 路口（三條以上的路交會）附近：車道線、路緣斷開，路口外側畫斑馬線。
    function buildGround(roads, junctions) {
        const RAISED = 0.35;
        const flat = (p) => Math.abs(p.h) <= RAISED;
        // 每個路口節點交會的路裡最寬的半寬：路口範圍。
        const reachAt = new Map();
        roads.forEach((r) => r.nodes.forEach((n) => {
            if (junctions.has(n)) reachAt.set(n, Math.max(reachAt.get(n) || 0, r.width / 2));
        }));
        const b = new Builder();
        const info = { roads: 0, zebras: 0, curbs: 0 };
        roads.forEach((r) => {
            const pts = r.pts;
            if (pts.length < 2 || !pts.some(flat)) return;
            info.roads += 1;
            const half = r.width / 2;
            // 等級高的路面高一點點，路口重疊時不會閃。
            const lift = 0.04 + r.rank * 0.006;
            const L = offsetLine(pts, half);
            const R = offsetLine(pts, -half);
            for (let i = 1; i < pts.length; i += 1) {
                if (!flat(pts[i - 1]) || !flat(pts[i])) continue;
                b.quad(v3(L[i - 1], lift), v3(R[i - 1], lift), v3(R[i], lift), v3(L[i], lift), palette.asphalt);
            }
            const sAll = cumulative(pts);
            const total = sAll[sAll.length - 1];
            const stops = [];
            r.nodes.forEach((n, i) => {
                if (junctions.has(n)) stops.push({ s: sAll[i], box: reachAt.get(n) + 1.5 });
            });
            const zebra = r.rank >= 5 && !r.fast;
            // 斑馬線在路口範圍外 3 公尺寬，標線停在斑馬線外 1 公尺。
            const clear = (a2, b2) => stops.every((j) => {
                const c = j.box + (zebra ? 4 : 0.5);
                return b2 < j.s - c || a2 > j.s + c;
            });
            const pieces = (offset, dashed, w, rgb, height) => {
                const line = offsetLine(pts, offset);
                const s2 = cumulative(line);
                const len = s2[s2.length - 1];
                const scale = total / (len || 1);
                const onLen = r.fast ? 6 : 4;
                const step = dashed ? onLen + (r.fast ? 9 : 6) : 4;
                for (let d = 0; d < len; d += step) {
                    const e = Math.min(len, d + (dashed ? onLen : step));
                    if (e - d < 0.5 || !clear(d * scale, e * scale)) continue;
                    const piece = subLine(line, s2, d, e);
                    if (!piece.every(flat)) continue;
                    if (height) curbPiece(piece, w, offset > 0 ? 1 : -1, lift, height);
                    else strip(b, piece, w, lift + 0.03, rgb);
                }
            };
            // 路緣：路面外側 1.6 公尺寬、0.15 公尺高的人行道邊（快速道路、小巷不畫）。
            const curbPiece = (piece, w, side, base, height) => {
                const inner = piece;
                const outer = offsetLine(piece, side * w);
                const top = base + height;
                for (let i = 1; i < piece.length; i += 1) {
                    b.quad(v3(inner[i - 1], top), v3(outer[i - 1], top), v3(outer[i], top), v3(inner[i], top), palette.curb);
                    b.quad(v3(inner[i - 1], base), v3(inner[i], base), v3(inner[i], top), v3(inner[i - 1], top), palette.curb);
                }
                info.curbs += 1;
            };
            if (zebra) {
                pieces(half, false, 1.6, null, 0.15);
                pieces(-half, false, 1.6, null, 0.15);
            }
            const carriage = r.lanes * r.laneWidth;
            pieces(carriage / 2 - 0.2, false, 0.15, palette.paint);
            pieces(-carriage / 2 + 0.2, false, 0.15, palette.paint);
            if (r.oneway) {
                for (let k = 1; k < r.lanes; k += 1) pieces(carriage / 2 - k * r.laneWidth, true, 0.15, palette.paint);
            } else {
                const perSide = Math.floor(r.lanes / 2);
                for (let k = 1; k < perSide; k += 1) {
                    pieces(k * r.laneWidth, true, 0.15, palette.paint);
                    pieces(-k * r.laneWidth, true, 0.15, palette.paint);
                }
                if (r.rank >= 5 && r.lanes >= 2) {
                    pieces(0.12, false, 0.12, palette.yellow);
                    pieces(-0.12, false, 0.12, palette.yellow);
                }
            }
            if (!zebra) return;
            // 斑馬線：路口範圍外側，沿路方向 3 公尺長的白條，橫跨整個車道。
            stops.forEach((j) => {
                [-1, 1].forEach((dir) => {
                    const d0 = j.s + dir * j.box;
                    const d1 = j.s + dir * (j.box + 3);
                    if (Math.min(d0, d1) < 0 || Math.max(d0, d1) > total) return;
                    const seg = subLine(pts, sAll, Math.min(d0, d1), Math.max(d0, d1));
                    if (!seg.every(flat)) return;
                    for (let u = -carriage / 2 + 0.5; u <= carriage / 2 - 0.4; u += 1.0) {
                        strip(b, offsetLine(seg, u), 0.5, lift + 0.03, palette.zebra);
                    }
                    info.zebras += 1;
                });
            });
        });
        groundInfo = info;
        if (b.empty) return;
        const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        mesh.castShadow = false;
        world.add(mesh);
    }

    // ---------- 擋住的高架淡掉 ----------

    const FADE = 0.22;

    // 路線上這一點是不是在這條高架的橋面底下（水平落在路面範圍內，而且橋面高 3 公尺以上）。
    // 只看「頭上」：匯入高架時高架在旁邊，不會被淡掉。
    function deckAbove(entry, q) {
        for (const [a, b] of entry.segs) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len2 = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
            const d = Math.hypot(q.x - (a.x + dx * t), q.y - (a.y + dy * t));
            if (d < entry.half + 2 && a.h + (b.h - a.h) * t > q.h + 3) return true;
        }
        return false;
    }

    function applyFade(entry) {
        const m = entry.mesh.material;
        const see = entry.opacity < 0.995;
        if (m.transparent !== see) {
            m.transparent = see;
            m.depthWrite = !see;
            m.needsUpdate = true;
            entry.mesh.renderOrder = see ? 3 : 0;
        }
        m.opacity = see ? entry.opacity : 1;
    }

    // 路線上這一點踩在哪條高架上（自己腳下的路不算擋住）。
    function deckUnder(entry, q) {
        for (const [a, b] of entry.segs) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len2 = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
            const d = Math.hypot(q.x - (a.x + dx * t), q.y - (a.y + dy * t));
            if (d < entry.half + 1.5 && Math.abs(a.h + (b.h - a.h) * t - q.h) < 1.5) return true;
        }
        return false;
    }

    // 從鏡頭往車子、往前方幾個路線點拉直線，中間碰到哪條高架就是擋住了。
    function blockers() {
        const hit = new Set();
        if (!eye) return hit;
        const meshes = raised.map((e) => e.mesh);
        const ahead = data.fast ? [15, 35, 60] : [8, 20, 35];
        const targets = [{ q: G().along(line(), s), lift: 1.2 }]
            .concat(ahead.filter((d) => s + d <= data.length).map((d) => ({ q: G().along(line(), s + d), lift: 0.4 })));
        targets.forEach(({ q, lift }) => {
            const to = new THREE.Vector3(q.x, q.h + lift, -q.y);
            const dir = to.clone().sub(eye);
            const dist = dir.length();
            if (dist < 2) return;
            raycaster.set(eye, dir.divideScalar(dist));
            raycaster.near = 0;
            raycaster.far = dist - 1;
            const own = new Set(raised.filter((e) => deckUnder(e, q)).map((e) => e.mesh));
            raycaster.intersectObjects(meshes, false).forEach((x) => {
                if (!own.has(x.object)) hit.add(x.object);
            });
        });
        return hit;
    }

    // 車子前後一段（車後 15 公尺，鏡頭在那裡；到車前 30／60 公尺，提早降下來）有沒有鑽到高架底下。
    function underDeck() {
        if (!raised.length || !data) return false;
        const ahead = data.fast ? 60 : 30;
        for (let d = -15; d <= ahead; d += 5) {
            const at = s + d;
            if (at < 0 || at > data.length) continue;
            const q = G().along(line(), at);
            if (raised.some((e) => deckAbove(e, q))) return true;
        }
        return false;
    }

    // 跳到別的位置（拉進度條、從頭開）時，低角度直接到位，不用慢慢降。
    function snapLow() {
        lowTarget = underDeck() ? 1 : 0;
        low = lowTarget;
    }

    // 擋住車子或前方路線的高架淡到 22%，離開後慢慢恢復：
    // 一是路線（車後 12 公尺到車前 45／70 公尺）鑽到它底下，二是從鏡頭看過去它擋在中間（轉彎時鏡頭會轉到側後方）。
    // 回傳 true 表示還在變化，要再畫一格。
    function updateFade(dt) {
        if (!raised.length) return false;
        const now = performance.now();
        if (fadeAt === null || Math.abs(s - fadeAt) > 0.5 || now - fadeTime > 150) {
            fadeAt = s;
            fadeTime = now;
            const ahead = data.fast ? 70 : 45;
            const samples = [];
            for (let d = -12; d <= ahead; d += 4) {
                const at = s + d;
                if (at >= 0 && at <= data.length) samples.push(G().along(line(), at));
            }
            const blocked = blockers();
            lowTarget = underDeck() ? 1 : 0;
            // 低角度跟車時鏡頭在橋面底下，頭上的高架不用淡（像真的從橋下開過去），只看視線有沒有被擋。
            const overhead = follow && low > 0.5 ? () => false : (e) => samples.some((q) => deckAbove(e, q));
            raised.forEach((e) => {
                e.target = blocked.has(e.mesh) || overhead(e) ? FADE : 1;
            });
        }
        const k = 1 - Math.exp(-dt * 6);
        let moving = false;
        raised.forEach((e) => {
            if (e.opacity === e.target) return;
            e.opacity = Math.abs(e.target - e.opacity) < 0.01 ? e.target : e.opacity + (e.target - e.opacity) * k;
            applyFade(e);
            moving = true;
        });
        return moving;
    }

    function buildCarpet(path) {
        if (path.length < 2) return;
        const im = look === "immersive";
        const ln = look === "lane";
        // 車道導航：一條車道寬（依每一點所在道路的車道寬），貼著路面。
        const laneHalf = (i) => {
            const r = path[i].road;
            return Math.max(1.2, (r ? r.laneWidth : 3.2) / 2 - 0.2);
        };
        const half = ln ? laneHalf : im ? 2.6 : 1.5;
        const L = offsetLine(path, half);
        const R = offsetLine(path, typeof half === "function" ? (i) => -half(i) : -half);
        const pos = [];
        const uv = [];
        const lift = ln ? 0.24 : 0.3;
        for (let i = 1; i < path.length; i += 1) {
            const a0 = v3(L[i - 1], lift);
            const b0 = v3(R[i - 1], lift);
            const a1 = v3(L[i], lift);
            const b1 = v3(R[i], lift);
            const t0 = path[i - 1].s / 5;
            const t1 = path[i].s / 5;
            pos.push(a0.x, a0.y, a0.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z, a0.x, a0.y, a0.z, b1.x, b1.y, b1.z, a1.x, a1.y, a1.z);
            uv.push(0, t0, 1, t0, 1, t1, 0, t0, 1, t1, 0, t1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        const texture = ln ? laneTexture(palette.route, palette.routePaint) : im ? glowTexture(palette.route, palette.routePaint) : chevronTexture(palette.route, palette.routePaint);
        carpet = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: ln ? 1 : 0.92, side: THREE.DoubleSide, depthWrite: false }));
        carpet.renderOrder = 2;
        // 同一條路線再畫一層淡的、不做深度測試：鑽到高架底下、被建物擋住的那段也隱約看得到。
        ghost = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: im ? 0.4 : 0.3, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
        ghost.renderOrder = 1;
        world.add(ghost, carpet);
    }

    // 車道導航外觀的車：白色皮卡（車頭朝 +Z）。大小約 5.3 × 1.95 公尺，輪子貼著路面。
    function buildPickup() {
        const group = new THREE.Group();
        const parts = [];
        const add = (w, h, d, x, y, z, rgb, basic) => {
            const mat = basic ? new THREE.MeshBasicMaterial({ color: rgb }) : new THREE.MeshLambertMaterial({ color: rgb });
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            m.position.set(x, y, z);
            m.castShadow = !basic;
            parts.push(m);
            return m;
        };
        const P = palette;
        add(1.95, 0.62, 5.3, 0, 0.78, 0, P.car);                 // 下半車身
        add(1.9, 0.16, 1.35, 0, 1.17, 1.95, P.car);              // 引擎蓋
        add(1.86, 0.72, 1.75, 0, 1.45, 0.4, P.car);              // 駕駛艙
        add(1.88, 0.42, 1.8, 0, 1.53, 0.42, P.glass);            // 一圈車窗
        add(1.8, 0.06, 1.6, 0, 1.84, 0.4, P.car);                // 車頂
        add(1.72, 0.04, 2.1, 0, 1.11, -1.5, P.trim);             // 車斗底
        [-0.925, 0.925].forEach((x) => add(0.1, 0.38, 2.2, x, 1.28, -1.55, P.car));   // 車斗兩側
        add(1.95, 0.38, 0.08, 0, 1.28, -2.61, P.car);            // 後擋板
        add(2.0, 0.22, 0.16, 0, 0.52, -2.67, P.trim);            // 後保險桿
        add(2.0, 0.26, 0.16, 0, 0.56, 2.67, P.trim);             // 前保險桿
        add(1.4, 0.3, 0.04, 0, 0.88, 2.665, P.trim);             // 水箱罩
        [-0.68, 0.68].forEach((x) => add(0.36, 0.14, 0.04, x, 0.97, 2.67, P.head, true));   // 頭燈
        [-0.9, 0.9].forEach((x) => add(0.12, 0.34, 0.05, x, 1.2, -2.65, P.tail, true));     // 尾燈
        [-1.04, 1.04].forEach((x) => add(0.18, 0.12, 0.08, x, 1.45, 1.2, P.car));           // 後照鏡
        const wheel = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18);
        wheel.rotateZ(Math.PI / 2);
        [[-0.88, 1.75], [0.88, 1.75], [-0.88, -1.75], [0.88, -1.75]].forEach(([x, z]) => {
            const m = new THREE.Mesh(wheel, new THREE.MeshLambertMaterial({ color: P.trim }));
            m.position.set(x, 0.42, z);
            parts.push(m);
        });
        parts.forEach((m) => {
            m.material.transparent = true;
            m.renderOrder = 4;
        });
        // 車子放在路面上 0.3 公尺（沿用一般外觀），往下 0.2 讓輪子貼著路面。
        const body = new THREE.Group();
        body.position.y = -0.2;
        body.add(...parts);
        group.add(body);
        return group;
    }

    function buildCar() {
        if (look === "lane") {
            car = buildPickup();
            world.add(car);
            return;
        }
        const group = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 4.5), new THREE.MeshLambertMaterial({ color: palette.car }));
        body.position.y = 0.65;
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.6, 2.3), new THREE.MeshLambertMaterial({ color: palette.glass }));
        cabin.position.set(0, 1.3, -0.3);
        body.castShadow = true;
        cabin.castShadow = true;
        const parts = [body, cabin];
        // 沉浸模式加兩個尾燈（車頭朝 +Z，車尾在 -Z）。
        if (look === "immersive") {
            [-0.65, 0.65].forEach((x) => {
                const tail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.06), new THREE.MeshBasicMaterial({ color: palette.tail }));
                tail.position.set(x, 0.82, -2.27);
                parts.push(tail);
            });
        }
        // 車子排在透明物件之後畫：路線的透視層不會蓋到車，淡掉的高架底下也看得清楚。
        parts.forEach((m) => {
            m.material.transparent = true;
            m.renderOrder = 4;
        });
        group.add(...parts);
        car = group;
        world.add(car);
    }

    // ---------- 車道導航外觀：路面箭頭、槽化線 ----------

    // 路口前的路面車道箭頭：只用路線服務給的車道資料（沒有就不畫）。畫在這個方向的車道上（單行道整條、雙向道右半邊）；
    // 路線服務的車道數和這裡估的車道數不一樣時，依比例對應（最左對最左、最右對最右）。
    function buildLaneArrows(lanes, sTurn, fast) {
        const info = { arrows: 0 };
        if (!Array.isArray(lanes) || lanes.length < 2 || lanes.length > 10) return info;
        const N = lanes.length;
        const cache = new Map();
        const texOf = (kinds) => {
            const key = kinds.join(",");
            if (!cache.has(key)) cache.set(key, arrowTexture(kinds, palette.paintCss));
            return cache.get(key);
        };
        (fast ? [75, 150] : [22, 48]).forEach((d) => {
            const at = sTurn - d;
            if (at < s0) return;
            const p = G().along(data.path, at);
            const r = p.road;
            if (!r) return;
            const carriage = r.lanes * r.laneWidth;
            const left = r.oneway ? carriage / 2 : 0;
            const right = -carriage / 2;
            const nDraw = r.oneway ? r.lanes : Math.max(1, Math.floor(r.lanes / 2));
            const laneW = (left - right) / nDraw;
            const nx = -p.dy;
            const ny = p.dx;
            const length = fast ? 9 : 6;
            const width = Math.min(laneW * 0.62, length / 2);
            const angle = Math.atan2(-p.dx, p.dy);
            for (let j = 0; j < nDraw; j += 1) {
                let kinds;
                if (nDraw === 1) kinds = arrowKinds(lanes.filter((l) => l.valid).flatMap((l) => l.indications));
                else kinds = arrowKinds(lanes[nDraw === N ? j : Math.round(j * (N - 1) / (nDraw - 1))].indications);
                if (!kinds.length) continue;
                const off = left - (j + 0.5) * laneW;
                const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ map: texOf(kinds), transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide }));
                mesh.rotation.order = "YXZ";
                mesh.rotation.set(-Math.PI / 2, angle, 0);
                mesh.position.set(p.x + nx * off, p.h + 0.17, -(p.y + ny * off));
                mesh.renderOrder = 1;
                world.add(mesh);
                info.arrows += 1;
            }
        });
        return info;
    }

    // 匝道分岔、匯入處的槽化線（斜紋三角）：兩條路從同一個節點出發、方向差 40 度內（其中一條是匝道，或兩條都是快速道路），
    // 從兩邊車道外緣（白邊線）分開開始，到分開 4 公尺為止（最長快速道路 110、市區 50 公尺；到了還沒分開 2 公尺就是並排的路，不畫）；
    // 中間補上路面、畫邊線和斜紋。同一個三角只畫一次。
    function buildGores(roads) {
        const at = new Map();
        roads.forEach((r) => r.nodes.forEach((n, i) => {
            if (!at.has(n)) at.set(n, []);
            at.get(n).push({ r, i });
        }));
        const dirOf = (pts) => {
            let k = 1;
            while (k < pts.length - 1 && Math.hypot(pts[k].x - pts[0].x, pts[k].y - pts[0].y) < 12) k += 1;
            const dx = pts[k].x - pts[0].x;
            const dy = pts[k].y - pts[0].y;
            const len = Math.hypot(dx, dy) || 1;
            return { x: dx / len, y: dy / len };
        };
        // 從節點沿一條路往一個方向走（含路接路，最多 180 公尺）。每一點帶著所在的路。
        const armOf = (r, i, step) => {
            const pts = [];
            let road = r;
            let k = i;
            let st = step;
            let length = 0;
            for (let hop = 0; hop < 6; hop += 1) {
                for (; k >= 0 && k < road.pts.length; k += st) {
                    const q = road.pts[k];
                    const last = pts[pts.length - 1];
                    if (last) length += Math.hypot(q.x - last.x, q.y - last.y);
                    if (!last || q.x !== last.x || q.y !== last.y) pts.push({ x: q.x, y: q.y, h: q.h, road });
                }
                if (length >= 180 || pts.length < 2) break;
                const end = road.nodes[k - st];
                const a = pts[pts.length - 2];
                const b = pts[pts.length - 1];
                const lx = b.x - a.x;
                const ly = b.y - a.y;
                const ll = Math.hypot(lx, ly) || 1;
                let best = null;
                (at.get(end) || []).forEach((e) => {
                    if (e.r === road) return;
                    [1, -1].forEach((dir) => {
                        if ((dir > 0 && e.i >= e.r.pts.length - 1) || (dir < 0 && e.i <= 0)) return;
                        const nxt = e.r.pts[e.i + dir];
                        const dx = nxt.x - e.r.pts[e.i].x;
                        const dy = nxt.y - e.r.pts[e.i].y;
                        const c = (dx * lx + dy * ly) / ((Math.hypot(dx, dy) || 1) * ll);
                        if (c > 0.9 && (!best || c > best.c)) best = { r: e.r, i: e.i + dir, st: dir, c };
                    });
                });
                if (!best) break;
                road = best.r;
                k = best.i;
                st = best.st;
            }
            return pts;
        };
        const sample = (pts) => {
            const s2 = cumulative(pts);
            return (t) => {
                const i = Math.min(pts.length - 1, Math.max(1, s2.findIndex((v) => v >= t)));
                const a = pts[i - 1];
                const b = pts[i];
                const u = s2[i] > s2[i - 1] ? Math.max(0, Math.min(1, (t - s2[i - 1]) / (s2[i] - s2[i - 1]))) : 0;
                return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, h: a.h + (b.h - a.h) * u, road: u < 0.5 ? a.road : b.road, total: s2[s2.length - 1] };
            };
        };
        const b = new Builder();
        let count = 0;
        const drawn = new Set();
        const RAISED = 0.35;
        at.forEach((entries) => {
            const arms = [];
            entries.forEach(({ r, i }) => {
                if (i < r.pts.length - 1) arms.push({ r, i, st: 1 });
                if (i > 0) arms.push({ r, i, st: -1 });
            });
            if (arms.length < 3) return;
            arms.forEach((a) => {
                a.pts = armOf(a.r, a.i, a.st);
                a.dir = a.pts.length >= 2 ? dirOf(a.pts) : null;
            });
            for (let x = 0; x < arms.length; x += 1) {
                for (let y = x + 1; y < arms.length; y += 1) {
                    const A = arms[x];
                    const B = arms[y];
                    if (!A.dir || !B.dir || A.r === B.r) continue;
                    if (!(A.r.link || B.r.link || (A.r.fast && B.r.fast))) continue;
                    if (A.dir.x * B.dir.x + A.dir.y * B.dir.y < Math.cos(40 * Math.PI / 180)) continue;
                    const fa = sample(A.pts);
                    const fb = sample(B.pts);
                    const maxLen = A.r.fast || B.r.fast ? 110 : 50;
                    const e1 = [];
                    const e2 = [];
                    let started = false;
                    let lastGap = -Infinity;
                    let tStart = 0;
                    const reach = Math.min(fa(0).total, fb(0).total, 180);
                    for (let t = 0; t <= reach; t += 1.5) {
                        const p = fa(t);
                        const q = fb(t);
                        const dist = Math.hypot(q.x - p.x, q.y - p.y);
                        if (dist < 1e-6) continue;
                        const ux = (q.x - p.x) / dist;
                        const uy = (q.y - p.y) / dist;
                        const ca = p.road.lanes * p.road.laneWidth / 2 - 0.2;
                        const cb = q.road.lanes * q.road.laneWidth / 2 - 0.2;
                        const gap = dist - ca - cb;
                        if (!started) {
                            if (gap > 0.05) {
                                started = true;
                                tStart = t;
                            } else continue;
                        }
                        if (t - tStart > maxLen) break;
                        if (gap < lastGap - 0.5) break;      // 又靠回來：不是分岔
                        lastGap = Math.max(lastGap, gap);
                        e1.push({ x: p.x + ux * ca, y: p.y + uy * ca, h: p.h, raised: Math.abs(p.h) > RAISED });
                        e2.push({ x: q.x - ux * cb, y: q.y - uy * cb, h: q.h, raised: Math.abs(q.h) > RAISED });
                        if (gap >= 4) break;
                    }
                    if (e1.length < 7 || lastGap < 2) continue;
                    // 同一個三角（從同一點開始）已經畫過就跳過。
                    const key = `${Math.round(e1[0].x)},${Math.round(e1[0].y)}|${Math.round(e2[0].x)},${Math.round(e2[0].y)}`;
                    const keyR = `${Math.round(e2[0].x)},${Math.round(e2[0].y)}|${Math.round(e1[0].x)},${Math.round(e1[0].y)}`;
                    if (drawn.has(key) || drawn.has(keyR)) continue;
                    drawn.add(key);
                    count += 1;
                    for (let k = 1; k < e1.length; k += 1) {
                        const fill = e1[k].raised || e2[k].raised ? palette.deck : palette.asphalt;
                        b.quad(v3(e1[k - 1], 0.15), v3(e2[k - 1], 0.15), v3(e2[k], 0.15), v3(e1[k], 0.15), fill);
                    }
                    strip(b, e1, 0.2, 0.19, palette.paint);
                    strip(b, e2, 0.2, 0.19, palette.paint);
                    for (let k = 0; k + 2 < e1.length; k += 2) strip(b, [e1[k], e2[k + 2]], 0.3, 0.19, palette.paint);
                }
            }
        });
        if (!b.empty) {
            const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
            mesh.castShadow = false;
            world.add(mesh);
        }
        return { gores: count };
    }

    // 車道導航外觀鏡頭比較近：車子剛開過門架時，招牌夾在鏡頭和車子中間會把車擋住，這段時間淡掉。
    function fadeSign(dt) {
        if (!signState) return false;
        const behind = (data.fast ? 46 : 30) * 0.55;
        const d = s - signState.at;
        const want = look === "lane" && follow && d > -4 && d < behind + 6 ? 0.25 : 1;
        if (Math.abs(signState.opacity - want) < 0.01) return false;
        signState.opacity += (want - signState.opacity) * Math.min(1, dt * 6 || 1);
        if (Math.abs(signState.opacity - want) < 0.01) signState.opacity = want;
        signState.parts.forEach((m) => {
            m.material.transparent = signState.opacity < 1;
            m.material.opacity = signState.opacity;
            m.material.depthWrite = signState.opacity >= 1;
            m.material.needsUpdate = true;
        });
        return true;
    }

    // 測速照相：路右側一支桿子、往路面伸出的橫桿、朝來車的相機箱，上面一個名牌（只用警政署資料，見 speed-cameras.json）。
    function buildCameras(cams) {
        cameraCount = 0;
        if (!cams || !cams.length) return;
        const b = new Builder();
        const dark = palette.trim;
        cams.forEach((cam) => {
            if (cam.s < 0 || cam.s > data.length) return;
            const p = G().along(data.path, cam.s);
            const half = p.road ? p.road.width / 2 + 0.8 : 6;
            const rx = p.dy;               // 右手邊（模型座標）
            const ry = -p.dx;
            const px = p.x + rx * half;
            const py = p.y + ry * half;
            const base = Math.max(0, p.h);
            const top = base + 6;
            const angle = Math.atan2(-p.dx, -p.dy);     // 相機箱長邊順著路
            b.box(px, -py, 0.28, 0.28, base, top, palette.pillar, 0);
            const arm = 2.6;
            const ax = px - rx * arm / 2;
            const ay = py - ry * arm / 2;
            b.box(ax, -ay, arm, 0.18, top - 0.2, top, palette.pillar, Math.atan2(-ry, rx));
            const cx = px - rx * (arm - 0.3);
            const cy = py - ry * (arm - 0.3);
            b.box(cx, -cy, 0.55, 0.95, top - 0.85, top - 0.2, dark, angle);
            const el = document.createElement("div");
            el.className = `tag3d tag3d-cam${cam.section ? " is-section" : ""}`;
            el.innerHTML = `<span class="cam-ico" aria-hidden="true"></span>${cam.section ? "區間 " : ""}<b>${cam.limit}</b>`;
            el.title = `${cam.section ? "區間測速" : "測速照相"}，速限 ${cam.limit}`;
            markers.push(new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -8] }).setLngLat(lngLatOf(cx, cy)).addTo(map));
            cameraCount += 1;
        });
        if (!b.empty) world.add(b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    }

    function buildSign(path, sTurn, sign, fast) {
        if (!sign || !sign.text) return;
        const at = Math.max(0, sTurn - (fast ? 160 : 55));
        const p = G().along(path, at);
        const half = p.road ? p.road.width / 2 + 0.6 : 6;
        const nx = -p.dy;
        const ny = p.dx;
        const top = p.h + 6.2;
        const b = new Builder();
        [half, -half].forEach((o) => b.box(p.x + nx * o, -(p.y + ny * o), 0.45, 0.45, Math.max(0, p.h), top + 0.3, palette.pillar, 0));
        const beamA = new THREE.Vector3(p.x + nx * half, 0, -(p.y + ny * half));
        const beamB = new THREE.Vector3(p.x - nx * half, 0, -(p.y - ny * half));
        const beam = new THREE.Vector3().subVectors(beamB, beamA);
        const mid = new THREE.Vector3().addVectors(beamA, beamB).multiplyScalar(0.5);
        b.box(mid.x, mid.z, beam.length(), 0.35, top + 0.1, top + 0.5, palette.pillar, Math.atan2(beam.z, beam.x));
        const gantry = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        world.add(gantry);
        const w = Math.min(Math.max(half * 1.2, 7), 11);
        const hgt = w * 320 / 1024;
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), new THREE.MeshBasicMaterial({ map: signTexture(sign, palette.signText), side: THREE.DoubleSide }));
        const back = G().along(path, at - 30);
        panel.position.set(p.x, top - hgt / 2 + 0.1, -p.y);
        panel.lookAt(new THREE.Vector3(back.x, top - hgt / 2 + 0.1, -back.y));
        world.add(panel);
        signState = { parts: [gantry, panel], at, opacity: 1 };
    }

    function buildMarkers(branches, proj) {
        branches.slice().sort((a, b) => Number(b.route) - Number(a.route)).forEach((br, i) => {
            const el = document.createElement("div");
            el.className = `tag3d tag3d-${br.route ? "go" : "no"}`;
            el.textContent = `${br.route ? "走這條" : "不要走"}${br.name ? `・${br.name}` : ""}`;
            const m = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -8] }).setLngLat(proj.toLL([br.x, br.y])).addTo(map);
            markers.push(m);
        });
    }

    // 名牌在畫面上疊到就往上推（每一格都算，因為鏡頭一直在動）。
    function spreadMarkers() {
        if (markers.length < 2) return;
        const placed = [];
        markers.map((m) => {
            const p = map.project(m.getLngLat());
            const el = m.getElement();
            return { m, x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight };
        }).sort((a, b) => b.y - a.y).forEach((t) => {
            let lift = 0;
            for (let guard = 0; guard < 6; guard += 1) {
                const bottom = t.y - 8 - lift;
                const hit = placed.find((o) => Math.abs(o.x - t.x) < (o.w + t.w) / 2 + 4 && bottom > o.top - 4 && bottom - t.h < o.bottom + 4);
                if (!hit) break;
                lift = t.y - 8 - (hit.top - 6);
            }
            const bottom = t.y - 8 - lift;
            placed.push({ x: t.x, w: t.w, top: bottom - t.h, bottom });
            const want = -8 - lift;
            const now = t.m.getOffset().y;
            if (Math.abs(now - want) > 0.5) t.m.setOffset([0, want]);
        });
    }

    function frameShadow(path) {
        const xs = path.map((p) => p.x);
        const zs = path.map((p) => -p.y);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 120;
        sun.position.set(cx - 260, 420, cz + 180);
        sun.target.position.set(cx, 0, cz);
        const c = sun.shadow.camera;
        c.left = -span;
        c.right = span;
        c.top = span;
        c.bottom = -span;
        c.near = 10;
        c.far = 1600;
        c.updateProjectionMatrix();
        if (renderer) renderer.shadowMap.needsUpdate = true;
    }

    // ---------- 跟車相機 ----------

    // 車子在畫面上的位置（CSS 像素），沉浸模式把路名小牌放在車子下面。用上一格的投影。
    function carScreen() {
        if (!car || !eye) return null;
        const v = car.position.clone().project(camera);
        if (!(v.z > -1 && v.z < 1)) return null;
        const c = map.getCanvas();
        return { x: ((v.x + 1) / 2) * c.clientWidth, y: ((1 - v.y) / 2) * c.clientHeight };
    }

    // 車子現在開的路：路名，沒有路名用編號。
    function roadHere() {
        if (!data) return "";
        const r = G().along(line(), s).road;
        return r ? r.name || r.ref || "" : "";
    }

    function buildAll() {
        groundInfo = null;
        laneInfo = null;
        cameraCount = 0;
        if (look !== "standard") buildGround(data.roads, data.junctions || new Set());
        buildRaised(data.roads, data.junctions || new Set());
        if (look === "lane") {
            laneInfo = Object.assign(buildLaneArrows(extraInfo && extraInfo.lanes, data.sTurn, data.fast), buildGores(data.roads));
        }
        buildCarpet(line());
        buildCar();
        buildSign(line(), data.sTurn, extraInfo && extraInfo.sign, data.fast);
        if (look === "lane") buildCameras(speedInfo && speedInfo.cameras);
        buildMarkers(data.branches || [], data.proj);
        frameShadow(line());
    }

    function line() {
        return data.drive || data.path;
    }

    // 重畫整個場景（換外觀、速限資料晚到）：車子停在原處、播放不中斷。
    function rebuild() {
        if (data) {
            const keep = { low, lowTarget };
            clearWorld();
            buildAll();
            low = keep.low;
            lowTarget = keep.lowTarget;
            placeCar();
        }
        map.triggerRepaint();
    }

    function lngLatOf(x, y) {
        return data.proj.toLL([x, y]);
    }

    function headingAt(pos) {
        const a = G().along(line(), pos - 12);
        const b = G().along(line(), pos + 12);
        return (Math.atan2(b.x - a.x, b.y - a.y) * 180 / Math.PI + 360) % 360;
    }

    // 跟車：像遊戲的第三人稱，鏡頭在車後上方，看車子前方一段路（看得到車，也看得到前面的岔路）。
    // ahead：畫面中心在車前幾公尺；behind：鏡頭在車後幾公尺；altitude：鏡頭比車高幾公尺。
    // 在高架底下（low → 1）改成低角度：鏡頭在車後 18／26 公尺、離路面 4.5 公尺（比一層高架的橋面底部 5.4 公尺低），接近平視。
    function chasePose() {
        const fast = data.fast;
        const here = G().along(line(), s);
        const mix = (a, b) => a + (b - a) * low;
        // 車道導航外觀：鏡頭拉近（車子看得清楚，像導航 App）；低角度的值不變。
        const near = look === "lane" ? { a: 0.75, b: 0.55, h: 0.55 } : { a: 1, b: 1, h: 1 };
        const ahead = mix((fast ? 48 : 28) * near.a, fast ? 40 : 26);
        const behind = mix((fast ? 46 : 30) * near.b, fast ? 26 : 18);
        const altitude = mix((fast ? 32 : 22) * near.h, 4.5);
        const center = G().along(line(), s + ahead);
        const flat = ahead + behind;
        const pitch = Math.atan2(flat, altitude) * 180 / Math.PI;
        const dist = Math.hypot(flat, altitude);
        const canvas = map.getCanvas();
        const fov = 50;
        const px = (canvas.clientHeight / 2) / Math.tan(fov / 2 * Math.PI / 180);
        const lat = data.proj.origin[1];
        const zoom = Math.log2(px * 40075016.686 * Math.cos(lat * Math.PI / 180) / (512 * dist));
        // 低角度時高度只跟著車子（前方路線往上爬時鏡頭不會跟著抬到橋面上）。
        const elevation = mix((here.h + center.h) / 2, here.h);
        return { center: lngLatOf(center.x, center.y), bearing: headingAt(s + ahead / 2), pitch, zoom: Math.min(22, zoom), elevation: Math.max(0, elevation) };
    }

    function blendAngle(a, b, k) {
        const d = ((b - a + 540) % 360) - 180;
        return (a + d * k + 360) % 360;
    }

    function applyCamera(dt) {
        if (!follow || !data) return;
        const want = chasePose();
        if (!cam) cam = want;
        else {
            const k = 1 - Math.exp(-dt * 4);
            cam = {
                center: [cam.center[0] + (want.center[0] - cam.center[0]) * k, cam.center[1] + (want.center[1] - cam.center[1]) * k],
                bearing: blendAngle(cam.bearing, want.bearing, k),
                pitch: cam.pitch + (want.pitch - cam.pitch) * k,
                zoom: cam.zoom + (want.zoom - cam.zoom) * k,
                elevation: cam.elevation + (want.elevation - cam.elevation) * k
            };
        }
        map.jumpTo(cam);
    }

    function placeCar() {
        if (!car) return;
        const p = G().along(line(), s);
        const a = G().along(line(), s + 4);
        car.position.set(p.x, p.h + 0.3, -p.y);
        car.lookAt(new THREE.Vector3(a.x, a.h + 0.3, -a.y));
    }

    // 這裡的速限（車道導航外觀，路線服務有標的才有；0 表示不知道）。
    function limitAt(pos) {
        return look === "lane" && speedInfo && speedInfo.limitAt ? speedInfo.limitAt(pos) || 0 : 0;
    }

    function speedAt(pos) {
        // 知道速限就不超過速限（例如快速道路卡片開在市區的引道上）。
        const lim = limitAt(pos);
        const base = lim ? Math.min(data.fast ? 22 : 10, lim / 3.6) : data.fast ? 22 : 10;
        const d = Math.abs(pos - data.sTurn);
        return base * (d < 70 ? 0.5 + 0.5 * (d / 70) : 1) * rate;
    }

    function tick(time) {
        const dt = Math.min(0.1, lastTime ? (time - lastTime) / 1000 : 0);
        lastTime = time;
        if (data && playing) {
            if (hold > 0) {
                hold -= dt;
                if (hold <= 0) {
                    if (on.finished && on.finished()) {
                        playing = false;
                    } else {
                        s = s0;
                        cam = null;
                        snapLow();
                    }
                }
            } else {
                s = Math.min(s1, s + speedAt(s) * dt);
                if (s >= s1) hold = 1.4;
            }
        }
        if (data) {
            placeCar();
            if (carpet) carpet.material.map.offset.y = -time / 1000 * 0.9;
            const signing = fadeSign(dt);
            const fading = updateFade(dt) || signing;
            const lowWas = low;
            low += (lowTarget - low) * (1 - Math.exp(-dt * 2.5));
            if (Math.abs(lowTarget - low) < 0.005) low = lowTarget;
            if (playing || cam === null || (follow && low !== lowWas)) applyCamera(dt);
            spreadMarkers();
            if (playing || fading) map.triggerRepaint();
            // kmh：模擬車速（照實際開車的速度換算，不含播放倍速）；停著、開完在等時是 0。
            const kmh = playing && hold <= 0 ? Math.round(speedAt(s) / (rate || 1) * 3.6) : 0;
            if (on.frame) on.frame({ s, s0, s1, remaining: data.sTurn - s, playing, kmh, limit: limitAt(s), car: carScreen(), road: roadHere() });
        }
        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    // ---------- MapLibre 自訂圖層 ----------

    const layer = {
        id: "route-3d-roads",
        type: "custom",
        renderingMode: "3d",
        onAdd(m, gl) {
            renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
            renderer.autoClear = false;
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFShadowMap;
            renderer.shadowMap.autoUpdate = false;
            renderer.shadowMap.needsUpdate = true;
        },
        render(gl, args) {
            if (!data || !model) return;
            const main = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
            camera.projectionMatrix = main.multiply(model);
            camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
            // 鏡頭位置：透視投影把鏡頭送到 x＝y＝w＝0，所以是反矩陣第三欄（齊次座標）。
            const inv = camera.projectionMatrixInverse.elements;
            if (Math.abs(inv[11]) > 1e-12) eye = new THREE.Vector3(inv[8] / inv[11], inv[9] / inv[11], inv[10] / inv[11]);
            renderer.resetState();
            renderer.render(scene, camera);
        },
        onRemove() {
            clearWorld();
        }
    };

    readPalette();

    return {
        layer,
        // geoScene：geo.buildScene 的結果；extra：{ fast, sign }
        load(geoScene, extra) {
            clearWorld();
            readPalette();
            data = Object.assign({}, geoScene, { fast: Boolean(extra && extra.fast) });
            const origin = maplibregl.MercatorCoordinate.fromLngLat(data.proj.origin, 0);
            const k = origin.meterInMercatorCoordinateUnits();
            model = new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z)
                .scale(new THREE.Vector3(k, -k, k))
                .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
            extraInfo = extra || null;
            speedInfo = (extra && extra.speed) || null;
            buildAll();
            s0 = Math.max(0, data.sTurn - (data.fast ? 460 : 190));
            let settle = data.sTurn;
            for (let i = 1; i < data.path.length; i += 1) {
                const a = data.path[i - 1];
                const b = data.path[i];
                if (b.s > data.sTurn && Math.abs(b.h - a.h) / Math.max(0.1, b.s - a.s) > 0.01) settle = b.s;
            }
            s1 = Math.min(data.length, Math.max(data.sTurn + (data.fast ? 230 : 95), settle + 40));
            s = s0;
            hold = 0;
            cam = null;
            finished = false;
            map.triggerRepaint();
        },
        clear() {
            clearWorld();
            data = null;
            speedInfo = null;
            playing = false;
            map.triggerRepaint();
        },
        // 跟車起點的相機（飛過去用）。
        startPose() {
            if (!data) return null;
            const keep = s;
            s = s0;
            snapLow();
            const pose = chasePose();
            s = keep;
            return pose;
        },
        play() {
            if (!data) return;
            if (s >= s1) {
                s = s0;
                cam = null;
                snapLow();
            }
            hold = 0;
            playing = true;
        },
        pause() {
            playing = false;
        },
        toggle() {
            if (playing) this.pause();
            else this.play();
            return playing;
        },
        restart() {
            s = s0;
            hold = 0;
            cam = null;
            snapLow();
            map.triggerRepaint();
        },
        seek(fraction) {
            if (!data) return;
            s = s0 + (s1 - s0) * Math.max(0, Math.min(1, fraction));
            hold = 0;
            snapLow();
            if (follow) {
                cam = null;
                applyCamera(0);
            }
            map.triggerRepaint();
        },
        seekBefore(d) {
            if (!data) return;
            s = Math.max(s0, Math.min(s1, data.sTurn - d));
            cam = null;
            snapLow();
            if (follow) applyCamera(0);
            map.triggerRepaint();
        },
        // 快速鍵 , .：暫停並往前（正）或往回（負）開幾秒的距離（照當下的速度與倍速），一格一格看怎麼切車道。
        nudge(seconds) {
            if (!data) return;
            playing = false;
            s = Math.max(s0, Math.min(s1, s + speedAt(s) * seconds));
            hold = 0;
            snapLow();
            if (follow) {
                cam = null;
                applyCamera(0);
            }
            map.triggerRepaint();
        },
        setFollow(value) {
            follow = Boolean(value);
            cam = null;
            if (follow && data) applyCamera(0);
        },
        setSpeed(x) {
            rate = x;
        },
        refreshColors() {
            readPalette();
            map.triggerRepaint();
        },
        // 換外觀（一般／沉浸藍調／沉浸車道導航）：用新顏色重建，車子停在原處、播放不中斷。
        setLook(name) {
            const next = ["immersive", "lane"].includes(name) ? name : "standard";
            if (next === look) return;
            look = next;
            readPalette();
            rebuild();
        },
        // 速限與測速照相（app 等 Valhalla 回來才有，所以可以晚一點給）：{ limitAt(s), cameras: [{ s, limit, section }] }。
        setSpeedInfo(info) {
            speedInfo = info || null;
            if (look === "lane") rebuild();
        },
        get playing() {
            return playing;
        },
        get loaded() {
            return Boolean(data);
        },
        debug() {
            const c = map.getCenter();
            return {
                loaded: Boolean(data),
                look,
                carParts: car ? (car.children[0] && car.children[0].isGroup ? car.children[0].children.length : car.children.length) : 0,
                ground: groundInfo,
                lane: laneInfo,
                signOpacity: signState ? Math.round(signState.opacity * 100) / 100 : null,
                cameras: cameraCount,
                limit: data ? limitAt(s) : 0,
                s,
                s0,
                s1,
                sTurn: data ? data.sTurn : 0,
                playing,
                follow,
                finished,
                meshes: world.children.length,
                raised: raised.length,
                faded: raised.filter((e) => e.target < 1).length,
                fadedNames: raised.filter((e) => e.target < 1).map((e) => e.name),
                ghost: Boolean(ghost),
                low: Math.round(low * 100) / 100,
                under: underDeck(),
                eye: eye ? [Math.round(eye.x), Math.round(eye.y), Math.round(eye.z)] : null,
                markers: markers.map((m) => m.getElement().textContent),
                carY: car ? Math.round(car.position.y * 10) / 10 : null,
                carLngLat: car ? lngLatOf(car.position.x, -car.position.z) : null,
                camera: { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }
            };
        }
    };
}
