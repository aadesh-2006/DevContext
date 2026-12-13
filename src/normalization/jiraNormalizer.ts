import type {
  ChangelogCompleteness,
  CommentsCompleteness,
  JiraCommentSummary,
  JiraIssueLinkSummary,
  JiraParentIssueSummary,
  JiraProjectSummary,
  JiraStatusTransition,
  JiraSubtaskSummary,
  JiraUserSummary,
  NormalizedJiraIssue,
} from '../../shared/types';
import type {
  RawJiraChangelogHistory,
  RawJiraComment,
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

function normalizeStatusTransitions(
  histories: RawJiraChangelogHistory[] | undefined
): JiraStatusTransition[] {
  if (!Array.isArray(histories)) {
    return [];
  }

  const transitions: JiraStatusTransition[] = [];
  for (const history of histories) {
    if (!history || typeof history.created !== 'string' || !Array.isArray(history.items)) {
      continue;
    }
    for (const item of history.items) {
      if (!item || item.field !== 'status' || typeof item.toString !== 'string' || !item.toString) {
        continue;
      }
      transitions.push({
        id: history.id ? `${history.id}:${item.toString}` : `${history.created}:${item.toString}`,
        fromStatus: typeof item.fromString === 'string' && item.fromString ? item.fromString : null,
        toStatus: item.toString,
        changedAt: history.created,
        authorDisplayName: history.author?.displayName ?? undefined,
      });
    }
  }

  transitions.sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt));
  return transitions;
}

function normalizeComments(
  rawComments: RawJiraComment[] | undefined,
  issueKey: string
): JiraCommentSummary[] {
  if (!Array.isArray(rawComments)) {
    return [];
  }

  const normalized: JiraCommentSummary[] = [];
  const seenIds = new Set<string>();

  for (const comment of rawComments) {
    if (!comment || typeof comment.id !== 'string' || !comment.id.trim()) {
      continue;
    }
    const id = comment.id.trim();
    if (seenIds.has(id)) {
      continue;
    }

    const bodyText = extractAdfText(comment.body);
    if (!bodyText) {
      continue;
    }

    seenIds.add(id);
    const url =
      typeof comment.self === 'string' && /^https?:\/\//i.test(comment.self.trim())
        ? comment.self.trim()
        : undefined;

    normalized.push({
      id,
      issueKey,
      authorDisplayName: comment.author?.displayName ?? null,
      createdAt: typeof comment.created === 'string' && comment.created ? comment.created : null,
      updatedAt: typeof comment.updated === 'string' && comment.updated ? comment.updated : null,
      bodyText,
      url,
    });
  }

  return normalized;
}

/**
 * Pure transformation from raw Jira REST v3 issue JSON into DevContext's canonical model.
 */
export function normalizeJiraIssue(
  raw: RawJiraIssue,
  remoteLinks: RawJiraRemoteLink[] = [],
  changelog: {
    histories?: RawJiraChangelogHistory[];
    completeness?: ChangelogCompleteness;
  } = {},
  commentsData: {
    comments?: RawJiraComment[];
    completeness?: CommentsCompleteness;
  } = {}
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
    createdAt: typeof fields.created === 'string' && fields.created ? fields.created : null,
    updatedAt: typeof fields.updated === 'string' && fields.updated ? fields.updated : null,
    statusTransitions: normalizeStatusTransitions(changelog.histories),
    changelogCompleteness: changelog.completeness ?? 'UNAVAILABLE',
    comments: normalizeComments(commentsData.comments, key),
    commentsCompleteness: commentsData.completeness ?? 'UNAVAILABLE',
  };
}
