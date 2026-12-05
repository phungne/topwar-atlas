import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { QUERY_KEYS } from '../../../application/constants/QueryKeys/QueryKeys.constants';
import { refreshPricesUseCase } from '../../../application/usecases/RefreshPricesUseCase/RefreshPricesUseCase';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';

describe('latest prices query', () => {
  it('loads on mount and retains data when refresh fails', async () => {
    const snapshot = {
      generatedAt: '2026-12-01T00:00:00Z',
      capturedAt: '2026-12-01T00:01:00Z',
      packages: [],
    };
    const latest = vi
      .fn()
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(new Error('offline'));
    const gateway = { latest } as unknown as ITopupGateway;
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useQuery(refreshPricesUseCase(gateway)),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data).toEqual(snapshot));
    expect(latest).toHaveBeenCalledOnce();
    expect(client.getQueryData(QUERY_KEYS.latest)).toEqual(snapshot);
    await act(async () => {
      await result.current.refetch();
    });
    expect(client.getQueryData(QUERY_KEYS.latest)).toEqual(snapshot);
    expect(latest).toHaveBeenCalledTimes(2);
  });
});
