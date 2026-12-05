import { GatewayError } from '../application/topup';
import type { I18n } from './i18n';

export function requestError(error: unknown, { t }: I18n): string {
  if (error instanceof GatewayError) {
    if (error.status === 401) return t('unauthorized');
    if (error.status === 403) return t('forbidden');
    if (error.status === 409 || error.status === 428) return t('conflict');
    if (error.code === 'NETWORK') return t('networkError');
    if (error.code === 'PRICE_DATA_UNAVAILABLE' || error.status === 503) return t('notReady');
    if (error.status === 400 || error.status === 422) return t('invalidCatalog');
  }
  return t('loadFailed');
}
