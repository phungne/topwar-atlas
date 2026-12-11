import { afterEach, describe, expect, it, vi } from 'vitest';

import { BaseRequest } from '../BaseRequest';

const { axiosRequest, MockAxiosError } = vi.hoisted(() => {
  class MockAxiosError extends Error {
    response: { data: unknown; status: number } | undefined;
  }

  return { axiosRequest: vi.fn(), MockAxiosError };
});

vi.mock('axios', () => ({
  default: {
    create: () => ({ request: axiosRequest }),
    isCancel: () => false,
  },
  AxiosError: MockAxiosError,
  isCancel: () => false,
}));

const envelope = (data: unknown) => ({
  data,
  errorCode: null,
  errorMessage: null,
  error3rdParty: null,
  error3rdMsg: null,
});

describe('BaseRequest API v2 transport', () => {
  afterEach(() => {
    axiosRequest.mockReset();
  });

  it('sends a POST envelope and returns only its data while preserving ETags', async () => {
    axiosRequest.mockResolvedValue({
      data: envelope({ snapshots: [] }),
      status: 200,
      headers: { etag: '"3"' },
    });

    const result = await new BaseRequest().request('/api/v2/history', {
      data: { range: '1w', currency: 'USD' },
    });

    expect(axiosRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/v2/history',
        method: 'POST',
        data: {
          data: { range: '1w', currency: 'USD' },
          errorCode: null,
          errorMessage: null,
          error3rdParty: null,
          error3rdMsg: null,
        },
        headers: {
          'Content-Type': 'application/json',
        },
      }),
    );
    expect(result).toEqual({
      payload: { snapshots: [] },
      headers: { etag: '"3"' },
    });
  });

  it('rejects malformed or error-shaped success envelopes', async () => {
    axiosRequest.mockResolvedValue({
      data: { data: { authenticated: false }, errorCode: null },
      status: 200,
      headers: {},
    });

    await expect(
      new BaseRequest().request('/api/v2/session'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'INVALID_RESPONSE',
    });

    axiosRequest.mockResolvedValue({
      data: { ...envelope(null), errorCode: 'AUTH_REQUIRED' },
      status: 200,
      headers: {},
    });
    await expect(
      new BaseRequest().request('/api/v2/session'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'AUTH_REQUIRED',
    });
  });

  it('maps v2 error envelopes and safe field identifiers from HTTP failures', async () => {
    const error = new MockAxiosError('Request failed');

    error.response = {
      data: {
        ...envelope({ field: 'packages.0.rate.USD' }),
        errorCode: 'INVALID_PRICE_FILE',
        errorMessage: 'Invalid price document.',
      },
      status: 400,
    };
    axiosRequest.mockRejectedValue(error);

    await expect(
      new BaseRequest().request('/api/v2/admin/prices/update'),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_PRICE_FILE',
      field: 'packages.0.rate.USD',
    });
  });

  it('leaves legacy requests and response payloads unchanged', async () => {
    axiosRequest.mockResolvedValue({
      data: { authenticated: false },
      status: 200,
      headers: {},
    });

    await expect(new BaseRequest().request('/api/session')).resolves.toEqual({
      payload: { authenticated: false },
      headers: { etag: undefined },
    });
    expect(axiosRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/session',
        method: 'GET',
      }),
    );
    expect(axiosRequest.mock.calls[0]?.[0]).not.toHaveProperty('data');
  });
});
