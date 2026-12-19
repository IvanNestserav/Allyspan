CREATE TABLE IF NOT EXISTS intake_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT,
  created INTEGER NOT NULL,
  next_attempt INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  notified INTEGER,
  CHECK (notified IS NULL OR payload IS NULL)
);
CREATE INDEX IF NOT EXISTS intake_ready ON intake_outbox(next_attempt) WHERE notified IS NULL;
