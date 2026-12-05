import { useState } from 'react';
import { latestPricesOptions } from '../../../application/usecases/RefreshPrices/RefreshPrices';
import {
  denominations,
  funtapCost,
  funtapPackages,
  isValidVisaPercent,
  rankOptions,
  validTicketPrice,
} from '../../../domain/types/Pricing/Pricing';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { Panel } from '../../components/molecules/Panel/Panel';
import { VirtualTable } from '../../components/organisms/VirtualTable/VirtualTable';
import { requestError } from '../../utils/RequestError/RequestError';
import { useLocale } from '../../locales/UseLocale/useLocale';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { mergeClass } from '../../utils/MergeClass/mergeClass';
import type { ICompareRow } from './Compare.types';

export const Compare = () => {
  const { t, money, number, percent, date } = useLocale();
  const gateway = useGateway();
  const query = useQuery(latestPricesOptions(gateway));
  const [packageVnd, setPackageVnd] = useState(235000);
  const [visa, setVisa] = useState('5');
  const [ticket, setTicket] = useState('116');
  const visaValid = isValidVisaPercent(visa);
  const ticketValid = validTicketPrice(ticket);
  const funtap = funtapCost(packageVnd, ticket);
  const estimates =
    query.data && visaValid ? rankOptions(query.data, packageVnd, visa) : [];
  const rows: ICompareRow[] = estimates.map((row) => ({
    id: row.currency,
    native: number.format(row.nativeAmount),
    total: row.estimateVnd,
    rate: row.vndPerUnit === null ? '—' : number.format(row.vndPerUnit),
    status: row.fxStatus === 'not-required' ? t('noFx') : t(row.fxStatus),
    stale: row.fxStatus === 'stale',
    fxDate: row.fxLastUpdatedAt
      ? date.format(new Date(row.fxLastUpdatedAt))
      : '—',
    provider: row.fxEvidence?.selectedProvider ?? '—',
    beforeFee:
      row.vndPerUnit === null || row.estimateVnd === null
        ? null
        : row.nativeAmount * row.vndPerUnit,
  }));
  if (query.data && visaValid && funtap !== null)
    rows.push({
      id: 'Funtap',
      native: number.format(funtap),
      total: funtap,
      rate: '—',
      status: t('noFx'),
      stale: false,
      fxDate: '—',
      provider: 'Funtap',
      beforeFee: null,
    });
  rows.sort(
    (a, b) =>
      (a.total ?? Infinity) - (b.total ?? Infinity) || a.id.localeCompare(b.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="hero flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {t('compareTitle')}
          </h1>
          <p className="mt-2 text-slate-600">{t('compareIntro')}</p>
        </div>
        <Button
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          {query.isFetching
            ? t('refreshing')
            : query.isError && !query.data
              ? t('retry')
              : t('refresh')}
        </Button>
      </section>
      <div aria-live="polite" role="status" className="text-sm text-slate-600">
        {query.data
          ? `${t('snapshot')}: ${date.format(new Date(query.data.capturedAt))}`
          : query.isFetching
            ? t('loading')
            : !query.isError && t('firstLoad')}
      </div>
      {query.isError && (
        <Alert variant="error">
          {query.data ? t('refreshFailed') : requestError(query.error)}
        </Alert>
      )}
      <Panel className="p-4 sm:p-6">
        <div className="three-controls">
          <label className="field">
            {t('package')}
            <select
              value={packageVnd}
              onChange={(event) => setPackageVnd(Number(event.target.value))}
            >
              {denominations.map((value) => (
                <option value={value} key={value}>
                  {money.format(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t('visa')}
            <input
              type="number"
              value={visa}
              aria-invalid={!visaValid}
              onChange={(event) => setVisa(event.target.value)}
            />
            {!visaValid && <small>{t('invalidVisa')}</small>}
          </label>
          <label className="field">
            {t('ticketPrice')}
            <input
              type="number"
              value={ticket}
              aria-invalid={!ticketValid}
              onChange={(event) => setTicket(event.target.value)}
            />
            {!ticketValid && <small>{t('invalidTicket')}</small>}
          </label>
        </div>
        <p className="mt-4 text-sm text-slate-600">{t('disclosure')}</p>
      </Panel>
      {rows.length > 0 && (
        <Panel>
          <h2 className="p-4 text-xl font-bold">{t('rates')}</h2>
          <div className="space-y-3 px-4 pb-4">
            {estimates.some((row) => row.fxStatus === 'stale') && (
              <Alert variant="warning">{t('staleRates')}</Alert>
            )}
            {estimates.some((row) => row.fxStatus === 'unavailable') && (
              <Alert variant="info">{t('unavailableRates')}</Alert>
            )}
          </div>
          <VirtualTable
            label={t('rates')}
            headers={[
              t('currency'),
              t('price'),
              t('total'),
              t('difference'),
              t('beforeFee'),
              t('fee'),
              t('rateStatus'),
              t('fx'),
              t('rateTime'),
              t('source'),
            ]}
            rows={rows}
            getRowKey={(row) => row.id}
            maxHeight={520}
            renderRow={(row) => (
              <>
                <th scope="row" className="table-cell w-20">
                  {row.id}
                </th>
                <td className="table-cell">{row.native}</td>
                <td className="table-cell">
                  <strong>
                    {row.total === null ? '—' : money.format(row.total)}
                  </strong>
                </td>
                <td className="table-cell">
                  {row.total === null || funtap === null
                    ? '—'
                    : percent.format((row.total - funtap) / funtap)}
                </td>
                <td className="table-cell">
                  {row.beforeFee === null ? '—' : money.format(row.beforeFee)}
                </td>
                <td className="table-cell">
                  {row.beforeFee === null || row.total === null
                    ? '—'
                    : money.format(row.total - row.beforeFee)}
                </td>
                <td
                  className={mergeClass(
                    'table-cell',
                    row.stale && 'text-amber-800',
                  )}
                >
                  {row.status}
                </td>
                <td className="table-cell">{row.rate}</td>
                <td className="table-cell">{row.fxDate}</td>
                <td className="table-cell">{row.provider}</td>
              </>
            )}
          />
        </Panel>
      )}
      <Panel>
        <h2 className="p-4 text-xl font-bold">{t('funtap')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {[t('package'), t('ticketCount'), t('funtapCost')].map(
                  (label) => (
                    <th key={label} className="border-b p-3">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {Array.from(funtapPackages, ([value, tickets]) => (
                <tr
                  key={value}
                  className={mergeClass(value === packageVnd && 'bg-teal-50')}
                >
                  <th scope="row" className="p-3">
                    <Button
                      aria-pressed={value === packageVnd}
                      variant="secondary"
                      onClick={() => setPackageVnd(value)}
                    >
                      {money.format(value)}
                    </Button>
                  </th>
                  <td className="p-3">{number.format(tickets)}</td>
                  <td className="p-3">
                    {(() => {
                      const cost = funtapCost(value, ticket);
                      return cost === null ? '—' : money.format(cost);
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
import { useQuery } from '@tanstack/react-query';
