import {
  BASE_CURRENCY,
  BENCHMARK_VND,
  isPaymentFxStatus as isFxStatus,
  normalizePaymentEstimateResponse,
  PAYMENT_EVIDENCE_PROVIDERS,
  PAYMENT_EVIDENCE_STATUSES,
  PAYMENT_SCHEMA_VERSION,
} from '../../../../../../public/engine.mjs';
import { normalizeGoldResponse } from '../../../../../../public/gold-engine.mjs';
import type { ICatalogPackage } from '../../../../domain/types/Catalog/Catalog.types';
import type {
  IPriceOption,
  IPricePackage,
  IPriceSnapshot,
} from '../../../../domain/types/Pricing/Pricing.types';
import { RequestError } from '../../../../domain/types/Request/Request';
import type {
  IGoldData,
  IHistoryData,
  IVersionedCatalog,
} from '../../../../domain/types/Topup/Topup.types';

const invalid = (): never => {
  throw new RequestError(502, 'INVALID_RESPONSE');
};

const isRecord = (value: unknown): value is BASE.TRequiredObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const requireRecord = (value: unknown): BASE.TRequiredObject =>
  isRecord(value) ? value : invalid();
const requireArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : invalid();
const requireTime = (value: unknown): string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value
    : invalid();
const requirePositive = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : invalid();

export const parseSession = (payload: unknown): boolean => {
  const { authenticated } = requireRecord(payload);

  return typeof authenticated === 'boolean' ? authenticated : invalid();
};

export const parseSessionChange = (
  payload: unknown,
  expected: boolean,
): void => {
  if (parseSession(payload) !== expected) {
    invalid();
  }
};

export const parseCatalogUpdate = (payload: unknown): void => {
  const revision = requirePositive(requireRecord(payload).revision);

  if (!Number.isSafeInteger(revision)) {
    invalid();
  }
};

export const parseSnapshot = (
  payload: unknown,
  capturedAt?: unknown,
): IPriceSnapshot => {
  const body = requireRecord(payload);
  const captured = requireTime(
    capturedAt ?? body.capturedAt ?? body.generatedAt,
  );

  try {
    const normalized = normalizePaymentEstimateResponse(payload);
    validateSnapshotEvidence(payload);

    return { ...normalized, capturedAt: captured };
  } catch {
    return invalid();
  }
};

export const parseGold = (payload: unknown): IGoldData => {
  try {
    return normalizeGoldResponse(payload);
  } catch {
    return invalid();
  }
};

export const parseHistory = (
  payload: unknown,
  currency: string,
): IHistoryData => {
  const body = requireRecord(payload);
  const snapshots = requireArray(body.snapshots)
    .map((entry) => {
      const row = requireRecord(entry);

      return parseHistorySnapshot(
        row.data,
        requireTime(row.capturedAt),
        currency,
      );
    })
    .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
  const intervalMs =
    body.intervalMs === undefined || body.intervalMs === null
      ? undefined
      : requirePositive(body.intervalMs);

  return intervalMs ? { snapshots, intervalMs } : { snapshots };
};

export const parseCatalog = (
  payload: unknown,
  etag?: BASE.TString,
): IVersionedCatalog => {
  if (!etag) {
    return invalid();
  }

  const rawPackages = requireArray(payload);

  if (rawPackages.length === 0) {
    return invalid();
  }

  const packages: ICatalogPackage[] = rawPackages.map((value) => {
    const item = requireRecord(value);
    const denomination = requirePositive(item.package);
    const rawRate = requireRecord(item.rate);

    if (!Number.isSafeInteger(denomination)) {
      return invalid();
    }

    const rate: Record<string, number> = {};

    for (const [currency, amount] of Object.entries(rawRate)) {
      if (!/^[A-Z]{3}$/.test(currency)) {
        return invalid();
      }

      rate[currency] = requirePositive(amount);
    }
    return { package: denomination, rate };
  });

  return { packages, etag };
};

const parseHistoryPackage = (
  payload: unknown,
  currency: string,
): IPricePackage => {
  const item = requireRecord(payload);
  const packageId =
    typeof item.packageId === 'string' && item.packageId.trim()
      ? item.packageId
      : invalid();
  const packageVnd = requirePositive(item.packageVnd);
  const rawOptions = requireArray(item.options);

  if (!Number.isSafeInteger(packageVnd)) {
    return invalid();
  }

  return {
    packageId,
    packageVnd,
    options: rawOptions.map((option) =>
      parseHistoryOption(option, currency, packageVnd),
    ),
  };
};

