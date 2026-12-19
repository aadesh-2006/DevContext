import type { ConfluencePageResult, IssueContextResponse } from '../../shared/types';
import {
  ConfluenceRequester,
  fetchConfluencePage,
} from '../integrations/confluence/confluenceClient';
import { IntegrationError, RetryOptions } from '../integrations/http';
import {
  fetchJiraIssue,
  fetchJiraIssueChangelog,
  fetchJiraIssueComments,
  fetchJiraRemoteLinks,
  JiraChangelogFetchResult,
  JiraCommentsFetchResult,
  JiraRequester,
  RawJiraRemoteLink,
} from '../integrations/jira/jiraClient';
import { normalizeConfluencePage } from '../normalization/confluenceNormalizer';
import { normalizeJiraIssue } from '../normalization/jiraNormalizer';

const MAX_CONFLUENCE_PAGES = 3;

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
  changelogRequester?: JiraRequester;
  commentsRequester?: JiraRequester;
  confluenceRequester?: ConfluenceRequester;
  confluenceEnabled?: boolean;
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
    const shouldFetchChangelog = !deps.requester || Boolean(deps.changelogRequester);
    const shouldFetchComments = !deps.requester || Boolean(deps.commentsRequester);

    const [rawIssue, remoteLinks, changelogResult, commentsResult] = await Promise.all([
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
      shouldFetchChangelog
        ? fetchJiraIssueChangelog(issueIdOrKey, {
            requester: deps.changelogRequester,
            retry: deps.retry,
          })
            .then((res): { histories: JiraChangelogFetchResult['histories']; completeness: 'COMPLETE' | 'INCOMPLETE' | 'UNAVAILABLE' } => res)
            .catch(() => ({ histories: [], completeness: 'UNAVAILABLE' as const }))
        : Promise.resolve({ histories: [], completeness: 'UNAVAILABLE' as const }),
      shouldFetchComments
        ? fetchJiraIssueComments(issueIdOrKey, {
            requester: deps.commentsRequester,
            retry: deps.retry,
          })
            .then((res): { comments: JiraCommentsFetchResult['comments']; completeness: 'COMPLETE' | 'INCOMPLETE' | 'UNAVAILABLE' } => res)
            .catch(() => ({ comments: [], completeness: 'UNAVAILABLE' as const }))
        : Promise.resolve({ comments: [], completeness: 'UNAVAILABLE' as const }),
    ]);

    const normalized = normalizeJiraIssue(rawIssue, remoteLinks, changelogResult, commentsResult);

    const shouldFetchConfluence =
      deps.confluenceEnabled === true ||
      (deps.confluenceEnabled !== false && Boolean(deps.confluenceRequester));
    const reportConfluenceDisabled =
      deps.confluenceEnabled === false || (!deps.requester && !deps.confluenceRequester);
    const confluenceRefs = normalized.references
      .filter((ref) => ref.kind === 'confluence_page' && /^confluence:\d+$/.test(ref.identifier))
      .slice(0, MAX_CONFLUENCE_PAGES);

    const confluencePages: ConfluencePageResult[] = shouldFetchConfluence
      ? await Promise.all(
          confluenceRefs.map(async (ref): Promise<ConfluencePageResult> => {
            const pageId = ref.identifier.replace('confluence:', '');
            try {
              const rawPage = await fetchConfluencePage(pageId, {
                requester: deps.confluenceRequester,
                retry: deps.retry,
              });
              return {
                ok: true,
                page: normalizeConfluencePage(rawPage, { url: ref.url }),
              };
            } catch (err) {
              if (err instanceof IntegrationError) {
                return {
                  ok: false,
                  pageId,
                  url: ref.url,
                  error: {
                    code: err.code,
                    message: err.message,
                    retryable: err.retryable,
                  },
                };
              }
              return {
                ok: false,
                pageId,
                url: ref.url,
                error: {
                  code: 'UPSTREAM_ERROR',
                  retryable: true,
                  message: 'Unable to retrieve linked Confluence page.',
                },
              };
            }
          })
        )
      : reportConfluenceDisabled
        ? confluenceRefs.map((ref): ConfluencePageResult => ({
            ok: false,
            pageId: ref.identifier.replace('confluence:', ''),
            url: ref.url,
            error: {
              code: 'FORBIDDEN',
              retryable: false,
              message: 'Confluence access is not enabled for this Jira-only installation.',
            },
          }))
        : [];

    const retrievedAt = (deps.now ? deps.now() : new Date()).toISOString();

    return {
      ok: true,
      issue: normalized,
      confluencePages,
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
