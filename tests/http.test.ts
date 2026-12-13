import { describe, expect, it, vi } from 'vitest';
import {
  executeWithRetry,
  HttpResponseLike,
  IntegrationError,
  parseRetryAfterMs,
} from '../src/integrations/http';

function makeResponse(
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {}
): HttpResponseLike {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => normalizedHeaders.get(name.toLowerCase()) ?? null,
    },
    json: async () => body,
  };
}

describe('parseRetryAfterMs', () => {
  it('parses integer seconds and clamps to maxMs', () => {
    expect(parseRetryAfterMs('2', 5000)).toBe(2000);
    expect(parseRetryAfterMs('30', 5000)).toBe(5000);
  });

  it('returns undefined for empty or invalid values', () => {
    expect(parseRetryAfterMs(null)).toBeUndefined();
    expect(parseRetryAfterMs('invalid-date')).toBeUndefined();
  });

  it('parses a valid future HTTP-date and clamps past dates to zero', () => {
    const futureDate = new Date(Date.now() + 2500).toUTCString();
    const parsedFuture = parseRetryAfterMs(futureDate, 5000);
    expect(parsedFuture).toBeDefined();
    expect(parsedFuture!).toBeGreaterThan(0);
    expect(parsedFuture!).toBeLessThanOrEqual(5000);

    const pastDate = new Date(Date.now() - 10_000).toUTCString();
    expect(parseRetryAfterMs(pastDate, 5000)).toBe(0);
  });
});

describe('executeWithRetry', () => {
  it('does not retry on 401 unauthorized and throws UNAUTHORIZED', async () => {
    const requester = vi.fn().mockResolvedValue(makeResponse(401));

    await expect(
      executeWithRetry(requester, { maxRetries: 2, sleep: async () => {} })
    ).rejects.toMatchObject({
      name: 'IntegrationError',
      code: 'UNAUTHORIZED',
      statusCode: 401,
      retryable: false,
    });
    expect(requester).toHaveBeenCalledTimes(1);
  });

  it('does not retry on 403 forbidden and throws FORBIDDEN', async () => {
    const requester = vi.fn().mockResolvedValue(makeResponse(403));

    await expect(
      executeWithRetry(requester, { maxRetries: 2, sleep: async () => {} })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      statusCode: 403,
      retryable: false,
    });
    expect(requester).toHaveBeenCalledTimes(1);
  });

  it('does not retry on 404 not found and throws NOT_FOUND', async () => {
    const requester = vi.fn().mockResolvedValue(makeResponse(404));

    await expect(
      executeWithRetry(requester, { maxRetries: 2, sleep: async () => {} })
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      statusCode: 404,
      retryable: false,
    });
    expect(requester).toHaveBeenCalledTimes(1);
  });

  it('retries 429 respecting Retry-After and succeeds when subsequent attempt is ok', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const requester = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(429, {}, { 'Retry-After': '1' }))
      .mockResolvedValueOnce(makeResponse(200, { id: '10001' }));

    const res = await executeWithRetry(requester, {
      maxRetries: 2,
      maxRetryDelayMs: 5000,
      sleep,
    });

    expect(res.ok).toBe(true);
    expect(requester).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('throws RATE_LIMITED when 429 exhausts bounded retries', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const requester = vi
      .fn()
      .mockResolvedValue(makeResponse(429, {}, { 'Retry-After': '2' }));

    let caught: unknown;
    try {
      await executeWithRetry(requester, { maxRetries: 2, sleep });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(IntegrationError);
    expect(caught).toMatchObject({
      code: 'RATE_LIMITED',
      statusCode: 429,
      retryable: true,
      retryAfterMs: 2000,
    });
    expect(requester).toHaveBeenCalledTimes(3);
  });

  it('retries 500/503 responses with bounded backoff and throws UPSTREAM_ERROR on exhaustion', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const requester = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(500))
      .mockResolvedValueOnce(makeResponse(500));

    await expect(
      executeWithRetry(requester, { maxRetries: 2, baseDelayMs: 100, sleep })
    ).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      statusCode: 500,
      retryable: true,
    });

    expect(requester).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenNthCalledWith(1, 100);
    expect(sleep).toHaveBeenNthCalledWith(2, 200);
  });

  it('retries network errors and returns a sanitized UPSTREAM_ERROR message on exhaustion', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const requester = vi
      .fn()
      .mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:443 internal-host'));

    let caught: unknown;
    try {
      await executeWithRetry(requester, { maxRetries: 2, baseDelayMs: 50, sleep });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(IntegrationError);
    expect(caught).toMatchObject({
      code: 'UPSTREAM_ERROR',
      retryable: true,
      message: 'Upstream request failed due to a network error.',
    });
    expect((caught as Error).message).not.toContain('internal-host');
    expect(requester).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 400 Bad Request response and throws non-retryable UPSTREAM_ERROR', async () => {
    const requester = vi.fn().mockResolvedValue(makeResponse(400));

    await expect(
      executeWithRetry(requester, { maxRetries: 2, sleep: async () => {} })
    ).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      statusCode: 400,
      retryable: false,
    });
    expect(requester).toHaveBeenCalledTimes(1);
  });
});
