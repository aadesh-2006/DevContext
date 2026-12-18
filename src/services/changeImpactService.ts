import type {
  AnalyzeChangeImpactRequest,
  AnalyzeChangeImpactResponse,
  SnapshotProvenance,
} from '../../shared/types';
import { generateChangeImpactBrief } from '../intelligence/changeImpact';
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

export interface ChangeImpactServiceDeps extends IssueContextServiceDeps {
  repositoryProvider?: RepositorySourceProvider;
}

function parseChangedFilesPayload(payload: unknown): {
  changedFiles: string[];
  repositoryId?: string;
  ref?: string;
  useSampleRepository: boolean;
} | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const raw = payload as Partial<AnalyzeChangeImpactRequest>;
  if (!Array.isArray(raw.changedFiles)) {
    return null;
  }

  if (
    raw.useSampleRepository !== undefined &&
    typeof raw.useSampleRepository !== 'boolean'
  ) {
    return null;
  }

  const normalizedFiles: string[] = [];
  const seen = new Set<string>();

  for (const item of raw.changedFiles) {
    if (typeof item !== 'string') {
      return null;
    }
    const normalized = normalizeRepoPath(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      normalizedFiles.push(normalized);
    }
  }

  if (normalizedFiles.length === 0) {
    return null;
  }

  const repositoryId =
    typeof raw.repositoryId === 'string' && raw.repositoryId.trim()
      ? raw.repositoryId.trim()
      : undefined;
  const ref =
    typeof raw.ref === 'string' && raw.ref.trim() ? raw.ref.trim() : undefined;

  return {
    changedFiles: normalizedFiles,
    repositoryId,
    ref,
    useSampleRepository: raw.useSampleRepository === true,
  };
}

/**
 * Orchestrates Change Impact Brief generation for the active Forge Jira issue context.
 * Derives issue identity exclusively from trusted Forge invocation context.
 */
export async function analyzeChangeImpactForInvocation(
  context: unknown,
  payload: unknown,
  deps: ChangeImpactServiceDeps = {}
): Promise<AnalyzeChangeImpactResponse> {
  const parsedPayload = parseChangedFilesPayload(payload);
  if (!parsedPayload) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Provide at least one valid changed file path.',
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

  if (deps.repositoryProvider) {
    const firstBitbucketRepo = issueContext.issue.references.find(
      (r) => r.kind === 'bitbucket_repo' || r.kind === 'bitbucket_pr'
    );
    const derivedRepoId = firstBitbucketRepo
      ? firstBitbucketRepo.identifier.split('#')[0]
      : issueContext.issue.project?.key ?? issueContext.issue.key;

    try {
      snapshot = await deps.repositoryProvider.fetchSnapshot({
        repositoryId: parsedPayload.repositoryId ?? derivedRepoId,
        ref: parsedPayload.ref ?? 'main',
      });
      snapshotSource = 'live_provider';
    } catch {
      snapshot = null;
      snapshotSource = 'unavailable';
      snapshotUnavailableReason =
        'Repository snapshot could not be retrieved from the configured provider.';
    }
  } else if (parsedPayload.useSampleRepository) {
    snapshot = await getSampleRepositoryProvider().fetchSnapshot({
      repositoryId: SAMPLE_REPOSITORY_ID,
      ref: SAMPLE_REPOSITORY_REF,
    });
    snapshotSource = 'sample_demo';
  }

  const brief = generateChangeImpactBrief({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    changedFiles: parsedPayload.changedFiles,
    snapshot,
    snapshotUnavailableReason,
    now: deps.now,
  });

  brief.snapshotSource = snapshotSource;
  if (snapshotSource === 'sample_demo') {
    brief.insufficientEvidence.notes = [
      SAMPLE_SNAPSHOT_DISCLAIMER,
      ...brief.insufficientEvidence.notes,
    ];
  }

  return {
    ok: true,
    brief,
  };
}
