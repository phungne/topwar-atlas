import { Link } from '@tanstack/react-router';
import {
  ChartNoAxesCombined,
  ChevronRight,
  Coins,
  Images,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import { lazy, Suspense, useState } from 'react';

import { ROUTE_PATHS } from '../../../domain/constants/routing';
import { didInitialLocaleLoadFail } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { resolveLocale } from '../../../infrastructure/locales/Locale/Locale';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
} from '../../../infrastructure/locales/Locale/Locale.constants';
import { Alert } from '../../components/atoms/Alert/Alert';
import { Button } from '../../components/atoms/Button/Button';
import { DropDown } from '../../components/atoms/DropDown/DropDown';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import type { TAppView } from '../../Router/ParseAppSearch/ParseAppSearch.types';
import {
  APP_VIEWS,
  DEFAULT_CURRENCY,
  DEFAULT_RANGE,
} from '../../Router/Router/Router.constants';
import { mergeClass } from '../../utils/MergeClass/mergeClass';
import { EmojiGallery } from '../emojiGallery/EmojiGallery';
import { GoldCalculator } from '../gold/GoldCalculator';
import type { IAppShellProps } from './AppShell.types';

const Admin = lazy(async () => {
  const module = await import('../admin/Admin');

  return { default: module.Admin };
});
const Compare = lazy(async () => {
  const module = await import('../compare/Compare');

  return { default: module.Compare };
});
const History = lazy(async () => {
  const module = await import('../history/History');

  return { default: module.History };
});

const views: TAppView[] = [
  APP_VIEWS.COMPARE,
  APP_VIEWS.HISTORY,
  APP_VIEWS.ADMIN,
];

const viewIcons = {
  [APP_VIEWS.COMPARE]: LayoutDashboard,
  [APP_VIEWS.HISTORY]: ChartNoAxesCombined,
  [APP_VIEWS.ADMIN]: Settings,
};

export const AppShell = ({
  view,
  range,
  currency,
  onLocale,
}: IAppShellProps) => {
  const { t, locale, persistLocale } = useLocale();
  const [localeError, setLocaleError] = useState(didInitialLocaleLoadFail());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);

  const changeLocale = async (value: string) => {
    const next = resolveLocale(value);

    try {
      await onLocale(next);
      persistLocale(next);
      setLocaleError(false);
    } catch {
      setLocaleError(true);
    }
  };

  return (
    <div className="dashboard-shell" data-sidebar-collapsed={sidebarCollapsed}>
      <header className="masthead">
        <div className="dashboard-sidebar">
          <div className="dashboard-sidebar-heading">
            <Link
              aria-label={t('product')}
              className="brand"
              search={{
                view: APP_VIEWS.COMPARE,
                range: DEFAULT_RANGE,
                currency: DEFAULT_CURRENCY,
              }}
              to={ROUTE_PATHS.HOME}
            >
              <span aria-hidden="true" className="brand-mark">
                <span />
                <span />
                <span />
              </span>
              <strong>{t('product')}</strong>
            </Link>
            <Button
              aria-controls="dashboard-navigation"
              aria-expanded={!sidebarCollapsed}
              aria-label={t(
                sidebarCollapsed ? 'expandSidebar' : 'collapseSidebar',
              )}
              className="dashboard-sidebar-toggle"
              variant="secondary"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen aria-hidden="true" size={20} />
              ) : (
                <PanelLeftClose aria-hidden="true" size={20} />
              )}
            </Button>
          </div>
          <nav
            aria-label={t('product')}
            className="primary-nav"
            id="dashboard-navigation"
          >
            {views.map((item) => {
              const Icon = viewIcons[item];

              return (
                <Link
                  key={item}
                  aria-current={item === view ? 'page' : undefined}
                  aria-label={t(item)}
                  className={mergeClass(item === view && 'selected-link')}
                  search={{ view: item, range, currency }}
                  title={sidebarCollapsed ? t(item) : undefined}
                  to={ROUTE_PATHS.HOME}
                >
                  <Icon aria-hidden="true" size={20} />
                  <span>{t(item)}</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="dashboard-nav-arrow"
                    size={16}
                  />
                </Link>
              );
            })}
            <Link
              aria-current={view === 'gold' ? 'page' : undefined}
              aria-label={t('gold')}
              className={view === 'gold' ? 'selected-link' : undefined}
              search={{ view: APP_VIEWS.HISTORY, range, currency }}
              title={sidebarCollapsed ? t('gold') : undefined}
              to={ROUTE_PATHS.GOLD}
            >
              <Coins aria-hidden="true" size={20} />
              <span>{t('gold')}</span>
              <ChevronRight
                aria-hidden="true"
                className="dashboard-nav-arrow"
                size={16}
              />
            </Link>
            <Link
              aria-current={view === 'emoji' ? 'page' : undefined}
              aria-label={t('emojiGallery')}
              className={view === 'emoji' ? 'selected-link' : undefined}
              title={sidebarCollapsed ? t('emojiGallery') : undefined}
              to={ROUTE_PATHS.EMOJI_GALLERY}
            >
              <Images aria-hidden="true" size={20} />
              <span>{t('emojiGallery')}</span>
              <ChevronRight
                aria-hidden="true"
                className="dashboard-nav-arrow"
                size={16}
              />
            </Link>
          </nav>
          <DropDown
            className="dashboard-language"
            label={t('language')}
            value={locale}
            onValueChange={(value) => void changeLocale(value)}
          >
            {SUPPORTED_LOCALES.map((supportedLocale) => (
              <option key={supportedLocale} value={supportedLocale}>
                {supportedLocale === DEFAULT_LOCALE ? 'Tiếng Việt' : 'English'}
              </option>
            ))}
          </DropDown>
        </div>
      </header>
      <main className="dashboard-content">
        {localeError && <Alert variant="error">{t('localeLoadFailed')}</Alert>}
        <Suspense fallback={<p role="status">{t('loading')}</p>}>
          {view === APP_VIEWS.COMPARE && <Compare />}
          {view === APP_VIEWS.HISTORY && (
            <History currency={currency} range={range} />
          )}
          {view === APP_VIEWS.ADMIN && <Admin />}
          {view === 'gold' && <GoldCalculator />}
          {view === 'emoji' && <EmojiGallery />}
        </Suspense>
      </main>
    </div>
  );
};
