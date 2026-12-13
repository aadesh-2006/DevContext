import api, { route } from '@forge/api';
import { executeWithRetry, HttpResponseLike, IntegrationError, RetryOptions } from '../http';

export const JIRA_ISSUE_FIELDS = [
  'summary',
  'description',
  'status',
  'issuetype',
  'priority',
  'assignee',
  'reporter',
  'project',
  'parent',
  'subtasks',
  'issuelinks',
  'created',
  'updated',
] as const;

export const MAX_CHANGELOG_HISTORIES = 50;
export const MAX_JIRA_COMMENTS = 25;

export interface RawJiraUser {
  accountId?: string;
  displayName?: string;
}

export interface RawJiraProject {
  id?: string;
  key?: string;
  name?: string;
}

export interface RawJiraStatus {
  name?: string;
  statusCategory?: {
    name?: string;
  };
}

export interface RawJiraParent {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    status?: RawJiraStatus;
  };
}

export interface RawJiraSubtask {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    status?: RawJiraStatus;
  };
}

export interface RawJiraIssueLink {
  id?: string;
  type?: {
    name?: string;
    inward?: string;
    outward?: string;
  };
  inwardIssue?: RawJiraParent;
  outwardIssue?: RawJiraParent;
}

export interface RawJiraRemoteLink {
  id?: number | string;
  object?: {
    url?: string;
    title?: string;
  };
}

export interface RawJiraIssue {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    description?: unknown;
    status?: RawJiraStatus;
    issuetype?: {
      name?: string;
    };
    priority?: {
      name?: string;
    } | null;
    assignee?: RawJiraUser | null;
    reporter?: RawJiraUser | null;
    project?: RawJiraProject | null;
    parent?: RawJiraParent | null;
    subtasks?: RawJiraSubtask[] | null;
    issuelinks?: RawJiraIssueLink[] | null;
    created?: string | null;
    updated?: string | null;
  };
}

export interface RawJiraChangelogItem {
  field?: string;
  fromString?: string | null;
  toString?: string | null;
}

export interface RawJiraChangelogHistory {
  id?: string;
  created?: string;
  author?: RawJiraUser | null;
  items?: RawJiraChangelogItem[];
}

export interface RawJiraChangelogResponse {
  values?: RawJiraChangelogHistory[];
  isLast?: boolean;
  total?: number;
}

export interface JiraChangelogFetchResult {
  histories: RawJiraChangelogHistory[];
  completeness: 'COMPLETE' | 'INCOMPLETE';
}

export interface RawJiraComment {
  id?: string;
  self?: string;
  author?: RawJiraUser | null;
  created?: string;
  updated?: string;
  body?: unknown;
}

export interface RawJiraCommentsResponse {
  comments?: RawJiraComment[];
  total?: number;
  maxResults?: number;
  startAt?: number;
}

export interface JiraCommentsFetchResult {
  comments: RawJiraComment[];
  completeness: 'COMPLETE' | 'INCOMPLETE';
}

export type JiraRequester = (issueIdOrKey: string) => Promise<HttpResponseLike>;

function defaultUserJiraRequester(issueIdOrKey: string): Promise<HttpResponseLike> {
  const fieldsParam = JIRA_ISSUE_FIELDS.join(',');
  return api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=${fieldsParam}`, {
      headers: {
        Accept: 'application/json',
      },
    });
}

/**
 * Fetches a single Jira issue using the authenticated user context (`asUser()`).
 * Requests only the minimal fields required for DevContext issue context display.
 */
export async function fetchJiraIssue(
  issueIdOrKey: string,
  options: {
    requester?: JiraRequester;
    retry?: RetryOptions;
  } = {}
): Promise<RawJiraIssue> {
  const trimmed = issueIdOrKey.trim();
  if (!trimmed) {
    throw new IntegrationError({
      code: 'INVALID_CONTEXT',
      retryable: false,
      message: 'A valid Jira issue ID or key is required.',
    });
  }

  const requester = options.requester ?? defaultUserJiraRequester;
  const response = await executeWithRetry(() => requester(trimmed), options.retry);
  const payload = (await response.json()) as RawJiraIssue | null;

  const hasValidId = typeof payload?.id === 'string' && payload.id.trim().length > 0;
  const hasValidKey = typeof payload?.key === 'string' && payload.key.trim().length > 0;

  if (!payload || typeof payload !== 'object' || (!hasValidId && !hasValidKey)) {
    throw new IntegrationError({
      code: 'UPSTREAM_ERROR',
      retryable: false,
      message: 'Jira returned an unexpected issue payload.',
    });
  }

  return payload;
}

function defaultUserRemoteLinksRequester(issueIdOrKey: string): Promise<HttpResponseLike> {
  return api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueIdOrKey}/remotelink`, {
      headers: {
        Accept: 'application/json',
      },
    });
}

