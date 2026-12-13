import type {
  IncidentDocMatch,
  IncidentNeighborhoodImpact,
  IncidentTimelineEvent,
  IncidentTriageBrief,
  NormalizedJiraIssue,
} from '../../../shared/types';
import { normalizeRepoPath } from '../../knowledge/codeGraph';
import { buildUnifiedContextIndex } from '../../knowledge/contextIndex';
import { analyzeChangeSetImpact } from '../../knowledge/impact';
import { buildGraphFromSnapshot } from '../../knowledge/repository';
import type { GenerateIncidentTriageInput } from './types';

const DONE_STATUS_NAMES = new Set(['done', 'closed', 'resolved']);

const OPERATIONAL_DOC_CUES: Array<{ cue: string; regex: RegExp }> = [
  { cue: 'runbook', regex: /\brunbooks?\b/i },
  { cue: 'playbook', regex: /\bplaybooks?\b/i },
  { cue: 'postmortem', regex: /\bpost-?mortems?\b/i },
  { cue: 'rollback', regex: /\brollbacks?\b/i },
  { cue: 'mitigation', regex: /\bmitigations?\b/i },
];

const CONFLUENCE_ONLY_CUES: Array<{ cue: string; regex: RegExp }> = [
  { cue: 'incident', regex: /\bincidents?\b/i },
];

const INCIDENT_TEXT_RE = /\b(incident|outage|sev-?[0-4]|p[01]|production down|rollback|hotfix)\b/i;

function isDoneStatus(statusName: string | undefined, category?: string): boolean {
  if (category && category.toLowerCase() === 'done') {
    return true;
  }
  return statusName ? DONE_STATUS_NAMES.has(statusName.trim().toLowerCase()) : false;
}

function classifyIncident(issue: NormalizedJiraIssue): IncidentTriageBrief['classification'] {
  const typeName = issue.issueType.name.trim();
  if (/incident|outage/i.test(typeName)) {
    return {
      kind: 'verified_incident_type',
      isIncidentLike: true,
      reasons: [`Jira issue type is "${typeName}".`],
      note: 'Classified from Jira issue type; JSM-specific incident APIs are not used.',
    };
  }

  const reasons: string[] = [];
  const combinedText = `${issue.summary}\n${issue.description ?? ''}`;
  const textMatch = combinedText.match(INCIDENT_TEXT_RE);
  if (textMatch) {
    reasons.push(`Issue text contains incident keyword "${textMatch[0]}".`);
  }
  if (issue.priority?.name && /^(highest|critical|blocker|p0|p1)$/i.test(issue.priority.name)) {
    reasons.push(`Issue priority is "${issue.priority.name}".`);
  }

  if (reasons.length > 0) {
    return {
      kind: 'heuristic_incident_match',
      isIncidentLike: true,
      reasons,
      note: 'Heuristic classification based on text/priority cues, not a verified JSM Incident type.',
    };
  }

  return {
    kind: 'non_incident',
    isIncidentLike: false,
    reasons: [`Issue type "${typeName}" and content show no explicit incident indicators.`],
    note: 'Triage brief generated on demand; issue is not classified as an incident.',
  };
}

