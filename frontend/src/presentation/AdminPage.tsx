import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { GatewayError, type TopupActions } from '../application/topup';
import { createDraft, validateDraft, validRate, type DraftPackage, type DraftRate } from '../domain/catalog';
import { requestError } from './errors';
import type { I18n } from './i18n';

export function AdminPage({ actions, i18n }: { actions: TopupActions; i18n: I18n }) {
  const { t } = i18n;
  const [session, setSession] = useState<boolean | null>(null);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [authFailed, setAuthFailed] = useState(false);
  const loginInFlight = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    actions.checkLogin(abort.signal).then(
      (authenticated) => { if (!abort.signal.aborted) setSession(authenticated); },
      (failure: unknown) => { if (!abort.signal.aborted) setError(failure); },
    );
    return () => abort.abort();
  }, [actions, attempt]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginInFlight.current) return;
    loginInFlight.current = true;
    setBusy(true);
    setAuthFailed(false);
    setError(undefined);
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await actions.logIn(String(values.get('username') ?? ''), String(values.get('password') ?? ''));
      form.reset();
      setSession(true);
    } catch (failure) {
      if (failure instanceof GatewayError && failure.status === 401) setAuthFailed(true);
      else setError(failure);
    } finally { setBusy(false); loginInFlight.current = false; }
  }

  async function logout() {
    if (loginInFlight.current) return;
    loginInFlight.current = true;
    setBusy(true);
    setError(undefined);
    try { await actions.logOut(); setSession(false); }
    catch (failure) { setError(failure); }
    finally { setBusy(false); loginInFlight.current = false; }
  }

  const expire = useCallback((error: unknown) => {
    setError(error);
    setSession(false);
  }, []);

  return <Stack gap={3}>
    <Box className="hero">
      <Stack direction="row" justifyContent="space-between" alignItems="start" gap={2}>
        <Box>
          <Typography variant="h4" component="h1">{t('adminTitle')}</Typography>
          <Typography color="text.secondary" mt={1}>{t('adminIntro')}</Typography>
        </Box>
        {session && <Button disabled={busy} onClick={logout}>{t('logout')}</Button>}
      </Stack>
    </Box>
    {Boolean(error) && <Alert severity="error" action={session === null &&
      <Button onClick={() => { setError(undefined); setAttempt((value) => value + 1); }}>{t('retry')}</Button>}>
      {requestError(error, i18n)}
    </Alert>}
    {session === null && !error && <Typography role="status">{t('loading')}</Typography>}
    {session === false && <Paper variant="outlined" sx={{ p: 3, maxWidth: 440 }}>
      <Stack component="form" onSubmit={login} gap={2}>
        <Typography variant="h6" component="h2">{t('login')}</Typography>
        {authFailed && <Alert severity="error">{t('invalidLogin')}</Alert>}
        <TextField name="username" label={t('username')} autoComplete="username" required />
        <TextField name="password" type="password" label={t('password')} autoComplete="current-password" required />
        <Button variant="contained" type="submit" disabled={busy}>{t('login')}</Button>
      </Stack>
    </Paper>}
    {session && <CatalogEditor actions={actions} i18n={i18n} expire={expire} />}
  </Stack>;
}

