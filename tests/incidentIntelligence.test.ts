import { describe, expect, it, vi } from 'vitest';
import type { ConfluencePageResult, NormalizedJiraIssue } from '../shared/types';
import type { HttpResponseLike } from '../src/integrations/http';
import { generateIncidentTriageBrief } from '../src/intelligence/incidentIntelligence';
import { createInMemoryRepositoryProvider } from '../src/knowledge/repository';
import { handleAnalyzeIncidentContext } from '../src/resolvers/incident';

function makeJsonResponse(status: number, body: unknown = {}): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  };
}

function makeIncidentIssue(overrides: Partial<NormalizedJiraIssue> = {}): NormalizedJiraIssue {
  return {
    id: '10099',
    key: 'INC-99',
    summary: 'Production outage in auth session refresh',
    description: 'P1 outage affecting token refresh.',
    status: { name: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'Highest' },
    assignee: { accountId: 'u-1', displayName: 'Aadesh' },
    reporter: { accountId: 'u-2', displayName: 'OnCall' },
    project: { id: 'p-1', key: 'INC', name: 'Incidents' },
    parent: null,
    subtasks: [{ id: 's-1', key: 'INC-100', summary: 'Verify rollback', status: 'To Do' }],
    issueLinks: [
      {
        id: 'l-1',
        type: 'Blocks',
        direction: 'inward',
        relationshipLabel: 'is blocked by',
        linkedIssue: { id: 'b-1', key: 'OPS-5', summary: 'DB failover', status: 'In Progress' },
      },
    ],
    references: [],
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T02:00:00.000Z',
    statusTransitions: [
      {
        id: 't-1',
        fromStatus: 'Open',
        toStatus: 'In Progress',
        changedAt: '2026-12-10T01:00:00.000Z',
        authorDisplayName: 'OnCall',
      },
    ],
    changelogCompleteness: 'COMPLETE',
    comments: [
      {
        id: 'c-1',
        issueKey: 'INC-99',
        authorDisplayName: 'Aadesh',
        createdAt: '2026-12-10T01:30:00.000Z',
        updatedAt: null,
        bodyText: 'Checking mitigation and rollback steps.',
      },
    ],
    commentsCompleteness: 'COMPLETE',
    ...overrides,
  };
}

