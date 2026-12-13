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
] as const;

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
  };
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
