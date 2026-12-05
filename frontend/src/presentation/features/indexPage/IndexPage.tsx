import { getRouteApi } from '@tanstack/react-router';

import { switchI18nLocale } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { AppShell } from '../appShell/AppShell';

const routeApi = getRouteApi('/');

export const IndexPage = () => {
  const { view, range, currency } = routeApi.useSearch();

  return (
    <AppShell
      currency={currency}
      range={range}
      view={view}
      onLocale={switchI18nLocale}
    />
  );
};
