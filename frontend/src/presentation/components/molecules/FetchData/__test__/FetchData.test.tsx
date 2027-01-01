import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { FetchData } from '../FetchData';

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en-US',
    resources: {
      'en-US': {
        translation: {
          loading: 'Loading…',
          refreshing: 'Updating…',
          loadFailed: 'Could not load data.',
          retry: 'Try again',
        },
      },
    },
  });
});

const failed = {
  data: undefined,
  error: new Error('private details'),
  isPending: false,
  isFetching: false,
  isError: true,
  refetch: vi.fn().mockResolvedValue(undefined),
};

describe('FetchData', () => {
  it('shows initial progress, a safe error and a non-submit retry button', async () => {
    const pending = {
      ...failed,
      isPending: true,
      isFetching: true,
      isError: false,
      error: null,
    };
    const { rerender } = render(<FetchData query={pending}>Results</FetchData>);

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByText('Results')).toBeNull();
    rerender(<FetchData query={failed}>Results</FetchData>);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load data.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('private details');
    expect(screen.queryByText('Results')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });

    expect(retry).toHaveAttribute('type', 'button');
    await userEvent.click(retry);
    expect(failed.refetch).toHaveBeenCalledOnce();
    rerender(
      <FetchData
        query={{ ...pending, data: false, isFetching: false, isPending: false }}
      >
        Signed out
      </FetchData>,
    );
    expect(screen.getByText('Signed out')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the child mounted during refresh, failure and retry', () => {
    const cached = { ...failed, data: [] };
    const view = (isFetching: boolean) => (
      <FetchData
        query={{ ...cached, isFetching }}
        refreshErrorMessage="Showing cached data"
      >
        <input aria-label="Draft" />
      </FetchData>
    );
    const { rerender } = render(view(true));
    const input = screen.getByRole('textbox');

    expect(screen.getByRole('status')).toHaveTextContent('Updating…');
    rerender(view(false));
    expect(screen.getByRole('alert')).toHaveTextContent('Showing cached data');
    expect(screen.getByRole('textbox')).toBe(input);
    rerender(view(true));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('textbox')).toBe(input);
  });
});
