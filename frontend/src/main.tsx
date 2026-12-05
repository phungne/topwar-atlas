import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GatewayProvider } from './presentation/components/providers/GatewayProvider/GatewayProvider';
import {
  initialLocale,
  saveLocale,
} from './infrastructure/adapters/browserLocale';
import { initializeI18n } from './infrastructure/locales/InitializeI18n/InitializeI18n';
import { TopupService } from './infrastructure/services/TopupService/TopupService';
import { router } from './presentation/Router/Router/Router';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, refetchOnReconnect: false },
  },
});
const bootstrap = async () => {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing frontend root');
  const locale = initialLocale();
  const i18n = await initializeI18n(locale);
  saveLocale(i18n.language.startsWith('en') ? 'en-US' : 'vi-VN');
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <GatewayProvider gateway={new TopupService()}>
          <RouterProvider router={router} />
        </GatewayProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
};

void bootstrap();
