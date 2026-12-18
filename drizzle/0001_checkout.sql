CREATE TABLE checkout (
  token TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  mode TEXT NOT NULL CHECK (mode IN ('test','live')),
  order_revision INTEGER NOT NULL,
  created INTEGER NOT NULL,
  hub TEXT NOT NULL CHECK (json_valid(hub)),
  rates TEXT NOT NULL CHECK (json_valid(rates)),
  stripe_id TEXT UNIQUE,
  submitted INTEGER,
  transaction_id TEXT UNIQUE,
  refund_id TEXT UNIQUE
);
--> statement-breakpoint
CREATE INDEX checkout_by_order ON checkout(order_id, order_revision, created DESC);
