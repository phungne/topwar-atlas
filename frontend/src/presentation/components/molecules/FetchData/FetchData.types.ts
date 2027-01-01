import type { ReactNode } from 'react';

export interface IFetchDataProps {
  children: ReactNode;
  query: {
    data: unknown;
    error: unknown;
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
    refetch: () => Promise<unknown>;
  };
  loadingMessage?: string;
  refreshingMessage?: string;
  refreshErrorMessage?: string;
}
