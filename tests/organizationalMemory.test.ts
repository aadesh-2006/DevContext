import { describe, expect, it, vi } from 'vitest';
import type { ConfluencePageResult, NormalizedJiraIssue } from '../shared/types';
import type { HttpResponseLike } from '../src/integrations/http';
import { fetchJiraIssueComments } from '../src/integrations/jira/jiraClient';
import { queryOrganizationalMemory } from '../src/intelligence/organizationalMemory';
import { buildUnifiedContextIndex, searchContextChunks } from '../src/knowledge/contextIndex';
import { normalizeJiraIssue } from '../src/normalization/jiraNormalizer';
import { handleQueryOrganizationalMemory } from '../src/resolvers/memory';

function makeJsonResponse(status: number, body: unknown = {}): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  };
}

function makeIssueWithComments(overrides: Partial<NormalizedJiraIssue> = {}): NormalizedJiraIssue {
  return {
    id: '10042',
    key: 'DEV-42',
    summary: 'Choose Forge modular monolith for DevContext',
    description: 'Initial architecture choice for Atlassian Cloud.',
    status: { name: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'High' },
    assignee: { accountId: 'u-1', displayName: 'Aadesh' },
    reporter: { accountId: 'u-2', displayName: 'Lead' },
    project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
    parent: null,
    subtasks: [],
    issueLinks: [],
    references: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    statusTransitions: [],
    changelogCompleteness: 'COMPLETE',
    comments: [
      {
        id: 'c-1',
        issueKey: 'DEV-42',
        authorDisplayName: 'Aadesh Gund',
        createdAt: '2026-11-15T12:00:00.000Z',
        updatedAt: '2026-11-15T12:00:00.000Z',
        bodyText: 'We decided to use Atlassian Forge instead of external hosting because of native OAuth.',
        url: 'https://acme.atlassian.net/rest/api/3/issue/10042/comment/c-1',
      },
    ],
    commentsCompleteness: 'COMPLETE',
    ...overrides,
  };
}

describe('fetchJiraIssueComments & comment normalization', () => {
  it('tracks COMPLETE vs INCOMPLETE pagination and normalizes ADF comments with deduplication', async () => {
    const completeReq = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        total: 1,
        comments: [
          {
            id: '10',
            self: 'https://acme.atlassian.net/rest/api/3/issue/10042/comment/10',
            author: { displayName: 'Aadesh' },
            created: '2026-12-01T10:00:00.000Z',
            body: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ADR rationale.' }] }],
            },
          },
        ],
      })
    );
    const complete = await fetchJiraIssueComments('DEV-42', { requester: completeReq });
    expect(complete.completeness).toBe('COMPLETE');

    const truncatedReq = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        total: 40,
        comments: [{ id: '10', body: 'hi' }],
      })
    );
    const incomplete = await fetchJiraIssueComments('DEV-42', { requester: truncatedReq });
    expect(incomplete.completeness).toBe('INCOMPLETE');

    const normalized = normalizeJiraIssue(
      { id: '10042', key: 'DEV-42', fields: { summary: 'Test' } },
      [],
      {},
      {
        comments: [
          ...complete.comments,
          ...complete.comments, // duplicate ID should be deduplicated
          { id: '11', body: null }, // empty body ignored
        ],
        completeness: 'COMPLETE',
      }
    );
    expect(normalized.comments).toHaveLength(1);
    expect(normalized.comments[0]).toEqual({
      id: '10',
      issueKey: 'DEV-42',
      authorDisplayName: 'Aadesh',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: null,
      bodyText: 'ADR rationale.',
      url: 'https://acme.atlassian.net/rest/api/3/issue/10042/comment/10',
    });
  });

  it('indexes jira_comment chunks in UnifiedContextIndex without duplicates', () => {
    const issue = makeIssueWithComments({
      comments: [
        {
          id: 'c-1',
          issueKey: 'DEV-42',
          authorDisplayName: 'Aadesh',
          createdAt: '2026-11-15T12:00:00.000Z',
          updatedAt: null,
          bodyText: 'Trade-off: Forge storage is installation-scoped.',
        },
        {
          id: 'c-1',
          issueKey: 'DEV-42',
          authorDisplayName: 'Aadesh',
          createdAt: '2026-11-15T12:00:00.000Z',
          updatedAt: null,
          bodyText: 'Duplicate comment ID',
        },
      ],
    });

    const index = buildUnifiedContextIndex({ issue });
    const commentChunks = index.chunks.filter((c) => c.source === 'jira_comment');
    expect(commentChunks).toHaveLength(1);
    expect(commentChunks[0].id).toBe('chunk:jira_comment:DEV-42:c-1');

    const hits = searchContextChunks(index, 'installation scoped');
    expect(hits).toHaveLength(1);
    expect(hits[0].chunk.source).toBe('jira_comment');
  });
});

