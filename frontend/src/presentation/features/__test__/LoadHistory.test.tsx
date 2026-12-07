import { act, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useLoadHistory } from '../../../application/usecases/LoadHistoryUseCase/LoadHistoryUseCase.hooks';
import {
  QueryClient,
  QueryClientProvider,
} from '../../../application/usecases/queryRuntime';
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
  it('aborts prior range and currency input so old results cannot overwrite current data', async () => {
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
      ({ range, currency }: { range: THistoryRange; currency: string }) =>
        useLoadHistory(gateway, range, currency),
      {
        initialProps: {
          range: 'today' as THistoryRange,
          currency: 'USD',
        },
        wrapper,
      },
    );
    await waitFor(() => expect(history).toHaveBeenCalledTimes(1));
    rerender({ range: '3d', currency: 'EUR' });
    await waitFor(() => expect(history).toHaveBeenCalledTimes(2));
    expect(firstAborted).toBe(true);
    expect(history).toHaveBeenLastCalledWith(
      '3d',
      'EUR',
      expect.any(AbortSignal),
    );
    const current = { snapshots: [], intervalMs: 10800000 };
    await act(async () => second.resolve(current));
    await waitFor(() => expect(result.current.data).toEqual(current));
    await act(async () => first.resolve({ snapshots: [] }));
    expect(result.current.data).toEqual(current);
  });
});
