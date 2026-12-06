import { createRootRoute } from '@tanstack/react-router';

import { IndexPage } from '../presentation/features/indexPage/IndexPage';

export const Route = createRootRoute({
  component: IndexPage,
});
