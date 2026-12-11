/*
 * 圍棋入門教學的課程資料。Node 測試與瀏覽器共用；畫面互動在 app.js。
 * 每一題的 answer 都是規則引擎可落下的著手；打劫題另包含一次刻意的禁手嘗試。
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./core.js"));
    } else {
        root.GoTutorialLessons = factory(root.GoTutorialCore);
    }
})(typeof self !== "undefined" ? self : this, function (Core) {
    "use strict";

    const B = Core.BLACK;
    const W = Core.WHITE;

    function board(stones = [], size = 9) {
        const value = Core.createBoard(size);
        stones.forEach(([row, col, color]) => {
            value[row][col] = color;
        });
        return value;
    }

    function state(stones, toPlay = B) {
        return {
            board: board(stones),
            toPlay,
            ko: null,
            passes: 0,
            moveNumber: 0
        };
    }

    function moved(start, row, col) {
        const result = Core.playMove(start, row, col);
        if (!result.legal) {
            throw new Error(`課程示範有非法著手：${row},${col}`);
        }
        return result.state;
    }

    function moveDemo(text, start, row, col, extra = {}) {
        const result = Core.playMove(start, row, col);
        if (!result.legal) {
            throw new Error(`課程示範有非法著手：${row},${col}`);
        }
        return {
            text,
            board: result.state.board,
            engineMove: {
                start,
                row,
                col,
                result: extra.result || "落子後"
            },
            ...extra
        };
    }

    const captureStart = state([
        [4, 4, W],
        [3, 4, B],
        [4, 3, B],
        [5, 4, B]
    ]);

    const koBeforeCapture = state([
        [0, 1, W],
        [1, 0, W],
        [2, 1, W],
        [0, 2, B],
        [1, 1, B],
        [2, 2, B],
        [1, 3, B]
    ], W);
    const koAfterCapture = moved(koBeforeCapture, 1, 2);
    const koThreat = moved(koAfterCapture, 6, 6);
    const koAfterReply = moved(koThreat, 7, 6);

    const oneEyeStones = [
        [2, 2, W], [2, 3, W], [2, 4, W], [2, 5, W], [2, 6, W],
        [6, 2, W], [6, 3, W], [6, 4, W], [6, 5, W], [6, 6, W],
        [3, 2, W], [4, 2, W], [5, 2, W], [3, 6, W], [4, 6, W], [5, 6, W],
        [3, 3, B], [3, 4, B], [3, 5, B], [4, 3, B], [4, 5, B], [5, 3, B], [5, 4, B], [5, 5, B]
    ];
    const oneEyeState = state(oneEyeStones, W);
    const twoEyesStones = [
        [2, 2, W], [2, 3, W], [2, 4, W], [2, 5, W], [2, 6, W],
        [6, 2, W], [6, 3, W], [6, 4, W], [6, 5, W], [6, 6, W],
        [3, 2, W], [4, 2, W], [5, 2, W], [3, 6, W], [4, 6, W], [5, 6, W],
        [3, 2, B], [3, 3, B], [3, 4, B], [3, 5, B], [3, 6, B],
        [4, 2, B], [4, 4, B], [4, 6, B],
        [5, 2, B], [5, 3, B], [5, 4, B], [5, 5, B], [5, 6, B]
    ];
    const eyePracticeStones = [
        [2, 2, W], [2, 3, W], [2, 4, W], [2, 5, W], [2, 6, W],
        [6, 2, W], [6, 3, W], [6, 4, W], [6, 5, W], [6, 6, W],
        [3, 1, W], [4, 1, W], [5, 1, W], [3, 7, W], [4, 7, W], [5, 7, W],
        [3, 2, B], [3, 3, B], [3, 4, B], [3, 6, B],
        [4, 2, B], [4, 4, B], [4, 6, B],
        [5, 2, B], [5, 3, B], [5, 4, B], [5, 5, B], [5, 6, B]
    ];
    // 第 2 題把缺口從右上移到右下：補上 (3,5)、拿掉 (5,5)。
    const eyePracticeTwoStones = eyePracticeStones
        .filter(([row, col, color]) => !(row === 5 && col === 5 && color === B))
        .concat([[3, 5, B]]);

    const LESSONS = [
        {
            title: "棋盤與落子",
            copy: "棋子放在線與線的交會處，叫做交叉點。黑棋先下，之後黑白輪流；先把『下在哪裡』看清楚。",
            demo: [
                { text: "這是 9×9 棋盤。每條線的交會處都可以落子，格子正中央不算位置。", board: board([]) },
                moveDemo("第 1 手：黑棋先下在中央交叉點。看棋子正好壓在兩條線的交會處。", state([]), 4, 4),
                moveDemo("第 2 手：輪白棋。白棋也只能選一個空的交叉點。", state([[4, 4, B]], W), 3, 4),
                moveDemo("第 3 手：又輪回黑棋。落子後才把回合交給對方。", state([[4, 4, B], [3, 4, W]]), 4, 3)
            ],
            practice: [
                {
                    text: "第 1 題／2：先把黑棋下在紅圈的中央交叉點。",
                    board: board([]),
                    turn: B,
                    answers: [[4, 4]],
                    marks: [[4, 4]],
                    wrong: "棋子要下在線的交會處；找紅圈的位置。"
                },
                {
                    text: "第 2 題／2：現在輪白棋，請下在黑棋上方的空交叉點。",
                    board: board([[4, 4, B]]),
                    turn: W,
                    answers: [[3, 4]],
                    marks: [[3, 4]],
                    wrong: "輪到白棋，找黑棋正上方那個空的交叉點。"
                }
            ]
        },
        {
            title: "氣：棋子的呼吸空間",
            copy: "棋子上下左右相鄰的空交叉點叫做氣；斜角不算。相連的同色棋會共用氣，所以連起來更有彈性。",
            demo: [
                { text: "中央的一顆黑棋有四口氣：上下左右四個空點。綠點標出它們。", board: board([[4, 4, B]]), liberties: [[3, 4], [5, 4], [4, 3], [4, 5]] },
                moveDemo("黑棋往右連一顆。兩顆棋變成同一塊，外圍的六口氣由它們共用。", state([[4, 4, B]]), 4, 5, { liberties: [[3, 4], [5, 4], [4, 3], [3, 5], [5, 5], [4, 6]] }),
                moveDemo("白棋堵住其中一口氣，但黑棋還有其他空點可以呼吸，並不會立刻被提。", state([[4, 4, B], [4, 5, B]], W), 3, 4, { liberties: [[5, 4], [4, 3], [3, 5], [5, 5], [4, 6]] })
            ],
            practice: [
                {
                    text: "第 1 題／2：輪黑棋。把左邊兩顆黑棋再接起來，讓它們共用更多氣。",
                    board: board([[4, 4, B], [4, 5, B]]),
                    turn: B,
                    answers: [[4, 3]],
                    wrong: "找和黑棋左右相連的空交叉點；斜角不會連成一塊。"
                },
                {
                    text: "第 2 題／2：白棋想少給黑棋一口氣，請堵住黑棋正上方的空點。",
                    board: board([[4, 4, B]]),
                    turn: W,
                    answers: [[3, 4]],
                    wrong: "氣是上下左右相鄰的空點；黑棋正上方就是其中一口。"
                }
            ]
        },
        {
            title: "提子：把氣堵光",
            copy: "一塊棋所有的氣都被堵住時，要從棋盤拿走，這叫提子。不是碰到對方就吃，而是確實堵完最後一口氣。",
            demo: [
                { text: "中央白棋被黑棋包住三面，只剩右邊一口氣。綠點就是最後一口。", board: captureStart.board, liberties: [[4, 5]] },
                moveDemo("黑棋先在附近落子，但沒有堵到最後一口氣；白棋還在棋盤上。", state([[4, 4, W], [3, 4, B], [4, 3, B], [5, 4, B]]), 2, 4),
                moveDemo("提子後：黑棋下在最後一口氣，規則引擎移走中央白棋。看原本白棋的位置已經變空。", captureStart, 4, 5, { result: "提子後" })
            ],
            practice: [
                {
                    text: "第 1 題／2：輪黑棋，堵住白棋最後一口氣。",
                    board: captureStart.board,
                    turn: B,
                    answers: [[4, 5]],
                    wrong: "白棋上下左邊都被堵住了；找它右邊唯一的空交叉點。"
                },
                {
                    text: "第 2 題／2：這次白棋只剩下方一口氣，請黑棋提掉它。",
                    board: board([[4, 4, W], [3, 4, B], [4, 3, B], [4, 5, B]]),
                    turn: B,
                    answers: [[5, 4]],
                    wrong: "逐一數白棋上下左右的空點；只剩下方還沒有被黑棋堵住。"
                }
            ]
        },
        {
            title: "叫吃與逃跑",
            copy: "只剩一口氣、下一手可能被提的棋叫做被叫吃。先找唯一的氣能不能延伸，也要留意能不能反過來提對方。",
            demo: [
                { text: "黑棋只剩右邊一口氣，白棋下一手就能提掉它；這就是叫吃。", board: board([[4, 4, B], [3, 4, W], [4, 3, W], [5, 4, W]]), liberties: [[4, 5]] },
                moveDemo("黑棋往右延伸，先把唯一的氣接起來。落子後這塊棋又有新的呼吸空間。", state([[4, 4, B], [3, 4, W], [4, 3, W], [5, 4, W]]), 4, 5),
                moveDemo("白棋再靠近一手，但黑棋已不是只剩一口氣，暫時逃離危險。", state([[4, 4, B], [4, 5, B], [3, 4, W], [4, 3, W], [5, 4, W]], W), 3, 5)
            ],
            practice: [
                {
                    text: "第 1 題／2：替被叫吃的黑棋往右逃跑。",
                    board: board([[4, 4, B], [3, 4, W], [4, 3, W], [5, 4, W]]),
                    turn: B,
                    answers: [[4, 5]],
                    wrong: "黑棋只剩一口氣；把右邊的空交叉點接起來。"
                },
                {
                    text: "第 2 題／2：這次黑棋只剩下方一口氣，請往下延伸。",
                    board: board([[4, 4, B], [3, 4, W], [4, 3, W], [4, 5, W]]),
                    turn: B,
                    answers: [[5, 4]],
                    wrong: "先找到黑棋唯一的氣：它的正下方。"
                }
            ]
        },
        {
            title: "禁著點：不能自投羅網",
            copy: "下完自己的棋沒有氣、也沒有提到對方棋，這手不能下，叫禁著點或自殺手；但能提子時就例外。",
            demo: [
                { text: "白棋先圍住中央的三面；黑棋現在還可以從右邊逃開。", board: board([[3, 4, W], [4, 3, W], [5, 4, W]]) },
                moveDemo("白棋補上第四面。中央空點四周都是白棋，黑棋若放進去就沒有氣。", state([[3, 4, W], [4, 3, W], [5, 4, W]], W), 4, 5, { marks: [[4, 4]] }),
                moveDemo("白棋在別處下一手；中央仍是禁著點。重點是先檢查下完後自己有沒有氣。", state([[3, 4, W], [4, 3, W], [5, 4, W], [4, 5, W]], W), 6, 6, { marks: [[4, 4]] })
            ],
            practice: [
                {
                    text: "第 1 題／2：中央是黑棋的禁著點。輪黑棋時，請在左上角下一個有氣的安全著手。",
                    board: board([[3, 4, W], [4, 3, W], [5, 4, W], [4, 5, W]]),
                    turn: B,
                    answers: [[1, 1]],
                    wrong: "中央四面都是白棋，別把黑棋送進去；左上角的空點還有氣。"
                },
                {
                    text: "第 2 題／2：看似被白棋包住的中央其實能提四顆白棋。請下在中央，這不是自殺手。",
                    board: board([
                        [3, 4, W], [4, 3, W], [5, 4, W], [4, 5, W],
                        [2, 4, B], [3, 3, B], [3, 5, B], [4, 2, B],
                        [4, 6, B], [5, 3, B], [5, 5, B], [6, 4, B]
                    ]),
                    turn: B,
                    answers: [[4, 4]],
                    wrong: "這題要看『落下後有沒有提子』：中央一落會把四顆白棋一起提走。"
                }
            ]
        },
        {
            title: "打劫：不能馬上提回",
            copy: "若雙方可以立刻互提同一顆棋，局面會無限重複。剛提一子後，對方必須先在別處下一手，才可以回來提。",
            demo: [
                { text: "提子前：左上角被白棋圍住的那顆黑棋，只剩右邊一口氣（綠點）。輪到白棋下在綠點。", board: koBeforeCapture.board, liberties: [[1, 2]] },
                moveDemo("提子後：白棋下在上一步的綠點，提走那顆黑棋。注意：白棋剛下的這顆也只剩一口氣（綠點），就是黑棋剛被拿走的位置。", koBeforeCapture, 1, 2, { result: "提子後", liberties: [[1, 1]] }),
                { text: "黑棋想立刻下回紅圈提回白棋，但這樣雙方會一直互提、永遠下不完，所以規則禁止「立刻」提回。", board: koAfterCapture.board, marks: [[1, 1]], ko: [[1, 1]] },
                moveDemo("黑棋先在右下找劫材。這一手不是提回，而是先讓局面往前走。", koAfterCapture, 6, 6, { marks: [[1, 1]] }),
                moveDemo("白棋若在別處應手、沒有把紅圈補起來，禁令就解除；這時黑棋才可以回到紅圈提回。", koThreat, 7, 6, { marks: [[1, 1]] })
            ],
            practice: [
                {
                    kind: "ko",
                    text: "第 1 題／2：先點紅圈試著立刻提回，看規則怎麼說；接著在右下方的空點下一手（這叫找劫材）。",
                    board: koAfterCapture.board,
                    ko: koAfterCapture.ko,
                    marks: [[1, 1]],
                    turn: B,
                    recapture: [1, 1],
                    koThreatAnswers: [[6, 6], [7, 7]],
                    whiteReply: [7, 6],
                    wrong: "先點紅圈看規則怎麼說；接著要在右下方的空點下一手。"
                },
                {
                    text: "第 2 題／2：白棋沒有把紅圈補起來，現在輪黑棋回到紅圈提回。",
                    board: koAfterReply.board,
                    marks: [[1, 1]],
                    turn: B,
                    answers: [[1, 1]],
                    wrong: "黑白已各在別處下一手，現在才可以回到剛剛的劫點提回。"
                }
            ]
        },
        {
            title: "眼與活棋",
            copy: "一隻眼不保險：對方能下進去提整塊棋。兩隻分開的真眼則讓對方兩邊都無法落子，這塊棋通常是活棋。",
            demo: [
                { text: "這是一整塊被白棋包圍的黑棋，只有中央一隻眼。白棋可以下進這隻眼。", board: oneEyeState.board, marks: [[4, 4]] },
                moveDemo("提子後：白棋下進唯一的眼，規則引擎算出整塊黑棋沒有氣，全部被提掉。", oneEyeState, 4, 4, { result: "提子後" }),
                { text: "同一塊黑棋若有兩隻分開的眼，白棋下在左眼或右眼都沒有氣、又提不掉黑棋，兩點都是禁著點。", board: board(twoEyesStones), marks: [[4, 3], [4, 5]] }
            ],
            practice: [
                {
                    text: "第 1 題／2：黑棋已有左邊一隻眼。請補上右上缺口，圍出第二隻眼；若點左眼，會提示你別填自己的眼。",
                    board: board(eyePracticeStones),
                    turn: B,
                    answers: [[3, 5]],
                    ownEyes: [[4, 3]],
                    wrong: "第二眼的缺口在右上方；左邊的空點是已經做好的眼，不要填掉。"
                },
                {
                    text: "第 2 題／2：換一個棋形，右邊眼的缺口改在下方。別填左眼，請在右下補起第二眼。",
                    board: board(eyePracticeTwoStones),
                    turn: B,
                    answers: [[5, 5]],
                    ownEyes: [[4, 3]],
                    wrong: "左邊是已經做好的眼；右邊眼的缺口在右下方。"
                }
            ]
        },
        {
            title: "地與目：最後怎麼分勝負",
            copy: "教學採簡化數子法：盤上的棋子，加上完全被自己包住的空點，都是分數。包住的一個空點可先叫一目。",
            demo: [
                { text: "黑棋先有三面圍牆；中央空點還連著右邊，暫時不能算成黑地。", board: board([[3, 4, B], [4, 3, B], [5, 4, B]]), marks: [[4, 4], [4, 5]] },
                moveDemo("黑棋補上右邊的圍牆後，中央空點四面都是黑棋，形成一目黑地。", state([[3, 4, B], [4, 3, B], [5, 4, B]]), 4, 5, { marks: [[4, 4]] }),
                moveDemo("白棋在外面下一手，不影響已被黑棋完整包住的中央一目。", state([[3, 4, B], [4, 3, B], [5, 4, B], [4, 5, B]], W), 6, 6, { marks: [[4, 4]] })
            ],
            practice: [
                {
                    text: "第 1 題／2：幫黑棋補上右邊圍牆，圍出中央的一目。",
                    board: board([[3, 4, B], [4, 3, B], [5, 4, B]]),
                    turn: B,
                    answers: [[4, 5]],
                    wrong: "中央還從右邊漏出去；把右邊的空點補成黑棋。"
                },
                {
                    text: "第 2 題／2：這次缺口在下方，請補上後讓中央空點成為黑地。",
                    board: board([[3, 4, B], [4, 3, B], [4, 5, B]]),
                    turn: B,
                    answers: [[5, 4]],
                    wrong: "中央空點往下還通到外面；在下方補一顆黑棋。"
                }
            ]
        },
        {
            title: "先從角落開始",
            copy: "入門口訣是金角銀邊草肚皮：角落天然有兩面邊界，通常比邊或中央省棋。也要記得讓自己的棋連接。",
            demo: [
                { text: "開局時角落已有棋盤邊界幫忙，圍地只要處理往內的兩個方向。", board: board([]), marks: [[1, 1]] },
                moveDemo("黑棋先在左上角附近落子，開始利用角落。", state([]), 1, 1),
                moveDemo("白棋也選另一個角落。雙方先在角落布局，中央還留給之後的戰鬥。", state([[1, 1, B]], W), 7, 7),
                moveDemo("黑棋接近自己的角落棋，保持連接並準備往邊上發展。", state([[1, 1, B], [7, 7, W]]), 1, 2)
            ],
            practice: [
                {
                    text: "第 1 題／2：剛開局，黑棋先選左上角附近的好位置。",
                    board: board([]),
                    turn: B,
                    answers: [[1, 1]],
                    wrong: "想想角落有兩面邊界幫忙；左上角附近是這題要找的位置。"
                },
                {
                    text: "第 2 題／2：白棋已在右下角，黑棋請在左下角建立自己的角。",
                    board: board([[7, 7, W]]),
                    turn: B,
                    answers: [[7, 1]],
                    wrong: "不要急著擠到對方角落；先選另一個空角落。"
                }
            ]
        },
        {
            title: "畢業練習",
            copy: "你已經認識核心規則。先做兩題與實戰直接有關的判斷：救自己被叫吃的棋，和吃掉對方被叫吃的棋；再和小電腦下一盤。",
            demo: [
                { text: "實戰從角落附近開始。黑棋先落一手，保留之後延伸的空間。", board: board([]) },
                moveDemo("白棋在另一側回應。每一手都要同時看自己的氣和對方的氣。", state([[2, 2, B]], W), 6, 6),
                moveDemo("黑棋再補一手，和原本的黑棋保持連接；連接的棋能共用氣。", state([[2, 2, B], [6, 6, W]]), 2, 3),
                moveDemo("白棋靠近黑棋。接下來就要隨時注意哪一塊只剩一口氣。", state([[2, 2, B], [2, 3, B], [6, 6, W]], W), 3, 2)
            ],
            practice: [
                {
                    text: "第 1 題／2：黑棋只剩右邊一口氣，先救自己的棋。",
                    board: board([[4, 4, B], [3, 4, W], [4, 3, W], [5, 4, W]]),
                    turn: B,
                    answers: [[4, 5]],
                    wrong: "先看自己的黑棋：唯一的氣在它右邊，延伸出去就能逃跑。"
                },
                {
                    text: "第 2 題／2：白棋只剩右邊一口氣。請黑棋提子，不要錯過機會。",
                    board: board([[4, 4, W], [3, 4, B], [4, 3, B], [5, 4, B]]),
                    turn: B,
                    answers: [[4, 5]],
                    wrong: "白棋只剩右邊的空點；堵住最後一口氣就能提子。"
                }
            ]
        }
    ];

    return { B, W, board, state, LESSONS, koBeforeCapture, koAfterCapture, twoEyesStones };
});
