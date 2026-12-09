-- Cloud Roast quota (1 free roast total) + Creem dual-tier credit packs
CREATE TABLE IF NOT EXISTS cloud_passes (
  pass_id TEXT PRIMARY KEY,
  recovery_code_hash TEXT NOT NULL UNIQUE,
  free_used INTEGER NOT NULL DEFAULT 0,
  paid_credits INTEGER NOT NULL DEFAULT 0,
  total_roasts INTEGER NOT NULL DEFAULT 0,
  customer_email TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS free_roast_claims (
  ip_hash TEXT PRIMARY KEY,
  pass_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creem_orders (
  order_ref TEXT PRIMARY KEY,
  pass_id TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('pack5', 'pack30')),
  product_id TEXT NOT NULL,
  credits INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  creem_checkout_id TEXT,
  creem_order_id TEXT,
  customer_email TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_creem_orders_pass
  ON creem_orders (pass_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_creem_orders_checkout
  ON creem_orders (creem_checkout_id);
