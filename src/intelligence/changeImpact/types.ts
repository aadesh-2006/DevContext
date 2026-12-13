import type { ConfluencePageResult, NormalizedJiraIssue } from '../../../shared/types';
import type { RepositorySnapshot } from '../../knowledge/repository';

export type {
  AnalyzeChangeImpactRequest,
  AnalyzeChangeImpactResponse,
  BriefRiskLevel,
  ChangeImpactBrief,
  PossibleDocMatch,
} from '../../../shared/types';

export interface GenerateChangeImpactBriefInput {
  issue: NormalizedJiraIssue;
  confluencePages: ConfluencePageResult[];
  changedFiles: string[];
  snapshot?: RepositorySnapshot | null;
  snapshotUnavailableReason?: string;
  now?: () => Date;
}
