import { describe, expect, it, vi } from 'vitest';
import type { ConfluencePageResult, NormalizedJiraIssue } from '../shared/types';
import type { HttpResponseLike } from '../src/integrations/http';
import { fetchJiraIssueChangelog } from '../src/integrations/jira/jiraClient';
import { generateProjectInvestigationBrief } from '../src/intelligence/projectInvestigation';
import { createInMemoryRepositoryProvider } from '../src/knowledge/repository';
import {
  handleInvestigateIssueContext,
  handleSearchProjectContext,
} from '../src/resolvers/investigation';

function makeJsonResponse(status: number, body: unknown = {}): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  };
}

function makeBaseIssue(overrides: Partial<NormalizedJiraIssue> = {}): NormalizedJiraIssue {
  return {
    id: '10042',
    key: 'DEV-42',
    summary: 'Investigate auth session delay',
    description: 'Diagnose token refresh bottleneck.',
    status: { name: 'In Progress', category: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'High' },
    assignee: { accountId: 'u-1', displayName: 'Aadesh' },
    reporter: { accountId: 'u-2', displayName: 'Lead' },
    project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
    parent: null,
    subtasks: [],
    issueLinks: [],
    references: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    statusTransitions: [],
    changelogCompleteness: 'COMPLETE',
    comments: [],
    commentsCompleteness: 'COMPLETE',
    ...overrides,
  };
}

describe('fetchJiraIssueChangelog', () => {
  it('tracks COMPLETE vs INCOMPLETE when isLast is false or total exceeds returned histories', async () => {
    const completeReq = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        isLast: true,
        total: 1,
        values: [
          {
            id: '1',
            created: '2026-12-02T10:00:00.000Z',
            items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }],
          },
        ],
      })
    );
    const complete = await fetchJiraIssueChangelog('DEV-42', { requester: completeReq });
    expect(complete.completeness).toBe('COMPLETE');
    expect(complete.histories).toHaveLength(1);

    const truncatedReq = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        isLast: false,
        total: 75,
        values: [{ id: '1', created: '2026-12-02T10:00:00.000Z', items: [] }],
      })
    );
    const incomplete = await fetchJiraIssueChangelog('DEV-42', { requester: truncatedReq });
    expect(incomplete.completeness).toBe('INCOMPLETE');
  });
});

describe('generateProjectInvestigationBrief', () => {
  it('detects active inward blockers, ignores resolved/outward links, and classifies blocked', () => {
    const issue = makeBaseIssue({
      issueLinks: [
        {
          id: 'l-1',
          type: 'Blocks',
          direction: 'inward',
          relationshipLabel: 'is blocked by',
          linkedIssue: { id: '1', key: 'DEV-10', summary: 'Open blocker', status: 'In Progress' },
        },
        {
          id: 'l-2',
          type: 'Blocks',
          direction: 'inward',
          relationshipLabel: 'is blocked by',
          linkedIssue: { id: '2', key: 'DEV-11', summary: 'Resolved blocker', status: 'Done' },
        },
        {
          id: 'l-3',
          type: 'Blocks',
          direction: 'outward',
          relationshipLabel: 'blocks',
          linkedIssue: { id: '3', key: 'DEV-12', summary: 'Downstream issue', status: 'To Do' },
        },
      ],
    });

    const brief = generateProjectInvestigationBrief({ issue, confluencePages: [] });
    expect(brief.investigationStatus).toBe('blocked');
    expect(brief.signals).toHaveLength(1);
    expect(brief.signals[0].kind).toBe('active_blocker');
    expect(brief.signals[0].evidence).toEqual(['DEV-10']);
  });

  it('detects incomplete subtasks, rework cycles, stalled threshold, unassigned, and inaccessible docs', () => {
    const issue = makeBaseIssue({
      assignee: null,
      subtasks: [
        { id: 's-1', key: 'DEV-43', summary: 'Done sub', status: 'Done' },
        { id: 's-2', key: 'DEV-44', summary: 'Open sub', status: 'In Progress' },
      ],
      statusTransitions: [
        {
          id: 't-1',
          fromStatus: 'To Do',
          toStatus: 'In Progress',
          changedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 't-2',
          fromStatus: 'In Progress',
          toStatus: 'In Review',
          changedAt: '2026-12-02T00:00:00.000Z',
        },
        {
          id: 't-3',
          fromStatus: 'In Review',
          toStatus: 'In Progress',
          changedAt: '2026-12-03T00:00:00.000Z',
        },
      ],
    });

    const confluencePages: ConfluencePageResult[] = [
      {
        ok: false,
        pageId: '999',
        error: { code: 'FORBIDDEN', message: 'Forbidden', retryable: false },
      },
    ];

    const brief = generateProjectInvestigationBrief({
      issue,
      confluencePages,
      stalledThresholdHours: 48,
      now: () => new Date('2026-12-06T00:00:00.000Z'), // 72h since t-3
    });

    expect(brief.investigationStatus).toBe('attention_needed');
    const kinds = brief.signals.map((s) => s.kind);
    expect(kinds).toEqual([
      'incomplete_subtasks',
      'status_rework',
      'stalled_in_status',
      'unassigned_active_work',
      'inaccessible_docs',
    ]);
    const stalled = brief.signals.find((s) => s.kind === 'stalled_in_status');
    expect(stalled?.metadata).toEqual({
      elapsedHours: 72,
      thresholdHours: 48,
      status: 'In Progress',
    });
  });

  it('reports healthy when no signals exist, while surfacing incomplete/unavailable changelog honestly', () => {
    const issue = makeBaseIssue({ changelogCompleteness: 'UNAVAILABLE' });
    const brief = generateProjectInvestigationBrief({ issue, confluencePages: [] });

    expect(brief.investigationStatus).toBe('healthy');
    expect(brief.statusReason).toContain('UNAVAILABLE');
    expect(brief.evidenceCompleteness.changelog).toBe('UNAVAILABLE');
    expect(brief.unavailableCapabilities.length).toBeGreaterThanOrEqual(2);
  });

  it('excludes same-status no-op transitions from rework detection while preserving real rework cycles', () => {
    const noOpIssue = makeBaseIssue({
      status: { name: 'To Do', category: 'To Do' },
      statusTransitions: [
        {
          id: 'noop-1',
          fromStatus: 'To Do',
          toStatus: 'To Do',
          changedAt: '2026-12-02T00:00:00.000Z',
          authorDisplayName: 'Aadesh',
        },
      ],
    });
    const noOpBrief = generateProjectInvestigationBrief({ issue: noOpIssue, confluencePages: [] });
    expect(noOpBrief.signals.some((s) => s.kind === 'status_rework')).toBe(false);
    expect(noOpBrief.investigationStatus).toBe('healthy');

    const realReworkIssue = makeBaseIssue({
      status: { name: 'To Do', category: 'To Do' },
      statusTransitions: [
        {
          id: 't-1',
          fromStatus: 'To Do',
          toStatus: 'In Progress',
          changedAt: '2026-12-02T00:00:00.000Z',
          authorDisplayName: 'Aadesh',
        },
        {
          id: 't-2',
          fromStatus: 'In Progress',
          toStatus: 'To Do',
          changedAt: '2026-12-03T00:00:00.000Z',
          authorDisplayName: 'Aadesh',
        },
      ],
    });
    const reworkBrief = generateProjectInvestigationBrief({
      issue: realReworkIssue,
      confluencePages: [],
    });
    const reworkSignal = reworkBrief.signals.find((s) => s.kind === 'status_rework');
    expect(reworkSignal?.evidence).toEqual(['To Do']);
  });
});

