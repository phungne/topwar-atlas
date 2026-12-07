import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import type { PropsWithChildren } from 'react';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  QueryClient,
  QueryClientProvider,
} from '../../../../application/usecases/queryRuntime';
import type {
  IPriceOption,
  IPricePackage,
  IPriceSnapshot,
} from '../../../../domain/types/Pricing/Pricing.types';
import type {
  IHistoryData,
  ITopupGateway,
  THistoryRange,
} from '../../../../domain/types/Topup/Topup.types';
import { GatewayProvider } from '../../../components/providers/GatewayProvider/GatewayProvider';
import { History } from '../History';

vi.mock('../../../components/organisms/LineChart/LineChart', () => ({
  LineChart: ({
    series,
  }: {
    series: Array<{ connectPoints?: boolean; id: string }>;
  }) => (
    <output
      data-connect-points={series.map(({ connectPoints }) => connectPoints)}
      data-testid="series"
    >
      {series.map(({ id }) => id).join(',')}
    </output>
  ),
}));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en-US',
    resources: {
      'en-US': {
        translation: {
          historyTitle: 'Price history',
          historyIntro: 'Intro',
          historyPrices: 'Native price',
          historyPackages: 'Package value',
          historyNoMatches: 'No packages match both filters.',
          historySelect: 'No packages are available for this currency.',
          historyNoneSelected: 'None selected',
          historyNoHistory: 'There are no snapshots in this week.',
          historyNoQuotes: 'No prices are available for this selection.',
          historyGap: 'Missing data is shown as gaps.',
          historyFee: '5% Visa fee',
          historyStale: 'Stale rates are in use.',
          historyAttribution: 'Lightweight Charts by TradingView',
          loading: 'Loading…',
          retry: 'Try again',
          unavailable: 'Unavailable',
          noHistory: 'There are no snapshots in this week.',
          noQuotes: 'No prices are available for this selection.',
          loadFailed: 'Could not load data.',
        },
      },
    },
  });
});

const makePackage = (
  packageId: string,
  packageVnd: number,
  nativeAmount: number,
  currency: string,
  fxStatus?: IPriceOption['fxStatus'],
): IPricePackage => {
  let vndPerUnit: number | null = 25000;

  if (currency === 'VND') {
    vndPerUnit = 1;
  }
  if (fxStatus === 'unavailable') {
    vndPerUnit = null;
  }

  const option: IPriceOption = {
    currency,
    nativeAmount,
    fxStatus: fxStatus ?? (currency === 'VND' ? 'not-required' : 'fresh'),
    vndPerUnit,
    fxLastUpdatedAt: null,
    fxEvidence: null,
  };

  return { packageId, packageVnd, options: [option] };
};

const makeSnapshot = (
  capturedAt: string,
  packages: IPricePackage[],
): IPriceSnapshot => ({
  capturedAt,
  generatedAt: capturedAt,
  packages,
});

const snapshots: IHistoryData = {
  intervalMs: 86_400_000,
  snapshots: [
    makeSnapshot('2026-12-05T20:00:00Z', [
      makePackage('alpha', 10000, 4.99, 'USD'),
      makePackage('beta', 20000, 4.99, 'USD'),
    ]),
    makeSnapshot('2026-12-06T20:00:00Z', [
      makePackage('alpha', 10000, 5.99, 'USD'),
      makePackage('beta', 20000, 4.99, 'USD'),
    ]),
  ],
};

const renderHistory = (
  range: THistoryRange,
  currency: string,
  history: ITopupGateway['history'],
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  }),
) => {
  const gateway = { history } as ITopupGateway;
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>
      <GatewayProvider gateway={gateway}>{children}</GatewayProvider>
    </QueryClientProvider>
  );
  const view = render(<History currency={currency} range={range} />, {
    wrapper,
  });

  return { ...view, client };
};

