"""Read the public article selected by a reader, using publisher-specific body markup."""
from functools import lru_cache
from time import monotonic
import unicodedata
from urllib.parse import urljoin, urlsplit

import httpx
from selectolax.parser import HTMLParser

from backend.src.scraper.feeds import SOURCES, canonical_link

# Restrict extraction to editorial paragraphs, excluding navigation and recommendations.
BODY = {
    "vietnamplus": ".article__body > p, .cms-body > h2, .cms-body > h3",
    "tuoitre": ".detail-content > p, .detail-content > h2, .detail-content > h3",
    "vnexpress": ".fck_detail > p.Normal, .fck_detail > h2, .fck_detail > h3",
    "bbc": "article [data-testid=rich-text] p, article [data-component=text-block] p, article [data-component=subheadline-block] h2",
    "dw": "article .rich-text > p, article .rich-text > h2",
}
LEAD = {
    "vietnamplus": ".article__sapo", "tuoitre": ".detail-sapo", "vnexpress": "p.description",
    "bbc": "article [data-component=introduction-block] p", "dw": "article .teaser-text",
}


# Search the lead image before body figures. Related-story lists also contain
# figures, so each selector is restricted to the publisher's editorial markup.
PHOTOS = {
    "vietnamplus": (".article__avatar img", ".article__body > figure img, .article__body img.cms-photo"),
    "tuoitre": (".detail-cover img", ".detail-content > figure img, .detail-content img[rel=lightbox]"),
    "vnexpress": (".fck_detail .fig-picture img, .fck_detail figure img",),
    "bbc": ("article figure picture img, article [data-component=image-block] img",),
    "dw": ("article > .content-area > figure img", "article .rich-text figure img"),
}


def image_url(raw: str | None, article_url: str) -> str:
    if not raw or not raw.strip():
        return ""
    try:
        absolute = urljoin(article_url, raw.strip())
        parts = urlsplit(absolute)
        return absolute if parts.scheme == "https" and parts.hostname else ""
    except ValueError:
        return ""


def article_photo(document: HTMLParser, source: str, url: str) -> dict:
    for selector in PHOTOS[source]:
        for node in document.css(selector):
            attrs = node.attributes
            for key in ("data-original", "data-src", "src"):
                photo = image_url(attrs.get(key), url)
                if photo:
                    return {"image": photo, "image_alt": plain(attrs.get("alt") or ""), "image_source": "article"}

    for attr, key in (("property", "og:image"), ("name", "twitter:image")):
        node = document.css_first(f'meta[{attr}="{key}"]')
        photo = image_url(node.attributes.get("content"), url) if node else ""
        if photo:
            alt = document.css_first(f'meta[{attr}="{key}:alt"]')
            return {"image": photo, "image_alt": plain(alt.attributes.get("content") or "") if alt else "",
                    "image_source": "metadata"}
    return {"image": "", "image_alt": "", "image_source": "none"}


def plain(text: str) -> str:
    return unicodedata.normalize("NFC", " ".join(text.split()))


def article_detail(html: bytes, source: str, url: str) -> dict:
    document = HTMLParser(html, detect_encoding=False, use_meta_tags=False)
    def meta(selector):
        node = document.css_first(selector)
        return (node.attributes.get("content") or "").strip() if node else ""

    lead = document.css_first(LEAD[source])
    intro = plain(lead.text() if lead else "") or plain(meta('meta[property="og:description"]') or meta('meta[name="description"]'))
    seen = {intro, ""}
    blocks = []
    for node in document.css(BODY[source]):
        text = plain(node.text())
        if text not in seen:
            blocks.append({"kind": "heading" if node.tag.startswith("h") else "paragraph", "text": text})
            seen.add(text)
    return {"intro": intro, "blocks": blocks, **article_photo(document, source, url)}


def fetch_detail(article: dict) -> dict:
    return _cached_detail(article.get("source", "vietnamplus"), article["source_url"], int(monotonic() // 900))


@lru_cache(maxsize=256)
def _cached_detail(source_id: str, url: str, window: int) -> dict:
    source = next((s for s in SOURCES if s.id == source_id), None)
    if not source:
        raise ValueError("Unknown publisher")
    with httpx.Client(timeout=8, headers={"User-Agent": "VietNews/1.0"}) as client:
        return read_publisher_page(client, source, url)


def read_publisher_page(client, source, url, *, archive=None, due=None):
    try:
        resolved, raw = download_page(client, source, url)
    except (httpx.HTTPError, ValueError):
        cached = archive.recover_page(source.id, url, due) if archive else None
        if not cached:
            raise
        input_id, resolved, raw = cached
    else:
        input_id = archive.capture(source.id, "page", url, raw, resolved_url=resolved) if archive else None
    detail = article_detail(raw, source.id, resolved)
    if input_id:
        detail["page_input_id"] = input_id
    return detail


def download_page(client, source, url):
    for _ in range(3):
        if not canonical_link(url, source):
            raise ValueError("Invalid publisher address")
        with client.stream("GET", url, follow_redirects=False) as response:
            if response.is_redirect:
                location = response.headers.get("location")
                if not location:
                    raise ValueError("Publisher redirect is missing a location")
                url = urljoin(url, location)
                continue
            response.raise_for_status()
            if "html" not in response.headers.get("content-type", "").lower():
                raise ValueError("Expected an article page")
            data = bytearray()
            for chunk in response.iter_bytes():
                data.extend(chunk)
                if len(data) > 4_000_000:
                    raise ValueError("Article page exceeds size limit")
            return url, bytes(data)
    raise ValueError("Too many publisher redirects")
