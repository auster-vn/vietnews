import os
import psycopg2
import json
import uuid
import tempfile
from contextlib import nullcontext
from functools import wraps
from threading import RLock
from psycopg2.extras import Json, execute_values
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional

# Local clients share one file across API and scheduler threads.
_local_lock = RLock()


def renderer_write_guard():
    return nullcontext() if os.getenv("NEON_DATABASE_URL") else _local_lock


def serialized_write(method):
    @wraps(method)
    def wrapped(*args, **kwargs):
        with _local_lock:
            return method(*args, **kwargs)
    return wrapped


class JSONDBClient:
    def __init__(self):
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        self.file_path = os.path.join(base_dir, "vietnews.json")
        self._init_db()

    @serialized_write
    def _init_db(self):
        if not os.path.exists(self.file_path):
            self._write([])

    def _read(self) -> List[Dict[str, Any]]:
        with open(self.file_path, encoding="utf-8") as file:
            return json.load(file)

    def _write(self, data: List[Dict[str, Any]]):
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=os.path.dirname(self.file_path), delete=False) as file:
            try:
                json.dump(data, file, ensure_ascii=False)
                file.close()
                os.replace(file.name, self.file_path)
            finally:
                if os.path.exists(file.name):
                    os.unlink(file.name)

    @serialized_write
    def insert_feed_articles(self, articles):
        data = self._read()
        known = {row["source_url"]: row for row in data}
        changed = False
        now = datetime.now(timezone.utc).isoformat()
        added = 0
        for article in articles:
            existing = known.get(article["source_url"])
            if existing:
                stamp = article.get("feed_captured_at")
                if stamp is not None and (existing.get("feed_captured_at") or 0) > stamp:
                    continue
                updates = {field: article[field] for field in ("title", "summary", "thumbnail_url", "category", "published_at")
                           if article.get(field) and existing.get(field) != article[field]}
                if updates:
                    existing.update(updates, updated_at=now, reader_due_at=now)
                    changed = True
                if "hot_score" in article and existing.get("hot_score") != article["hot_score"]:
                    existing["hot_score"] = article["hot_score"]
                    changed = True
                if stamp is not None:
                    existing.update(feed_input_id=article["feed_input_id"], feed_captured_at=stamp)
                    changed = True
                continue
            data.append({**article, "id": str(uuid.uuid4()), "created_at": now, "updated_at": now,
                         "is_rendered": False, "rendered_image_url": None})
            known[article["source_url"]] = data[-1]
            added += 1
        if added or changed:
            self._write(data)
        return added

    def pending_reader_articles(self, source):
        now = datetime.now(timezone.utc)
        pending = []
        for row in self._read():
            if row.get("source", "vietnamplus") != source:
                continue
            due = row.get("reader_due_at", "")
            # Completed rows from the previous extractor have no photo provenance.
            if due is None and "image_source" in (row.get("reader_detail") or {}):
                continue
            if due and datetime.fromisoformat(due) > now:
                continue
            try:
                published = datetime.fromisoformat(row["published_at"])
                if now - timedelta(days=3) <= published <= now:
                    pending.append(row)
            except (ValueError, TypeError):
                continue
        return sorted(pending, key=lambda row: datetime.fromisoformat(row["published_at"]), reverse=True)

    @serialized_write
    def save_reader_results(self, results):
        data = self._read()
        updates = {article_id: (detail, due, previous_due) for article_id, detail, due, previous_due in results}
        for row in data:
            if row["id"] in updates:
                detail, due, previous_due = updates[row["id"]]
                if row.get("reader_due_at") != previous_due:
                    continue
                if previous_due is None and "image_source" in (row.get("reader_detail") or {}):
                    continue
                if detail:
                    row["reader_detail"] = detail
                row["reader_due_at"] = due.isoformat() if due else None
        self._write(data)

    @serialized_write
    def upsert_article(self, article: Dict[str, Any]) -> None:
        data = self._read()
        now_str = datetime.now(timezone.utc).isoformat()
        
        found = False
        for item in data:
            if item["source_url"] == article["source_url"]:
                item["title"] = article["title"]
                item["summary"] = article["summary"]
                item["category"] = article["category"]
                item["thumbnail_url"] = article.get("thumbnail_url")
                item["hot_score"] = article.get("hot_score", 0)
                item["published_at"] = article["published_at"]
                item["updated_at"] = now_str
                if article.get("manual_input_id"):
                    item["manual_input_id"] = article["manual_input_id"]
                if "image_width" in article:
                    item["image_width"] = article.get("image_width")
                if "image_height" in article:
                    item["image_height"] = article.get("image_height")
                found = True
                break
                
        if not found:
            new_item = {
                "id": article.get("id") or str(uuid.uuid4()),
                "manual_input_id": article.get("manual_input_id"),
                "source_url": article["source_url"],
                "title": article["title"],
                "summary": article["summary"],
                "category": article["category"],
                "thumbnail_url": article.get("thumbnail_url"),
                "rendered_image_url": article.get("rendered_image_url"),
                "image_width": article.get("image_width"),
                "image_height": article.get("image_height"),
                "hot_score": article.get("hot_score", 0),
                "is_rendered": article.get("is_rendered", False),
                "published_at": article["published_at"],
                "created_at": now_str,
                "updated_at": now_str
            }
            data.append(new_item)
            
        self._write(data)

    def get_unrendered_articles(self, limit: int = 20) -> List[Dict[str, Any]]:
        data = self._read()
        filtered = [
            item for item in data 
            if not item.get("is_rendered", False)
        ]
        filtered.sort(key=lambda x: (x.get("hot_score", 0), x.get("created_at", "")), reverse=True)
        return filtered[:limit]

    def get_articles(self, hot: bool = False, category: str = None, limit: int = 20,
                     language: str = None, source: str = None, around: str = None) -> List[Dict[str, Any]]:
        data = self._read()
        now = datetime.now(timezone.utc)
        filtered = []
        for item in data:
            pub_at_str = item.get("published_at", "")
            try:
                pub_at_clean = pub_at_str.replace("Z", "+00:00")
                pub_at = datetime.fromisoformat(pub_at_clean)
                delta = now - pub_at
                # Automatically hide articles older than 3 days
                if not 0 <= delta.total_seconds() <= 3 * 24 * 3600 or not (item.get("title") or "").strip():
                    continue
            except (ValueError, TypeError, AttributeError):
                continue

            if hot and item.get("hot_score", 0) < 60:
                continue
            if category and item.get("category") != category:
                continue
            row = {"source": "vietnamplus", "language": "vi", **item}
            if (language and row["language"] != language) or (source and row["source"] != source):
                continue
            detail = row.pop("reader_detail", None) or {}
            row.pop("reader_due_at", None)
            row.pop("manual_input_id", None)
            row.pop("feed_input_id", None)
            row.pop("feed_captured_at", None)
            row.update(reader_intro=detail.get("intro") or row.get("summary") or None,
                       reader_image=detail.get("image") or row.get("thumbnail_url") or row.get("rendered_image_url"),
                       reader_image_alt=detail.get("image_alt") if detail.get("image") else None)
            filtered.append(row)

        def sort_key(row):
            date = datetime.fromisoformat(row["published_at"])
            return (row.get("hot_score", 0) if hot else 0, date.timestamp(), row["id"])
        filtered.sort(key=sort_key, reverse=True)
        if around:
            index = next((i for i, row in enumerate(filtered) if row["id"] == around), None)
            if index is None:
                return []
            start = index // limit * limit
            return filtered[start:start + limit]
        return filtered[:limit]

    def get_banner_articles(self) -> List[Dict[str, Any]]:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
        rows = [row for row in self.get_articles(limit=None)
                if row.get("is_rendered") and datetime.fromisoformat(row["published_at"]) >= cutoff]
        rows.sort(key=lambda row: (row.get("hot_score", 0), row.get("created_at", "")), reverse=True)
        return rows[:5]

    def get_article_by_id(self, id: str) -> Optional[Dict[str, Any]]:
        data = self._read()
        for item in data:
            if item["id"] == id:
                return item
        return None

    def get_article_by_url(self, url: str) -> Optional[Dict[str, Any]]:
        data = self._read()
        for item in data:
            if item["source_url"] == url:
                return item
        return None

    @serialized_write
    def delete_old_articles(self, days: int = 3) -> int:
        data = self._read()
        now = datetime.now(timezone.utc)
        retained = []
        deleted_count = 0
        for item in data:
            pub_at_str = item.get("published_at", "")
            try:
                pub_at_clean = pub_at_str.replace("Z", "+00:00")
                pub_at = datetime.fromisoformat(pub_at_clean)
                delta = now - pub_at
                if delta.total_seconds() <= days * 24 * 3600:
                    retained.append(item)
                else:
                    deleted_count += 1
            except Exception:
                retained.append(item)
        if deleted_count > 0:
            self._write(retained)
        return deleted_count