describe('generateIncidentTriageBrief', () => {
  it('distinguishes verified incident issueType from heuristic match and non-incident', () => {
    const verified = generateIncidentTriageBrief({
      issue: makeIncidentIssue({ issueType: { name: 'Incident' } }),
      confluencePages: [],
    });
    expect(verified.classification.kind).toBe('verified_incident_type');
    expect(verified.classification.isIncidentLike).toBe(true);

    const heuristic = generateIncidentTriageBrief({
      issue: makeIncidentIssue({ issueType: { name: 'Story' } }),
      confluencePages: [],
    });
    expect(heuristic.classification.kind).toBe('heuristic_incident_match');
    expect(heuristic.classification.note).toContain('not a verified JSM Incident type');

    const nonIncident = generateIncidentTriageBrief({
      issue: makeIncidentIssue({
        issueType: { name: 'Task' },
        summary: 'Update README',
        description: 'Minor typo fix',
        priority: { name: 'Low' },
      }),
      confluencePages: [],
    });
    expect(nonIncident.classification.kind).toBe('non_incident');
    expect(nonIncident.classification.isIncidentLike).toBe(false);
  });

  it('orders timeline chronologically, matches runbooks/postmortems, and computes neighborhood without claiming root cause', () => {
    const confluencePages: ConfluencePageResult[] = [
      {
        ok: true,
        page: {
          id: '701',
          title: 'Auth Session Runbook',
          spaceId: 'OPS',
          status: 'current',
          versionNumber: 3,
          lastUpdatedAt: '2026-12-01T00:00:00.000Z',
          url: 'https://acme.atlassian.net/wiki/spaces/OPS/pages/701',
          excerpt: 'Follow rollback and mitigation steps for auth outages.',
        },
      },
    ];

    const brief = generateIncidentTriageBrief({
      issue: makeIncidentIssue(),
      confluencePages,
      suspectedFiles: ['src/auth/session.ts'],
      snapshot: {
        repositoryId: 'INC',
        ref: 'main',
        complete: true,
        files: [
          { path: 'src/auth/session.ts', content: 'export const refresh = () => true;' },
          { path: 'src/api/gateway.ts', content: `import '../auth/session';` },
        ],
      },
      now: () => new Date('2026-12-10T03:00:00.000Z'),
    });

    expect(brief.timeline.map((e) => e.id)).toEqual(['tr:t-1', 'comment:c-1']);
    expect(brief.runbookMatches.some((m) => m.entityId === 'confluence:701')).toBe(true);
    expect(brief.neighborhoodImpact.available).toBe(true);
    expect(brief.neighborhoodImpact.affectedFiles).toEqual(['src/api/gateway.ts']);
    expect(brief.openBlockers).toEqual(['OPS-5 (In Progress)']);
    expect(brief.incompleteSubtasks).toEqual(['INC-100 (To Do)']);
    expect(brief.postIncidentDraft).toContain('not confirmed root cause');
    expect(brief.postIncidentDraft).toContain('src/api/gateway.ts');
  });

  it('handles missing changelog/comments and unavailable snapshot honestly in draft', () => {
    const brief = generateIncidentTriageBrief({
      issue: makeIncidentIssue({
        statusTransitions: [],
        changelogCompleteness: 'UNAVAILABLE',
        comments: [],
        commentsCompleteness: 'UNAVAILABLE',
      }),
      confluencePages: [],
      suspectedFiles: ['src/auth/session.ts'],
      snapshot: null,
    });

    expect(brief.timeline).toEqual([]);
    expect(brief.neighborhoodImpact.available).toBe(false);
    expect(brief.postIncidentDraft).toContain('No status transitions or comments available');
    expect(brief.postIncidentDraft).toContain('Jira changelog is unavailable');
    expect(brief.postIncidentDraft).toContain('Jira comments are unavailable');
    expect(brief.postIncidentDraft).toContain('Repository snapshot unavailable');
    expect(brief.unavailableCapabilities.some((c) => c.includes('Jira changelog is UNAVAILABLE'))).toBe(
      true
    );
  });

  it('distinguishes incomplete changelog/comments from unavailable in postIncidentDraft', () => {
    const brief = generateIncidentTriageBrief({
      issue: makeIncidentIssue({
        changelogCompleteness: 'INCOMPLETE',
        commentsCompleteness: 'INCOMPLETE',
      }),
      confluencePages: [],
    });

    expect(brief.postIncidentDraft).toContain('Jira changelog is incomplete (bounded/truncated)');
    expect(brief.postIncidentDraft).toContain('Jira comments are incomplete (bounded/truncated)');
  });

  it('does not match a Jira issue or comment solely on generic "incident" text while preserving Confluence matching', () => {
    const brief = generateIncidentTriageBrief({
      issue: makeIncidentIssue({
        summary: 'Major incident in billing service',
        description: 'Investigating active incident.',
        comments: [
          {
            id: 'c-generic',
            issueKey: 'INC-99',
            authorDisplayName: 'Aadesh',
            createdAt: '2026-12-10T01:30:00.000Z',
            updatedAt: null,
            bodyText: 'Tracking this incident with payments team.',
          },
        ],
      }),
      confluencePages: [
        {
          ok: true,
          page: {
            id: '801',
            title: 'Billing Incident Response Guide',
            spaceId: 'OPS',
            status: 'current',
            versionNumber: 1,
            lastUpdatedAt: '2026-12-01T00:00:00.000Z',
            url: 'https://acme.atlassian.net/wiki/spaces/OPS/pages/801',
            excerpt: 'Escalation steps for billing incidents.',
          },
        },
      ],
    });

    expect(brief.runbookMatches.some((m) => m.source === 'jira_issue')).toBe(false);
    expect(brief.runbookMatches.some((m) => m.source === 'jira_comment')).toBe(false);
    expect(brief.runbookMatches.some((m) => m.entityId === 'confluence:801')).toBe(true);
  });

  it('deduplicates duplicate transition and comment IDs in timeline', () => {
    const issue = makeIncidentIssue({
      statusTransitions: [
        {
          id: 't-1',
          fromStatus: 'Open',
          toStatus: 'In Progress',
          changedAt: '2026-12-10T01:00:00.000Z',
          authorDisplayName: 'OnCall',
        },
        {
          id: 't-1',
          fromStatus: 'Open',
          toStatus: 'In Progress',
          changedAt: '2026-12-10T01:00:00.000Z',
          authorDisplayName: 'OnCall',
        },
      ],
      comments: [
        {
          id: 'c-1',
          issueKey: 'INC-99',
          authorDisplayName: 'Aadesh',
          createdAt: '2026-12-10T01:30:00.000Z',
          updatedAt: null,
          bodyText: 'Mitigation started.',
        },
        {
          id: 'c-1',
          issueKey: 'INC-99',
          authorDisplayName: 'Aadesh',
          createdAt: '2026-12-10T01:30:00.000Z',
          updatedAt: null,
          bodyText: 'Mitigation started.',
        },
      ],
    });

    const brief = generateIncidentTriageBrief({ issue, confluencePages: [] });
    expect(brief.timeline.map((e) => e.id)).toEqual(['tr:t-1', 'comment:c-1']);
  });
});

