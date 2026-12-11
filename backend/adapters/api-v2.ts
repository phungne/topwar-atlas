import type { IncomingMessage } from 'node:http';

const ERROR_FIELDS = [
  'errorCode',
  'errorMessage',
  'error3rdParty',
  'error3rdMsg',
] as const;
const MAX_JSON_BODY_BYTES = 1_048_576;

export interface IApiV2Response {
  data: unknown;
  errorCode: string | null;
  errorMessage: string | null;
  error3rdParty: string | null;
  error3rdMsg: string | null;
}

export class ApiV2RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = code,
  ) {
    super(message);
    this.name = 'ApiV2RequestError';
  }
}

export const isV2Record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export const apiV2Success = (data: unknown): IApiV2Response => ({
  data,
  errorCode: null,
  errorMessage: null,
  error3rdParty: null,
  error3rdMsg: null,
});

export const apiV2Error = (
  code: string,
  message: string | null = null,
  data: unknown = null,
): IApiV2Response => ({
  data,
  errorCode: code,
  errorMessage: message,
  error3rdParty: null,
  error3rdMsg: null,
});

export function isApiV2Response(value: unknown): value is IApiV2Response {
  return (
    isV2Record(value) &&
    Object.hasOwn(value, 'data') &&
    ERROR_FIELDS.every(
      (field) =>
        Object.hasOwn(value, field) &&
        (value[field] === null || typeof value[field] === 'string'),
    )
  );
}

export function apiV2ResponseFromLegacy(status: number, body: unknown) {
  if (isApiV2Response(body)) {
    return body;
  }

  if (status < 400) {
    return apiV2Success(body);
  }

  const error =
    isV2Record(body) && isV2Record(body.error) ? body.error : undefined;
  const code =
    error && typeof error.code === 'string' ? error.code : 'REQUEST_FAILED';
  const message =
    error && typeof error.message === 'string' ? error.message : null;
  const data =
    error && typeof error.field === 'string' ? { field: error.field } : null;

  return apiV2Error(code, message, data);
}

export async function readApiV2Request(req: IncomingMessage): Promise<unknown> {
  if (
    req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json'
  ) {
    throw new ApiV2RequestError(415, 'JSON_REQUIRED');
  }

  const parts: Buffer[] = [];
  let size = 0;

  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const part = Buffer.isBuffer(chunk)
      ? chunk
      : typeof chunk === 'string'
        ? Buffer.from(chunk)
        : null;

    if (!part) {
      throw new ApiV2RequestError(400, 'INVALID_JSON');
    }

    size += part.length;

    if (size > MAX_JSON_BODY_BYTES) {
      req.resume();
      throw new ApiV2RequestError(413, 'PAYLOAD_TOO_LARGE');
    }

    parts.push(part);
  }

  let envelope: unknown;

  try {
    envelope = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new ApiV2RequestError(400, 'INVALID_JSON');
  }

  if (
    !isV2Record(envelope) ||
    !Object.hasOwn(envelope, 'data') ||
    ERROR_FIELDS.some(
      (field) =>
        !Object.hasOwn(envelope, field) ||
        (envelope[field] !== null && typeof envelope[field] !== 'string'),
    )
  ) {
    throw new ApiV2RequestError(400, 'INVALID_ENVELOPE');
  }

  return envelope.data;
}

export function readApiV2Failure(error: unknown) {
  if (error instanceof ApiV2RequestError) {
    return apiV2Error(error.code, error.message);
  }

  if (
    isV2Record(error) &&
    typeof error.status === 'number' &&
    typeof error.code === 'string'
  ) {
    return apiV2Error(error.code);
  }

  return apiV2Error('INTERNAL_ERROR', 'Internal error');
}
