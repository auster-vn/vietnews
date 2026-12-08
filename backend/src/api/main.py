from fastapi import FastAPI, HTTPException, Header, Response, status, Query
import threading
from fastapi.middleware.cors import CORSMiddleware
from typing import Literal, Optional
from uuid import UUID
from urllib.parse import urlsplit
import os
import subprocess
import httpx
from pydantic import BaseModel
from contextlib import asynccontextmanager
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

from backend.src.db.neon import NeonDBClient
from backend.src.api.scheduler import start_scheduler, shutdown_scheduler, run_crawl_and_render
from backend.src.scraper.feeds import SOURCES
from backend.src.scraper.reader import fetch_detail
from backend.src.scraper.vietnamplus import VietnamPlusScraper
from backend.src.etl.cleaner import clean_summary
from backend.src.etl.classifier import calculate_hot_score
from backend.src.etl.pipeline import ETLPipeline

db_client = NeonDBClient()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Automatically clean up database by deleting articles older than 3 days on startup
    try:
        deleted_count = db_client.delete_old_articles(days=3)
        print(f"Startup database cleanup: deleted {deleted_count} articles older than 3 days.")
    except Exception as e:
        print(f"Error doing database cleanup on startup: {e}")

    # Initialize background scheduler on startup
    start_scheduler()
    yield
    # Shutdown background scheduler on termination
    shutdown_scheduler()