describe('History feature', () => {
  it('selects one package by default and switches the chart to another', async () => {
    const user = userEvent.setup();

    renderHistory('1w', 'USD', vi.fn().mockResolvedValue(snapshots));

    const packages = await screen.findByRole('combobox', {
      name: 'Package value',
    });
    await waitFor(() => expect(packages).toHaveValue('alpha'));
    expect(screen.queryByRole('combobox', { name: 'Native price' })).toBeNull();
    expect(screen.getByTestId('series')).toHaveTextContent(/^alpha$/);
    await user.selectOptions(packages, 'beta');
    expect(packages).toHaveValue('beta');
    expect(screen.getByTestId('series')).toHaveTextContent(/^beta$/);
  });

  it('shows loading while the seven-day request is pending', () => {
    const history = vi
      .fn()
      .mockReturnValue(new Promise<IHistoryData>(() => undefined));

    renderHistory('1w', 'USD', history);

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it.each(['today', '3d', '1w', '1m'] as const)(
    'requests only the seven-day API range for a legacy %s link',
    async (range) => {
      const history = vi.fn().mockResolvedValue(snapshots);

      renderHistory(range, 'USD', history);

      await waitFor(() => expect(history).toHaveBeenCalledOnce());
      expect(history).toHaveBeenCalledWith(
        '1w',
        'USD',
        expect.any(AbortSignal),
      );
      expect(screen.queryByRole('group', { name: 'Date range' })).toBeNull();
      expect(
        screen.queryByRole('group', { name: 'Tracked package values' }),
      ).toBeNull();
    },
  );

  it('keeps observations isolated when history has no interval metadata', async () => {
    const history = vi.fn().mockResolvedValue({
      snapshots: snapshots.snapshots,
    });

    renderHistory('1w', 'USD', history);

    expect(await screen.findByTestId('series')).toHaveAttribute(
      'data-connect-points',
      'false',
    );
  });

  it('preserves a selected package on refresh and falls back when it disappears', async () => {
    const history = vi
      .fn()
      .mockResolvedValueOnce(snapshots)
      .mockResolvedValueOnce(snapshots)
      .mockResolvedValueOnce({
        snapshots: [
          makeSnapshot('2026-12-07T20:00:00Z', [
            makePackage('alpha', 10000, 5.99, 'USD'),
            makePackage('gamma', 30000, 6.99, 'USD'),
          ]),
        ],
      });
    const user = userEvent.setup();
    const { client } = renderHistory('1w', 'USD', history);
    const packages = await screen.findByRole('combobox', {
      name: 'Package value',
    });
    await waitFor(() => expect(packages).toHaveValue('alpha'));
    await user.selectOptions(packages, 'beta');
    await client.invalidateQueries();
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2));
    expect(packages).toHaveValue('beta');
    await client.invalidateQueries();
    await waitFor(() => expect(packages).toHaveValue('alpha'));
    expect(screen.getByTestId('series')).toHaveTextContent(/^alpha$/);
  });

  it('shows empty history and a localized retryable request error', async () => {
    const empty = renderHistory(
      '1w',
      'USD',
      vi.fn().mockResolvedValue({ snapshots: [] }),
    );
    expect(
      await screen.findByText('There are no snapshots in this week.'),
    ).toBeVisible();
    empty.unmount();

    const history = vi.fn().mockRejectedValue(new Error('network'));
    renderHistory('1w', 'USD', history);
    expect(await screen.findByText('Could not load data.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('shows no available package when snapshots have none in the selected currency', async () => {
    renderHistory(
      '1w',
      'USD',
      vi.fn().mockResolvedValue({
        snapshots: [
          makeSnapshot('2026-12-06T20:00:00Z', [
            makePackage('euro', 10000, 4.99, 'EUR'),
          ]),
        ],
      }),
    );

    expect(
      await screen.findByText('No packages are available for this currency.'),
    ).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Package value' })).toHaveValue(
      '',
    );
    expect(screen.queryByTestId('series')).toBeNull();
  });

  it('resets options and requests isolated data after changing currency', async () => {
    const euroData: IHistoryData = {
      snapshots: [
        makeSnapshot('2026-12-06T20:00:00Z', [
          makePackage('euro-package', 30000, 7.99, 'EUR'),
        ]),
      ],
    };
    const history = vi
      .fn()
      .mockImplementation((_range: THistoryRange, nextCurrency: string) =>
        Promise.resolve(nextCurrency === 'USD' ? snapshots : euroData),
      );
    const { rerender } = renderHistory('today', 'USD', history);

    const packages = await screen.findByRole('combobox', {
      name: 'Package value',
    });
    await waitFor(() => expect(packages).toHaveValue('alpha'));
    rerender(<History currency="EUR" range="today" />);

    await waitFor(() => expect(packages).toHaveValue('euro-package'));
    expect(history).toHaveBeenLastCalledWith(
      '1w',
      'EUR',
      expect.any(AbortSignal),
    );
    expect(packages).toHaveTextContent('30,000');
    expect(screen.getByTestId('series')).toHaveTextContent(/^euro-package$/);
  });

  it('retains the stale-rate notice and shows unavailable estimates as no quotes', async () => {
    const stale = renderHistory(
      '1w',
      'USD',
      vi.fn().mockResolvedValue({
        snapshots: [
          makeSnapshot('2026-12-06T20:00:00Z', [
            makePackage('stale', 10000, 4.99, 'USD', 'stale'),
          ]),
        ],
      }),
    );
    expect(await screen.findByText(/Stale rates are in use/)).toBeVisible();
    stale.unmount();

    renderHistory(
      '1w',
      'USD',
      vi.fn().mockResolvedValue({
        snapshots: [
          makeSnapshot('2026-12-06T20:00:00Z', [
            makePackage('unavailable', 10000, 4.99, 'USD', 'unavailable'),
          ]),
        ],
      }),
    );
    expect(
      await screen.findByText('No prices are available for this selection.'),
    ).toBeVisible();
  });
});
