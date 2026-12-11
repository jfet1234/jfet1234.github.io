/*
 * 骰子遊戲 3D：用 Three.js（畫面）＋ cannon-es（物理）播 6 面骰的擲骰動畫。
 *
 * 點數照舊由遊戲（core.js 的亂數）先決定，這裡只負責「看起來」：
 * 1. 先用物理模擬把整段滾動算完並記錄每一格（骰子互撞、彈跳、停下）。
 * 2. 看每顆停下時哪一面朝上，把骰子外觀轉一個固定角度，讓朝上那面剛好是遊戲決定的點數
 *    （物理用的是正方體，外觀怎麼轉都不影響滾法）。
 * 3. 照記錄播放；落點和原本畫面上骰子圖的位置有誤差，把誤差攤在骰子還在動的那段時間補上，
 *    停下時剛好在骰子圖的位置、轉成同樣的歪斜角度。
 * 4. 停下後保持 3D：sync() 把牌桌上所有 6 面骰（含沒擲的）都畫成 3D，原本的骰子圖只藏圖不拿掉。
 *
 * 載入失敗或不支援 WebGL 時 window.Dice3D.ready 為 false，app.js 改用原本的動畫。
 */
import * as THREE_CORE from "./vendor/three.module.js";
import { RoundedBoxGeometry } from "./vendor/RoundedBoxGeometry.js";
import * as CANNON from "./vendor/cannon-es.js";

const THREE = { ...THREE_CORE, RoundedBoxGeometry };

const STEP = 1 / 120;
const MAX_STEPS = 120 * 3; // 最多 3 秒；沒完全停也照最後一格收尾
const SPEED = 1.3; // 播放比實際物理快一點，等待時間不要太長（驗收可用 Dice3D.speed 放慢）
const HOLD_MS = 150; // 停下後多看一下再換回骰子圖
const MAX_PASSES = 8;
const GOOD_MISS = 0.35; // 落點誤差小於 0.35 顆骰子就不再重算
const FOV = 18; // 視角窄一點，遠近大小差別小，骰子和原本的骰子圖一樣大
const REF_PX = 44; // 場景單位 1 等於幾像素
const TILT = THREE.MathUtils.degToRad(30); // 鏡頭從正上方往觀眾那邊斜 30°，看得到骰子正面
const GRAVITY = -42;
const THROW = 1.25; // 水平出手速度（相對於離落點的距離）；太大會撞牆亂彈

// BoxGeometry 六個面的順序：+x、-x、+y、-y、+z、-z；對面加起來是 7。
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => new THREE.Vector3(...n));
const FACE_VALUES = [3, 4, 1, 6, 2, 5];
const PIPS = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
    5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]]
};

// 正方體的 24 種轉法（用來把指定點數轉到朝上那面）。
const ROTATIONS = (() => {
    const list = [];
    const seen = new Set();
    for (let x = 0; x < 4; x += 1) {
        for (let y = 0; y < 4; y += 1) {
            for (let z = 0; z < 4; z += 1) {
                const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x * Math.PI / 2, y * Math.PI / 2, z * Math.PI / 2));
                const key = NORMALS.map((n) => n.clone().applyQuaternion(q).toArray().map((v) => Math.round(v)).join()).join("|");
                if (!seen.has(key)) {
                    seen.add(key);
                    list.push(q);
                }
            }
        }
    }
    return list;
})();

const random = (min, max) => min + Math.random() * (max - min);

