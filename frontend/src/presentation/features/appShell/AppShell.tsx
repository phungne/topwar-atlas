import { Link } from '@tanstack/react-router';
import { Suspense, useState } from 'react';
import { useLocale } from '../../locales/UseLocale/useLocale';
import { didInitialLocaleLoadFail } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Admin } from '../admin/Admin';
import { Compare } from '../compare/Compare';
import { History } from '../history/History';
import {
  APP_VIEWS,
  DEFAULT_CURRENCY,
  DEFAULT_RANGE,
} from '../../Router/Router/Router.constants';
import type { TAppView } from '../../Router/ParseAppSearch/ParseAppSearch.types';
import type { IAppShellProps } from './AppShell.types';
import { mergeClass } from '../../utils/MergeClass/mergeClass';

const views: TAppView[] = [
  APP_VIEWS.COMPARE,
  APP_VIEWS.HISTORY,
  APP_VIEWS.ADMIN,
];

export const AppShell = ({
  view,
  range,
  currency,
  onLocale,
}: IAppShellProps) => {
  const { t, locale, persistLocale } = useLocale();
  const [localeError, setLocaleError] = useState(didInitialLocaleLoadFail());
  const changeLocale = async (value: string) => {
    const next = value === 'en-US' ? 'en-US' : 'vi-VN';
    try {
      await onLocale(next);
      persistLocale(next);
      setLocaleError(false);
    } catch {
      setLocaleError(true);
    }
  };

  return (
    <>
      <header className="masthead">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link
            to="/"
            search={{
              view: APP_VIEWS.COMPARE,
              range: DEFAULT_RANGE,
              currency: DEFAULT_CURRENCY,
            }}
            className="brand"
          >
            <span aria-hidden="true" className="brand-mark">
              <span />
              <span />
              <span />
            </span>
            <strong>{t('product')}</strong>
          </Link>
          <nav aria-label={t('product')} className="primary-nav">
            {views.map((item) => (
              <Link
                key={item}
                to="/"
                search={{ view: item, range, currency }}
                aria-current={item === view ? 'page' : undefined}
                className={mergeClass(item === view && 'selected-link')}
              >
                {t(item)}
              </Link>
            ))}
            <a href="/gold">{t('gold')}</a>
          </nav>
          <label className="ml-auto flex items-center gap-2 text-sm font-medium">
            <span>{t('language')}</span>
            <select
              className="rounded-md border border-slate-300 bg-white px-3 py-2"
              value={locale}
              onChange={(event) => void changeLocale(event.target.value)}
            >
              <option value="vi-VN">Tiếng Việt</option>
              <option value="en-US">English</option>
            </select>
          </label>
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-7">
        {localeError && <Alert variant="error">{t('localeLoadFailed')}</Alert>}
        <Suspense fallback={<p role="status">{t('loading')}</p>}>
          {view === APP_VIEWS.COMPARE && <Compare />}
          {view === APP_VIEWS.HISTORY && (
            <History range={range} currency={currency} />
          )}
          {view === APP_VIEWS.ADMIN && <Admin />}
        </Suspense>
      </main>
    </>
  );
};