describe('queryOrganizationalMemory', () => {
  it('returns cited snippets, decision cues, and heuristic staleness signals', () => {
    const issue = makeIssueWithComments({
      updatedAt: '2026-12-10T00:00:00.000Z',
    });
    const confluencePages: ConfluencePageResult[] = [
      {
        ok: true,
        page: {
          id: '500',
          title: 'Platform ADR',
          spaceId: 'ENG',
          status: 'current',
          versionNumber: 2,
          lastUpdatedAt: '2026-10-01T00:00:00.000Z', // 70 days older
          url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/500',
          excerpt: 'Rationale: Forge provides native auth and hosting.',
        },
      },
      {
        ok: true,
        page: {
          id: '501',
          title: 'Missing Timestamp Page',
          spaceId: 'ENG',
          status: 'current',
          versionNumber: 1,
          lastUpdatedAt: null,
          excerpt: 'No timestamp here.',
        },
      },
    ];

    const result = queryOrganizationalMemory({
      issue,
      confluencePages,
      question: 'Why Forge native OAuth?',
      stalenessThresholdDays: 30,
    });

    expect(result.hasRelevantEvidence).toBe(true);
    expect(result.citations.length).toBeGreaterThanOrEqual(2);
    expect(result.decisionCues.some((d) => d.cueTerms.includes('decided'))).toBe(true);
    expect(result.decisionCues.some((d) => d.cueTerms.includes('rationale'))).toBe(true);
    expect(result.stalenessSignals).toHaveLength(1);
    expect(result.stalenessSignals[0]).toMatchObject({
      pageId: '500',
      elapsedDays: 70,
      thresholdDays: 30,
    });
    expect(result.stalenessSignals[0].note).toContain('not proof of contradiction');
  });

  it('returns honest no-evidence result and surfaces unavailable comments', () => {
    const issue = makeIssueWithComments({
      comments: [],
      commentsCompleteness: 'UNAVAILABLE',
    });

    const result = queryOrganizationalMemory({
      issue,
      confluencePages: [],
      question: 'kubernetes ingress controller',
    });

    expect(result.hasRelevantEvidence).toBe(false);
    expect(result.citations).toEqual([]);
    expect(result.message).toContain('No relevant evidence found');
    expect(result.evidenceCompleteness.comments).toBe('UNAVAILABLE');
    expect(result.unavailableCapabilities.some((c) => c.includes('Bitbucket PR review'))).toBe(true);
    expect(result.unavailableCapabilities.some((c) => c.includes('could not be retrieved'))).toBe(
      true
    );
  });
});

describe('handleQueryOrganizationalMemory resolver', () => {
  it('validates questions and uses trusted Forge invocation context', async () => {
    const requester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        id: '10042',
        key: 'DEV-42',
        fields: {
          summary: 'Forge platform decision',
          status: { name: 'In Progress' },
          issuetype: { name: 'Story' },
        },
      })
    );

    for (const badPayload of [null, {}, { question: '' }, { question: 'the and' }]) {
      const badRes = await handleQueryOrganizationalMemory(
        { context: { extension: { issue: { key: 'DEV-42' } } }, payload: badPayload },
        { requester }
      );
      expect(badRes.ok).toBe(false);
    }
    expect(requester).not.toHaveBeenCalled();

    const commentsRequester = vi.fn().mockResolvedValue(
      makeJsonResponse(200, {
        total: 1,
        comments: [
          {
            id: 'c-9',
            author: { displayName: 'Aadesh' },
            created: '2026-12-05T00:00:00.000Z',
            body: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Chosen because Forge isolates tenant storage.' }],
                },
              ],
            },
          },
        ],
      })
    );

    const okRes = await handleQueryOrganizationalMemory(
      {
        context: { extension: { issue: { key: 'DEV-42' } } },
        payload: { question: 'Why Forge storage?', issueKey: 'SPOOFED-999' },
      },
      { requester, commentsRequester }
    );

    expect(requester).toHaveBeenCalledWith('DEV-42');
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.result.issueKey).toBe('DEV-42');
      expect(okRes.result.hasRelevantEvidence).toBe(true);
      expect(okRes.result.citations.some((c) => c.source === 'jira_comment')).toBe(true);
    }
  });
});
