import { describe, expect, it, vi } from 'vitest';
import { fetchConfluencePage } from '../src/integrations/confluence/confluenceClient';
import type { HttpResponseLike } from '../src/integrations/http';

function makeJsonResponse(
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

describe('fetchConfluencePage', () => {
  it('fetches a valid Confluence page by numeric ID', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '987654',
        title: 'Auth Architecture Spec',
        spaceId: '1001',
        status: 'current',
      })
    );

    const page = await fetchConfluencePage(' 987654 ', { requester });
    expect(requester).toHaveBeenCalledWith('987654');
    expect(page.title).toBe('Auth Architecture Spec');
  });

  it('rejects non-numeric or empty page IDs with INVALID_CONTEXT without calling API', async () => {
    const requester = vi.fn();

    await expect(fetchConfluencePage('', { requester })).rejects.toMatchObject({
      code: 'INVALID_CONTEXT',
      retryable: false,
    });
    await expect(fetchConfluencePage('abc-123', { requester })).rejects.toMatchObject({
      code: 'INVALID_CONTEXT',
      retryable: false,
    });
    expect(requester).not.toHaveBeenCalled();
  });

  it('rejects malformed Confluence payloads missing id or title', async () => {
    const requester = vi.fn().mockResolvedValue(makeJsonResponse(200, { id: '123', title: '   ' }));

    await expect(fetchConfluencePage('123', { requester })).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      retryable: false,
    });
  });

  it('maps 403, 404, and 429 Confluence responses to typed IntegrationError', async () => {
    const forbiddenRequester = vi.fn().mockResolvedValue(makeJsonResponse(403));
    await expect(fetchConfluencePage('123', { requester: forbiddenRequester })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      retryable: false,
    });

    const notFoundRequester = vi.fn().mockResolvedValue(makeJsonResponse(404));
    await expect(fetchConfluencePage('123', { requester: notFoundRequester })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      retryable: false,
    });

    const rateLimitedRequester = vi.fn().mockResolvedValue(makeJsonResponse(429));
    await expect(
      fetchConfluencePage('123', {
        requester: rateLimitedRequester,
        retry: { maxRetries: 1, baseDelayMs: 0, sleep: async () => {} },
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
    });
    expect(rateLimitedRequester).toHaveBeenCalledTimes(2);
  });

  it('retries 5xx and network errors and throws UPSTREAM_ERROR on exhaustion', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const serverErrRequester = vi.fn().mockResolvedValue(makeJsonResponse(503));

    await expect(
      fetchConfluencePage('123', {
        requester: serverErrRequester,
        retry: { maxRetries: 2, baseDelayMs: 50, sleep },
      })
    ).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      statusCode: 503,
      retryable: true,
    });
    expect(serverErrRequester).toHaveBeenCalledTimes(3);

    const networkErrRequester = vi.fn().mockRejectedValue(new Error('ECONNRESET'));
    await expect(
      fetchConfluencePage('123', {
        requester: networkErrRequester,
        retry: { maxRetries: 1, baseDelayMs: 25, sleep },
      })
    ).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      retryable: true,
      message: 'Upstream request failed due to a network error.',
    });
    expect(networkErrRequester).toHaveBeenCalledTimes(2);
  });
});
