#!/usr/bin/env python3
"""台鐵 60 天時刻表的合併檔（內建的 tra-data.js 與網站每天更新的 tra.json 共用同一種寫法）。

在 GitHub 上每天執行（github/transit-tra.yml）：python3 tra_book.py <tra.json>
只重抓最近 7 天、新公布的日期，再輪流重抓最久沒更新的 8 天，其他沿用檔案裡原本的，不用每天把 60 個大檔都抓一遍。
任何一個檔案抓不到就整個失敗、不寫檔，網站繼續用上一次的，下一次排程再試。
"""

import json
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tra_service  # noqa: E402

NEAR = 7
ROTATE = 8


def encode(days, codes):
    """days：{日期: tra_service.compact() 的車次}；codes：站碼清單，沒看過的站碼會加在後面。回傳 (日期清單, 車次)。

    站序用站碼清單的位置，到站是和前一站開車的差，開車是和到站的差；最後一欄是哪幾天有開（16 進位位元）。"""
    dates = sorted(days)
    index = {code: i for i, code in enumerate(codes)}
    unique = {}
    for i, day in enumerate(dates):
        for number, name, direction, stops in days[day]:
            flat, last = [], 0
            for code, arrive, depart in zip(stops[::3], stops[1::3], stops[2::3]):
                if code not in index:
                    index[code] = len(codes)
                    codes.append(code)
                flat += [index[code], arrive - last, depart - arrive]
                last = depart
            key = (number, name, direction, tuple(flat))
            unique[key] = unique.get(key, 0) | 1 << i
    return dates, [[number, name, direction, list(flat), format(bits, "x")] for (number, name, direction, flat), bits in unique.items()]


def decode(book):
    days = {day: [] for day in book["dates"]}
    for number, name, direction, flat, bits in book["trains"]:
        stops, last = [], 0
        for place, arrive, depart in zip(flat[::3], flat[1::3], flat[2::3]):
            arrive += last
            last = arrive + depart
            stops += [book["codes"][place], arrive, last]
        for i, day in enumerate(book["dates"]):
            if int(bits, 16) >> i & 1:
                days[day].append([number, name, direction, stops])
    return days


def choose(wanted, got):
    """這次要抓的日期：最近幾天、沒有的、最久沒更新的。got：{日期: 上次抓的日期}。"""
    first = wanted[:NEAR] + [day for day in wanted if day not in got]
    rest = sorted((day for day in wanted if day not in first), key=lambda day: (got[day], day))
    return sorted(set(first + rest[:ROTATE]))


def fetch(url, tries=3):
    for left in range(tries - 1, -1, -1):
        try:
            return tra_service.fetch(url)
        except OSError:
            if not left:
                raise
            time.sleep(20)


def refresh(book, now=None):
    now = now or datetime.now(tra_service.TAIPEI)
    today = now.date().isoformat()
    urls = tra_service.parse_links(fetch(tra_service.LIST_URL).decode("utf-8", "replace"))
    wanted = sorted(day for day in urls if day >= today)
    if today not in wanted:
        raise ValueError(f"台鐵清單沒有今天（{today}），清單共 {len(urls)} 天")
    days = decode(book)
    usual = max((len(trains) for trains in days.values()), default=0)
    got = {day: when for day, when in zip(book["dates"], book["got"])}
    for day in choose(wanted, got):
        started = time.time()
        trains = tra_service.compact(json.loads(fetch(urls[day]).decode("utf-8-sig")))
        if len(trains) < usual / 2:
            raise ValueError(f"{day} 只有 {len(trains)} 班，平常最多 {usual} 班，資料可能不完整，不更新")
        days[day], got[day] = trains, today
        print(f"{day}：{len(trains)} 班，{time.time() - started:.0f} 秒", flush=True)
    codes = list(book["codes"])
    dates, trains = encode({day: days[day] for day in wanted}, codes)
    return {"made": today, "madeAt": now.isoformat(timespec="seconds"), "codes": codes, "dates": dates, "got": [got[day] for day in dates], "trains": trains}


def dump(book):
    return json.dumps(book, ensure_ascii=False, separators=(",", ":"))


def main(path):
    book = json.loads(path.read_text("utf-8"))
    if book["made"] == datetime.now(tra_service.TAIPEI).date().isoformat() and "--force" not in sys.argv:
        print("今天已經更新過")
        return
    path.write_text(dump(refresh(book)), "utf-8")
    print(f"完成，{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
