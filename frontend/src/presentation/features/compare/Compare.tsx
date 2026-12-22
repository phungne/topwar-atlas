import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import {
  BENCHMARK_VND,
  comparePaymentTotals,
  isDailyFxSnapshotStale,
} from '../../../../../public/engine.mjs';
import { useRefreshPrices } from '../../../application/usecases/RefreshPricesUseCase/RefreshPricesUseCase.hooks';
import { pricingCore } from '../../../domain/cores/Pricing/PricingCore';
import { Button } from '../../components/atoms/Button/Button';
import { DropDown } from '../../components/atoms/DropDown/DropDown';
import { TextField } from '../../components/atoms/TextField/TextField';
import { Tooltip } from '../../components/atoms/Tooltip/Tooltip';
import { Panel } from '../../components/molecules/Panel/Panel';
import { DataTable } from '../../components/organisms/DataTable/DataTable';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { formatNumber } from '../../utils/FormatNumber/formatNumber';
import { requestError } from '../../utils/RequestError/RequestError';
import type { ICompareRow } from './Compare.types';

const pageSize = 8;

const getRateDisplayState = (row: ICompareRow) => {
  if (row.total === null) {
    return 'unavailable';
  }
  if (row.stale) {
    return 'stale';
  }
  if (row.id === 'Funtap' || row.rate === '—') {
    return 'none';
  }

  return 'fresh';
};