const parseHistoryOption = (
  payload: unknown,
  expectedCurrency: string,
  packageVnd: number,
): IPriceOption => {
  const item = requireRecord(payload);
  const currency =
    typeof item.currency === 'string' ? item.currency : invalid();
  const nativeAmount = requirePositive(item.nativeAmount);
  const fxStatus = isFxStatus(item.fxStatus) ? item.fxStatus : invalid();
  const fxLastUpdatedAt =
    item.fxLastUpdatedAt === null ? null : requireTime(item.fxLastUpdatedAt);
  const vndPerUnit =
    item.vndPerUnit === null ? null : requirePositive(item.vndPerUnit);

  if (currency !== expectedCurrency) {
    return invalid();
  }
  if (fxStatus === 'unavailable' ? vndPerUnit !== null : vndPerUnit === null) {
    return invalid();
  }
  if (
    currency === BASE_CURRENCY &&
    (fxStatus !== 'not-required' ||
      vndPerUnit !== 1 ||
      nativeAmount !== packageVnd)
  ) {
    return invalid();
  }
  if (currency !== BASE_CURRENCY && fxStatus === 'not-required') {
    return invalid();
  }
  if (item.fxEvidence !== null) {
    return invalid();
  }

  return {
    currency,
    nativeAmount,
    fxStatus,
    vndPerUnit,
    fxLastUpdatedAt,
    fxEvidence: null,
  };
};

const validateSnapshotEvidence = (payload: unknown): void => {
  const body = requireRecord(payload);

  for (const rawPackage of requireArray(body.packages)) {
    const pack = requireRecord(rawPackage);

    for (const rawOption of requireArray(pack.options)) {
      const option = requireRecord(rawOption);

      if (option.currency === BASE_CURRENCY) {
        if (option.fxEvidence !== null) {
          invalid();
        }

        continue;
      }

      const evidence = requireRecord(option.fxEvidence);
      const providers = requireArray(evidence.providers);

      if (
        evidence.selectedProvider !== null &&
        (typeof evidence.selectedProvider !== 'string' ||
          !PAYMENT_EVIDENCE_PROVIDERS.includes(evidence.selectedProvider))
      ) {
        invalid();
      }
      if (providers.length !== PAYMENT_EVIDENCE_PROVIDERS.length) {
        invalid();
      }

      const providerNames = new Set<string>();

      for (const rawProvider of providers) {
        const provider = requireRecord(rawProvider);

        if (
          !PAYMENT_EVIDENCE_PROVIDERS.includes(String(provider.provider)) ||
          !PAYMENT_EVIDENCE_STATUSES.includes(String(provider.status)) ||
          !(
            provider.attemptedAt === null || requireTime(provider.attemptedAt)
          ) ||
          !(
            provider.completedAt === null || requireTime(provider.completedAt)
          ) ||
          !(
            provider.vndPerUnit === null || requirePositive(provider.vndPerUnit)
          )
        ) {
          invalid();
        }

        providerNames.add(String(provider.provider));

        if (
          provider.status === 'usable'
            ? provider.vndPerUnit === null
            : provider.vndPerUnit !== null
        ) {
          invalid();
        }
      }

      if (
        PAYMENT_EVIDENCE_PROVIDERS.some(
          (provider) => !providerNames.has(provider),
        )
      ) {
        invalid();
      }
      if (
        (option.fxStatus === 'fresh' || option.fxStatus === 'stale') &&
        evidence.selectedProvider === null
      ) {
        invalid();
      }
      if (
        option.fxStatus === 'unavailable' &&
        evidence.selectedProvider !== null
      ) {
        invalid();
      }

      if (evidence.lastUsable !== null) {
        const last = requireRecord(evidence.lastUsable);

        if (
          !PAYMENT_EVIDENCE_PROVIDERS.includes(String(last.provider)) ||
          !(last.attemptedAt === null || requireTime(last.attemptedAt)) ||
          !(last.completedAt === null || requireTime(last.completedAt))
        ) {
          invalid();
        }

        requirePositive(last.vndPerUnit);
      }
    }
  }
};

const parseHistorySnapshot = (
  payload: unknown,
  capturedAt: string,
  currency: string,
): IPriceSnapshot => {
  const body = requireRecord(payload);

  if (
    body.schemaVersion !== PAYMENT_SCHEMA_VERSION ||
    !Array.isArray(body.packages) ||
    body.packages.length === 0
  ) {
    return invalid();
  }

  const generatedAt = requireTime(body.generatedAt);
  const ids = new Set<string>();
  const denominations = new Set<number>();
  const packages = body.packages.map((entry) => {
    const pack = parseHistoryPackage(entry, currency);

    if (
      ids.has(pack.packageId) ||
      denominations.has(pack.packageVnd) ||
      pack.options.length !== 1
    ) {
      return invalid();
    }

    ids.add(pack.packageId);
    denominations.add(pack.packageVnd);

    return pack;
  });

  if (!denominations.has(BENCHMARK_VND)) {
    return invalid();
  }

  return { generatedAt, capturedAt, packages };
};
