import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import type { PropsWithChildren } from 'react';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  goldCurrencies,
  normalizeGoldResponse,
} from '../../../../../public/gold-engine.mjs';
import {
  QueryClient,
  QueryClientProvider,
} from '../../../application/usecases/queryRuntime';
import type {
  IGoldData,
  ITopupGateway,
} from '../../../domain/types/Topup/Topup.types';
import { GatewayProvider } from '../../components/providers/GatewayProvider/GatewayProvider';
import { GoldCalculator } from '../gold/GoldCalculator';

const createGoldData = (): IGoldData => {
  const offers = Object.fromEntries(
    goldCurrencies.map((currency) => [
      currency,
      Array.from({ length: 10 }, (_, index) => ({
        price: 5000 + index * 100,
        gold: 5000 + index * 100,
        bonus: 250,
        monthly: index === 8,
      })),
    ]),
  );
  const fx = Object.fromEntries(
    goldCurrencies.map((currency) => [
      currency,
      currency === 'VND'
        ? {
            fxStatus: 'not-required',
            vndPerUnit: 1,
            fxLastUpdatedAt: null,
            fxEvidence: null,
          }
        : {
            fxStatus: 'fresh',
            vndPerUnit: 250,
            fxLastUpdatedAt: '2026-12-22T08:00:00Z',
            fxEvidence: { selectedProvider: 'test' },
          },
    ]),
  );
  const packageRates = Object.fromEntries(
    goldCurrencies.map((currency) => [
      currency,
      currency === 'VND' ? 235000 : 1,
    ]),
  );

  return normalizeGoldResponse({
    schemaVersion: 1,
    observedAt: '2026-12-22T08:00:00Z',
    source: 'official-static-json',
    offers,
    fx,
    packages: [{ packageVnd: 235000, rate: packageRates }],
  });
};

const createGateway = (gold: () => Promise<IGoldData>): ITopupGateway => ({
  gold,
  latest: () => Promise.reject(new Error('unused')),
  history: () => Promise.reject(new Error('unused')),
  session: () => Promise.resolve(false),
  login: () => Promise.resolve(),
  logout: () => Promise.resolve(),
  catalog: () =>
    Promise.resolve({
      packages: [],
      etag: 'test',
    }),
  saveCatalog: () => Promise.resolve(),
});

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'vi-VN',
    resources: {
      'vi-VN': {
        translation: {
          goldTitle: 'Xếp hạng chi phí theo mục tiêu Gold',
          goldIntro: 'Quy đổi mức nạp.',
          disclosure: 'Thông tin bổ sung',
          goldForm: 'Thông tin nạp Gold',
          goldCurrency: 'Tiền tệ nạp',
          goldTarget: 'Số Gold muốn mua',
          goldInvalidTarget: 'Nhập số nguyên dương an toàn.',
          visa: 'Phí Visa (%)',
          invalidVisa: 'Nhập số từ 0 đến 100.',
          goldIncludeMonthly: 'Bao gồm mức nạp tháng',
          goldIncludeMonthlyHelp: 'Chỉ bật khi đủ điều kiện.',
          goldCalculate: 'Tính toán',
          refreshing: 'Đang cập nhật…',
          refresh: 'Xem Giá',
          retry: 'Thử lại',
          goldLoading: 'Đang tải giá Gold và tỷ giá…',
          goldRefreshing: 'Đang cập nhật; kết quả hiện tại vẫn được giữ lại.',
          goldLoadFailed: 'Lỗi tải dữ liệu Gold',
          goldInvalid: 'Chưa thể xếp hạng.',
          goldReady: 'Chọn thông tin nạp.',
          goldRanked: 'Đã xếp hạng {{count}}/41 tiền tệ.',
          goldResults: 'Xếp hạng 41 tiền tệ',
          goldSummary: 'Ngân sách {{budget}}.',
          goldSource: 'Nguồn',
          goldOfficialSource: 'Trang nạp Gold Blocks chính thức',
          snapshot: 'Dữ liệu lúc',
          goldRank: 'Hạng',
          currency: 'Tiền tệ',
          goldBudgetGold: 'Gold trong ngân sách',
          goldTopUp: 'Tổ hợp nạp',
          goldComposition: 'Gold + bonus',
          beforeFee: 'Trước phí',
          fee: 'Phí',
          total: 'Tổng',
          goldFx: 'FX',
          fresh: 'Mới',
          stale: 'Cũ',
          unavailable: 'Không khả dụng',
          'not-required': 'Không cần FX',
          goldDomestic: 'Nội tệ',
          goldPackageMissing: 'Thiếu giá gói.',
          goldNoEligibleCard: 'Không có tổ hợp phù hợp.',
          goldFxUnavailable: 'Không có tỷ giá.',
          goldNotice: 'Thông tin',
          goldTotalSurplus: 'Tổng {{total}} • dư {{surplus}} Gold',
        },
      },
    },
  });
});

