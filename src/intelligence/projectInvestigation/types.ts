import type { ConfluencePageResult, NormalizedJiraIssue } from '../../../shared/types';

export type {
  InvestigateIssueResponse,
  InvestigationSignal,
  InvestigationSignalKind,
  InvestigationStatus,
  ProjectInvestigationBrief,
  ProjectSearchHit,
  SearchProjectContextRequest,
  SearchProjectContextResponse,
} from '../../../shared/types';

export interface GenerateProjectInvestigationInput {
  issue: NormalizedJiraIssue;
  confluencePages: ConfluencePageResult[];
  /**
   * Explicit stalled-status threshold in hours. If omitted, stalled-status detection
   * is not triggered (avoids inventing a universal business definition).
   */
  stalledThresholdHours?: number;
  repositorySnapshotAvailable?: boolean;
  now?: () => Date;
}
