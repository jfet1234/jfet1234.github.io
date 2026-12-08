/* 字字千金：手寫板（主畫面自己玩、手機作答共用）。
 * 筆的粗細與顏色放在 canvas.dataset（penSize：畫布寬 300 時的線寬；penColor），沒設就用預設；每一筆前存一張快照，可以復原。 */
(function (root) {
    "use strict";

    const HISTORY = 30;

    function history(canvas) {
        if (!canvas.padHistory) {
            canvas.padHistory = [];
        }
        return canvas.padHistory;
    }

    function penWidth(canvas) {
        const width = canvas.getBoundingClientRect().width || canvas.width;
        const size = Number(canvas.dataset.penSize);
        return size > 0 ? Math.max(1.5, (size * width) / 300) : Math.max(3, width / 28);
    }

    function penColor(canvas) {
        return canvas.dataset.penColor || getComputedStyle(canvas).color;
    }

    // 依畫面上的大小設定畫布解析度；keep 為 true 時把原本寫的字縮放後畫回去，否則清空。
    function reset(canvas, keep) {
        let old = null;
        if (keep && canvas.width > 1) {
            old = document.createElement("canvas");
            old.width = canvas.width;
            old.height = canvas.height;
            old.getContext("2d").drawImage(canvas, 0, 0);
        }
        const ratio = window.devicePixelRatio || 1;
        const box = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.round(box.width * ratio));
        canvas.height = Math.max(1, Math.round(box.height * ratio));
        const context = canvas.getContext("2d");
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.lineCap = "round";
        context.lineJoin = "round";
        context.lineWidth = penWidth(canvas);
        context.strokeStyle = penColor(canvas);
        if (old) {
            context.drawImage(old, 0, 0, box.width, box.height);
        }
        canvas.padHistory = [];
        canvas.dataset.inked = keep && old ? canvas.dataset.inked || "" : "";
    }

    // 讓畫布可以用滑鼠或手指寫字；canDraw() 為 false 時不能寫。onStroke 在每一筆寫完時呼叫。
    function attach(canvas, canDraw, onStroke) {
        const state = { drawing: false, last: null };
        const point = (event) => {
            const box = canvas.getBoundingClientRect();
            return { x: event.clientX - box.left, y: event.clientY - box.top };
        };
        canvas.addEventListener("pointerdown", (event) => {
            if (!canDraw()) {
                return;
            }
            event.preventDefault();
            canvas.setPointerCapture(event.pointerId);
            const context = canvas.getContext("2d");
            const list = history(canvas);
            list.push({ image: context.getImageData(0, 0, canvas.width, canvas.height), inked: canvas.dataset.inked || "" });
            if (list.length > HISTORY) {
                list.shift();
            }
            state.drawing = true;
            state.last = point(event);
            canvas.dataset.inked = "1";
            context.lineWidth = penWidth(canvas);
            context.strokeStyle = penColor(canvas);
            // 點一下也留下一個點。
            context.beginPath();
            context.arc(state.last.x, state.last.y, context.lineWidth / 2, 0, Math.PI * 2);
            context.fillStyle = context.strokeStyle;
            context.fill();
        });
        canvas.addEventListener("pointermove", (event) => {
            if (!state.drawing || !canDraw()) {
                return;
            }
            const next = point(event);
            const context = canvas.getContext("2d");
            context.beginPath();
            context.moveTo(state.last.x, state.last.y);
            context.lineTo(next.x, next.y);
            context.stroke();
            state.last = next;
        });
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
            canvas.addEventListener(type, () => {
                if (state.drawing && onStroke) {
                    onStroke();
                }
                state.drawing = false;
            });
        }
        // 手機上按住或拖動時，瀏覽器不要選取文字、跳放大鏡或長按選單。
        canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
        canvas.addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });
        for (const type of ["contextmenu", "selectstart", "dragstart"]) {
            canvas.addEventListener(type, (event) => event.preventDefault());
        }
    }

    // 復原上一筆；沒有可以復原的就回傳 false。
    function undo(canvas) {
        const list = history(canvas);
        const last = list.pop();
        if (!last) {
            return false;
        }
        canvas.getContext("2d").putImageData(last.image, 0, 0);
        canvas.dataset.inked = last.inked;
        return true;
    }

    function setPen(canvas, pen) {
        canvas.dataset.penSize = String(pen.size);
        canvas.dataset.penColor = pen.color;
    }

    // 有沒有寫過字。
    function inked(canvas) {
        return canvas.dataset.inked === "1";
    }

    // 把 from 的字縮放後畫到 to（清掉 to 原本的內容），寫過字的記號一起帶過去。
    function copy(from, to) {
        const context = to.getContext("2d");
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, to.width, to.height);
        context.drawImage(from, 0, 0, to.width, to.height);
        context.restore();
        to.dataset.inked = from.dataset.inked || "";
    }

    // 縮成最長邊 size 像素的 PNG（白底，保留筆的顏色），傳到主畫面用。
    function toImage(canvas, size) {
        const out = document.createElement("canvas");
        const scale = Math.min(1, size / Math.max(canvas.width, canvas.height));
        out.width = Math.max(1, Math.round(canvas.width * scale));
        out.height = Math.max(1, Math.round(canvas.height * scale));
        const context = out.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, out.width, out.height);
        context.drawImage(canvas, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
    }

    root.HanziPad = { reset, attach, undo, setPen, inked, copy, toImage };
})(typeof self !== "undefined" ? self : this);
