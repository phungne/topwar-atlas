import { DatabaseSync } from 'node:sqlite';
import { schema } from './schema.mjs';

export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    ${schema}
  `);
  const appendEvent = db.prepare(`
    INSERT INTO access_events(at,session_id,event,account,entry,source,network,previous_revision,revision)
    VALUES (?,?,?,?,?,?,?,?,?)
  `);
  const currentPrices = db.prepare('SELECT revision, document FROM price_versions ORDER BY revision DESC LIMIT 1');
  const addPrices = db.prepare('INSERT INTO price_versions(document,created_at,account) VALUES (?,?,?)');
  const parsePrices = row => row && { revision: row.revision, document: JSON.parse(row.document) };
  const parseSnapshot = row => row && {
    capturedAt: row.captured_at, priceRevision: row.revision, data: JSON.parse(row.data),
  };
  const transact = work => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return {
    seed(document, at) {
      transact(() => {
        if (!currentPrices.get()) addPrices.run(JSON.stringify(document), at, null);
      });
    },
    currentPrices: () => parsePrices(currentPrices.get()),
    updatePrices({ document, expectedRevision, at, account, sessionId }) {
      return transact(() => {
        const current = currentPrices.get();
        if (current.revision !== expectedRevision) return null;
        const revision = Number(addPrices.run(JSON.stringify(document), at, account).lastInsertRowid);
        appendEvent.run(at, sessionId, 'prices_updated', account, null, null, null, current.revision, revision);
        return revision;
      });
    },
    hasSnapshot: slot => Boolean(db.prepare('SELECT 1 FROM snapshots WHERE slot=?').get(slot)),
    claimCapture: slot => db.prepare('INSERT OR IGNORE INTO fx_capture_attempts(slot) VALUES (?)').run(slot).changes === 1,
    addSnapshot(slot, revision, capturedAt, data) {
      db.prepare('INSERT OR IGNORE INTO snapshots(slot,revision,captured_at,data) VALUES (?,?,?,?)')
        .run(slot, revision, capturedAt, JSON.stringify(data));
    },
    latestSnapshot: () => parseSnapshot(db.prepare('SELECT * FROM snapshots ORDER BY captured_at DESC, slot DESC LIMIT 1').get()),
    history(start, end, sampleMs) {
      // Keep the latest observation in each time bucket without rewriting stored snapshots.
      return db.prepare(`
        WITH points AS (
          SELECT slot, ROW_NUMBER() OVER (
            PARTITION BY CAST(slot / ? AS INTEGER) ORDER BY captured_at DESC, slot DESC
          ) AS recency
          FROM snapshots WHERE captured_at BETWEEN ? AND ?
        )
        SELECT snapshots.* FROM snapshots JOIN points USING (slot) WHERE points.recency = 1
        ORDER BY captured_at, slot
      `).all(sampleMs, start, end).map(parseSnapshot);
    },
    createSession(tokenHash, sessionId, account, expiresAt) {
      db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(tokenHash, sessionId, account, expiresAt);
    },
    session(tokenHash, now) {
      return db.prepare('SELECT session_id AS id, account FROM sessions WHERE token_hash=? AND expires_at>?').get(tokenHash, now);
    },
    revokeSession(tokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash);
    },
    logAccess({ at, sessionId, event, account = null, entry = null, source = null, network = null }) {
      appendEvent.run(at, sessionId, event, account, entry, source, network, null, null);
    },
    loginAttempt(network, now, expiresAt) {
      return db.prepare(`
        INSERT INTO login_limits(network,expires_at,attempts) VALUES (?,?,1)
        ON CONFLICT(network) DO UPDATE SET
          attempts=CASE WHEN login_limits.expires_at<=? THEN 1 ELSE min(login_limits.attempts+1, 6) END,
          expires_at=CASE WHEN login_limits.expires_at<=? THEN excluded.expires_at ELSE login_limits.expires_at END
        RETURNING attempts
      `).get(network, expiresAt, now, now).attempts;
    },
    pruneAccess(now, before) {
      db.prepare('DELETE FROM access_events WHERE at<?').run(before);
      db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now);
      db.prepare('DELETE FROM login_limits WHERE expires_at<=?').run(now);
    },
    close: () => db.close(),
  };
}
