/*
 * 圍棋入門教學的純規則引擎。
 * 棋盤用二維陣列表示：0 空、1 黑、2 白。Node 測試與瀏覽器共用。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.GoTutorialCore = factory();
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const EMPTY = 0;
    const BLACK = 1;
    const WHITE = 2;
    const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function other(color) {
        return color === BLACK ? WHITE : BLACK;
    }

    function createBoard(size) {
        return Array.from({ length: size }, () => Array(size).fill(EMPTY));
    }

    function copyBoard(board) {
        return board.map((row) => row.slice());
    }

    function pointKey(row, col) {
        return `${row},${col}`;
    }

    function inBounds(board, row, col) {
        return row >= 0 && col >= 0 && row < board.length && col < board.length;
    }

    function neighbors(board, row, col) {
        return DIRECTIONS.map(([dr, dc]) => [row + dr, col + dc])
            .filter(([nextRow, nextCol]) => inBounds(board, nextRow, nextCol));
    }

    function groupAt(board, row, col) {
        if (!inBounds(board, row, col) || board[row][col] === EMPTY) {
            return { color: EMPTY, stones: [], liberties: [] };
        }
        const color = board[row][col];
        const seen = new Set([pointKey(row, col)]);
        const libertyKeys = new Set();
        const stones = [];
        const queue = [[row, col]];
        while (queue.length) {
            const [currentRow, currentCol] = queue.shift();
            stones.push([currentRow, currentCol]);
            for (const [nextRow, nextCol] of neighbors(board, currentRow, currentCol)) {
                const value = board[nextRow][nextCol];
                const key = pointKey(nextRow, nextCol);
                if (value === EMPTY) {
                    libertyKeys.add(key);
                } else if (value === color && !seen.has(key)) {
                    seen.add(key);
                    queue.push([nextRow, nextCol]);
                }
            }
        }
        return {
            color,
            stones,
            liberties: [...libertyKeys].map((key) => key.split(",").map(Number))
        };
    }

    function boardEquals(a, b) {
        return a.length === b.length && a.every((row, rowIndex) => row.every((value, colIndex) => value === b[rowIndex][colIndex]));
    }

    function analyzeMove(state, row, col, color = state.toPlay) {
        const board = state.board;
        if (!inBounds(board, row, col)) {
            return { legal: false, reason: "outside", board };
        }
        if (board[row][col] !== EMPTY) {
            return { legal: false, reason: "occupied", board };
        }
        if (state.ko && state.ko.row === row && state.ko.col === col) {
            return { legal: false, reason: "ko", board };
        }
        const next = copyBoard(board);
        next[row][col] = color;
        const captured = [];
        const checked = new Set();
        for (const [nextRow, nextCol] of neighbors(next, row, col)) {
            if (next[nextRow][nextCol] !== other(color)) {
                continue;
            }
            const key = pointKey(nextRow, nextCol);
            if (checked.has(key)) {
                continue;
            }
            const group = groupAt(next, nextRow, nextCol);
            group.stones.forEach(([groupRow, groupCol]) => checked.add(pointKey(groupRow, groupCol)));
            if (group.liberties.length === 0) {
                captured.push(...group.stones);
            }
        }
        for (const [capturedRow, capturedCol] of captured) {
            next[capturedRow][capturedCol] = EMPTY;
        }
        const ownGroup = groupAt(next, row, col);
        if (ownGroup.liberties.length === 0) {
            return { legal: false, reason: "suicide", board, captured };
        }
        return { legal: true, board: next, captured, ownGroup };
    }

    function playMove(state, row, col) {
        const analysis = analyzeMove(state, row, col);
        if (!analysis.legal) {
            return Object.assign({ state }, analysis);
        }
        let ko = null;
        // 單子提子、自己也只有一子一氣時，下一手不能立刻提回。
        if (analysis.captured.length === 1 && analysis.ownGroup.stones.length === 1 && analysis.ownGroup.liberties.length === 1) {
            const [koRow, koCol] = analysis.captured[0];
            ko = { row: koRow, col: koCol };
        }
        return {
            legal: true,
            captured: analysis.captured,
            state: {
                board: analysis.board,
                toPlay: other(state.toPlay),
                ko,
                passes: 0,
                moveNumber: (state.moveNumber || 0) + 1
            }
        };
    }

    function pass(state) {
        return {
            board: copyBoard(state.board),
            toPlay: other(state.toPlay),
            ko: null,
            passes: (state.passes || 0) + 1,
            moveNumber: (state.moveNumber || 0) + 1
        };
    }

    function createGame(size = 9) {
        return { board: createBoard(size), toPlay: BLACK, ko: null, passes: 0, moveNumber: 0 };
    }

    function legalMoves(state, color = state.toPlay) {
        const moves = [];
        for (let row = 0; row < state.board.length; row += 1) {
            for (let col = 0; col < state.board.length; col += 1) {
                const result = analyzeMove(state, row, col, color);
                if (result.legal) {
                    moves.push({ row, col, captured: result.captured.length, liberties: result.ownGroup.liberties.length });
                }
            }
        }
        return moves;
    }

    function chooseBeginnerMove(state, random = Math.random) {
        const moves = legalMoves(state);
        if (!moves.length) {
            return null;
        }
        const danger = new Set();
        for (let row = 0; row < state.board.length; row += 1) {
            for (let col = 0; col < state.board.length; col += 1) {
                if (state.board[row][col] === state.toPlay) {
                    const group = groupAt(state.board, row, col);
                    if (group.liberties.length === 1) {
                        group.liberties.forEach(([libertyRow, libertyCol]) => danger.add(pointKey(libertyRow, libertyCol)));
                    }
                }
            }
        }
        const bestCapture = Math.max(...moves.map((move) => move.captured));
        let choices = bestCapture > 0 ? moves.filter((move) => move.captured === bestCapture) : moves.filter((move) => danger.has(pointKey(move.row, move.col)));
        if (!choices.length) {
            // 沒有吃子或救援時：不填自己的眼、不下只剩一口氣的點；偏好第三、四線，避開最外圈，氣多的點加分。
            // 找不到這樣的點就停一手（回傳 null），讓對局可以自然結束。
            const size = state.board.length;
            const lineBonus = [-3, 0, 2, 2, 2];
            const ownEye = (move) => neighbors(state.board, move.row, move.col).every(([row, col]) => state.board[row][col] === state.toPlay);
            const calm = moves.filter((move) => !ownEye(move) && move.liberties >= 2);
            if (!calm.length) {
                return null;
            }
            const score = (move) => {
                const line = Math.min(move.row, move.col, size - 1 - move.row, size - 1 - move.col);
                return Math.min(move.liberties, 4) + lineBonus[Math.min(line, 4)] + random() * 1.5;
            };
            return calm.map((move) => ({ move, value: score(move) })).sort((a, b) => b.value - a.value)[0].move;
        }
        return choices[Math.floor(random() * choices.length)];
    }

    function scoreArea(board) {
        const visited = new Set();
        let blackTerritory = 0;
        let whiteTerritory = 0;
        let neutral = 0;
        // 結算畫面用來塗地：每一點屬於誰。
        const blackPoints = [];
        const whitePoints = [];
        let blackStones = 0;
        let whiteStones = 0;
        board.forEach((line) => line.forEach((value) => {
            if (value === BLACK) {
                blackStones += 1;
            } else if (value === WHITE) {
                whiteStones += 1;
            }
        }));
        for (let row = 0; row < board.length; row += 1) {
            for (let col = 0; col < board.length; col += 1) {
                if (board[row][col] !== EMPTY || visited.has(pointKey(row, col))) {
                    continue;
                }
                const area = [];
                const borders = new Set();
                const queue = [[row, col]];
                visited.add(pointKey(row, col));
                while (queue.length) {
                    const [currentRow, currentCol] = queue.shift();
                    area.push([currentRow, currentCol]);
                    for (const [nextRow, nextCol] of neighbors(board, currentRow, currentCol)) {
                        const value = board[nextRow][nextCol];
                        const key = pointKey(nextRow, nextCol);
                        if (value === EMPTY && !visited.has(key)) {
                            visited.add(key);
                            queue.push([nextRow, nextCol]);
                        } else if (value !== EMPTY) {
                            borders.add(value);
                        }
                    }
                }
                if (borders.size === 1 && borders.has(BLACK)) {
                    blackTerritory += area.length;
                    blackPoints.push(...area);
                } else if (borders.size === 1 && borders.has(WHITE)) {
                    whiteTerritory += area.length;
                    whitePoints.push(...area);
                } else {
                    neutral += area.length;
                }
            }
        }
        return {
            blackStones,
            whiteStones,
            blackTerritory,
            whiteTerritory,
            neutral,
            blackPoints,
            whitePoints,
            blackTotal: blackStones + blackTerritory,
            whiteTotal: whiteStones + whiteTerritory
        };
    }

    return { EMPTY, BLACK, WHITE, other, createBoard, copyBoard, boardEquals, inBounds, neighbors, groupAt, analyzeMove, playMove, pass, createGame, legalMoves, chooseBeginnerMove, scoreArea };
});
