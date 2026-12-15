import { useLocation } from '@tanstack/react-router';

import { switchI18nLocale } from '../../../infrastructure/locales/InitializeI18n/InitializeI18n';
import { parseAppSearch } from '../../Router/ParseAppSearch/ParseAppSearch';
import { AppShell } from '../appShell/AppShell';
import { EmojiGallery } from '../emojiGallery/EmojiGallery';

export const IndexPage = () => {
  const { pathname, search } = useLocation();
  const { view, range, currency } = parseAppSearch(search);

  if (pathname === '/836') {
    return <EmojiGallery />;
  }

  return (
    <AppShell
      currency={currency}
      range={range}
      view={pathname === '/gold' ? 'gold' : view}
      onLocale={switchI18nLocale}
    />
  );
};
