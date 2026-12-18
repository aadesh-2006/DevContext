import { describe, expect, it, vi } from 'vitest';
import type { ConfluencePageResult, NormalizedJiraIssue } from '../shared/types';
import type { HttpResponseLike } from '../src/integrations/http';
import { generateChangeImpactBrief } from '../src/intelligence/changeImpact';
import { createInMemoryRepositoryProvider } from '../src/knowledge/repository';
import { handleAnalyzeChangeImpact } from '../src/resolvers/changeImpact';

function makeJsonResponse(status: number, body: unknown = {}): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  };
}

function makeIssue(): NormalizedJiraIssue {
  return {
    id: '10042',
    key: 'DEV-42',
    summary: 'Harden auth session refresh',
    description: 'Update auth session handler and check billing checkout.',
    status: { name: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'High' },
    assignee: { accountId: 'u-1', displayName: 'Aadesh' },
    reporter: { accountId: 'u-2', displayName: 'Lead' },
    project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
    parent: { id: '10001', key: 'DEV-1', summary: 'Security Epic' },
    subtasks: [{ id: '10043', key: 'DEV-43', summary: 'Unit tests' }],
    issueLinks: [],
    references: [
      {
        kind: 'bitbucket_pr',
        identifier: 'acme/api#12',
        title: 'PR #12',
        url: 'https://bitbucket.org/acme/api/pull-requests/12',
        source: 'remote_link',
      },
    ],
    createdAt: null,
    updatedAt: null,
    statusTransitions: [],
    changelogCompleteness: 'COMPLETE',
    comments: [],
    commentsCompleteness: 'COMPLETE',
  };
}

describe('generateChangeImpactBrief', () => {
  it('separates confirmed structural impact, possible doc matches, and insufficient evidence', () => {
    const confluencePages: ConfluencePageResult[] = [
      {
        ok: true,
        page: {
          id: '900',
          title: 'Auth Session Spec',
          spaceId: 'ENG',
          status: 'current',
          versionNumber: 2,
          lastUpdatedAt: null,
          url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/900',
          excerpt: 'Session refresh and token validation.',
        },
      },
      {
        ok: false,
        pageId: '901',
        error: { code: 'FORBIDDEN', message: 'Forbidden', retryable: false },
      },
    ];

    const brief = generateChangeImpactBrief({
      issue: makeIssue(),
      confluencePages,
      changedFiles: ['src\\auth\\session.ts', 'src/deleted.ts'],
      snapshot: {
        repositoryId: 'acme/api',
        ref: 'main',
        complete: false,
        truncationReasons: ['provider_limit'],
        files: [
          { path: 'src/auth/session.ts', content: 'export const refresh = () => true;' },
          { path: 'src/checkout/flow.ts', content: `import { refresh } from '../auth/session';` },
          { path: 'src/telemetry/metrics.ts', content: `import '../checkout/flow';` },
        ],
      },
      now: () => new Date('2026-12-14T00:00:00.000Z'),
    });

    expect(brief.issueKey).toBe('DEV-42');
    expect(brief.generatedAt).toBe('2026-12-14T00:00:00.000Z');
    expect(brief.confirmedImpact).toEqual({
      available: true,
      directDependents: ['src/checkout/flow.ts'],
      transitiveDependents: ['src/checkout/flow.ts', 'src/telemetry/metrics.ts'],
      affectedFiles: ['src/checkout/flow.ts', 'src/telemetry/metrics.ts'],
      hasCycle: false,
      riskLevel: 'low',
      riskReasons: [
        'Low structural fan-out (2 downstream affected files, 2 changed files, no cycles).',
        'Analysis is based on an incomplete or truncated repository snapshot.',
      ],
    });

    expect(brief.possibleDocMatches).toEqual([
      {
        filePath: 'src/auth/session.ts',
        role: 'changed',
        matchedTokens: ['auth', 'session'],
        matchedEntities: [
          {
            id: 'confluence:900',
            kind: 'confluence_page',
            title: 'Auth Session Spec',
            url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/900',
          },
          {
            id: 'jira:DEV-42',
            kind: 'jira_issue',
            title: 'DEV-42: Harden auth session refresh',
            url: undefined,
          },
        ],
      },
      {
        filePath: 'src/checkout/flow.ts',
        role: 'affected',
        matchedTokens: ['checkout'],
        matchedEntities: [
          {
            id: 'jira:DEV-42',
            kind: 'jira_issue',
            title: 'DEV-42: Harden auth session refresh',
            url: undefined,
          },
        ],
      },
    ]);

    expect(brief.insufficientEvidence.snapshotAvailable).toBe(true);
    expect(brief.insufficientEvidence.snapshotComplete).toBe(false);
    expect(brief.insufficientEvidence.truncationReasons).toEqual(['provider_limit']);
    expect(brief.insufficientEvidence.missingChangedFiles).toEqual(['src/deleted.ts']);
    expect(brief.insufficientEvidence.unmatchedFiles).toEqual([
      'src/deleted.ts',
      'src/telemetry/metrics.ts',
    ]);
    expect(brief.insufficientEvidence.failedConfluencePages).toHaveLength(1);
    expect(brief.linkedContext.bitbucketReferences).toHaveLength(1);
  });

  it('returns structured unavailable brief without fabricating impact when no snapshot exists', () => {
    const brief = generateChangeImpactBrief({
      issue: makeIssue(),
      confluencePages: [],
      changedFiles: ['src/auth/session.ts'],
      snapshot: null,
    });

    expect(brief.confirmedImpact).toEqual({
      available: false,
      directDependents: [],
      transitiveDependents: [],
      affectedFiles: [],
      hasCycle: false,
      riskLevel: null,
      riskReasons: [],
    });
    expect(brief.possibleDocMatches).toEqual([]);
    expect(brief.insufficientEvidence.snapshotAvailable).toBe(false);
    expect(brief.insufficientEvidence.snapshotComplete).toBe(false);
    expect(brief.insufficientEvidence.truncationReasons).toEqual(['snapshot_unavailable']);
  });
});

