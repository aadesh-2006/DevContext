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
import { extractCrossSystemReferences } from './referenceExtractor';

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

function extractInlineText(node: AdfNode): string {
  if (typeof node.text === 'string') {
    return node.text;
  }

  switch (node.type) {
    case 'hardBreak':
      return '\n';
    case 'mention': {
      const text = node.attrs?.text;
      return typeof text === 'string' ? text : '@user';
    }
    case 'emoji': {
      const shortName = node.attrs?.shortName;
      return typeof shortName === 'string' ? shortName : '';
    }
    case 'inlineCard': {
      const url = node.attrs?.url;
      return typeof url === 'string' ? url : '';
    }
    default:
      break;
  }

  if (!Array.isArray(node.content)) {
    return '';
  }

  return node.content.map(extractInlineText).join('');
}

function extractBlockLines(node: AdfNode, indentLevel: number = 0): string[] {
  const type = node.type ?? '';
  const children = Array.isArray(node.content) ? node.content : [];

  switch (type) {
    case 'doc': {
      const blocks: string[] = [];
      for (const child of children) {
        blocks.push(...extractBlockLines(child, indentLevel));
      }
      return blocks;
    }
    case 'paragraph':
    case 'heading': {
      const line = extractInlineText(node).trim();
      return line ? [line] : [];
    }
    case 'bulletList': {
      const lines: string[] = [];
      for (const item of children) {
        lines.push(...extractListItem(item, '- ', indentLevel));
      }
      return lines;
    }
    case 'orderedList': {
      const lines: string[] = [];
      children.forEach((item, index) => {
        lines.push(...extractListItem(item, `${index + 1}. `, indentLevel));
      });
      return lines;
    }
    case 'blockquote': {
      const inner = children.flatMap((child) => extractBlockLines(child, indentLevel));
      return inner.flatMap((line) => line.split('\n')).map((line) => `> ${line}`);
    }
    case 'codeBlock': {
      const codeText = children.map(extractInlineText).join('').trimEnd();
      return codeText ? [codeText] : [];
    }
    case 'table': {
      const rows: string[] = [];
      for (const row of children) {
        if (Array.isArray(row.content)) {
          const cells = row.content
            .map((cell) => extractBlockLines(cell, 0).join(' ').trim())
            .filter(Boolean);
          if (cells.length > 0) {
            rows.push(cells.join(' | '));
          }
        }
      }
      return rows;
    }
    default: {
      if (children.length > 0) {
        return children.flatMap((child) => extractBlockLines(child, indentLevel));
      }
      const fallback = extractInlineText(node).trim();
      return fallback ? [fallback] : [];
    }
  }
}

function extractListItem(item: AdfNode, prefix: string, indentLevel: number): string[] {
  const children = Array.isArray(item.content) ? item.content : [];
  const indent = '  '.repeat(indentLevel);
  const lines: string[] = [];

  for (const child of children) {
    if (child.type === 'bulletList' || child.type === 'orderedList') {
      lines.push(...extractBlockLines(child, indentLevel + 1));
    } else {
      const childLines = extractBlockLines(child, indentLevel);
      for (const line of childLines) {
        if (lines.length === 0) {
          lines.push(`${indent}${prefix}${line}`);
        } else {
          lines.push(`${indent}  ${line}`);
        }
      }
    }
  }

  return lines;
}

/**
 * Extracts readable plain text from Jira's Atlassian Document Format (ADF)
 * or plain string descriptions. Returns null when empty or absent.
 */
export function extractAdfText(description: unknown): string | null {
  if (description === null || description === undefined) {
    return null;
  }

  if (typeof description === 'string') {
    const trimmed = description.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof description !== 'object') {
    return null;
  }

  const lines = extractBlockLines(description as AdfNode)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return null;
  }

  return lines.join('\n');
}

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
