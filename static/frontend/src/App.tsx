import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { invoke } from '@forge/bridge';
import type { CrossSystemReferenceKind } from '@shared/types';
import { MarkdownPreview } from './MarkdownPreview';
import {
  createPanelController,
  getNextTabId,
  PANEL_TABS,
  type PanelState,
  type TabId,
} from './panelController';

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

export default function App() {
  const controllerRef = useRef<ReturnType<typeof createPanelController> | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createPanelController(invoke);
  }
  const controller = controllerRef.current;

  const [state, setState] = useState<PanelState>(() => controller.getState());
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState);
    controller.mount();
    return unsubscribe;
  }, [controller]);

  const handleTabKeyDown = useCallback(
    (current: TabId, event: KeyboardEvent<HTMLButtonElement>) => {
      const next = getNextTabId(current, event.key);
      if (!next) {
        return;
      }
      event.preventDefault();
      controller.selectTab(next);
      tabRefs.current[next]?.focus();
    },
    [controller]
  );

  const {
    activeTab,
    healthState,
    issueState,
    changedFilesText,
    useSampleRepoForImpact,
    impactState,
    investigationState,
    searchQuery,
    searchState,
    memoryQuestion,
    memoryState,
    suspectedFilesText,
    useSampleRepoForIncident,
    incidentState,
  } = state;

  const fetchHealthStatus = () => controller.fetchHealthStatus();
  const fetchIssueContext = () => controller.fetchIssueContext();
  const fetchInvestigation = () => controller.fetchInvestigation({ force: true });
  const handleAnalyzeImpact = () => controller.analyzeImpact();
  const handleSearchContext = () => controller.searchContext();
  const handleQueryMemory = () => controller.queryMemory();
  const handleAnalyzeIncident = () => controller.analyzeIncident();
  const setChangedFilesText = (value: string) => controller.setChangedFilesText(value);
  const setUseSampleRepoForImpact = (value: boolean) =>
    controller.setUseSampleRepoForImpact(value);
  const setSearchQuery = (value: string) => controller.setSearchQuery(value);
  const setMemoryQuestion = (value: string) => controller.setMemoryQuestion(value);
  const setSuspectedFilesText = (value: string) => controller.setSuspectedFilesText(value);
  const setUseSampleRepoForIncident = (value: boolean) =>
    controller.setUseSampleRepoForIncident(value);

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
        {issueState.kind === 'success' && (
          <div className="issue-header-bar" aria-label="Active Jira issue">
            <div className="issue-header-main">
              <span className="issue-key-badge">{issueState.issue.key}</span>
              <span
                className="issue-header-summary"
                title={issueState.issue.summary || 'Untitled issue'}
              >
                {issueState.issue.summary || 'Untitled issue'}
              </span>
            </div>
            <span className="relation-status">{issueState.issue.status.name}</span>
          </div>
        )}
      </header>

      <nav className="panel-tabs" role="tablist" aria-label="DevContext modules">
        {PANEL_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              className={`panel-tab${isActive ? ' panel-tab-active' : ''}`}
              onClick={() => controller.selectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(tab.id, e)}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {activeTab === 'context' && (
      <section
        id="tabpanel-context"
        role="tabpanel"
        aria-labelledby="tab-context"
        className="status-card"
      >
        <div className="status-card-header">
          <h2 id="issue-context-heading" className="section-title">
            Jira Issue Context
          </h2>
          <div className="badge-group">
            {issueState.kind === 'success' && (
              <span className="issue-key-badge">{issueState.issue.key}</span>
            )}
            <button
              type="button"
              className="secondary-button"
              disabled={issueState.kind === 'loading'}
              onClick={() => void fetchIssueContext()}
            >
              {issueState.kind === 'loading' ? 'Loading…' : 'Refresh'}
            </button>
          </div>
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
      )}

      {activeTab === 'impact' && (
      <section
        id="tabpanel-impact"
        role="tabpanel"
        aria-labelledby="tab-impact"
        className="status-card"
      >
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
                  impactState.brief.snapshotSource === 'sample_demo'
                    ? 'status-degraded'
                    : impactState.brief.insufficientEvidence.snapshotComplete
                      ? 'status-ok'
                      : 'status-degraded'
                }`}
              >
                {!impactState.brief.insufficientEvidence.snapshotAvailable
                  ? 'NO SNAPSHOT'
                  : impactState.brief.snapshotSource === 'sample_demo'
                    ? 'SAMPLE SNAPSHOT (DEMO)'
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
          <label className="demo-toggle-row">
            <input
              type="checkbox"
              checked={useSampleRepoForImpact}
              onChange={(e) => setUseSampleRepoForImpact(e.target.checked)}
            />
            <span>Use built-in sample TypeScript repository (demo mode)</span>
          </label>
          <p className="demo-toggle-note">
            Synthetic demonstration data only (e.g. <code>src/auth/session.ts</code>) — does not
            inspect your actual repository.
          </p>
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
      )}

      {activeTab === 'investigation' && (
      <section
        id="tabpanel-investigation"
        role="tabpanel"
        aria-labelledby="tab-investigation"
        className="status-card"
      >
        <div className="status-card-header">
          <h2 id="investigation-heading" className="section-title">
            Project Investigation &amp; Context Search
          </h2>
          <div className="badge-group">
            {investigationState.kind === 'success' && (
              <>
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
              </>
            )}
            <button
              type="button"
              className="secondary-button"
              disabled={investigationState.kind === 'loading'}
              onClick={() => void controller.fetchInvestigation({ force: true })}
            >
              {investigationState.kind === 'loading' ? 'Loading…' : 'Refresh'}
            </button>
          </div>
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
      )}

      {activeTab === 'memory' && (
      <section
        id="tabpanel-memory"
        role="tabpanel"
        aria-labelledby="tab-memory"
        className="status-card"
      >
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
      )}

      {activeTab === 'incident' && (
      <section
        id="tabpanel-incident"
        role="tabpanel"
        aria-labelledby="tab-incident"
        className="status-card"
      >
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
                  incidentState.brief.snapshotSource === 'sample_demo'
                    ? 'status-degraded'
                    : incidentState.brief.evidenceCompleteness.repositorySnapshotAvailable
                      ? 'status-ok'
                      : 'status-degraded'
                }`}
              >
                {!incidentState.brief.evidenceCompleteness.repositorySnapshotAvailable
                  ? 'NO SNAPSHOT'
                  : incidentState.brief.snapshotSource === 'sample_demo'
                    ? 'SAMPLE SNAPSHOT (DEMO)'
                    : 'SNAPSHOT READY'}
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
          <label className="demo-toggle-row">
            <input
              type="checkbox"
              checked={useSampleRepoForIncident}
              onChange={(e) => setUseSampleRepoForIncident(e.target.checked)}
            />
            <span>Use built-in sample TypeScript repository (demo mode)</span>
          </label>
          <p className="demo-toggle-note">
            Synthetic demonstration data only (e.g. <code>src/auth/session.ts</code>) — does not
            inspect your actual repository.
          </p>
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
              <MarkdownPreview content={incidentState.brief.postIncidentDraft} />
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
      )}

      {activeTab === 'health' && (
      <section
        id="tabpanel-health"
        role="tabpanel"
        aria-labelledby="tab-health"
        className="status-card"
      >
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
              <dd>
                {healthState.data.appVersion}
                {healthState.data.versionSource === 'package_fallback' ? ' (local package)' : ''}
              </dd>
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
      )}
    </main>
  );
}