function faceTexture(value) {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const bg = ctx.createRadialGradient(size * 0.4, size * 0.35, size * 0.1, size / 2, size / 2, size * 0.75);
    bg.addColorStop(0, "#fbf6ea");
    bg.addColorStop(1, "#e8dcc3");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    const red = value === 1 || value === 4;
    const radius = value === 1 ? size * 0.13 : size * 0.085;
    for (const [px, py] of PIPS[value]) {
        const x = px * size;
        const y = py * size;
        // 凹進去的點：外圈深、中間亮一點。
        const pip = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.3, radius * 0.1, x, y, radius);
        pip.addColorStop(0, red ? "#e2343f" : "#3a3633");
        pip.addColorStop(1, red ? "#9e1420" : "#111010");
        ctx.fillStyle = pip;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

function createStage() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = renderer.domElement;
    canvas.className = "dice3d";
    canvas.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);

    scene.add(new THREE.AmbientLight(0xfff3df, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0015;
    sun.shadow.radius = 4;
    scene.add(sun);
    scene.add(sun.target);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.38 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const geometry = new THREE.RoundedBoxGeometry(1, 1, 1, 4, 0.13);
    const materials = FACE_VALUES.map((value) => new THREE.MeshStandardMaterial({ map: faceTexture(value), roughness: 0.38, metalness: 0 }));
    // 吹牛骰沒中的骰子（.is-dim）半透明。
    const dimMaterials = materials.map((m) => Object.assign(m.clone(), { transparent: true, opacity: 0.45 }));
    return {
        renderer, canvas, scene, camera, sun, geometry, materials, dimMaterials,
        rollDice: [], staticDice: [], poses: new Map(), rolling: false, token: 0
    };
}

// 依牌桌大小擺好鏡頭：場景單位 1 ＝ REF_PX 像素（固定，不隨骰子大小變，靜止的骰子和擲骰時用同一個鏡頭）。
// 回傳 project(rect, y)：把畫面上某個元素的中心投到高度 y 的桌面上。
function setupView(stage, table) {
    const width = Math.max(1, table.clientWidth);
    const height = Math.max(1, table.clientHeight);
    const box = table.getBoundingClientRect();
    stage.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    stage.renderer.setSize(width, height, false);
    const camera = stage.camera;
    camera.aspect = width / height;
    const dist = (height / REF_PX / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.position.set(0, dist * Math.cos(TILT), dist * Math.sin(TILT));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const span = Math.max(width, height) / REF_PX;
    const sun = stage.sun;
    sun.position.set(-span * 0.25, span * 0.9, span * 0.35);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.1, far: span * 3 });
    sun.shadow.camera.updateProjectionMatrix();

    const ray = new THREE.Raycaster();
    const toPlane = (x, y, height0) => {
        ray.setFromCamera(new THREE.Vector2(x, y), camera);
        const hit = new THREE.Vector3();
        return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height0), hit) ? hit : new THREE.Vector3(0, height0, 0);
    };
    const project = (r, y) => toPlane(((r.left + r.width / 2 - box.left) / width) * 2 - 1, -(((r.top + r.height / 2 - box.top) / height) * 2 - 1), y);
    // 畫面四個角投到桌面，取裡面的長方形（場景單位）。
    const [bl, br, tl, tr] = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => toPlane(x, y, 0));
    const edges = { x0: Math.max(bl.x, tl.x), x1: Math.min(br.x, tr.x), z0: Math.max(tl.z, tr.z), z1: Math.min(bl.z, br.z) };
    return { project, edges, box };
}

// 骰子圖元素 → 3D 骰子的大小（場景單位）：骰子本體約占圖的 62%。
// 用元素本身的寬度（offsetWidth），不用 getBoundingClientRect：骰子圖有歪斜角度，旋轉後的外框會變大，
// 歪越多量起來越大，停下後換成靜止骰子時會忽大忽小。
const dieScale = (node) => Math.max(0.3, ((node.offsetWidth || node.getBoundingClientRect().width) * 0.62) / REF_PX);

// 用位置與點數認同一顆骰子（畫面重畫後元素會換新），讓剛擲完的骰子保持停下時的樣子。
function poseKey(rect, box, value) {
    return `${value}|${Math.round((rect.left + rect.width / 2 - box.left) / 6)}|${Math.round((rect.top + rect.height / 2 - box.top) / 6)}`;
}

function shownOnScreen(node) {
    const r = node.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) {
        return false;
    }
    return typeof node.checkVisibility === "function" ? node.checkVisibility({ visibilityProperty: true }) : true;
}

