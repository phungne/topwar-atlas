import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { refreshPricesUseCase } from '../../../application/usecases/RefreshPricesUseCase/RefreshPricesUseCase';
import { pricingCore } from '../../../domain/cores/Pricing/PricingCore';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { DropDown } from '../../components/atoms/DropDown/DropDown';
import { TextField } from '../../components/atoms/TextField/TextField';
import { Panel } from '../../components/molecules/Panel/Panel';
import { VirtualTable } from '../../components/organisms/VirtualTable/VirtualTable';
import { useGateway } from '../../hooks/UseGateway/useGateway';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { requestError } from '../../utils/RequestError/RequestError';
import type { ICompareRow } from './Compare.types';

const pageSize = 8;

export const Compare = () => {
  const { t, locale, money, number, percent, date } = useLocale();
  const gateway = useGateway();
  const query = useQuery(refreshPricesUseCase(gateway));
  const [packageVnd, setPackageVnd] = useState(235000);
  const [visa, setVisa] = useState('5');
  const [ticket, setTicket] = useState('116');
  const [descending, setDescending] = useState(false);
  const [ratePage, setRatePage] = useState(0);
  const visaValid = pricingCore.isValidVisaPercent(visa);
  const ticketValid = pricingCore.validTicketPrice(ticket);
  const funtap = pricingCore.funtapCost(packageVnd, ticket);
  const estimates =
    query.data && visaValid
      ? pricingCore.rankOptions(query.data, packageVnd, visa)
      : [];
  const regionNames = new Intl.DisplayNames(locale, { type: 'region' });
  const rows: ICompareRow[] = estimates.map((row) => ({
    id: row.currency,
    native: number.format(row.nativeAmount),
    total: row.estimateVnd,
    rate: row.vndPerUnit === null ? '—' : number.format(row.vndPerUnit),
    status: row.fxStatus === 'not-required' ? t('noFx') : t(row.fxStatus),
    stale: row.fxStatus === 'stale',
    country:
      row.currency === 'EUR'
        ? t('euroArea')
        : (regionNames.of(row.currency.slice(0, 2)) ?? row.currency),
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
      country: regionNames.of('VN') ?? 'VN',
      beforeFee: null,
    });
  rows.sort(
    (a, b) =>
      Number(a.total === null) - Number(b.total === null) ||
      ((a.total ?? 0) - (b.total ?? 0)) * (descending ? -1 : 1) ||
      a.id.localeCompare(b.id),
  );
  const pageCount = Math.ceil(rows.length / pageSize);
  const page = Math.min(ratePage, Math.max(0, pageCount - 1));
  const start = page * pageSize;
  const visibleRows = rows.slice(start, start + pageSize);

  return (
    <div className="flex flex-col gap-6">
      <section className="hero">
        <h1 className="text-3xl font-bold tracking-tight">
          {t('compareTitle')}
        </h1>
        <p className="mt-2 text-slate-600">{t('compareIntro')}</p>
        <p className="mt-3 text-sm text-slate-600">{t('disclosure')}</p>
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
        <div
          aria-live="polite"
          className="text-sm text-slate-600"
          role="status"
        >
          {query.data
            ? `${t('snapshot')}: ${date.format(new Date(query.data.capturedAt))}`
            : query.isFetching
              ? t('loading')
              : null}
        </div>
        {query.isError && (
          <Alert variant="error">
            {query.data ? t('refreshFailed') : requestError(query.error)}
          </Alert>
        )}
        {rows.length > 0 && (
          <>
            <div className="space-y-3 pb-4">
              {estimates.some((row) => row.fxStatus === 'stale') && (
                <Alert variant="warning">{t('staleRates')}</Alert>
              )}
              {estimates.some((row) => row.fxStatus === 'unavailable') && (
                <Alert variant="info">{t('unavailableRates')}</Alert>
              )}
            </div>
            <VirtualTable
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
              renderRow={(row) => (
                <>
                  <th className="table-cell w-20" scope="row">
                    {row.id}
                  </th>
                  <td className="table-cell">{row.country}</td>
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
                  <td className="table-cell">
                    <span
                      className="dashboard-status"
                      data-state={
                        row.total === null
                          ? 'unavailable'
                          : row.stale
                            ? 'stale'
                            : row.id === 'Funtap' || row.rate === '—'
                              ? 'none'
                              : 'fresh'
                      }
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="table-cell">{row.rate}</td>
                </>
              )}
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

import { useQuery } from '@tanstack/react-query';