/**
 * Fetches remote issue links (e.g., Confluence pages, Bitbucket PRs, external URLs)
 * attached to a Jira issue using the authenticated user context (`asUser()`).
 */
export async function fetchJiraRemoteLinks(
  issueIdOrKey: string,
  options: {
    requester?: JiraRequester;
    retry?: RetryOptions;
  } = {}
): Promise<RawJiraRemoteLink[]> {
  const trimmed = issueIdOrKey.trim();
  if (!trimmed) {
    return [];
  }

  const requester = options.requester ?? defaultUserRemoteLinksRequester;
  const response = await executeWithRetry(() => requester(trimmed), options.retry);
  const payload = (await response.json()) as unknown;

  if (!Array.isArray(payload)) {
    return [];
  }

  return payload.filter(
    (item): item is RawJiraRemoteLink => item !== null && typeof item === 'object'
  );
}

function defaultUserChangelogRequester(issueIdOrKey: string): Promise<HttpResponseLike> {
  return api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueIdOrKey}/changelog?maxResults=${MAX_CHANGELOG_HISTORIES}`,
      {
        headers: {
          Accept: 'application/json',
        },
      }
    );
}

/**
 * Fetches bounded Jira issue changelog histories (max 50) using `asUser()`.
 * Reports `INCOMPLETE` when Jira indicates additional pages or truncated totals.
 */
export async function fetchJiraIssueChangelog(
  issueIdOrKey: string,
  options: {
    requester?: JiraRequester;
    retry?: RetryOptions;
  } = {}
): Promise<JiraChangelogFetchResult> {
  const trimmed = issueIdOrKey.trim();
  if (!trimmed) {
    return { histories: [], completeness: 'COMPLETE' };
  }

  const requester = options.requester ?? defaultUserChangelogRequester;
  const response = await executeWithRetry(() => requester(trimmed), options.retry);
  const payload = (await response.json()) as RawJiraChangelogResponse | null;

  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.values)) {
    throw new IntegrationError({
      code: 'UPSTREAM_ERROR',
      retryable: false,
      message: 'Jira returned an unexpected changelog payload.',
    });
  }

  const histories = payload.values.filter(
    (h): h is RawJiraChangelogHistory => h !== null && typeof h === 'object'
  );
  const hasMoreByFlag = payload.isLast === false;
  const hasMoreByTotal = typeof payload.total === 'number' && payload.total > histories.length;
  const completeness = hasMoreByFlag || hasMoreByTotal ? 'INCOMPLETE' : 'COMPLETE';

  return { histories, completeness };
}

function defaultUserCommentsRequester(issueIdOrKey: string): Promise<HttpResponseLike> {
  return api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueIdOrKey}/comment?maxResults=${MAX_JIRA_COMMENTS}&orderBy=-created`,
      {
        headers: {
          Accept: 'application/json',
        },
      }
    );
}

/**
 * Fetches bounded Jira issue comments (max 25, newest first) using `asUser()`.
 * Reports `INCOMPLETE` when Jira indicates total comments exceed returned results.
 */
export async function fetchJiraIssueComments(
  issueIdOrKey: string,
  options: {
    requester?: JiraRequester;
    retry?: RetryOptions;
  } = {}
): Promise<JiraCommentsFetchResult> {
  const trimmed = issueIdOrKey.trim();
  if (!trimmed) {
    return { comments: [], completeness: 'COMPLETE' };
  }

  const requester = options.requester ?? defaultUserCommentsRequester;
  const response = await executeWithRetry(() => requester(trimmed), options.retry);
  const payload = (await response.json()) as RawJiraCommentsResponse | null;

  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.comments)) {
    throw new IntegrationError({
      code: 'UPSTREAM_ERROR',
      retryable: false,
      message: 'Jira returned an unexpected comments payload.',
    });
  }

  const comments = payload.comments.filter(
    (c): c is RawJiraComment => c !== null && typeof c === 'object'
  );
  const hasMoreByTotal = typeof payload.total === 'number' && payload.total > comments.length;
  const completeness = hasMoreByTotal ? 'INCOMPLETE' : 'COMPLETE';

  return { comments, completeness };
}
