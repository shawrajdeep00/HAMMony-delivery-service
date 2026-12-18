ALTER TABLE orders ADD COLUMN assigned_to TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN handoff_code TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN code_attempts INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN code_locked_until INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX orders_assigned_created ON orders (assigned_to, created DESC);
