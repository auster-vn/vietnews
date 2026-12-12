import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient

import threading

# Mock the database client and background task functions
@pytest.fixture(autouse=True)
def mock_thread(mocker):
    # Mock threading.Thread to run only crawler targets synchronously to avoid race conditions
    original_init = threading.Thread.__init__
    original_start = threading.Thread.start
    
    def mock_init(self, *args, **kwargs):
        original_init(self, *args, **kwargs)
    
    def mock_start(self):
        target = getattr(self, "_target", None)
        # Safely get target name (avoiding AttributeError on MagicMock)
        target_name = None
        if target is not None:
            try:
                target_name = getattr(target, "__name__", None)
            except Exception:
                pass
        
        is_our_target = False
        if target_name in ("run_crawl_and_render", "collect_details_and_render"):
            is_our_target = True
        elif isinstance(target, MagicMock) or (target is not None and "Mock" in type(target).__name__):
            is_our_target = True
            
        if is_our_target:
            args = getattr(self, "_args", ())
            kwargs = getattr(self, "_kwargs", {})
            target(*args, **kwargs)
        else:
            original_start(self)
            
    mocker.patch("threading.Thread.__init__", mock_init)
    mocker.patch("threading.Thread.start", mock_start)

@pytest.fixture
def mock_db(mocker):
    db_mock = MagicMock()
    mocker.patch("backend.src.api.main.BronzeStore")
    mocker.patch("backend.src.api.main.db_client", db_mock)
    return db_mock

@pytest.fixture
def mock_run_crawl(mocker):
    run_crawl_mock = MagicMock()
    mocker.patch("backend.src.api.main.run_crawl_and_render", run_crawl_mock)
    return run_crawl_mock

@pytest.fixture
def client(mocker):
    # We import inside fixture to allow mocker.patch to run first if necessary
    from backend.src.api.main import app
    return TestClient(app)

def test_get_articles_default(client, mock_db):
    mock_db.get_articles.return_value = [{"title": "Article 1"}]
    response = client.get("/api/articles")
    assert response.status_code == 200
    assert response.json() == [{"title": "Article 1"}]
    mock_db.get_articles.assert_called_once_with(hot=False, category=None, limit=20, language=None, source=None)

def test_get_articles_with_filters(client, mock_db):
    mock_db.get_articles.return_value = [{"title": "Hot Political Article"}]
    response = client.get("/api/articles?hot=true&category=chinh-tri&limit=5")
    assert response.status_code == 200
    assert response.json() == [{"title": "Hot Political Article"}]
    mock_db.get_articles.assert_called_once_with(hot=True, category="chinh-tri", limit=5, language=None, source=None)

def test_get_banner(client, mock_db):
    mock_db.get_banner_articles.return_value = [{"title": "Banner Article"}]
    response = client.get("/api/banner")
    assert response.status_code == 200
    assert response.json() == [{"title": "Banner Article"}]
    mock_db.get_banner_articles.assert_called_once()

def test_post_internal_crawl_unauthorized(client, mock_run_crawl, mocker):
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.post("/internal/crawl", headers={"X-Cron-Token": "wrong-secret"})
    assert response.status_code == 401
    mock_run_crawl.assert_not_called()

def test_post_internal_crawl_authorized(client, mock_run_crawl, mocker):
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.post("/internal/crawl", headers={"X-Cron-Token": "super-secret"})
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    # Verify that run_crawl_and_render was scheduled as a background task
    mock_run_crawl.assert_called_once()

def test_get_internal_crawl_authorized_token(client, mock_run_crawl, mocker):
    mock_run_crawl.reset_mock()
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.get("/internal/crawl?token=super-secret")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    mock_run_crawl.assert_called_once()

def test_get_internal_crawl_authorized_secret(client, mock_run_crawl, mocker):
    mock_run_crawl.reset_mock()
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.get("/internal/crawl?secret=super-secret")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    mock_run_crawl.assert_called_once()

def test_get_internal_crawl_authorized_header(client, mock_run_crawl, mocker):
    mock_run_crawl.reset_mock()
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.get("/internal/crawl", headers={"X-Cron-Token": "super-secret"})
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    mock_run_crawl.assert_called_once()

def test_get_internal_crawl_unauthorized(client, mock_run_crawl, mocker):
    mock_run_crawl.reset_mock()
    mocker.patch("os.getenv", return_value="super-secret")
    response = client.get("/internal/crawl", headers={"X-Cron-Token": "wrong-secret"})
    assert response.status_code == 401
    mock_run_crawl.assert_not_called()

