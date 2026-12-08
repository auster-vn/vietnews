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
    mocker.patch("backend.src.etl.pipeline.read_publisher_page", return_value={"intro": "Intro", "blocks": [{"kind": "paragraph", "text": "Content"}], "image": "https://example.com/photo.jpg", "image_alt": ""})
    assert pipeline.run() == 4
    assert pipeline.run() == 0
    assert [row["source"] for row in client.get_articles(language="en")] == ["dw"]
