"""Durable source inputs. PostgreSQL in production, SQLite beside the local JSON store."""
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import gzip
import hashlib
import sqlite3
import time
from uuid import uuid4
from xml.etree.ElementTree import ParseError

from backend.src.etl.classifier import calculate_hot_score
from backend.src.scraper.feeds import SOURCES, parse_feed


class BronzeStore:
    def __init__(self, db):
        self.db = db
        local = getattr(db, "local_client", db)
        self.local_path = local.file_path + ".bronze.sqlite3" if local is not None else None
        self.table = "inputs" if self.local_path else "bronze.inputs"
        if self.local_path:
            with self.transaction() as cursor:
                cursor.execute("""CREATE TABLE IF NOT EXISTS inputs (
                    id TEXT PRIMARY KEY, source TEXT, kind TEXT, url TEXT, resolved_url TEXT, captured_at REAL,
                    digest TEXT, payload BLOB, item_limit INTEGER, state TEXT, item_count INTEGER)""")
                cursor.execute("CREATE INDEX IF NOT EXISTS inputs_queue ON inputs(state, source, captured_at)")

    @contextmanager
    def transaction(self, *, claim=False):
        connection = sqlite3.connect(self.local_path, timeout=30) if self.local_path else self.db._get_connection()
        with closing(connection), connection, closing(connection.cursor()) as cursor:
            if claim and self.local_path:
                cursor.execute("BEGIN IMMEDIATE")
            yield cursor

    def execute(self, cursor, sql, args=()):
        cursor.execute(sql.replace("%s", "?") if self.local_path else sql, args)
        return cursor

    def capture(self, source, kind, url, body, limit=None, *, resolved_url=None):
        identifier = str(uuid4())
        compressed = gzip.compress(body, compresslevel=3)
        digest = hashlib.sha256(body).hexdigest()
        with self.transaction(claim=kind == "feed") as cur:
            if kind == "feed":
                if not self.local_path:
                    cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("vietnews-feed:" + source,))
                last = self.execute(cur, f"""SELECT id,digest,item_limit FROM {self.table}
                    WHERE source=%s AND kind='feed' ORDER BY captured_at DESC,id DESC LIMIT 1""", (source,)).fetchone()
                if last and (last[1], last[2]) == (digest, limit):
                    return last[0]
            values = (identifier, source, kind, url, resolved_url, time.time(), digest, compressed,
                      limit, "pending" if kind == "feed" else "archived")
            self.execute(cur, f"""INSERT INTO {self.table}
                (id,source,kind,url,resolved_url,captured_at,digest,payload,item_limit,state)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", values)
        return identifier

    def recover_page(self, source, url, due):
        if isinstance(due, str):
            due = datetime.fromisoformat(due)
        since = due.timestamp() if due else time.time() - 3 * 86400
        with self.transaction() as cur:
            row = self.execute(cur, f"""SELECT id,resolved_url,payload FROM {self.table}
                WHERE kind='page' AND source=%s AND url=%s AND captured_at >= %s
                ORDER BY captured_at DESC LIMIT 1""", (source, url, since)).fetchone()
        return (row[0], row[1] or url, gzip.decompress(row[2])) if row else None

    def promote(self, source):
        """Claim one snapshot at a time. Failed writes roll back and remain pending."""
        added = 0
        while True:
            with self.transaction(claim=True) as cur:
                if not self.local_path:
                    cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("vietnews-feed:" + source.id,))
                row = self.execute(cur, f"""SELECT id,captured_at,payload,item_limit FROM {self.table}
                    WHERE source=%s AND state='pending' ORDER BY captured_at,id LIMIT 1""", (source.id,)).fetchone()
                if not row:
                    return added
                identifier, stamp, compressed, limit = row
                observed = datetime.fromtimestamp(stamp, timezone.utc)
                try:
                    articles = parse_feed(gzip.decompress(compressed), source, limit, observed)
                except (ParseError, ValueError):
                    self.execute(cur, f"UPDATE {self.table} SET state='rejected' WHERE id=%s", (identifier,))
                    continue
                for article in articles:
                    article.update(feed_input_id=identifier, feed_captured_at=stamp,
                                   hot_score=calculate_hot_score(article, now=observed))
                if self.local_path:
                    added += self.db.insert_feed_articles(articles)
                elif articles:
                    added += self.db.write_feed_rows(cur, articles)
                self.execute(cur, f"UPDATE {self.table} SET state='processed',item_count=%s WHERE id=%s",
                             (len(articles), identifier))

    def replay_feed(self, identifier):
        with self.transaction() as cur:
            row = self.execute(cur, f"SELECT source FROM {self.table} WHERE id=%s AND kind='feed'",
                               (identifier,)).fetchone()
            if not row:
                raise ValueError("Unknown or expired Bronze feed snapshot")
            source = next(s for s in SOURCES if s.id == row[0])
            self.execute(cur, f"UPDATE {self.table} SET state='pending' WHERE id=%s", (identifier,))
        return self.promote(source)

    def prune(self):
        with self.transaction() as cur:
            self.execute(cur, f"DELETE FROM {self.table} WHERE captured_at < %s AND state <> 'pending'",
                         (time.time() - 3 * 86400,))

    def status(self):
        with self.transaction() as cur:
            cur.execute(f"""SELECT source,kind,state,COUNT(*),MAX(captured_at) FROM {self.table}
                            GROUP BY source,kind,state ORDER BY source,kind,state""")
            inputs = [{"source": s, "kind": k, "state": state, "count": n,
                       "latest": datetime.fromtimestamp(t, timezone.utc).isoformat()}
                      for s, k, state, n, t in cur.fetchall()]
            if self.local_path:
                local = getattr(self.db, "local_client", self.db)
                silver = len(local._read())
                gold = len(local.get_articles(limit=silver or 1))
            else:
                cur.execute("SELECT (SELECT count(*) FROM silver.articles), (SELECT count(*) FROM gold.reader_cards)")
                silver, gold = cur.fetchone()
        return {"bronze": inputs, "silver": {"articles": silver}, "gold": {"reader_cards": gold}}
