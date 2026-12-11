/*
 * 大家來找碴：主畫面與手機共用的畫圖小工具（兩張圖、圈圈、名字標籤、紅叉、提示圈、點擊座標換算）。
 * 顏色都用 --hub-spot-* 變數（寫在 style 屬性裡），所以主畫面與手機頁不用另外寫圈圈的 CSS；
 * 淡出用 Web Animations（element.animate）。
 */
(function (root) {
    "use strict";

    const NS = "http://www.w3.org/2000/svg";
    const TONES = {
        red: "var(--hub-spot-red)",
        blue: "var(--hub-spot-blue)",
        solo: "var(--hub-spot-solo)",
        answer: "var(--hub-spot-answer)"
    };
    const IMAGE_PATH = /^assets\/[A-Za-z0-9_\-/]+\.(jpe?g|png|webp)$/;

    function svg(tag, attrs, style) {
        const node = document.createElementNS(NS, tag);
        Object.entries(attrs || {}).forEach(([key, value]) => node.setAttribute(key, String(value)));
        if (style) {
            node.setAttribute("style", style);
        }
        return node;
    }

    // 圖片路徑只收 assets/ 底下的 jpg／png／webp（題庫清單或手機收到的資料都先檢查）。
    function safeImage(path) {
        return typeof path === "string" && IMAGE_PATH.test(path) && !path.includes("..");
    }

    // 建一張圖：art 是圖片或程式產生的 SVG，上面疊一層同座標系統的 overlay（畫圈圈用）。
    // art：{ kind: "image", src } 或 { kind: "scene", svg: sceneToSvg 的字串 }。
    function build(box, art, width, height, label) {
        box.replaceChildren();
        box.style.setProperty("--spot-ratio", `${width} / ${height}`);
        const holder = document.createElement("div");
        holder.className = "pic-art";
        if (art.kind === "image") {
            const img = document.createElement("img");
            img.src = art.src;
            img.alt = label;
            img.draggable = false;
            holder.append(img);
        } else {
            // sceneToSvg 的輸出只含數字與檢查過的色碼，可以直接放進頁面。
            holder.innerHTML = art.svg;
            const pic = holder.firstElementChild;
            if (pic) {
                pic.setAttribute("role", "img");
                pic.setAttribute("aria-label", label);
                pic.setAttribute("preserveAspectRatio", "xMidYMid meet");
            }
        }
        const overlay = svg("svg", { class: "pic-marks", viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" });
        overlay.dataset.width = width;
        overlay.append(svg("g", { class: "g-hint" }), svg("g", { class: "g-found" }), svg("g", { class: "g-fx" }));
        box.append(holder, overlay);
        return overlay;
    }

    // 標籤寬度估算（中文字約 1 個字高、英數約 0.58 個字高）。
    function textWidth(text, size) {
        let units = 0;
        for (const ch of String(text)) {
            units += /[\u0000-ÿ]/.test(ch) ? 0.6 : 1;
        }
        return units * size;
    }

    function unit(overlay) {
        return Number(overlay.dataset.width) / 800 || 1;
    }

    // 找到的地方：隊色實線圈＋名字標籤。item：{ x, y, r, tone, name, dashed }；dashed 是沒找到的答案（白色虛線圈）。
    function drawMarks(overlay, items) {
        const u = unit(overlay);
        const width = Number(overlay.dataset.width);
        const group = overlay.querySelector(".g-found");
        group.replaceChildren();
        for (const item of items) {
            const color = TONES[item.tone] || TONES.answer;
            const ring = svg("circle", { cx: item.x, cy: item.y, r: item.r + 4 * u, fill: item.dashed ? "var(--hub-spot-answer-fill)" : "none" },
                `stroke:${color};stroke-width:${(item.dashed ? 4 : 6) * u}px;${item.dashed ? `stroke-dasharray:${12 * u} ${9 * u};` : ""}`);
            const shadow = svg("circle", { cx: item.x, cy: item.y, r: item.r + 4 * u, fill: "none" },
                `stroke:var(--hub-spot-label-shadow);stroke-width:${10 * u}px;`);
            group.append(shadow, ring);
            if (item.name) {
                const size = 20 * u;
                const w = textWidth(item.name, size) + 18 * u;
                const h = size + 12 * u;
                let x = item.x + item.r * 0.35;
                let y = item.y - item.r - h * 0.55;
                x = Math.min(Math.max(x, 2 * u), width - w - 2 * u);
                y = Math.max(y, 2 * u);
                const fill = item.dashed ? "var(--hub-spot-answer)" : color;
                group.append(
                    svg("rect", { x, y, width: w, height: h, rx: h / 2 }, `fill:${fill};stroke:var(--hub-spot-label-shadow);stroke-width:${2 * u}px;`),
                    Object.assign(svg("text", { x: x + w / 2, y: y + h / 2, "text-anchor": "middle", "dominant-baseline": "central" },
                        `fill:var(--hub-spot-mark-ink);font-size:${size}px;font-weight:800;font-family:var(--hub-font-sans, sans-serif);`), { textContent: item.name })
                );
            }
        }
    }

    // 點錯：紅色叉叉，1.2 秒淡出後移除。
    function flashMiss(overlay, x, y) {
        const u = unit(overlay);
        const s = 26 * u;
        const cross = svg("g", { class: "fx-miss" });
        const stroke = `stroke:var(--hub-spot-miss);stroke-width:${11 * u}px;stroke-linecap:round;`;
        const under = `stroke:var(--hub-spot-label-shadow);stroke-width:${17 * u}px;stroke-linecap:round;`;
        cross.append(
            svg("path", { d: `M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}` }, under),
            svg("path", { d: `M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}` }, stroke)
        );
        overlay.querySelector(".g-fx").append(cross);
        fadeOut(cross, 700, 500);
    }

    // 提示：大的黃色虛線圈（答案在圈內，但不在正中央），stay 毫秒後淡出。
    function flashHint(overlay, hint, stay) {
        const u = unit(overlay);
        const ring = svg("g", { class: "fx-hint" });
        ring.append(
            svg("circle", { cx: hint.x, cy: hint.y, r: hint.r, fill: "var(--hub-spot-hint-fill)" },
                `stroke:var(--hub-spot-label-shadow);stroke-width:${13 * u}px;`),
            svg("circle", { cx: hint.x, cy: hint.y, r: hint.r, fill: "none" },
                `stroke:var(--hub-spot-hint);stroke-width:${8 * u}px;stroke-dasharray:${22 * u} ${14 * u};stroke-linecap:round;`)
        );
        overlay.querySelector(".g-hint").append(ring);
        if (ring.animate) {
            ring.animate([{ opacity: 0, transform: "scale(1.15)" }, { opacity: 1, transform: "scale(1)" }], {
                duration: 260,
                easing: "ease-out"
            });
            ring.style.transformOrigin = `${hint.x}px ${hint.y}px`;
        }
        fadeOut(ring, stay, 900);
    }

    function fadeOut(node, stay, length) {
        setTimeout(() => {
            if (node.animate) {
                const run = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: length, fill: "forwards" });
                run.onfinish = () => node.remove();
            } else {
                node.remove();
            }
        }, stay);
    }

    // 點擊位置換算回原圖座標（圖是等比例縮放，overlay 與圖同大小）。
    function toPoint(event, box, width, height) {
        // 用圖本身（外框內）的位置換算，外框粗細不影響。
        const art = box.querySelector(".pic-art") || box;
        const rect = art.getBoundingClientRect();
        if (!rect.width || !rect.height) {
            return null;
        }
        const x = ((event.clientX - rect.left) / rect.width) * width;
        const y = ((event.clientY - rect.top) / rect.height) * height;
        if (x < 0 || y < 0 || x > width || y > height) {
            return null;
        }
        return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    }

    root.SpotMarks = { build, drawMarks, flashMiss, flashHint, toPoint, safeImage };
})(typeof self !== "undefined" ? self : this);
