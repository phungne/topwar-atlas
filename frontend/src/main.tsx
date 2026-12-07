import './styles.css';

import { RouterProvider } from '@tanstack/react-router';
import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import {
  QueryClient,
  QueryClientProvider,
} from './application/usecases/queryRuntime';
import {
  initialLocale,
  saveLocale,
} from './infrastructure/adapters/browserLocale';
import { initializeI18n } from './infrastructure/locales/InitializeI18n/InitializeI18n';
import { resolveLocale } from './infrastructure/locales/Locale/Locale';
import { TopupService } from './infrastructure/services/TopupService/TopupService';
import { GatewayProvider } from './presentation/components/providers/GatewayProvider/GatewayProvider';
import { router } from './presentation/Router/Router/Router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, refetchOnReconnect: false },
  },
});

const bootstrap = async () => {
  const container = document.getElementById('root');

  if (!container) {
    throw new Error('Missing frontend root');
  }

  const locale = initialLocale();
  const i18n = await initializeI18n(locale);
  saveLocale(resolveLocale(i18n.language));
  createRoot(container).render(
    <StrictMode>
      <Analytics mode={import.meta.env.PROD ? 'production' : 'development'} />
      <QueryClientProvider client={queryClient}>
        <GatewayProvider gateway={new TopupService()}>
          <RouterProvider router={router} />
        </GatewayProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
};

void bootstrap();