// 跑一次物理：回傳每一格的位置與轉向、最後停的地方、撞擊時間點。
function simulate(starts, bounds) {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0), allowSleep: true });
    const feltMat = new CANNON.Material("felt");
    const dieMat = new CANNON.Material("die");
    world.addContactMaterial(new CANNON.ContactMaterial(feltMat, dieMat, { friction: 0.3, restitution: 0.32 }));
    world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.12, restitution: 0.42 }));
    const ground = new CANNON.Body({ mass: 0, material: feltMat, shape: new CANNON.Plane() });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(ground);
    // 左、右、遠端三面牆；靠觀眾那側（畫面下方）是出手的地方，不擋。
    for (const [x, z, yaw] of [[bounds.x0, 0, Math.PI / 2], [bounds.x1, 0, -Math.PI / 2], [0, bounds.z0, 0]]) {
        const wall = new CANNON.Body({ mass: 0, material: feltMat, shape: new CANNON.Plane() });
        wall.quaternion.setFromEuler(0, yaw, 0);
        wall.position.set(x, 0, z);
        world.addBody(wall);
    }

    const impacts = [];
    let step = 0;
    const bodies = starts.map((s, i) => {
        const body = new CANNON.Body({
            mass: 1, material: dieMat, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)),
            linearDamping: 0.1, angularDamping: 0.12, sleepSpeedLimit: 0.25, sleepTimeLimit: 0.25
        });
        body.position.set(s.pos.x, s.pos.y, s.pos.z);
        body.quaternion.set(s.quat.x, s.quat.y, s.quat.z, s.quat.w);
        body.velocity.set(s.vel.x, s.vel.y, s.vel.z);
        body.angularVelocity.set(s.spin.x, s.spin.y, s.spin.z);
        let last = -99;
        body.addEventListener("collide", (event) => {
            const speed = Math.abs(event.contact.getImpactVelocityAlongNormal());
            if (speed > 1.5 && step - last > 5) {
                last = step;
                impacts.push({ step, strength: Math.min(1, speed / 14) });
            }
        });
        world.addBody(body);
        return body;
    });

    const frames = [];
    for (step = 0; step < MAX_STEPS; step += 1) {
        world.step(STEP);
        const row = new Float32Array(bodies.length * 7);
        bodies.forEach((b, i) => {
            row.set([b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], i * 7);
        });
        frames.push(row);
        if (step > 40 && bodies.every((b) => b.sleepState === CANNON.Body.SLEEPING)) {
            break;
        }
    }
    const finals = bodies.map((b) => new THREE.Vector3(b.position.x, b.position.y, b.position.z));
    return { frames, finals, impacts };
}

// 出手點要在左右牆與遠端牆內（可以在畫面下緣外面，像從觀眾手上丟出來）。
function inside(pos, bounds) {
    pos.x = Math.min(bounds.x1 - 0.2, Math.max(bounds.x0 + 0.2, pos.x));
    pos.z = Math.max(bounds.z0 + 0.2, pos.z);
    return pos;
}

// 從觀眾那側（畫面下方）丟向各自的落點；每顆大致走自己的直線，少一點互相亂撞。
function throwPlan(targets, bounds) {
    const side = random(-1, 1);
    return targets.map((t) => {
        const pos = inside(new THREE.Vector3(t.x + side * 1.2 + random(-0.4, 0.4), random(2.6, 4), t.z + random(5, 6.5)), bounds);
        const flight = new THREE.Vector3(t.x - pos.x, 0, t.z - pos.z);
        return {
            pos,
            quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(random(0, 6.3), random(0, 6.3), random(0, 6.3))),
            vel: new THREE.Vector3(flight.x * THROW, random(1, 3), flight.z * THROW),
            spin: new THREE.Vector3(random(-18, 18), random(-10, 10), random(-18, 18))
        };
    });
}

function upFace(quat) {
    let best = 0;
    let bestY = -2;
    NORMALS.forEach((n, i) => {
        const y = n.clone().applyQuaternion(quat).y;
        if (y > bestY) {
            bestY = y;
            best = i;
        }
    });
    return best;
}

// 找一個外觀轉法，讓「點數 value 的那面」落在物理骰子朝上的面 k。
function skinFor(value, k) {
    const from = NORMALS[FACE_VALUES.indexOf(value)];
    const options = ROTATIONS.filter((q) => from.clone().applyQuaternion(q).distanceTo(NORMALS[k]) < 1e-6);
    return options[Math.floor(Math.random() * options.length)];
}

// 停下後要轉多少（繞垂直軸）才會和骰子圖一樣歪：CSS 的 rotate 正值是順時針。
function yawFix(quat, tiltDeg) {
    let bestAngle = 0;
    let bestZ = -2;
    for (const n of NORMALS) {
        const w = n.clone().applyQuaternion(quat);
        if (Math.abs(w.y) < 0.5 && w.z > bestZ) {
            bestZ = w.z;
            bestAngle = Math.atan2(w.x, w.z);
        }
    }
    const want = -THREE.MathUtils.degToRad(tiltDeg || 0);
    let delta = want - bestAngle;
    const quarter = Math.PI / 2;
    delta = ((delta % quarter) + quarter * 1.5) % quarter - quarter / 2;
    return delta;
}

let stage = null;

function ensureStage() {
    if (!stage) {
        stage = createStage();
    }
    return stage;
}

function clear(s, list) {
    for (const die of s[list]) {
        s.scene.remove(die);
    }
    s[list] = [];
}

