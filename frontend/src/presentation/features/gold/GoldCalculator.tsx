import { type FormEvent, useState } from 'react';

import {
  goldCurrencies,
  isValidGoldTarget,
  isValidVisaPercent,
  rankGoldOffers,
} from '../../../../../public/gold-engine.mjs';
import { useRefreshGold } from '../../../application/usecases/RefreshGoldUseCase/RefreshGoldUseCase.hooks';
import { GOLD_ROW_REASONS } from '../../../domain/constants/Gold.constants';
import type { TGoldRowReason } from '../../../domain/constants/Gold.constants.types';
import { DEFAULT_CURRENCY } from '../../../domain/constants/routing';
import { Alert } from '../../components/atoms/Alert/Alert';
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

type TGoldRow = ReturnType<typeof rankGoldOffers>['rows'][number];

interface IGoldRowRendererParams {
  date: Intl.DateTimeFormat;
  money: Intl.NumberFormat;
  number: Intl.NumberFormat;
  row: TGoldRow;
  t: ReturnType<typeof useLocale>['t'];
}

const getGoldRowReasonTranslationKey = (
  reason: TGoldRowReason | null,
): 'goldPackageMissing' | 'goldNoEligibleCard' | 'goldFxUnavailable' | null => {
  if (reason === GOLD_ROW_REASONS.PACKAGE_PRICE_MISSING) {
    return 'goldPackageMissing';
  }
  if (reason === GOLD_ROW_REASONS.NO_ELIGIBLE_CARD) {
    return 'goldNoEligibleCard';
  }
  if (reason === GOLD_ROW_REASONS.FX_UNAVAILABLE) {
    return 'goldFxUnavailable';
  }
  return null;
};

const renderGoldRow = ({
  date,
  money,
  number,
  row,
  t,
}: IGoldRowRendererParams) => {
  const reasonKey = getGoldRowReasonTranslationKey(row.reason);
  const reason = reasonKey ? t(reasonKey) : null;

  const composition =
    row.card === null
      ? '—'
      : `${number.format(row.card.gold)} + ${number.format(row.card.bonus)}`;

  return (
    <>
      <th className="table-cell" scope="row">
        {row.rank ?? '—'}
      </th>
      <td className="table-cell">
        <strong>{row.currency}</strong>
      </td>
      <td className="table-cell">{formatNumber(row.goldInBudget, number)}</td>
      <td className="table-cell">
        {row.card ? `${number.format(row.card.price)} ${row.currency}` : '—'}
      </td>
      <td className="table-cell">
        {composition}
        {row.card && (
          <>
            <br />
            {t('goldTotalSurplus', {
              total: formatNumber(row.goldTotal, number),
              surplus: formatNumber(row.surplusGold, number),
            })}
          </>
        )}
      </td>
      <td className="table-cell">{formatNumber(row.beforeFeeVnd, money)}</td>
      <td className="table-cell">{formatNumber(row.feeVnd, money)}</td>
      <td className="table-cell">
        <strong>{formatNumber(row.totalVnd, money)}</strong>
        {reason && (
          <>
            <br />
            <Tooltip accessibleLabel={reason} content={reason} />
          </>
        )}
      </td>
      <td className="table-cell">
        <span
          className="dashboard-status"
          data-state={
            row.fxStatus === 'unavailable' ? 'unavailable' : row.fxStatus
          }
        >
          {t(row.fxStatus)}
        </span>
      </td>
      <td className="table-cell">
        {row.fxEvidence?.selectedProvider ??
          (row.currency === 'VND' ? t('goldDomestic') : '—')}
        <br />
        {row.fxLastUpdatedAt ? date.format(new Date(row.fxLastUpdatedAt)) : '—'}
      </td>
    </>
  );
};

