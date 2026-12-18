import type {
  InvestigationSignal,
  InvestigationStatus,
  ProjectInvestigationBrief,
} from '../../../shared/types';
import type { GenerateProjectInvestigationInput } from './types';

const DONE_STATUS_NAMES = new Set(['done', 'closed', 'resolved']);

function isDoneStatus(statusName: string | undefined, category?: string): boolean {
  if (category && category.toLowerCase() === 'done') {
    return true;
  }
  if (!statusName) {
    return false;
  }
  return DONE_STATUS_NAMES.has(statusName.trim().toLowerCase());
}

/**
 * Purely synthesizes a deterministic ProjectInvestigationBrief from normalized Jira
 * issue context, bounded status changelog, and Confluence page results.
 * Never fabricates Bitbucket PR metrics or repository findings.
 */
export function generateProjectInvestigationBrief(
  input: GenerateProjectInvestigationInput
): ProjectInvestigationBrief {
  const { issue, confluencePages } = input;
  const nowDate = input.now ? input.now() : new Date();
  const generatedAt = nowDate.toISOString();
  const signals: InvestigationSignal[] = [];

  const issueIsDone = isDoneStatus(issue.status.name, issue.status.category);

  // 1. Active unresolved blockers (respecting inward direction: "is blocked by")
  const activeBlockers = issue.issueLinks.filter((link) => {
    if (link.direction !== 'inward') {
      return false;
    }
    const label = link.relationshipLabel.toLowerCase();
    if (!label.includes('block')) {
      return false;
    }
    return !isDoneStatus(link.linkedIssue.status);
  });

  if (activeBlockers.length > 0) {
    signals.push({
      kind: 'active_blocker',
      severity: 'high',
      title: `${activeBlockers.length} unresolved blocker${activeBlockers.length > 1 ? 's' : ''}`,
      detail: `Issue is blocked by ${activeBlockers
        .map((b) => `${b.linkedIssue.key} (${b.linkedIssue.status ?? 'Unknown'})`)
        .join(', ')}.`,
      evidence: activeBlockers.map((b) => b.linkedIssue.key),
      metadata: { count: activeBlockers.length },
    });
  }

  // 2. Incomplete subtasks
  const incompleteSubtasks = issue.subtasks.filter((sub) => !isDoneStatus(sub.status));
  if (incompleteSubtasks.length > 0) {
    signals.push({
      kind: 'incomplete_subtasks',
      severity: 'medium',
      title: `${incompleteSubtasks.length} incomplete subtask${incompleteSubtasks.length > 1 ? 's' : ''}`,
      detail: `Open subtasks: ${incompleteSubtasks
        .map((s) => `${s.key} (${s.status ?? 'Unknown'})`)
        .join(', ')}.`,
      evidence: incompleteSubtasks.map((s) => s.key),
      metadata: { count: incompleteSubtasks.length, total: issue.subtasks.length },
    });
  }

  // 3. Status rework cycles (re-entering a previously visited status)
  const timeline = [...issue.statusTransitions].sort(
    (a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt)
  );
  const visitedStatuses = new Set<string>();
  const reworkedStatuses = new Set<string>();

  for (const tr of timeline) {
    const fromLower = tr.fromStatus ? tr.fromStatus.trim().toLowerCase() : null;
    const targetLower = tr.toStatus.trim().toLowerCase();
    if (!targetLower || (fromLower && fromLower === targetLower)) {
      continue;
    }
    if (fromLower) {
      visitedStatuses.add(fromLower);
    }
    if (visitedStatuses.has(targetLower)) {
      reworkedStatuses.add(tr.toStatus);
    }
    visitedStatuses.add(targetLower);
  }

  if (reworkedStatuses.size > 0) {
    const reworkList = Array.from(reworkedStatuses);
    signals.push({
      kind: 'status_rework',
      severity: 'medium',
      title: 'Status rework cycle detected',
      detail: `Issue transitioned back into previously visited status(es): ${reworkList.join(', ')}.`,
      evidence: reworkList,
      metadata: { reworkStatusCount: reworkList.length },
    });
  }

  // 4. Stalled in current status (only when caller provides an explicit threshold)
  if (
    !issueIsDone &&
    typeof input.stalledThresholdHours === 'number' &&
    input.stalledThresholdHours > 0
  ) {
    const latestTransitionAt =
      timeline.length > 0 ? timeline[timeline.length - 1].changedAt : null;
    const referenceTimestamp =
      latestTransitionAt ?? (issue.changelogCompleteness === 'COMPLETE' ? issue.createdAt : null);

    if (referenceTimestamp) {
      const refMs = Date.parse(referenceTimestamp);
      if (!Number.isNaN(refMs)) {
        const elapsedHours = Number(
          Math.max((nowDate.getTime() - refMs) / (1000 * 60 * 60), 0).toFixed(1)
        );
        if (elapsedHours >= input.stalledThresholdHours) {
          signals.push({
            kind: 'stalled_in_status',
            severity: 'medium',
            title: `In "${issue.status.name}" for ${elapsedHours}h`,
            detail: `Elapsed ${elapsedHours}h in "${issue.status.name}" exceeds configured threshold of ${input.stalledThresholdHours}h.`,
            evidence: [referenceTimestamp],
            metadata: {
              elapsedHours,
              thresholdHours: input.stalledThresholdHours,
              status: issue.status.name,
            },
          });
        }
      }
    }
  }

  // 5. Unassigned active work
  if (!issueIsDone && issue.assignee === null) {
    signals.push({
      kind: 'unassigned_active_work',
      severity: 'low',
      title: 'Unassigned active issue',
      detail: `Issue is in "${issue.status.name}" with no assignee.`,
      evidence: [issue.key],
    });
  }

  // 6. Inaccessible linked documentation
  const failedDocs = confluencePages.filter((p) => !p.ok);
  if (failedDocs.length > 0) {
    signals.push({
      kind: 'inaccessible_docs',
      severity: 'low',
      title: `${failedDocs.length} linked Confluence page${failedDocs.length > 1 ? 's' : ''} inaccessible`,
      detail: `Could not retrieve Confluence page(s): ${failedDocs
        .map((d) => `${d.pageId} (${d.error.code})`)
        .join(', ')}.`,
      evidence: failedDocs.map((d) => d.pageId),
      metadata: { count: failedDocs.length },
    });
  }

  let investigationStatus: InvestigationStatus = 'healthy';
  let statusReason = 'No blocker or attention signals detected in the available evidence.';

  if (signals.some((s) => s.kind === 'active_blocker')) {
    investigationStatus = 'blocked';
    statusReason = 'One or more unresolved blocking issues are linked to this issue.';
  } else if (signals.length > 0) {
    investigationStatus = 'attention_needed';
    statusReason = `${signals.length} attention signal${signals.length > 1 ? 's' : ''} detected in issue workflow or documentation.`;
  } else if (issue.changelogCompleteness !== 'COMPLETE') {
    statusReason = `No signals detected in available evidence, but Jira changelog is ${issue.changelogCompleteness}.`;
  }

  const unavailableCapabilities: string[] = [
    'Bitbucket PR review and cycle-time metrics are unavailable (no Bitbucket provider connected).',
  ];
  if (issue.changelogCompleteness === 'INCOMPLETE') {
    unavailableCapabilities.push(
      'Jira changelog exceeded 50 histories; older status transitions are omitted.'
    );
  } else if (issue.changelogCompleteness === 'UNAVAILABLE') {
    unavailableCapabilities.push(
      'Jira status changelog could not be retrieved; transition timeline and rework signals are unavailable.'
    );
  }

  return {
    issueKey: issue.key,
    generatedAt,
    investigationStatus,
    statusReason,
    signals,
    timeline,
    evidenceCompleteness: {
      changelog: issue.changelogCompleteness,
      confluenceDocsAccessible: confluencePages.filter((p) => p.ok).length,
      confluenceDocsFailed: failedDocs.length,
      repositorySnapshotAvailable: Boolean(input.repositorySnapshotAvailable),
    },
    unavailableCapabilities,
  };
}
