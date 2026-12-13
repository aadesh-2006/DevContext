import type { QueryOrganizationalMemoryResponse } from '../../shared/types';
import {
  MemoryServiceDeps,
  queryOrganizationalMemoryForInvocation,
} from '../services/memoryService';

export interface MemoryResolverRequest {
  context?: unknown;
  payload?: unknown;
}

/**
 * Thin Forge resolver handler for `queryOrganizationalMemory`.
 * Derives Jira issue identity exclusively from trusted `req.context`.
 */
export async function handleQueryOrganizationalMemory(
  req: MemoryResolverRequest,
  deps?: MemoryServiceDeps
): Promise<QueryOrganizationalMemoryResponse> {
  return queryOrganizationalMemoryForInvocation(req?.context, req?.payload, deps);
}
