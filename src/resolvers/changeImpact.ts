import type { AnalyzeChangeImpactResponse } from '../../shared/types';
import {
  analyzeChangeImpactForInvocation,
  ChangeImpactServiceDeps,
} from '../services/changeImpactService';

export interface ChangeImpactResolverRequest {
  context?: unknown;
  payload?: unknown;
}

/**
 * Thin Forge resolver handler for `analyzeChangeImpact`.
 * Always derives Jira issue identity from trusted `req.context`, never from `req.payload`.
 */
export async function handleAnalyzeChangeImpact(
  req: ChangeImpactResolverRequest,
  deps?: ChangeImpactServiceDeps
): Promise<AnalyzeChangeImpactResponse> {
  return analyzeChangeImpactForInvocation(req?.context, req?.payload, deps);
}