export const GoldCalculator = () => {
  const { t, money, number, date } = useLocale();
  const gateway = useGateway();
  const query = useRefreshGold(gateway);
  const [target, setTarget] = useState('5000');
  const [visa, setVisa] = useState('5');
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [includeMonthly, setIncludeMonthly] = useState(false);
  const targetValid =
    isValidGoldTarget(target) &&
    Number(target) >= 1 &&
    String(target).trim() !== '';
  const visaValid = isValidVisaPercent(visa);

  let ranking: ReturnType<typeof rankGoldOffers> | null = null;
  let rankingError: string | null = null;

  if (query.data && targetValid && visaValid) {
    try {
      ranking = rankGoldOffers(
        query.data,
        currency,
        Number(target),
        Number(visa),
        includeMonthly,
      );
    } catch (error) {
      rankingError =
        error instanceof Error ? error.message : t('goldRankingError');
    }
  }

  const refresh = () => {
    void query.refetch();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    refresh();
  };

  let statusText = t('goldReady');

  if (query.isFetching && query.data) {
    statusText = t('goldRefreshing');
  } else if (query.isFetching) {
    statusText = t('goldLoading');
  } else if (query.isError) {
    statusText = t('goldLoadFailed');
  } else if (rankingError) {
    statusText = rankingError;
  } else if (!targetValid || !visaValid) {
    statusText = t('goldInvalid');
  } else if (ranking) {
    statusText = t('goldRanked', {
      count: ranking.rows.filter((row) => row.rankable).length,
    });
  }

  const noticeItems = [
    t('goldIncludeMonthlyHelp'),
    ...(!targetValid ? [t('goldInvalidTarget')] : []),
    ...(!visaValid ? [t('invalidVisa')] : []),
    statusText,
    ...(query.data
      ? [
          `${t('goldSource')}: ${t('goldOfficialSource')} · ${t('snapshot')}: ${date.format(
            new Date(query.data.observedAt),
          )}`,
        ]
      : []),
  ];

  const renderRow = (row: TGoldRow) =>
    renderGoldRow({ date, money, number, row, t });

  return (
    <div className="flex flex-col gap-6">
      <section className="hero">
        <div className="gold-title-row">
          <h1 className="text-3xl font-bold tracking-tight">
            {t('goldTitle')}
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
        <p className="mt-2 text-slate-600">{t('goldIntro')}</p>
      </section>
      <Panel className="dashboard-table-card">
        <form
          noValidate
          aria-label={t('goldForm')}
          className="dashboard-table-controls gold-filters"
          onSubmit={submit}
        >
          <DropDown
            label={t('goldCurrency')}
            value={currency}
            onValueChange={setCurrency}
          >
            {goldCurrencies.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </DropDown>
          <TextField
            required
            error={!targetValid}
            label={t('goldTarget')}
            step="1"
            type="number"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
          <TextField
            required
            error={!visaValid}
            label={t('visa')}
            step="any"
            type="number"
            value={visa}
            onChange={(event) => setVisa(event.target.value)}
          />
          <label className="gold-monthly">
            <input
              checked={includeMonthly}
              type="checkbox"
              onChange={(event) => setIncludeMonthly(event.target.checked)}
            />
            <span>
              <strong>{t('goldIncludeMonthly')}</strong>
            </span>
          </label>
          <Button
            disabled={query.isFetching || !targetValid || !visaValid}
            type="submit"
          >
            {query.isFetching ? t('refreshing') : t('goldCalculate')}
          </Button>
        </form>
      </Panel>
      <p aria-live="polite" className="sr-only" role="status">
        {statusText}
      </p>
      {query.isFetching && !query.data && (
        <Panel>
          <p role="status">{t('goldLoading')}</p>
        </Panel>
      )}
      {query.isError && !query.data && (
        <Alert
          action={
            <Button variant="secondary" onClick={refresh}>
              {t('retry')}
            </Button>
          }
          variant="error"
        >
          {requestError(query.error)}
        </Alert>
      )}
      {ranking && (
        <Panel className="dashboard-table-card">
          <div className="dashboard-table-toolbar">
            <div>
              <h2 className="text-xl font-bold">{t('goldResults')}</h2>
              <p className="dashboard-table-caption">
                {t('goldSummary', {
                  budget: money.format(ranking.budgetVnd),
                  source: number.format(ranking.sourceGold),
                  currency,
                })}
              </p>
            </div>
            <Button
              disabled={query.isFetching}
              variant="secondary"
              onClick={refresh}
            >
              {query.isFetching ? t('refreshing') : t('refresh')}
            </Button>
          </div>
          <DataTable
            getRowKey={(row) => row.currency}
            headers={[
              t('goldRank'),
              t('currency'),
              t('goldBudgetGold'),
              t('goldTopUp'),
              t('goldComposition'),
              t('beforeFee'),
              t('fee'),
              t('total'),
              t('goldFx'),
              t('goldSource'),
            ]}
            label={t('goldResults')}
            maxHeight={520}
            renderRow={renderRow}
            rows={ranking.rows}
          />
        </Panel>
      )}
    </div>
  );
};