app = FastAPI(
    title="VietNews API",
    description="Automated news parser and image rendering service API",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for all origins to allow Next.js app to fetch resources
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
async def health_check():
    """
    Simple health check endpoint used to keep the Render service awake.
    """
    return {"status": "ok"}

@app.get("/api/sources")
def get_sources():
    return [{"id": s.id, "name": s.name, "language": s.language} for s in SOURCES]


@app.get("/api/articles")
def get_articles(hot: bool = False, category: str = None, limit: int = Query(20, ge=1, le=100),
                 language: Literal["vi", "en"] | None = None, source: str | None = None):
    """Apply edition and publisher filters before taking the newest articles."""
    if source and not any(s.id == source and language in (None, s.language) for s in SOURCES):
        raise HTTPException(status_code=422, detail="Unknown source for this edition")
    return db_client.get_articles(hot=hot, category=category, limit=limit, language=language, source=source)


@app.get("/api/articles/{article_id}/reader")
def get_reader_detail(article_id: UUID):
    article = db_client.get_article_by_id(str(article_id))
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")
    try:
        return fetch_detail(article)
    except (httpx.HTTPError, ValueError):
        # The frontend still serves the stored RSS edition and retries on later visits.
        raise HTTPException(status_code=503, detail="Publisher article is temporarily unavailable")


@app.get("/api/banner")
async def get_banner():
    """
    Fetch the top 5 highest hot_score articles rendered in the last 24h.
    """
    try:
        articles = db_client.get_banner_articles()
        return articles
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.api_route("/internal/crawl", methods=["GET", "POST"])
async def trigger_crawl(
    x_cron_token: Optional[str] = Header(None, alias="X-Cron-Token"),
    token: Optional[str] = Query(None),
    secret: Optional[str] = Query(None)
):
    """
    Trigger the Scraper + ETL + Renderer loop in a daemon thread.
    Protected by the X-Cron-Token header, token query parameter, or secret query parameter.
    Returns 200 OK immediately with {"status": "ok"} so cron-job.org never times out.
    """
    cron_secret = os.getenv("INTERNAL_CRON_SECRET", "")
    
    provided_token = x_cron_token or token or secret
    
    if not cron_secret or provided_token != cron_secret:
        raise HTTPException(status_code=401, detail="Unauthorized")

    # Fire-and-forget: spawn a daemon thread so the 200 response is sent
    # immediately without waiting for the crawl (which takes ~60 seconds).
    # Using BackgroundTasks held the Uvicorn connection open until completion,
    # causing cron-job.org to time out and receive an error response.
    thread = threading.Thread(target=run_crawl_and_render, daemon=True)
    thread.start()
    return {"status": "ok"}

class CrawlRequest(BaseModel):
    url: str

@app.post("/api/articles/crawl-now")
def crawl_now(request: CrawlRequest):
    """
    Actively crawls a specific VietnamPlus article URL, runs the ETL pipeline, 
    triggers synchronous rendering, and returns the updated article JSON.
    """
    url = request.url.strip()
    
    # 1. Validate VietnamPlus URL domain
    try:
        parts = urlsplit(url)
        valid_url = (parts.scheme in ("https", "http") and parts.hostname in ("www.vietnamplus.vn", "vietnamplus.vn")
                     and not parts.username and not parts.password and not parts.port)
    except ValueError:
        valid_url = False
    if not valid_url:
        raise HTTPException(status_code=400, detail="Invalid URL. Only VietnamPlus article URLs are supported.")
        
    try:
        # Check if URL was already processed and has a completed graphic render
        existing = db_client.get_article_by_url(url)
        if existing and existing["is_rendered"]:
            return existing
            
        # 2. Download article page content
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        response = httpx.get(url, headers=headers, timeout=10.0)
        if response.status_code != 200:
            raise HTTPException(status_code=404, detail="Article page not found or unreachable.")
            
        # 3. Parse elements using VietnamPlusScraper
        scraper = VietnamPlusScraper()
        article_data = scraper.parse_article(url, response.text)
        if not article_data["title"]:
            raise HTTPException(status_code=422, detail="Failed to parse article details from webpage.")
            
        # 4. Clean summary and calculate score
        article_data["summary"] = clean_summary(article_data.get("summary", ""))
        article_data["hot_score"] = calculate_hot_score(article_data)
        
        # 5. Insert article metadata into Neon database
        db_client.upsert_article(article_data)
        
        # Retrieve the updated row containing the UUID
        article = db_client.get_article_by_url(url)
        if not article:
            raise HTTPException(status_code=500, detail="Failed to save article to database.")
            
        article_id = article["id"]
        
        # 6. Execute TS renderer subprocess for this specific UUID synchronously
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        run_js_path = os.path.join(base_dir, "renderer", "dist", "run.js")
        
        if os.path.exists(run_js_path):
            result = subprocess.run(
                ["node", run_js_path, "--id", article_id],
                cwd=base_dir,
                capture_output=True,
                text=True
            )
            if result.returncode != 0:
                print(f"Error rendering single article {article_id}: {result.stderr}")
        else:
            print(f"Renderer run script not found at: {run_js_path}")
            
        # 7. Fetch the final updated article
        updated_article = db_client.get_article_by_url(url)
        if not updated_article:
            raise HTTPException(status_code=500, detail="Failed to retrieve rendered article details.")
            
        return updated_article
        
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def run_batch_render_subprocess(run_js_path: str, base_dir: str):
    try:
        result = subprocess.run(
            ["node", run_js_path],
            cwd=base_dir,
            capture_output=True,
            text=True
        )
        if result.returncode != 0:
            print(f"Error executing background batch rendering: {result.stderr}")
        else:
            print(f"Background batch rendering finished: {result.stdout.strip()}")
    except Exception as e:
        print(f"Failed to execute background batch rendering subprocess: {e}")

@app.post("/api/articles/crawl-hot-now")
def crawl_hot_now():
    """
    Triggers an immediate scan of VietnamPlus homepage, runs ETL/NLP classification,
    schedules background TS rendering for newly found hot articles, and returns the updated article feed.
    """
    try:
        # 1. Run the ETL pipeline to pull the latest 20 articles from the homepage
        pipeline = ETLPipeline()
        pipeline.run(limit=20)
        
        # 2. Schedule background TS rendering subprocess for any unrendered hot articles
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        run_js_path = os.path.join(base_dir, "renderer", "dist", "run.js")
        
        if os.path.exists(run_js_path):
            thread = threading.Thread(
                target=run_batch_render_subprocess,
                args=(run_js_path, base_dir),
                daemon=True
            )
            thread.start()
        else:
            print(f"Renderer run script not found at: {run_js_path}")
            
        # 3. Retrieve the updated list of articles to update the feed immediately
        articles = db_client.get_articles(hot=False, category=None, limit=50)
        return articles
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/articles/cleanup")
async def cleanup_old_articles(days: int = Query(3, ge=1)):
    """
    Manually triggers database cleanup to delete articles older than X days.
    """
    try:
        deleted_count = db_client.delete_old_articles(days=days)
        return {"status": "ok", "deleted_count": deleted_count}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