describe('investigation & search resolvers', () => {
  it('uses trusted Forge context and handles changelog failures gracefully', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Session investigation',
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
        },
      })
    );
    const failingChangelog = vi.fn().mockResolvedValue(makeJsonResponse(500));

    const res = await handleInvestigateIssueContext(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { issueKey: 'SPOOFED-1' },
      },
      {
        requester,
        changelogRequester: failingChangelog,
        retry: { maxRetries: 0, sleep: async () => {} },
      }
    );

    expect(requester).toHaveBeenCalledWith('DEV-42');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.brief.issueKey).toBe('DEV-42');
      expect(res.brief.evidenceCompleteness.changelog).toBe('UNAVAILABLE');
    }
  });

  it('validates search queries and distinguishes unavailable repository snapshots from empty results', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Auth token refresh',
          description: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Refresh flow' }] }],
          },
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
          project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
        },
      })
    );

    // Invalid/empty/stop-word queries rejected before hitting Jira
    for (const badPayload of [null, {}, { query: '' }, { query: 'the and' }]) {
      const badRes = await handleSearchProjectContext(
        { context: { extension: { issue: { key: 'DEV-42' } } }, payload: badPayload },
        { requester }
      );
      expect(badRes.ok).toBe(false);
    }
    expect(requester).not.toHaveBeenCalled();

    // Without repositoryProvider
    const noRepoRes = await handleSearchProjectContext(
      { context: { extension: { issue: { key: 'DEV-42' } } }, payload: { query: 'refresh' } },
      { requester }
    );
    expect(noRepoRes.ok).toBe(true);
    if (noRepoRes.ok) {
      expect(noRepoRes.repositorySnapshotAvailable).toBe(false);
      expect(noRepoRes.results.length).toBeGreaterThan(0);
      expect(noRepoRes.notes[0]).toContain('Repository snapshot unavailable');
    }

    // With repositoryProvider
    const provider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'DEV',
        ref: 'main',
        complete: true,
        files: [{ path: 'src/auth/refreshHandler.ts', content: 'export const r = 1;' }],
      },
    ]);
    const withRepoRes = await handleSearchProjectContext(
      { context: { extension: { issue: { key: 'DEV-42' } } }, payload: { query: 'refresh' } },
      { requester, repositoryProvider: provider }
    );
    expect(withRepoRes.ok).toBe(true);
    if (withRepoRes.ok) {
      expect(withRepoRes.repositorySnapshotAvailable).toBe(true);
      expect(withRepoRes.results.some((r) => r.source === 'code_file')).toBe(true);
    }
  });
});
