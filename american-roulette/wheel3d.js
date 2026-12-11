/*
 * 美式輪盤 3D：程式產生的輪盤模型、球的軌跡、開獎放大。
 * 開出的號碼由 app.js 先用加密亂數決定，這裡只負責「演」到那一格。
 *
 * 角度約定：從上往下看，局部角度 a 的位置是 (cos a, -sin a)（x, z），a 變大是逆時針；
 * rotor.rotation.y = θ 會讓局部角度 a 出現在世界角度 a + θ。
 * WHEEL_ORDER 第 i 格的中心在局部角度 π/2 - i·2π/38（0 在正上方，往順時針排）。
 */
import * as THREE from "./vendor/three.module.js";

const R = window.RouletteRules;
const TAU = Math.PI * 2;
const STEP = TAU / 38;
const BALL_R = 0.027;
const R_TRACK = 1.168;
const R_POCKET = 0.648;
const IDLE_SPEED = 0.32;
const SPIN_SPEED = 2.1;
const ROTOR_TAU = 5.5;

const pocketAngle = (index) => Math.PI / 2 - index * STEP;
const polar = (a, r, y) => new THREE.Vector3(Math.cos(a) * r, y, -Math.sin(a) * r);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// 球心在半徑 r 時，下面那個面的高度（碗、斜坡、號碼圈、號碼格）。
function surfaceY(r) {
    if (r >= 1.12) {
        return lerp(0.055, 0.085, clamp((r - 1.12) / 0.08, 0, 1));
    }
    if (r >= 0.92) {
        return lerp(-0.025, 0.055, (r - 0.92) / 0.2);
    }
    if (r >= 0.745) {
        return -0.03;
    }
    return -0.075;
}

function woodTexture(base, line, repeat) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 256);
    let seed = 7;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    for (let i = 0; i < 140; i += 1) {
        const y = rand() * 256;
        ctx.strokeStyle = line;
        ctx.globalAlpha = 0.08 + rand() * 0.22;
        ctx.lineWidth = 0.6 + rand() * 2.4;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 16) {
            const yy = y + Math.sin(x / (40 + rand() * 30) + i) * 3;
            if (x === 0) {
                ctx.moveTo(x, yy);
            } else {
                ctx.lineTo(x, yy);
            }
        }
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat, 1);
    texture.anisotropy = 4;
    return texture;
}

