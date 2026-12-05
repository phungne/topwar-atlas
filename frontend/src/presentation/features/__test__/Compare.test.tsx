import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PropsWithChildren } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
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
          refresh: 'Cập nhật giá',
          refreshing: 'Đang cập nhật…',
          retry: 'Thử lại',
          firstLoad: 'Bấm Cập nhật giá',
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
        },
      },
    },
  });
});

describe('Compare behavior', () => {
  it('starts idle and refreshes only after a user click', async () => {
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
    expect(latest).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Cập nhật giá' }));
    expect(latest).toHaveBeenCalledOnce();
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
    const refresh = screen.getByRole('button', { name: 'Cập nhật giá' });
    await user.click(refresh);
    await user.click(refresh);
    expect(latest).toHaveBeenCalledOnce();
  });
});
