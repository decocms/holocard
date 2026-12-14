-- Migration number: 0008
-- Paid AI pictures. A pack is an order with credits; its card_id holds the SHA-256 of the
-- buyer's wallet key, which only their browser has. There is no balance to keep in step:
-- credits left = credits of the paid orders, minus their pictures that did not fail.
ALTER TABLE orders ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS ai_images (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  -- NULL once the file and the request were erased. The row stays: it is a used credit.
  prompt TEXT,
  -- failed gave the credit back; spent did not.
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed', 'spent')),
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ai_images_order_id_idx ON ai_images(order_id, status);
CREATE INDEX IF NOT EXISTS ai_images_created_at_idx ON ai_images(created_at);
