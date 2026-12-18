CREATE TABLE app_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE app_team (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('courier', 'staff')),
  invite_hash TEXT UNIQUE,
  accepted_by TEXT UNIQUE REFERENCES app_accounts(id),
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  CHECK ((accepted_by IS NULL) <> (invite_hash IS NULL))
);
--> statement-breakpoint
CREATE TABLE app_sessions (
  session_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  visitor TEXT NOT NULL,
  grant_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('local', 'sites')),
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX app_sessions_by_account ON app_sessions(account_id);
--> statement-breakpoint
CREATE INDEX app_sessions_expiry ON app_sessions(expires);
--> statement-breakpoint
CREATE TABLE app_login_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX app_limits_expiry ON app_login_limits(expires);