export const Compare = () => {
  const { t, locale, money, number, percent, date } = useLocale();
  const gateway = useGateway();
  const query = useRefreshPrices(gateway);
  const [packageVnd, setPackageVnd] = useState(BENCHMARK_VND);
  const [visa, setVisa] = useState('5');
  const [ticket, setTicket] = useState('116');
  const [descending, setDescending] = useState(false);
  const [ratePage, setRatePage] = useState(0);
  const snapshotStale = query.data
    ? isDailyFxSnapshotStale(query.data.capturedAt, query.dataUpdatedAt)
    : false;
  const visaValid = pricingCore.isValidVisaPercent(visa);
  const ticketValid = pricingCore.validTicketPrice(ticket);
  const funtap = pricingCore.funtapCost(packageVnd, ticket);
  const estimates =
    query.data && visaValid
      ? pricingCore.rankOptions(query.data, packageVnd, visa)
      : [];
  const regionNames = new Intl.DisplayNames(locale, { type: 'region' });

  const getFxStatus = (status: (typeof estimates)[number]['fxStatus']) => {
    if (status === 'not-required') {
      return 'noFx';
    }
    if (snapshotStale && status === 'fresh') {
      return 'stale';
    }

    return status;
  };

  const rows: ICompareRow[] = estimates.map((row) => ({
    id: row.currency,
    native: number.format(row.nativeAmount),
    total: row.estimateVnd,
    rate: row.vndPerUnit === null ? '—' : number.format(row.vndPerUnit),
    status: t(getFxStatus(row.fxStatus)),
    stale:
      row.fxStatus === 'stale' || (snapshotStale && row.fxStatus === 'fresh'),
    country:
      row.currency === 'EUR'
        ? t('euroArea')
        : (regionNames.of(row.currency.slice(0, 2)) ?? row.currency),
    beforeFee:
      row.vndPerUnit === null || row.estimateVnd === null
        ? null
        : row.nativeAmount * row.vndPerUnit,
  }));

  if (query.data && visaValid && funtap !== null) {
    rows.push({
      id: 'Funtap',
      native: number.format(funtap),
      total: funtap,
      rate: '—',
      status: t('noFx'),
      stale: false,
      country: regionNames.of('VN') ?? 'VN',
      beforeFee: null,
    });
  }

  rows.sort((a, b) =>
    comparePaymentTotals(a.total, b.total, a.id, b.id, descending),
  );
  const pageCount = Math.ceil(rows.length / pageSize);
  const page = Math.min(ratePage, Math.max(0, pageCount - 1));
  const start = page * pageSize;
  const visibleRows = rows.slice(start, start + pageSize);
  let snapshotStatus: BASE.TNullableString = null;

  if (query.data) {
    const capturedAt = date.format(new Date(query.data.capturedAt));
    snapshotStatus = `${t('snapshot')}: ${capturedAt}`;
  } else if (query.isFetching) {
    snapshotStatus = t('loading');
  } else if (!query.isError) {
    snapshotStatus = t('notReady');
  }

  const renderComparisonRow = (row: ICompareRow) => {
    const difference =
      row.total === null || funtap === null
        ? null
        : (row.total - funtap) / funtap;
    const fee =
      row.total === null || row.beforeFee === null
        ? null
        : row.total - row.beforeFee;

    return (
      <>
        <th className="table-cell w-20" scope="row">
          {row.id}
        </th>
        <td className="table-cell">{row.country}</td>
        <td className="table-cell">{row.native}</td>
        <td className="table-cell">
          <strong>{formatNumber(row.total, money)}</strong>
        </td>
        <td className="table-cell">{formatNumber(difference, percent)}</td>
        <td className="table-cell">{formatNumber(row.beforeFee, money)}</td>
        <td className="table-cell">{formatNumber(fee, money)}</td>
        <td className="table-cell">
          <span
            className="dashboard-status"
            data-state={getRateDisplayState(row)}
          >
            {row.status}
          </span>
        </td>
        <td className="table-cell">{row.rate}</td>
      </>
    );
  };

  let refreshNotice: string | null = null;

  if (query.isError) {
    refreshNotice = query.data ? t('refreshFailed') : requestError(query.error);
  }

  const noticeItems = [
    snapshotStatus,
    t('disclosure'),
    refreshNotice,
    snapshotStale || estimates.some((row) => row.fxStatus === 'stale')
      ? t('staleRates')
      : null,
    estimates.some((row) => row.fxStatus === 'unavailable')
      ? t('unavailableRates')
      : null,
  ].filter((item): item is string => item !== null);

  return (
    <div className="flex flex-col gap-6">
      <section className="hero">
        <div className="compare-title-row">
          <h1 className="text-3xl font-bold tracking-tight">
            {t('compareTitle')}
          </h1>
          {noticeItems.length > 0 && (
            <Tooltip
              accessibleLabel={t('disclosure')}
              content={
                <span className="tooltip-notices">
                  {noticeItems.map((notice) => (
                    <span key={notice}>{notice}</span>
                  ))}
                </span>
              }
            />
          )}
        </div>
        <p className="mt-2 text-slate-600">{t('compareIntro')}</p>
      </section>
      <Panel className="dashboard-table-card">
        <div className="dashboard-table-toolbar">
          <div>
            <h2 className="text-xl font-bold">{t('rates')}</h2>
            <p className="dashboard-table-caption">
              {t('rateResultCount', { count: rows.length })}
            </p>
          </div>
          <div
            aria-label={t('rates')}
            className="dashboard-table-controls compare-filters"
            role="group"
          >
            <TextField
              error={!visaValid}
              helperText={!visaValid ? t('invalidVisa') : undefined}
              label={t('visa')}
              type="number"
              value={visa}
              onChange={(event) => setVisa(event.target.value)}
            />
            <TextField
              error={!ticketValid}
              helperText={!ticketValid ? t('invalidTicket') : undefined}
              label={t('ticketPrice')}
              type="number"
              value={ticket}
              onChange={(event) => setTicket(event.target.value)}
            />

            <DropDown
              label={t('funtap')}
              value={packageVnd}
              onValueChange={(value) => {
                setPackageVnd(Number(value));
                setRatePage(0);
              }}
            >
              {pricingCore.denominations.map((value) => {
                const tickets = pricingCore.funtapPackages.get(value);
                const cost = pricingCore.funtapCost(value, ticket);

                return (
                  <option key={value} value={value}>
                    {money.format(value)} · {t('ticketCount')}:{' '}
                    {tickets === undefined ? '—' : number.format(tickets)} ·{' '}
                    {t('funtapCost')}:{' '}
                    {cost === null ? '—' : money.format(cost)}
                  </option>
                );
              })}
            </DropDown>
            <DropDown
              accessibleLabel={t('rateSort')}
              value={descending ? 'descending' : 'ascending'}
              onValueChange={(value) => {
                setDescending(value === 'descending');
                setRatePage(0);
              }}
            >
              <option value="ascending">{t('rateSortLow')}</option>
              <option value="descending">{t('rateSortHigh')}</option>
            </DropDown>
            <Button
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {query.isFetching ? t('refreshing') : t('refresh')}
            </Button>
          </div>
        </div>
        {rows.length > 0 && (
          <>
            <DataTable
              getRowClassName={(row) =>
                row.id === 'Funtap' ? 'dashboard-funtap-row' : undefined
              }
              getRowKey={(row) => row.id}
              headers={[
                t('currency'),
                t('country'),
                t('price'),
                t('total'),
                t('difference'),
                t('beforeFee'),
                t('fee'),
                t('rateStatus'),
                t('fx'),
              ]}
              label={t('rates')}
              maxHeight={520}
              renderRow={renderComparisonRow}
              rows={visibleRows}
            />
            <div className="dashboard-table-footer">
              <p aria-live="polite">
                {t('ratePageSummary', {
                  start: visibleRows.length ? start + 1 : 0,
                  end: start + visibleRows.length,
                  total: rows.length,
                })}
              </p>
              {pageCount > 1 && (
                <nav aria-label={t('rates')} className="dashboard-pagination">
                  <Button
                    aria-label={t('ratePrevious')}
                    disabled={page === 0}
                    variant="secondary"
                    onClick={() => setRatePage(page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" size={16} />
                  </Button>
                  {Array.from({ length: pageCount }, (_, index) => (
                    <Button
                      key={index}
                      aria-current={index === page ? 'page' : undefined}
                      variant={index === page ? 'primary' : 'secondary'}
                      onClick={() => setRatePage(index)}
                    >
                      {index + 1}
                    </Button>
                  ))}
                  <Button
                    aria-label={t('rateNext')}
                    disabled={page === pageCount - 1}
                    variant="secondary"
                    onClick={() => setRatePage(page + 1)}
                  >
                    <ChevronRight aria-hidden="true" size={16} />
                  </Button>
                </nav>
              )}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
};