// 沒擲過的骰子：指定點數朝上、照骰子圖的角度歪。
function restingPose(value, tiltDeg) {
    const from = NORMALS[FACE_VALUES.indexOf(value)];
    const base = ROTATIONS.find((q) => from.clone().applyQuaternion(q).distanceTo(NORMALS[2]) < 1e-6);
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawFix(base, tiltDeg));
    return yaw.multiply(base);
}

function makeDie(s, dim) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(s.geometry, dim ? s.dimMaterials : s.materials);
    mesh.castShadow = !dim;
    group.add(mesh);
    s.scene.add(group);
    return group;
}

/**
 * 把牌桌上所有 6 面骰（不含正在擲的）畫成 3D，並藏起原本的骰子圖（只藏圖，保留和命中的框照樣顯示）。
 * 每次畫面重畫、擲完骰、視窗大小改變後呼叫。
 */
function sync(table) {
    const s = ensureStage();
    if (s.canvas.parentNode !== table) {
        table.appendChild(s.canvas);
    }
    const nodes = Array.from(table.querySelectorAll('.die[data-sides="6"]:not([data-roll])')).filter(shownOnScreen);
    clear(s, "staticDice");
    if (!s.rolling) {
        clear(s, "rollDice");
    }
    if (!nodes.length && !s.rolling) {
        s.canvas.classList.remove("on");
        s.poses.clear();
        return 0;
    }
    const view = setupView(s, table);
    const keep = new Map();
    for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        const value = Number(node.dataset.value) || 1;
        const k = dieScale(node);
        const key = poseKey(rect, view.box, value);
        const pose = s.poses.get(key) || restingPose(value, parseFloat(node.style.getPropertyValue("--tilt")) || 0);
        keep.set(key, pose);
        const group = makeDie(s, node.classList.contains("is-dim"));
        group.scale.setScalar(k);
        group.position.copy(view.project(rect, 0.5 * k));
        group.quaternion.copy(pose);
        s.staticDice.push(group);
        node.classList.add("is-3d-shown");
    }
    s.poses = keep;
    Dice3D.synced = s.staticDice.map((g) => ({ k: g.scale.x, x: g.position.x, z: g.position.z }));
    s.canvas.classList.add("on");
    s.renderer.render(s.scene, s.camera);
    return nodes.length;
}

/**
 * 播一次擲骰。nodes：要擲的骰子元素（.die[data-roll]，6 面骰）；table：放畫布的牌桌元素。
 * options.onImpact(strength)：骰子撞到桌面或彼此時呼叫（給音效用）。
 */
