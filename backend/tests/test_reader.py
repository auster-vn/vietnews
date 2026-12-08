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



def test_vietnamplus_uses_article_photo_instead_of_cropped_social_preview():
    html = b'''<meta property="og:image" content="/social-1200x630.webp">
        <meta property="og:image:alt" content="Social caption">
        <article class="story"><figure class="story__thumb"><img src="/related.jpg"></figure></article>
        <figure class="article__avatar"><img class="cms-photo" src="/original-820x523.avif"
          alt="People walking in cold rain"></figure>
        <div class="article__body"><figure><img src="/second.jpg"></figure></div>'''
    result = article_detail(html, "vietnamplus", "https://www.vietnamplus.vn/weather.vnp")
    assert result["image"] == "https://www.vietnamplus.vn/original-820x523.avif"
    assert (result["image_source"], result["image_alt"]) == ("article", "People walking in cold rain")


def test_tuoitre_lightbox_original_takes_priority_over_resized_picture():
    html = b'''<div class="detail-content"><figure><img data-original="//cdn2.tuoitre.vn/full.jpg"
        src="/zoom/cropped.jpg" alt="Gold reserves"></figure></div>'''
    result = article_detail(html, "tuoitre", "https://tuoitre.vn/story.htm")
    assert result["image"] == "https://cdn2.tuoitre.vn/full.jpg"


def test_unusable_editorial_photo_allows_social_fallback():
    html = b'''<meta property="og:image" content="/preview.jpg">
        <meta property="og:image:alt" content="Preview">
        <figure class="article__avatar"><img src="data:image/gif;base64,R0lGODlhAQAB"></figure>'''
    result = article_detail(html, "vietnamplus", "https://www.vietnamplus.vn/story.vnp")
    assert (result["image"], result["image_alt"], result["image_source"]) == (
        "https://www.vietnamplus.vn/preview.jpg", "Preview", "metadata")
