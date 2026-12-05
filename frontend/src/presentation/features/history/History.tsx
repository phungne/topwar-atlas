import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { HISTORY_RANGES } from '../../../domain/constants/routing';
import { historyOptions } from '../../../application/usecases/LoadHistory/LoadHistory';
import { buildTimeline, getQuote } from '../../../domain/types/History/History';
import {
  currencies,
  denominations,
} from '../../../domain/types/Pricing/Pricing';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { LineChart } from '../../components/organisms/LineChart/LineChart';
import { Panel } from '../../components/molecules/Panel/Panel';
import { requestError } from '../../utils/RequestError/RequestError';
import { useLocale } from '../../locales/UseLocale/useLocale';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { APP_VIEWS } from '../../Router/Router/Router.constants';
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
  const query = useQuery(historyOptions(gateway, range, currency));
  const snapshots = query.data?.snapshots ?? [];
  const points = buildTimeline(snapshots, query.data?.intervalMs);
  const lines = selected.map((denomination) => ({
    denomination,
    quotes: points.map((point) => getQuote(point, denomination, currency)),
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
        <div className="flex flex-wrap gap-2" aria-label={t('ranges')}>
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
        <label className="field max-w-xs">
          {t('channel')}
          <select
            value={currency}
            onChange={(event) =>
              void updateSearch({ currency: event.target.value })
            }
          >
            {[...currencies].sort().map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
        <div
          className="flex flex-wrap gap-2"
          aria-label={t('denominations')}
          role="group"
        >
          {denominations.map((denomination) => (
            <Button
              key={denomination}
              variant={
                selected.includes(denomination) ? 'primary' : 'secondary'
              }
              aria-pressed={selected.includes(denomination)}
              onClick={() => toggle(denomination)}
            >
              {money.format(denomination)}
            </Button>
          ))}
        </div>
        {query.isPending && (
          <p role="status" className="text-slate-600">
            {t('loading')}
          </p>
        )}
        {query.isError && (
          <Alert
            variant="error"
            action={
              <Button onClick={() => void query.refetch()} variant="secondary">
                {t('retry')}
              </Button>
            }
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
              title={t('historyTitle')}
              description={`${rangeLabel(range)} · ${currency} · ${t('historyFee')} ${t('historyGap')}`}
              dates={points.map(({ date }) => date)}
              series={lines.map(({ denomination, quotes }) => ({
                id: String(denomination),
                label: money.format(denomination),
                color: colors[denominations.indexOf(denomination)] ?? '#057979',
                data: quotes.map((quote) => quote?.estimateVnd ?? null),
              }))}
              formatDate={(value) => chartDate.format(value)}
              formatMoney={(value) => money.format(value)}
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
