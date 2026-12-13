import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type {
  ConfluencePageResult,
  CrossSystemReferenceKind,
  HealthStatusResponse,
  IssueContextResponse,
  NormalizedJiraIssue,
} from '@shared/types';

function formatReferenceKind(kind: CrossSystemReferenceKind): string {
  switch (kind) {
    case 'jira_issue':
      return 'Jira';
    case 'confluence_page':
      return 'Confluence';
    case 'bitbucket_pr':
      return 'Bitbucket PR';
    case 'bitbucket_repo':
      return 'Bitbucket Repo';
    case 'external_link':
      return 'Link';
  }
}

type HealthState =
  | { kind: 'loading' }
  | { kind: 'success'; data: HealthStatusResponse }
  | { kind: 'error'; message: string };

type IssueState =
  | { kind: 'loading' }
  | {
      kind: 'success';
      issue: NormalizedJiraIssue;
      confluencePages: ConfluencePageResult[];
      retrievedAt: string;
    }
  | { kind: 'error'; message: string; code?: string; retryable: boolean };

export default function App() {
  const [healthState, setHealthState] = useState<HealthState>({ kind: 'loading' });
  const [issueState, setIssueState] = useState<IssueState>({ kind: 'loading' });

  const fetchHealthStatus = useCallback(async () => {
    setHealthState({ kind: 'loading' });
    try {
      const response = await invoke<HealthStatusResponse>('getHealthStatus');
      if (!response || typeof response.status !== 'string') {
        throw new Error('Received an unexpected response from the Forge backend.');
      }
      setHealthState({ kind: 'success', data: response });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach the DevContext Forge backend.';
      setHealthState({ kind: 'error', message });
    }
  }, []);

  const fetchIssueContext = useCallback(async () => {
    setIssueState({ kind: 'loading' });
    try {
      const response = await invoke<IssueContextResponse>('getIssueContext');
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected issue context response.');
      }
      if (!response.ok) {
        setIssueState({
          kind: 'error',
          message: response.error.message,
          code: response.error.code,
          retryable: response.error.retryable,
        });
        return;
      }
      setIssueState({
        kind: 'success',
        issue: response.issue,
        confluencePages: response.confluencePages ?? [],
        retrievedAt: response.retrievedAt,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to retrieve Jira issue context.';
      setIssueState({ kind: 'error', message, retryable: true });
    }
  }, []);

  useEffect(() => {
    void fetchHealthStatus();
    void fetchIssueContext();
  }, [fetchHealthStatus, fetchIssueContext]);

  return (
    <main className="panel">
      <header className="panel-header">
        <div className="brand-row">
          <span className="brand-badge" aria-hidden="true">
            DC
          </span>
          <div>
            <h1 className="brand-title">DevContext</h1>
            <p className="brand-subtitle">
              Engineering intelligence connected to your Atlassian workspace.
            </p>
          </div>
        </div>
      </header>

      <section className="status-card" aria-labelledby="issue-context-heading">
        <div className="status-card-header">
          <h2 id="issue-context-heading" className="section-title">
            Jira Issue Context
          </h2>
          {issueState.kind === 'success' && (
            <span className="issue-key-badge">{issueState.issue.key}</span>
          )}
        </div>

        {issueState.kind === 'loading' && (
          <div className="status-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Loading Jira issue context…</span>
          </div>
        )}

        {issueState.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">
              Unable to load issue context{issueState.code ? ` (${issueState.code})` : ''}
            </p>
            <p className="error-detail">{issueState.message}</p>
            {issueState.retryable && (
              <button
                type="button"
                className="retry-button"
                onClick={() => void fetchIssueContext()}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {issueState.kind === 'success' && (
          <div className="issue-context-body">
            <h3 className="issue-summary">{issueState.issue.summary || 'Untitled issue'}</h3>

            <dl className="status-grid">
              <div className="status-item">
                <dt>Status</dt>
                <dd>{issueState.issue.status.name}</dd>
              </div>
              <div className="status-item">
                <dt>Type</dt>
                <dd>{issueState.issue.issueType.name}</dd>
              </div>
              <div className="status-item">
                <dt>Priority</dt>
                <dd>{issueState.issue.priority?.name ?? 'Unassigned'}</dd>
              </div>
              <div className="status-item">
                <dt>Project</dt>
                <dd>
                  {issueState.issue.project
                    ? `${issueState.issue.project.name} (${issueState.issue.project.key})`
                    : 'Unknown'}
                </dd>
              </div>
              <div className="status-item">
                <dt>Assignee</dt>
                <dd>{issueState.issue.assignee?.displayName ?? 'Unassigned'}</dd>
              </div>
              <div className="status-item">
                <dt>Reporter</dt>
                <dd>{issueState.issue.reporter?.displayName ?? 'Unknown'}</dd>
              </div>
              {issueState.issue.parent && (
                <div className="status-item status-item-full">
                  <dt>Parent Issue</dt>
                  <dd>
                    {issueState.issue.parent.key}
                    {issueState.issue.parent.summary ? ` — ${issueState.issue.parent.summary}` : ''}
                    {issueState.issue.parent.status ? ` (${issueState.issue.parent.status})` : ''}
                  </dd>
                </div>
              )}
              <div className="status-item status-item-full">
                <dt>Description</dt>
                <dd>
                  {issueState.issue.description ? (
                    <pre className="issue-description">{issueState.issue.description}</pre>
                  ) : (
                    <span className="empty-state">No description provided on this issue.</span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="sub-section">
              <h4 className="sub-section-title">Linked Issues &amp; Subtasks</h4>
              {issueState.issue.subtasks.length === 0 && issueState.issue.issueLinks.length === 0 ? (
                <p className="empty-state">No linked issues or subtasks.</p>
              ) : (
                <ul className="relation-list">
                  {issueState.issue.subtasks.map((sub) => (
                    <li key={`sub-${sub.key}`} className="relation-item">
                      <span className="relation-tag">Subtask</span>
                      <span className="relation-key">{sub.key}</span>
                      <span className="relation-summary">{sub.summary || 'Untitled'}</span>
                      {sub.status && <span className="relation-status">{sub.status}</span>}
                    </li>
                  ))}
                  {issueState.issue.issueLinks.map((link) => (
                    <li
                      key={`link-${link.id || `${link.direction}-${link.linkedIssue.key}`}`}
                      className="relation-item"
                    >
                      <span className="relation-tag">{link.relationshipLabel}</span>
                      <span className="relation-key">{link.linkedIssue.key}</span>
                      <span className="relation-summary">
                        {link.linkedIssue.summary || 'Untitled'}
                      </span>
                      {link.linkedIssue.status && (
                        <span className="relation-status">{link.linkedIssue.status}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Linked Confluence Docs</h4>
              {issueState.confluencePages.length === 0 ? (
                <p className="empty-state">No linked Confluence documentation detected.</p>
              ) : (
                <ul className="confluence-list">
                  {issueState.confluencePages.map((entry) =>
                    entry.ok ? (
                      <li key={`conf-${entry.page.id}`} className="confluence-card">
                        <div className="confluence-card-header">
                          {entry.page.url ? (
                            <a
                              className="relation-link confluence-title"
                              href={entry.page.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {entry.page.title}
                            </a>
                          ) : (
                            <span className="confluence-title">{entry.page.title}</span>
                          )}
                          {entry.page.versionNumber !== null && (
                            <span className="relation-status">v{entry.page.versionNumber}</span>
                          )}
                        </div>
                        {entry.page.excerpt ? (
                          <pre className="confluence-excerpt">{entry.page.excerpt}</pre>
                        ) : (
                          <p className="empty-state">Page has no readable text content.</p>
                        )}
                      </li>
                    ) : (
                      <li key={`conf-err-${entry.pageId}`} className="confluence-card confluence-error">
                        <span className="error-detail">
                          Unable to load Confluence page {entry.pageId} ({entry.error.code}):{' '}
                          {entry.error.message}
                        </span>
                      </li>
                    )
                  )}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Detected Cross-System References</h4>
              {issueState.issue.references.length === 0 ? (
                <p className="empty-state">No external or cross-system references detected.</p>
              ) : (
                <ul className="relation-list">
                  {issueState.issue.references.map((ref) => (
                    <li key={`${ref.kind}:${ref.identifier}`} className="relation-item">
                      <span className="relation-tag">{formatReferenceKind(ref.kind)}</span>
                      {ref.url ? (
                        <a
                          className="relation-link"
                          href={ref.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {ref.title || ref.identifier}
                        </a>
                      ) : (
                        <span className="relation-key">{ref.identifier}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="status-card" aria-labelledby="health-heading">
        <div className="status-card-header">
          <h2 id="health-heading" className="section-title">
            Application Health &amp; Status
          </h2>
          {healthState.kind === 'success' && (
            <span className={`status-pill status-${healthState.data.status}`}>
              {healthState.data.status.toUpperCase()}
            </span>
          )}
        </div>

        {healthState.kind === 'loading' && (
          <div className="status-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Checking Forge backend status…</span>
          </div>
        )}

        {healthState.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">Backend connection unavailable</p>
            <p className="error-detail">{healthState.message}</p>
            <button
              type="button"
              className="retry-button"
              onClick={() => void fetchHealthStatus()}
            >
              Retry
            </button>
          </div>
        )}

        {healthState.kind === 'success' && (
          <dl className="status-grid">
            <div className="status-item">
              <dt>Application</dt>
              <dd>{healthState.data.appName}</dd>
            </div>
            <div className="status-item">
              <dt>Version</dt>
              <dd>{healthState.data.appVersion}</dd>
            </div>
            <div className="status-item">
              <dt>Checked At</dt>
              <dd>{new Date(healthState.data.timestamp).toLocaleString()}</dd>
            </div>
            <div className="status-item status-item-full">
              <dt>Diagnostics</dt>
              <dd>{healthState.data.message}</dd>
            </div>
          </dl>
        )}
      </section>
    </main>
  );
}
