"""Publisher-owned RSS feeds. One HTTP request supplies a batch of headlines."""
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from xml.etree import ElementTree

import httpx
from selectolax.parser import HTMLParser

from backend.src.etl.cleaner import feed_text

VI_TIME = timezone(timedelta(hours=7))


@dataclass(frozen=True)
class Source:
    id: str
    name: str
    language: str
    feed_url: str
    domains: tuple[str, ...]


SOURCES = (
    Source("vietnamplus", "VietnamPlus", "vi", "https://www.vietnamplus.vn/rss/home.rss", ("vietnamplus.vn",)),
    Source("vnexpress", "VnExpress", "vi", "https://vnexpress.net/rss/tin-moi-nhat.rss", ("vnexpress.net",)),
    Source("tuoitre", "Tuổi Trẻ", "vi", "https://tuoitre.vn/home.rss", ("tuoitre.vn",)),
    Source("bbc", "BBC News", "en", "https://feeds.bbci.co.uk/news/world/rss.xml", ("bbc.co.uk", "bbc.com")),
    Source("dw", "DW", "en", "https://rss.dw.com/rdf/rss-en-world", ("dw.com",)),
)

CATEGORIES = {
    "chính trị": "chinh-tri", "kinh tế": "kinh-te", "kinh doanh": "kinh-te",
    "thế giới": "the-gioi", "xã hội": "xa-hoi", "pháp luật": "xa-hoi",
    "giáo dục": "xa-hoi", "y tế": "xa-hoi", "thể thao": "the-thao",
    "khoa học": "khoa-hoc", "công nghệ": "khoa-hoc", "văn hóa": "van-hoa",
    "giải trí": "van-hoa",
}


def canonical_link(raw: str, source: Source) -> str:
    parts = urlsplit(raw.strip())
    host = parts.hostname or ""
    if parts.scheme not in ("http", "https") or not any(
        host == domain or host.endswith("." + domain) for domain in source.domains
    ):
        return ""
    if parts.username or parts.password or parts.port or not parts.path.strip("/"):
        return ""
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
             if not k.startswith("utm_") and k not in ("at_medium", "at_campaign", "maca")]
    return urlunsplit((parts.scheme, host, parts.path, urlencode(query), ""))


def publication_time(raw: str, language: str) -> datetime:
    try:
        date = datetime.fromisoformat(raw)
    except ValueError:
        try:
            date = parsedate_to_datetime(raw)
        except (ValueError, TypeError):
            date = datetime.strptime(raw, "%m/%d/%Y %I:%M:%S %p")
    if date.tzinfo is None:
        date = date.replace(tzinfo=VI_TIME if language == "vi" else timezone.utc)
    return date.astimezone(timezone.utc)


def parse_feed(xml: bytes, source: Source, limit: int | None, now: datetime) -> list[dict]:
    root = ElementTree.fromstring(xml)
    if root.tag.rsplit("}", 1)[-1].lower() not in ("rss", "rdf"):
        raise ValueError("Expected RSS or RDF")
    articles = {}
    for item in root.iterfind(".//{*}item"):
        title = (item.findtext("{*}title") or "").strip()
        raw_date = item.findtext("{*}pubDate") or item.findtext("{*}date") or ""
        try:
            url = canonical_link(item.findtext("link") or item.findtext("{http://purl.org/rss/1.0/}link") or "", source)
            published = publication_time(raw_date.strip(), source.language)
        except (ValueError, OverflowError):
            continue
        if not url or not title or url in articles or not now - timedelta(days=3) <= published <= now:
            continue
        image = item.findtext("thumb") or ""
        for tag in ("enclosure", "{http://search.yahoo.com/mrss/}thumbnail"):
            element = item.find(tag)
            if element is not None and element.get("type", "image/").startswith("image/"):
                image = element.get("url") or image
        description = item.findtext("{*}description") or ""
        if not image and "<img" in description.lower():
            photo = HTMLParser(description).css_first("img[data-src], img[src]")
            if photo:
                image = photo.attributes.get("data-src") or photo.attributes.get("src") or ""
        image = urljoin(url, image.strip()) if image.strip() else ""
        category = (item.findtext("{*}category") or "").strip().casefold()
        plain_title = " ".join(unicodedata.normalize("NFC", title).split())
        articles[url] = {
            "source_url": url, "source": source.id, "language": source.language,
            "title": plain_title, "summary": feed_text(description, publisher_paragraphs=source.id == "vietnamplus"),
            "published_at": published.isoformat(), "thumbnail_url": image if image.startswith("https://") else None,
            "category": "the-gioi" if source.language == "en" else CATEGORIES.get(category, "other"),
        }
    return sorted(articles.values(), key=lambda article: article["published_at"], reverse=True)[:limit]


def fetch_feed(client: httpx.Client, source: Source) -> bytes:
    with client.stream("GET", source.feed_url) as response:
        response.raise_for_status()
        body = bytearray()
        for chunk in response.iter_bytes():
            body.extend(chunk)
            if len(body) > 4_000_000:
                raise ValueError("Feed exceeds size limit")
    return bytes(body)