def test_post_crawl_now_success(client, mock_db, mocker):
    # Mock scraper parsing
    mock_scraped = {
        "source_url": "https://www.vietnamplus.vn/chinh-tri/123.vnp",
        "title": "Crawl Now Article",
        "summary": "Tóm tắt.",
        "category": "chinh-tri",
        "thumbnail_url": "https://example.com/thumb.jpg",
        "published_at": "2026-06-24T00:00:00+07:00"
    }
    mock_scraper = MagicMock()
    mock_scraper.get_latest_articles.return_value = []
    mock_scraper.parse_article.return_value = mock_scraped
    mocker.patch("backend.src.api.main.VietnamPlusScraper", return_value=mock_scraper)
    
    # Mock network page request
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.text = "<html></html>"
    mocker.patch("httpx.get", return_value=mock_resp)
    
    # Mock DB returns article with rendered image URL sequentially
    mock_article_not_rendered = {
        **mock_scraped,
        "id": "123e4567-e89b-12d3-a456-426614174000",
        "is_rendered": False,
        "rendered_image_url": None
    }
    mock_article_rendered = {
        **mock_scraped,
        "id": "123e4567-e89b-12d3-a456-426614174000",
        "is_rendered": True,
        "rendered_image_url": "https://cloudinary.com/rendered.png"
    }
    mock_db.get_article_by_url.side_effect = [None, mock_article_not_rendered, mock_article_rendered]
    
    # Mock os.path.exists to return True for the renderer path
    mocker.patch("os.path.exists", return_value=True)

    # Mock subprocess run to simulate successful node rendering
    mock_sub = mocker.patch("subprocess.run")
    mock_sub.return_value = MagicMock(returncode=0)
    
    response = client.post("/api/articles/crawl-now", json={"url": "https://www.vietnamplus.vn/chinh-tri/123.vnp"})
    
    assert response.status_code == 200
    assert response.json()["rendered_image_url"] == "https://cloudinary.com/rendered.png"
    
    # Verify DB and rendering sub-processes were called
    mock_db.upsert_article.assert_called_once()
    mock_sub.assert_called_once()
    assert "--id" in mock_sub.call_args[0][0]

def test_post_crawl_now_invalid_url(client):
    response = client.post("/api/articles/crawl-now", json={"url": "https://other-domain.com/art1"})
    assert response.status_code == 400
    assert "VietnamPlus article URL" in response.json()["detail"]

def test_post_crawl_hot_now_success(client, mock_db, mocker):
    # Mock ETLPipeline
    mock_pipeline = MagicMock()
    mock_pipeline.run.return_value = 5
    mocker.patch("backend.src.api.main.ETLPipeline", return_value=mock_pipeline)

    # Mock os.path.exists to return True for the renderer path
    mocker.patch("os.path.exists", return_value=True)

    # Mock subprocess run to simulate rendering
    mock_sub = mocker.patch("subprocess.run")
    mock_sub.return_value = MagicMock(returncode=0)

    # Mock DB articles retrieval
    mock_articles = [{"title": "Hot Article 1", "is_rendered": True}]
    mock_db.get_articles.return_value = mock_articles

    response = client.post("/api/articles/crawl-hot-now")
    
    assert response.status_code == 200
    assert response.json() == mock_articles

    # Verify pipeline was run and rendering subprocess was executed
    mock_pipeline.collect_feeds.assert_called_once_with()
    mock_pipeline.collect_details.assert_called_once_with()
    mock_sub.assert_called_once()
    mock_db.get_articles.assert_called_once_with(hot=False, category=None, limit=50)

def test_health_check(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}

def test_post_cleanup_success(client, mock_db):
    mock_db.delete_old_articles.return_value = 5
    response = client.post("/api/articles/cleanup?days=5")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "deleted_count": 5}
    mock_db.delete_old_articles.assert_called_once_with(days=5)

def test_post_cleanup_invalid_days(client):
    response = client.post("/api/articles/cleanup?days=0")
    assert response.status_code == 422



def test_publisher_filter(client, mock_db):
    assert client.get("/api/articles?language=en&source=bbc").status_code == 200
    mock_db.get_articles.assert_called_once_with(hot=False, category=None, limit=20, language="en", source="bbc")
    assert client.get("/api/articles?language=vi&source=bbc").status_code == 422
    sources = client.get("/api/sources").json()
    assert {"id": "dw", "name": "DW", "language": "en"} in sources