function CatalogEditor({ actions, i18n, expire }: { actions: TopupActions; i18n: I18n; expire(error: unknown): void }) {
  const { t, money } = i18n;
  const [draft, setDraft] = useState<DraftPackage[]>([]);
  const [selected, setSelected] = useState<number | ''>('');
  const [etag, setEtag] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    actions.loadPriceCatalog(abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      setDraft(createDraft(result.packages));
      setSelected((previous) => result.packages.some((entry) => entry.package === previous) ? previous : result.packages[0].package);
      setEtag(result.etag);
    }, (failure: unknown) => { if (!abort.signal.aborted) setError(failure); });
    return () => abort.abort();
  }, [actions, attempt]);

  useEffect(() => {
    if (error instanceof GatewayError && error.status === 401) expire(error);
  }, [error, expire]);

  function updateRates(update: (rates: DraftRate[]) => DraftRate[]) {
    setSaved(false);
    setInvalid(false);
    setDraft((previous) => previous.map((entry) => entry.denomination === selected ? { ...entry, rates: update(entry.rates) } : entry));
  }

  function changeRate(id: number, field: 'code' | 'amount', text: string) {
    updateRates((rates) => rates.map((rate) => rate.id === id ? { ...rate, [field]: field === 'code' ? text.toUpperCase() : text } : rate));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !etag) return;
    const catalog = validateDraft(draft);
    setInvalid(!catalog);
    setSaved(false);
    if (!catalog) return;
    pending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await actions.savePriceCatalog(catalog, etag);
      setSaved(true);
      setEtag('');
      setAttempt((value) => value + 1);
    } catch (failure) { setError(failure); }
    finally { setSaving(false); pending.current = false; }
  }

  const pack = draft.find((entry) => entry.denomination === selected);
  const conflict = error instanceof GatewayError && (error.status === 409 || error.status === 428);
  const field = error instanceof GatewayError ? error.field : undefined;
  return <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
    <Stack component="form" gap={2} onSubmit={save}>
      {Boolean(error) && <Alert severity="error"
        action={(conflict || !draft.length) && <Button disabled={saving} onClick={() => {
          setError(undefined); setEtag(''); setAttempt((value) => value + 1);
        }}>{t('reloadCatalog')}</Button>}>
        {requestError(error, i18n)} {field && <code>{field}</code>}
      </Alert>}
      {invalid && <Alert severity="error">{t('invalidCatalog')}</Alert>}
      {saved && <Alert severity="success">{t('saved')}</Alert>}
      {!etag && !error && <Typography role="status">{t('loading')}</Typography>}
      {pack && <>
        <TextField select label={t('selectPackage')} value={selected} disabled={saving || !etag}
          onChange={(event) => setSelected(Number(event.target.value))} sx={{ alignSelf: 'start', minWidth: 190 }}>
          {draft.map((entry) => <MenuItem key={entry.denomination} value={entry.denomination}>{money.format(entry.denomination)}</MenuItem>)}
        </TextField>
        <Typography color="text.secondary" variant="body2">{t('editNote')}</Typography>
        <TableContainer sx={{ maxHeight: 510 }}>
          <Table size="small" stickyHeader aria-label={t('adminTitle')}>
            <TableHead><TableRow>{[t('code'), t('price'), t('actions')].map((label) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
            <TableBody>{pack.rates.map((rate) => <TableRow key={rate.id}>
              <TableCell><TextField size="small" value={rate.code} disabled={saving || !etag || rate.code === 'VND'} required
                slotProps={{ htmlInput: { maxLength: 3, 'aria-label': `${t('code')} ${rate.id + 1}` } }}
                onChange={(event) => changeRate(rate.id, 'code', event.target.value)} sx={{ width: 90 }} /></TableCell>
              <TableCell><TextField size="small" type="number" value={rate.amount} disabled={saving || !etag || rate.code === 'VND'}
                error={invalid && !validRate(rate)} required
                slotProps={{ htmlInput: { step: 'any', 'aria-label': `${t('price')} ${rate.code || rate.id + 1}` } }}
                onChange={(event) => changeRate(rate.id, 'amount', event.target.value)} /></TableCell>
              <TableCell><Button color="error" disabled={saving || !etag || rate.code === 'VND'}
                aria-label={`${t('remove')} ${rate.code || rate.id + 1}`}
                onClick={() => updateRates((rates) => rates.filter((item) => item.id !== rate.id))}>{t('remove')}</Button></TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>
        <Stack direction="row" gap={2} alignSelf="start" flexWrap="wrap">
          <Button disabled={saving || !etag} onClick={() => updateRates((rates) => [
            ...rates, { id: Math.max(-1, ...rates.map((row) => row.id)) + 1, code: '', amount: '' },
          ])}>{t('addCurrency')}</Button>
          <Button variant="contained" type="submit" disabled={saving || !etag || conflict}>{saving ? t('saving') : t('save')}</Button>
        </Stack>
      </>}
    </Stack>
  </Paper>;
}
