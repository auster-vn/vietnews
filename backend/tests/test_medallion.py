from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import gzip
import hashlib
import os
from uuid import uuid4

import pytest

from backend.src.db.migrations import run_migrations
from backend.src.db.neon import JSONDBClient, NeonDBClient
from backend.src.etl.bronze import BronzeStore
from backend.src.scraper.feeds import SOURCES


@pytest.mark.parametrize("storage", ["local", "postgres"])
def test_archive_recovery_replay_and_gold(storage, monkeypatch, tmp_path):
    if storage == "postgres":
        dsn = os.getenv("VIETNEWS_TEST_DATABASE_URL")
        if not dsn:
            pytest.skip("Set VIETNEWS_TEST_DATABASE_URL to a disposable PostgreSQL database")
        monkeypatch.setenv("NEON_DATABASE_URL", dsn)
        run_migrations()
        run_migrations()
        db = NeonDBClient()
    else:
        db = JSONDBClient()
        db.file_path = str(tmp_path / "articles.json")
        db._init_db()
    bronze = BronzeStore(db)
    source = SOURCES[1]
    url = "https://vnexpress.net/" + str(uuid4())
    published = datetime.now(timezone.utc).isoformat()
    def rss(title):
        return (f"<rss><item><title>{title}</title><link>{url}?utm_source=feed</link>"
                f"<description>Lead</description><pubDate>{published}</pubDate>"
                "<enclosure url='https://photo.example/full.jpg'/></item></rss>").encode()

    raw = rss("First")
    first = bronze.capture(source.id, "feed", source.feed_url, raw)
    assert bronze.capture(source.id, "feed", source.feed_url, raw) == first
    with bronze.transaction() as cur:
        digest, payload = bronze.execute(cur, f"SELECT digest,payload FROM {bronze.table} WHERE id=%s", (first,)).fetchone()
        assert gzip.decompress(payload) == raw and hashlib.sha256(raw).hexdigest() == digest

    method = "write_feed_rows" if storage == "postgres" else "insert_feed_articles"
    with monkeypatch.context() as failure:
        def interrupt(*args):
            raise RuntimeError("interrupted")
        failure.setattr(db, method, interrupt)
        with pytest.raises(RuntimeError):
            bronze.promote(source)
    restarted = BronzeStore(db)
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(restarted.promote, [source, source])) == 1
    original = db.get_article_by_url(url)
    second = bronze.capture(source.id, "feed", source.feed_url, rss("Corrected"))
    assert bronze.promote(source) == bronze.replay_feed(first) == 0
    current = db.get_article_by_url(url)
    assert current["title"] == "Corrected" and current["id"] == original["id"]
    card = next(r for r in db.get_articles(source=source.id, around=current["id"]) if r["id"] == current["id"])
    assert (card["reader_intro"], card["reader_image"]) == ("Lead", "https://photo.example/full.jpg")
    assert "feed_input_id" not in card and "reader_detail" not in card
    invalid = bronze.capture(source.id, "feed", source.feed_url, b"<broken")
    bronze.promote(source)
    with bronze.transaction() as cur:
        states = dict(bronze.execute(cur, f"SELECT id,state FROM {bronze.table} WHERE id IN (%s,%s)",
                                    (second, invalid)).fetchall())
    assert states == {second: "processed", invalid: "rejected"}
    assert bronze.status()["gold"]["reader_cards"] >= 1


def test_archived_page_survives_a_publisher_outage(tmp_path):
    import httpx
    from backend.src.scraper.reader import read_publisher_page

    db = JSONDBClient()
    db.file_path = str(tmp_path / "pages.json")
    archive = BronzeStore(db)
    source = SOURCES[1]
    url = "https://vnexpress.net/news-1"
    final = "https://vnexpress.net/section/news-1"
    raw = b'<article><div class="fck_detail"><figure><img src="photo.jpg"></figure><p class="Normal">Full body</p></div></article>'
    identifier = archive.capture(source.id, "page", url, raw, resolved_url=final)
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        detail = read_publisher_page(client, source, url, archive=archive)
    assert (detail["image"], detail["blocks"], detail["page_input_id"]) == (
        "https://vnexpress.net/section/photo.jpg", [{"kind": "paragraph", "text": "Full body"}], identifier)
