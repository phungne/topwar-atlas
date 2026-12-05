import { createClient } from '@libsql/client';
import { schema } from './schema.mjs';

const stmt = (sql, ...args) => ({ sql, args });
const price = row => row && { revision: row.revision, document: JSON.parse(row.document) };
const snapshot = row => row && { capturedAt: row.captured_at, priceRevision: row.revision, data: JSON.parse(row.data) };
const current = 'SELECT revision, document FROM price_versions ORDER BY revision DESC LIMIT 1';
const event = 'INSERT INTO access_events(at,session_id,event,account,entry,source,network,previous_revision,revision) VALUES (?,?,?,?,?,?,?,?,?)';

export async function openTursoStore({ url, authToken }) {
  const db = createClient({ url, authToken });
  const run = (sql, ...args) => db.execute(stmt(sql, ...args));
  const first = async (sql, ...args) => (await run(sql, ...args)).rows[0];
  try {
    await db.executeMultiple(schema);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    seed: (document, at) => run(`INSERT OR IGNORE INTO price_versions(revision,document,created_at)
      SELECT 1,?,? WHERE NOT EXISTS (SELECT 1 FROM price_versions)`, JSON.stringify(document), at),
    currentPrices: async () => price(await first(current)),
    async updatePrices({ document, expectedRevision, at, account, sessionId }) {
      const tx = await db.transaction('write');
      try {
        const result = await tx.execute(stmt(`INSERT INTO price_versions(document,created_at,account)
          SELECT ?,?,? WHERE (SELECT MAX(revision) FROM price_versions)=?`,
          JSON.stringify(document), at, account, expectedRevision));
        if (result.rowsAffected === 0) {
          await tx.rollback();
          return null;
        }
        const revision = Number(result.lastInsertRowid);
        await tx.execute(stmt(event, at, sessionId, 'prices_updated', account, null, null, null, expectedRevision, revision));
        await tx.commit();
        return revision;
      } finally {
        tx.close();
      }
    },
    hasSnapshot: async slot => Boolean(await first('SELECT 1 FROM snapshots WHERE slot=?', slot)),
    claimCapture: async slot => (await run('INSERT OR IGNORE INTO fx_capture_attempts(slot) VALUES (?)', slot)).rowsAffected === 1,
    addSnapshot: (slot, revision, capturedAt, data) => run(
      'INSERT OR IGNORE INTO snapshots(slot,revision,captured_at,data) VALUES (?,?,?,?)', slot, revision, capturedAt, JSON.stringify(data)),
    latestSnapshot: async () => snapshot(await first('SELECT * FROM snapshots ORDER BY captured_at DESC, slot DESC LIMIT 1')),
    async history(start, end, sampleMs) {
      const result = await run(`WITH points AS (
        SELECT slot, ROW_NUMBER() OVER (PARTITION BY CAST(slot / ? AS INTEGER)
          ORDER BY captured_at DESC, slot DESC) AS recency
        FROM snapshots WHERE captured_at BETWEEN ? AND ?
      ) SELECT snapshots.* FROM snapshots JOIN points USING (slot) WHERE points.recency=1
        ORDER BY captured_at, slot`, sampleMs, start, end);
      return result.rows.map(snapshot);
    },
    createSession: (...args) => run('INSERT INTO sessions VALUES (?,?,?,?)', ...args),
    session: (hash, now) => first('SELECT session_id AS id, account FROM sessions WHERE token_hash=? AND expires_at>?', hash, now),
    revokeSession: hash => run('DELETE FROM sessions WHERE token_hash=?', hash),
    logAccess: ({ at, sessionId, event: name, account = null, entry = null, source = null, network = null }) =>
      run(event, at, sessionId, name, account, entry, source, network, null, null),
    async loginAttempt(network, now, expiresAt) {
      const row = await first(`INSERT INTO login_limits(network,expires_at,attempts) VALUES (?,?,1)
        ON CONFLICT(network) DO UPDATE SET
          attempts=CASE WHEN login_limits.expires_at<=? THEN 1 ELSE min(login_limits.attempts+1,6) END,
          expires_at=CASE WHEN login_limits.expires_at<=? THEN excluded.expires_at ELSE login_limits.expires_at END
        RETURNING attempts`, network, expiresAt, now, now);
      return row.attempts;
    },
    pruneAccess: (now, before) => db.batch([
      stmt('DELETE FROM access_events WHERE at<?', before),
      stmt('DELETE FROM sessions WHERE expires_at<=?', now),
      stmt('DELETE FROM login_limits WHERE expires_at<=?', now),
    ], 'write'),
    close: () => db.close(),
  };
}
