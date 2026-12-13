import type { AnalyzeIncidentResponse } from '../../shared/types';
import {
  analyzeIncidentForInvocation,
  IncidentServiceDeps,
} from '../services/incidentService';

export interface IncidentResolverRequest {
  context?: unknown;
  payload?: unknown;
}

/**
 * Thin Forge resolver handler for `analyzeIncidentContext`.
 * Derives Jira issue identity exclusively from trusted `req.context`.
 */
export async function handleAnalyzeIncidentContext(
  req: IncidentResolverRequest,
  deps?: IncidentServiceDeps
): Promise<AnalyzeIncidentResponse> {
  return analyzeIncidentForInvocation(req?.context, req?.payload, deps);
}
