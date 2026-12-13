import type { ConfluencePageResult, NormalizedJiraIssue } from '../../../shared/types';

export type {
  DecisionCueMatch,
  MemoryCitationHit,
  OrganizationalMemoryResult,
  QueryOrganizationalMemoryRequest,
  QueryOrganizationalMemoryResponse,
  StalenessSignal,
} from '../../../shared/types';

export interface QueryOrganizationalMemoryInput {
  issue: NormalizedJiraIssue;
  confluencePages: ConfluencePageResult[];
  question: string;
  limit?: number;
  /**
   * Configurable staleness threshold in days. When omitted, staleness signals
   * are not emitted (avoids inventing a universal business threshold).
   */
  stalenessThresholdDays?: number;
  now?: () => Date;
}
