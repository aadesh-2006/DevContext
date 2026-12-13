import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type {
  AnalyzeChangeImpactResponse,
  AnalyzeIncidentResponse,
  ChangeImpactBrief,
  ConfluencePageResult,
  CrossSystemReferenceKind,
  HealthStatusResponse,
  IncidentTriageBrief,
  InvestigateIssueResponse,
  IssueContextResponse,
  NormalizedJiraIssue,
  OrganizationalMemoryResult,
  ProjectInvestigationBrief,
  ProjectSearchHit,
  QueryOrganizationalMemoryResponse,
  SearchProjectContextResponse,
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

type ImpactState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; brief: ChangeImpactBrief }
  | { kind: 'error'; message: string; code?: string };

type InvestigationState =
  | { kind: 'loading' }
  | { kind: 'success'; brief: ProjectInvestigationBrief }
  | { kind: 'error'; message: string; code?: string };

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | {
      kind: 'success';
      query: string;
      results: ProjectSearchHit[];
      repositorySnapshotAvailable: boolean;
      notes: string[];
    }
  | { kind: 'error'; message: string; code?: string };

type MemoryState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; result: OrganizationalMemoryResult }
  | { kind: 'error'; message: string; code?: string };

type IncidentState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; brief: IncidentTriageBrief }
  | { kind: 'error'; message: string; code?: string };

