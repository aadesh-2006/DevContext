import type { ChangeImpactBrief, PossibleDocMatch } from '../../../shared/types';
import { normalizeRepoPath } from '../../knowledge/codeGraph';
import { buildUnifiedContextIndex, correlateChangesWithDocs } from '../../knowledge/contextIndex';
import { analyzeChangeSetImpact } from '../../knowledge/impact';
import { buildGraphFromSnapshot } from '../../knowledge/repository';
import type { GenerateChangeImpactBriefInput } from './types';

function normalizeChangedFiles(rawFiles: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of rawFiles) {
    const normalized = normalizeRepoPath(raw);
    if (normalized) {
      unique.add(normalized);
    }
  }
  return Array.from(unique).sort();
}

/**
 * Purely synthesizes a deterministic ChangeImpactBrief combining Jira + Confluence
 * organizational context with RepositorySnapshot + CodeDependencyGraph + UnifiedContextIndex.
 *
 * Strictly separates confirmed structural impact, possible lexical doc matches, and
 * insufficient-evidence conditions—never fabricating graph nodes or dependencies.
 */
export function generateChangeImpactBrief(
  input: GenerateChangeImpactBriefInput
): ChangeImpactBrief {
  const { issue, confluencePages, snapshot } = input;
  const changedFiles = normalizeChangedFiles(input.changedFiles);
  const generatedAt = (input.now ? input.now() : new Date()).toISOString();

  const bitbucketReferences = issue.references
    .filter(
      (ref): ref is typeof ref & { kind: 'bitbucket_pr' | 'bitbucket_repo' } =>
        ref.kind === 'bitbucket_pr' || ref.kind === 'bitbucket_repo'
    )
    .map((ref) => ({
      kind: ref.kind,
      identifier: ref.identifier,
      title: ref.title,
      url: ref.url,
    }));

  const linkedContext: ChangeImpactBrief['linkedContext'] = {
    issueSummary: issue.summary,
    relatedIssuesCount: issue.issueLinks.length + (issue.parent ? 1 : 0),
    subtasksCount: issue.subtasks.length,
    confluenceDocsCount: confluencePages.filter((p) => p.ok).length,
    bitbucketReferences,
  };

  if (!snapshot) {
    const baseIndex = buildUnifiedContextIndex({
      issue,
      confluencePages,
      snapshotComplete: false,
      truncationReasons: ['snapshot_unavailable'],
    });

    const notes = [
      input.snapshotUnavailableReason ||
        'No repository snapshot is connected; structural code-dependency impact cannot be computed.',
    ];

    return {
      issueKey: issue.key,
      generatedAt,
      changedFiles,
      confirmedImpact: {
        available: false,
        directDependents: [],
        transitiveDependents: [],
        affectedFiles: [],
        hasCycle: false,
        riskLevel: null,
        riskReasons: [],
      },
      possibleDocMatches: [],
      insufficientEvidence: {
        snapshotAvailable: false,
        snapshotComplete: false,
        truncationReasons: ['snapshot_unavailable'],
        missingChangedFiles: changedFiles,
        insufficientEvidenceFiles: changedFiles,
        unmatchedFiles: [],
        failedConfluencePages: baseIndex.failedConfluencePages,
        notes,
      },
      linkedContext,
    };
  }

  const snapshotResult = buildGraphFromSnapshot(snapshot);
  const impactResult = analyzeChangeSetImpact(snapshotResult.graph, changedFiles, {
    snapshotComplete: snapshotResult.snapshotComplete,
    truncationReasons: snapshotResult.truncationReasons,
  });

  const index = buildUnifiedContextIndex({
    issue,
    confluencePages,
    graph: snapshotResult.graph,
    impactResult,
    snapshotComplete: snapshotResult.snapshotComplete,
    truncationReasons: snapshotResult.truncationReasons,
  });

  const correlation = correlateChangesWithDocs(index);

  const possibleDocMatches: PossibleDocMatch[] = [];
  const insufficientEvidenceFiles: string[] = [];
  const unmatchedFiles: string[] = [];

  for (const item of correlation.correlations) {
    if (item.status === 'matched') {
      possibleDocMatches.push({
        filePath: item.filePath,
        role: item.role,
        matchedTokens: item.matchedTokens,
        matchedEntities: item.matchedEntityIds.map((id) => {
          const entity = index.entities[id];
          return {
            id,
            kind: entity?.kind ?? 'unknown',
            title: entity?.title ?? id,
            url: entity?.url,
          };
        }),
      });
    } else if (item.status === 'insufficient_evidence') {
      insufficientEvidenceFiles.push(item.filePath);
    } else {
      unmatchedFiles.push(item.filePath);
    }
  }

  return {
    issueKey: issue.key,
    generatedAt,
    changedFiles: impactResult.changedFiles,
    confirmedImpact: {
      available: true,
      directDependents: impactResult.directDependents,
      transitiveDependents: impactResult.transitiveDependents,
      affectedFiles: impactResult.affectedFiles,
      hasCycle: impactResult.hasCycle,
      riskLevel: impactResult.riskLevel,
      riskReasons: impactResult.riskReasons,
    },
    possibleDocMatches,
    insufficientEvidence: {
      snapshotAvailable: true,
      snapshotComplete: index.snapshotComplete,
      truncationReasons: index.truncationReasons,
      missingChangedFiles: impactResult.missingFiles,
      insufficientEvidenceFiles,
      unmatchedFiles,
      failedConfluencePages: index.failedConfluencePages,
      notes: correlation.notes,
    },
    linkedContext,
  };
}
