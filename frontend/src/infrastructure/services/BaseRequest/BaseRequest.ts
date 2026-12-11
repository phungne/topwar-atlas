import axios, { AxiosError, type AxiosRequestConfig } from 'axios';

import { RequestError } from '../../../domain/types/Request/Request';
import type { IRequestResult } from './BaseRequest.types';
export type { IRequestResult } from './BaseRequest.types';

export class BaseRequest {
  private readonly client = axios.create({
    withCredentials: true,
    headers: { Accept: 'application/json' },
  });

  async request(
    url: string,
    config: AxiosRequestConfig = {},
  ): Promise<IRequestResult> {
    const apiV2 = url.startsWith('/api/v2/');
    const method = apiV2 ? 'POST' : (config.method ?? 'GET');
    const data = apiV2
      ? {
          data: config.data ?? {},
          errorCode: null,
          errorMessage: null,
          error3rdParty: null,
          error3rdMsg: null,
        }
      : config.data;

    try {
      const response = await this.client.request<unknown>({
        ...config,
        url,
        method,
        ...(data === undefined ? {} : { data }),
        headers: {
          ...(apiV2 || config.data
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...config.headers,
        },
      });
      const payload = apiV2
        ? apiV2ResponseData(response.data, response.status)
        : response.data;

      return {
        payload,
        headers: {
          etag:
            typeof response.headers.etag === 'string'
              ? response.headers.etag
              : undefined,
        },
      };
    } catch (error) {
      if (axios.isCancel(error)) {
        throw error;
      }
      if (error instanceof RequestError) {
        throw error;
      }

      if (error instanceof AxiosError) {
        const data = error.response?.data;

        if (apiV2 && error.response) {
          try {
            apiV2ResponseData(data, error.response.status);
          } catch (responseError) {
            if (responseError instanceof RequestError) {
              throw responseError;
            }
          }

          throw new RequestError(error.response.status, 'INVALID_RESPONSE');
        }

        if (isRecord(data) && isRecord(data.error)) {
          const code =
            typeof data.error.code === 'string' ? data.error.code : 'FAILED';
          const field =
            typeof data.error.field === 'string' ? data.error.field : undefined;
          throw new RequestError(error.response?.status ?? 0, code, field);
        }

        throw new RequestError(
          error.response?.status ?? 0,
          error.response ? 'FAILED' : 'NETWORK',
        );
      }

      throw new RequestError(0, 'NETWORK');
    }
  }
}

const isRecord = (value: unknown): value is BASE.TRequiredObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const apiV2ResponseData = (payload: unknown, status: number): unknown => {
  const failureStatus = status >= 400 ? status : 502;

  if (
    !isRecord(payload) ||
    !Object.hasOwn(payload, 'data') ||
    !Object.hasOwn(payload, 'errorCode') ||
    !Object.hasOwn(payload, 'errorMessage') ||
    !Object.hasOwn(payload, 'error3rdParty') ||
    !Object.hasOwn(payload, 'error3rdMsg') ||
    ![
      payload.errorCode,
      payload.errorMessage,
      payload.error3rdParty,
      payload.error3rdMsg,
    ].every((field) => field === null || typeof field === 'string')
  ) {
    throw new RequestError(failureStatus, 'INVALID_RESPONSE');
  }

  if (typeof payload.errorCode === 'string') {
    const field =
      isRecord(payload.data) && typeof payload.data.field === 'string'
        ? payload.data.field
        : undefined;

    throw new RequestError(
      status >= 400 ? status : 502,
      payload.errorCode,
      field,
    );
  }
  if (
    status >= 400 ||
    payload.errorMessage !== null ||
    payload.error3rdParty !== null ||
    payload.error3rdMsg !== null
  ) {
    throw new RequestError(failureStatus, 'INVALID_RESPONSE');
  }

  return payload.data;
};