function buildTimeline(issue: NormalizedJiraIssue): IncidentTimelineEvent[] {
  const events: IncidentTimelineEvent[] = [];
  const seenIds = new Set<string>();

  for (const tr of issue.statusTransitions) {
    if (!tr.changedAt || Number.isNaN(Date.parse(tr.changedAt))) {
      continue;
    }
    const id = `tr:${tr.id}`;
    if (seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    events.push({
      id,
      kind: 'status_transition',
      timestamp: tr.changedAt,
      summary: `Status: ${tr.fromStatus ?? 'Created'} -> ${tr.toStatus}`,
      authorDisplayName: tr.authorDisplayName ?? null,
    });
  }

  for (const comment of issue.comments) {
    if (!comment.createdAt || Number.isNaN(Date.parse(comment.createdAt))) {
      continue;
    }
    const id = `comment:${comment.id}`;
    if (seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    const preview = comment.bodyText.replace(/\s+/g, ' ').trim().slice(0, 140);
    events.push({
      id,
      kind: 'comment',
      timestamp: comment.createdAt,
      summary: `Comment: ${preview}${comment.bodyText.length > 140 ? '…' : ''}`,
      authorDisplayName: comment.authorDisplayName,
    });
  }

  events.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id.localeCompare(b.id));
  return events;
}

function normalizeSuspectedFiles(rawFiles: string[] | undefined): string[] {
  const unique = new Set<string>();
  for (const raw of rawFiles ?? []) {
    const normalized = normalizeRepoPath(raw);
    if (normalized) {
      unique.add(normalized);
    }
  }
  return Array.from(unique).sort();
}

/**
 * Purely synthesizes a deterministic IncidentTriageBrief from Jira, Confluence,
 * and optional RepositorySnapshot + suspected files. Never fabricates root causes.
 */
export function generateIncidentTriageBrief(
  input: GenerateIncidentTriageInput
): IncidentTriageBrief {
  const { issue, confluencePages, snapshot } = input;
  const generatedAt = (input.now ? input.now() : new Date()).toISOString();
  const suspectedFiles = normalizeSuspectedFiles(input.suspectedFiles);

  const classification = classifyIncident(issue);
  const timeline = buildTimeline(issue);

  const index = buildUnifiedContextIndex({ issue, confluencePages });
  const runbookMatches: IncidentDocMatch[] = [];

  for (const chunk of index.chunks) {
    if (
      chunk.source !== 'jira_issue' &&
      chunk.source !== 'jira_comment' &&
      chunk.source !== 'confluence_page'
    ) {
      continue;
    }
    const cuesForSource =
      chunk.source === 'confluence_page'
        ? [...OPERATIONAL_DOC_CUES, ...CONFLUENCE_ONLY_CUES]
        : OPERATIONAL_DOC_CUES;
    const matchedCues = cuesForSource.filter((c) => c.regex.test(chunk.text)).map((c) => c.cue);
    if (matchedCues.length === 0) {
      continue;
    }
    const entity = index.entities[chunk.entityId];
    runbookMatches.push({
      entityId: chunk.entityId,
      source: chunk.source,
      title: chunk.title,
      matchedCues,
      reason: `Matched incident documentation cues: ${matchedCues.join(', ')}.`,
      url: entity?.url,
    });
  }

  let neighborhoodImpact: IncidentNeighborhoodImpact;
  if (snapshot && suspectedFiles.length > 0) {
    const snapshotResult = buildGraphFromSnapshot(snapshot);
    const impact = analyzeChangeSetImpact(snapshotResult.graph, suspectedFiles, {
      snapshotComplete: snapshotResult.snapshotComplete,
      truncationReasons: snapshotResult.truncationReasons,
    });
    neighborhoodImpact = {
      available: true,
      suspectedFiles: impact.changedFiles,
      directDependents: impact.directDependents,
      transitiveDependents: impact.transitiveDependents,
      affectedFiles: impact.affectedFiles,
      missingFiles: impact.missingFiles,
      hasCycle: impact.hasCycle,
      snapshotComplete: impact.snapshotComplete,
      truncationReasons: impact.truncationReasons,
    };
  } else {
    neighborhoodImpact = {
      available: false,
      suspectedFiles,
      directDependents: [],
      transitiveDependents: [],
      affectedFiles: [],
      missingFiles: suspectedFiles,
      hasCycle: false,
      snapshotComplete: false,
      truncationReasons: snapshot ? [] : ['snapshot_unavailable'],
    };
  }

  const openBlockers = issue.issueLinks
    .filter(
      (link) =>
        link.direction === 'inward' &&
        link.relationshipLabel.toLowerCase().includes('block') &&
        !isDoneStatus(link.linkedIssue.status)
    )
    .map((b) => `${b.linkedIssue.key} (${b.linkedIssue.status ?? 'Unknown'})`);

  const incompleteSubtasks = issue.subtasks
    .filter((s) => !isDoneStatus(s.status))
    .map((s) => `${s.key} (${s.status ?? 'Unknown'})`);

  const unavailableCapabilities: string[] = [
    'Deployment history and Bitbucket commit correlation are unavailable (no Bitbucket provider connected).',
    'JSM alert/on-call timelines are not integrated; timeline uses Jira issue changelog and comments only.',
  ];
  if (!snapshot) {
    unavailableCapabilities.push(
      input.snapshotUnavailableReason ||
        'Repository snapshot unavailable; code dependency neighborhood could not be analyzed.'
    );
  }
  if (issue.changelogCompleteness !== 'COMPLETE') {
    unavailableCapabilities.push(`Jira changelog is ${issue.changelogCompleteness}.`);
  }
  if (issue.commentsCompleteness !== 'COMPLETE') {
    unavailableCapabilities.push(`Jira comments are ${issue.commentsCompleteness}.`);
  }

  const timelineCaveats: string[] = [];
  if (issue.changelogCompleteness === 'UNAVAILABLE') {
    timelineCaveats.push('- *Note: Jira changelog is unavailable; status transitions may be missing.*');
  } else if (issue.changelogCompleteness === 'INCOMPLETE') {
    timelineCaveats.push(
      '- *Note: Jira changelog is incomplete (bounded/truncated); earlier status transitions may be missing.*'
    );
  }
  if (issue.commentsCompleteness === 'UNAVAILABLE') {
    timelineCaveats.push('- *Note: Jira comments are unavailable; responder notes may be missing.*');
  } else if (issue.commentsCompleteness === 'INCOMPLETE') {
    timelineCaveats.push(
      '- *Note: Jira comments are incomplete (bounded/truncated); older comments may be missing.*'
    );
  }

  const draftLines: string[] = [
    `# Incident Triage Summary: ${issue.key}`,
    `- **Summary:** ${issue.summary || 'Unknown'}`,
    `- **Status:** ${issue.status.name} | **Priority:** ${issue.priority?.name ?? 'Unknown'}`,
    `- **Classification:** ${classification.kind} (${classification.note})`,
    '',
    '## Timeline',
    ...(timeline.length > 0
      ? timeline.map(
          (ev) =>
            `- \`${ev.timestamp}\` — ${ev.summary}${ev.authorDisplayName ? ` (${ev.authorDisplayName})` : ''}`
        )
      : ['- *No status transitions or comments available.*']),
    ...timelineCaveats,
    '',
    '## Relevant Runbooks & Postmortem Docs',
    ...(runbookMatches.length > 0
      ? runbookMatches.map(
          (doc) => `- ${doc.title} (${doc.source}) — cues: ${doc.matchedCues.join(', ')}`
        )
      : ['- *No matching runbook or postmortem references found.*']),
    '',
    '## Suspected Files & Dependency Neighborhood',
    ...(neighborhoodImpact.available
      ? [
          `- **Suspected Files:** ${neighborhoodImpact.suspectedFiles.join(', ')}`,
          `- **Affected Downstream Modules:** ${
            neighborhoodImpact.affectedFiles.length > 0
              ? neighborhoodImpact.affectedFiles.join(', ')
              : 'None detected in snapshot'
          }`,
          '- *Note: Dependency neighborhood shows structural coupling only, not confirmed root cause.*',
        ]
      : [
          `- **Suspected Files:** ${suspectedFiles.length > 0 ? suspectedFiles.join(', ') : 'None provided'}`,
          '- *Repository snapshot unavailable; dependency neighborhood unknown.*',
        ]),
    '',
    '## Open Blockers & Follow-Up Items',
    `- **Open Blockers:** ${openBlockers.length > 0 ? openBlockers.join(', ') : 'None detected'}`,
    `- **Incomplete Subtasks:** ${incompleteSubtasks.length > 0 ? incompleteSubtasks.join(', ') : 'None'}`,
    '- **Next Steps (Draft):** Verify mitigation status, confirm root cause manually, and schedule post-incident review.',
  ];

  return {
    issueKey: issue.key,
    generatedAt,
    classification,
    timeline,
    runbookMatches,
    neighborhoodImpact,
    openBlockers,
    incompleteSubtasks,
    postIncidentDraft: draftLines.join('\n'),
    evidenceCompleteness: {
      changelog: issue.changelogCompleteness,
      comments: issue.commentsCompleteness,
      confluenceDocsAccessible: confluencePages.filter((p) => p.ok).length,
      confluenceDocsFailed: index.failedConfluencePages.length,
      repositorySnapshotAvailable: Boolean(snapshot),
    },
    unavailableCapabilities,
  };
}
