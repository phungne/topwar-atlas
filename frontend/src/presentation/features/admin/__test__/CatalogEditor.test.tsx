import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import type { PropsWithChildren } from 'react';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { pricingCore } from '../../../../domain/cores/Pricing/PricingCore';
import { RequestError } from '../../../../domain/types/Request/Request';
import type {
  ITopupGateway,
  IVersionedCatalog,
} from '../../../../domain/types/Topup/Topup.types';
import { GatewayProvider } from '../../../components/providers/GatewayProvider/GatewayProvider';
import { CatalogEditor } from '../CatalogEditor/CatalogEditor';

const catalog: IVersionedCatalog = {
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
};

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en-US',
    resources: {
      'en-US': {
        translation: {
          selectPackage: 'Select package',
          adminTitle: 'Manage',
          code: 'Currency code',
          price: 'Native price',
          actions: 'Actions',
          editNote: 'Edit note',
          remove: 'Remove',
          addCurrency: 'Add',
          save: 'Save',
          saving: 'Saving',
          invalidCatalog: 'Invalid catalog',
          conflict: 'The catalog changed elsewhere.',
          reloadCatalog: 'Reload catalog',
        },
      },
    },
  });
});

const renderEditor = (saveCatalog: ITopupGateway['saveCatalog']) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const gateway = { saveCatalog } as unknown as ITopupGateway;
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>
      <GatewayProvider gateway={gateway}>{children}</GatewayProvider>
    </QueryClientProvider>
  );

  return {
    client,
    ...render(<CatalogEditor catalog={catalog} onReload={vi.fn()} />, {
      wrapper,
    }),
  };
};

describe('catalog editor errors', () => {
  it('retains the form and identifies an invalid catalog without saving', async () => {
    const saveCatalog = vi.fn().mockResolvedValue(undefined);
    renderEditor(saveCatalog);
    const input = screen.getAllByRole('spinbutton')[0];
    if (!input) throw new Error('editable rate missing');
    await userEvent.clear(input);
    await userEvent.type(input, '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Invalid catalog')).toBeVisible();
    expect(saveCatalog).not.toHaveBeenCalled();
  });

  it('preserves the draft and exposes reload after a conflict', async () => {
    const saveCatalog = vi
      .fn()
      .mockRejectedValue(new RequestError(409, 'PRICE_REVISION_CONFLICT'));
    renderEditor(saveCatalog);
    const input = screen.getAllByRole('spinbutton')[0];
    if (!input) throw new Error('editable rate missing');
    await userEvent.clear(input);
    await userEvent.type(input, '1.25');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('The catalog changed elsewhere.'),
    ).toBeVisible();
    expect(input).toHaveValue(1.25);
    expect(
      screen.getByRole('button', { name: 'Reload catalog' }),
    ).toBeVisible();
  });
});
