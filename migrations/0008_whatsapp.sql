-- WhatsApp flow. Senders appear only as a keyed hash: no phone number, caption or photo here.

-- Messages already accepted, so a repeated webhook does nothing.
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  message_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

-- A photo waiting for its sender to confirm. message_id is the channel's own id.
CREATE TABLE IF NOT EXISTS whatsapp_pending (
  id TEXT PRIMARY KEY,
  sender_hash TEXT NOT NULL,
  message_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Who can delete a card by replying APAGAR.
CREATE TABLE IF NOT EXISTS whatsapp_cards (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  sender_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS whatsapp_cards_sender_idx ON whatsapp_cards(sender_hash, created_at DESC);