describe('Gold calculator behavior', () => {
  it('renders the native controls and ranked results', async () => {
    const data = createGoldData();
    const gold = vi.fn().mockResolvedValue(data);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });

    expect(
      await screen.findByRole('heading', {
        name: 'Xếp hạng chi phí theo mục tiêu Gold',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('form', { name: 'Thông tin nạp Gold' }),
    ).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Tiền tệ nạp' })).toHaveValue(
      'UAH',
    );
    expect(
      await screen.findByRole('region', { name: 'Xếp hạng 41 tiền tệ' }),
    ).toBeVisible();
  });

  it('renders localized reasons for non-rankable gold rows', async () => {
    const data = createGoldData();
    data.offers.CAD = [];
    data.packages = data.packages.map((pack) => ({
      ...pack,
      rate: { ...pack.rate, EUR: 0 },
    }));
    data.fx.GBP = {
      ...data.fx.GBP,
      fxStatus: 'unavailable',
    };
    const gold = vi.fn().mockResolvedValue(data);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });

    const [reasonButton] = await screen.findAllByRole('button', {
      name: 'Không có tổ hợp phù hợp.',
    });

    if (!reasonButton) {
      throw new Error('Missing row reason tooltip trigger');
    }

    await userEvent.click(reasonButton);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Không có tổ hợp phù hợp.',
    );
  });

  it('hides ranking and shows validation feedback for invalid inputs', async () => {
    const gold = vi.fn().mockResolvedValue(createGoldData());
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });
    await screen.findByRole('region', { name: 'Xếp hạng 41 tiền tệ' });
    const target = screen.getByRole('spinbutton', {
      name: 'Số Gold muốn mua',
    });
    await userEvent.clear(target);
    await userEvent.type(target, '0');

    await userEvent.click(
      screen.getByRole('button', { name: 'Thông tin bổ sung' }),
    );
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Nhập số nguyên dương an toàn.',
    );
    expect(
      screen.queryByRole('region', { name: 'Xếp hạng 41 tiền tệ' }),
    ).not.toBeInTheDocument();
  });

  it('hides ranking and shows validation feedback for an invalid Visa rate', async () => {
    const gold = vi.fn().mockResolvedValue(createGoldData());
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });
    await screen.findByRole('region', { name: 'Xếp hạng 41 tiền tệ' });
    const visa = screen.getByRole('spinbutton', {
      name: 'Phí Visa (%)',
    });
    await userEvent.clear(visa);
    await userEvent.type(visa, '101');

    await userEvent.click(
      screen.getByRole('button', { name: 'Thông tin bổ sung' }),
    );
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Nhập số từ 0 đến 100.',
    );
    expect(
      screen.queryByRole('region', { name: 'Xếp hạng 41 tiền tệ' }),
    ).not.toBeInTheDocument();
  });

  it('preserves prior results when refresh fails', async () => {
    const data = createGoldData();
    const gold = vi
      .fn()
      .mockResolvedValueOnce(data)
      .mockRejectedValueOnce(new Error('offline'));
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });
    await screen.findByRole('region', { name: 'Xếp hạng 41 tiền tệ' });
    await userEvent.click(screen.getByRole('button', { name: 'Xem Giá' }));

    await waitFor(() => expect(gold).toHaveBeenCalledTimes(2));
    expect(
      screen.getByRole('region', { name: 'Xếp hạng 41 tiền tệ' }),
    ).toBeVisible();
  });

  it('shows an accessible error and retry when the first load fails', async () => {
    const gold = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(createGoldData());
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <GatewayProvider gateway={createGateway(gold)}>
          {children}
        </GatewayProvider>
      </QueryClientProvider>
    );

    render(<GoldCalculator />, { wrapper });

    expect(await screen.findByRole('alert')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(
      await screen.findByRole('region', { name: 'Xếp hạng 41 tiền tệ' }),
    ).toBeVisible();
  });
});
