import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import type { PropsWithChildren } from 'react';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { QUERY_KEYS } from '../../../application/constants/QueryKeys/QueryKeys.constants';
import {
  QueryClient,
  QueryClientProvider,
} from '../../../application/usecases/queryRuntime';
import { pricingCore } from '../../../domain/cores/Pricing/PricingCore';
import { RequestError } from '../../../domain/types/Request/Request';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { GatewayProvider } from '../../components/providers/GatewayProvider/GatewayProvider';
import { Admin } from '../admin/Admin';

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en-US',
    resources: {
      'en-US': {
        translation: {
          adminTitle: 'Manage',
          adminIntro: 'Catalog',
          logout: 'Sign out',
          loading: 'Loading',
          login: 'Sign in',
          username: 'Username',
          password: 'Password',
          unauthorized: 'Expired',
          retry: 'Retry',
          loadFailed: 'Failed',
          reloadCatalog: 'Reload',
          invalidLogin: 'Invalid login',
          save: 'Save',
          saving: 'Saving',
          selectPackage: 'Select package',
          editNote: 'Edit note',
          code: 'Currency code',
          price: 'Native price',
          actions: 'Actions',
          remove: 'Remove',
          addCurrency: 'Add',
        },
      },
    },
  });
});

describe('admin session recovery', () => {
  it('returns to login when saving an edit returns 401', async () => {
    const gateway = {
      session: vi.fn().mockResolvedValue(true),
      catalog: vi.fn().mockResolvedValue({
        etag: '"1"',
        packages: [
          {
            package: 235000,
            rate: Object.fromEntries(
              pricingCore.currencies.map((currency) => [
                currency,
                currency === 'VND' ? 235000 : 1,
              ]),
            ),
          },
        ],
      }),
      saveCatalog: vi
        .fn()
        .mockRejectedValue(new RequestError(401, 'AUTH_REQUIRED')),
    } as unknown as ITopupGateway;
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={gateway}>{children}</GatewayProvider>
      </QueryClientProvider>
    );
    render(<Admin />, { wrapper });
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(
      await screen.findByRole('button', { name: 'Sign in' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(client.getQueryData(QUERY_KEYS.session)).toBe(false),
    );
  });

  it('expires the session and renders login when catalog load returns 401', async () => {
    const gateway = {
      session: vi.fn().mockResolvedValue(true),
      catalog: vi
        .fn()
        .mockRejectedValue(new RequestError(401, 'AUTH_REQUIRED')),
    } as unknown as ITopupGateway;
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={gateway}>{children}</GatewayProvider>
      </QueryClientProvider>
    );
    render(<Admin />, { wrapper });
    expect(
      await screen.findByRole('button', { name: 'Sign in' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(client.getQueryData(QUERY_KEYS.session)).toBe(false),
    );
  });
});
