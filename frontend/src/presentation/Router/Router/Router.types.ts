import type { router } from './Router';

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
