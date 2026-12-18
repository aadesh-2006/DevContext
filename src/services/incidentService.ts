import type {
  AnalyzeIncidentRequest,
  AnalyzeIncidentResponse,
  SnapshotProvenance,
} from '../../shared/types';
import { generateIncidentTriageBrief } from '../intelligence/incidentIntelligence';
import { normalizeRepoPath } from '../knowledge/codeGraph';
import {
  getSampleRepositoryProvider,
  SAMPLE_REPOSITORY_ID,
  SAMPLE_REPOSITORY_REF,
  SAMPLE_SNAPSHOT_DISCLAIMER,
  type RepositorySnapshot,
  type RepositorySourceProvider,
} from '../knowledge/repository';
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
  useSampleRepository: boolean;
} | null {
  if (payload === undefined || payload === null) {
    return { suspectedFiles: [], useSampleRepository: false };
  }

  if (typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const raw = payload as Partial<AnalyzeIncidentRequest>;
  if (
    raw.useSampleRepository !== undefined &&
    typeof raw.useSampleRepository !== 'boolean'
  ) {
    return null;
  }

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

  return {
    suspectedFiles,
    repositoryId,
    ref,
    useSampleRepository: raw.useSampleRepository === true,
  };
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
  let snapshotSource: SnapshotProvenance = 'unavailable';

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
      snapshotSource = 'live_provider';
    } catch {
      snapshot = null;
      snapshotSource = 'unavailable';
      snapshotUnavailableReason =
        'Repository snapshot could not be retrieved from the configured provider.';
    }
  } else if (parsed.useSampleRepository && parsed.suspectedFiles.length > 0) {
    snapshot = await getSampleRepositoryProvider().fetchSnapshot({
      repositoryId: SAMPLE_REPOSITORY_ID,
      ref: SAMPLE_REPOSITORY_REF,
    });
    snapshotSource = 'sample_demo';
  }

  const brief = generateIncidentTriageBrief({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    suspectedFiles: parsed.suspectedFiles,
    snapshot,
    snapshotUnavailableReason,
    now: deps.now,
  });

  brief.snapshotSource = snapshotSource;
  if (snapshotSource === 'sample_demo') {
    brief.unavailableCapabilities = [
      SAMPLE_SNAPSHOT_DISCLAIMER,
      ...brief.unavailableCapabilities,
    ];
    brief.postIncidentDraft = `${brief.postIncidentDraft}\n\n- *Disclaimer: ${SAMPLE_SNAPSHOT_DISCLAIMER}*`;
  }

  return {
    ok: true,
    brief,
  };
}
