export const schema = `
    CREATE TABLE IF NOT EXISTS price_versions (
      revision INTEGER PRIMARY KEY, document TEXT NOT NULL, created_at TEXT NOT NULL, account TEXT
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      slot INTEGER PRIMARY KEY, revision INTEGER NOT NULL REFERENCES price_versions(revision),
      captured_at TEXT NOT NULL, data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS snapshots_by_date ON snapshots(captured_at);
    CREATE TABLE IF NOT EXISTS fx_capture_attempts (slot INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, session_id TEXT NOT NULL, account TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS access_events (
      id INTEGER PRIMARY KEY, at TEXT NOT NULL, session_id TEXT NOT NULL, event TEXT NOT NULL,
      account TEXT, entry TEXT, source TEXT, network TEXT, previous_revision INTEGER, revision INTEGER
    );
    CREATE INDEX IF NOT EXISTS access_events_by_date ON access_events(at);
    CREATE TABLE IF NOT EXISTS login_limits (network TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS login_limits_by_expiry ON login_limits(expires_at);
`;
