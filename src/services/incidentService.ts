import type {
  AnalyzeIncidentRequest,
  AnalyzeIncidentResponse,
} from '../../shared/types';
import { generateIncidentTriageBrief } from '../intelligence/incidentIntelligence';
import { normalizeRepoPath } from '../knowledge/codeGraph';
import type { RepositorySnapshot, RepositorySourceProvider } from '../knowledge/repository';
import {
  getIssueContextForInvocation,
  IssueContextServiceDeps,
} from './issueContextService';

const MAX_SUSPECTED_FILES = 25;
const MAX_FILE_PATH_LENGTH = 512;
const MAX_REPO_PARAM_LENGTH = 256;

export interface IncidentServiceDeps extends IssueContextServiceDeps {
  repositoryProvider?: RepositorySourceProvider;
}

function hasUnsafePathSegments(rawPath: string): boolean {
  if (rawPath.includes('\0')) {
    return true;
  }
  return rawPath.split(/[/\\]/).some((segment) => segment.trim() === '..');
}

function parseIncidentPayload(payload: unknown): {
  suspectedFiles: string[];
  repositoryId?: string;
  ref?: string;
} | null {
  if (payload === undefined || payload === null) {
    return { suspectedFiles: [] };
  }

  if (typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const raw = payload as Partial<AnalyzeIncidentRequest>;
  const suspectedFiles: string[] = [];

  if (raw.suspectedFiles !== undefined) {
    if (!Array.isArray(raw.suspectedFiles) || raw.suspectedFiles.length > MAX_SUSPECTED_FILES) {
      return null;
    }
    const seen = new Set<string>();
    for (const item of raw.suspectedFiles) {
      if (
        typeof item !== 'string' ||
        item.length > MAX_FILE_PATH_LENGTH ||
        hasUnsafePathSegments(item)
      ) {
        return null;
      }
      const normalized = normalizeRepoPath(item);
      if (!normalized) {
        return null;
      }
      if (!seen.has(normalized)) {
        seen.add(normalized);
        suspectedFiles.push(normalized);
      }
    }
  }

  if (raw.repositoryId !== undefined) {
    if (
      typeof raw.repositoryId !== 'string' ||
      raw.repositoryId.includes('\0') ||
      raw.repositoryId.trim().length > MAX_REPO_PARAM_LENGTH
    ) {
      return null;
    }
  }
  if (raw.ref !== undefined) {
    if (
      typeof raw.ref !== 'string' ||
      raw.ref.includes('\0') ||
      raw.ref.trim().length > MAX_REPO_PARAM_LENGTH
    ) {
      return null;
    }
  }

  const repositoryId =
    typeof raw.repositoryId === 'string' && raw.repositoryId.trim()
      ? raw.repositoryId.trim()
      : undefined;
  const ref =
    typeof raw.ref === 'string' && raw.ref.trim() ? raw.ref.trim() : undefined;

  return { suspectedFiles, repositoryId, ref };
}

/**
 * Orchestrates deterministic Incident Triage Brief generation for the active Forge Jira issue.
 * Derives issue identity exclusively from trusted Forge invocation context.
 */
export async function analyzeIncidentForInvocation(
  context: unknown,
  payload: unknown,
  deps: IncidentServiceDeps = {}
): Promise<AnalyzeIncidentResponse> {
  const parsed = parseIncidentPayload(payload);
  if (!parsed) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: `Invalid incident input: suspectedFiles must be up to ${MAX_SUSPECTED_FILES} valid relative paths (max ${MAX_FILE_PATH_LENGTH} chars, no ".."), and repositoryId/ref must be strings up to ${MAX_REPO_PARAM_LENGTH} chars.`,
      },
    };
  }

  const issueContext = await getIssueContextForInvocation(context, deps);
  if (!issueContext.ok) {
    return issueContext;
  }

  let snapshot: RepositorySnapshot | null = null;
  let snapshotUnavailableReason: string | undefined;

  if (deps.repositoryProvider && parsed.suspectedFiles.length > 0) {
    const firstBitbucketRef = issueContext.issue.references.find(
      (r) => r.kind === 'bitbucket_repo' || r.kind === 'bitbucket_pr'
    );
    const derivedRepoId = firstBitbucketRef
      ? firstBitbucketRef.identifier.split('#')[0]
      : issueContext.issue.project?.key ?? issueContext.issue.key;

    try {
      snapshot = await deps.repositoryProvider.fetchSnapshot({
        repositoryId: parsed.repositoryId ?? derivedRepoId,
        ref: parsed.ref ?? 'main',
      });
    } catch {
      snapshot = null;
      snapshotUnavailableReason =
        'Repository snapshot could not be retrieved from the configured provider.';
    }
  }

  const brief = generateIncidentTriageBrief({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    suspectedFiles: parsed.suspectedFiles,
    snapshot,
    snapshotUnavailableReason,
    now: deps.now,
  });

  return {
    ok: true,
    brief,
  };
}
