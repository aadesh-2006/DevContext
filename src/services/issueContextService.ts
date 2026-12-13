import type { IssueContextResponse } from '../../shared/types';
import { IntegrationError, RetryOptions } from '../integrations/http';
import {
  fetchJiraIssue,
  fetchJiraRemoteLinks,
  JiraRequester,
  RawJiraRemoteLink,
} from '../integrations/jira/jiraClient';
import { normalizeJiraIssue } from '../normalization/jiraNormalizer';

export interface ForgeIssueExtensionContext {
  extension?: {
    issue?: {
      id?: string;
      key?: string;
    };
  };
}

export interface IssueContextServiceDeps {
  requester?: JiraRequester;
  remoteLinksRequester?: JiraRequester;
  retry?: RetryOptions;
  now?: () => Date;
}

/**
 * Extracts the trusted issue key or ID from Forge's invocation context.
 * Never reads arbitrary issue identifiers from frontend payload arguments.
 */
export function extractIssueIdOrKey(context: unknown): string | null {
  if (!context || typeof context !== 'object') {
    return null;
  }

  const issue = (context as ForgeIssueExtensionContext).extension?.issue;
  if (!issue || typeof issue !== 'object') {
    return null;
  }

  if (typeof issue.key === 'string' && issue.key.trim().length > 0) {
    return issue.key.trim();
  }

  if (typeof issue.id === 'string' && issue.id.trim().length > 0) {
    return issue.id.trim();
  }

  return null;
}

/**
 * Orchestrates Jira issue retrieval and normalization for the active Forge issue panel.
 */
export async function getIssueContextForInvocation(
  context: unknown,
  deps: IssueContextServiceDeps = {}
): Promise<IssueContextResponse> {
  const issueIdOrKey = extractIssueIdOrKey(context);
  if (!issueIdOrKey) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Jira issue context is unavailable for this invocation.',
      },
    };
  }

  try {
    const shouldFetchRemoteLinks = !deps.requester || Boolean(deps.remoteLinksRequester);

    const [rawIssue, remoteLinks] = await Promise.all([
      fetchJiraIssue(issueIdOrKey, {
        requester: deps.requester,
        retry: deps.retry,
      }),
      shouldFetchRemoteLinks
        ? fetchJiraRemoteLinks(issueIdOrKey, {
            requester: deps.remoteLinksRequester,
            retry: deps.retry,
          }).catch((): RawJiraRemoteLink[] => [])
        : Promise.resolve([] as RawJiraRemoteLink[]),
    ]);

    const normalized = normalizeJiraIssue(rawIssue, remoteLinks);
    const retrievedAt = (deps.now ? deps.now() : new Date()).toISOString();

    return {
      ok: true,
      issue: normalized,
      retrievedAt,
    };
  } catch (err) {
    if (err instanceof IntegrationError) {
      return {
        ok: false,
        error: {
          code: err.code,
          message: err.message,
          retryable: err.retryable,
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'UPSTREAM_ERROR',
        retryable: true,
        message: 'An unexpected error occurred while retrieving Jira issue context.',
      },
    };
  }
}
