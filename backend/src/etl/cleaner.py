import unicodedata

from selectolax.parser import HTMLParser


def feed_text(text: str) -> str:
    if not text:
        return ""
    value = HTMLParser(text).text()
    return unicodedata.normalize("NFC", " ".join(value.split()))


def clean_summary(text: str) -> str:
    """Short copy for the image renderer."""
    cleaned = feed_text(text)
    return cleaned[:277] + "..." if len(cleaned) > 280 else cleaned
