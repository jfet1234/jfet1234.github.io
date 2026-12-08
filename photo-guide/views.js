/*
 * 觀景窗示意圖：每個情境一張 SVG（viewBox 360×480），依目前的相機設定畫出差別，
 * 讓使用者看懂每一步的效果（例如曝光壓低後月亮看得到坑洞、光圈縮小後出現星芒）。
 * 這是示意插畫，顏色是畫面內容本身（夜空、燈光），不是介面顏色，所以直接寫在這裡。
 */
(function (root) {
    "use strict";

    const W = 360;
    const H = 480;

    // 固定的亂數，讓每次畫出來的星星位置一樣。
    function rand(seed) {
        let s = seed;
        return () => {
            s = (s * 16807) % 2147483647;
            return s / 2147483647;
        };
    }

    function stars(count, seed, maxY, bright) {
        const r = rand(seed);
        let out = "";
        for (let i = 0; i < count; i += 1) {
            const x = r() * W;
            const y = r() * maxY;
            const size = r() * 1.3 + 0.3;
            out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" fill="#fff" opacity="${(0.35 + r() * 0.65 * bright).toFixed(2)}"/>`;
        }
        return out;
    }

    function zoomScale(v) {
        return { z05: 0.55, z1: 1, z2: 1.6, z4: 2.4, z8: 3.4 }[v.zoom] || 1;
    }

    function burst(x, y, ray, width, color) {
        let out = "";
        for (let k = 0; k < 6; k += 1) {
            const a = (k * Math.PI) / 6;
            const dx = Math.cos(a) * ray;
            const dy = Math.sin(a) * ray;
            out += `<line x1="${(x - dx).toFixed(1)}" y1="${(y - dy).toFixed(1)}" x2="${(x + dx).toFixed(1)}" y2="${(y + dy).toFixed(1)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
        }
        return out;
    }

    const ridge = (y, fill) => `<path d="M0 ${y} L40 ${y - 20} L70 ${y - 5} L110 ${y - 30} L150 ${y - 2} L200 ${y - 15} L240 ${y} L290 ${y - 25} L330 ${y - 5} L360 ${y - 15} V${H} H0z" fill="${fill}"/>`;

    const VIEWS = {
        moon(v) {
            const r = Math.min(30 * zoomScale(v), 105);
            const cx = 180;
            const cy = 190;
            const blown = v.exp > -1.5;
            const shake = v.night !== "off" ? 3 : 0;
            let craters = "";
            if (!blown) {
                craters = [[-0.3, -0.25, 0.18, 0.55], [0.25, 0.1, 0.26, 0.45], [-0.1, 0.45, 0.12, 0.6], [0.45, -0.4, 0.08, 0.6], [-0.45, 0.15, 0.1, 0.5]]
                    .map(([dx, dy, s, o]) => `<circle cx="${cx + r * dx}" cy="${cy + r * dy}" r="${r * s}" fill="#8f8a7d" opacity="${o}"/>`).join("");
            }
            return `<defs>
                <radialGradient id="pg-glow"><stop offset="0" stop-color="#fff" stop-opacity="${blown ? 0.9 : 0.12}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                <radialGradient id="pg-moon" cx="40%" cy="40%"><stop offset="0" stop-color="${blown ? "#fff" : "#ece6d6"}"/><stop offset="1" stop-color="${blown ? "#fff" : "#a6a092"}"/></radialGradient>
                <filter id="pg-blur"><feGaussianBlur stdDeviation="${shake}"/></filter></defs>
                <rect width="${W}" height="${H}" fill="${blown ? "#0d1424" : "#02040a"}"/>
                <g filter="url(#pg-blur)"><circle cx="${cx}" cy="${cy}" r="${r * (blown ? 2.6 : 1.4)}" fill="url(#pg-glow)"/>
                <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#pg-moon)"/>${craters}</g>
                ${ridge(440, "#000")}`;
        },

        stars(v) {
            const ready = v.night === "max";
            const sharp = v.focusPos >= 14;
            const n = ready ? 260 : v.ap === "1.48" ? 90 : 50;
            const blur = sharp ? 0 : 1.2;
            return `<defs><linearGradient id="pg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03050d"/><stop offset="1" stop-color="${ready ? "#14203d" : "#070a14"}"/></linearGradient>
                <filter id="pg-sb"><feGaussianBlur stdDeviation="${blur}"/></filter>
                <filter id="pg-mw"><feGaussianBlur stdDeviation="22"/></filter></defs>
                <rect width="${W}" height="${H}" fill="url(#pg-sky)"/>
                ${ready ? `<path d="M40 470 C120 300 200 200 330 -10" stroke="#c9b7e8" stroke-width="80" opacity=".28" fill="none" filter="url(#pg-mw)"/>
                <path d="M60 470 C140 300 210 210 320 0" stroke="#f3dfc0" stroke-width="30" opacity=".22" fill="none" filter="url(#pg-mw)"/>` : ""}
                <g filter="url(#pg-sb)">${stars(n, 7, 400, ready ? 1 : 0.5)}</g>
                ${ridge(430, "#020305")}`;
        },

        starburst(v) {
            const ap = parseFloat(v.ap);
            const ray = ap >= 4 ? 40 : ap >= 2.8 ? 18 : 0;
            const blob = v.exp < 0 ? 5 : 11;
            const lights = [[70, 170], [140, 160], [220, 175], [300, 162], [110, 215], [260, 210]];
            let out = `<rect width="${W}" height="${H}" fill="#0b1222"/><rect y="230" width="${W}" height="${H - 230}" fill="#06080c"/>`;
            out += `<path d="M0 230 H${W}" stroke="#1a2030"/>`;
            lights.forEach(([x, y]) => {
                out += `<line x1="${x}" y1="${y}" x2="${x}" y2="232" stroke="#2a2f3a" stroke-width="3"/>`;
            });
            lights.forEach(([x, y]) => {
                out += `<circle cx="${x}" cy="${y}" r="${blob * 2.4}" fill="#ffcf7a" opacity="${v.exp < 0 ? 0.12 : 0.3}"/>`;
                if (ray) {
                    out += burst(x, y, ray, 1.3, "#fff3d0");
                }
                out += `<circle cx="${x}" cy="${y}" r="${blob}" fill="#fff8e6"/>`;
            });
            return out;
        },

        fireworks(v) {
            const blown = v.exp > -0.5;
            const shells = [[120, 140, "#ff5d73"], [240, 110, "#ffd34d"], [190, 220, "#6fd3ff"]];
            let out = `<rect width="${W}" height="${H}" fill="#05060c"/>`;
            shells.forEach(([x, y, c], i) => {
                const n = 18;
                for (let k = 0; k < n; k += 1) {
                    const a = (k / n) * Math.PI * 2;
                    const len = v.live === "on" ? 70 : 52;
                    const x2 = x + Math.cos(a) * len;
                    const y2 = y + Math.sin(a) * len + (v.live === "on" ? 8 : 0);
                    out += `<line x1="${(x + Math.cos(a) * 10).toFixed(1)}" y1="${(y + Math.sin(a) * 10).toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${blown ? "#fff" : c}" stroke-width="${blown ? 3 : 1.8}" stroke-linecap="round" opacity="${blown ? 0.95 : 0.9}"/>`;
                }
                out += `<circle cx="${x}" cy="${y}" r="${blown ? 26 : 8}" fill="${blown ? "#fff" : c}" opacity="${blown ? 0.7 : 0.6}"/>`;
                if (i === 0 && v.night !== "off") {
                    out = out.replace(/stroke-width="[\d.]+"/g, 'stroke-width="5"');
                }
            });
            return out + ridge(450, "#000") + `<path d="M150 450 v-60 h20 v60z M200 450 v-40 h14 v40z" fill="#000"/>`;
        },

        trails(v) {
            const slow = v.sp === "最慢";
            const bright = v.exp > -0.5 && slow;
            let out = `<rect width="${W}" height="${H}" fill="${bright ? "#3a4a6e" : "#1b2440"}"/>`;
            out += `<path d="M0 230 L360 230 L360 480 L0 480Z" fill="#14161c"/><path d="M60 480 L170 230 L190 230 L300 480Z" fill="#22252d"/>`;
            out += `<path d="M180 240 V480" stroke="#e8e2c8" stroke-width="2" stroke-dasharray="10 12"/>`;
            out += `<rect x="20" y="110" width="40" height="120" fill="#0d1020"/><rect x="290" y="80" width="50" height="150" fill="#0d1020"/>`;
            if (slow) {
                for (let i = 0; i < 4; i += 1) {
                    out += `<path d="M${168 - i * 4} 235 L${70 + i * 18} 480" stroke="#fff2c0" stroke-width="${2.5 - i * 0.3}" opacity=".9"/>`;
                    out += `<path d="M${192 + i * 4} 235 L${290 - i * 18} 480" stroke="#ff4b3e" stroke-width="${2.5 - i * 0.3}" opacity=".9"/>`;
                }
            } else {
                out += `<g fill="#fff2c0"><circle cx="140" cy="330" r="4"/><circle cx="152" cy="330" r="4"/></g><g fill="#ff4b3e"><circle cx="220" cy="300" r="3.5"/><circle cx="230" cy="300" r="3.5"/></g>`;
            }
            return out;
        },

        city(v) {
            const night = v.night !== "off";
            const blown = v.exp > -0.5;
            const r = rand(3);
            let out = `<defs><linearGradient id="pg-dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2c5a"/><stop offset="1" stop-color="${night ? "#4a5f9a" : "#26345e"}"/></linearGradient></defs>`;
            out += `<rect width="${W}" height="${H}" fill="url(#pg-dusk)"/>`;
            const blocks = [[0, 250, 60], [55, 200, 50], [100, 150, 45], [150, 230, 70], [215, 120, 40], [250, 210, 55], [300, 180, 60]];
            blocks.forEach(([x, y, w]) => {
                out += `<rect x="${x}" y="${y}" width="${w}" height="${H - y}" fill="#0b0f1e"/>`;
                for (let yy = y + 10; yy < H - 20; yy += 16) {
                    for (let xx = x + 6; xx < x + w - 6; xx += 10) {
                        if (r() > 0.45) {
                            out += `<rect x="${xx}" y="${yy}" width="5" height="7" fill="${blown ? "#fffbe8" : "#ffcf70"}" opacity="${blown ? 1 : 0.85}"/>`;
                        }
                    }
                }
            });
            if (blown) {
                out += `<rect width="${W}" height="${H}" fill="#fff4d0" opacity=".12"/>`;
            }
            return out;
        },

        sunset(v) {
            const s = zoomScale(v);
            const r = Math.min(16 * s, 60);
            const deep = v.exp <= -0.5;
            return `<defs><linearGradient id="pg-sun" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="${deep ? "#3b2a6b" : "#c9b8c8"}"/><stop offset=".55" stop-color="${deep ? "#ff6a3d" : "#ffd9b8"}"/><stop offset="1" stop-color="${deep ? "#ffb347" : "#fff1dd"}"/></linearGradient>
                <radialGradient id="pg-sg"><stop offset="0" stop-color="#fff6d8"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient></defs>
                <rect width="${W}" height="${H}" fill="url(#pg-sun)"/>
                <circle cx="180" cy="300" r="${r * (deep ? 1.8 : 3.2)}" fill="url(#pg-sg)" opacity="${deep ? 0.6 : 0.95}"/>
                <circle cx="180" cy="300" r="${r}" fill="${deep ? "#ffe2a0" : "#fffdf5"}"/>
                <rect y="330" width="${W}" height="${H - 330}" fill="${deep ? "#1a0f1c" : "#6d5a5a"}"/>
                <g fill="${deep ? "#0a0508" : "#4a3c3c"}"><circle cx="100" cy="300" r="10"/><rect x="92" y="308" width="16" height="30" rx="6"/></g>`;
        },

        water(v) {
            const slow = v.sp === "最慢";
            const bright = v.exp > -0.5;
            let out = `<rect width="${W}" height="${H}" fill="#24382c"/>`;
            out += `<path d="M0 0 H120 L100 480 H0z" fill="#3b3f3a"/><path d="M360 0 H240 L260 480 H360z" fill="#3b3f3a"/>`;
            if (slow) {
                out += `<defs><linearGradient id="pg-silk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef6fa"/><stop offset="1" stop-color="#cfe2ea"/></linearGradient><filter id="pg-wb"><feGaussianBlur stdDeviation="5"/></filter></defs>`;
                out += `<path d="M120 0 H240 L262 360 Q180 380 98 360z" fill="url(#pg-silk)" opacity="${bright ? 1 : 0.85}" filter="url(#pg-wb)"/>`;
                out += `<ellipse cx="180" cy="400" rx="140" ry="40" fill="#dceaf0" opacity=".8" filter="url(#pg-wb)"/>`;
            } else {
                out += `<path d="M120 0 H240 L262 360 Q180 380 98 360z" fill="#6f8f9c"/>`;
                const r = rand(11);
                for (let i = 0; i < 90; i += 1) {
                    out += `<circle cx="${(110 + r() * 150).toFixed(1)}" cy="${(r() * 400).toFixed(1)}" r="${(r() * 2 + 0.6).toFixed(1)}" fill="#fff"/>`;
                }
            }
            return out + `<ellipse cx="70" cy="440" rx="60" ry="22" fill="#2b2b28"/><ellipse cx="300" cy="450" rx="50" ry="18" fill="#2b2b28"/>`;
        },

        concert(v) {
            const s = zoomScale(v);
            const frozen = v.sp === "1/250";
            const blown = v.exp > -0.5;
            const h = 60 * s;
            let out = `<rect width="${W}" height="${H}" fill="#0b0716"/>`;
            [[60, "#7a3cff"], [180, "#ff3cac"], [300, "#3cd2ff"]].forEach(([x, c]) => {
                out += `<path d="M${x} 0 L${x - 70} 480 L${x + 70} 480Z" fill="${c}" opacity=".18"/>`;
            });
            out += `<rect y="${330 - h * 0.1}" width="${W}" height="200" fill="#120d1f"/>`;
            const blur = frozen ? 0 : 4;
            out += `<defs><filter id="pg-cb"><feGaussianBlur stdDeviation="${blur} 0"/></filter></defs>`;
            out += `<g filter="url(#pg-cb)"><circle cx="180" cy="${330 - h * 1.6}" r="${h * 0.28}" fill="${blown ? "#fffaf2" : "#e8b896"}"/>`;
            out += `<path d="M${180 - h * 0.4} 330 Q180 ${330 - h * 1.5} ${180 + h * 0.4} 330z" fill="${blown ? "#fff" : "#2a2240"}"/></g>`;
            return out + `<g fill="#000">${[30, 90, 150, 210, 270, 330].map((x) => `<circle cx="${x}" cy="455" r="26"/>`).join("")}</g>`;
        },

        backlight(v) {
            const lift = v.exp >= 0.5;
            const flash = v.flash === "on";
            const face = flash ? "#e9b896" : lift ? "#b98a6c" : "#2a1f1c";
            return `<defs><radialGradient id="pg-bl" cx="70%" cy="20%"><stop offset="0" stop-color="#fffef4"/><stop offset=".5" stop-color="${lift ? "#fff6dc" : "#ffe8b0"}"/><stop offset="1" stop-color="${lift ? "#f4e2c0" : "#c7a46b"}"/></radialGradient></defs>
                <rect width="${W}" height="${H}" fill="url(#pg-bl)"/>
                <circle cx="252" cy="96" r="40" fill="#fff" opacity=".95"/>
                <path d="M90 480 Q180 300 270 480z" fill="${flash ? "#3d5a80" : lift ? "#33415a" : "#151a24"}"/>
                <ellipse cx="180" cy="200" rx="52" ry="64" fill="${face}"/>
                <path d="M128 190 Q130 120 180 118 Q232 120 232 190 Q220 150 180 150 Q140 150 128 190z" fill="#1a1210"/>`;
        },

        food(v) {
            const open = v.ap === "1.48";
            const warm = v.exp > 0;
            return `<defs><filter id="pg-fb"><feGaussianBlur stdDeviation="${open ? 6 : 0}"/></filter></defs>
                <rect width="${W}" height="${H}" fill="${warm ? "#d9c3a5" : "#bfa98c"}"/>
                <g filter="url(#pg-fb)"><circle cx="60" cy="80" r="40" fill="#efe6d6"/><rect x="270" y="40" width="40" height="80" rx="8" fill="#9db4c0"/><circle cx="320" cy="400" r="30" fill="#efe6d6"/></g>
                <ellipse cx="180" cy="280" rx="130" ry="95" fill="#fafaf6"/>
                <ellipse cx="180" cy="275" rx="95" ry="65" fill="${warm ? "#e09040" : "#c47a30"}"/>
                <circle cx="150" cy="260" r="16" fill="#5c9c3c"/><circle cx="200" cy="290" r="14" fill="#c63c2c"/><circle cx="210" cy="250" r="10" fill="#f2d06b"/>`;
        },

        pet(v) {
            const frozen = v.sp === "1/500";
            return `<defs><filter id="pg-pb"><feGaussianBlur stdDeviation="${frozen ? 0 : 5} 0"/></filter></defs>
                <rect width="${W}" height="${H}" fill="#cfe0c4"/><rect y="320" width="${W}" height="160" fill="#8fbf6a"/>
                <g filter="url(#pg-pb)">
                <ellipse cx="190" cy="300" rx="90" ry="60" fill="#d99a52"/>
                <circle cx="160" cy="210" r="58" fill="#e0a65e"/>
                <path d="M112 175 L118 120 L150 160z M208 175 L202 120 L170 160z" fill="#c48440"/>
                <circle cx="140" cy="205" r="7" fill="#1a1410"/><circle cx="180" cy="205" r="7" fill="#1a1410"/>
                <ellipse cx="160" cy="230" rx="9" ry="6" fill="#3a2418"/></g>`;
        },

        macro(v) {
            const sharp = v.box || v.af === "MF";
            return `<defs><filter id="pg-mb"><feGaussianBlur stdDeviation="${sharp ? 0 : 3}"/></filter><filter id="pg-bg"><feGaussianBlur stdDeviation="14"/></filter></defs>
                <rect width="${W}" height="${H}" fill="#2f5a2a"/>
                <g filter="url(#pg-bg)"><circle cx="60" cy="80" r="60" fill="#7cb85a"/><circle cx="320" cy="420" r="70" fill="#e6c34a" opacity=".6"/></g>
                <g filter="url(#pg-mb)">${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cx="180" cy="${216 - 85}" rx="38" ry="80" fill="#f2a3c0" transform="rotate(${a} 180 216)"/>`).join("")}
                <circle cx="180" cy="216" r="40" fill="#f6c84a"/>
                ${Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return `<circle cx="${(180 + Math.cos(a) * 26).toFixed(1)}" cy="${(216 + Math.sin(a) * 26).toFixed(1)}" r="3" fill="#c98a1c"/>`; }).join("")}</g>`;
        },

        snow(v) {
            const lift = v.exp >= 0.5;
            const snow = lift ? "#f7f9fb" : "#a9b1ba";
            return `<rect width="${W}" height="${H}" fill="${lift ? "#9fc4ec" : "#7d9bbd"}"/>
                <path d="M0 260 L80 140 L140 220 L200 110 L280 230 L360 160 V480 H0z" fill="${lift ? "#e9eef4" : "#8c96a2"}"/>
                <path d="M0 330 Q180 290 360 330 V480 H0z" fill="${snow}"/>
                <g fill="#2f4a3a"><path d="M70 340 L90 270 L110 340z"/><path d="M260 350 L285 260 L310 350z"/></g>
                <g fill="${snow}"><path d="M78 300 L90 270 L102 300z"/><path d="M270 300 L285 260 L300 300z"/></g>`;
        },

        aurora(v) {
            const ready = v.night === "max";
            const sharp = v.focusPos >= 14;
            return `<defs><filter id="pg-ab"><feGaussianBlur stdDeviation="${ready ? 10 : 16}"/></filter><filter id="pg-as"><feGaussianBlur stdDeviation="${sharp ? 0 : 1.2}"/></filter></defs>
                <rect width="${W}" height="${H}" fill="#040812"/>
                <g filter="url(#pg-as)">${stars(ready ? 120 : 40, 13, 380, ready ? 1 : 0.4)}</g>
                <g filter="url(#pg-ab)" opacity="${ready ? 0.9 : v.ap === "1.48" ? 0.45 : 0.25}">
                <path d="M-20 260 C60 120 140 220 200 120 S320 80 380 160" stroke="#3dff9a" stroke-width="44" fill="none"/>
                <path d="M-20 300 C80 200 160 260 230 180 S330 150 380 200" stroke="#7c5cff" stroke-width="24" fill="none" opacity=".6"/></g>
                ${ridge(420, "#010204")}
                <path d="M0 440 H${W} V480 H0z" fill="#dfe7ef" opacity="${ready ? 0.35 : 0.12}"/>`;
        }
    };

    function render(sceneId, v) {
        const fn = VIEWS[sceneId];
        return fn ? fn(v) : `<rect width="${W}" height="${H}" fill="#111"/>`;
    }

    const api = { render, ids: Object.keys(VIEWS) };
    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    } else {
        root.PhotoGuideViews = api;
    }
})(typeof window !== "undefined" ? window : globalThis);
