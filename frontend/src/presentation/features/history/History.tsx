import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { useLoadHistory } from '../../../application/usecases/LoadHistoryUseCase/LoadHistoryUseCase.hooks';
import { HISTORY_WINDOW, ROUTE_PATHS } from '../../../domain/constants/routing';
import { historyCore } from '../../../domain/cores/History/HistoryCore';
import { pricingCore } from '../../../domain/cores/Pricing/PricingCore';
import type { IPriceSnapshot } from '../../../domain/types/Pricing/Pricing.types';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { DropDown } from '../../components/atoms/DropDown/DropDown';
import { Panel } from '../../components/molecules/Panel/Panel';
import { LineChart } from '../../components/organisms/LineChart/LineChart';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { APP_VIEWS } from '../../Router/Router/Router.constants';
import { requestError } from '../../utils/RequestError/RequestError';
import type { IHistoryFilterState, IHistoryProps } from './History.types';

const EMPTY_SNAPSHOTS: IPriceSnapshot[] = [];

const colors = [
  '#057979',
  '#bd480f',
  '#7548a8',
  '#1d639f',
  '#8a6d00',
  '#ae3666',
  '#427722',
  '#694233',
];

export const History = ({ range, currency }: IHistoryProps) => {
  const { t, money, chartDate, chartTickDate } = useLocale();
  const navigate = useNavigate();
  const gateway = useGateway();
  const [filterState, setFilterState] = useState<IHistoryFilterState>({
    currency,
    initialized: false,
    selectedPackageId: '',
  });
  const query = useLoadHistory(gateway, HISTORY_WINDOW, currency);
  const snapshots = query.data?.snapshots ?? EMPTY_SNAPSHOTS;
  const filters = useMemo(
    () => historyCore.deriveFilters(snapshots, currency),
    [currency, snapshots],
  );
  const points = historyCore.buildTimeline(snapshots, query.data?.intervalMs);

  if (
    query.data &&
    (filterState.currency !== currency || filterState.data !== query.data)
  ) {
    setFilterState((current) => {
      if (current.currency !== currency || !current.initialized) {
        return {
          currency,
          data: query.data,
          initialized: true,
          selectedPackageId: filters.packages[0]?.packageId ?? '',
        };
      }

      return {
        ...current,
        data: query.data,
        selectedPackageId: filters.packages.some(
          ({ packageId }) => packageId === current.selectedPackageId,
        )
          ? current.selectedPackageId
          : (filters.packages[0]?.packageId ?? ''),
      };
    });
  }

  const selectedPackageId =
    filterState.currency === currency && filterState.initialized
      ? filterState.selectedPackageId
      : (filters.packages[0]?.packageId ?? '');
  const matchingPackages = filters.packages.filter(
    ({ packageId }) => packageId === selectedPackageId,
  );
  const lines = matchingPackages.map((packageOption, index) => {
    const quotes = points.map((point) =>
      historyCore.getQuote(point, packageOption.packageId, currency),
    );

    return {
      packageOption,
      quotes,
      series: {
        id: packageOption.packageId,
        label: money.format(packageOption.packageVnd),
        color: colors[index % colors.length] ?? '#057979',
        data: quotes.map((quote) => quote?.estimateVnd ?? null),
        connectPoints: Boolean(query.data?.intervalMs),
      },
    };
  });
  const hasStale = lines.some(({ quotes }) =>
    quotes.some((quote) => quote?.fxStatus === 'stale'),
  );
  const hasQuotes = lines.some(({ quotes }) =>
    quotes.some((quote) => quote?.estimateVnd != null),
  );
  const hasNoSelection = !selectedPackageId;
  const updateSearch = (next: { currency?: string }) =>
    navigate({
      to: ROUTE_PATHS.HOME,
      search: {
        view: APP_VIEWS.HISTORY,
        range,
        currency: next.currency ?? currency,
      },
    });

  const updateSelectedPackage = (next: string) => {
    setFilterState((current) => ({
      ...current,
      initialized: true,
      selectedPackageId: next,
    }));
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="hero">
        <h1 className="text-3xl font-bold tracking-tight">
          {t('historyTitle')}
        </h1>
        <p className="mt-2 text-slate-600">{t('historyIntro')}</p>
      </section>
      <Panel className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-4 sm:max-w-xl sm:grid-cols-2">
          <DropDown
            className="w-full"
            label={t('channel')}
            value={currency}
            onValueChange={(value) => void updateSearch({ currency: value })}
          >
            {[...pricingCore.currencies].sort().map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </DropDown>
          <DropDown
            className="w-full"
            label={t('historyPackages')}
            value={selectedPackageId}
            onValueChange={updateSelectedPackage}
          >
            {!selectedPackageId && (
              <option value="">{t('historyNoneSelected')}</option>
            )}
            {filters.packages.map(({ packageId, packageVnd }) => (
              <option key={packageId} value={packageId}>
                {money.format(packageVnd)}
              </option>
            ))}
          </DropDown>
        </div>
        {query.isPending && (
          <p className="text-slate-600" role="status">
            {t('loading')}
          </p>
        )}
        {query.isError && (
          <Alert
            action={
              <Button variant="secondary" onClick={() => void query.refetch()}>
                {t('retry')}
              </Button>
            }
            variant="error"
          >
            {requestError(query.error)}
          </Alert>
        )}
        {query.data && !snapshots.length && (
          <Alert variant="info">{t('noHistory')}</Alert>
        )}
        {query.data && snapshots.length > 0 && hasNoSelection && (
          <Alert variant="info">{t('historySelect')}</Alert>
        )}
        {query.data &&
          snapshots.length > 0 &&
          !hasNoSelection &&
          !hasQuotes && <Alert variant="info">{t('noQuotes')}</Alert>}
        {hasQuotes && (
          <div className="min-w-0">
            <LineChart
              key={`${currency}-${selectedPackageId}`}
              chartError={t('historyChartError')}
              dataTable={t('historyChartData')}
              dateLabel={t('historyChartDate')}
              dates={points.map(({ date }) => date)}
              description={`${t('historyMonth')} · ${currency} · ${t('historyFee')} · ${t('historyGap')}`}
              estimateLabel={t('historyChartEstimate')}
              formatDate={(value) => chartDate.format(value)}
              formatMoney={(value) => money.format(value)}
              formatTick={(value) => chartTickDate.format(value)}
              series={lines.map(({ series }) => series)}
              title={t('historyTitle')}
              unavailable={t('unavailable')}
            />
          </div>
        )}
        <p className="text-sm text-slate-600">
          {t('historyFee')} {t('historyGap')} {hasStale && t('historyStale')}
        </p>
      </Panel>
    </div>
  );
};
