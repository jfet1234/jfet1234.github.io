/*
 * 拍攝小抄的情境資料：15 個情境，每個情境一串步驟。
 * 只教 iPhone 18 Pro 內建相機（使用者決定，不寫第三方 App）。
 *
 * 每一步的 st 是「這一步做完後」相機畫面的樣子，沒寫的沿用 BASE：
 *   zoom   鏡頭倍率 z05／z1／z2／z4／z8
 *   ap     光圈數字（ap 有寫且不是自動值時，上方狀態列會變黃）
 *   sp     快門速度文字
 *   af     AF 或 MF
 *   night  夜間模式 A（自動）／off／max（最長）
 *   live   原況照片 A／on／off
 *   flash  閃光燈 off／on
 *   exp    曝光補償 −2～+2
 *   timer  計時器秒數，0 是關
 *   sheet  控制面板打開
 *   dial   底部轉盤：ap／exp／sp／focus／night
 *   focusPos 手動對焦位置 0（近）～16（遠）
 *   box    對焦框位置 [x%, y%]；lock 顯示「AE/AF 鎖定」
 *   macro  微距花朵按鈕亮起；hist 顯示色階分佈圖
 * hint 是這一步要發光提示的元素 id（見 app.js 的說明）。
 * 實機已確認的數值：光圈 ƒ1.48／1.8／2.8／4.0（只有主鏡頭）、曝光 ±2、鏡頭 .5／1／2／4／8、
 * 快門最快 1/16000、最慢依現場光線而定（使用者實測，官方查不到）。
 */
