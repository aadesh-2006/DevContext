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
}

export interface IssueContextError {
  code: IntegrationErrorCode;
  message: string;
  retryable: boolean;
}

export type IssueContextResponse =
  | {
      ok: true;
      issue: NormalizedJiraIssue;
      retrievedAt: string;
    }
  | {
      ok: false;
      error: IssueContextError;
    };
