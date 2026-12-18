CREATE TABLE sorting_hub (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  address TEXT NOT NULL CHECK (json_valid(address)),
  revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL,
  created INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  active_tracking TEXT UNIQUE
);
--> statement-breakpoint
CREATE INDEX orders_owner_created ON orders (owner, created DESC);
--> statement-breakpoint
CREATE INDEX orders_created ON orders (created DESC);
