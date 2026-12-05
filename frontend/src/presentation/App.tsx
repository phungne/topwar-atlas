import { lazy, Suspense, useMemo, useState } from 'react';
import { AppBar, Box, Button, Container, MenuItem, Stack, TextField, Toolbar, Typography } from '@mui/material';
import type { TopupActions } from '../application/topup';
import { ComparePage } from './ComparePage';
import { createI18n, type Locale } from './i18n';

const HistoryPage = lazy(() => import('./HistoryPage').then((module) => ({ default: module.HistoryPage })));
const AdminPage = lazy(() => import('./AdminPage').then((module) => ({ default: module.AdminPage })));
export type View = 'compare' | 'history' | 'admin';
const routes: Record<View, string> = { compare: '/', history: '/?view=history', admin: '/?view=admin' };

export function App({ actions, view, locale, onLocale }: {
  actions: TopupActions; view: View; locale: Locale; onLocale(locale: Locale): void;
}) {
  const [selectedLocale, setSelectedLocale] = useState(locale);
  const i18n = useMemo(() => createI18n(selectedLocale), [selectedLocale]);
  const { t } = i18n;
  const links = Object.keys(routes) as View[];

  function selectLocale(next: Locale) {
    setSelectedLocale(next);
    onLocale(next);
  }

  return <>
    <AppBar position="static" color="transparent" elevation={0} className="masthead">
      <Container maxWidth="lg">
        <Toolbar disableGutters className="header-layout">
          <Stack direction="row" alignItems="center" gap={1.2}>
            <Box aria-hidden="true" className="brand-mark"><span /><span /><span /></Box>
            <Typography component="a" href="/" variant="h6" className="brand">{t('product')}</Typography>
          </Stack>
          <Stack component="nav" direction="row" className="primary-nav" gap={0.5} flexWrap="wrap">
            {links.map((item) => <Button key={item} href={routes[item]} size="small" color="inherit"
              aria-current={item === view ? 'page' : undefined} className={item === view ? 'selected-link' : undefined}>{t(item)}</Button>)}
            <Button href="/gold" size="small" color="inherit">{t('gold')}</Button>
          </Stack>
          <TextField select label={t('language')} size="small" value={selectedLocale} className="locale-control"
            onChange={(event) => selectLocale(event.target.value === 'en-US' ? 'en-US' : 'vi-VN')}>
            <MenuItem value="vi-VN">Tiếng Việt</MenuItem><MenuItem value="en-US">English</MenuItem>
          </TextField>
        </Toolbar>
      </Container>
    </AppBar>
    <Container maxWidth="lg" component="main" sx={{ py: { xs: 3, sm: 5 } }}>
      <Suspense fallback={<Typography role="status">{t('loading')}</Typography>}>
        {view === 'compare' && <ComparePage actions={actions} i18n={i18n} />}
        {view === 'history' && <HistoryPage actions={actions} i18n={i18n} />}
        {view === 'admin' && <AdminPage actions={actions} i18n={i18n} />}
      </Suspense>
    </Container>
  </>;
}
