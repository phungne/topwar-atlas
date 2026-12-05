import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ITopupGateway } from '../../../domain/types/Topup/Topup.types';
import { queryKeys } from '../../../application/usecases/QueryKeys/QueryKeys';
import { latestPricesOptions } from '../../../application/usecases/RefreshPrices/RefreshPrices';

describe('latest prices query', () => {
  it('does not request on mount and retains data when refresh fails', async () => {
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
      () => useQuery(latestPricesOptions(gateway)),
      { wrapper },
    );
    expect(latest).not.toHaveBeenCalled();
    const refreshed = await act(async () => result.current.refetch());
    expect(latest).toHaveBeenCalledOnce();
    expect(refreshed).toMatchObject({ data: snapshot });
    expect(client.getQueryData(queryKeys.latest)).toEqual(snapshot);
    await act(async () => {
      await result.current.refetch();
    });
    expect(client.getQueryData(queryKeys.latest)).toEqual(snapshot);
    expect(latest).toHaveBeenCalledTimes(2);
  });
});
