import type {
  QueryOrganizationalMemoryRequest,
  QueryOrganizationalMemoryResponse,
} from '../../shared/types';
import { queryOrganizationalMemory } from '../intelligence/organizationalMemory';
import { tokenizeText } from '../knowledge/contextIndex';
import {
  getIssueContextForInvocation,
  IssueContextServiceDeps,
} from './issueContextService';

const MAX_QUESTION_LENGTH = 200;
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 15;
const DEFAULT_STALENESS_THRESHOLD_DAYS = 30;

export interface MemoryServiceDeps extends IssueContextServiceDeps {
  stalenessThresholdDays?: number;
}

/**
 * Queries organizational memory (Jira issue, comment threads, linked Confluence docs)
 * for the active Forge Jira issue context.
 */
export async function queryOrganizationalMemoryForInvocation(
  context: unknown,
  payload: unknown,
  deps: MemoryServiceDeps = {}
): Promise<QueryOrganizationalMemoryResponse> {
  if (!payload || typeof payload !== 'object') {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Provide a non-empty question.',
      },
    };
  }

  const raw = payload as Partial<QueryOrganizationalMemoryRequest>;
  if (typeof raw.question !== 'string') {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Provide a non-empty question.',
      },
    };
  }

  const trimmedQuestion = raw.question.trim();
  if (!trimmedQuestion || trimmedQuestion.length > MAX_QUESTION_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: `Question must be between 1 and ${MAX_QUESTION_LENGTH} characters.`,
      },
    };
  }

  if (tokenizeText(trimmedQuestion).length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_CONTEXT',
        retryable: false,
        message: 'Question must include at least one meaningful keyword.',
      },
    };
  }

  const limit =
    typeof raw.limit === 'number' && Number.isFinite(raw.limit)
      ? Math.min(Math.max(Math.floor(raw.limit), 1), MAX_LIMIT)
      : DEFAULT_LIMIT;

  const stalenessThresholdDays =
    typeof raw.stalenessThresholdDays === 'number' &&
    Number.isFinite(raw.stalenessThresholdDays) &&
    raw.stalenessThresholdDays > 0
      ? raw.stalenessThresholdDays
      : deps.stalenessThresholdDays ?? DEFAULT_STALENESS_THRESHOLD_DAYS;

  const issueContext = await getIssueContextForInvocation(context, deps);
  if (!issueContext.ok) {
    return issueContext;
  }

  const result = queryOrganizationalMemory({
    issue: issueContext.issue,
    confluencePages: issueContext.confluencePages,
    question: trimmedQuestion,
    limit,
    stalenessThresholdDays,
    now: deps.now,
  });

  return {
    ok: true,
    result,
  };
}