class NeonDBClient:
    def __init__(self):
        self.db_url = os.getenv("NEON_DATABASE_URL", "")
        if not self.db_url:
            self.local_client = JSONDBClient()
        else:
            self.local_client = None

    def _get_connection(self):
        url = self.db_url or "postgresql://localhost:5432/postgres"
        return psycopg2.connect(url)

    def insert_feed_articles(self, articles: list[dict]) -> int:
        if not articles:
            return 0
        if self.local_client:
            return self.local_client.insert_feed_articles(articles)
        conn = self._get_connection()
        try:
            with conn, conn.cursor() as cursor:
                return self.write_feed_rows(cursor, articles)
        finally:
            conn.close()

    @staticmethod
    def write_feed_rows(cursor, articles):
        columns = ("source_url", "title", "summary", "category", "thumbnail_url", "hot_score",
                   "published_at", "source", "language", "feed_input_id", "feed_captured_at")
        values = [tuple(article.get(key) for key in columns) for article in articles]
        changed = """(articles.title, articles.summary, articles.thumbnail_url, articles.category, articles.published_at)
                    IS DISTINCT FROM (EXCLUDED.title, COALESCE(NULLIF(EXCLUDED.summary,''), articles.summary),
                    COALESCE(EXCLUDED.thumbnail_url, articles.thumbnail_url), EXCLUDED.category, EXCLUDED.published_at)"""
        rows = execute_values(cursor, f"""
            INSERT INTO articles ({", ".join(columns)}) VALUES %s
            ON CONFLICT (source_url) DO UPDATE SET title=EXCLUDED.title,
                summary=COALESCE(NULLIF(EXCLUDED.summary,''), articles.summary),
                thumbnail_url=COALESCE(EXCLUDED.thumbnail_url, articles.thumbnail_url),
                category=EXCLUDED.category, published_at=EXCLUDED.published_at,
                hot_score=EXCLUDED.hot_score,
                feed_input_id=COALESCE(EXCLUDED.feed_input_id, articles.feed_input_id),
                feed_captured_at=COALESCE(EXCLUDED.feed_captured_at, articles.feed_captured_at),
                updated_at=CASE WHEN {changed} THEN NOW() ELSE articles.updated_at END,
                reader_due_at=CASE WHEN {changed} THEN NOW() ELSE articles.reader_due_at END
            WHERE articles.feed_captured_at IS NULL OR EXCLUDED.feed_captured_at IS NULL
               OR EXCLUDED.feed_captured_at >= articles.feed_captured_at
            RETURNING xmax = 0
        """, values, fetch=True)
        return sum(is_new for (is_new,) in rows)

    def pending_reader_articles(self, source):
        if self.local_client:
            return self.local_client.pending_reader_articles(source)
        conn = self._get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("""
                    SELECT id, source_url, thumbnail_url, reader_detail, reader_due_at
                    FROM articles WHERE source = %s
                      AND (reader_due_at <= NOW() OR (reader_due_at IS NULL
                           AND NOT (COALESCE(reader_detail, '{}'::jsonb) ? 'image_source')))
                      AND published_at BETWEEN NOW() - INTERVAL '3 days' AND NOW()
                    ORDER BY published_at DESC
                """, (source,))
                return [dict(id=str(row[0]), source_url=row[1], thumbnail_url=row[2], reader_detail=row[3], reader_due_at=row[4])
                        for row in cursor.fetchall()]
        finally:
            conn.close()

    def save_reader_results(self, results):
        if self.local_client:
            return self.local_client.save_reader_results(results)
        conn = self._get_connection()
        try:
            values = [(article_id, Json(detail) if detail else None, due, previous_due)
                      for article_id, detail, due, previous_due in results]
            with conn, conn.cursor() as cursor:
                execute_values(cursor, """
                    UPDATE articles AS a SET reader_detail = COALESCE(v.detail, a.reader_detail),
                                             reader_due_at = v.due
                    FROM (VALUES %s) AS v(id, detail, due, previous_due)
                    WHERE a.id = v.id AND a.reader_due_at IS NOT DISTINCT FROM v.previous_due
                      AND (v.previous_due IS NOT NULL OR NOT (COALESCE(a.reader_detail, '{}'::jsonb) ? 'image_source'))
                """, values, template="(%s::uuid,%s::jsonb,%s::timestamptz,%s::timestamptz)")
        finally:
            conn.close()

    def upsert_article(self, article: Dict[str, Any]) -> None:
        if self.local_client:
            return self.local_client.upsert_article(article)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            sql = """
                INSERT INTO articles (source_url, title, summary, category, thumbnail_url, hot_score, published_at, updated_at, image_width, image_height, manual_input_id)
                VALUES (%s, %s, %s, %s, %s, %s, %s, NOW(), %s, %s, %s)
                ON CONFLICT (source_url) DO UPDATE SET
                    title = EXCLUDED.title,
                    summary = EXCLUDED.summary,
                    category = EXCLUDED.category,
                    thumbnail_url = EXCLUDED.thumbnail_url,
                    hot_score = EXCLUDED.hot_score,
                    published_at = EXCLUDED.published_at,
                    manual_input_id = COALESCE(EXCLUDED.manual_input_id, articles.manual_input_id),
                    image_width = COALESCE(EXCLUDED.image_width, articles.image_width),
                    image_height = COALESCE(EXCLUDED.image_height, articles.image_height),
                    updated_at = NOW()
            """
            cursor.execute(sql, (
                article["source_url"],
                article["title"],
                article["summary"],
                article["category"],
                article.get("thumbnail_url"),
                article.get("hot_score", 0),
                article["published_at"],
                article.get("image_width"),
                article.get("image_height"), article.get("manual_input_id")
            ))
            conn.commit()
        finally:
            cursor.close()
            conn.close()

    def get_unrendered_articles(self, limit: int = 20) -> List[Dict[str, Any]]:
        if self.local_client:
            return self.local_client.get_unrendered_articles(limit)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            sql = """
                SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at, image_width, image_height
                FROM articles
                WHERE is_rendered = FALSE
                ORDER BY hot_score DESC, created_at DESC
                LIMIT %s
            """
            cursor.execute(sql, (limit,))
            rows = cursor.fetchall()
            articles = []
            for row in rows:
                articles.append({
                    "id": str(row[0]),
                    "source_url": row[1],
                    "title": row[2],
                    "summary": row[3],
                    "category": row[4],
                    "thumbnail_url": row[5],
                    "hot_score": row[6],
                    "published_at": row[7].isoformat() if hasattr(row[7], 'isoformat') else str(row[7]),
                    "image_width": row[8],
                    "image_height": row[9]
                })
            return articles
        finally:
            cursor.close()
            conn.close()

    def get_articles(self, hot: bool = False, category: str = None, limit: int = 20,
                     language: str = None, source: str = None, around: str = None) -> List[Dict[str, Any]]:
        if self.local_client:
            return self.local_client.get_articles(hot=hot, category=category, limit=limit, language=language, source=source, around=around)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            conditions = ["published_at >= NOW() - INTERVAL '3 days'"]
            params = []
            if hot:
                conditions.append("hot_score >= 60")
            if category:
                conditions.append("category = %s")
                params.append(category)
            if language:
                conditions.append("language = %s")
                params.append(language)
            if source:
                conditions.append("source = %s")
                params.append(source)
                
            sql = """
                SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at, rendered_image_url, is_rendered, image_width, image_height, updated_at, source, language,
                       reader_intro, reader_image, reader_image_alt
                FROM gold.reader_cards
            """
            where = " WHERE " + " AND ".join(conditions)
            order = ("hot_score DESC, " if hot else "") + "published_at DESC, id DESC"
            if around:
                # A shared link opens its chronological page within the same edition.
                sql = f"""
                    WITH pages AS (
                        SELECT id, (ROW_NUMBER() OVER (ORDER BY {order}) - 1) / %s AS page
                        FROM gold.reader_cards {where}
                    )
                """ + sql + """
                    JOIN pages USING (id)
                    WHERE page = (SELECT page FROM pages WHERE id = %s::uuid)
                """
                params = [limit, *params, around]
            else:
                sql += where
            sql += f" ORDER BY {order} LIMIT %s"
            params.append(limit)
            
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
            articles = []
            for row in rows:
                articles.append({
                    "id": str(row[0]),
                    "source_url": row[1],
                    "title": row[2],
                    "summary": row[3],
                    "category": row[4],
                    "thumbnail_url": row[5],
                    "hot_score": row[6],
                    "published_at": row[7].isoformat() if hasattr(row[7], 'isoformat') else str(row[7]),
                    "rendered_image_url": row[8],
                    "is_rendered": row[9],
                    "image_width": row[10],
                    "image_height": row[11],
                    "source": row[13], "language": row[14],
                    "reader_intro": row[15], "reader_image": row[16], "reader_image_alt": row[17],
                    "updated_at": row[12].isoformat() if row[12] and hasattr(row[12], 'isoformat') else (str(row[12]) if row[12] else None)
                })
            return articles
        finally:
            cursor.close()
            conn.close()

    def get_banner_articles(self) -> List[Dict[str, Any]]:
        if self.local_client:
            return self.local_client.get_banner_articles()
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            sql = """
                SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at, rendered_image_url, is_rendered, image_width, image_height, updated_at, source, language
                FROM gold.reader_cards
                WHERE is_rendered = TRUE AND published_at >= NOW() - INTERVAL '24 hours'
                ORDER BY hot_score DESC, created_at DESC
                LIMIT 5
            """
            cursor.execute(sql)
            rows = cursor.fetchall()
            articles = []
            for row in rows:
                articles.append({
                    "id": str(row[0]),
                    "source_url": row[1],
                    "title": row[2],
                    "summary": row[3],
                    "category": row[4],
                    "thumbnail_url": row[5],
                    "hot_score": row[6],
                    "published_at": row[7].isoformat() if hasattr(row[7], 'isoformat') else str(row[7]),
                    "rendered_image_url": row[8],
                    "is_rendered": row[9],
                    "image_width": row[10],
                    "image_height": row[11],
                    "source": row[13], "language": row[14],
                    "updated_at": row[12].isoformat() if row[12] and hasattr(row[12], 'isoformat') else (str(row[12]) if row[12] else None)
                })
            return articles
        finally:
            cursor.close()
            conn.close()

    def get_article_by_id(self, id: str) -> Optional[Dict[str, Any]]:
        if self.local_client:
            return self.local_client.get_article_by_id(id)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            sql = """
                SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at, rendered_image_url, is_rendered, image_width, image_height, updated_at, source, language, reader_detail
                FROM articles
                WHERE id = %s
            """
            cursor.execute(sql, (id,))
            row = cursor.fetchone()
            if not row:
                return None
            return {
                "id": str(row[0]),
                "source_url": row[1],
                "title": row[2],
                "summary": row[3],
                "category": row[4],
                "thumbnail_url": row[5],
                "hot_score": row[6],
                "published_at": row[7].isoformat() if hasattr(row[7], 'isoformat') else str(row[7]),
                "rendered_image_url": row[8],
                "is_rendered": row[9],
                "image_width": row[10],
                "image_height": row[11],
                "source": row[13], "language": row[14], "reader_detail": row[15],
                "updated_at": row[12].isoformat() if row[12] and hasattr(row[12], 'isoformat') else (str(row[12]) if row[12] else None)
            }
        finally:
            cursor.close()
            conn.close()

    def get_article_by_url(self, url: str) -> Optional[Dict[str, Any]]:
        if self.local_client:
            return self.local_client.get_article_by_url(url)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            sql = """
                SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at, rendered_image_url, is_rendered, image_width, image_height, updated_at, source, language
                FROM articles
                WHERE source_url = %s
            """
            cursor.execute(sql, (url,))
            row = cursor.fetchone()
            if not row:
                return None
            return {
                "id": str(row[0]),
                "source_url": row[1],
                "title": row[2],
                "summary": row[3],
                "category": row[4],
                "thumbnail_url": row[5],
                "hot_score": row[6],
                "published_at": row[7].isoformat() if hasattr(row[7], 'isoformat') else str(row[7]),
                "rendered_image_url": row[8],
                "is_rendered": row[9],
                "image_width": row[10],
                "image_height": row[11],
                "source": row[13], "language": row[14],
                "updated_at": row[12].isoformat() if row[12] and hasattr(row[12], 'isoformat') else (str(row[12]) if row[12] else None)
            }
        finally:
            cursor.close()
            conn.close()

    def delete_old_articles(self, days: int = 3) -> int:
        if self.local_client:
            return self.local_client.delete_old_articles(days)
            
        conn = self._get_connection()
        cursor = conn.cursor()
        try:
            threshold = datetime.now(timezone.utc) - timedelta(days=days)
            sql = "DELETE FROM articles WHERE published_at < %s;"
            cursor.execute(sql, (threshold,))
            deleted_count = cursor.rowcount
            conn.commit()
            return deleted_count
        finally:
            cursor.close()
            conn.close()

