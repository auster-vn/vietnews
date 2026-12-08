import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from threading import Lock
from functools import cached_property

import httpx

from backend.src.db.neon import NeonDBClient
from backend.src.etl.bronze import BronzeStore
from backend.src.scraper.feeds import SOURCES, fetch_feed
from backend.src.scraper.reader import read_publisher_page

logger = logging.getLogger(__name__)
_feed_lock = Lock()
_detail_lock = Lock()


class ETLPipeline:
    def __init__(self):
        self.db_client = NeonDBClient()

    @cached_property
    def bronze(self):
        return BronzeStore(self.db_client)

    def run(self, limit: int | None = None) -> int:
        """Scheduled runs ingest the full recent feed and drain outstanding article detail work."""
        written = self.collect_feeds(limit)
        self.collect_details()
        return written

    def collect_details(self):
        # A concurrent cron call can add rows while the first pass is running.
        # Snapshot the remaining work after the previous pass has committed it.
        with _detail_lock, httpx.Client(timeout=10, headers={"User-Agent": "VietNews/1.0"}) as client:
            with ThreadPoolExecutor(max_workers=len(SOURCES)) as pool:
                jobs = [pool.submit(self._collect_details, client, source) for source in SOURCES]
                for job in as_completed(jobs):
                    job.result()

    def collect_feeds(self, limit=None):
        written = 0
        self.bronze.prune()
        with (
            _feed_lock,
            httpx.Client(timeout=10, follow_redirects=True, headers={"User-Agent": "VietNews/1.0"}) as client,
            ThreadPoolExecutor(max_workers=4) as pool,
        ):
            jobs = {pool.submit(fetch_feed, client, source): source for source in SOURCES}
            for job in as_completed(jobs):
                source = jobs[job]
                try:
                    raw = job.result()
                except (httpx.HTTPError, ValueError, SyntaxError) as error:
                    logger.warning("Skipping feed %s: %s", source.id, error)
                else:
                    self.bronze.capture(source.id, "feed", source.feed_url, raw, limit)
                # A publisher outage must not strand an earlier successful download.
                written += self.bronze.promote(source)
        return written

    def _collect_details(self, client, source):
        # One sequential stream per publisher. Commit the first result immediately,
        # then checkpoint in batches so a restart can resume unfinished articles.
        results = []
        for index, article in enumerate(self.db_client.pending_reader_articles(source.id)):
            detail = None
            due = datetime.now(timezone.utc) + timedelta(hours=1)
            try:
                page = read_publisher_page(client, source, article["source_url"], archive=self.bronze,
                                           due=article.get("reader_due_at"))
                detail = {"intro": "", "image": "", "image_alt": "", "blocks": [], **(article.get("reader_detail") or {})}
                detail.update({key: page[key] for key in ("intro", "blocks") if page[key]})
                # A later partial page need not replace a previously verified article photo.
                if page["image"] and (page["image_source"] == "article" or detail.get("image_source") != "article"):
                    detail.update({key: page[key] for key in ("image", "image_alt", "image_source")})
                if page.get("page_input_id"):
                    detail["page_input_id"] = page["page_input_id"]
                detail.setdefault("image_source", "legacy" if detail["image"] else "none")
                if detail.get("blocks"):
                    if not detail.get("intro"):
                        detail["intro"] = next((b["text"] for b in detail["blocks"] if b["kind"] == "paragraph"), "")
                    if detail.get("intro") and (detail.get("image") or article.get("thumbnail_url")):
                        due = None
            except (httpx.HTTPError, ValueError) as error:
                logger.info("Retrying %s article %s later: %s", source.id, article["id"], type(error).__name__)
            if detail and not (detail["intro"] or detail["blocks"] or detail["image"]):
                detail = None
            results.append((article["id"], detail, due, article.get("reader_due_at")))
            if index == 0 or len(results) == 8:
                self.db_client.save_reader_results(results)
                results.clear()
        if results:
            self.db_client.save_reader_results(results)
