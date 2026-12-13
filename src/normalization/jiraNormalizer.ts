import type {
  JiraIssueLinkSummary,
  JiraParentIssueSummary,
  JiraProjectSummary,
  JiraSubtaskSummary,
  JiraUserSummary,
  NormalizedJiraIssue,
} from '../../shared/types';
import type {
  RawJiraIssue,
  RawJiraIssueLink,
  RawJiraProject,
  RawJiraRemoteLink,
  RawJiraSubtask,
  RawJiraUser,
} from '../integrations/jira/jiraClient';
import { extractAdfText } from './adfExtractor';
import { extractCrossSystemReferences } from './referenceExtractor';

export { extractAdfText };

function normalizeUser(user: RawJiraUser | null | undefined): JiraUserSummary | null {
  if (!user || !user.displayName) {
    return null;
  }
  return {
    accountId: user.accountId ?? '',
    displayName: user.displayName,
  };
}

function normalizeProject(project: RawJiraProject | null | undefined): JiraProjectSummary | null {
  if (!project || !project.key || !project.name) {
    return null;
  }
  return {
    id: project.id ?? '',
    key: project.key,
    name: project.name,
  };
}

function normalizeParent(raw: RawJiraIssue): JiraParentIssueSummary | null {
  const parent = raw.fields?.parent;
  if (!parent || !parent.key) {
    return null;
  }
  return {
    id: parent.id ?? '',
    key: parent.key,
    summary: parent.fields?.summary ?? '',
    status: parent.fields?.status?.name,
  };
}

function normalizeSubtasks(subtasks: RawJiraSubtask[] | null | undefined): JiraSubtaskSummary[] {
  if (!Array.isArray(subtasks)) {
    return [];
  }
  const normalized: JiraSubtaskSummary[] = [];
  for (const sub of subtasks) {
    if (!sub || !sub.key) {
      continue;
    }
    normalized.push({
      id: sub.id ?? '',
      key: sub.key,
      summary: sub.fields?.summary ?? '',
      status: sub.fields?.status?.name,
    });
  }
  return normalized;
}

function normalizeIssueLinks(links: RawJiraIssueLink[] | null | undefined): JiraIssueLinkSummary[] {
  if (!Array.isArray(links)) {
    return [];
  }
  const normalized: JiraIssueLinkSummary[] = [];
  for (const link of links) {
    if (!link) {
      continue;
    }
    if (link.outwardIssue?.key) {
      normalized.push({
        id: link.id ?? '',
        type: link.type?.name ?? 'Relates',
        direction: 'outward',
        relationshipLabel: link.type?.outward ?? 'relates to',
        linkedIssue: {
          id: link.outwardIssue.id ?? '',
          key: link.outwardIssue.key,
          summary: link.outwardIssue.fields?.summary ?? '',
          status: link.outwardIssue.fields?.status?.name,
        },
      });
    } else if (link.inwardIssue?.key) {
      normalized.push({
        id: link.id ?? '',
        type: link.type?.name ?? 'Relates',
        direction: 'inward',
        relationshipLabel: link.type?.inward ?? 'is related to',
        linkedIssue: {
          id: link.inwardIssue.id ?? '',
          key: link.inwardIssue.key,
          summary: link.inwardIssue.fields?.summary ?? '',
          status: link.inwardIssue.fields?.status?.name,
        },
      });
    }
  }
  return normalized;
}

/**
 * Pure transformation from raw Jira REST v3 issue JSON into DevContext's canonical model.
 */
export function normalizeJiraIssue(
  raw: RawJiraIssue,
  remoteLinks: RawJiraRemoteLink[] = []
): NormalizedJiraIssue {
  const fields = raw.fields ?? {};
  const description = extractAdfText(fields.description);
  const key = raw.key ?? '';

  return {
    id: raw.id ?? '',
    key,
    summary: fields.summary ?? '',
    description,
    status: {
      name: fields.status?.name ?? 'Unknown',
      category: fields.status?.statusCategory?.name,
    },
    issueType: {
      name: fields.issuetype?.name ?? 'Unknown',
    },
    priority: fields.priority?.name ? { name: fields.priority.name } : null,
    assignee: normalizeUser(fields.assignee),
    reporter: normalizeUser(fields.reporter),
    project: normalizeProject(fields.project),
    parent: normalizeParent(raw),
    subtasks: normalizeSubtasks(fields.subtasks),
    issueLinks: normalizeIssueLinks(fields.issuelinks),
    references: extractCrossSystemReferences({
      selfIssueKey: key,
      descriptionText: description,
      remoteLinks,
    }),
  };
}