def test_existing_cron_collects_every_recent_item_and_resumes_missing_details(client, mocker, tmp_path, monkeypatch):
    from datetime import datetime, timezone
    from xml.etree.ElementTree import Element, SubElement, tostring

    import httpx
    from backend.src.db.neon import JSONDBClient
    from backend.src.scraper.feeds import SOURCES

    db = JSONDBClient()
    db.file_path = str(tmp_path / "cron.json")
    db._init_db()
    monkeypatch.setenv("INTERNAL_CRON_SECRET", "fixture-token")
    mocker.patch("backend.src.etl.pipeline.NeonDBClient", return_value=db)
    mocker.patch("backend.src.api.scheduler.NeonDBClient", return_value=db)
    mocker.patch("backend.src.api.main.db_client", db)
    mocker.patch("backend.src.api.scheduler.render_articles")
    feeds = {source.feed_url: source for source in SOURCES}
    requests = []
    github_requests = []
    published = datetime.now(timezone.utc).isoformat()
    def respond(request):
        url = str(request.url)
        if url in feeds:
            source = feeds[url]
            root = Element("rss")
            channel = SubElement(root, "channel")
            for i in range(24 if source.id == "vietnamplus" else 1):
                item = SubElement(channel, "item")
                for tag, text in {
                    "link": f"https://{source.domains[0]}/story-{i}", "title": f"Headline {i}",
                    "pubDate": published, "description": "RSS description",
                }.items():
                    SubElement(item, tag).text = text
            return httpx.Response(200, content=tostring(root))
        if request.url.host == "github.com":
            github_requests.append(url)
            suffix = "today" if request.url.params["since"] == "daily" else "this month"
            return httpx.Response(200, text=f'<article class="Box-row"><h2><a href="/test/repo">repo</a></h2><span>42 stars {suffix}</span></article>')
        if request.url.host == "trendrepo.dev":
            github_requests.append(url)
            start = 51 if request.url.params.get("page") else 1
            table = "".join(f'<tr class="row"><td class="rank">{i}</td>'
                            f'<td><a class="gh-link" href="https://github.com/test/repo{i}">Repo</a></td>'
                            f'<td class="stars">20000</td><td data-label="1 year">+{1001-i}</td></tr>'
                            for i in range(start, start + 50))
            return httpx.Response(200, text=f'<table class="rank">{table}</table>')
        if request.url.host == "api.github.com":
            github_requests.append(url)
            return httpx.Response(200, json={"incomplete_results": False, "items": [
                {"full_name": f"test/repo{i}", "stargazers_count": 15000+i} for i in range(100)]})
        requests.append(url)
        if url.endswith("story-23") and requests.count(url) == 1:
            return httpx.Response(503)
        # A fixture containing the five supported publishers' editorial containers.
        html = ('<meta property="og:image" content="/cover.jpg"><meta property="og:description" content="Reader lead">'
                '<article><div class="article__body detail-content fck_detail rich-text" data-testid="rich-text">'
                '<p class="Normal">Full article paragraph.</p></div></article>')
        return httpx.Response(200, text=html, headers={"Content-Type": "text/html"})

    make_client = httpx.Client
    transport = httpx.MockTransport(respond)
    mocker.patch("backend.src.etl.pipeline.httpx.Client", side_effect=lambda **kw: make_client(transport=transport, **kw))
    assert client.get("/internal/crawl?secret=fixture-token").json() == {"status": "ok"}
    assert len(requests) == 28
    rows = db._read()
    assert len(rows) == 28
    retry = next(row for row in rows if row["source_url"].endswith("story-23"))
    assert retry["reader_due_at"] and not retry.get("reader_detail")
    ready = next(row for row in rows if row["source"] == "dw")
    assert ready["reader_due_at"] is None
    assert client.get(f"/api/articles/{ready['id']}/reader").json()["blocks"][0]["text"] == "Full article paragraph."
    preview, = client.get("/api/articles?source=dw").json()
    assert preview["reader_image"].endswith("/cover.jpg")
    assert preview["reader_intro"] == "Reader lead"
    assert "reader_detail" not in preview

    # A restart or repeat trigger skips completed records and honours the retry time.
    retry["reader_due_at"] = published
    db._write(rows)
    assert client.post("/internal/crawl", headers={"X-Cron-Token": "fixture-token"}).json() == {"status": "ok"}
    from backend.src.etl.github_trends import BOARD_URLS
    assert github_requests == [url for urls in BOARD_URLS.values() for url in urls]
    assert client.get("/api/github/trending?period=year").json()["items"][0]["gain"] == 1000
    assert client.get("/api/github/trending?period=all").json()["items"][0]["stars"] == 15099
    assert len(requests) == 29 and requests[-1] == retry["source_url"]
    assert all(row["reader_due_at"] is None for row in db._read())



def test_shared_story_opens_its_page_after_newer_articles_arrive(client, mocker, tmp_path):
    from datetime import datetime, timedelta, timezone
    from backend.src.db.neon import JSONDBClient

    db = JSONDBClient()
    db.file_path = str(tmp_path / "shared.json")
    db._init_db()
    now = datetime.now(timezone.utc)
    db.insert_feed_articles([{"title": f"Story {i}", "source": "vietnamplus", "language": "vi",
                              "category": "other", "summary": "", "source_url": f"https://www.vietnamplus.vn/{i}",
                              "published_at": (now - timedelta(minutes=i)).isoformat()} for i in range(110)])
    mocker.patch("backend.src.api.main.db_client", db)
    shared = db._read()[103]
    assert all(r["id"] != shared["id"] for r in client.get("/api/articles?language=vi&limit=100").json())
    params = {"language": "vi", "limit": 100, "around": shared["id"]}
    page = client.get("/api/articles", params=params).json()
    assert len(page) == 10 and page[3]["id"] == shared["id"]
    assert client.get("/api/articles", params={**params, "language": "en"}).json() == []
