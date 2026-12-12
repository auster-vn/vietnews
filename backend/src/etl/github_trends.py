"""Collect repository star rankings and retain the last successful snapshot of each board."""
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
YEAR_URL = "https://trendrepo.dev/?sort=gained&w=1y"
SEARCH_URL = "https://api.github.com/search/repositories?q=stars%3A%3E10000+fork%3Atrue&sort=stars&order=desc&per_page=100"
BOARD_URLS = {
    "day": ("https://github.com/trending?since=daily",),
    "month": ("https://github.com/trending?since=monthly",),
    "year": (YEAR_URL, YEAR_URL + "&page=2"),
    "all": (SEARCH_URL,),
}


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


def ranked(period, rows):
    metric = "stars" if period == "all" else "gain"
    measured = [r for r in rows if type(r.get(metric)) is int and r[metric] >= 0]
    measured.sort(key=lambda r: (-r[metric], r["full_name"].lower()))
    return [dict(r, rank=i) for i, r in enumerate(measured, 1)]


def parse_year_page(body):
    page = HTMLParser(body)

    def text(node, selector):
        element = node.css_first(selector)
        return element.text(separator=" ", strip=True) if element else ""

    def number(value):
        match = re.fullmatch(r"\+?([0-9][0-9,]*)(?:\s+all)?", value)
        if not match:
            raise ValueError("Invalid star count in the yearly board")
        return int(match[1].replace(",", ""))

    result = []
    for card in page.css(".podium article, table.rank tr.row"):
        link = card.css_first("a.gh-link")
        href = link.attributes.get("href", "") if link else ""
        path = href.removeprefix("https://github.com")
        if path == href or not REPO_PATH.fullmatch(path):
            raise ValueError("Invalid repository in the yearly board")
        if card.tag == "article":
            stats = {text(item, "dt"): text(item, "dd") for item in card.css("dl div")}
            gain, stars = stats.get("1y", ""), stats.get("Stars", "")
        else:
            gain, stars = text(card, 'td[data-label="1 year"]'), text(card, "td.stars")
        result.append(dict(full_name=path[1:], rank=int(text(card, ".card-rank, td.rank")),
                           gain=number(gain), stars=number(stars), forks=None,
                           language=text(card, ".meta").partition(" · ")[0], description=text(card, ".desc")))
    return result


def parse_total(body):
    payload = json.loads(body)
    if not isinstance(payload, dict) or payload.get("incomplete_results") is not False:
        raise ValueError("GitHub Search returned incomplete results")
    items = payload.get("items")
    if not isinstance(items, list) or len(items) != 100:
        raise ValueError("Expected 100 public repositories in the total-stars board")
    rows = []
    for item in items:
        if not isinstance(item, dict) or not REPO_PATH.fullmatch("/" + str(item.get("full_name", ""))):
            raise ValueError("Invalid repository in GitHub Search")
        if type(item.get("stargazers_count")) is not int or item["stargazers_count"] <= 10000:
            raise ValueError("Invalid star count in GitHub Search")
        rows.append(dict(full_name=item["full_name"], stars=item["stargazers_count"], gain=None,
                         forks=item.get("forks_count"), language=item.get("language") or "",
                         description=item.get("description") or ""))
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

    def board(self, period):
        with self.archive.transaction() as cur:
            rows = self.archive.execute(cur, f"""SELECT data,captured FROM {self.table} WHERE period=%s
                AND captured=(SELECT MAX(captured) FROM {self.table} WHERE period=%s)""",
                (period, period)).fetchall()
        # Older day/month snapshots stored GitHub's display order rather than the star rank.
        items = ranked(period, (json.loads(data) for data, _ in rows))
        return {"period": period, "observed_days": None, "metric": "total_stars" if period == "all" else "stars_gained",
                "updated_at": iso(rows[0][1]) if rows else None, "items": items}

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
            for period, urls in BOARD_URLS.items():
                observed = datetime.now(timezone.utc)
                latest = store.last_capture(period)
                if latest and observed.timestamp() - latest < 3 * 3600 and iso(latest)[:10] == observed.date().isoformat():
                    continue
                try:
                    rows = []
                    for url in urls:
                        response = client.get(url)
                        response.raise_for_status()
                        source = "trendrepo" if period == "year" else "github"
                        store.archive.capture(source, "trending-" + period, url, response.content)
                        if period == "year":
                            rows.extend(parse_year_page(response.content))
                        elif period == "all":
                            rows.extend(parse_total(response.content))
                        else:
                            rows.extend(parse_board(response.content, period))
                    if period == "year" and [row["rank"] for row in rows] != list(range(1, 101)):
                        raise ValueError("Incomplete annual ranking")
                    if len({row["full_name"].lower() for row in rows}) != len(rows):
                        raise ValueError("Duplicate repository across ranking rows")
                    rows = ranked(period, rows)
                    if not rows:
                        raise ValueError("No measured star counts for this period")
                    store.save(period, rows, observed)
                except (ValueError, httpx.HTTPError):
                    logger.exception("Could not refresh the GitHub %s board", period)
    finally:
        _refresh_lock.release()
