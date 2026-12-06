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
    try {
      const response = await this.client.request<unknown>({
        ...config,
        url,
        method: config.method ?? 'GET',
        headers: {
          ...(config.data ? { 'Content-Type': 'application/json' } : {}),
          ...config.headers,
        },
      });

      return {
        payload: response.data,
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

      if (error instanceof AxiosError) {
        const data = error.response?.data;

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