function parseChangedFilesInput(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export default function App() {
  const [healthState, setHealthState] = useState<HealthState>({ kind: 'loading' });
  const [issueState, setIssueState] = useState<IssueState>({ kind: 'loading' });
  const [changedFilesText, setChangedFilesText] = useState('');
  const [impactState, setImpactState] = useState<ImpactState>({ kind: 'idle' });
  const [investigationState, setInvestigationState] = useState<InvestigationState>({
    kind: 'loading',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchState, setSearchState] = useState<SearchState>({ kind: 'idle' });
  const [memoryQuestion, setMemoryQuestion] = useState('');
  const [memoryState, setMemoryState] = useState<MemoryState>({ kind: 'idle' });
  const [suspectedFilesText, setSuspectedFilesText] = useState('');
  const [incidentState, setIncidentState] = useState<IncidentState>({ kind: 'idle' });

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

  const fetchInvestigation = useCallback(async () => {
    setInvestigationState({ kind: 'loading' });
    try {
      const response = await invoke<InvestigateIssueResponse>('investigateIssueContext', {});
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected investigation response.');
      }
      if (!response.ok) {
        setInvestigationState({
          kind: 'error',
          code: response.error.code,
          message: response.error.message,
        });
        return;
      }
      setInvestigationState({ kind: 'success', brief: response.brief });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to run project investigation.';
      setInvestigationState({ kind: 'error', message });
    }
  }, []);

  useEffect(() => {
    void fetchHealthStatus();
    void fetchIssueContext();
    void fetchInvestigation();
  }, [fetchHealthStatus, fetchIssueContext, fetchInvestigation]);

  const handleSearchContext = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchState({
        kind: 'error',
        code: 'INVALID_CONTEXT',
        message: 'Enter a keyword to search Jira and Confluence context.',
      });
      return;
    }

    setSearchState({ kind: 'loading' });
    try {
      const response = await invoke<SearchProjectContextResponse>('searchProjectContext', {
        query: trimmed,
      });
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected search response.');
      }
      if (!response.ok) {
        setSearchState({
          kind: 'error',
          code: response.error.code,
          message: response.error.message,
        });
        return;
      }
      setSearchState({
        kind: 'success',
        query: response.query,
        results: response.results,
        repositorySnapshotAvailable: response.repositorySnapshotAvailable,
        notes: response.notes,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to search project context.';
      setSearchState({ kind: 'error', message });
    }
  }, [searchQuery]);

  const handleQueryMemory = useCallback(async () => {
    const trimmed = memoryQuestion.trim();
    if (!trimmed) {
      setMemoryState({
        kind: 'error',
        code: 'INVALID_CONTEXT',
        message: 'Enter a question about decisions, rationale, or historical context.',
      });
      return;
    }

    setMemoryState({ kind: 'loading' });
    try {
      const response = await invoke<QueryOrganizationalMemoryResponse>(
        'queryOrganizationalMemory',
        { question: trimmed }
      );
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected organizational memory response.');
      }
      if (!response.ok) {
        setMemoryState({
          kind: 'error',
          code: response.error.code,
          message: response.error.message,
        });
        return;
      }
      setMemoryState({ kind: 'success', result: response.result });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to query organizational memory.';
      setMemoryState({ kind: 'error', message });
    }
  }, [memoryQuestion]);

  const handleAnalyzeIncident = useCallback(async () => {
    const suspectedFiles = parseChangedFilesInput(suspectedFilesText);
    setIncidentState({ kind: 'loading' });
    try {
      const response = await invoke<AnalyzeIncidentResponse>('analyzeIncidentContext', {
        suspectedFiles,
      });
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected incident triage response.');
      }
      if (!response.ok) {
        setIncidentState({
          kind: 'error',
          code: response.error.code,
          message: response.error.message,
        });
        return;
      }
      setIncidentState({ kind: 'success', brief: response.brief });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to analyze incident context.';
      setIncidentState({ kind: 'error', message });
    }
  }, [suspectedFilesText]);

  const handleAnalyzeImpact = useCallback(async () => {
    const changedFiles = parseChangedFilesInput(changedFilesText);
    if (changedFiles.length === 0) {
      setImpactState({
        kind: 'error',
        code: 'INVALID_CONTEXT',
        message: 'Enter at least one changed file path (comma or newline separated).',
      });
      return;
    }

    setImpactState({ kind: 'loading' });
    try {
      const response = await invoke<AnalyzeChangeImpactResponse>('analyzeChangeImpact', {
        changedFiles,
      });
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected change impact response.');
      }
      if (!response.ok) {
        setImpactState({
          kind: 'error',
          code: response.error.code,
          message: response.error.message,
        });
        return;
      }
      setImpactState({ kind: 'success', brief: response.brief });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to run change impact analysis.';
      setImpactState({ kind: 'error', message });
    }
  }, [changedFilesText]);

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

      <section className="status-card" aria-labelledby="impact-heading">
        <div className="status-card-header">
          <h2 id="impact-heading" className="section-title">
            Change Impact Intelligence
          </h2>
          {impactState.kind === 'success' && (
            <div className="badge-group">
              {impactState.brief.confirmedImpact.riskLevel && (
                <span
                  className={`status-pill risk-${impactState.brief.confirmedImpact.riskLevel}`}
                >
                  STRUCTURAL RISK: {impactState.brief.confirmedImpact.riskLevel.toUpperCase()}
                </span>
              )}
              <span
                className={`status-pill ${
                  impactState.brief.insufficientEvidence.snapshotComplete
                    ? 'status-ok'
                    : 'status-degraded'
                }`}
              >
                {!impactState.brief.insufficientEvidence.snapshotAvailable
                  ? 'NO SNAPSHOT'
                  : impactState.brief.insufficientEvidence.snapshotComplete
                    ? 'COMPLETE SNAPSHOT'
                    : 'PARTIAL SNAPSHOT'}
              </span>
            </div>
          )}
        </div>

        <div className="impact-form">
          <label htmlFor="changed-files-input" className="impact-label">
            Changed file paths (one per line or comma-separated)
          </label>
          <textarea
            id="changed-files-input"
            className="impact-textarea"
            rows={3}
            placeholder="src/auth/session.ts&#10;shared/types.ts"
            value={changedFilesText}
            onChange={(e) => setChangedFilesText(e.target.value)}
          />
          <div className="impact-actions">
            <button
              type="button"
              className="primary-button"
              disabled={impactState.kind === 'loading'}
              onClick={() => void handleAnalyzeImpact()}
            >
              {impactState.kind === 'loading' ? 'Analyzing…' : 'Analyze Impact'}
            </button>
          </div>
        </div>

        {impactState.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">
              Impact analysis unavailable{impactState.code ? ` (${impactState.code})` : ''}
            </p>
            <p className="error-detail">{impactState.message}</p>
          </div>
        )}

        {impactState.kind === 'success' && (
          <div className="impact-brief">
            <p className="heuristic-note">
              Structural risk reflects dependency fan-out and cycles only — not a statistical
              prediction of regression.
            </p>

            <div className="sub-section">
              <h4 className="sub-section-title">Confirmed Structural Impact</h4>
              {!impactState.brief.confirmedImpact.available ? (
                <p className="empty-state">
                  No repository snapshot is connected; structural dependencies could not be
                  computed.
                </p>
              ) : (
                <div className="impact-details">
                  <p className="impact-metric">
                    Direct dependents: {impactState.brief.confirmedImpact.directDependents.length} |{' '}
                    Transitive dependents:{' '}
                    {impactState.brief.confirmedImpact.transitiveDependents.length}
                    {impactState.brief.confirmedImpact.hasCycle ? ' | Cycle detected' : ''}
                  </p>
                  {impactState.brief.confirmedImpact.affectedFiles.length > 0 ? (
                    <ul className="relation-list">
                      {impactState.brief.confirmedImpact.affectedFiles.map((filePath) => (
                        <li key={`dep-${filePath}`} className="relation-item">
                          <span className="relation-tag">Affected</span>
                          <span className="relation-key">{filePath}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-state">No downstream dependent files detected.</p>
                  )}
                </div>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Possible Documentation Matches (Lexical)</h4>
              {impactState.brief.possibleDocMatches.length === 0 ? (
                <p className="empty-state">No lexical documentation matches found.</p>
              ) : (
                <ul className="relation-list">
                  {impactState.brief.possibleDocMatches.map((match) => (
                    <li key={`doc-${match.filePath}`} className="relation-item">
                      <span className="relation-tag">{match.role}</span>
                      <span className="relation-key">{match.filePath}</span>
                      <span className="relation-summary">
                        tokens: {match.matchedTokens.join(', ')} (
                        {match.matchedEntities.map((e) => e.title).join('; ')})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Evidence Completeness &amp; Warnings</h4>
              {impactState.brief.insufficientEvidence.missingChangedFiles.length > 0 && (
                <p className="empty-state">
                  Missing from snapshot:{' '}
                  {impactState.brief.insufficientEvidence.missingChangedFiles.join(', ')}
                </p>
              )}
              {impactState.brief.insufficientEvidence.notes.map((note, idx) => (
                <p key={`note-${idx}`} className="empty-state">
                  {note}
                </p>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="status-card" aria-labelledby="investigation-heading">
        <div className="status-card-header">
          <h2 id="investigation-heading" className="section-title">
            Project Investigation &amp; Context Search
          </h2>
          {investigationState.kind === 'success' && (
            <div className="badge-group">
              <span
                className={`status-pill inv-${investigationState.brief.investigationStatus}`}
              >
                {investigationState.brief.investigationStatus.replace('_', ' ').toUpperCase()}
              </span>
              <span
                className={`status-pill ${
                  investigationState.brief.evidenceCompleteness.changelog === 'COMPLETE'
                    ? 'status-ok'
                    : 'status-degraded'
                }`}
              >
                CHANGELOG: {investigationState.brief.evidenceCompleteness.changelog}
              </span>
            </div>
          )}
        </div>

        {investigationState.kind === 'loading' && (
          <div className="status-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Investigating workflow signals and timeline…</span>
          </div>
        )}

        {investigationState.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">
              Project investigation unavailable
              {investigationState.code ? ` (${investigationState.code})` : ''}
            </p>
            <p className="error-detail">{investigationState.message}</p>
            <button
              type="button"
              className="retry-button"
              onClick={() => void fetchInvestigation()}
            >
              Retry
            </button>
          </div>
        )}

        {investigationState.kind === 'success' && (
          <div className="impact-brief">
            <p className="heuristic-note">{investigationState.brief.statusReason}</p>

            <div className="sub-section">
              <h4 className="sub-section-title">Bottleneck &amp; Risk Signals</h4>
              {investigationState.brief.signals.length === 0 ? (
                <p className="empty-state">No workflow or documentation signals detected.</p>
              ) : (
                <ul className="relation-list">
                  {investigationState.brief.signals.map((sig, idx) => (
                    <li key={`${sig.kind}-${idx}`} className="relation-item">
                      <span className={`relation-tag sev-${sig.severity}`}>
                        {sig.severity.toUpperCase()}
                      </span>
                      <span className="relation-key">{sig.title}</span>
                      <span className="relation-summary">{sig.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Status Transition Timeline</h4>
              {investigationState.brief.timeline.length === 0 ? (
                <p className="empty-state">No status transitions recorded in available changelog.</p>
              ) : (
                <ul className="relation-list">
                  {investigationState.brief.timeline.map((tr) => (
                    <li key={tr.id} className="relation-item">
                      <span className="relation-tag">
                        {tr.fromStatus ?? 'Created'} → {tr.toStatus}
                      </span>
                      <span className="relation-summary">
                        {new Date(tr.changedAt).toLocaleString()}
                        {tr.authorDisplayName ? ` (${tr.authorDisplayName})` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {investigationState.brief.unavailableCapabilities.length > 0 && (
              <div className="sub-section">
                <h4 className="sub-section-title">Unavailable Capabilities</h4>
                {investigationState.brief.unavailableCapabilities.map((cap, idx) => (
                  <p key={`cap-${idx}`} className="empty-state">
                    {cap}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="sub-section search-section">
          <h4 className="sub-section-title">Investigate Context Search</h4>
          <div className="search-row">
            <input
              type="text"
              className="search-input"
              aria-label="Search project context"
              placeholder="Search Jira issue, Confluence docs, or code…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="button"
              className="primary-button"
              disabled={searchState.kind === 'loading'}
              onClick={() => void handleSearchContext()}
            >
              {searchState.kind === 'loading' ? 'Searching…' : 'Search'}
            </button>
          </div>

          {searchState.kind === 'error' && (
            <div className="status-error search-feedback" role="alert">
              <p className="error-detail">{searchState.message}</p>
            </div>
          )}

          {searchState.kind === 'success' && (
            <div className="search-results">
              {searchState.notes.map((note, idx) => (
                <p key={`snote-${idx}`} className="empty-state">
                  {note}
                </p>
              ))}
              {searchState.results.length === 0 ? (
                <p className="empty-state">
                  No matching context chunks found for &ldquo;{searchState.query}&rdquo;.
                </p>
              ) : (
                <ul className="confluence-list">
                  {searchState.results.map((hit) => (
                    <li key={hit.chunkId} className="confluence-card">
                      <div className="confluence-card-header">
                        {hit.url ? (
                          <a
                            className="relation-link confluence-title"
                            href={hit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {hit.title}
                          </a>
                        ) : (
                          <span className="confluence-title">{hit.title}</span>
                        )}
                        <span className="relation-status">{hit.source}</span>
                      </div>
                      <p className="heuristic-note">
                        Matched: {hit.matchedTokens.join(', ')} (score {hit.score})
                      </p>
                      <p className="confluence-excerpt">{hit.snippet}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="status-card" aria-labelledby="memory-heading">
        <div className="status-card-header">
          <h2 id="memory-heading" className="section-title">
            Organizational Memory
          </h2>
          {memoryState.kind === 'success' && (
            <span
              className={`status-pill ${
                memoryState.result.evidenceCompleteness.comments === 'COMPLETE'
                  ? 'status-ok'
                  : 'status-degraded'
              }`}
            >
              COMMENTS: {memoryState.result.evidenceCompleteness.comments}
            </span>
          )}
        </div>

        <div className="search-row">
          <input
            type="text"
            className="search-input"
            aria-label="Ask organizational memory"
            placeholder="Why was this built this way? (e.g., Forge, token refresh)"
            value={memoryQuestion}
            onChange={(e) => setMemoryQuestion(e.target.value)}
          />
          <button
            type="button"
            className="primary-button"
            disabled={memoryState.kind === 'loading'}
            onClick={() => void handleQueryMemory()}
          >
            {memoryState.kind === 'loading' ? 'Querying…' : 'Ask Memory'}
          </button>
        </div>

        {memoryState.kind === 'error' && (
          <div className="status-error search-feedback" role="alert">
            <p className="error-title">
              Organizational memory unavailable
              {memoryState.code ? ` (${memoryState.code})` : ''}
            </p>
            <p className="error-detail">{memoryState.message}</p>
          </div>
        )}

        {memoryState.kind === 'success' && (
          <div className="impact-brief">
            <p className="heuristic-note">{memoryState.result.message}</p>

            <div className="sub-section">
              <h4 className="sub-section-title">Cited Evidence Snippets</h4>
              {!memoryState.result.hasRelevantEvidence ? (
                <p className="empty-state">
                  No relevant citations found in Jira issue, comments, or linked Confluence docs.
                </p>
              ) : (
                <ul className="confluence-list">
                  {memoryState.result.citations.map((cit) => (
                    <li key={cit.chunkId} className="confluence-card">
                      <div className="confluence-card-header">
                        {cit.url ? (
                          <a
                            className="relation-link confluence-title"
                            href={cit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {cit.title}
                          </a>
                        ) : (
                          <span className="confluence-title">{cit.title}</span>
                        )}
                        <span className="relation-status">{cit.source}</span>
                      </div>
                      <p className="heuristic-note">
                        {cit.authorDisplayName ? `By ${cit.authorDisplayName} | ` : ''}
                        {cit.timestamp ? `${new Date(cit.timestamp).toLocaleString()} | ` : ''}
                        Matched: {cit.matchedTokens.join(', ')}
                      </p>
                      <p className="confluence-excerpt">{cit.snippet}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {memoryState.result.decisionCues.length > 0 && (
              <div className="sub-section">
                <h4 className="sub-section-title">Decision-Cue Indicators (Heuristic)</h4>
                <ul className="relation-list">
                  {memoryState.result.decisionCues.map((cue) => (
                    <li key={`cue-${cue.entityId}`} className="relation-item">
                      <span className="relation-tag">{cue.cueTerms.join(', ')}</span>
                      <span className="relation-key">{cue.title}</span>
                      <span className="relation-summary">{cue.excerpt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {memoryState.result.stalenessSignals.length > 0 && (
              <div className="sub-section">
                <h4 className="sub-section-title">Documentation Staleness Signals</h4>
                <ul className="relation-list">
                  {memoryState.result.stalenessSignals.map((sig) => (
                    <li key={`stale-${sig.pageId}`} className="relation-item">
                      <span className="relation-tag">{sig.elapsedDays}d older</span>
                      <span className="relation-key">{sig.pageTitle}</span>
                      <span className="relation-summary">{sig.note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="sub-section">
              <h4 className="sub-section-title">Unavailable Capabilities</h4>
              {memoryState.result.unavailableCapabilities.map((cap, idx) => (
                <p key={`mcap-${idx}`} className="empty-state">
                  {cap}
                </p>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="status-card" aria-labelledby="incident-heading">
        <div className="status-card-header">
          <h2 id="incident-heading" className="section-title">
            Incident Intelligence
          </h2>
          {incidentState.kind === 'success' && (
            <div className="badge-group">
              <span
                className={`status-pill ${
                  incidentState.brief.classification.kind === 'verified_incident_type'
                    ? 'risk-high'
                    : incidentState.brief.classification.kind === 'heuristic_incident_match'
                      ? 'status-degraded'
                      : 'status-ok'
                }`}
              >
                {incidentState.brief.classification.kind.replace(/_/g, ' ').toUpperCase()}
              </span>
              <span
                className={`status-pill ${
                  incidentState.brief.evidenceCompleteness.repositorySnapshotAvailable
                    ? 'status-ok'
                    : 'status-degraded'
                }`}
              >
                {incidentState.brief.evidenceCompleteness.repositorySnapshotAvailable
                  ? 'SNAPSHOT READY'
                  : 'NO SNAPSHOT'}
              </span>
            </div>
          )}
        </div>

        <div className="impact-form">
          <label htmlFor="suspected-files-input" className="impact-label">
            Optional suspected file paths (one per line or comma-separated)
          </label>
          <textarea
            id="suspected-files-input"
            className="impact-textarea"
            rows={2}
            placeholder="src/auth/session.ts"
            value={suspectedFilesText}
            onChange={(e) => setSuspectedFilesText(e.target.value)}
          />
          <div className="impact-actions">
            <button
              type="button"
              className="primary-button"
              disabled={incidentState.kind === 'loading'}
              onClick={() => void handleAnalyzeIncident()}
            >
              {incidentState.kind === 'loading' ? 'Analyzing…' : 'Analyze Incident'}
            </button>
          </div>
        </div>

        {incidentState.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">
              Incident analysis unavailable
              {incidentState.code ? ` (${incidentState.code})` : ''}
            </p>
            <p className="error-detail">{incidentState.message}</p>
          </div>
        )}

        {incidentState.kind === 'success' && (
          <div className="impact-brief">
            <p className="heuristic-note">{incidentState.brief.classification.note}</p>

            <div className="sub-section">
              <h4 className="sub-section-title">Runbook &amp; Postmortem Matches</h4>
              {incidentState.brief.runbookMatches.length === 0 ? (
                <p className="empty-state">No runbook or postmortem matches found.</p>
              ) : (
                <ul className="relation-list">
                  {incidentState.brief.runbookMatches.map((doc) => (
                    <li key={`inc-${doc.entityId}`} className="relation-item">
                      <span className="relation-tag">{doc.matchedCues.join(', ')}</span>
                      {doc.url ? (
                        <a
                          className="relation-link"
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {doc.title}
                        </a>
                      ) : (
                        <span className="relation-key">{doc.title}</span>
                      )}
                      <span className="relation-summary">{doc.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Incident Timeline</h4>
              {incidentState.brief.timeline.length === 0 ? (
                <p className="empty-state">No status transitions or comments available.</p>
              ) : (
                <ul className="relation-list">
                  {incidentState.brief.timeline.map((ev) => (
                    <li key={ev.id} className="relation-item">
                      <span className="relation-tag">{ev.kind}</span>
                      <span className="relation-summary">
                        {new Date(ev.timestamp).toLocaleString()} — {ev.summary}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Dependency Neighborhood</h4>
              {!incidentState.brief.neighborhoodImpact.available ? (
                <p className="empty-state">
                  Repository snapshot unavailable; dependency neighborhood cannot be computed.
                </p>
              ) : (
                <p className="impact-metric">
                  Affected downstream modules:{' '}
                  {incidentState.brief.neighborhoodImpact.affectedFiles.length > 0
                    ? incidentState.brief.neighborhoodImpact.affectedFiles.join(', ')
                    : 'None detected'}
                </p>
              )}
            </div>

            <div className="sub-section">
              <h4 className="sub-section-title">Post-Incident Triage Draft</h4>
              <pre className="issue-description">{incidentState.brief.postIncidentDraft}</pre>
            </div>

            {incidentState.brief.unavailableCapabilities.length > 0 && (
              <div className="sub-section">
                <h4 className="sub-section-title">Unavailable Capabilities</h4>
                {incidentState.brief.unavailableCapabilities.map((cap, idx) => (
                  <p key={`icap-${idx}`} className="empty-state">
                    {cap}
                  </p>
                ))}
              </div>
            )}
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
