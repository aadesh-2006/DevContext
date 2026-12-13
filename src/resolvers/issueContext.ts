import type { IssueContextResponse } from '../../shared/types';
import { getIssueContextForInvocation, IssueContextServiceDeps } from '../services/issueContextService';

export interface ResolverRequestLike {
  context?: unknown;
}

/**
 * Thin Forge resolver handler for `getIssueContext`.
 * Uses only the trusted `req.context` supplied by the Forge runtime.
 */
export async function handleGetIssueContext(
  req: ResolverRequestLike,
  deps?: IssueContextServiceDeps
): Promise<IssueContextResponse> {
  return getIssueContextForInvocation(req?.context, deps);
}
