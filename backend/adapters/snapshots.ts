import type { TPriceOption, TPricePackage } from '../../public/engine.mjs';
import { isPaymentFxStatus } from '../../public/engine.mjs';
import type {
  TEstimate,
  TSession,
  TSnapshot,
  TVersionedPrices,
} from '../application/pricing.types.js';

type TStoredRow = Record<string, unknown>;

export const LATEST_SNAPSHOT =
  'SELECT * FROM snapshots ORDER BY captured_at DESC, slot DESC LIMIT 1';

export const SNAPSHOT_HISTORY = `
  WITH points AS (
    SELECT slot, ROW_NUMBER() OVER (
      PARTITION BY CAST(slot / ? AS INTEGER) ORDER BY captured_at DESC, slot DESC
    ) AS recency
    FROM snapshots WHERE captured_at BETWEEN ? AND ?
  )
  SELECT snapshots.* FROM snapshots JOIN points USING (slot) WHERE points.recency = 1
  ORDER BY captured_at, slot
`;

const isRecord = (value: unknown): value is TStoredRow =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const nullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const isPriceOption = (value: unknown): value is TPriceOption =>
  isRecord(value) &&
  typeof value.currency === 'string' &&
  typeof value.nativeAmount === 'number' &&
  (!('estimateVnd' in value) ||
    value.estimateVnd === null ||
    typeof value.estimateVnd === 'number') &&
  isPaymentFxStatus(value.fxStatus) &&
  (value.vndPerUnit === null || typeof value.vndPerUnit === 'number') &&
  nullableString(value.fxLastUpdatedAt) &&
  (value.fxEvidence === null ||
    (isRecord(value.fxEvidence) &&
      nullableString(value.fxEvidence.selectedProvider)));

const isPricePackage = (value: unknown): value is TPricePackage =>
  isRecord(value) &&
  typeof value.packageId === 'string' &&
  typeof value.packageVnd === 'number' &&
  Array.isArray(value.options) &&
  value.options.every(isPriceOption);

const isEstimate = (value: unknown): value is TEstimate =>
  isRecord(value) &&
  typeof value.generatedAt === 'string' &&
  typeof value.schemaVersion === 'number' &&
  Array.isArray(value.packages) &&
  value.packages.every(isPricePackage);

export function parseSnapshot(row: TStoredRow): TSnapshot {
  const { captured_at: capturedAt, revision: priceRevision, data: raw } = row;

  if (
    typeof capturedAt !== 'string' ||
    typeof priceRevision !== 'number' ||
    typeof raw !== 'string'
  ) {
    throw new Error('INVALID_STORED_SNAPSHOT');
  }

  const data: unknown = JSON.parse(raw);

  if (!isEstimate(data)) {
    throw new Error('INVALID_STORED_SNAPSHOT');
  }

  return { capturedAt, priceRevision, data };
}

export function parsePrices(
  row: TStoredRow | undefined,
): TVersionedPrices | undefined {
  if (!row) {
    return undefined;
  }
  if (typeof row.revision !== 'number' || typeof row.document !== 'string') {
    throw new Error('INVALID_STORED_PRICE_DOCUMENT');
  }

  return { revision: row.revision, document: JSON.parse(row.document) };
}

export function parseSession(
  row: TStoredRow | undefined,
): TSession | undefined {
  if (!row) {
    return undefined;
  }
  if (typeof row.id !== 'string' || typeof row.account !== 'string') {
    throw new Error('INVALID_STORED_SESSION');
  }

  return { id: row.id, account: row.account };
}

export function parseLoginAttempts(row: TStoredRow | undefined): number {
  if (typeof row?.attempts !== 'number') {
    throw new Error('INVALID_STORED_LOGIN_ATTEMPTS');
  }

  return row.attempts;
}
