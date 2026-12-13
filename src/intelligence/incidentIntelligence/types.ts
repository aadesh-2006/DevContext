import type { ConfluencePageResult, NormalizedJiraIssue } from '../../../shared/types';
import type { RepositorySnapshot } from '../../knowledge/repository';

export type {
  AnalyzeIncidentRequest,
  AnalyzeIncidentResponse,
  IncidentClassificationKind,
  IncidentDocMatch,
  IncidentNeighborhoodImpact,
  IncidentTimelineEvent,
  IncidentTriageBrief,
} from '../../../shared/types';

export interface GenerateIncidentTriageInput {
  issue: NormalizedJiraIssue;
  confluencePages: ConfluencePageResult[];
  suspectedFiles?: string[];
  snapshot?: RepositorySnapshot | null;
  snapshotUnavailableReason?: string;
  now?: () => Date;
}