async function roll(nodes, table, options = {}) {
    const s = ensureStage();
    const visible = nodes.filter(shownOnScreen);
    if (!visible.length) {
        return;
    }
    const token = (s.token += 1);
    if (s.canvas.parentNode !== table) {
        table.appendChild(s.canvas);
    }
    const view = setupView(s, table);
    const rects = visible.map((node) => node.getBoundingClientRect());
    const values = visible.map((node) => Number(node.dataset.value) || 1);
    const tilts = visible.map((node) => parseFloat(node.style.getPropertyValue("--tilt")) || 0);
    // 物理用「骰子邊長＝1」計算，畫的時候再乘上骰子大小 k。
    const k = dieScale(visible.slice().sort((a, b) => a.offsetWidth - b.offsetWidth)[Math.floor(visible.length / 2)]);
    const targets = rects.map((r) => view.project(r, 0.5 * k).divideScalar(k));
    const m = 0.65;
    const bounds = { x0: view.edges.x0 / k + m, x1: view.edges.x1 / k - m, z0: view.edges.z0 / k + m, z1: view.edges.z1 / k - m };

    const simStart = performance.now();
    // 先丟一次，看落點差多少，把出手點往反方向移再丟；骰子互撞時落點會亂跳，所以多試幾次、留最準的一次。
    // 一次模擬約 10 毫秒。
    const missOf = (r) => Math.max(...r.finals.map((f, i) => Math.hypot(targets[i].x - f.x, targets[i].z - f.z)));
    let plan = throwPlan(targets, bounds);
    let result = simulate(plan, bounds);
    let best = { result, miss: missOf(result) };
    for (let pass = 0; pass < MAX_PASSES && best.miss > GOOD_MISS; pass += 1) {
        const from = pass % 3 === 2 ? throwPlan(targets, bounds) : plan; // 卡住時換一種丟法重來
        plan = from.map((p, i) => ({ ...p, pos: inside(p.pos.clone().add(new THREE.Vector3(targets[i].x - result.finals[i].x, 0, targets[i].z - result.finals[i].z)), bounds) }));
        result = simulate(plan, bounds);
        const miss = missOf(result);
        if (miss < best.miss) {
            best = { result, miss };
        }
    }
    result = best.result;
    const simMs = Math.round(performance.now() - simStart);

    // 剩下的落點誤差與歪斜角度，平均攤在每顆骰子「還在動」的整段時間裡補上：
    // 丟出去時幾乎不修、越接近停下修越多，停下的那一刻剛好在骰子圖的位置。在空中修看不出來，不會有停下後再滑過去的感覺。
    const frames = result.frames;
    const steps = frames.length;
    const last = frames[steps - 1];
    clear(s, "rollDice");
    s.rolling = true;
    const finish = visible.map((node, i) => {
        const o = i * 7;
        const q = new THREE.Quaternion(last[o + 3], last[o + 4], last[o + 5], last[o + 6]);
        let settle = 30;
        for (let f = steps - 1; f > 0; f -= 1) {
            const a = frames[f];
            const b = frames[f - 1];
            if (Math.abs(a[o] - b[o]) + Math.abs(a[o + 2] - b[o + 2]) + Math.abs(a[o + 1] - b[o + 1]) > 0.002) {
                settle = Math.max(30, f);
                break;
            }
        }
        const group = makeDie(s, false);
        group.scale.setScalar(k);
        group.children[0].quaternion.copy(skinFor(values[i], upFace(q)));
        s.rollDice.push(group);
        return {
            group,
            settle,
            offset: new THREE.Vector3(targets[i].x - last[o], 0, targets[i].z - last[o + 2]),
            yaw: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawFix(q, tilts[i]))
        };
    });
    const identity = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const place = (index) => {
        const row = frames[Math.min(index, steps - 1)];
        finish.forEach((d, i) => {
            const o = i * 7;
            const t = Math.min(1, index / d.settle);
            const w = t * t * (3 - 2 * t);
            d.group.position.set((row[o] + d.offset.x * w) * k, row[o + 1] * k, (row[o + 2] + d.offset.z * w) * k);
            d.group.quaternion.set(row[o + 3], row[o + 4], row[o + 5], row[o + 6]);
            turn.slerpQuaternions(identity, d.yaw, w);
            d.group.quaternion.premultiply(turn);
        });
    };
    place(0);
    s.canvas.classList.add("on");

    const impacts = result.impacts.slice().sort((a, b) => a.step - b.step);
    let nextImpact = 0;
    await new Promise((resolve) => {
        const start = performance.now();
        const tick = (now) => {
            if (token !== s.token) {
                resolve();
                return;
            }
            const elapsed = Math.max(0, now - start) / 1000; // rAF 的時間戳可能比 start 早一點
            const speed = Dice3D.speed || SPEED;
            const index = Math.floor(elapsed * 120 * speed);
            place(index);
            while (nextImpact < impacts.length && impacts[nextImpact].step <= index) {
                if (options.onImpact) {
                    options.onImpact(impacts[nextImpact].strength);
                }
                nextImpact += 1;
            }
            s.renderer.render(s.scene, s.camera);
            if (index >= steps && (elapsed - steps / 120 / speed) * 1000 >= HOLD_MS) {
                resolve();
                return;
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
    if (token === s.token) {
        s.rolling = false;
    }

    // 記住每顆停下的樣子：接著 sync() 會用同樣的姿勢畫成靜止的 3D 骰子，看不出換手。
    const round = (v) => Math.round(v * 100) / 100;
    const shown = [];
    const off = [];
    finish.forEach((d, i) => {
        const world = d.group.quaternion.clone().multiply(d.group.children[0].quaternion);
        s.poses.set(poseKey(rects[i], view.box, values[i]), world);
        shown.push(FACE_VALUES[upFace(world)]);
        off.push(round(Math.hypot(d.group.position.x / k - targets[i].x, d.group.position.z / k - targets[i].z)));
    });
    // 給驗收用：每顆最後朝上的點數、最後位置和骰子圖中心的距離（以骰子邊長為單位）、修正前的落點誤差。
    Dice3D.last = {
        count: visible.length, values, shown, steps, impacts: impacts.length, simMs, miss: round(best.miss), off,
        landed: finish.map((d) => ({ k: d.group.scale.x, x: d.group.position.x, z: d.group.position.z }))
    };
}

function webglOk() {
    try {
        const canvas = document.createElement("canvas");
        return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
    } catch {
        return false;
    }
}

const Dice3D = { ready: webglOk(), roll, sync, last: null, speed: 0 };
window.Dice3D = Dice3D;
