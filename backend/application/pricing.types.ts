import type { TPricePackage } from '../../public/engine.mjs';

type TStoreResult<T> = T | Promise<T>;

export type TEstimate = {
  generatedAt: string;
  packages: TPricePackage[];
  schemaVersion: number;
};

export type TSnapshot = {
  capturedAt: string;
  data: TEstimate;
  priceRevision: number;
};

export type TVersionedPrices = { document: unknown; revision: number };

export type TSession = { account: string; id: string };

export type TAccessEvent = {
  account?: string | null | undefined;
  at: string;
  entry?: string | null | undefined;
  event: string;
  network?: string | null | undefined;
  sessionId: string;
  source?: string | null | undefined;
};

export interface ITopupStore {
  addSnapshot(
    slot: number,
    revision: number,
    at: string,
    data: TEstimate,
  ): TStoreResult<void>;
  changeSession(input: {
    audit: TAccessEvent;
    next?: (TSession & { expiresAt: number; hash: string }) | undefined;
    previousHash?: string | undefined;
  }): TStoreResult<void>;
  claimCapture(slot: number): TStoreResult<boolean>;
  close(): void;
  currentPrices(): TStoreResult<TVersionedPrices | undefined>;
  hasSnapshot(slot: number): TStoreResult<boolean>;
  history(
    start: string,
    end: string,
    sampleMs: number,
  ): TStoreResult<TSnapshot[]>;
  latestSnapshot(): TStoreResult<TSnapshot | undefined>;
  logAccess(event: TAccessEvent): TStoreResult<void>;
  loginAttempt(
    network: string,
    now: number,
    expiresAt: number,
  ): TStoreResult<number>;
  pruneAccess(now: number, before: string): TStoreResult<void>;
  seed(document: unknown, at: string): TStoreResult<void>;
  session(tokenHash: string, now: number): TStoreResult<TSession | undefined>;
  updatePrices(input: {
    account: string;
    at: string;
    document: unknown;
    expectedRevision: number;
    sessionId: string;
  }): TStoreResult<number | null>;
}

export interface ICreatePricingParams {
  clock: () => number;
  estimate: (document: unknown) => Promise<TEstimate>;
  intervalMs: number;
  store: ITopupStore;
  validate: (document: unknown) => unknown;
}

export type TCaptureResult =
  | 'already-attempted'
  | 'already-captured'
  | 'captured'
  | 'outside-capture-window'
  | 'upstream-unavailable';
