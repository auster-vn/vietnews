import unicodedata

from selectolax.parser import HTMLParser


def feed_text(text: str, *, publisher_paragraphs: bool = False) -> str:
    if not text:
        return ""
    document = HTMLParser(text)
    # VietnamPlus appends an unlabelled list of related headlines after its lead.
    paragraphs = document.css("body > p") if publisher_paragraphs else []
    value = " ".join(p.text() for p in paragraphs) if paragraphs else document.text()
    return unicodedata.normalize("NFC", " ".join(value.split()))


def clean_summary(text: str) -> str:
    """Short copy for the image renderer."""
    cleaned = feed_text(text)
    return cleaned[:277] + "..." if len(cleaned) > 280 else cleaned
