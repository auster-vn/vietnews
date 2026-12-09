"""Snapshot the global GitHub Trending lists and count distinct UTC days on the daily list."""
from datetime import datetime, timedelta, timezone
import json
import logging
import re
from threading import Lock

import httpx
from selectolax.parser import HTMLParser

from backend.src.etl.bronze import BronzeStore

logger = logging.getLogger(__name__)
_refresh_lock = Lock()
REPO_PATH = re.compile(r"/([A-Za-z0-9-]+)/([A-Za-z0-9_.-]+)")
PERIODS = {"day": "daily", "month": "monthly"}


def parse_board(body, period):
    rows = []
    seen = set()
    for rank, card in enumerate(HTMLParser(body).css("article.Box-row"), 1):
        link = card.css_first("h2 a[href]")
        path = link.attributes.get("href", "") if link else ""
        match = REPO_PATH.fullmatch(path)
        if not match or match[2] in (".", "..") or path.lower() in seen:
            raise ValueError("Unexpected repository on GitHub Trending")
        seen.add(path.lower())

        def label(selector):
            node = card.css_first(selector)
            return " ".join(node.text(separator=" ", strip=True).split()) if node else ""

        def count(selector):
            value = label(selector).replace(",", "")
            return int(value) if value.isdecimal() else None

        suffix = "today" if period == "day" else "this month"
        gain = re.search(r"([\d,]+)\s+stars?\s+" + suffix, card.text(separator=" "))
        rows.append({"full_name": path[1:], "description": label("p"), "language": label('[itemprop="programmingLanguage"]'),
                     "stars": count('a[href$="/stargazers"]'), "forks": count('a[href$="/forks"]'),
                     "gain": int(gain[1].replace(",", "")) if gain else None, "rank": rank})
    if not rows:
        raise ValueError("GitHub Trending returned no repository cards")
    return rows


def create_trend_table(cursor, local=False):
    table = "github_trends" if local else "silver.github_trends"
    cursor.execute(f"""CREATE TABLE IF NOT EXISTS {table} (
        period TEXT NOT NULL, day TEXT NOT NULL, slug TEXT NOT NULL, captured DOUBLE PRECISION NOT NULL,
        position INTEGER NOT NULL, best INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(period, day, slug))""")
    cursor.execute(f"CREATE INDEX IF NOT EXISTS github_trends_latest ON {table}(period,captured)")
    cursor.execute(f"CREATE INDEX IF NOT EXISTS github_trends_slug ON {table}(slug,captured)")


class TrendStore:
    def __init__(self, db):
        self.archive = BronzeStore(db)
        self.table = "github_trends" if self.archive.local_path else "silver.github_trends"
        if self.archive.local_path:
            with self.archive.transaction() as cur:
                create_trend_table(cur, local=True)

    def save(self, period, rows, observed):
        day = observed.astimezone(timezone.utc).date()
        cutoff = (day - timedelta(days=364)).isoformat()
        with self.archive.transaction(claim=True) as cur:
            for row in rows:
                self.archive.execute(cur, f"""INSERT INTO {self.table} AS old
                    (period,day,slug,captured,position,best,data) VALUES (%s,%s,%s,%s,%s,%s,%s)
                    ON CONFLICT(period,day,slug) DO UPDATE SET
                    captured=CASE WHEN excluded.captured >= old.captured THEN excluded.captured ELSE old.captured END,
                    position=CASE WHEN excluded.captured >= old.captured THEN excluded.position ELSE old.position END,
                    best=CASE WHEN old.best < excluded.best THEN old.best ELSE excluded.best END,
                    data=CASE WHEN excluded.captured >= old.captured THEN excluded.data ELSE old.data END""",
                    (period, day.isoformat(), row["full_name"].lower(), observed.timestamp(),
                     row["rank"], row["rank"], json.dumps(row, ensure_ascii=False)))
            self.archive.execute(cur, f"DELETE FROM {self.table} WHERE day < %s", (cutoff,))

    def last_capture(self, period):
        with self.archive.transaction() as cur:
            return self.archive.execute(cur, f"SELECT MAX(captured) FROM {self.table} WHERE period=%s", (period,)).fetchone()[0]

    def board(self, period, today=None):
        with self.archive.transaction() as cur:
            if period == "year":
                day = today or datetime.now(timezone.utc).date()
                bounds = ((day - timedelta(days=364)).isoformat(), day.isoformat())
                scope = f"FROM {self.table} WHERE period='day' AND day BETWEEN %s AND %s"
                coverage, stamp = self.archive.execute(cur, f"SELECT COUNT(DISTINCT day),MAX(captured) {scope}", bounds).fetchone()
                rows = self.archive.execute(cur, f"""WITH seen AS (
                    SELECT data, slug, COUNT(*) OVER(PARTITION BY slug) AS days,
                    MIN(best) OVER(PARTITION BY slug) AS best,
                    ROW_NUMBER() OVER(PARTITION BY slug ORDER BY captured DESC) AS newest {scope})
                    SELECT data,days FROM seen WHERE newest=1 ORDER BY days DESC,best,slug LIMIT 100""", bounds).fetchall()
                items = [dict(json.loads(data), rank=i, days=days) for i, (data, days) in enumerate(rows, 1)]
            else:
                rows = self.archive.execute(cur, f"""SELECT data,captured FROM {self.table} WHERE period=%s
                    AND captured=(SELECT MAX(captured) FROM {self.table} WHERE period=%s) ORDER BY position""",
                    (period, period)).fetchall()
                coverage, stamp = None, rows[0][1] if rows else None
                items = [json.loads(data) for data, _ in rows]
        return {"period": period, "observed_days": coverage, "updated_at": iso(stamp), "items": items}

    def repository(self, name):
        with self.archive.transaction() as cur:
            row = self.archive.execute(cur, f"""SELECT data,captured FROM {self.table}
                WHERE slug=%s ORDER BY captured DESC LIMIT 1""", (name.lower(),)).fetchone()
            if not row:
                return None
            history = self.archive.execute(cur, f"""SELECT day,position FROM {self.table}
                WHERE slug=%s AND period='day' AND day >= %s ORDER BY day DESC""",
                (name.lower(), (datetime.now(timezone.utc).date() - timedelta(days=364)).isoformat())).fetchall()
        return dict(json.loads(row[0]), observed_at=iso(row[1]), observed_days=len(history),
                    recent_daily_ranks=[{"day": d, "rank": rank} for d, rank in history[:7]])


def iso(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat() if stamp is not None else None


def refresh_trends(db):
    if not _refresh_lock.acquire(blocking=False):
        return
    try:
        store = TrendStore(db)
        with httpx.Client(timeout=15, follow_redirects=True, headers={"User-Agent": "VietNews/1.0 (+https://github.com/auster-vn/vietnews)",
                                                                      "Accept-Language": "en"}) as client:
            for period, since in PERIODS.items():
                observed = datetime.now(timezone.utc)
                latest = store.last_capture(period)
                if latest and observed.timestamp() - latest < 3 * 3600 and iso(latest)[:10] == observed.date().isoformat():
                    continue
                url = f"https://github.com/trending?since={since}"
                try:
                    response = client.get(url)
                    response.raise_for_status()
                    store.archive.capture("github", "trending-" + period, url, response.content)
                    store.save(period, parse_board(response.content, period), observed)
                except (ValueError, httpx.HTTPError):
                    logger.exception("Could not refresh the GitHub %s board", period)
    finally:
        _refresh_lock.release()
