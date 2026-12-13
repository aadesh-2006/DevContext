import type {
  InvestigateIssueResponse,
  SearchProjectContextResponse,
} from '../../shared/types';
import {
  investigateIssueForInvocation,
  InvestigationServiceDeps,
  searchProjectContextForInvocation,
} from '../services/investigationService';

export interface InvestigationResolverRequest {
  context?: unknown;
  payload?: unknown;
}

/**
 * Thin Forge resolver handler for `investigateIssueContext`.
 * Derives Jira issue identity exclusively from trusted `req.context`.
 */
export async function handleInvestigateIssueContext(
  req: InvestigationResolverRequest,
  deps?: InvestigationServiceDeps
): Promise<InvestigateIssueResponse> {
  return investigateIssueForInvocation(req?.context, req?.payload, deps);
}

/**
 * Thin Forge resolver handler for `searchProjectContext`.
 * Derives Jira issue identity exclusively from trusted `req.context`.
 */
export async function handleSearchProjectContext(
  req: InvestigationResolverRequest,
  deps?: InvestigationServiceDeps
): Promise<SearchProjectContextResponse> {
  return searchProjectContextForInvocation(req?.context, req?.payload, deps);
}
