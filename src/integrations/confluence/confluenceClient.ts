import api, { route } from '@forge/api';
import { executeWithRetry, HttpResponseLike, IntegrationError, RetryOptions } from '../http';

export interface RawConfluencePage {
  id?: string;
  title?: string;
  spaceId?: string;
  status?: string;
  version?: {
    number?: number;
    createdAt?: string;
  };
  body?: {
    atlas_doc_format?: {
      value?: unknown;
    };
  };
}

export type ConfluenceRequester = (pageId: string) => Promise<HttpResponseLike>;

function defaultUserConfluenceRequester(pageId: string): Promise<HttpResponseLike> {
  return api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`, {
      headers: {
        Accept: 'application/json',
      },
    });
}

/**
 * Fetches a single Confluence Cloud page by ID using the authenticated user context (`asUser()`).
 * Requests `atlas_doc_format` body representation for consistent ADF normalization.
 */
export async function fetchConfluencePage(
  pageId: string,
  options: {
    requester?: ConfluenceRequester;
    retry?: RetryOptions;
  } = {}
): Promise<RawConfluencePage> {
  const trimmed = pageId.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new IntegrationError({
      code: 'INVALID_CONTEXT',
      retryable: false,
      message: 'A valid numeric Confluence page ID is required.',
    });
  }

  const requester = options.requester ?? defaultUserConfluenceRequester;
  const response = await executeWithRetry(() => requester(trimmed), options.retry);
  const payload = (await response.json()) as RawConfluencePage | null;

  const hasValidId = typeof payload?.id === 'string' && payload.id.trim().length > 0;
  const hasValidTitle = typeof payload?.title === 'string' && payload.title.trim().length > 0;

  if (!payload || typeof payload !== 'object' || !hasValidId || !hasValidTitle) {
    throw new IntegrationError({
      code: 'UPSTREAM_ERROR',
      retryable: false,
      message: 'Confluence returned an unexpected page payload.',
    });
  }

  return payload;
}
