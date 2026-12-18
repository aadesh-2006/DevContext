/**
 * Shared types between the Forge TypeScript backend and React Custom UI frontend.
 */

export type HealthStatus = 'ok' | 'degraded' | 'error';

export interface HealthStatusResponse {
  appName: string;
  appVersion: string;
  versionSource?: 'forge_runtime' | 'package_fallback';
  status: HealthStatus;
  timestamp: string;
  message: string;
}

export type IntegrationErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'INVALID_CONTEXT'
  | 'UPSTREAM_ERROR';

export interface JiraUserSummary {
  accountId: string;
  displayName: string;
}

export interface JiraProjectSummary {
  id: string;
  key: string;
  name: string;
}

export interface JiraParentIssueSummary {
  id: string;
  key: string;
  summary: string;
  status?: string;
}

export interface JiraSubtaskSummary {
  id: string;
  key: string;
  summary: string;
  status?: string;
}

export interface JiraIssueLinkSummary {
  id: string;
  type: string;
  direction: 'inward' | 'outward';
  relationshipLabel: string;
  linkedIssue: {
    id: string;
    key: string;
    summary: string;
    status?: string;
  };
}

export type CrossSystemReferenceKind = 'jira_issue' | 'confluence_page' | 'bitbucket_pr' | 'bitbucket_repo' | 'external_link';

export interface CrossSystemReference {
  kind: CrossSystemReferenceKind;
  identifier: string;
  title?: string;
  url?: string;
  source: 'description' | 'remote_link';
}

export type ChangelogCompleteness = 'COMPLETE' | 'INCOMPLETE' | 'UNAVAILABLE';
export type CommentsCompleteness = 'COMPLETE' | 'INCOMPLETE' | 'UNAVAILABLE';

export interface JiraCommentSummary {
  id: string;
  issueKey: string;
  authorDisplayName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  bodyText: string;
  url?: string;
}

export interface JiraStatusTransition {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  changedAt: string;
  authorDisplayName?: string;
}

export interface NormalizedJiraIssue {
  id: string;
  key: string;
  summary: string;
  description: string | null;
  status: {
    name: string;
    category?: string;
  };
  issueType: {
    name: string;
  };
  priority: {
    name: string;
  } | null;
  assignee: JiraUserSummary | null;
  reporter: JiraUserSummary | null;
  project: JiraProjectSummary | null;
  parent: JiraParentIssueSummary | null;
  subtasks: JiraSubtaskSummary[];
  issueLinks: JiraIssueLinkSummary[];
  references: CrossSystemReference[];
  createdAt: string | null;
  updatedAt: string | null;
  statusTransitions: JiraStatusTransition[];
  changelogCompleteness: ChangelogCompleteness;
  comments: JiraCommentSummary[];
  commentsCompleteness: CommentsCompleteness;
}

export interface NormalizedConfluencePage {
  id: string;
  title: string;
  spaceId: string | null;
  status: string;
  versionNumber: number | null;
  lastUpdatedAt: string | null;
  url?: string;
  excerpt: string | null;
}

export type ConfluencePageResult =
  | {
      ok: true;
      page: NormalizedConfluencePage;
    }
  | {
      ok: false;
      pageId: string;
      url?: string;
      error: IssueContextError;
    };

export interface IssueContextError {
  code: IntegrationErrorCode;
  message: string;
  retryable: boolean;
}

export type IssueContextResponse =
  | {
      ok: true;
      issue: NormalizedJiraIssue;
      confluencePages: ConfluencePageResult[];
      retrievedAt: string;
    }
  | {
      ok: false;
      error: IssueContextError;
    };

export type SnapshotProvenance = 'live_provider' | 'sample_demo' | 'unavailable';

export interface AnalyzeChangeImpactRequest {
  changedFiles: string[];
  repositoryId?: string;
  ref?: string;
  useSampleRepository?: boolean;
}

export type BriefRiskLevel = 'low' | 'medium' | 'high';

export interface PossibleDocMatch {
  filePath: string;
  role: 'changed' | 'affected';
  matchedTokens: string[];
  matchedEntities: Array<{
    id: string;
    kind: string;
    title: string;
    url?: string;
  }>;
}

export interface ChangeImpactBrief {
  issueKey: string;
  generatedAt: string;
  snapshotSource?: SnapshotProvenance;
  changedFiles: string[];
  confirmedImpact: {
    available: boolean;
    directDependents: string[];
    transitiveDependents: string[];
    affectedFiles: string[];
    hasCycle: boolean;
    riskLevel: BriefRiskLevel | null;
    riskReasons: string[];
  };
  possibleDocMatches: PossibleDocMatch[];
  insufficientEvidence: {
    snapshotAvailable: boolean;
    snapshotComplete: boolean;
    truncationReasons: string[];
    missingChangedFiles: string[];
    insufficientEvidenceFiles: string[];
    unmatchedFiles: string[];
    failedConfluencePages: Array<{
      pageId: string;
      code: string;
      message: string;
      url?: string;
    }>;
    notes: string[];
  };
  linkedContext: {
    issueSummary: string;
    relatedIssuesCount: number;
    subtasksCount: number;
    confluenceDocsCount: number;
    bitbucketReferences: Array<{
      kind: 'bitbucket_pr' | 'bitbucket_repo';
      identifier: string;
      title?: string;
      url?: string;
    }>;
  };
}

export type AnalyzeChangeImpactResponse =
  | {
      ok: true;
      brief: ChangeImpactBrief;
    }
  | {
      ok: false;
      error: IssueContextError;
    };

