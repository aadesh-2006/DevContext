import { describe, expect, it } from 'vitest';
import type { ConfluencePageResult, NormalizedJiraIssue } from '../shared/types';
import { buildCodeDependencyGraph } from '../src/knowledge/codeGraph';
import {
  buildUnifiedContextIndex,
  correlateChangesWithDocs,
  searchContextChunks,
  tokenizeText,
} from '../src/knowledge/contextIndex';
import { analyzeChangeSetImpact } from '../src/knowledge/impact';

function makeSampleIssue(): NormalizedJiraIssue {
  return {
    id: '10001',
    key: 'DEV-42',
    summary: 'Harden authentication session token refresh',
    description: 'Update authSession handler and verify billing checkout flow.',
    status: { name: 'In Progress', category: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'High' },
    assignee: { accountId: 'u-1', displayName: 'Aadesh' },
    reporter: { accountId: 'u-2', displayName: 'Lead' },
    project: { id: 'p-1', key: 'DEV', name: 'DevContext' },
    parent: { id: '10000', key: 'DEV-1', summary: 'Security Epic', status: 'In Progress' },
    subtasks: [{ id: '10002', key: 'DEV-43', summary: 'Add session tests', status: 'Done' }],
    issueLinks: [
      {
        id: 'l-1',
        type: 'Blocks',
        direction: 'outward',
        relationshipLabel: 'blocks',
        linkedIssue: { id: '10010', key: 'DEV-50', summary: 'Release v2', status: 'To Do' },
      },
    ],
    references: [
      {
        kind: 'confluence_page',
        identifier: 'confluence:987654',
        title: 'Confluence Page',
        url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654',
        source: 'description',
      },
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

describe('tokenizeText', () => {
  it('splits camelCase, paths, and punctuation into normalized tokens without stop words', () => {
    expect(tokenizeText('src/authSession/refreshToken.ts')).toEqual([
      'src',
      'auth',
      'session',
      'refresh',
      'token',
      'ts',
    ]);
    expect(tokenizeText('the and for with')).toEqual([]);
  });
});

describe('buildUnifiedContextIndex', () => {
  it('builds deduplicated entities, links, and chunks across Jira, Confluence, graph, and impact', () => {
    const issue = makeSampleIssue();
    const confluencePages: ConfluencePageResult[] = [
      {
        ok: true,
        page: {
          id: '987654',
          title: 'Auth Session Architecture',
          spaceId: 'ENG',
          status: 'current',
          versionNumber: 3,
          lastUpdatedAt: '2026-12-10T00:00:00.000Z',
          url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654',
          excerpt: 'Describes auth session refresh and token rotation.',
        },
      },
      {
        ok: false,
        pageId: '555555',
        url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/555555',
        error: { code: 'FORBIDDEN', message: 'Forbidden', retryable: false },
      },
    ];

    const graph = buildCodeDependencyGraph([
      { path: 'src/auth/session.ts', content: 'export const refresh = () => true;' },
      { path: 'src/checkout/payment.ts', content: `import { refresh } from '../auth/session';` },
      { path: 'src/metrics/collector.ts', content: 'export const track = () => {};' },
    ]);

    const impactResult = analyzeChangeSetImpact(graph, ['src/auth/session.ts', 'src/deleted.ts']);

    const index = buildUnifiedContextIndex({
      issue,
      confluencePages,
      graph,
      impactResult,
    });

    // Confluence page 987654 should be deduplicated and enriched with the full title
    expect(index.entities['confluence:987654'].title).toBe('Auth Session Architecture');
    expect(index.entities['confluence:987654'].metadata.versionNumber).toBe(3);

    // Failed Confluence page must not be fabricated as an entity or chunk
    expect(index.entities['confluence:555555']).toBeUndefined();
    expect(index.failedConfluencePages).toHaveLength(1);
    expect(index.failedConfluencePages[0].pageId).toBe('555555');

    // Missing/deleted changed file must not be fabricated as a code_file entity
    expect(index.entities['code_file:src/deleted.ts']).toBeUndefined();

    // Expected relationships exist and are deduplicated
    const linkPairs = index.links.map((l) => `${l.fromId}->${l.kind}->${l.toId}`);
    expect(linkPairs).toContain('jira:DEV-1->parent_of->jira:DEV-42');
    expect(linkPairs).toContain('jira:DEV-43->subtask_of->jira:DEV-42');
    expect(linkPairs).toContain('jira:DEV-42->issue_link->jira:DEV-50');
    expect(linkPairs).toContain('jira:DEV-42->documented_by->confluence:987654');
    expect(linkPairs).toContain('jira:DEV-42->references->bitbucket_pr:acme/api#12');
    expect(linkPairs).toContain('jira:DEV-42->modifies_file->code_file:src/auth/session.ts');
    expect(linkPairs).toContain('jira:DEV-42->impacts_file->code_file:src/checkout/payment.ts');
    expect(linkPairs).toContain(
      'code_file:src/checkout/payment.ts->depends_on->code_file:src/auth/session.ts'
    );

    // documented_by link between DEV-42 and 987654 appears once despite being in both refs and confluencePages
    const docLinks = index.links.filter(
      (l) => l.fromId === 'jira:DEV-42' && l.toId === 'confluence:987654'
    );
    expect(docLinks).toHaveLength(1);
  });
});

describe('searchContextChunks', () => {
  it('ranks relevant chunks deterministically with tie-breaking and handles empty/malformed queries', () => {
    const index = buildUnifiedContextIndex({
      issue: makeSampleIssue(),
      confluencePages: [
        {
          ok: true,
          page: {
            id: '101',
            title: 'Session Refresh Spec',
            spaceId: 'ENG',
            status: 'current',
            versionNumber: 1,
            lastUpdatedAt: null,
            excerpt: 'Token refresh lifecycle.',
          },
        },
        {
          ok: true,
          page: {
            id: '102',
            title: 'Session Refresh Spec',
            spaceId: 'ENG',
            status: 'current',
            versionNumber: 1,
            lastUpdatedAt: null,
            excerpt: 'Token refresh lifecycle.',
          },
        },
      ],
    });

    const results = searchContextChunks(index, 'session refresh');
    expect(results.length).toBeGreaterThanOrEqual(2);
    // Identical Confluence chunks 101 and 102 tie on score -> deterministic tie-break by chunk.id ASC
    const confResults = results.filter((r) => r.chunk.source === 'confluence_page');
    expect(confResults.map((r) => r.chunk.id)).toEqual([
      'chunk:confluence:101',
      'chunk:confluence:102',
    ]);
    expect(confResults[0].matchedTokens).toEqual(['refresh', 'session']);

    // Empty, stop-word-only, and zero-limit queries return []
    expect(searchContextChunks(index, '')).toEqual([]);
    expect(searchContextChunks(index, '   ')).toEqual([]);
    expect(searchContextChunks(index, 'the and for')).toEqual([]);
    expect(searchContextChunks(index, 'session', { limit: 0 })).toEqual([]);
  });
});

describe('correlateChangesWithDocs', () => {
  it('distinguishes matched, unmatched, and insufficient_evidence and propagates incomplete snapshots', () => {
    const graph = buildCodeDependencyGraph([
      { path: 'src/auth/session.ts', content: 'export const s = 1;' },
      { path: 'src/index.ts', content: `import './auth/session';` },
      { path: 'src/telemetry/exporter.ts', content: `import '../auth/session';` },
    ]);
    const impactResult = analyzeChangeSetImpact(graph, ['src/auth/session.ts', 'src/index.ts'], {
      snapshotComplete: false,
      truncationReasons: ['max_files'],
    });

    const index = buildUnifiedContextIndex({
      issue: makeSampleIssue(),
      graph,
      impactResult,
    });

    const correlation = correlateChangesWithDocs(index);
    expect(correlation.snapshotComplete).toBe(false);
    expect(correlation.truncationReasons).toEqual(['max_files']);
    expect(correlation.notes).toContain(
      'Underlying repository snapshot is incomplete or truncated; correlation results are partial.'
    );
    expect(correlation.notes).toContain(
      'Correlation is based on lexical token matching; unmatched status does not prove a module is undocumented.'
    );

    const byFile = new Map(correlation.correlations.map((c) => [c.filePath, c]));
    expect(byFile.get('src/auth/session.ts')).toEqual({
      filePath: 'src/auth/session.ts',
      role: 'changed',
      status: 'matched',
      matchedTokens: ['auth', 'session'],
      matchedEntityIds: ['jira:DEV-42'],
    });
    // src/index.ts only has generic tokens ("src", "index", "ts") -> insufficient_evidence
    expect(byFile.get('src/index.ts')?.status).toBe('insufficient_evidence');
    // src/telemetry/exporter.ts has meaningful tokens not found in docs -> unmatched
    expect(byFile.get('src/telemetry/exporter.ts')).toEqual({
      filePath: 'src/telemetry/exporter.ts',
      role: 'affected',
      status: 'unmatched',
      matchedTokens: [],
      matchedEntityIds: [],
    });
  });

  it('marks all files insufficient_evidence when no Jira or Confluence docs exist', () => {
    const graph = buildCodeDependencyGraph([
      { path: 'src/auth/session.ts', content: 'export const s = 1;' },
    ]);
    const impactResult = analyzeChangeSetImpact(graph, ['src/auth/session.ts']);
    const index = buildUnifiedContextIndex({ graph, impactResult });

    const correlation = correlateChangesWithDocs(index);
    expect(correlation.insufficientEvidenceCount).toBe(1);
    expect(correlation.unmatchedCount).toBe(0);
    expect(correlation.correlations[0].status).toBe('insufficient_evidence');
  });
});
