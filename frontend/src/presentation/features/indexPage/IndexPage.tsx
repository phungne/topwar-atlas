import { useLocation } from '@tanstack/react-router';

import { switchI18nLocale } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { parseAppSearch } from '../../Router/ParseAppSearch/ParseAppSearch';
import { AppShell } from '../appShell/AppShell';

export const IndexPage = () => {
  const { pathname, search } = useLocation();
  const { view, range, currency } = parseAppSearch(search);

  return (
    <AppShell
      currency={currency}
      range={range}
      view={pathname === '/gold' ? 'gold' : view}
      onLocale={switchI18nLocale}
    />
  );
};
