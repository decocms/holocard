-- One row per Pix charge asked for. card_id is not a foreign key on purpose:
-- the order must outlive a deleted card.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  charge_id TEXT UNIQUE,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'refunded')),
  br_code TEXT,
  qr TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  refunded_at INTEGER
);

CREATE INDEX IF NOT EXISTS orders_card_id_idx ON orders(card_id, status);
CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at DESC);
-- Two taps at once cannot create two charges for the same card.
CREATE UNIQUE INDEX IF NOT EXISTS orders_one_pending_idx ON orders(card_id) WHERE status = 'pending';
