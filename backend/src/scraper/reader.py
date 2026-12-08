"""Read the public article selected by a reader, using publisher-specific body markup."""
import logging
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


def plain(text: str) -> str:
    return unicodedata.normalize("NFC", " ".join(text.split()))


def article_detail(html: bytes, source: str, url: str) -> dict:
    document = HTMLParser(html, detect_encoding=False, use_meta_tags=False)
    def meta(selector):
        node = document.css_first(selector)
        return (node.attributes.get("content") or "").strip() if node else ""

    lead = document.css_first(LEAD[source])
    intro = plain(lead.text() if lead else "") or plain(meta('meta[property="og:description"]') or meta('meta[name="description"]'))
    raw_image = meta('meta[property="og:image"]') or meta('meta[name="twitter:image"]')
    if not raw_image:
        image = document.css_first(".cms-body img, .detail-content img, .fck_detail img, article figure img")
        if image:
            raw_image = image.attributes.get("data-src") or image.attributes.get("src") or ""
    image_url = urljoin(url, raw_image) if raw_image else ""
    # Never render markup from a publisher or fetch publisher-supplied image URLs on the backend.
    if urlsplit(image_url).scheme != "https":
        image_url = ""
    seen = {intro, ""}
    blocks = []
    for node in document.css(BODY[source]):
        text = plain(node.text())
        if text not in seen:
            blocks.append({"kind": "heading" if node.tag.startswith("h") else "paragraph", "text": text})
            seen.add(text)
    return {"intro": intro, "blocks": blocks, "image": image_url, "image_alt": plain(meta('meta[property="og:image:alt"]'))}


def fetch_detail(article: dict) -> dict:
    return _cached_detail(article.get("source", "vietnamplus"), article["source_url"], int(monotonic() // 900))


@lru_cache(maxsize=256)
def _cached_detail(source_id: str, url: str, window: int) -> dict:
    source = next((s for s in SOURCES if s.id == source_id), None)
    if not source:
        raise ValueError("Unknown publisher")
    # Stored article addresses and redirects must both belong to the same publisher.
    with httpx.Client(timeout=8, headers={"User-Agent": "VietNews/1.0"}) as client:
        for _ in range(3):
            if not canonical_link(url, source):
                raise ValueError("Invalid publisher address")
            with client.stream("GET", url) as response:
                if response.is_redirect:
                    url = urljoin(url, response.headers["location"])
                    continue
                response.raise_for_status()
                if "html" not in response.headers.get("content-type", "").lower():
                    raise ValueError("Expected an article page")
                data = bytearray()
                for chunk in response.iter_bytes():
                    data.extend(chunk)
                    if len(data) > 4_000_000:
                        raise ValueError("Article page exceeds size limit")
                return article_detail(bytes(data), source.id, url)
    raise ValueError("Too many publisher redirects")

def warm_detail(article: dict) -> None:
    try:
        fetch_detail(article)
    except (httpx.HTTPError, ValueError) as error:
        logging.getLogger(__name__).info("Publisher detail unavailable for %s: %s", article["source"], type(error).__name__)
