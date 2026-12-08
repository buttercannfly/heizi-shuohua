-- 黑子说话 Cloudflare D1 初始化迁移
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('web', 'repo', 'code', 'idea')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  view_token_hash TEXT NOT NULL,
  manage_token_hash TEXT NOT NULL,
  target_label TEXT NOT NULL,
  target_url TEXT,
  overall_score REAL NOT NULL,
  ai_slop_index INTEGER NOT NULL DEFAULT 0,
  stamp_text TEXT NOT NULL,
  survival_time TEXT NOT NULL,
  one_line_verdict TEXT NOT NULL,
  verdict_json TEXT NOT NULL,
  screenshots_json TEXT NOT NULL DEFAULT '[]',
  accurate_votes INTEGER NOT NULL DEFAULT 0,
  defend_votes INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_public_recent
  ON reports (visibility, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_public_score
  ON reports (visibility, overall_score ASC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_public_mode
  ON reports (visibility, mode, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
