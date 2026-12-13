import { describe, expect, it, vi } from 'vitest';
import type { HttpResponseLike } from '../src/integrations/http';
import { fetchJiraRemoteLinks } from '../src/integrations/jira/jiraClient';
import { handleGetIssueContext } from '../src/resolvers/issueContext';
import { extractIssueIdOrKey } from '../src/services/issueContextService';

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

describe('extractIssueIdOrKey', () => {
  it('prefers extension.issue.key and falls back to extension.issue.id', () => {
    expect(
      extractIssueIdOrKey({ extension: { issue: { key: 'DEV-7', id: '10007' } } })
    ).toBe('DEV-7');
    expect(extractIssueIdOrKey({ extension: { issue: { id: '10007' } } })).toBe('10007');
    expect(extractIssueIdOrKey({ extension: { issue: { key: '   ' } } })).toBeNull();
    expect(extractIssueIdOrKey('not-an-object')).toBeNull();
    expect(extractIssueIdOrKey({})).toBeNull();
    expect(extractIssueIdOrKey(null)).toBeNull();
  });
});

describe('handleGetIssueContext', () => {
  it('returns INVALID_CONTEXT without calling Jira API when issue context is missing', async () => {
    const requester = vi.fn();

    const result = await handleGetIssueContext({ context: {} }, { requester });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Jira issue context is unavailable for this invocation.',
      },
    });
    expect(requester).not.toHaveBeenCalled();
  });

  it('retrieves and normalizes issue context for a valid Forge invocation', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10001',
        key: 'DEV-1',
        fields: {
          summary: 'Verify Jira integration',
          description: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Details here.' }] }],
          },
          status: { name: 'In Review', statusCategory: { name: 'In Progress' } },
          issuetype: { name: 'Task' },
          priority: { name: 'Medium' },
          assignee: { accountId: 'u-1', displayName: 'Aadesh' },
          reporter: { accountId: 'u-2', displayName: 'Reviewer' },
          project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
        },
      })
    );

    const result = await handleGetIssueContext(
      { context: { extension: { issue: { key: 'DEV-1', id: '10001' } } } },
      {
        requester,
        now: () => new Date('2026-12-13T12:00:00.000Z'),
      }
    );

    expect(requester).toHaveBeenCalledWith('DEV-1');
    expect(result).toEqual({
      ok: true,
      retrievedAt: '2026-12-13T12:00:00.000Z',
      issue: {
        id: '10001',
        key: 'DEV-1',
        summary: 'Verify Jira integration',
        description: 'Details here.',
        status: { name: 'In Review', category: 'In Progress' },
        issueType: { name: 'Task' },
        priority: { name: 'Medium' },
        assignee: { accountId: 'u-1', displayName: 'Aadesh' },
        reporter: { accountId: 'u-2', displayName: 'Reviewer' },
        project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
        parent: null,
        subtasks: [],
        issueLinks: [],
        references: [],
      },
    });
  });

  it('includes remote links and degrades gracefully when remote link retrieval fails', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10002',
        key: 'DEV-2',
        fields: {
          summary: 'Check remote links',
          status: { name: 'To Do' },
          issuetype: { name: 'Task' },
        },
      })
    );
    const remoteLinksRequester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, [
        {
          id: 10,
          object: {
            url: 'https://bitbucket.org/acme/devcontext/pull-requests/7',
            title: 'PR #7',
          },
        },
      ])
    );

    const okResult = await handleGetIssueContext(
      { context: { extension: { issue: { key: 'DEV-2' } } } },
      { requester, remoteLinksRequester }
    );
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.issue.references).toEqual([
        {
          kind: 'bitbucket_pr',
          identifier: 'acme/devcontext#7',
          title: 'PR #7',
          url: 'https://bitbucket.org/acme/devcontext/pull-requests/7',
          source: 'remote_link',
        },
      ]);
    }

    const failingRemoteRequester = vi.fn().mockResolvedValue(makeJsonResponse(500));
    const degradedResult = await handleGetIssueContext(
      { context: { extension: { issue: { key: 'DEV-2' } } } },
      {
        requester,
        remoteLinksRequester: failingRemoteRequester,
        retry: { maxRetries: 0, sleep: async () => {} },
      }
    );
    expect(degradedResult.ok).toBe(true);
    if (degradedResult.ok) {
      expect(degradedResult.issue.references).toEqual([]);
    }
  });

  it('maps 401, 403, and 404 responses to typed non-retryable errors', async () => {
    for (const [status, code] of [
      [401, 'UNAUTHORIZED'],
      [403, 'FORBIDDEN'],
      [404, 'NOT_FOUND'],
    ] as const) {
      const requester = vi.fn().mockResolvedValue(makeJsonResponse(status));
      const result = await handleGetIssueContext(
        { context: { extension: { issue: { key: 'DEV-99' } } } },
        { requester }
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(code);
        expect(result.error.retryable).toBe(false);
      }
    }
  });

  it('maps 429 and 500 responses to retryable errors through the resolver using injected retry', async () => {
    for (const [status, code] of [
      [429, 'RATE_LIMITED'],
      [500, 'UPSTREAM_ERROR'],
    ] as const) {
      const requester = vi.fn().mockResolvedValue(makeJsonResponse(status));
      const result = await handleGetIssueContext(
        { context: { extension: { issue: { key: 'DEV-99' } } } },
        {
          requester,
          retry: { maxRetries: 1, baseDelayMs: 0, sleep: async () => {} },
        }
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(code);
        expect(result.error.retryable).toBe(true);
      }
      expect(requester).toHaveBeenCalledTimes(2);
    }
  });

  it('handles unexpected non-IntegrationError exceptions gracefully', async () => {
    const requester = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => {
        throw new SyntaxError('Unexpected token in JSON');
      },
    });

    const result = await handleGetIssueContext(
      { context: { extension: { issue: { key: 'DEV-10' } } } },
      { requester }
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UPSTREAM_ERROR',
        retryable: true,
        message: 'An unexpected error occurred while retrieving Jira issue context.',
      },
    });
  });

  it('rejects Jira payloads with whitespace-only id and key', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, { id: '   ', key: '  ', fields: {} })
    );

    const result = await handleGetIssueContext(
      { context: { extension: { issue: { key: 'DEV-11' } } } },
      { requester }
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UPSTREAM_ERROR',
        retryable: false,
        message: 'Jira returned an unexpected issue payload.',
      },
    });
  });

  it('returns empty array from fetchJiraRemoteLinks for null, non-array object, or empty issueIdOrKey', async () => {
    const nullRequester = vi.fn().mockResolvedValue(makeJsonResponse(200, null));
    await expect(fetchJiraRemoteLinks('DEV-12', { requester: nullRequester })).resolves.toEqual([]);

    const objRequester = vi.fn().mockResolvedValue(makeJsonResponse(200, {}));
    await expect(fetchJiraRemoteLinks('DEV-12', { requester: objRequester })).resolves.toEqual([]);

    const emptyRequester = vi.fn();
    await expect(fetchJiraRemoteLinks('   ', { requester: emptyRequester })).resolves.toEqual([]);
    expect(emptyRequester).not.toHaveBeenCalled();
  });
});
