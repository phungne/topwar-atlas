import { useRef, useState } from 'react';
import {
  Alert, Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import type { TopupActions } from '../application/topup';
import { denominations, funtapCost, funtapPackages, isValidVisaPercent, rankOptions, validTicketPrice, type PriceSnapshot } from '../domain/pricing';
import { requestError } from './errors';
import type { I18n } from './i18n';

export function ComparePage({ actions, i18n }: { actions: TopupActions; i18n: I18n }) {
  const { t, money, number, percent, date } = i18n;
  const [data, setData] = useState<PriceSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<unknown>();
  const [packageVnd, setPackageVnd] = useState(235000);
  const [visa, setVisa] = useState('5');
  const [ticket, setTicket] = useState('116');
  const visaValid = isValidVisaPercent(visa);
  const ticketValid = validTicketPrice(ticket);
  const funtap = funtapCost(packageVnd, ticket);
  const estimates = data && visaValid ? rankOptions(data, packageVnd, visa) : [];
  const rows = estimates.map((row) => ({
    id: row.currency,
    native: number.format(row.nativeAmount),
    total: row.estimateVnd,
    rate: row.vndPerUnit === null ? '—' : number.format(row.vndPerUnit),
    status: row.fxStatus === 'not-required' ? t('noFx') : t(row.fxStatus),
    stale: row.fxStatus === 'stale',
    fxDate: row.fxLastUpdatedAt ? date.format(new Date(row.fxLastUpdatedAt)) : '—',
    provider: row.fxEvidence?.selectedProvider ?? '—',
    beforeFee: row.vndPerUnit === null || row.estimateVnd === null ? null : row.nativeAmount * row.vndPerUnit,
  }));
  if (data && visaValid && funtap !== null) {
    rows.push({ id: 'Funtap', native: number.format(funtap), total: funtap, rate: '—',
      status: t('noFx'), stale: false, fxDate: '—', provider: 'Funtap', beforeFee: null });
  }
  rows.sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity) || a.id.localeCompare(b.id));

  async function refresh() {
    if (pending.current) return;
    pending.current = true;
    setError(undefined);
    setBusy(true);
    try { setData(await actions.refreshPrices()); }
    catch (failure) { setError(failure); }
    finally { setBusy(false); pending.current = false; }
  }

  return <Stack gap={3}>
    <Box className="hero">
      <Stack gap={2} direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'end' }} justifyContent="space-between">
        <Box>
          <Typography variant="h4" component="h1">{t('compareTitle')}</Typography>
          <Typography color="text.secondary" mt={1}>{t('compareIntro')}</Typography>
        </Box>
        <Button variant="contained" onClick={refresh} disabled={busy} sx={{ flexShrink: 0, alignSelf: { xs: 'start', sm: 'auto' } }}>
          {busy ? t('refreshing') : error && !data ? t('retry') : t('refresh')}
        </Button>
      </Stack>
    </Box>
    <Box aria-live="polite" role="status">
      {data ? <Typography color="text.secondary">{t('snapshot')}: {date.format(new Date(data.capturedAt))}</Typography>
        : !error && <Typography color="text.secondary">{busy ? t('loading') : t('firstLoad')}</Typography>}
    </Box>
    {Boolean(error) && <Alert severity="error">{data ? t('refreshFailed') : requestError(error, i18n)}</Alert>}
    <Paper sx={{ p: { xs: 2, sm: 3 } }} variant="outlined">
      <Box className="three-controls">
        <TextField select label={t('package')} value={packageVnd} onChange={(event) => setPackageVnd(Number(event.target.value))}>
          {denominations.map((value) => <MenuItem value={value} key={value}>{money.format(value)}</MenuItem>)}
        </TextField>
        <TextField label={t('visa')} type="number" value={visa} error={!visaValid}
          helperText={!visaValid && t('invalidVisa')} onChange={(event) => setVisa(event.target.value)} />
        <TextField label={t('ticketPrice')} type="number" value={ticket} error={!ticketValid}
          helperText={!ticketValid && t('invalidTicket')} onChange={(event) => setTicket(event.target.value)} />
      </Box>
      <Typography color="text.secondary" variant="body2" mt={2}>{t('disclosure')}</Typography>
    </Paper>
    {rows.length > 0 && <Paper variant="outlined">
      <Typography variant="h6" component="h2" p={2}>{t('rates')}</Typography>
      {estimates.some((row) => row.fxStatus === 'stale') && <Alert severity="warning">{t('staleRates')}</Alert>}
      {estimates.some((row) => row.fxStatus === 'unavailable') && <Alert severity="info">{t('unavailableRates')}</Alert>}
      <TableContainer tabIndex={0} aria-label={t('rates')}>
        <Table size="small" sx={{ minWidth: 920 }}>
          <TableHead><TableRow>
            {[t('currency'), t('price'), t('total'), t('difference'), t('beforeFee'), t('fee'), t('rateStatus'), t('fx'), t('rateTime'), t('source')]
              .map((label) => <TableCell key={label}>{label}</TableCell>)}
          </TableRow></TableHead>
          <TableBody>{rows.map((row) => <TableRow key={row.id} selected={row.total !== null && row.total === rows[0].total}>
            <TableCell component="th" scope="row">{row.id}</TableCell>
            <TableCell>{row.native}</TableCell>
            <TableCell><strong>{row.total === null ? '—' : money.format(row.total)}</strong></TableCell>
            <TableCell>{row.total === null || funtap === null ? '—' : percent.format((row.total - funtap) / funtap)}</TableCell>
            <TableCell>{row.beforeFee === null ? '—' : money.format(row.beforeFee)}</TableCell>
            <TableCell>{row.beforeFee === null || row.total === null ? '—' : money.format(row.total - row.beforeFee)}</TableCell>
            <TableCell sx={{ color: row.stale ? 'warning.dark' : undefined }}>{row.status}</TableCell>
            <TableCell>{row.rate}</TableCell><TableCell>{row.fxDate}</TableCell><TableCell>{row.provider}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </TableContainer>
    </Paper>}
    <Paper variant="outlined">
      <Typography variant="h6" component="h2" p={2}>{t('funtap')}</Typography>
      <Table size="small">
        <TableHead><TableRow>{[t('package'), t('ticketCount'), t('funtapCost')].map((label) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
        <TableBody>{Array.from(funtapPackages, ([value, tickets]) => {
          const cost = funtapCost(value, ticket);
          return <TableRow key={value} selected={value === packageVnd}>
            <TableCell component="th" scope="row"><Button aria-pressed={value === packageVnd} onClick={() => setPackageVnd(value)}>{money.format(value)}</Button></TableCell>
            <TableCell>{number.format(tickets)}</TableCell><TableCell>{cost === null ? '—' : money.format(cost)}</TableCell>
          </TableRow>;
        })}</TableBody>
      </Table>
    </Paper>
  </Stack>;
}
