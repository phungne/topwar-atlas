import { createFileRoute } from '@tanstack/react-router';
import { parseAppSearch } from '../presentation/Router/ParseAppSearch/ParseAppSearch';
import { AppShell } from '../presentation/features/appShell/AppShell';
import { switchI18nLocale } from '../infrastructure/locales/InitializeI18n/InitializeI18n';

const IndexRoute = () => {
  const { view, range, currency } = Route.useSearch();
  return (
    <AppShell
      view={view}
      range={range}
      currency={currency}
      onLocale={switchI18nLocale}
    />
  );
};

export const Route = createFileRoute('/')({
  validateSearch: parseAppSearch,
  component: IndexRoute,
});
