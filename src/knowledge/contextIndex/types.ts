import type { ConfluencePageResult, NormalizedJiraIssue } from '../../../shared/types';
import type { CodeDependencyGraph } from '../codeGraph/types';
import type { ChangeSetImpactResult } from '../impact/changeImpact';

export type ContextEntityKind =
  | 'jira_issue'
  | 'jira_comment'
  | 'confluence_page'
  | 'bitbucket_pr'
  | 'bitbucket_repo'
  | 'external_link'
  | 'code_file';

export interface ContextEntity {
  id: string;
  kind: ContextEntityKind;
  title: string;
  url?: string;
  metadata: Record<string, string | number | boolean | null>;
}

export type ContextLinkKind =
  | 'parent_of'
  | 'subtask_of'
  | 'issue_link'
  | 'comment_on'
  | 'references'
  | 'documented_by'
  | 'depends_on'
  | 'modifies_file'
  | 'impacts_file';

export interface ContextLink {
  id: string;
  fromId: string;
  toId: string;
  kind: ContextLinkKind;
  label?: string;
}

export type ContextChunkSource =
  | 'jira_issue'
  | 'jira_comment'
  | 'confluence_page'
  | 'code_file';

export interface ContextChunk {
  id: string;
  entityId: string;
  source: ContextChunkSource;
  title: string;
  text: string;
}

export interface FailedConfluencePageRecord {
  pageId: string;
  code: string;
  message: string;
  url?: string;
}

export interface UnifiedContextIndexInput {
  issue?: NormalizedJiraIssue;
  confluencePages?: ConfluencePageResult[];
  graph?: CodeDependencyGraph;
  impactResult?: ChangeSetImpactResult;
  snapshotComplete?: boolean;
  truncationReasons?: string[];
}

export interface UnifiedContextIndex {
  entities: Record<string, ContextEntity>;
  links: ContextLink[];
  chunks: ContextChunk[];
  failedConfluencePages: FailedConfluencePageRecord[];
  changedFiles: string[];
  affectedFiles: string[];
  snapshotComplete: boolean;
  truncationReasons: string[];
}

export interface SearchChunksOptions {
  limit?: number;
  sources?: ContextChunkSource[];
}

export interface ChunkSearchResult {
  chunk: ContextChunk;
  entity: ContextEntity | null;
  score: number;
  matchedTokens: string[];
}

export type CorrelationStatus = 'matched' | 'unmatched' | 'insufficient_evidence';

export interface FileDocCorrelation {
  filePath: string;
  role: 'changed' | 'affected';
  status: CorrelationStatus;
  matchedTokens: string[];
  matchedEntityIds: string[];
}

export interface ChangeDocCorrelationResult {
  correlations: FileDocCorrelation[];
  matchedCount: number;
  unmatchedCount: number;
  insufficientEvidenceCount: number;
  snapshotComplete: boolean;
  truncationReasons: string[];
  notes: string[];
}
