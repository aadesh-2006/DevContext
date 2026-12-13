import type {
  InvestigateIssueResponse,
  ProjectSearchHit,
  SearchProjectContextRequest,
  SearchProjectContextResponse,
} from '../../shared/types';
import { generateProjectInvestigationBrief } from '../intelligence/projectInvestigation';
import {
  buildUnifiedContextIndex,
  searchContextChunks,
  tokenizeText,
} from '../knowledge/contextIndex';
import {
  buildGraphFromSnapshot,
  RepositorySnapshot,
  RepositorySourceProvider,
} from '../knowledge/repository';
import {
  getIssueContextForInvocation,
  IssueContextServiceDeps,
} from './issueContextService';

const MAX_QUERY_LENGTH = 200;
const DEFAULT_SEARCH_LIMIT = 10;
const MAX_SEARCH_LIMIT = 20;
const MAX_SNIPPET_CHARS = 240;

export interface InvestigationServiceDeps extends IssueContextServiceDeps {
  repositoryProvider?: RepositorySourceProvider;
  stalledThresholdHours?: number;
}

function truncateSnippet(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= MAX_SNIPPET_CHARS) {
    return collapsed;
  }
  return `${collapsed.slice(0, MAX_SNIPPET_CHARS).trimEnd()}…`;
}

async function tryFetchSnapshot(
  issueContext: Extract<Awaited<ReturnType<typeof getIssueContextForInvocation>>, { ok: true }>,
  deps: InvestigationServiceDeps,
  repositoryId?: string,
  ref?: string
): Promise<RepositorySnapshot | null> {
  if (!deps.repositoryProvider) {
    return null;
  }

  const firstBitbucketRef = issueContext.issue.references.find(
    (r) => r.kind === 'bitbucket_repo' || r.kind === 'bitbucket_pr'
  );
  const derivedRepoId = firstBitbucketRef
    ? firstBitbucketRef.identifier.split('#')[0]
    : issueContext.issue.project?.key ?? issueContext.issue.key;

  try {
    return await deps.repositoryProvider.fetchSnapshot({
      repositoryId: repositoryId?.trim() || derivedRepoId,
      ref: ref?.trim() || 'main',
    });
  } catch {
    return null;
  }
}

/**
 * Generates a deterministic ProjectInvestigationBrief for the active Forge Jira issue context.
 */
export async function investigateIssueForInvocation(
  context: unknown,
  payload: unknown,
  deps: InvestigationServiceDeps = {}
): Promise<InvestigateIssueResponse> {
  const issueContext = await getIssueContextForInvocation(context, deps);
  if (!issueContext.ok) {
    return issueContext;
  }

  const rawPayload =
    payload && typeof payload === 'object'
      ? (payload as { stalledThresholdHours?: unknown; repositoryId?: unknown; ref?: unknown })
      : {};

  const thresholdFromPayload =
    typeof rawPayload.stalledThresholdHours === 'number' &&
    Number.isFinite(rawPayload.stalledThresholdHours) &&
    rawPayload.stalledThresholdHours > 0
      ? rawPayload.stalledThresholdHours
      : undefined;

  const repositoryId =
    typeof rawPayload.repositoryId === 'string' ? rawPayload.repositoryId : undefined;
  const ref = typeof rawPayload.ref === 'string' ? rawPayload.ref : undefined;

  const snapshot = await tryFetchSnapshot(issueContext, deps, repositoryId, ref);

  const brief = generateProjectInvestigationBrief({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    stalledThresholdHours: thresholdFromPayload ?? deps.stalledThresholdHours,
    repositorySnapshotAvailable: snapshot !== null,
    now: deps.now,
  });

  return {
    ok: true,
    brief,
  };
}

/**
 * Searches the active Jira issue's UnifiedContextIndex (Jira + Confluence + optional Code Graph).
 * Distinguishes unavailable repository data from empty search results.
 */
export async function searchProjectContextForInvocation(
  context: unknown,
  payload: unknown,
  deps: InvestigationServiceDeps = {}
): Promise<SearchProjectContextResponse> {
  if (!payload || typeof payload !== 'object') {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Provide a non-empty search query.',
      },
    };
  }

  const raw = payload as Partial<SearchProjectContextRequest>;
  if (typeof raw.query !== 'string') {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Provide a non-empty search query.',
      },
    };
  }

  const trimmedQuery = raw.query.trim();
  if (!trimmedQuery || trimmedQuery.length > MAX_QUERY_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: `Search query must be between 1 and ${MAX_QUERY_LENGTH} characters.`,
      },
    };
  }

  if (tokenizeText(trimmedQuery).length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Search query must include at least one meaningful keyword.',
      },
    };
  }

  const limit =
    typeof raw.limit === 'number' && Number.isFinite(raw.limit)
      ? Math.min(Math.max(Math.floor(raw.limit), 1), MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;

  const issueContext = await getIssueContextForInvocation(context, deps);
  if (!issueContext.ok) {
    return issueContext;
  }

  const repositoryId = typeof raw.repositoryId === 'string' ? raw.repositoryId : undefined;
  const ref = typeof raw.ref === 'string' ? raw.ref : undefined;
  const snapshot = await tryFetchSnapshot(issueContext, deps, repositoryId, ref);

  const snapshotGraph = snapshot ? buildGraphFromSnapshot(snapshot) : null;
  const index = buildUnifiedContextIndex({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    graph: snapshotGraph?.graph,
    snapshotComplete: snapshotGraph?.snapshotComplete ?? false,
    truncationReasons: snapshotGraph?.truncationReasons ?? ['snapshot_unavailable'],
  });

  const hits = searchContextChunks(index, trimmedQuery, { limit });
  const results: ProjectSearchHit[] = hits.map((hit) => ({
    chunkId: hit.chunk.id,
    entityId: hit.chunk.entityId,
    source: hit.chunk.source,
    title: hit.chunk.title,
    snippet: truncateSnippet(hit.chunk.text),
    url: hit.entity?.url,
    score: hit.score,
    matchedTokens: hit.matchedTokens,
  }));

  const notes: string[] = [];
  if (!snapshot) {
    notes.push(
      'Repository snapshot unavailable; search covered Jira issue and linked Confluence docs only.'
    );
  } else if (snapshotGraph && !snapshotGraph.snapshotComplete) {
    notes.push('Repository snapshot is incomplete or truncated; code search results may be partial.');
  }

  return {
    ok: true,
    query: trimmedQuery,
    results,
    repositorySnapshotAvailable: snapshot !== null,
    notes,
  };
}
