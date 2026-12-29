"""台鐵每日時刻表：向台鐵官方開放資料下載，整理成小份 JSON，全站每個日期一天最多下載一次。

- 來源：https://ods.trc.com.tw/ 的 railway_schedule（未來 60 天、每天約 2 MB，每天凌晨約 3:40 更新）。
- 快取在 tools-hub/data/時刻表/（不在 Git）。今天 4:00 之後下載過就直接用；下載失敗時回傳舊的並標 stale。
- compact() 也給 scripts/build_data.py 產生內建備援資料用，兩邊格式相同。

格式：{"date", "fetchedAt", "stale", "trains": [[車次, 車種, 順逆行(1順2逆), [站碼, 到, 開, 站碼, 到, 開, …]], …]}
時間是從當天 0 點起算的分鐘，跨過午夜繼續往上加（例如 1445）。
"""

import json
import re
import threading
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = "https://ods.trc.com.tw"
LIST_URL = BASE + "/tra-ods-web/ods/download/dataResource/railway_schedule/JSON/list"
CACHE = Path(__file__).resolve().parents[2] / "data/時刻表"
TAIPEI = timezone(timedelta(hours=8))
RETRY_SECONDS = 600      # 下載失敗後，十分鐘內不再試
CLASSES = {"1131": "區間", "1132": "區間快", "1107": "普悠瑪", "1102": "太魯閣"}

_lock = threading.Lock()
_failed = {}
_links = {"day": None, "map": {}}


def class_name(code):
    return CLASSES.get(code) or ("莒光" if code.startswith("111") else "自強" if code.startswith("110") else "其他")


def minutes(text):
    return int(text[:2]) * 60 + int(text[3:5])


def compact(raw):
    trains = []
    for item in raw["TrainInfos"]:
        stops, last = [], 0
        for stop in sorted(item["TimeInfos"], key=lambda row: int(row["Order"])):
            pair = []
            for field in ("ARRTime", "DEPTime"):
                value = minutes(stop[field])
                # 時間往回跳超過半天就是跨過午夜；小幅往回是資料誤差，不當成隔天。
                while value < last - 720:
                    value += 1440
                last = max(last, value)
                pair.append(value)
            stops += [stop["Station"], *pair]
        if len(stops) >= 6:
            trains.append([item["Train"], class_name(item["CarClass"]), int(item["LineDir"]), stops])
    if not trains:
        raise ValueError("沒有車次資料")
    return trains


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "transit-timetable/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def parse_links(page):
    return {f"{d[:4]}-{d[4:6]}-{d[6:]}": BASE + href
        for href, d in re.findall(r'<a[^>]+href="([^"]*exceptionDataResource/[0-9a-f]+)"[^>]*>\s*(\d{8})\.json', page)}


def links(day_key):
    if _links["day"] != day_key:
        found = parse_links(fetch(LIST_URL).decode("utf-8", "replace"))
        if not found:
            raise ValueError("找不到台鐵時刻表清單")
        _links.update(day=day_key, map=found)
    return _links["map"]


def get_day(date, now=None):
    if not re.fullmatch(r"20\d\d-[01]\d-[0-3]\d", date or ""):
        return 400, {"error": "日期格式要像 2026-12-29"}
    now = now or datetime.now(TAIPEI)
    # 官方凌晨更新，所以一天從 4:00 算起。
    day_key = (now - timedelta(hours=4)).strftime("%Y-%m-%d")
    path = CACHE / f"台鐵-{date}.json"
    with _lock:
        old = None
        if path.exists():
            try:
                old = json.loads(path.read_text("utf-8"))
            except ValueError:
                old = None
        if old and old["dayKey"] == day_key:
            return 200, {**old, "stale": False}
        error = "台鐵官方資料暫時讀不到"
        if time.time() - _failed.get(date, 0) > RETRY_SECONDS:
            try:
                url = links(day_key).get(date)
                if url:
                    raw = json.loads(fetch(url).decode("utf-8-sig"))
                    data = {"date": date, "dayKey": day_key, "fetchedAt": now.isoformat(timespec="seconds"), "trains": compact(raw)}
                    CACHE.mkdir(parents=True, exist_ok=True)
                    temporary = path.with_suffix(".tmp")
                    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
                    temporary.replace(path)
                    clean(day_key)
                    return 200, {**data, "stale": False}
                error = "台鐵還沒公布這一天的時刻表"
            except (OSError, ValueError, KeyError) as problem:
                print(f"台鐵時刻表下載失敗：{problem}")
            _failed[date] = time.time()
        if old:
            return 200, {**old, "stale": True}
        return 502, {"error": error}


def clean(day_key):
    """清掉兩天前的快取。"""
    limit = (datetime.strptime(day_key, "%Y-%m-%d") - timedelta(days=2)).strftime("%Y-%m-%d")
    for path in CACHE.glob("台鐵-*.json"):
        if path.stem[3:] < limit:
            path.unlink(missing_ok=True)
