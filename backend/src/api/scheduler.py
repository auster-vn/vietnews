from apscheduler.schedulers.background import BackgroundScheduler
from datetime import datetime, timezone
import subprocess
import os
import logging
from backend.src.etl.github_trends import refresh_trends
from backend.src.etl.pipeline import ETLPipeline
from backend.src.db.neon import NeonDBClient, renderer_write_guard
from pathlib import Path

logger = logging.getLogger("scheduler")
scheduler = BackgroundScheduler()

def render_articles(article_id=None):
    root = Path(__file__).resolve().parents[3]
    script = root / "renderer" / "dist" / "run.js"
    if not os.path.exists(script):
        logger.warning("Renderer unavailable: %s", script)
        return
    command = ["node", str(script)]
    if article_id:
        command.extend(["--id", article_id])
    # The local renderer also performs a read/modify/write of the JSON database.
    with renderer_write_guard():
        result = subprocess.run(command, cwd=root, capture_output=True, text=True)
    if result.returncode:
        logger.error("Renderer failed: %s", result.stderr)


def refresh_github():
    refresh_trends(NeonDBClient())


def run_crawl_and_render():
    try:
        NeonDBClient().delete_old_articles(days=3)
        count = ETLPipeline().run()
        logger.info("Saved %d new feed articles and processed pending reader details", count)
        render_articles()
    except Exception:
        logger.exception("Scheduled crawl failed")
    refresh_github()


def refresh_feeds():
    ETLPipeline().run()


def start_scheduler():
    if not scheduler.running:
        scheduler.add_job(refresh_feeds, "interval", minutes=20, id="feed_refresh",
                          next_run_time=datetime.now(timezone.utc), replace_existing=True, coalesce=True)
        scheduler.add_job(run_crawl_and_render, "interval", hours=6, id="crawl_job", replace_existing=True)
        scheduler.add_job(refresh_github, "interval", hours=3, id="github_trending",
                          next_run_time=datetime.now(timezone.utc), replace_existing=True, coalesce=True)
        scheduler.start()
        logger.info("Background scheduler started successfully.")

def shutdown_scheduler():
    if scheduler.running:
        scheduler.shutdown()
        logger.info("Background scheduler shut down successfully.")
