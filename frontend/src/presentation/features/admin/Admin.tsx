import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';

import { checkSessionUseCase } from '../../../application/usecases/CheckSessionUseCase/CheckSessionUseCase';
import { loadCatalogUseCase } from '../../../application/usecases/LoadCatalogUseCase/LoadCatalogUseCase';
import { loginUseCase } from '../../../application/usecases/LogInUseCase/LogInUseCase';
import { logoutUseCase } from '../../../application/usecases/LogOutUseCase/LogOutUseCase';
import { RequestError } from '../../../domain/types/Request/Request';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { Panel } from '../../components/molecules/Panel/Panel';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { requestError } from '../../utils/RequestError/RequestError';
import { CatalogEditor } from './CatalogEditor/CatalogEditor';

export const Admin = () => {
  const { t } = useLocale();
  const gateway = useGateway();
  const queryClient = useQueryClient();
  const session = useQuery(checkSessionUseCase(gateway, queryClient));
  const login = useMutation(loginUseCase(gateway, queryClient));
  const logout = useMutation(logoutUseCase(gateway, queryClient));
  const catalog = useQuery(
    loadCatalogUseCase(gateway, session.data === true, queryClient),
  );

  const authenticate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    login.mutate({
      username: String(values.get('username') ?? ''),
      password: String(values.get('password') ?? ''),
    });
  };

  const expired = session.data === false;
  const error = session.error ?? catalog.error ?? login.error ?? logout.error;
  const conflict =
    error instanceof RequestError &&
    (error.status === 409 || error.status === 428);
  const unauthorized = error instanceof RequestError && error.status === 401;
  const busy = login.isPending || logout.isPending;

  return (
    <div className="flex flex-col gap-6">
      <section className="hero flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {t('adminTitle')}
          </h1>
          <p className="mt-2 text-slate-600">{t('adminIntro')}</p>
        </div>
        {session.data === true && (
          <Button
            disabled={busy}
            variant="secondary"
            onClick={() => logout.mutate()}
          >
            {t('logout')}
          </Button>
        )}
      </section>
      {error && (
        <Alert
          action={
            (conflict || unauthorized || session.isError) && (
              <Button
                disabled={busy}
                variant="secondary"
                onClick={() => {
                  if (unauthorized) login.reset();
                  void (session.isError
                    ? session.refetch()
                    : catalog.refetch());
                }}
              >
                {t(conflict ? 'reloadCatalog' : 'retry')}
              </Button>
            )
          }
          variant="error"
        >
          {requestError(error)}
        </Alert>
      )}
      {session.isPending && <p role="status">{t('loading')}</p>}
      {expired && (
        <Panel className="max-w-md p-6">
          <form className="flex flex-col gap-4" onSubmit={authenticate}>
            <h2 className="text-xl font-bold">{t('login')}</h2>
            {login.error instanceof RequestError &&
              login.error.status === 401 && (
                <Alert variant="error">{t('invalidLogin')}</Alert>
              )}
            <TextField
              required
              autoComplete="username"
              label={t('username')}
              name="username"
            />
            <TextField
              required
              autoComplete="current-password"
              label={t('password')}
              name="password"
              type="password"
            />
            <Button disabled={busy} type="submit">
              {t('login')}
            </Button>
          </form>
        </Panel>
      )}
      {session.data === true && (
        <Panel className="p-4 sm:p-6">
          {catalog.isPending && <p role="status">{t('loading')}</p>}
          {catalog.data && (
            <CatalogEditor
              key={catalog.data.etag}
              catalog={catalog.data}
              onReload={() => void catalog.refetch()}
            />
          )}
        </Panel>
      )}
    </div>
  );
};

import { TextField } from '../../components/atoms/TextField/TextField';