describe('handleAnalyzeChangeImpact', () => {
  it('rejects empty or malformed changedFiles payloads before calling Jira', async () => {
    const requester = vi.fn();

    for (const badPayload of [null, {}, { changedFiles: [] }, { changedFiles: ['   '] }, { changedFiles: [123] }]) {
      const res = await handleAnalyzeChangeImpact(
        {
          context: { extension: { issue: { key: 'DEV-42' } } },
          payload: badPayload,
        },
        { requester }
      );
      expect(res).toEqual({
        ok: false,
        error: {
          code: 'INVALID_CONTEXT',
          retryable: false,
          message: 'Provide at least one valid changed file path.',
        },
      });
    }
    expect(requester).not.toHaveBeenCalled();
  });

  it('uses trusted Forge issue context and integrates injected RepositorySourceProvider', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Auth update',
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
          project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
        },
      })
    );

    const provider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'DEV',
        ref: 'main',
        complete: true,
        files: [
          { path: 'src/auth.ts', content: 'export const auth = 1;' },
          { path: 'src/api.ts', content: `import './auth';` },
        ],
      },
    ]);

    const res = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth.ts'], issueKey: 'SPOOFED-999' },
      },
      { requester, repositoryProvider: provider }
    );

    expect(requester).toHaveBeenCalledWith('DEV-42');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.brief.issueKey).toBe('DEV-42');
      expect(res.brief.confirmedImpact.available).toBe(true);
      expect(res.brief.confirmedImpact.affectedFiles).toEqual(['src/api.ts']);
    }
  });

  it('degrades gracefully when RepositorySourceProvider throws', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Auth update',
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
        },
      })
    );

    const failingProvider = {
      fetchSnapshot: vi.fn().mockRejectedValue(new Error('internal secret error')),
    };

    const res = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth.ts'] },
      },
      { requester, repositoryProvider: failingProvider }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.brief.confirmedImpact.available).toBe(false);
      expect(res.brief.insufficientEvidence.notes[0]).toBe(
        'Repository snapshot could not be retrieved from the configured provider.'
      );
      expect(res.brief.insufficientEvidence.notes[0]).not.toContain('internal secret error');
    }
  });

  it('supports opt-in sample repository mode while preserving NO SNAPSHOT by default and live-provider precedence', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Auth update',
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
          project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
        },
      })
    );

    // Invalid non-boolean toggle is rejected
    const badRes = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth/session.ts'], useSampleRepository: 'yes' },
      },
      { requester }
    );
    expect(badRes.ok).toBe(false);

    // Disabled by default -> unavailable
    const defaultRes = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth/session.ts'] },
      },
      { requester }
    );
    expect(defaultRes.ok).toBe(true);
    if (defaultRes.ok) {
      expect(defaultRes.brief.snapshotSource).toBe('unavailable');
      expect(defaultRes.brief.insufficientEvidence.snapshotAvailable).toBe(false);
    }

    // Opt-in sample mode -> sample_demo with real dependents and disclaimer
    const sampleRes = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth/session.ts'], useSampleRepository: true },
      },
      { requester }
    );
    expect(sampleRes.ok).toBe(true);
    if (sampleRes.ok) {
      expect(sampleRes.brief.snapshotSource).toBe('sample_demo');
      expect(sampleRes.brief.confirmedImpact.available).toBe(true);
      expect(sampleRes.brief.confirmedImpact.directDependents).toEqual([
        'src/api/authMiddleware.ts',
        'src/workers/sessionCleanup.ts',
      ]);
      expect(sampleRes.brief.confirmedImpact.transitiveDependents).toEqual([
        'src/api/authMiddleware.ts',
        'src/api/routes.ts',
        'src/billing/checkout.ts',
        'src/workers/sessionCleanup.ts',
      ]);
      expect(sampleRes.brief.insufficientEvidence.notes[0]).toContain('Sample repository snapshot');
    }

    // Live provider always takes precedence over useSampleRepository: true
    const liveProvider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'DEV',
        ref: 'main',
        complete: true,
        files: [
          { path: 'src/auth/session.ts', content: 'export const s = 1;' },
          { path: 'src/liveOnly.ts', content: `import './auth/session';` },
        ],
      },
    ]);
    const liveRes = await handleAnalyzeChangeImpact(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { changedFiles: ['src/auth/session.ts'], useSampleRepository: true },
      },
      { requester, repositoryProvider: liveProvider }
    );
    expect(liveRes.ok).toBe(true);
    if (liveRes.ok) {
      expect(liveRes.brief.snapshotSource).toBe('live_provider');
      expect(liveRes.brief.confirmedImpact.affectedFiles).toEqual(['src/liveOnly.ts']);
    }
  });
});
