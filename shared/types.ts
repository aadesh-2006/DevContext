/**
 * Shared types between the Forge TypeScript backend and React Custom UI frontend.
 */

export type HealthStatus = 'ok' | 'degraded' | 'error';

export interface HealthStatusResponse {
  appName: string;
  appVersion: string;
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

export interface AnalyzeChangeImpactRequest {
  changedFiles: string[];
  repositoryId?: string;
  ref?: string;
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
