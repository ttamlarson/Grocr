CREATE TABLE IF NOT EXISTS live_search_cache (
  query_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_live_search_cache_fetched ON live_search_cache(fetched_at);
