import { analyzeBlastRadius, normalizeRepoPath } from '../codeGraph';
import type { CodeDependencyGraph } from '../codeGraph/types';

export type StructuralRiskLevel = 'low' | 'medium' | 'high';

export const STRUCTURAL_RISK_THRESHOLDS = {
  highAffectedFiles: 10,
  mediumAffectedFiles: 3,
  mediumChangedFiles: 4,
} as const;

export interface ChangeSetImpactOptions {
  snapshotComplete?: boolean;
  truncationReasons?: string[];
}

export interface ChangeSetImpactResult {
  changedFiles: string[];
  missingFiles: string[];
  directDependents: string[];
  transitiveDependents: string[];
  affectedFiles: string[];
  hasCycle: boolean;
  riskLevel: StructuralRiskLevel;
  riskReasons: string[];
  snapshotComplete: boolean;
  truncationReasons: string[];
}

/**
 * Computes aggregated downstream blast radius and deterministic structural risk
 * for a set of changed files in a CodeDependencyGraph.
 *
 * Structural risk is a heuristic based on fan-out and cycle presence—not a
 * statistical probability of regression.
 */
export function analyzeChangeSetImpact(
  graph: CodeDependencyGraph,
  rawChangedFiles: string[],
  options: ChangeSetImpactOptions = {}
): ChangeSetImpactResult {
  const changedSet = new Set<string>();
  for (const rawPath of rawChangedFiles) {
    const normalized = normalizeRepoPath(rawPath);
    if (normalized) {
      changedSet.add(normalized);
    }
  }

  const changedFiles = Array.from(changedSet).sort();
  const missingFiles: string[] = [];
  const directSet = new Set<string>();
  const transitiveSet = new Set<string>();
  let hasCycle = false;

  for (const filePath of changedFiles) {
    const blast = analyzeBlastRadius(graph, filePath);
    if (!blast.exists) {
      missingFiles.push(filePath);
      continue;
    }

    if (blast.hasCycle) {
      hasCycle = true;
    }

    for (const dep of blast.directDependents) {
      if (!changedSet.has(dep)) {
        directSet.add(dep);
      }
    }

    for (const dep of blast.transitiveDependents) {
      if (!changedSet.has(dep)) {
        transitiveSet.add(dep);
      }
    }
  }

  const directDependents = Array.from(directSet).sort();
  const transitiveDependents = Array.from(transitiveSet).sort();
  const affectedFiles = transitiveDependents;

  const riskReasons: string[] = [];
  let riskLevel: StructuralRiskLevel = 'low';

  if (affectedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.highAffectedFiles || hasCycle) {
    riskLevel = 'high';
    if (affectedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.highAffectedFiles) {
      riskReasons.push(
        `Downstream blast radius affects ${affectedFiles.length} files (>= ${STRUCTURAL_RISK_THRESHOLDS.highAffectedFiles}).`
      );
    }
    if (hasCycle) {
      riskReasons.push('Reachable dependency cycle detected in affected subgraph.');
    }
  } else if (
    affectedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.mediumAffectedFiles ||
    changedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.mediumChangedFiles
  ) {
    riskLevel = 'medium';
    if (affectedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.mediumAffectedFiles) {
      riskReasons.push(
        `Downstream blast radius affects ${affectedFiles.length} files (>= ${STRUCTURAL_RISK_THRESHOLDS.mediumAffectedFiles}).`
      );
    }
    if (changedFiles.length >= STRUCTURAL_RISK_THRESHOLDS.mediumChangedFiles) {
      riskReasons.push(
        `Change set modifies ${changedFiles.length} files (>= ${STRUCTURAL_RISK_THRESHOLDS.mediumChangedFiles}).`
      );
    }
  } else {
    riskReasons.push(
      `Low structural fan-out (${affectedFiles.length} downstream affected files, ${changedFiles.length} changed files, no cycles).`
    );
  }

  const snapshotComplete = options.snapshotComplete ?? true;
  const truncationReasons = [...(options.truncationReasons ?? [])].sort();

  if (!snapshotComplete) {
    riskReasons.push('Analysis is based on an incomplete or truncated repository snapshot.');
  }

  return {
    changedFiles,
    missingFiles,
    directDependents,
    transitiveDependents,
    affectedFiles,
    hasCycle,
    riskLevel,
    riskReasons,
    snapshotComplete,
    truncationReasons,
  };
}
