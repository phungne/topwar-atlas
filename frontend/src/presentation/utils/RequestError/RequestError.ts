import i18next from 'i18next';

import { HTTP_STATUS } from '../../../domain/constants/HttpStatus.constants';
import { RequestError } from '../../../domain/types/Request/Request';

export const requestError = (error: unknown): string => {
  if (error instanceof RequestError) {
    if (error.status === HTTP_STATUS.UNAUTHORIZED) {
      return i18next.t('unauthorized');
    }
    if (error.status === 403) {
      return i18next.t('forbidden');
    }
    if (error.status === 409 || error.status === 428) {
      return i18next.t('conflict');
    }
    if (error.code === 'NETWORK') {
      return i18next.t('networkError');
    }
    if (error.code === 'PRICE_DATA_UNAVAILABLE' || error.status === 503) {
      return i18next.t('notReady');
    }
    if (error.status === 400 || error.status === 422) {
      return i18next.t('invalidCatalog');
    }
  }
  return i18next.t('loadFailed');
};
