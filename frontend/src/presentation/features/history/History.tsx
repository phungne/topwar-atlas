import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { loadHistoryUseCase } from '../../../application/usecases/LoadHistoryUseCase/LoadHistoryUseCase';
import { HISTORY_RANGES } from '../../../domain/constants/routing';
import { historyCore } from '../../../domain/cores/History/HistoryCore';
import { pricingCore } from '../../../domain/cores/Pricing/PricingCore';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { Panel } from '../../components/molecules/Panel/Panel';
import { LineChart } from '../../components/organisms/LineChart/LineChart';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { APP_VIEWS } from '../../Router/Router/Router.constants';
import { requestError } from '../../utils/RequestError/RequestError';
import type { IHistoryProps } from './History.types';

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
  const { t, money, chartDate, rangeLabel } = useLocale();
  const navigate = useNavigate();
  const gateway = useGateway();
  const [selected, setSelected] = useState([131000, 235000, 529000]);
  const query = useQuery(loadHistoryUseCase(gateway, range, currency));
  const snapshots = query.data?.snapshots ?? [];
  const points = historyCore.buildTimeline(snapshots, query.data?.intervalMs);
  const lines = selected.map((denomination) => ({
    denomination,
    quotes: points.map((point) =>
      historyCore.getQuote(point, denomination, currency),
    ),
  }));
  const hasStale = lines.some(({ quotes }) =>
    quotes.some((quote) => quote?.fxStatus === 'stale'),
  );
  const hasQuotes = lines.some(({ quotes }) =>
    quotes.some((quote) => quote?.estimateVnd != null),
  );
  const updateSearch = (next: { range?: typeof range; currency?: string }) =>
    navigate({
      to: '/',
      search: {
        view: APP_VIEWS.HISTORY,
        range: next.range ?? range,
        currency: next.currency ?? currency,
      },
    });

  const toggle = (value: number) => {
    setSelected((current) =>
      current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value],
    );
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
        <div aria-label={t('ranges')} className="flex flex-wrap gap-2">
          {HISTORY_RANGES.map((value) => (
            <Button
              key={value}
              aria-pressed={value === range}
              variant={value === range ? 'primary' : 'secondary'}
              onClick={() => void updateSearch({ range: value })}
            >
              {rangeLabel(value)}
            </Button>
          ))}
        </div>
        <DropDown
          className="max-w-xs"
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
        <div
          aria-label={t('denominations')}
          className="flex flex-wrap gap-2"
          role="group"
        >
          {pricingCore.denominations.map((denomination) => (
            <Button
              key={denomination}
              aria-pressed={selected.includes(denomination)}
              variant={
                selected.includes(denomination) ? 'primary' : 'secondary'
              }
              onClick={() => toggle(denomination)}
            >
              {money.format(denomination)}
            </Button>
          ))}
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
        {query.data && !selected.length && (
          <Alert variant="info">{t('selectSeries')}</Alert>
        )}
        {query.data && selected.length > 0 && !hasQuotes && (
          <Alert variant="info">
            {t(snapshots.length ? 'noQuotes' : 'noHistory')}
          </Alert>
        )}
        {hasQuotes && (
          <div className="min-w-0">
            <LineChart
              dates={points.map(({ date }) => date)}
              description={`${rangeLabel(range)} · ${currency} · ${t('historyFee')} ${t('historyGap')}`}
              formatDate={(value) => chartDate.format(value)}
              formatMoney={(value) => money.format(value)}
              series={lines.map(({ denomination, quotes }) => ({
                id: String(denomination),
                label: money.format(denomination),
                color:
                  colors[pricingCore.denominations.indexOf(denomination)] ??
                  '#057979',
                data: quotes.map((quote) => quote?.estimateVnd ?? null),
              }))}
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

import { useQuery } from '@tanstack/react-query';

import { DropDown } from '../../components/atoms/DropDown/DropDown';
