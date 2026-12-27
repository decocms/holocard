-- Migration number: 0009
-- Cartão híbrido: the art is made before any payment; a Pix of R$ 2,99 unlocks the link.
-- One row per card. layout_json is written by the workflow, never by a person.
CREATE TABLE IF NOT EXISTS hybrids (
  card_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed')),
  -- Why it failed: a refused photo (borrada, escura, longe, ninguem, recorte) or our side.
  error TEXT,
  layout_json TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  cost REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS hybrids_created_at_idx ON hybrids(created_at);
