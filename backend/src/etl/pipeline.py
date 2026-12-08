import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock

import httpx

from backend.src.db.neon import NeonDBClient
from backend.src.etl.classifier import calculate_hot_score
from backend.src.scraper.feeds import SOURCES, fetch_feed
from backend.src.scraper.reader import warm_detail

logger = logging.getLogger(__name__)
_crawl_lock = Lock()


class ETLPipeline:
    def __init__(self):
        self.db_client = NeonDBClient()

    def run(self, limit: int = 20) -> int:
        """Fetch up to limit articles per publisher, retaining successful batches."""
        if not _crawl_lock.acquire(blocking=False):
            logger.info("Feed refresh already running")
            return 0
        try:
            written = 0
            with httpx.Client(timeout=12, follow_redirects=True, headers={"User-Agent": "VietNews/1.0"}) as client:
                with ThreadPoolExecutor(max_workers=4) as pool:
                    jobs = {pool.submit(fetch_feed, client, source, limit): source for source in SOURCES}
                    for job in as_completed(jobs):
                        source = jobs[job]
                        try:
                            articles = job.result()
                        except (httpx.HTTPError, ValueError, SyntaxError) as error:
                            logger.warning("Skipping feed %s: %s", source.id, error)
                            continue
                        for article in articles:
                            article["hot_score"] = calculate_hot_score(article)
                        count = self.db_client.insert_feed_articles(articles)
                        if articles:
                            # Publish the feed first, then prepare the landing story for this source.
                            pool.submit(warm_detail, articles[0])
                        written += count
                        logger.info("Feed %s: %d current, %d new", source.id, len(articles), count)
            return written
        finally:
            _crawl_lock.release()
