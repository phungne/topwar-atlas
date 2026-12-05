import { createFileRoute } from '@tanstack/react-router';

import { switchI18nLocale } from '../infrastructure/locales/InitializeI18n/InitializeI18n';
import { AppShell } from '../presentation/features/appShell/AppShell';
import {
  DEFAULT_CURRENCY,
  DEFAULT_RANGE,
} from '../presentation/Router/Router/Router.constants';

export const Route = createFileRoute('/gold')({
  component: () => (
    <AppShell
      currency={DEFAULT_CURRENCY}
      range={DEFAULT_RANGE}
      view="gold"
      onLocale={switchI18nLocale}
    />
  ),
});
