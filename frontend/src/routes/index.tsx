import { createFileRoute } from '@tanstack/react-router';

import { IndexPage } from '../presentation/features/indexPage/IndexPage';
import { parseAppSearch } from '../presentation/Router/ParseAppSearch/ParseAppSearch';

export const Route = createFileRoute('/')({
  validateSearch: parseAppSearch,
  component: IndexPage,
});
