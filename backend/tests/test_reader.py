from backend.src.scraper.reader import article_detail, fetch_detail
from backend.src.etl.cleaner import feed_text
from unittest.mock import patch

import httpx
import pytest


def test_reader_keeps_complete_visible_paragraphs_and_source_image():
    html = """<meta property="og:image" content="/anh.jpg"><div class="article__sapo">Điều chuyển</div>
        <div class="article__body"><p>Điều chuyển</p><p>Thông tin <b>thứ nhất</b>.</p>
        <figure><figcaption><p>Chú thích</p></figcaption></figure><p>Đoạn cuối.</p></div>"""
    result = article_detail(html.encode(), "vietnamplus", "https://www.vietnamplus.vn/tin.vnp")
    assert result["intro"] == "Điều chuyển"
    assert result["image"] == "https://www.vietnamplus.vn/anh.jpg"
    assert [b['text'] for b in result["blocks"]] == ["Thông tin thứ nhất.", "Đoạn cuối."]


def test_stored_feed_copy_has_no_card_length_limit():
    text = "Thông tin từ tòa soạn. " * 40
    assert feed_text(f"<p>{text}</p>") == text.strip()


def test_reader_rejects_redirect_outside_the_publisher():
    url = "https://www.dw.com/en/story"
    transport = httpx.MockTransport(lambda request: httpx.Response(302, headers={"location": "https://example.org/other"}))
    client = httpx.Client(transport=transport)
    with patch("backend.src.scraper.reader.httpx.Client", return_value=client), pytest.raises(ValueError):
        fetch_detail({"source": "dw", "source_url": url})
