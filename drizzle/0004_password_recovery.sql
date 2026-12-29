ALTER TABLE app_accounts ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0 CHECK(is_owner IN (0,1));
--> statement-breakpoint
CREATE UNIQUE INDEX app_single_owner ON app_accounts(is_owner) WHERE is_owner=1;
--> statement-breakpoint
ALTER TABLE app_sessions ADD COLUMN credential_salt TEXT;
--> statement-breakpoint
CREATE TABLE app_password_resets (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES app_accounts(id) ON DELETE CASCADE,
  credential_salt TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX app_resets_account ON app_password_resets(account_id);
--> statement-breakpoint
CREATE INDEX app_resets_expiry ON app_password_resets(expires);
--> statement-breakpoint
CREATE TABLE app_owner_backup (
  account_id TEXT PRIMARY KEY REFERENCES app_accounts(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  credential_salt TEXT NOT NULL,
  expires INTEGER NOT NULL
);
