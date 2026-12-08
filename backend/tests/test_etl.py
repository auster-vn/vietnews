import pytest
from unittest.mock import MagicMock
from datetime import datetime, timezone, timedelta
from backend.src.etl.cleaner import clean_summary
from backend.src.etl.classifier import calculate_hot_score
from backend.src.etl.pipeline import ETLPipeline

def test_clean_summary_strips_html():
    dirty = "<p>Bản tin <strong>quan trọng</strong> tối nay.</p>"
    assert clean_summary(dirty) == "Bản tin quan trọng tối nay."

def test_clean_summary_whitespace():
    dirty = "   Bản tin    rất  nhiều    khoảng  trắng.   "
    assert clean_summary(dirty) == "Bản tin rất nhiều khoảng trắng."

def test_clean_summary_caps_length():
    dirty = "A" * 500
    cleaned = clean_summary(dirty)
    assert len(cleaned) == 280
    assert cleaned.endswith("...")

def test_calculate_hot_score_fresh_political_news():
    # Fresh political news with a keyword "khẩn"
    now_iso = datetime.now(timezone.utc).isoformat()
    article = {
        "published_at": now_iso,
        "category": "chinh-tri",
        "title": "Bản tin khẩn về thời tiết"
    }
    score = calculate_hot_score(article)
    # Fresh: 40, Cat: 25, Keyword: 15. Total = 80
    assert score == 80

def test_calculate_hot_score_old_other_news():
    # 24 hours old, other category, no keyword boost
    old_time = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    article = {
        "published_at": old_time,
        "category": "other",
        "title": "Bản tin bình thường"
    }
    score = calculate_hot_score(article)
    # Freshness: 0, Cat: 5, Keyword: 0. Total = 5
    assert score == 5

def test_calculate_hot_score_clamped():
    # Fresh, chinh-tri, multiple keyword boosts, score should cap at 80 (since components max out at 40 + 25 + 15)
    now_iso = datetime.now(timezone.utc).isoformat()
    article = {
        "published_at": now_iso,
        "category": "chinh-tri",
        "title": "Nóng khẩn cấp chính thức công bố đột phá mới"
    }
    score = calculate_hot_score(article)
    assert score == 80

def test_run_retries_and_isolates_failed_publisher(mocker, tmp_path):
    from backend.src.db.neon import JSONDBClient
    from xml.etree.ElementTree import ParseError

    client = JSONDBClient()
    client.file_path = str(tmp_path / "articles.json")
    client._init_db()
    pipeline = ETLPipeline()
    pipeline.db_client = client
    def fetch(_, source, limit):
        if source.id == "bbc":
            raise ParseError("bad XML")
        return [{"source_url": "https://" + source.domains[0] + "/story", "source": source.id,
                 "language": source.language, "category": "other", "title": "Title", "summary": "",
                 "published_at": datetime.now(timezone.utc).isoformat(), "thumbnail_url": None}]
    mocker.patch("backend.src.etl.pipeline.fetch_feed", side_effect=fetch)
    mocker.patch("backend.src.etl.pipeline.httpx.Client")
    mocker.patch("backend.src.etl.pipeline.read_publisher_page", return_value={"intro": "Intro", "blocks": [{"kind": "paragraph", "text": "Content"}], "image": "https://example.com/photo.jpg", "image_alt": "", "image_source": "article"})
    assert pipeline.run() == 4
    assert pipeline.run() == 0
    assert [row["source"] for row in client.get_articles(language="en")] == ["dw"]



def test_completed_legacy_photo_is_refetched_once_and_a_stale_worker_cannot_replace_it(tmp_path, mocker):
    from backend.src.db.neon import JSONDBClient
    from backend.src.scraper.feeds import SOURCES

    db = JSONDBClient()
    db.file_path = str(tmp_path / "legacy.json")
    old = {"intro": "Lead", "blocks": [{"kind": "paragraph", "text": "Body"}],
           "image": "https://media.vietnamplus.vn/crop.webp", "image_alt": "Preview"}
    db._write([{"id": "one", "source": "vietnamplus", "source_url": "https://www.vietnamplus.vn/weather.vnp",
                "published_at": datetime.now(timezone.utc).isoformat(), "reader_detail": old, "reader_due_at": None}])
    fetch = mocker.patch("backend.src.etl.pipeline.read_publisher_page", return_value={
        **old, "image": "https://media.vietnamplus.vn/full.avif", "image_alt": "", "image_source": "article"})
    worker = ETLPipeline()
    worker.db_client = db
    worker._collect_details(None, SOURCES[0])
    worker._collect_details(None, SOURCES[0])
    fetch.assert_called_once()
    db.save_reader_results([("one", old, None, None)])
    assert db.get_article_by_id("one")["reader_detail"] == fetch.return_value

    # A later refresh may only see social metadata. Keep the verified photo and its own alt.
    row = db.get_article_by_id("one")
    row["reader_due_at"] = row["published_at"]
    db._write([row])
    fetch.return_value = {**old, "intro": "Updated lead", "image_source": "metadata"}
    worker._collect_details(None, SOURCES[0])
    saved = db.get_article_by_id("one")["reader_detail"]
    assert (saved["image"], saved["image_alt"], saved["intro"]) == (
        "https://media.vietnamplus.vn/full.avif", "", "Updated lead")