export type InvestigationStatus = 'healthy' | 'attention_needed' | 'blocked';

export type InvestigationSignalKind =
  | 'active_blocker'
  | 'incomplete_subtasks'
  | 'status_rework'
  | 'stalled_in_status'
  | 'unassigned_active_work'
  | 'inaccessible_docs';

export interface InvestigationSignal {
  kind: InvestigationSignalKind;
  severity: 'low' | 'medium' | 'high';
  title: string;
  detail: string;
  evidence: string[];
  metadata?: Record<string, string | number | boolean>;
}

export interface ProjectInvestigationBrief {
  issueKey: string;
  generatedAt: string;
  investigationStatus: InvestigationStatus;
  statusReason: string;
  signals: InvestigationSignal[];
  timeline: JiraStatusTransition[];
  evidenceCompleteness: {
    changelog: ChangelogCompleteness;
    confluenceDocsAccessible: number;
    confluenceDocsFailed: number;
    repositorySnapshotAvailable: boolean;
  };
  unavailableCapabilities: string[];
}

export type InvestigateIssueResponse =
  | {
      ok: true;
      brief: ProjectInvestigationBrief;
    }
  | {
      ok: false;
      error: IssueContextError;
    };

export interface ProjectSearchHit {
  chunkId: string;
  entityId: string;
  source: 'jira_issue' | 'jira_comment' | 'confluence_page' | 'code_file';
  title: string;
  snippet: string;
  url?: string;
  score: number;
  matchedTokens: string[];
}

export interface SearchProjectContextRequest {
  query: string;
  limit?: number;
  repositoryId?: string;
  ref?: string;
}

export type SearchProjectContextResponse =
  | {
      ok: true;
      query: string;
      results: ProjectSearchHit[];
      repositorySnapshotAvailable: boolean;
      notes: string[];
    }
  | {
      ok: false;
      error: IssueContextError;
    };

export interface MemoryCitationHit {
  chunkId: string;
  entityId: string;
  source: 'jira_issue' | 'jira_comment' | 'confluence_page';
  title: string;
  snippet: string;
  authorDisplayName?: string | null;
  timestamp?: string | null;
  url?: string;
  score: number;
  matchedTokens: string[];
}

export interface DecisionCueMatch {
  entityId: string;
  source: 'jira_issue' | 'jira_comment' | 'confluence_page';
  title: string;
  cueTerms: string[];
  excerpt: string;
  timestamp?: string | null;
}

export interface StalenessSignal {
  pageId: string;
  pageTitle: string;
  pageUpdatedAt: string;
  issueUpdatedAt: string;
  elapsedDays: number;
  thresholdDays: number;
  url?: string;
  note: string;
}

export interface OrganizationalMemoryResult {
  issueKey: string;
  question: string;
  generatedAt: string;
  hasRelevantEvidence: boolean;
  message: string;
  citations: MemoryCitationHit[];
  decisionCues: DecisionCueMatch[];
  stalenessSignals: StalenessSignal[];
  evidenceCompleteness: {
    comments: CommentsCompleteness;
    changelog: ChangelogCompleteness;
    confluenceDocsAccessible: number;
    confluenceDocsFailed: number;
  };
  unavailableCapabilities: string[];
}

export interface QueryOrganizationalMemoryRequest {
  question: string;
  limit?: number;
  stalenessThresholdDays?: number;
}

export type QueryOrganizationalMemoryResponse =
  | {
      ok: true;
      result: OrganizationalMemoryResult;
    }
  | {
      ok: false;
      error: IssueContextError;
    };

export type IncidentClassificationKind =
  | 'verified_incident_type'
  | 'heuristic_incident_match'
  | 'non_incident';

export interface IncidentTimelineEvent {
  id: string;
  kind: 'status_transition' | 'comment';
  timestamp: string;
  summary: string;
  authorDisplayName?: string | null;
}

export interface IncidentDocMatch {
  entityId: string;
  source: 'jira_issue' | 'jira_comment' | 'confluence_page';
  title: string;
  matchedCues: string[];
  reason: string;
  url?: string;
}

export interface IncidentNeighborhoodImpact {
  available: boolean;
  suspectedFiles: string[];
  directDependents: string[];
  transitiveDependents: string[];
  affectedFiles: string[];
  missingFiles: string[];
  hasCycle: boolean;
  snapshotComplete: boolean;
  truncationReasons: string[];
}

export interface IncidentTriageBrief {
  issueKey: string;
  generatedAt: string;
  snapshotSource?: SnapshotProvenance;
  classification: {
    kind: IncidentClassificationKind;
    isIncidentLike: boolean;
    reasons: string[];
    note: string;
  };
  timeline: IncidentTimelineEvent[];
  runbookMatches: IncidentDocMatch[];
  neighborhoodImpact: IncidentNeighborhoodImpact;
  openBlockers: string[];
  incompleteSubtasks: string[];
  postIncidentDraft: string;
  evidenceCompleteness: {
    changelog: ChangelogCompleteness;
    comments: CommentsCompleteness;
    confluenceDocsAccessible: number;
    confluenceDocsFailed: number;
    repositorySnapshotAvailable: boolean;
  };
  unavailableCapabilities: string[];
}

export interface AnalyzeIncidentRequest {
  suspectedFiles?: string[];
  repositoryId?: string;
  ref?: string;
  useSampleRepository?: boolean;
}

export type AnalyzeIncidentResponse =
  | {
      ok: true;
      brief: IncidentTriageBrief;
    }
  | {
      ok: false;
      error: IssueContextError;
    };