(function (root) {
    "use strict";

    const BASE = {
        zoom: "z1", ap: "1.8", sp: "1/60", af: "AF", night: "A", live: "A", flash: "off",
        exp: 0, timer: 0, sheet: false, dial: "", focusPos: 8, box: null, lock: false, macro: false, hist: false
    };

    const SCENES = [
        {
            id: "moon", name: "月亮", group: "夜空",
            summary: "月亮其實很亮。用長焦拉近，把曝光壓低，才看得到坑洞，不會只拍到一團白光。",
            gear: ["腳架（用 8× 時一定要）", "Apple Watch 或計時器當快門"],
            mistakes: [
                ["月亮是一團白光", "曝光沒有壓低。點月亮鎖定後，曝光再往下調。"],
                ["月亮糊糊的", "夜間模式沒關，或手在晃。關夜間模式、開計時器。"],
                ["月亮太小", "改用 8×，或拍完再裁切。"]
            ],
            steps: [
                { title: "點 4× 長焦（要更大就點 8×）", body: "月亮在畫面裡很小，先用長焦拉近。8× 可以拍得更大，但更容易晃。", tip: "能用腳架就用腳架。", hint: ["z4", "z8"], st: { zoom: "z4" } },
                { title: "打開控制面板，關掉「夜間模式」", body: "點上方任一個圖示，打開控制面板。夜間模式會拉長曝光，月亮反而會糊、會太亮。", tip: "關掉後，上方第三個月亮圖示會變成斜線。", hint: ["p-night"], st: { zoom: "z4", sheet: true } },
                { title: "點一下月亮，長按到出現「AE/AF 鎖定」", body: "對焦和曝光都鎖在月亮上，移動手機也不會跑掉。", tip: "點到黑色天空的話，曝光會被拉亮，月亮就會變成一團白。", hint: ["box"], st: { zoom: "z4", night: "off", box: [50, 40], lock: true } },
                { title: "控制面板 →「曝光」，調到 −1.7 左右", body: "壓暗之後，月亮表面的坑洞就看得到了。", tip: "看到月亮邊緣清楚、不再發白光就對了。", hint: ["dial"], st: { zoom: "z4", night: "off", box: [50, 40], lock: true, exp: -1.7, dial: "exp" } },
                { title: "控制面板 →「計時器」選 3 秒，按快門", body: "計時器可以避免按快門時手震。", tip: "也可以用 Apple Watch 遙控快門。", hint: ["p-timer", "shutter"], st: { zoom: "z4", night: "off", box: [50, 40], lock: true, exp: -1.7, timer: 3, sheet: true } }
            ]
        },
        {
            id: "stars", name: "星空與銀河", group: "夜空",
            summary: "交給夜間模式加腳架：光圈開到最大、夜間模式拉到最長、對焦轉到最遠。不要用手動快門（會停掉多張合成，雜訊變多）。",
            gear: ["腳架（一定要）", "遠離市區光害", "新月前後最好拍"],
            mistakes: [
                ["一片雜訊、看不到銀河", "光害太重或月亮太亮。換暗一點的地方，挑新月前後。"],
                ["星星糊成一團", "對焦沒在最遠。對焦轉盤轉到山的那一端。"],
                ["夜間模式只有幾秒", "手機沒放穩。放上腳架，iPhone 偵測到很穩才會給更長的秒數。"]
            ],
            steps: [
                { title: "放上腳架，用 1× 主鏡頭", body: "主鏡頭進光最多，最適合拍星空。手機一定要放在腳架上。", tip: "台灣看銀河中心大約是 3 到 10 月，往南方看。", hint: ["z1"], st: {} },
                { title: "控制面板 →「鏡頭光圈」，轉到 ƒ1.48", body: "數字越小、光圈越大、進光越多。拍星空要開到最大。", tip: "", hint: ["dial"], st: { ap: "1.48", dial: "ap" } },
                { title: "控制面板 →「夜間模式」，轉到最長", body: "放在腳架上，iPhone 會給比較長的秒數。時間越長，拍到的星星越多。", tip: "最長可以到幾秒，要看手機放得多穩、現場多暗。", hint: ["dial"], st: { ap: "1.48", night: "max", dial: "night" } },
                { title: "控制面板 →「對焦」→ 主相機，轉到最遠", body: "晚上自動對焦常常對不到星星，手動轉到山的那一端（無限遠）。", tip: "", hint: ["dial"], st: { ap: "1.48", night: "max", af: "MF", focusPos: 16, dial: "focus" } },
                { title: "計時器選 3 秒，按快門，拍完前都不要動", body: "畫面上會倒數夜間模式的秒數，倒數完才算拍好。", tip: "拍攝中不要碰手機，也不要用手電筒照到鏡頭。", hint: ["shutter"], st: { ap: "1.48", night: "max", af: "MF", focusPos: 16, timer: 3 } }
            ]
        },
        {
            id: "starburst", name: "星芒", group: "夜空",
            summary: "把光圈縮到 ƒ4.0，路燈、車燈就會拉出星芒。iPhone 18 Pro 第一次可以直接拍出來，不用靠濾鏡。",
            gear: ["腳架", "擦鏡頭的布"],
            mistakes: [
                ["沒有星芒", "光圈不是 ƒ4.0，或用到了 .5×、4×、8×（只有主鏡頭能調光圈）。"],
                ["光點爆成一大片", "曝光再往下壓。"],
                ["星芒糊糊的", "鏡頭有指紋，擦乾淨再拍。"]
            ],
            steps: [
                { title: "用 1× 主鏡頭（2× 也可以）", body: "只有主鏡頭可以調光圈，星芒要靠縮小光圈拍出來。", tip: "", hint: ["z1"], st: {} },
                { title: "打開控制面板，點「鏡頭光圈」", body: "點上方任一個圖示打開面板，左下那顆就是光圈。", tip: "", hint: ["p-ap"], st: { sheet: true } },
                { title: "把光圈轉到 ƒ4.0（最小光圈）", body: "數字越大、光圈越小，光點越會拉出尖尖的星芒。上方的數字也會跟著變。", tip: "光圈縮小後快門會變慢，所以要用腳架。", hint: ["dial", "s-ap"], st: { ap: "4.0", sp: "1/8", dial: "ap" } },
                { title: "點燈光對焦，「曝光」調到 −1 左右", body: "壓暗一點，光點才不會爆成一大片白，星芒的線條會更細。", tip: "", hint: ["dial"], st: { ap: "4.0", sp: "1/15", box: [39, 33], lock: true, exp: -1, dial: "exp" } },
                { title: "放上腳架，計時器選 3 秒，按快門", body: "光圈小、快門慢，手拿一定會晃。", tip: "先用布擦乾淨鏡頭，有指紋的話星芒會糊掉。", hint: ["shutter"], st: { ap: "4.0", sp: "1/15", box: [39, 33], lock: true, exp: -1, timer: 3 } }
            ]
        },
        {
            id: "fireworks", name: "煙火", group: "夜空",
            summary: "煙火很亮：關夜間模式、先對好焦、曝光壓低。開著原況照片，事後可以做成拖尾的長時間曝光。",
            gear: ["腳架", "提早卡位，前景不要被人頭擋住"],
            mistakes: [
                ["煙火變成一團白", "曝光壓低到 −1 左右。"],
                ["一直對不到焦", "第一發煙火時先點畫面鎖定，或用手動對焦轉到最遠。"],
                ["想要拖尾的線條", "照片 App 打開那張 → 原況照片選單 → 長時間曝光。"]
            ],
            steps: [
                { title: "放上腳架，用 1× 或 2×", body: "煙火範圍很大，先用 1× 留空間，構圖好再固定。", tip: "", hint: ["z1", "z2"], st: {} },
                { title: "控制面板：關「夜間模式」、開「原況照片」", body: "夜間模式會讓煙火糊掉。原況照片開著，之後可以做成長時間曝光。", tip: "", hint: ["p-night", "p-live"], st: { sheet: true } },
                { title: "第一發煙火時，點煙火的位置長按鎖定", body: "鎖定後對焦和曝光就不會每一發都跑掉。", tip: "", hint: ["box"], st: { night: "off", live: "on", box: [50, 32], lock: true } },
                { title: "「曝光」調到 −1 左右", body: "煙火的顏色才會飽和，不會爆白。", tip: "", hint: ["dial"], st: { night: "off", live: "on", box: [50, 32], lock: true, exp: -1, dial: "exp" } },
                { title: "煙火炸開時按快門", body: "一發一發拍，拍多張挑最好的。想要拖尾：在照片 App 打開那張，原況照片選單選「長時間曝光」。", tip: "", hint: ["shutter"], st: { night: "off", live: "on", box: [50, 32], lock: true, exp: -1 } }
            ]
        },
        {
            id: "trails", name: "車流光軌", group: "夜景",
            summary: "腳架＋光圈 ƒ4.0＋快門轉到最慢，車燈就會變成線條。要更長的光軌，用原況照片的長時間曝光。",
            gear: ["腳架（一定要）", "天橋或路邊高處"],
            mistakes: [
                ["光軌太短", "快門不夠慢。轉到最慢，或改用原況照片的長時間曝光。"],
                ["畫面太亮", "曝光往下調，或等天色更暗。"],
                ["路燈、建築糊掉", "腳架沒放穩，或按快門時碰到手機，開計時器。"]
            ],
            steps: [
                { title: "腳架放在天橋或路邊高處，用 1×", body: "從高處拍，車流的線條比較好看。", tip: "天黑後 20 到 30 分鐘、天空還帶點藍色時最好看。", hint: ["z1"], st: {} },
                { title: "控制面板 →「鏡頭光圈」轉到 ƒ4.0", body: "光圈縮小，快門才能放慢。", tip: "", hint: ["dial"], st: { ap: "4.0", dial: "ap" } },
                { title: "控制面板 →「快門速度」轉到最慢", body: "快門越慢，車燈拉得越長。", tip: "最慢可以到幾秒，要看現場多暗。", hint: ["dial", "s-sp"], st: { ap: "4.0", sp: "最慢", dial: "sp" } },
                { title: "太亮的話，「曝光」往下調", body: "看畫面上的路燈不要爆成白色。", tip: "", hint: ["dial"], st: { ap: "4.0", sp: "最慢", exp: -0.7, dial: "exp" } },
                { title: "計時器選 3 秒，等車多時按快門", body: "多拍幾張，挑光軌最滿的一張。", tip: "想要更長的光軌：關手動快門、開原況照片，拍完在照片 App 選「長時間曝光」。", hint: ["shutter"], st: { ap: "4.0", sp: "最慢", exp: -0.7, timer: 3 } }
            ]
        },
        {
            id: "city", name: "城市夜景", group: "夜景",
            summary: "交給夜間模式。曝光稍微壓低，燈才不會爆白；藍調時刻（日落後 20～30 分鐘）最好看。",
            gear: ["腳架或靠穩的欄杆"],
            mistakes: [
                ["燈都爆成白色", "曝光往下調 −0.7 左右。"],
                ["畫面糊", "夜間模式拍攝中手機動到。靠穩、開計時器。"],
                ["天空全黑", "太晚拍了。日落後 20～30 分鐘天空還是藍色。"]
            ],
            steps: [
                { title: "用 1× 主鏡頭，構好圖", body: "主鏡頭進光最多，夜景最乾淨。要拍遠處地標再換 2×。", tip: "", hint: ["z1"], st: {} },
                { title: "確認「夜間模式」是自動（黃色）", body: "天夠暗時上方的月亮會變黃，數字是要拍幾秒。", tip: "有腳架的話，可以在控制面板把夜間模式轉到最長。", hint: ["s-night"], st: { night: "A" } },
                { title: "點建築和天空交界，長按鎖定", body: "不要點在燈上，不然整張會太暗。", tip: "", hint: ["box"], st: { box: [50, 45], lock: true } },
                { title: "「曝光」調到 −0.7 左右", body: "燈光和招牌才不會爆成白色。", tip: "", hint: ["dial"], st: { box: [50, 45], lock: true, exp: -0.7, dial: "exp" } },
                { title: "計時器選 3 秒，按快門，倒數完前不要動", body: "夜間模式會倒數秒數，倒數完才算拍好。", tip: "", hint: ["shutter"], st: { box: [50, 45], lock: true, exp: -0.7, timer: 3 } }
            ]
        },
        {
            id: "sunset", name: "日出日落", group: "風景",
            summary: "點太陽旁邊的天空鎖定，曝光壓低，顏色才會濃。用長焦讓太陽變大，前景會變成剪影。",
            gear: ["不要直視太陽", "前景（人、樹、山）讓畫面有故事"],
            mistakes: [
                ["天空一片白", "點到前景了。改點太陽旁邊的天空，再壓低曝光。"],
                ["顏色淡淡的", "曝光再往下調一點。"],
                ["太陽很小", "改用 4× 或 8×。"]
            ],
            steps: [
                { title: "用 2× 或 4×，讓太陽大一點", body: "倍率越高，太陽看起來越大。", tip: "", hint: ["z2", "z4"], st: { zoom: "z4" } },
                { title: "點太陽旁邊的天空，長按鎖定", body: "不要點太陽本身，也不要點地面。", tip: "", hint: ["box"], st: { zoom: "z4", box: [62, 36], lock: true } },
                { title: "「曝光」調到 −1 左右", body: "天空的橘紅色會變濃，前景變成剪影。", tip: "", hint: ["dial"], st: { zoom: "z4", box: [62, 36], lock: true, exp: -1, dial: "exp" } },
                { title: "前景放一個人或一棵樹，按快門", body: "剪影讓日落照片更有故事。", tip: "太陽下山後 20 分鐘的天色常常更漂亮，不要太早走。", hint: ["shutter"], st: { zoom: "z4", box: [62, 36], lock: true, exp: -1 } }
            ]
        },
        {
            id: "water", name: "絲絹流水", group: "風景",
            summary: "腳架＋光圈 ƒ4.0＋快門轉到最慢，瀑布、溪流就會變得像絲綢。太亮的話用原況照片的長時間曝光。",
            gear: ["腳架（一定要）", "陰天或樹蔭下比較好拍"],
            mistakes: [
                ["水沒有變絲綢", "快門不夠慢。轉到最慢，或改用原況照片的長時間曝光。"],
                ["水是一片白", "曝光往下調。"],
                ["石頭也糊了", "腳架沒放穩，開計時器。"]
            ],
            steps: [
                { title: "腳架放穩，用 1× 主鏡頭", body: "只有主鏡頭能調光圈。", tip: "", hint: ["z1"], st: {} },
                { title: "控制面板 →「鏡頭光圈」轉到 ƒ4.0", body: "光圈縮小，快門才能放慢。", tip: "", hint: ["dial"], st: { ap: "4.0", dial: "ap" } },
                { title: "控制面板 →「快門速度」轉到最慢", body: "快門越慢，水越像絲綢。", tip: "白天太亮時，快門可能慢不下來，改用最後一步的方法。", hint: ["dial", "s-sp"], st: { ap: "4.0", sp: "最慢", dial: "sp" } },
                { title: "「曝光」調到 −0.7 左右", body: "白色的水花才不會爆掉。", tip: "", hint: ["dial"], st: { ap: "4.0", sp: "最慢", exp: -0.7, dial: "exp" } },
                { title: "計時器選 3 秒，按快門", body: "多拍幾張比較看看。", tip: "白天快門慢不下來時：關手動快門、開原況照片，拍完在照片 App 選「長時間曝光」。", hint: ["shutter"], st: { ap: "4.0", sp: "最慢", exp: -0.7, timer: 3 } }
            ]
        },
        {
            id: "concert", name: "演唱會", group: "人物",
            summary: "舞台很亮、表演者在動：關夜間模式、快門調快、曝光壓低，鎖定在表演者身上。",
            gear: ["手肘靠在身上穩住手機", "先確認場館是否允許拍照"],
            mistakes: [
                ["人臉一片白", "曝光再往下調。"],
                ["人糊掉", "快門不夠快，調到 1/250 以上。"],
                ["雜訊很多", "手動快門會停掉多張合成，難免有雜訊。可以改回自動快門，只壓曝光。"]
            ],
            steps: [
                { title: "用 2× 或 4×（8× 很容易晃）", body: "拉近表演者，但倍率越高越要穩住。", tip: "", hint: ["z2", "z4"], st: { zoom: "z4" } },
                { title: "控制面板：關「夜間模式」", body: "夜間模式會拉長曝光，動來動去的人一定糊。", tip: "", hint: ["p-night"], st: { zoom: "z4", sheet: true } },
                { title: "控制面板 →「快門速度」轉到 1/250", body: "快門快一點，才能凍結表演者的動作。", tip: "", hint: ["dial", "s-sp"], st: { zoom: "z4", night: "off", sp: "1/250", dial: "sp" } },
                { title: "點表演者長按鎖定，「曝光」調到 −1", body: "舞台燈很亮，不壓低的話臉會一片白。", tip: "", hint: ["dial"], st: { zoom: "z4", night: "off", sp: "1/250", box: [50, 40], lock: true, exp: -1, dial: "exp" } },
                { title: "抓動作的瞬間按快門，多按幾張", body: "連續多拍，挑表情、動作最好的。", tip: "", hint: ["shutter"], st: { zoom: "z4", night: "off", sp: "1/250", box: [50, 40], lock: true, exp: -1 } }
            ]
        },
        {
            id: "backlight", name: "逆光人像", group: "人物",
            summary: "太陽在人後面時，臉會黑掉。點臉鎖定、曝光拉高；還是太暗就開閃光燈補光。",
            gear: ["白色牆壁或白紙可以當反光板"],
            mistakes: [
                ["臉是黑的", "點臉鎖定，曝光往上調。"],
                ["背景全白", "逆光一定會有取捨。想留背景，就開閃光燈補臉。"],
                ["臉變形", "不要用 .5×，改用 2×。"]
            ],
            steps: [
                { title: "用 2×，人站在 1～2 公尺外", body: "2× 拍人臉比例最自然，不會變形。", tip: "", hint: ["z2"], st: { zoom: "z2" } },
                { title: "點人臉，長按鎖定", body: "對焦和曝光都以臉為準。", tip: "", hint: ["box"], st: { zoom: "z2", box: [50, 42], lock: true } },
                { title: "「曝光」調到 +0.7～+1", body: "臉亮起來，背景會變亮一點，這是正常的。", tip: "", hint: ["dial"], st: { zoom: "z2", box: [50, 42], lock: true, exp: 0.7, dial: "exp" } },
                { title: "臉還是太暗：控制面板開「閃光燈」", body: "閃光燈幫臉補光，背景就不用拉那麼亮。", tip: "閃光燈只照得到 2 公尺左右。", hint: ["p-flash"], st: { zoom: "z2", box: [50, 42], lock: true, exp: 0.7, sheet: true } },
                { title: "按快門", body: "多拍幾張，請對方自然一點。", tip: "", hint: ["shutter"], st: { zoom: "z2", box: [50, 42], lock: true, exp: 0.7, flash: "on" } }
            ]
        },
        {
            id: "food", name: "美食", group: "生活",
            summary: "靠窗的自然光、2× 不變形、關閃光燈；光圈開大讓背景模糊，曝光稍微拉高看起來更好吃。",
            gear: ["靠窗的位子"],
            mistakes: [
                ["食物變形", "不要用 .5× 或靠太近，改用 2× 退後一點。"],
                ["顏色黃黃的", "關掉餐廳燈下的閃光燈，靠窗拍。"],
                ["看起來不好吃", "曝光往上 +0.3，讓顏色明亮。"]
            ],
            steps: [
                { title: "用 2×，退後一點", body: "2× 拍食物比例自然，盤子不會變形。", tip: "斜上方 45 度拍有高度的食物（漢堡、蛋糕）；正上方俯拍整桌或平的食物（披薩）。", hint: ["z2"], st: { zoom: "z2" } },
                { title: "控制面板：關「閃光燈」", body: "閃光燈會讓食物反光、顏色死板。", tip: "", hint: ["p-flash"], st: { zoom: "z2", sheet: true } },
                { title: "控制面板 →「鏡頭光圈」轉到 ƒ1.48", body: "光圈開大，背景會模糊，主菜更突出。", tip: "", hint: ["dial"], st: { zoom: "z2", ap: "1.48", dial: "ap" } },
                { title: "點主菜，「曝光」調到 +0.3", body: "稍微亮一點的食物看起來比較好吃。", tip: "", hint: ["dial"], st: { zoom: "z2", ap: "1.48", box: [50, 55], lock: true, exp: 0.3, dial: "exp" } },
                { title: "按快門", body: "", tip: "背景太亂的話，換個角度或把雜物移走。", hint: ["shutter"], st: { zoom: "z2", ap: "1.48", box: [50, 55], lock: true, exp: 0.3 } }
            ]
        },
        {
            id: "pet", name: "寵物", group: "生活",
            summary: "蹲到和牠一樣高、對焦在眼睛、快門調快抓住動作。",
            gear: ["零食或玩具吸引注意"],
            mistakes: [
                ["寵物糊掉", "快門調快到 1/500 以上。"],
                ["眼睛不清楚", "點牠的眼睛對焦。"],
                ["看起來很小一隻", "蹲低到牠的高度，用 2× 拉近。"]
            ],
            steps: [
                { title: "蹲低到牠眼睛的高度，用 2×", body: "從牠的高度拍比較有親近感。", tip: "", hint: ["z2"], st: { zoom: "z2" } },
                { title: "控制面板 →「快門速度」轉到 1/500", body: "寵物動作快，快門要快才不會糊。", tip: "室內太暗的話，改用 1/250。", hint: ["dial", "s-sp"], st: { zoom: "z2", sp: "1/500", dial: "sp" } },
                { title: "點牠的眼睛對焦", body: "眼睛清楚，照片就有精神。", tip: "", hint: ["box"], st: { zoom: "z2", sp: "1/500", box: [44, 42] } },
                { title: "用零食吸引，抓到表情就按快門", body: "多按幾張，挑表情最好的。", tip: "", hint: ["shutter"], st: { zoom: "z2", sp: "1/500", box: [44, 42] } }
            ]
        },
        {
            id: "macro", name: "微距", group: "生活",
            summary: "靠近到幾公分，iPhone 會自動換超廣角拍微距，左下出現黃色花朵。對焦亂跳時改手動對焦。",
            gear: ["穩住手：手肘靠在桌上或膝蓋上"],
            mistakes: [
                ["一直對不到焦", "對焦 → 超廣角相機，往近的那端慢慢轉。"],
                ["畫面突然跳一下", "鏡頭在切換。不想切換就點左下的花朵關掉微距。"],
                ["整張很暗", "自己的影子擋到光了，換個角度。"]
            ],
            steps: [
                { title: "慢慢靠近主體，到 2～3 公分", body: "靠近時畫面會跳一下，左下出現黃色花朵按鈕，代表微距開了。", tip: "花朵是灰色就是關閉，點一下打開。", hint: ["macro"], st: { zoom: "z05", macro: true } },
                { title: "點主體對焦", body: "微距的清楚範圍很淺，點在最想清楚的地方。", tip: "", hint: ["box"], st: { zoom: "z05", macro: true, box: [50, 45] } },
                { title: "對焦亂跳：控制面板 →「對焦」→ 超廣角相機，往近的那端轉", body: "手動對焦後，前後移動手機找最清楚的位置。", tip: "微距是超廣角拍的，不能調光圈。", hint: ["dial"], st: { zoom: "z05", macro: true, af: "MF", focusPos: 2, dial: "focus" } },
                { title: "穩住手，按快門", body: "手肘靠著東西，或開計時器 3 秒。", tip: "", hint: ["shutter"], st: { zoom: "z05", macro: true, af: "MF", focusPos: 2 } }
            ]
        },
        {
            id: "snow", name: "雪景", group: "風景",
            summary: "相機會把雪拍成灰色。點雪地、曝光往上拉，再看色階分佈圖，右邊不要撞到底。",
            gear: ["手機怕冷，備用電源放口袋保暖"],
            mistakes: [
                ["雪是灰色的", "曝光往上 +0.7～+1。"],
                ["雪是一片白、沒有紋路", "拉太亮了。看色階分佈圖，右邊撞到底就往下調。"],
                ["雪偏藍", "控制面板 →「白平衡」往暖的方向調。"]
            ],
            steps: [
                { title: "用 1×，點雪地長按鎖定", body: "以雪地為準決定亮度。", tip: "", hint: ["box"], st: { box: [50, 62], lock: true } },
                { title: "「曝光」調到 +0.7～+1", body: "雪才會是白色，不是灰色。", tip: "", hint: ["dial"], st: { box: [50, 62], lock: true, exp: 0.7, dial: "exp" } },
                { title: "控制面板 → 開「色階分佈圖」", body: "畫面上會出現亮度圖。右邊（最亮）不要撞到底，撞到底就是雪爆白了。", tip: "", hint: ["p-hist"], st: { box: [50, 62], lock: true, exp: 0.7, sheet: true } },
                { title: "確認右邊沒撞到底，按快門", body: "撞到底的話，曝光往下調一點再拍。", tip: "", hint: ["hist", "shutter"], st: { box: [50, 62], lock: true, exp: 0.7, hist: true } }
            ]
        },
        {
            id: "aurora", name: "極光", group: "夜空",
            summary: "跟星空一樣交給夜間模式加腳架，光圈開最大、對焦轉最遠。極光動得快時，夜間模式不要拉到最長。",
            gear: ["腳架（一定要）", "手機怕冷，備用電源放口袋保暖"],
            mistakes: [
                ["極光糊成一片", "秒數太長了。極光動得快時，夜間模式改短一點（3～10 秒）。"],
                ["星星糊成一團", "對焦沒在最遠，對焦轉盤轉到山的那一端。"],
                ["顏色太淡", "正常的。肉眼看到的極光常常比照片淡，照片反而比較綠。"]
            ],
            steps: [
                { title: "放上腳架，用 1× 主鏡頭", body: "主鏡頭進光最多。要拍整片天空可以用 .5×，但比較暗。", tip: "", hint: ["z1"], st: {} },
                { title: "控制面板 →「鏡頭光圈」轉到 ƒ1.48", body: "光圈開到最大。", tip: "", hint: ["dial"], st: { ap: "1.48", dial: "ap" } },
                { title: "控制面板 →「夜間模式」轉到最長", body: "極光很亮或動很快時，改短一點，形狀才清楚。", tip: "", hint: ["dial"], st: { ap: "1.48", night: "max", dial: "night" } },
                { title: "控制面板 →「對焦」→ 主相機，轉到最遠", body: "手動對焦到無限遠，星星和極光才清楚。", tip: "", hint: ["dial"], st: { ap: "1.48", night: "max", af: "MF", focusPos: 16, dial: "focus" } },
                { title: "計時器選 3 秒，按快門，倒數完前不要動", body: "", tip: "地上有雪或湖面的話，放進前景會更漂亮。", hint: ["shutter"], st: { ap: "1.48", night: "max", af: "MF", focusPos: 16, timer: 3 } }
            ]
        }
    ];

    const api = { BASE, SCENES };
    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    } else {
        root.PhotoGuideScenes = api;
    }
})(typeof window !== "undefined" ? window : globalThis);
