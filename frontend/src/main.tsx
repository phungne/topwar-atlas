import { createRoot } from 'react-dom/client';
import { createTheme, CssBaseline, ThemeProvider } from '@mui/material';
import { createTopupActions } from './application/topup';
import { httpGateway } from './adapters/http';
import { initialLocale, saveLocale } from './adapters/browserLocale';
import { App, type View } from './presentation/App';
import type { Locale } from './presentation/i18n';
import './styles.css';

const theme = createTheme({
  palette: {
    primary: { main: '#006b65', dark: '#124a46', light: '#d9f2e9' },
    background: { default: '#f5f7f4', paper: '#ffffff' },
    text: { primary: '#132b2a', secondary: '#475d58' },
    divider: '#dbe4de',
  },
  typography: {
    fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    h4: { fontWeight: 750, lineHeight: 1.14, letterSpacing: '-.045em' },
    h6: { fontWeight: 680, letterSpacing: '-.025em' },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 650 } }, defaultProps: { disableElevation: true } },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 700 }, root: { fontVariantNumeric: 'tabular-nums' } } },
  },
});
const container = document.getElementById('root');
if (!container) throw new Error('Missing frontend root');
const page = new URLSearchParams(location.search).get('view');
const view: View = page === 'history' || page === 'admin' ? page : 'compare';
const locale = initialLocale();

function applyLanguage(next: Locale) {
  document.documentElement.lang = next;
  saveLocale(next);
}
document.documentElement.lang = locale;
createRoot(container).render(
  <ThemeProvider theme={theme}><CssBaseline />
    <App actions={createTopupActions(httpGateway)} view={view} locale={locale} onLocale={applyLanguage} />
  </ThemeProvider>,
);
