import type { InStatement, InValue } from '@libsql/client';
import { createClient } from '@libsql/client';

import type { ITopupStore } from '../application/pricing.types.js';
import { schema } from './schema.js';
import {
  LATEST_SNAPSHOT,
  parseLoginAttempts,
  parsePrices,
  parseSession,
  parseSnapshot,
  SNAPSHOT_HISTORY,
} from './snapshots.js';

const stmt = (sql: string, ...args: InValue[]): InStatement => ({ sql, args });
const current =
  'SELECT revision, document FROM price_versions ORDER BY revision DESC LIMIT 1';
const event =
  'INSERT INTO access_events(at,session_id,event,account,entry,source,network,previous_revision,revision) VALUES (?,?,?,?,?,?,?,?,?)';

interface IOpenTursoStoreParams {
  authToken?: string;
  url: string;
}

export async function openTursoStore({
  url,
  authToken,
}: IOpenTursoStoreParams): Promise<ITopupStore> {
  const db = createClient({
    url,
    ...(authToken === undefined ? {} : { authToken }),
  });
  const run = (sql: string, ...args: InValue[]) =>
    db.execute(stmt(sql, ...args));
  const first = async (sql: string, ...args: InValue[]) =>
    (await run(sql, ...args)).rows[0];

  try {
    await db.executeMultiple(schema);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    async seed(document, at) {
      await run(
        `INSERT OR IGNORE INTO price_versions(revision,document,created_at)
      SELECT 1,?,? WHERE NOT EXISTS (SELECT 1 FROM price_versions)`,
        JSON.stringify(document),
        at,
      );
    },
    currentPrices: async () => parsePrices(await first(current)),
    async updatePrices({ document, expectedRevision, at, account, sessionId }) {
      const tx = await db.transaction('write');

      try {
        const result = await tx.execute(
          stmt(
            `INSERT INTO price_versions(document,created_at,account)
          SELECT ?,?,? WHERE (SELECT MAX(revision) FROM price_versions)=?`,
            JSON.stringify(document),
            at,
            account,
            expectedRevision,
          ),
        );

        if (result.rowsAffected === 0) {
          await tx.rollback();

          return null;
        }

        const revision = Number(result.lastInsertRowid);
        await tx.execute(
          stmt(
            event,
            at,
            sessionId,
            'prices_updated',
            account,
            null,
            null,
            null,
            expectedRevision,
            revision,
          ),
        );
        await tx.commit();

        return revision;
      } finally {
        tx.close();
      }
    },
    hasSnapshot: async (slot) =>
      Boolean(await first('SELECT 1 FROM snapshots WHERE slot=?', slot)),
    claimCapture: async (slot) =>
      (
        await run(
          'INSERT OR IGNORE INTO fx_capture_attempts(slot) VALUES (?)',
          slot,
        )
      ).rowsAffected === 1,
    async addSnapshot(slot, revision, capturedAt, data) {
      await run(
        'INSERT OR IGNORE INTO snapshots(slot,revision,captured_at,data) VALUES (?,?,?,?)',
        slot,
        revision,
        capturedAt,
        JSON.stringify(data),
      );
    },
    async latestSnapshot() {
      const row = await first(LATEST_SNAPSHOT);

      return row ? parseSnapshot(row) : undefined;
    },
    async history(start, end, sampleMs) {
      const result = await run(SNAPSHOT_HISTORY, sampleMs, start, end);

      return result.rows.map(parseSnapshot);
    },
    async changeSession({ previousHash, next, audit }) {
      const statements: InStatement[] = [];

      if (previousHash) {
        statements.push(
          stmt('DELETE FROM sessions WHERE token_hash=?', previousHash),
        );
      }
      if (next) {
        statements.push(
          stmt(
            'INSERT INTO sessions VALUES (?,?,?,?)',
            next.hash,
            next.id,
            next.account,
            next.expiresAt,
          ),
        );
      }

      statements.push(
        stmt(
          event,
          audit.at,
          audit.sessionId,
          audit.event,
          audit.account ?? null,
          audit.entry ?? null,
          audit.source ?? null,
          audit.network ?? null,
          null,
          null,
        ),
      );

      await db.batch(statements, 'write');
    },
    session: async (hash, now) =>
      parseSession(
        await first(
          'SELECT session_id AS id, account FROM sessions WHERE token_hash=? AND expires_at>?',
          hash,
          now,
        ),
      ),
    async logAccess({
      at,
      sessionId,
      event: name,
      account = null,
      entry = null,
      source = null,
      network = null,
    }) {
      await run(
        event,
        at,
        sessionId,
        name,
        account,
        entry,
        source,
        network,
        null,
        null,
      );
    },
    async loginAttempt(network, now, expiresAt) {
      const row = await first(
        `INSERT INTO login_limits(network,expires_at,attempts) VALUES (?,?,1)
        ON CONFLICT(network) DO UPDATE SET
          attempts=CASE WHEN login_limits.expires_at<=? THEN 1 ELSE min(login_limits.attempts+1,6) END,
          expires_at=CASE WHEN login_limits.expires_at<=? THEN excluded.expires_at ELSE login_limits.expires_at END
        RETURNING attempts`,
        network,
        expiresAt,
        now,
        now,
      );

      return parseLoginAttempts(row);
    },
    async pruneAccess(now, before) {
      await db.batch(
        [
          stmt('DELETE FROM access_events WHERE at<?', before),
          stmt('DELETE FROM sessions WHERE expires_at<=?', now),
          stmt('DELETE FROM login_limits WHERE expires_at<=?', now),
        ],
        'write',
      );
    },
    close: () => db.close(),
  };
}
