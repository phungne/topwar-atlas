import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { loadHistoryUseCase } from '../../../application/usecases/LoadHistoryUseCase/LoadHistoryUseCase';
import type {
  IHistoryData,
  ITopupGateway,
  THistoryRange,
} from '../../../domain/types/Topup/Topup.types';

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });

  return { promise, resolve };
};

describe('history query behavior', () => {
  it('aborts prior input and cannot let an old result overwrite the current range', async () => {
    const first = deferred<IHistoryData>();
    const second = deferred<IHistoryData>();
    let firstAborted = false;
    const history = vi
      .fn()
      .mockImplementationOnce((_range, _currency, signal: AbortSignal) => {
        signal.addEventListener('abort', () => {
          firstAborted = true;
        });

        return first.promise;
      })
      .mockImplementationOnce(() => second.promise);
    const gateway = { history } as unknown as ITopupGateway;
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ range }: { range: THistoryRange }) =>
        useQuery(loadHistoryUseCase(gateway, range, 'USD')),
      { initialProps: { range: 'today' as THistoryRange }, wrapper },
    );
    await waitFor(() => expect(history).toHaveBeenCalledTimes(1));
    rerender({ range: '3d' });
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2));
    expect(firstAborted).toBe(true);
    const current = { snapshots: [], intervalMs: 10800000 };
    await act(async () => second.resolve(current));
    await waitFor(() => expect(result.current.data).toEqual(current));
    await act(async () => first.resolve({ snapshots: [] }));
    expect(result.current.data).toEqual(current);
  });
});
