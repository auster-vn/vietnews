CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS silver;
CREATE SCHEMA IF NOT EXISTS gold;

CREATE TABLE IF NOT EXISTS bronze.inputs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    kind TEXT NOT NULL,
    url TEXT NOT NULL,
    resolved_url TEXT,
    captured_at DOUBLE PRECISION NOT NULL,
    digest TEXT NOT NULL,
    payload BYTEA NOT NULL,
    item_limit INTEGER,
    state TEXT NOT NULL,
    item_count INTEGER
);
CREATE INDEX IF NOT EXISTS bronze_pending ON bronze.inputs(source, captured_at, id) WHERE state = 'pending';
CREATE INDEX IF NOT EXISTS bronze_last_feed ON bronze.inputs(source, captured_at DESC, id DESC) WHERE kind = 'feed';
CREATE INDEX IF NOT EXISTS bronze_recent_page ON bronze.inputs(source,url,captured_at DESC) WHERE kind='page';
CREATE INDEX IF NOT EXISTS bronze_input_age ON bronze.inputs(captured_at);
ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS feed_input_id TEXT;
ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS feed_captured_at DOUBLE PRECISION;

-- The renderer and older service instances still write to the same underlying table.
ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS manual_input_id TEXT;
CREATE OR REPLACE VIEW silver.articles AS SELECT * FROM public.articles;

CREATE OR REPLACE VIEW gold.reader_cards AS
SELECT id, source_url, title, summary, category, thumbnail_url, hot_score, published_at,
       rendered_image_url, is_rendered, image_width, image_height, updated_at, created_at, source, language,
       COALESCE(NULLIF(reader_detail->>'intro',''), NULLIF(summary,'')) AS reader_intro,
       COALESCE(NULLIF(reader_detail->>'image',''), NULLIF(thumbnail_url,''), rendered_image_url) AS reader_image,
       CASE WHEN NULLIF(reader_detail->>'image','') IS NOT NULL THEN reader_detail->>'image_alt' END AS reader_image_alt
FROM silver.articles
WHERE published_at BETWEEN NOW() - INTERVAL '3 days' AND NOW()
  AND length(trim(title)) > 0;