// 號碼圈＋號碼格的貼圖：平面 UV，貼圖半徑 TEX_R。
const TEX_R = 0.94;
function rotorTexture(maxAniso) {
    const size = 2048;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const s = size / 2 / TEX_R;
    const P = (a, r) => [size / 2 + Math.cos(a) * r * s, size / 2 - Math.sin(a) * r * s];
    const fills = { red: "#b0141b", black: "#141414", green: "#0d7a3e" };
    const sector = (a0, a1, r0, r1, fill) => {
        ctx.beginPath();
        const n = 12;
        for (let k = 0; k <= n; k += 1) {
            const [x, y] = P(lerp(a0, a1, k / n), r1);
            if (k === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        for (let k = n; k >= 0; k -= 1) {
            const [x, y] = P(lerp(a0, a1, k / n), r0);
            ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
    };
    R.WHEEL_ORDER.forEach((n, i) => {
        const a = pocketAngle(i);
        const fill = fills[R.color(n)];
        sector(a - STEP / 2, a + STEP / 2, 0.55, 0.75, fill);
        sector(a - STEP / 2, a + STEP / 2, 0.75, 0.93, fill);
        // 號碼格底部稍微暗一點，看起來有深度
        const [cx, cy] = P(a, 0.65);
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.09 * s);
        glow.addColorStop(0, "rgba(255,255,255,0.10)");
        glow.addColorStop(1, "rgba(0,0,0,0.25)");
        sector(a - STEP / 2, a + STEP / 2, 0.55, 0.75, glow);
        // 號碼
        const [tx, ty] = P(a, 0.85);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(Math.PI / 2 - a);
        ctx.fillStyle = "#f6efe0";
        ctx.font = `600 ${Math.round(0.068 * s)}px "Helvetica Neue", Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(R.label(n), 0, 0);
        ctx.restore();
    });
    // 號碼圈的金色分隔線與內外圈線
    ctx.strokeStyle = "#d9b45a";
    ctx.lineWidth = 0.004 * s;
    R.WHEEL_ORDER.forEach((n, i) => {
        const a = pocketAngle(i) + STEP / 2;
        const [x0, y0] = P(a, 0.75);
        const [x1, y1] = P(a, 0.93);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
    });
    [0.75, 0.925].forEach((r) => {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, r * s, 0, TAU);
        ctx.stroke();
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAniso;
    return texture;
}

function ringGeometry(inner, outer) {
    const geometry = new THREE.RingGeometry(inner, outer, 152, 2);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let k = 0; k < pos.count; k += 1) {
        uv.setXY(k, pos.getX(k) / (2 * TEX_R) + 0.5, pos.getY(k) / (2 * TEX_R) + 0.5);
    }
    geometry.rotateX(-Math.PI / 2);
    return geometry;
}

function lathe(points, material) {
    const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 160);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

// 簡單的室內反射環境（代替 RoomEnvironment）：暗房間＋幾片發光板。
function environment(renderer) {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: 0x1b1612, side: THREE.BackSide }));
    env.add(room);
    const panel = (w, h, color, x, y, z, rx, ry) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, 0);
        env.add(mesh);
    };
    panel(5, 1.2, 0xfff1d6, 0, 3.9, 0, Math.PI / 2, 0);
    panel(1.4, 3, 0xffe2b0, -5.9, 1.5, 1, 0, Math.PI / 2);
    panel(1.2, 2.4, 0x9fd0ff, 5.9, 1.2, -2, 0, -Math.PI / 2);
    panel(4, 0.6, 0xffffff, 0, 2.5, -5.9, 0, 0);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const texture = pmrem.fromScene(env, 0.035).texture;
    pmrem.dispose();
    return texture;
}

function shadowTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    // 影子在輪盤外緣外一點就完全淡掉，避免被方框切出一條邊
    const g = ctx.createRadialGradient(128, 128, 30, 128, 128, 104);
    g.addColorStop(0, "rgba(0,0,0,0.6)");
    g.addColorStop(0.7, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
}

export function createWheel(options) {
    const canvas = options.canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = false;

    const scene = new THREE.Scene();
    scene.environment = environment(renderer);
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);

    const key = new THREE.DirectionalLight(0xfff0d8, 2.4);
    key.position.set(1.6, 5, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -1.7;
    key.shadow.camera.right = 1.7;
    key.shadow.camera.top = 1.7;
    key.shadow.camera.bottom = -1.7;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 10;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.015;
    scene.add(key);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x1d2a1c, 0.35));

    const aniso = renderer.capabilities.getMaxAnisotropy();
    const darkWood = new THREE.MeshPhysicalMaterial({ map: woodTexture("#4a2412", "#1e0c05", 6), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18, side: THREE.DoubleSide });
    const trackWood = new THREE.MeshPhysicalMaterial({ map: woodTexture("#8a5a32", "#4b2a12", 10), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
    const apron = new THREE.MeshPhysicalMaterial({ map: woodTexture("#2b170c", "#120804", 12), roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8b062, metalness: 1, roughness: 0.22 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, metalness: 1, roughness: 0.16 });

    // 地上的影子
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.33;
    scene.add(ground);

    // 固定的碗：外框、球道、斜坡
    scene.add(lathe([[0.9, -0.32], [1.36, -0.32], [1.44, -0.22], [1.46, -0.02], [1.42, 0.11], [1.36, 0.155], [1.28, 0.155], [1.235, 0.125]], darkWood));
    scene.add(lathe([[1.235, 0.125], [1.205, 0.092], [1.17, 0.07], [1.12, 0.055]], trackWood));
    scene.add(lathe([[1.12, 0.055], [0.92, -0.025], [0.92, -0.2]], apron));
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(1.235, 0.008, 8, 160), brass);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.125;
    scene.add(rimRing);
    // 8 個菱形擋片
    for (let k = 0; k < 8; k += 1) {
        const a = (k / 8) * TAU + STEP / 2;
        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), brass);
        const tall = k % 2 === 0;
        diamond.scale.set(tall ? 0.016 : 0.04, 0.012, tall ? 0.04 : 0.016);
        diamond.position.copy(polar(a, 1.03, surfaceY(1.03) + 0.008));
        diamond.rotation.y = a;
        diamond.castShadow = true;
        scene.add(diamond);
    }

    // 轉盤（會轉的部分）
    const rotor = new THREE.Group();
    scene.add(rotor);
    const rotorMap = rotorTexture(aniso);
    const numbers = new THREE.Mesh(ringGeometry(0.75, 0.925), new THREE.MeshStandardMaterial({ map: rotorMap, roughness: 0.38, metalness: 0.05 }));
    numbers.position.y = -0.03;
    numbers.receiveShadow = true;
    rotor.add(numbers);
    const pockets = new THREE.Mesh(ringGeometry(0.55, 0.75), new THREE.MeshStandardMaterial({ map: rotorMap, roughness: 0.55 }));
    pockets.position.y = -0.075;
    pockets.receiveShadow = true;
    rotor.add(pockets);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.045, 152, 1, true), new THREE.MeshStandardMaterial({ color: 0x1a0d06, roughness: 0.5, side: THREE.DoubleSide }));
    wall.position.y = -0.0525;
    rotor.add(wall);
    [0.75, 0.925].forEach((r) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 8, 160), brass);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.028;
        ring.castShadow = true;
        rotor.add(ring);
    });
    // 號碼格之間的金屬隔板
    const frets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.19, 0.04, 0.007), chrome, 38);
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    for (let i = 0; i < 38; i += 1) {
        const a = pocketAngle(i) + STEP / 2;
        quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
        matrix.compose(polar(a, 0.65, -0.055), quat, new THREE.Vector3(1, 1, 1));
        frets.setMatrixAt(i, matrix);
    }
    frets.castShadow = true;
    rotor.add(frets);
    // 中央木錐與轉把
    rotor.add(lathe([[0.55, -0.075], [0.552, -0.035], [0.46, -0.005], [0.3, 0.05], [0.16, 0.085], [0.09, 0.095]], darkWood));
    rotor.add(lathe([[0.0, 0.088], [0.11, 0.09], [0.085, 0.115], [0.05, 0.15], [0.038, 0.2], [0.05, 0.235], [0.058, 0.25], [0.03, 0.285], [0.012, 0.31], [0.0, 0.312]], brass));
    for (let k = 0; k < 4; k += 1) {
        const a = (k / 4) * TAU + Math.PI / 4;
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.25, 16), brass);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(0.125, 0, 0);
        const holder = new THREE.Group();
        holder.add(arm);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 24, 16), brass);
        knob.position.set(0.255, 0, 0);
        holder.add(knob);
        holder.position.y = 0.205;
        holder.rotation.y = a;
        holder.traverse((m) => {
            m.castShadow = true;
        });
        rotor.add(holder);
    }

    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), new THREE.MeshPhysicalMaterial({ color: 0xfbfaf5, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }));
    ball.castShadow = true;
    ball.visible = false;
    scene.add(ball);

    // ── 時間與轉盤角度（解析式，方便讓球對準格子） ──
    let clock = 0;
    let speed = 1;
    const rotorState = { t0: 0, theta0: 0, w0: IDLE_SPEED };
    const rotorAngle = (t) => {
        const dt = t - rotorState.t0;
        return rotorState.theta0 + IDLE_SPEED * dt + (rotorState.w0 - IDLE_SPEED) * ROTOR_TAU * (1 - Math.exp(-dt / ROTOR_TAU));
    };
    const rotorSpeed = (t) => IDLE_SPEED + (rotorState.w0 - IDLE_SPEED) * Math.exp(-(t - rotorState.t0) / ROTOR_TAU);

    // 球：rest = 停在哪一格（局部角度），spin = 正在轉的這一把
    let rest = null;
    let spin = null;

    function ballAt(t) {
        if (spin) {
            const u = clamp((t - spin.t0) / spin.T, 0, 1);
            const base = spin.psiEnd + spin.D * Math.pow(1 - u, 3);
            let psi = base;
            let r = R_TRACK;
            let lift = 0;
            if (u >= spin.uDrop0) {
                const d = clamp((u - spin.uDrop0) / (spin.uDrop1 - spin.uDrop0), 0, 1);
                r = lerp(R_TRACK, R_POCKET, d * d * (1.6 - 0.6 * d));
                // 經過擋片那段小跳一下
                if (d > 0.25 && d < 0.55) {
                    lift += Math.sin(((d - 0.25) / 0.3) * Math.PI) * 0.035;
                }
            }
            if (u >= spin.uDrop1) {
                const s = (u - spin.uDrop1) / (1 - spin.uDrop1);
                psi += spin.bounce * Math.sin(Math.PI * 3 * s) * Math.pow(1 - s, 2);
                lift += Math.abs(Math.sin(Math.PI * 4 * s)) * 0.05 * Math.pow(1 - s, 1.6);
                r += Math.sin(Math.PI * 5 * s) * 0.025 * (1 - s);
            }
            return { psi, r, y: surfaceY(r) + BALL_R + lift, u };
        }
        if (rest !== null) {
            return { psi: rest, r: R_POCKET, y: surfaceY(R_POCKET) + BALL_R, u: 1 };
        }
        return null;
    }

    // ── 版面：畫在哪個方框、放大程度 ──
    let zoom = 0;
    let zoomTarget = 0;
    let focus = 0;
    let focusTarget = 0;
    const focusPoint = new THREE.Vector3();
    let instant = false;

    function currentRect() {
        const a = options.getRect();
        const b = options.getZoomRect();
        const z = ease(zoom);
        return { x: lerp(a.x, b.x, z), y: lerp(a.y, b.y, z), w: lerp(a.w, b.w, z), h: lerp(a.h, b.h, z) };
    }

    // 輪盤外緣與轉把頂端的取樣點：鏡頭距離用二分法找，讓這些點都落在畫面的限制範圍內。
    const fitPoints = [];
    for (let k = 0; k < 24; k += 1) {
        const a = (k / 24) * TAU;
        fitPoints.push(polar(a, 1.46, 0.0), polar(a, 1.44, -0.24));
    }
    fitPoints.push(new THREE.Vector3(0, 0.31, 0));
    const probe = new THREE.Vector3();

    function aim(target, elev, dist) {
        camera.position.set(target.x, target.y + Math.sin(elev) * dist, target.z + Math.cos(elev) * dist);
        camera.lookAt(target);
        camera.updateMatrixWorld();
    }

    function fitDistance(target, elev, limitX, limitY) {
        let lo = 1;
        let hi = 40;
        for (let step = 0; step < 18; step += 1) {
            const mid = (lo + hi) / 2;
            aim(target, elev, mid);
            const fits = fitPoints.every((p) => {
                probe.copy(p).project(camera);
                return Math.abs(probe.x) <= limitX && Math.abs(probe.y) <= limitY;
            });
            if (fits) {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        return hi;
    }

    function placeCamera(rect) {
        const aspect = rect.w / Math.max(1, rect.h);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        const z = ease(zoom);
        const elev = THREE.MathUtils.degToRad(lerp(50, 58, z));
        // 放大時把兩側（寬畫面）或上下（直畫面）留給開獎文字
        const wide = aspect > 1.2;
        const limitX = lerp(0.95, wide ? 0.54 : 0.95, z);
        const limitY = lerp(0.93, wide ? 0.95 : 0.5, z);
        const center = new THREE.Vector3(0, -0.04, 0);
        let dist = fitDistance(center, elev, limitX, limitY);
        const f = smooth(focus);
        // 寬畫面兩側有空間才往球推近一點；直畫面左右已貼齊，不推近
        const push = wide ? f : 0;
        const target = center.clone().lerp(focusPoint, 0.22 * push);
        dist *= 1 - 0.12 * push;
        aim(target, elev, dist);
    }

    let size = { w: 0, h: 0 };
    function resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (w !== size.w || h !== size.h) {
            size = { w, h };
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(w, h, false);
        }
    }

    let last = performance.now();
    let lastFret = null;
    function frame(now) {
        // 動畫用的 dt 有上限（切到背景再回來不會跳太多）；遊戲時間照實際經過的時間走，慢電腦也準時
        const real = Math.max(0, (now - last) / 1000);
        const dt = Math.min(0.25, real);
        last = now;
        clock += Math.min(real, 0.5) * speed;
        const k = instant ? 1 : 1 - Math.exp(-dt * 5.5);
        zoom += (zoomTarget - zoom) * k;
        if (Math.abs(zoomTarget - zoom) < 0.001) {
            zoom = zoomTarget;
        }
        focus += (focusTarget - focus) * (instant ? 1 : 1 - Math.exp(-dt * 2.6));

        const theta = rotorAngle(clock);
        rotor.rotation.y = theta;
        const b = ballAt(clock);
        if (b) {
            ball.visible = true;
            ball.position.copy(polar(b.psi + theta, b.r, b.y));
            focusPoint.copy(ball.position);
            if (spin) {
                if (b.u >= spin.uDrop1 - 0.02) {
                    const fret = Math.floor((Math.PI / 2 - b.psi) / STEP + 0.5 + 1000 * 38);
                    if (lastFret !== null && fret !== lastFret && options.onEvent) {
                        options.onEvent("tick");
                    }
                    lastFret = fret;
                }
                if (b.u >= 1) {
                    rest = spin.psiEnd;
                    const done = spin.resolve;
                    spin = null;
                    lastFret = null;
                    done();
                }
            }
        } else {
            ball.visible = false;
        }

        resize();
        const rect = currentRect();
        renderer.setScissorTest(false);
        renderer.clear();
        if (rect.w > 2 && rect.h > 2 && rect.y < size.h && rect.y + rect.h > 0) {
            placeCamera(rect);
            const y = size.h - rect.y - rect.h;
            renderer.setViewport(rect.x, y, rect.w, rect.h);
            renderer.setScissor(rect.x, y, rect.w, rect.h);
            renderer.setScissorTest(true);
            renderer.render(scene, camera);
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    function indexOfNumber(n) {
        return R.WHEEL_ORDER.indexOf(n);
    }

    return {
        // 讓球停在某號（開頁時顯示上一把結果用）
        rest(n) {
            const i = indexOfNumber(n);
            rest = i < 0 ? null : pocketAngle(i);
        },
        // 轉一把：result 是已決定的號碼；duration 秒（遊戲時間）
        spin(result, opts) {
            const i = indexOfNumber(result);
            const T = (opts && opts.duration) || 7;
            rest = null;
            rotorState.theta0 = rotorAngle(clock);
            rotorState.t0 = clock;
            rotorState.w0 = SPIN_SPEED;
            const ballSpeed = 9 + Math.random() * 2.5;
            const D = ((ballSpeed + SPIN_SPEED) * T) / 3;
            return new Promise((resolve) => {
                spin = {
                    t0: clock,
                    T,
                    D,
                    psiEnd: pocketAngle(i),
                    uDrop0: 0.5,
                    uDrop1: 0.76,
                    bounce: (Math.random() < 0.5 ? -1 : 1) * STEP * (0.9 + Math.random() * 0.8),
                    resolve
                };
            });
        },
        setZoom(on) {
            zoomTarget = on ? 1 : 0;
            if (!on) {
                focusTarget = 0;
            }
        },
        setFocus(on) {
            focusTarget = on ? 1 : 0;
        },
        setInstant(on) {
            instant = Boolean(on);
        },
        set speed(value) {
            speed = value;
        },
        get speed() {
            return speed;
        },
        // 驗收用：球現在在哪一格（照球的實際位置與轉盤角度算）
        ballNumber() {
            if (!ball.visible) {
                return null;
            }
            const world = Math.atan2(-ball.position.z, ball.position.x);
            const local = world - rotor.rotation.y;
            const index = ((Math.round((Math.PI / 2 - local) / STEP) % 38) + 38) % 38;
            return R.WHEEL_ORDER[index];
        },
        get zoom() {
            return zoom;
        },
        rotorSpeed: () => rotorSpeed(clock)
    };
}
