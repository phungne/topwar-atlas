import { useEffect, useState } from 'react';
import { Alert, Box, Button, ButtonGroup, Chip, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { LineChart } from '@mui/x-charts/LineChart';
import { ranges, type HistoryData, type HistoryRange, type TopupActions } from '../application/topup';
import { buildTimeline, getQuote } from '../domain/history';
import { currencies, denominations } from '../domain/pricing';
import { requestError } from './errors';
import type { I18n } from './i18n';

const colors = ['#057979', '#bd480f', '#7548a8', '#1d639f', '#8a6d00', '#ae3666', '#427722', '#694233'];
const paymentCurrencies = [...currencies].sort();
type Outcome = { key: string; data?: HistoryData; error?: unknown };

export function HistoryPage({ actions, i18n }: { actions: TopupActions; i18n: I18n }) {
  const { t, money, chartDate, rangeLabel } = i18n;
  const [range, setRange] = useState<HistoryRange>('today');
  const [selected, setSelected] = useState([131000, 235000, 529000]);
  const [channel, setChannel] = useState('USD');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Outcome | null>(null);
  const key = `${range}:${channel}:${revision}`;
  const active = result?.key === key ? result : null;
  const snapshots = active?.data?.snapshots ?? [];
  const points = buildTimeline(snapshots, active?.data?.intervalMs);
  const lines = selected.map((denomination) => ({
    denomination,
    quotes: points.map((point) => getQuote(point, denomination, channel)),
  }));
  const hasStale = lines.some(({ quotes }) => quotes.some((quote) => quote?.fxStatus === 'stale'));
  const hasQuotes = lines.some(({ quotes }) => quotes.some((quote) => quote?.estimateVnd != null));

  useEffect(() => {
    const abort = new AbortController();
    actions.loadHistory(range, channel, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setResult({ key, data }); },
      (error: unknown) => { if (!abort.signal.aborted) setResult({ key, error }); },
    );
    return () => abort.abort();
  }, [actions, channel, key, range]);

  function toggle(value: number) {
    setSelected((current) => current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]);
  }

  return <Stack gap={3}>
    <Box className="hero">
      <Typography variant="h4" component="h1">{t('historyTitle')}</Typography>
      <Typography color="text.secondary" mt={1}>{t('historyIntro')}</Typography>
    </Box>
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2}>
        <ButtonGroup aria-label={t('ranges')} sx={{ alignSelf: 'start' }}>
          {ranges.map((value) => <Button key={value} aria-pressed={value === range} variant={value === range ? 'contained' : 'outlined'} onClick={() => setRange(value)}>{rangeLabel(value)}</Button>)}
        </ButtonGroup>
        <TextField select size="small" label={t('channel')} value={channel} onChange={(event) => setChannel(event.target.value)} sx={{ alignSelf: 'start', minWidth: 154 }}>
          {paymentCurrencies.map((currency) => <MenuItem key={currency} value={currency}>{currency}</MenuItem>)}
        </TextField>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} aria-label={t('denominations')} role="group">
          {denominations.map((denomination) => <Chip key={denomination} label={money.format(denomination)}
            aria-pressed={selected.includes(denomination)} color={selected.includes(denomination) ? 'primary' : 'default'}
            variant={selected.includes(denomination) ? 'filled' : 'outlined'} onClick={() => toggle(denomination)} />)}
        </Stack>
        {!active && <Typography role="status" color="text.secondary">{t('loading')}</Typography>}
        {Boolean(active?.error) && <Alert severity="error" action={<Button onClick={() => setRevision((value) => value + 1)}>{t('retry')}</Button>}>{requestError(active?.error, i18n)}</Alert>}
        {active?.data && !selected.length && <Alert severity="info">{t('selectSeries')}</Alert>}
        {active?.data && selected.length > 0 && !hasQuotes && <Alert severity="info">{t(snapshots.length ? 'noQuotes' : 'noHistory')}</Alert>}
        {hasQuotes && <Box sx={{ width: '100%', minWidth: 0 }}>
          <LineChart
            height={360}
            skipAnimation
            title={t('historyTitle')}
            desc={`${rangeLabel(range)} · ${channel} · ${t('historyFee')} ${t('historyGap')}`}
            xAxis={[{ scaleType: 'time', data: points.map(({ date }) => date), valueFormatter: (value: Date) => chartDate.format(value) }]}
            yAxis={[{ valueFormatter: (value: number) => money.format(value) }]}
            margin={{ left: 82, right: 12, top: 20, bottom: 24 }}
            series={lines.map(({ denomination, quotes }) => ({
              id: String(denomination), label: money.format(denomination),
              color: colors[denominations.indexOf(denomination)], showMark: points.length < 13,
              connectNulls: false, data: quotes.map((quote) => quote?.estimateVnd ?? null),
              valueFormatter: (value: number | null, context: { dataIndex: number }) =>
                value === null ? t('unavailable') : [
                  money.format(value),
                  quotes[context.dataIndex]?.fxStatus === 'stale' ? t('stale') : '',
                ].filter(Boolean).join(' · '),
            }))} />
        </Box>}
        <Typography variant="body2" color="text.secondary">{t('historyFee')} {t('historyGap')} {hasStale && t('historyStale')}</Typography>
      </Stack>
    </Paper>
  </Stack>;
}
