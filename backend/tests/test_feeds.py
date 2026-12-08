from datetime import datetime, timezone

import pytest

from backend.src.scraper.feeds import SOURCES, parse_feed, publication_time

NOW = datetime(2026, 12, 8, 5, tzinfo=timezone.utc)


@pytest.mark.parametrize(("value", "lang"), [
    ("Tue, 08 Dec 2026 09:00:00 +07:00", "vi"),
    ("12/8/2026 9:00:00\u202fAM", "vi"),
    ("2026-12-08T02:00:00Z", "en"),
    ("Tue, 08 Dec 2026 02:00:00 GMT", "en"),
])
def test_publisher_dates(value, lang):
    assert publication_time(value, lang) == NOW.replace(hour=2)


def test_rdf_dedup_and_item_validation():
    source = next(source for source in SOURCES if source.id == "dw")
    def item(url, date="2026-12-08T02:00:00Z"):
        return f"<item><title>World news</title><link>{url}</link><dc:date>{date}</dc:date></item>"
    url = "https://www.dw.com/en/story/a-123"
    items = (item(url + "?maca=rss") + item(url) + item("https://elsewhere.test/story")
             + item(url + "old", "2026-11-01T00:00:00Z") + item(url + "invalid", "invalid"))
    feed = f'<rdf xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">{items}</rdf>'
    articles = parse_feed(feed.encode(), source, 20, NOW)
    assert [(a["source_url"], a["language"], a["source"]) for a in articles] == [(url, "en", "dw")]


def test_vietnamplus_uses_article_link_after_atom_metadata():
    article = "https://www.vietnamplus.vn/test-post123.vnp"
    xml = f"""<rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><item>
      <atom:link href="https://www.vietnamplus.vn/rss/home.rss"/>
      <link>{article}</link><title>Tiêu đề</title><category>Kinh tế</category>
      <pubDate>Tue, 08 Dec 2026 09:00:00 +07:00</pubDate>
      <description><![CDATA[<p>Đoạn đầu.</p><p>Đoạn kế tiếp.</p><ul><li><a href="/khac">Tin liên quan</a></li></ul>]]></description>
    </item></channel></rss>"""
    row, = parse_feed(xml.encode(), SOURCES[0], 10, NOW)
    assert (row["source_url"], row["category"]) == (article, "kinh-te")
    assert row["summary"] == "Đoạn đầu. Đoạn kế tiếp."



def test_feed_uses_embedded_photo_before_the_article_is_enriched():
    xml = """<rss><channel><item><link>https://vnexpress.net/story.html</link>
      <title>Tiêu đề</title><pubDate>Tue, 08 Dec 2026 09:00:00 +0700</pubDate>
      <description><![CDATA[<a href="/story.html"><img src="//i1-vnexpress.vnecdn.net/photo.jpg"></a>
      Đoạn giới thiệu của bài báo.]]></description></item></channel></rss>"""
    row, = parse_feed(xml.encode(), SOURCES[1], None, NOW)
    assert row["thumbnail_url"] == "https://i1-vnexpress.vnecdn.net/photo.jpg"
    assert row["summary"] == "Đoạn giới thiệu của bài báo."
