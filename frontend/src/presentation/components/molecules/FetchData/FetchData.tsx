import { LoaderCircle } from 'lucide-react';

import { useLocale } from '../../../hooks/UseLocale/useLocale';
import { requestError } from '../../../utils/RequestError/RequestError';
import { Alert } from '../../atoms/Alert/Alert';
import { Button } from '../../atoms/Button/Button';
import type { IFetchDataProps } from './FetchData.types';

export const FetchData = ({
  children,
  query,
  loadingMessage,
  refreshingMessage,
  refreshErrorMessage,
}: IFetchDataProps) => {
  const { t } = useLocale();
  const hasData = query.data !== undefined;
  const loading = query.isPending || query.isFetching;

  return (
    <>
      {loading && (
        <p
          className="flex items-center gap-2 py-2 text-sm text-slate-600"
          role="status"
        >
          <LoaderCircle
            aria-hidden="true"
            className="motion-safe:animate-spin"
            size={16}
          />
          {hasData
            ? (refreshingMessage ?? t('refreshing'))
            : (loadingMessage ?? t('loading'))}
        </p>
      )}
      {!loading && query.isError && (
        <Alert
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => void query.refetch()}
            >
              {t('retry')}
            </Button>
          }
          variant="error"
        >
          {hasData && refreshErrorMessage
            ? refreshErrorMessage
            : requestError(query.error)}
        </Alert>
      )}
      {hasData && children}
    </>
  );
};
