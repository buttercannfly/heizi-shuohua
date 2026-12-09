CREATE TABLE IF NOT EXISTS roast_cache (
  url_hash TEXT PRIMARY KEY,
  report_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
