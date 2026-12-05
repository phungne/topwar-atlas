import type { TRequestErrorCode } from './Request.types';
export type { TRequestErrorCode } from './Request.types';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: TRequestErrorCode,
    readonly field?: string,
  ) {
    super(code);
    this.name = 'RequestError';
  }
}
