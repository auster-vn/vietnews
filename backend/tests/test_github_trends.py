from datetime import datetime, timedelta, timezone
import json
import os
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from backend.src.db.neon import NeonDBClient, JSONDBClient
from backend.src.db.migrations import run_migrations
from backend.src.etl.github_trends import parse_board, parse_total, parse_year_page, TrendStore


def test_parse_github_html():
    body = b'''<article class="Box-row"><h2><a href="/Owner/Project">Owner / Project</a></h2>
        <p>A public project</p><span itemprop="programmingLanguage">Rust</span>
        <a href="/Owner/Project/stargazers">1,200</a><a href="/Owner/Project/forks">34</a>
        <span>1 star today</span></article>'''
    repo, = parse_board(body, "day")
    assert repo == dict(full_name="Owner/Project", rank=1, description="A public project", language="Rust",
                        stars=1200, forks=34, gain=1)
    assert parse_board(body.replace(b"1 star today", b"2,310 stars this month"), "month")[0]["gain"] == 2310
    with pytest.raises(ValueError):
        parse_board(b"<html>Try again later</html>", "day")


@pytest.mark.parametrize("storage", ["local", "postgres"])
def test_trends_retries_rollover_and_api(storage, tmp_path, monkeypatch):
    if storage == "postgres":
        dsn = os.getenv("VIETNEWS_TEST_DATABASE_URL")
        if not dsn:
            pytest.skip("Requires disposable PostgreSQL database")
        monkeypatch.setenv("NEON_DATABASE_URL", dsn)
        run_migrations()
        db = NeonDBClient()
    else:
        db = JSONDBClient()
        db.file_path = str(tmp_path / "news.json")
    store = TrendStore(db)
    prefix = uuid4().hex
    def row(name, rank):
        return dict(full_name=prefix + "/" + name, rank=rank, stars=500, forks=20, language="Go", description="Some project", gain=3)
    today = datetime.now(timezone.utc).replace(hour=1,minute=0,second=0,microsecond=0)
    store.save("day", [row("old", 1)], today - timedelta(days=365))
    store.save("day", [row("b", 1), row("a", 2)], today - timedelta(days=364))
    store.save("month", [dict(row("a", 1), gain=1), dict(row("z", 2), gain=30)], today)
    store.save("day", [row("a", 1), row("c", 2)], today)
    later = today + timedelta(hours=1)
    for _ in range(2):
        store.save("day", [row("b", 1), row("a", 2)], later)
    # A slower, older request finishes last.
    store.save("day", [row("a", 1)], today)
    assert store.board("year")["items"] == []
    store.save("year", [dict(row("b", 1), gain=15), dict(row("a", 2), gain=900)], today)
    year = store.board("year")
    assert year["metric"] == "stars_gained"
    assert [(r["rank"], r["gain"]) for r in year["items"]] == [(1,900),(2,15)]
    assert [r["full_name"] for r in store.board("day")["items"]] == [prefix+"/a", prefix+"/b"]
    store.save("all", [dict(row("x", 1), stars=8000), dict(row("z", 2), stars=9000)], today)
    assert [r["stars"] for r in store.board("all")["items"]] == [9000,8000]
    assert store.board("month")["items"][0]["full_name"] == prefix+"/z"
    from backend.src.api import main
    monkeypatch.setattr(main, "db_client", db)
    client = TestClient(main.app)
    assert client.get("/api/github/trending?period=year").json() == year
    assert client.get("/api/github/trending?period=all").json()["metric"] == "total_stars"
    assert client.get("/api/github/trending?period=week").status_code == 422
    detail = client.get("/api/github/repos/"+prefix+"/A").json()
    assert detail["observed_days"] == 2 and len(detail["recent_daily_ranks"]) == 2
    assert client.get("/api/github/repos/"+prefix+"/missing").status_code == 404

def test_annual_source_reads_featured_and_table_metrics():
    html = """<section class="podium"><article><span class="card-rank">1</span>
        <a class="gh-link" href="https://github.com/a/one"></a><dl>
        <div><dt>1y</dt><dd>+11,000<small>all</small></dd></div>
        <div><dt>Stars</dt><dd>12,345</dd></div></dl></article></section>
        <table class="rank"><tr class="row"><td class="rank">2</td><td>
        <a class="gh-link" href="https://github.com/a/two"></a></td>
        <td class="stars">20,000</td><td data-label="1 year">+8,100</td></tr></table>"""
    rows = parse_year_page(html)
    assert [(r["full_name"], r["gain"], r["stars"]) for r in rows] == [
        ("a/one", 11000, 12345), ("a/two", 8100, 20000)]
    with pytest.raises(ValueError):
        parse_year_page(html.replace('data-label="1 year"', 'data-label="30 days"'))


def test_total_source_rejects_partial_search():
    with pytest.raises(ValueError):
        parse_total(json.dumps({"incomplete_results": True, "items": []}))
