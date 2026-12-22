import type { ICatalogPackage } from '../../../domain/types/Catalog/Catalog.types';
import type {
  ITopupGateway,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';
import { BaseRequest } from '../BaseRequest/BaseRequest';
import {
  parseCatalog,
  parseCatalogUpdate,
  parseGold,
  parseHistory,
  parseSession,
  parseSessionChange,
  parseSnapshot,
} from '../utils/Parsers/Parsers';

export class TopupService implements ITopupGateway {
  constructor(private readonly request = new BaseRequest()) {}

  async gold(signal?: AbortSignal) {
    return parseGold(
      (
        await this.request.request(
          '/api/v2/gold-prices',
          signal ? { signal } : {},
        )
      ).payload,
    );
  }

  async latest(signal?: AbortSignal) {
    return parseSnapshot(
      (
        await this.request.request(
          '/api/v2/topwar-payment-estimates',
          signal ? { signal } : {},
        )
      ).payload,
    );
  }

  async history(range: THistoryRange, currency: string, signal: AbortSignal) {
    return parseHistory(
      (
        await this.request.request('/api/v2/history', {
          method: 'POST',
          data: { range, currency },
          signal,
        })
      ).payload,
      currency,
    );
  }

  async session(signal?: AbortSignal) {
    const payload = (
      await this.request.request('/api/v2/session', signal ? { signal } : {})
    ).payload;

    return parseSession(payload);
  }

  async login(username: string, password: string) {
    const { payload } = await this.request.request('/api/v2/login', {
      method: 'POST',
      data: { username: username.trim(), password },
    });
    parseSessionChange(payload, true);
  }

  async logout() {
    const { payload } = await this.request.request('/api/v2/logout', {
      method: 'POST',
    });
    parseSessionChange(payload, false);
  }

  async catalog(signal?: AbortSignal) {
    const result = await this.request.request(
      '/api/v2/admin/prices/read',
      signal ? { signal } : {},
    );

    return parseCatalog(result.payload, result.headers?.etag);
  }

  async saveCatalog(catalog: ICatalogPackage[], etag: string) {
    const { payload } = await this.request.request(
      '/api/v2/admin/prices/update',
      {
        method: 'POST',
        data: catalog,
        headers: { 'If-Match': etag },
      },
    );
    parseCatalogUpdate(payload);
  }
}
