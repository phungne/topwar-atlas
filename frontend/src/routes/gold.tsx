import { createFileRoute } from '@tanstack/react-router';

import { parseAppSearch } from '../presentation/Router/ParseAppSearch/ParseAppSearch';

export const Route = createFileRoute('/gold')({
  validateSearch: parseAppSearch,
});
