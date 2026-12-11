// 大家來找碴：精緻插畫題庫清單（8 題）。
// 圖由 Codex 用 image_gen 畫原圖、再對 7 個物件做局部修改（換色、翻轉、縮放、移除…），像素比對確認差異只在標記圓內；
// 原始 PNG 與檢查圖在 workspace_stock/ui demo/spot-puzzles/。這裡是轉成 JPG 的版本。
// 格式：{ id, title, kind: "image", width, height, base, changed, diffs: [{ id, x, y, r, label }] }，座標與半徑都是原圖像素。
window.SpotPuzzles = [
        {
            "id": "night-market",
            "title": "夜市小吃攤",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/night-market-a.jpg",
            "changed": "assets/puzzles/night-market-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 135,
                    "y": 222,
                    "r": 58,
                    "label": "左上方的大紅燈籠變成橘色"
                },
                {
                    "id": 2,
                    "x": 315,
                    "y": 255,
                    "r": 31,
                    "label": "棚架下第二顆燈泡不見了"
                },
                {
                    "id": 3,
                    "x": 479,
                    "y": 211,
                    "r": 30,
                    "label": "棚架下第三顆燈泡變成橘色"
                },
                {
                    "id": 4,
                    "x": 633,
                    "y": 245,
                    "r": 30,
                    "label": "棚架下第四顆燈泡變成橘色"
                },
                {
                    "id": 5,
                    "x": 870,
                    "y": 318,
                    "r": 48,
                    "label": "攤車右上的小紅燈籠左右翻轉"
                },
                {
                    "id": 6,
                    "x": 1076,
                    "y": 330,
                    "r": 35,
                    "label": "遠處攤位前的燈縮小"
                },
                {
                    "id": 7,
                    "x": 1390,
                    "y": 825,
                    "r": 54,
                    "label": "右下方的橘白貓左右翻轉"
                }
            ]
        },
        {
            "id": "temple-entrance",
            "title": "廟口",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/temple-entrance-a.jpg",
            "changed": "assets/puzzles/temple-entrance-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 163,
                    "y": 139,
                    "r": 40,
                    "label": "樹下最左邊的紅燈籠變成橘色"
                },
                {
                    "id": 2,
                    "x": 294,
                    "y": 211,
                    "r": 40,
                    "label": "樹下中間的紅燈籠縮小"
                },
                {
                    "id": 3,
                    "x": 488,
                    "y": 191,
                    "r": 44,
                    "label": "樹下右邊的紅燈籠變成橘色"
                },
                {
                    "id": 4,
                    "x": 720,
                    "y": 384,
                    "r": 35,
                    "label": "廟門左側的紅燈籠變成橘色"
                },
                {
                    "id": 5,
                    "x": 700,
                    "y": 735,
                    "r": 44,
                    "label": "廣場中央的虎斑貓左右翻轉"
                },
                {
                    "id": 6,
                    "x": 1045,
                    "y": 735,
                    "r": 65,
                    "label": "右下方睡著的黃狗左右翻轉"
                },
                {
                    "id": 7,
                    "x": 1248,
                    "y": 351,
                    "r": 28,
                    "label": "廟門右側的小紅燈籠不見了"
                }
            ]
        },
        {
            "id": "classroom",
            "title": "教室",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/classroom-a.jpg",
            "changed": "assets/puzzles/classroom-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 913,
                    "y": 99,
                    "r": 38,
                    "label": "黑板上方時鐘的指針左右翻轉"
                },
                {
                    "id": 2,
                    "x": 299,
                    "y": 402,
                    "r": 34,
                    "label": "窗台上的橘白貓左右翻轉"
                },
                {
                    "id": 3,
                    "x": 264,
                    "y": 509,
                    "r": 31,
                    "label": "左邊桌上的紅蘋果變成橘色"
                },
                {
                    "id": 4,
                    "x": 701,
                    "y": 519,
                    "r": 32,
                    "label": "中間課桌的粉紅水壺縮小"
                },
                {
                    "id": 5,
                    "x": 788,
                    "y": 391,
                    "r": 40,
                    "label": "講桌上的向日葵花瓶左右翻轉"
                },
                {
                    "id": 6,
                    "x": 1152,
                    "y": 385,
                    "r": 24,
                    "label": "黑板右下方的黃色板擦不見了"
                },
                {
                    "id": 7,
                    "x": 1333,
                    "y": 541,
                    "r": 62,
                    "label": "右後方課桌上的橘貓縮小"
                }
            ]
        },
        {
            "id": "seaside",
            "title": "海邊",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/seaside-a.jpg",
            "changed": "assets/puzzles/seaside-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 157,
                    "y": 146,
                    "r": 37,
                    "label": "屋簷下的藤編吊燈變成橘色"
                },
                {
                    "id": 2,
                    "x": 304,
                    "y": 285,
                    "r": 43,
                    "label": "門邊垂掛的盆栽縮小"
                },
                {
                    "id": 3,
                    "x": 376,
                    "y": 352,
                    "r": 39,
                    "label": "木柱旁的浮球網左右翻轉"
                },
                {
                    "id": 4,
                    "x": 684,
                    "y": 743,
                    "r": 60,
                    "label": "沙灘上的黃金獵犬左右翻轉"
                },
                {
                    "id": 5,
                    "x": 1209,
                    "y": 457,
                    "r": 58,
                    "label": "海上的紅白漁船左右翻轉"
                },
                {
                    "id": 6,
                    "x": 1291,
                    "y": 652,
                    "r": 43,
                    "label": "桌上的鳳梨果肉變成橘色"
                },
                {
                    "id": 7,
                    "x": 1416,
                    "y": 690,
                    "r": 32,
                    "label": "桌子最右邊多了一個小藍碗"
                }
            ]
        },
        {
            "id": "breakfast-shop",
            "title": "早餐店",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/breakfast-shop-a.jpg",
            "changed": "assets/puzzles/breakfast-shop-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 363,
                    "y": 715,
                    "r": 30,
                    "label": "檯面前方的紅色醬料瓶左右翻轉"
                },
                {
                    "id": 2,
                    "x": 541,
                    "y": 479,
                    "r": 32,
                    "label": "煎台上的左邊荷包蛋黃變成橘色"
                },
                {
                    "id": 3,
                    "x": 723,
                    "y": 396,
                    "r": 36,
                    "label": "展示櫃上方的麵包縮小"
                },
                {
                    "id": 4,
                    "x": 799,
                    "y": 452,
                    "r": 42,
                    "label": "展示櫃中間的餐點左右翻轉"
                },
                {
                    "id": 5,
                    "x": 876,
                    "y": 666,
                    "r": 52,
                    "label": "走道上的虎斑貓縮小"
                },
                {
                    "id": 6,
                    "x": 1242,
                    "y": 466,
                    "r": 48,
                    "label": "右側客人的深藍上衣變成紫藍色"
                },
                {
                    "id": 7,
                    "x": 1458,
                    "y": 541,
                    "r": 32,
                    "label": "最右側桌上的筷子筒不見了"
                }
            ]
        },
        {
            "id": "lunar-new-year-living-room",
            "title": "過年客廳",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/lunar-new-year-living-room-a.jpg",
            "changed": "assets/puzzles/lunar-new-year-living-room-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 159,
                    "y": 207,
                    "r": 37,
                    "label": "左側櫃子上的小紅燈籠變成橘色"
                },
                {
                    "id": 2,
                    "x": 319,
                    "y": 273,
                    "r": 42,
                    "label": "櫃子前的金色擺飾縮小"
                },
                {
                    "id": 3,
                    "x": 766,
                    "y": 102,
                    "r": 38,
                    "label": "窗前的小紅燈籠變成橘色"
                },
                {
                    "id": 4,
                    "x": 989,
                    "y": 108,
                    "r": 54,
                    "label": "右上方的大紅燈籠縮小"
                },
                {
                    "id": 5,
                    "x": 578,
                    "y": 627,
                    "r": 32,
                    "label": "茶几左側的紅色糖果罐左右翻轉"
                },
                {
                    "id": 6,
                    "x": 608,
                    "y": 446,
                    "r": 36,
                    "label": "小男孩的紅色上衣變成紫紅色"
                },
                {
                    "id": 7,
                    "x": 1218,
                    "y": 550,
                    "r": 90,
                    "label": "地毯旁的柯基犬左右翻轉"
                }
            ]
        },
        {
            "id": "campground",
            "title": "露營區",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/campground-a.jpg",
            "changed": "assets/puzzles/campground-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 202,
                    "y": 351,
                    "r": 34,
                    "label": "帳篷裡垂掛的小燈變成橘色"
                },
                {
                    "id": 2,
                    "x": 340,
                    "y": 748,
                    "r": 48,
                    "label": "左邊野餐桌上的水果盤縮小"
                },
                {
                    "id": 3,
                    "x": 511,
                    "y": 572,
                    "r": 31,
                    "label": "綠色露營杯左右翻轉"
                },
                {
                    "id": 4,
                    "x": 811,
                    "y": 284,
                    "r": 34,
                    "label": "天幕中央的黑色燈籠不見了"
                },
                {
                    "id": 5,
                    "x": 732,
                    "y": 672,
                    "r": 54,
                    "label": "趴在地上的黃金獵犬左右翻轉"
                },
                {
                    "id": 6,
                    "x": 1178,
                    "y": 495,
                    "r": 36,
                    "label": "右邊料理桌上的番茄變成橘色"
                },
                {
                    "id": 7,
                    "x": 1177,
                    "y": 720,
                    "r": 58,
                    "label": "右下方的綠色保冷箱縮小"
                }
            ]
        },
        {
            "id": "kitchen",
            "title": "廚房",
            "kind": "image",
            "width": 1499,
            "height": 1049,
            "base": "assets/puzzles/kitchen-a.jpg",
            "changed": "assets/puzzles/kitchen-b.jpg",
            "diffs": [
                {
                    "id": 1,
                    "x": 268,
                    "y": 277,
                    "r": 31,
                    "label": "冰箱上的藍色小鳥磁鐵左右翻轉"
                },
                {
                    "id": 2,
                    "x": 521,
                    "y": 450,
                    "r": 40,
                    "label": "砧板旁的番茄變成橘色"
                },
                {
                    "id": 3,
                    "x": 639,
                    "y": 269,
                    "r": 45,
                    "label": "牆上的竹編圓盤縮小"
                },
                {
                    "id": 4,
                    "x": 396,
                    "y": 406,
                    "r": 46,
                    "label": "檯面上的白色電鍋縮小"
                },
                {
                    "id": 5,
                    "x": 720,
                    "y": 421,
                    "r": 48,
                    "label": "爐上的黑色炒鍋左右翻轉"
                },
                {
                    "id": 6,
                    "x": 970,
                    "y": 445,
                    "r": 34,
                    "label": "爐旁的紅色湯鍋變成橘色"
                },
                {
                    "id": 7,
                    "x": 1204,
                    "y": 448,
                    "r": 38,
                    "label": "水槽旁的白色花瓶不見了"
                }
            ]
        }
    ];
