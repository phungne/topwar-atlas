import type { ICatalogPackage } from '../../../domain/types/Catalog/Catalog.types';
import type {
  ITopupGateway,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';
import { BaseRequest } from '../BaseRequest/BaseRequest';
import {
  parseCatalog,
  parseHistory,
  parseSnapshot,
} from '../utils/Parsers/Parsers';

export class TopupService implements ITopupGateway {
  constructor(private readonly request = new BaseRequest()) {}

  async latest(signal?: AbortSignal) {
    return parseSnapshot(
      (
        await this.request.request(
          '/api/topwar-payment-estimates',
          signal ? { signal } : {},
        )
      ).payload,
    );
  }

  async history(range: THistoryRange, currency: string, signal: AbortSignal) {
    const query = new URLSearchParams({ range, currency });

    return parseHistory(
      (await this.request.request(`/api/history?${query}`, { signal })).payload,
      currency,
    );
  }

  async session(signal?: AbortSignal) {
    const payload = (
      await this.request.request('/api/session', signal ? { signal } : {})
    ).payload;

    if (!isRecord(payload) || typeof payload.authenticated !== 'boolean') {
      return Promise.reject(new RequestError(502, 'INVALID_RESPONSE'));
    }
    return payload.authenticated;
  }

  async login(username: string, password: string) {
    await this.request.request('/api/login', {
      method: 'POST',
      data: { username: username.trim(), password },
    });
  }

  async logout() {
    await this.request.request('/api/logout', { method: 'POST' });
  }

  async catalog(signal?: AbortSignal) {
    const result = await this.request.request(
      '/api/admin/prices',
      signal ? { signal } : {},
    );

    return parseCatalog(result.payload, result.headers.etag);
  }

  async saveCatalog(catalog: ICatalogPackage[], etag: string) {
    await this.request.request('/api/admin/prices', {
      method: 'PUT',
      data: catalog,
      headers: { 'If-Match': etag },
    });
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

import { RequestError } from '../../../domain/types/Request/Request';
