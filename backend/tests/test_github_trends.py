from datetime import datetime, timedelta, timezone
import os
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from backend.src.db.neon import NeonDBClient, JSONDBClient
from backend.src.db.migrations import run_migrations
from backend.src.etl.github_trends import parse_board, TrendStore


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
    store.save("month", [row("z", 1)], today)
    store.save("day", [row("a", 1), row("c", 2)], today)
    later = today + timedelta(hours=1)
    for _ in range(2):
        store.save("day", [row("b", 1), row("a", 2)], later)
    # A slower, older request finishes last.
    store.save("day", [row("a", 1)], today)
    year = store.board("year")
    assert year["observed_days"] == 2
    assert [(r["full_name"].split("/")[1], r["days"]) for r in year["items"]] == [("a",2),("b",2),("c",1)]
    assert [r["full_name"] for r in store.board("day")["items"]] == [row("b",1)["full_name"], row("a",2)["full_name"]]
    assert store.board("month")["items"][0]["full_name"] == prefix+"/z"
    from backend.src.api import main
    monkeypatch.setattr(main, "db_client", db)
    client = TestClient(main.app)
    assert client.get("/api/github/trending?period=year").json() == year
    assert client.get("/api/github/trending?period=week").status_code == 422
    detail = client.get("/api/github/repos/"+prefix+"/A").json()
    assert detail["observed_days"] == 2 and len(detail["recent_daily_ranks"]) == 2
    assert client.get("/api/github/repos/"+prefix+"/missing").status_code == 404
