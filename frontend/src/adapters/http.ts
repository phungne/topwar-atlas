import { GatewayError, type TopupGateway } from '../application/topup';
import type { CatalogPackage, FxStatus, PriceOption, PriceSnapshot } from '../domain/pricing';
import { normalizePaymentEstimateResponse } from '../../../public/engine.mjs';

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GatewayError(502, 'INVALID_RESPONSE');
  }
  return value as Record<string, unknown>;
}

async function requestWithHeaders(url: string, options: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new GatewayError(0, 'NETWORK');
  }
  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const body = payload as { error?: { code?: unknown; field?: unknown } } | undefined;
    const code = body?.error?.code;
    const field = body?.error?.field;
    throw new GatewayError(response.status, typeof code === 'string' ? code : 'FAILED', typeof field === 'string' ? field : undefined);
  }
  return { payload, headers: response.headers };
}

async function request(url: string, options?: RequestInit): Promise<unknown> {
  return (await requestWithHeaders(url, options)).payload;
}

function snapshot(payload: unknown, capturedAt?: unknown): PriceSnapshot {
  try {
    const parsed = normalizePaymentEstimateResponse(payload);
    const time = capturedAt ?? record(payload).capturedAt ?? parsed.generatedAt;
    if (typeof time !== 'string' || !Number.isFinite(Date.parse(time))) {
      throw new GatewayError(502, 'INVALID_RESPONSE');
    }
    return { ...parsed, capturedAt: time };
  } catch {
    throw new GatewayError(502, 'INVALID_RESPONSE');
  }
}

function historySnapshot(payload: unknown, capturedAt: unknown, currency: string): PriceSnapshot {
  const body = record(payload);
  const { generatedAt, packages } = body;
  if (body.schemaVersion !== 2 || !validTime(capturedAt) || !validTime(generatedAt) || !Array.isArray(packages)) {
    throw new GatewayError(502, 'INVALID_RESPONSE');
  }
  const denominations = new Set<number>();
  const result = packages.map((raw: unknown) => {
    const pack = record(raw);
    const { packageId, packageVnd, options } = pack;
    if (typeof packageId !== 'string' || !positiveNumber(packageVnd) || !Number.isSafeInteger(packageVnd) ||
      denominations.has(packageVnd) || !Array.isArray(options) || options.length > 1) {
      throw new GatewayError(502, 'INVALID_RESPONSE');
    }
    denominations.add(packageVnd);
    return { packageId, packageVnd, options: options.map((option: unknown) => historyOption(option, currency)) };
  });
  if (!denominations.has(235000)) throw new GatewayError(502, 'INVALID_RESPONSE');
  return { capturedAt, generatedAt, packages: result };
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function positiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function historyOption(raw: unknown, currency: string): PriceOption {
  const { currency: code, nativeAmount, fxStatus, vndPerUnit, fxLastUpdatedAt } = record(raw);
  const status = fxStatus as FxStatus;
  if (code !== currency || !positiveNumber(nativeAmount) ||
    !['fresh', 'stale', 'unavailable', 'not-required'].includes(status) ||
    !(fxLastUpdatedAt === null || validTime(fxLastUpdatedAt)) ||
    (status === 'unavailable' ? vndPerUnit !== null : !positiveNumber(vndPerUnit))) {
    throw new GatewayError(502, 'INVALID_RESPONSE');
  }
  return { currency, nativeAmount, fxStatus: status, vndPerUnit: vndPerUnit as number | null, fxLastUpdatedAt, fxEvidence: null };
}

function priceCatalog(payload: unknown): CatalogPackage[] {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new GatewayError(502, 'INVALID_RESPONSE');
  }
  return payload.map((value: unknown) => {
    const item = record(value);
    const denomination = item.package;
    if (typeof denomination !== 'number' || !Number.isSafeInteger(denomination) || denomination <= 0) {
      throw new GatewayError(502, 'INVALID_RESPONSE');
    }
    const rate: Record<string, number> = {};
    for (const [currency, amount] of Object.entries(record(item.rate))) {
      if (!/^[A-Z]{3}$/.test(currency) || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        throw new GatewayError(502, 'INVALID_RESPONSE');
      }
      rate[currency] = amount;
    }
    return { package: denomination, rate };
  });
}

export const httpGateway: TopupGateway = {
  async latest() {
    return snapshot(await request('/api/topwar-payment-estimates'));
  },
  async history(range, currency, signal) {
    const query = new URLSearchParams({ range, currency });
    const body = record(await request(`/api/history?${query}`, { signal }));
    if (!Array.isArray(body.snapshots)) throw new GatewayError(502, 'INVALID_RESPONSE');
    const snapshots = body.snapshots.map((entry) => {
      const row = record(entry);
      return historySnapshot(row.data, row.capturedAt, currency);
    }).sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
    const intervalMs = typeof body.intervalMs === 'number' && body.intervalMs > 0 ? body.intervalMs : undefined;
    return { snapshots, intervalMs };
  },
  async session(signal) {
    const body = record(await request('/api/session', { signal }));
    if (typeof body.authenticated !== 'boolean') throw new GatewayError(502, 'INVALID_RESPONSE');
    return body.authenticated;
  },
  async login(username, password) {
    await request('/api/login', { method: 'POST', body: JSON.stringify({ username, password }) });
  },
  async logout() {
    await request('/api/logout', { method: 'POST' });
  },
  async catalog(signal) {
    const { payload, headers } = await requestWithHeaders('/api/admin/prices', { signal });
    const etag = headers.get('etag');
    if (!etag) throw new GatewayError(502, 'INVALID_RESPONSE');
    return { packages: priceCatalog(payload), etag };
  },
  async saveCatalog(catalog, etag) {
    await request('/api/admin/prices', { method: 'PUT', headers: { 'If-Match': etag }, body: JSON.stringify(catalog) });
  },
};