describe('handleAnalyzeIncidentContext resolver', () => {
  it('validates suspectedFiles and uses trusted Forge invocation context', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10099',
        key: 'INC-99',
        fields: {
          summary: 'Outage',
          status: { name: 'In Progress' },
          issuetype: { name: 'Incident' },
          project: { id: 'p-1', key: 'INC', name: 'Incidents' },
        },
      })
    );

    const badRes = await handleAnalyzeIncidentContext(
      {
        context: { extension: { issue: { key: 'INC-99' } } },
        payload: { suspectedFiles: [123] },
      },
      { requester }
    );
    expect(badRes.ok).toBe(false);
    expect(requester).not.toHaveBeenCalled();

    const provider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'INC',
        ref: 'main',
        complete: true,
        files: [
          { path: 'src/auth.ts', content: 'export const a = 1;' },
          { path: 'src/edge.ts', content: `import './auth';` },
        ],
      },
    ]);

    const okRes = await handleAnalyzeIncidentContext(
      {
        context: { extension: { issue: { key: 'INC-99' } } },
        payload: { suspectedFiles: ['src/auth.ts'], issueKey: 'SPOOFED-1' },
      },
      { requester, repositoryProvider: provider }
    );

    expect(requester).toHaveBeenCalledWith('INC-99');
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.brief.issueKey).toBe('INC-99');
      expect(okRes.brief.neighborhoodImpact.affectedFiles).toEqual(['src/edge.ts']);
    }
  });

  it('rejects traversal paths, null bytes, and oversized inputs while normalizing valid paths', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10099',
        key: 'INC-99',
        fields: {
          summary: 'Outage',
          status: { name: 'In Progress' },
          issuetype: { name: 'Incident' },
          project: { id: 'p-1', key: 'INC', name: 'Incidents' },
        },
      })
    );
    const context = { extension: { issue: { key: 'INC-99' } } };

    const invalidPayloads = [
      { suspectedFiles: ['../../etc/passwd'] },
      { suspectedFiles: ['src/../secret.ts'] },
      { suspectedFiles: ['src/auth\0.ts'] },
      { suspectedFiles: ['a'.repeat(513)] },
      { suspectedFiles: ['   '] },
      { repositoryId: 'r'.repeat(257) },
      { ref: 'b'.repeat(257) },
    ];

    for (const payload of invalidPayloads) {
      const res = await handleAnalyzeIncidentContext({ context, payload }, { requester });
      expect(res.ok).toBe(false);
    }
    expect(requester).not.toHaveBeenCalled();

    const validRes = await handleAnalyzeIncidentContext(
      {
        context,
        payload: {
          suspectedFiles: ['./src\\auth.ts'],
          repositoryId: 'INC',
          ref: 'main',
        },
      },
      { requester }
    );
    expect(validRes.ok).toBe(true);
    if (validRes.ok) {
      expect(validRes.brief.snapshotSource).toBe('unavailable');
      expect(validRes.brief.neighborhoodImpact.suspectedFiles).toEqual(['src/auth.ts']);
    }
  });

  it('supports opt-in sample repository mode for incidents with disclaimer and live-provider precedence', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10099',
        key: 'INC-99',
        fields: {
          summary: 'Outage',
          status: { name: 'In Progress' },
          issuetype: { name: 'Incident' },
          project: { id: 'p-1', key: 'INC', name: 'Incidents' },
        },
      })
    );
    const context = { extension: { issue: { key: 'INC-99' } } };

    // Rejects invalid non-boolean useSampleRepository
    const badRes = await handleAnalyzeIncidentContext(
      {
        context,
        payload: { suspectedFiles: ['src/auth/session.ts'], useSampleRepository: 1 },
      },
      { requester }
    );
    expect(badRes.ok).toBe(false);

    // Sample mode enabled
    const sampleRes = await handleAnalyzeIncidentContext(
      {
        context,
        payload: { suspectedFiles: ['src/auth/session.ts'], useSampleRepository: true },
      },
      { requester }
    );
    expect(sampleRes.ok).toBe(true);
    if (sampleRes.ok) {
      expect(sampleRes.brief.snapshotSource).toBe('sample_demo');
      expect(sampleRes.brief.neighborhoodImpact.available).toBe(true);
      expect(sampleRes.brief.neighborhoodImpact.directDependents).toEqual([
        'src/api/authMiddleware.ts',
        'src/workers/sessionCleanup.ts',
      ]);
      expect(sampleRes.brief.unavailableCapabilities[0]).toContain('Sample repository snapshot');
      expect(sampleRes.brief.postIncidentDraft).toContain('Sample repository snapshot');
    }

    // Live provider takes precedence over sample toggle
    const liveProvider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'INC',
        ref: 'main',
        complete: true,
        files: [
          { path: 'src/auth/session.ts', content: 'export const x = 1;' },
          { path: 'src/liveIncidentEdge.ts', content: `import './auth/session';` },
        ],
      },
    ]);
    const liveRes = await handleAnalyzeIncidentContext(
      {
        context,
        payload: { suspectedFiles: ['src/auth/session.ts'], useSampleRepository: true },
      },
      { requester, repositoryProvider: liveProvider }
    );
    expect(liveRes.ok).toBe(true);
    if (liveRes.ok) {
      expect(liveRes.brief.snapshotSource).toBe('live_provider');
      expect(liveRes.brief.neighborhoodImpact.affectedFiles).toEqual(['src/liveIncidentEdge.ts']);
    }
  });
});
