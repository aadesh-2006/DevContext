import type { IntegrationErrorCode } from '../../shared/types';

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  headers: {
    get(name: string): string | null;
  };
  json(): Promise<unknown>;
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxRetryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export class IntegrationError extends Error {
  readonly code: IntegrationErrorCode;
  readonly statusCode?: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(params: {
    code: IntegrationErrorCode;
    message: string;
    statusCode?: number;
    retryable: boolean;
    retryAfterMs?: number;
  }) {
    super(params.message);
    this.name = 'IntegrationError';
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable;
    this.retryAfterMs = params.retryAfterMs;
  }
}

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 250;
const DEFAULT_MAX_RETRY_DELAY_MS = 5000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Parses an HTTP Retry-After header (delta-seconds or HTTP-date) into milliseconds,
 * clamped to [0, maxMs]. Returns undefined when absent or invalid.
 */
export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  maxMs: number = DEFAULT_MAX_RETRY_DELAY_MS
): number | undefined {
  if (!headerValue) {
    return undefined;
  }

  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Math.min(Math.max(seconds * 1000, 0), maxMs);
  }

  const targetEpochMs = Date.parse(trimmed);
  if (!Number.isNaN(targetEpochMs)) {
    const delta = Math.max(targetEpochMs - Date.now(), 0);
    return Math.min(delta, maxMs);
  }

  return undefined;
}

export function mapHttpStatusToError(
  status: number,
  retryAfterMs?: number
): IntegrationError {
  switch (status) {
    case 401:
      return new IntegrationError({
        code: 'UNAUTHORIZED',
        statusCode: status,
        retryable: false,
        message: 'Atlassian authentication failed or session expired.',
      });
    case 403:
      return new IntegrationError({
        code: 'FORBIDDEN',
        statusCode: status,
        retryable: false,
        message: 'You do not have permission to view this Atlassian resource.',
      });
    case 404:
      return new IntegrationError({
        code: 'NOT_FOUND',
        statusCode: status,
        retryable: false,
        message: 'The requested Atlassian resource was not found.',
      });
    case 429:
      return new IntegrationError({
        code: 'RATE_LIMITED',
        statusCode: status,
        retryable: true,
        retryAfterMs,
        message: 'Atlassian API rate limit reached. Please retry shortly.',
      });
    default:
      return new IntegrationError({
        code: 'UPSTREAM_ERROR',
        statusCode: status,
        retryable: status >= 500 && status <= 599,
        retryAfterMs,
        message: `Atlassian API request failed with status ${status}.`,
      });
  }
}

/**
 * Executes an HTTP request with bounded retries for 429 and 5xx responses,
 * respecting Retry-After headers when present.
 */
export async function executeWithRetry(
  requestFn: () => Promise<HttpResponseLike>,
  options: RetryOptions = {}
): Promise<HttpResponseLike> {
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxRetryDelayMs = options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;

  let attempt = 0;

  while (true) {
    let response: HttpResponseLike;
    try {
      response = await requestFn();
    } catch {
      if (attempt < maxRetries) {
        const delayMs = Math.min(baseDelayMs * Math.pow(2, attempt), maxRetryDelayMs);
        attempt += 1;
        await sleep(delayMs);
        continue;
      }
      throw new IntegrationError({
        code: 'UPSTREAM_ERROR',
        retryable: true,
        message: 'Upstream request failed due to a network error.',
      });
    }

    if (response.ok) {
      return response;
    }

    const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'), maxRetryDelayMs);
    if (isRetryableStatus(response.status) && attempt < maxRetries) {
      const backoffMs = Math.min(baseDelayMs * Math.pow(2, attempt), maxRetryDelayMs);
      const delayMs = retryAfterMs ?? backoffMs;
      attempt += 1;
      await sleep(delayMs);
      continue;
    }

    throw mapHttpStatusToError(response.status, retryAfterMs);
  }
}
