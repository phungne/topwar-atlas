import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import type { PropsWithChildren } from 'react';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  QueryClient,
  QueryClientProvider,
} from '../../../application/usecases/queryRuntime';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { GatewayProvider } from '../../components/providers/GatewayProvider/GatewayProvider';
import { Compare } from '../compare/Compare';

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'vi-VN',
    resources: {
      'vi-VN': {
        translation: {
          compareTitle: 'Tìm phương án nạp phù hợp',
          compareIntro: 'Intro',
          refresh: 'Xem Giá',
          refreshing: 'Đang cập nhật…',
          retry: 'Thử lại',
          package: 'Mệnh giá',
          visa: 'Phí Visa',
          ticketPrice: 'Giá phiếu',
          disclosure: 'Disclosure',
          invalidVisa: 'Invalid',
          invalidTicket: 'Invalid',
          funtap: 'Funtap',
          ticketCount: 'Tickets',
          funtapCost: 'Cost',
          rates: 'Rates',
          snapshot: 'Snapshot',
        },
      },
    },
  });
});

describe('Compare behavior', () => {
  it('loads and ranks prices with the default filters, then supports refresh', async () => {
    const latest = vi.fn().mockResolvedValue({
      generatedAt: '2026-12-01T00:00:00Z',
      capturedAt: '2026-12-01T00:01:00Z',
      packages: [
        {
          packageId: 'package-235000-vnd',
          packageVnd: 235000,
          options: [
            {
              currency: 'VND',
              nativeAmount: 235000,
              fxStatus: 'not-required',
              vndPerUnit: 1,
              fxLastUpdatedAt: null,
              fxEvidence: null,
            },
          ],
        },
      ],
    });
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={{ latest } as unknown as ITopupGateway}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );
    render(<Compare />, { wrapper });
    expect(await screen.findByRole('rowheader', { name: 'VND' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Funtap' })).toHaveValue(
      '235000',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Disclosure' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Disclosure');
    expect(
      screen.getByRole('columnheader', { name: 'currency' }),
    ).toBeVisible();
    expect(screen.getByRole('spinbutton', { name: 'Phí Visa' })).toHaveValue(5);
    expect(screen.getByRole('spinbutton', { name: 'Giá phiếu' })).toHaveValue(
      116,
    );
    expect(latest).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Xem Giá' }));
    expect(latest).toHaveBeenCalledTimes(2);
  });

  it('deduplicates rapid refresh clicks while a request is active', async () => {
    const pending = new Promise(() => undefined);
    const latest = vi.fn().mockReturnValue(pending);
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={{ latest } as unknown as ITopupGateway}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );
    render(<Compare />, { wrapper });
    const user = userEvent.setup();
    await waitFor(() => expect(latest).toHaveBeenCalledOnce());
    const refresh = screen.getByRole('button', { name: 'Đang cập nhật…' });
    expect(refresh).toBeDisabled();
    await user.click(refresh);
    await user.click(refresh);
    expect(latest).toHaveBeenCalledOnce();
  });
});
