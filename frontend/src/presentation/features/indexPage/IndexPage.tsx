import { useLocation } from '@tanstack/react-router';

import { ROUTE_PATHS } from '../../../domain/constants/routing';
import { switchI18nLocale } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { parseAppSearch } from '../../Router/ParseAppSearch/ParseAppSearch';
import { AppShell } from '../appShell/AppShell';
import type { TAppShellView } from '../appShell/AppShell.types';

export const IndexPage = () => {
  const { pathname, search } = useLocation();
  const { view, range, currency } = parseAppSearch(search);
  let shellView: TAppShellView = view;

  if (pathname === ROUTE_PATHS.GOLD) {
    shellView = 'gold';
  }

  if (pathname === ROUTE_PATHS.EMOJI_GALLERY) {
    shellView = 'emoji';
  }

  return (
    <AppShell
      currency={currency}
      range={range}
      view={shellView}
      onLocale={switchI18nLocale}
    />
  );
};
