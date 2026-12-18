import type {
  AnalyzeChangeImpactResponse,
  AnalyzeIncidentResponse,
  ChangeImpactBrief,
  ConfluencePageResult,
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
} from '../../../shared/types';

export type TabId =
  | 'context'
  | 'impact'
  | 'investigation'
  | 'memory'
  | 'incident'
  | 'health';

export const PANEL_TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'context', label: 'Context' },
  { id: 'impact', label: 'Impact' },
  { id: 'investigation', label: 'Investigation' },
  { id: 'memory', label: 'Memory' },
  { id: 'incident', label: 'Incident' },
  { id: 'health', label: 'Health' },
];

export type HealthState =
  | { kind: 'loading' }
  | { kind: 'success'; data: HealthStatusResponse }
  | { kind: 'error'; message: string };

export type IssueState =
  | { kind: 'loading' }
  | {
      kind: 'success';
      issue: NormalizedJiraIssue;
      confluencePages: ConfluencePageResult[];
      retrievedAt: string;
    }
  | { kind: 'error'; message: string; code?: string; retryable: boolean };

export type ImpactState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; brief: ChangeImpactBrief }
  | { kind: 'error'; message: string; code?: string };

export type InvestigationState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; brief: ProjectInvestigationBrief }
  | { kind: 'error'; message: string; code?: string };

export type SearchState =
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

export type MemoryState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; result: OrganizationalMemoryResult }
  | { kind: 'error'; message: string; code?: string };

export type IncidentState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; brief: IncidentTriageBrief }
  | { kind: 'error'; message: string; code?: string };

export interface PanelState {
  activeTab: TabId;
  issueKey: string | null;
  issueEpoch: number;
  healthState: HealthState;
  issueState: IssueState;
  changedFilesText: string;
  useSampleRepoForImpact: boolean;
  impactState: ImpactState;
  investigationState: InvestigationState;
  searchQuery: string;
  searchState: SearchState;
  memoryQuestion: string;
  memoryState: MemoryState;
  suspectedFilesText: string;
  useSampleRepoForIncident: boolean;
  incidentState: IncidentState;
}

export type BridgeInvoker = <T>(
  functionKey: string,
  payload?: Record<string, unknown>
) => Promise<T>;

export function parseChangedFilesInput(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Computes the next tab ID for WAI-ARIA horizontal tablist keyboard navigation.
 */
export function getNextTabId(current: TabId, key: string): TabId | null {
  const index = PANEL_TABS.findIndex((t) => t.id === current);
  if (index === -1) {
    return null;
  }

  switch (key) {
    case 'ArrowRight':
      return PANEL_TABS[(index + 1) % PANEL_TABS.length].id;
    case 'ArrowLeft':
      return PANEL_TABS[(index - 1 + PANEL_TABS.length) % PANEL_TABS.length].id;
    case 'Home':
      return PANEL_TABS[0].id;
    case 'End':
      return PANEL_TABS[PANEL_TABS.length - 1].id;
    default:
      return null;
  }
}

export function createInitialPanelState(): PanelState {
  return {
    activeTab: 'context',
    issueKey: null,
    issueEpoch: 0,
    healthState: { kind: 'loading' },
    issueState: { kind: 'loading' },
    changedFilesText: '',
    useSampleRepoForImpact: false,
    impactState: { kind: 'idle' },
    investigationState: { kind: 'idle' },
    searchQuery: '',
    searchState: { kind: 'idle' },
    memoryQuestion: '',
    memoryState: { kind: 'idle' },
    suspectedFilesText: '',
    useSampleRepoForIncident: false,
    incidentState: { kind: 'idle' },
  };
}

export function createPanelController(invokeFn: BridgeInvoker) {
  let state = createInitialPanelState();
  const listeners = new Set<(next: PanelState) => void>();

  const inFlight = {
    health: false,
    issue: false,
    investigation: false,
    search: false,
    impact: false,
    memory: false,
    incident: false,
  };

  const requestSeq = {
    health: 0,
    issue: 0,
    investigation: 0,
    search: 0,
    impact: 0,
    memory: 0,
    incident: 0,
  };

  function emit(patch: Partial<PanelState>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) {
      listener(state);
    }
  }

  function subscribe(listener: (next: PanelState) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getState(): PanelState {
    return state;
  }

  async function fetchHealthStatus(): Promise<void> {
    if (inFlight.health) {
      return;
    }
    inFlight.health = true;
    const reqId = ++requestSeq.health;
    emit({ healthState: { kind: 'loading' } });

    try {
      const response = await invokeFn<HealthStatusResponse>('getHealthStatus');
      if (reqId !== requestSeq.health) {
        return;
      }
      if (!response || typeof response.status !== 'string') {
        throw new Error('Received an unexpected response from the Forge backend.');
      }
      emit({ healthState: { kind: 'success', data: response } });
    } catch (err) {
      if (reqId !== requestSeq.health) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach the DevContext Forge backend.';
      emit({ healthState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.health) {
        inFlight.health = false;
      }
    }
  }

  async function fetchIssueContext(): Promise<void> {
    if (inFlight.issue) {
      return;
    }
    inFlight.issue = true;
    const reqId = ++requestSeq.issue;
    emit({ issueState: { kind: 'loading' } });

    try {
      const response = await invokeFn<IssueContextResponse>('getIssueContext');
      if (reqId !== requestSeq.issue) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected issue context response.');
      }
      if (!response.ok) {
        emit({
          issueState: {
            kind: 'error',
            message: response.error.message,
            code: response.error.code,
            retryable: response.error.retryable,
          },
        });
        return;
      }

      const nextKey = response.issue.key;
      const issueChanged = state.issueKey !== null && state.issueKey !== nextKey;

      if (issueChanged) {
        // Bump epoch and reset issue-scoped module states so stale responses cannot bleed across issues.
        inFlight.investigation = false;
        inFlight.search = false;
        inFlight.impact = false;
        inFlight.memory = false;
        inFlight.incident = false;
        emit({
          issueKey: nextKey,
          issueEpoch: state.issueEpoch + 1,
          issueState: {
            kind: 'success',
            issue: response.issue,
            confluencePages: response.confluencePages ?? [],
            retrievedAt: response.retrievedAt,
          },
          changedFilesText: '',
          useSampleRepoForImpact: false,
          impactState: { kind: 'idle' },
          investigationState: { kind: 'idle' },
          searchQuery: '',
          searchState: { kind: 'idle' },
          memoryQuestion: '',
          memoryState: { kind: 'idle' },
          suspectedFilesText: '',
          useSampleRepoForIncident: false,
          incidentState: { kind: 'idle' },
        });
      } else {
        emit({
          issueKey: nextKey,
          issueState: {
            kind: 'success',
            issue: response.issue,
            confluencePages: response.confluencePages ?? [],
            retrievedAt: response.retrievedAt,
          },
        });
      }
    } catch (err) {
      if (reqId !== requestSeq.issue) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to retrieve Jira issue context.';
      emit({ issueState: { kind: 'error', message, retryable: true } });
    } finally {
      if (reqId === requestSeq.issue) {
        inFlight.issue = false;
      }
    }
  }

  async function fetchInvestigation(options: { force?: boolean } = {}): Promise<void> {
    if (inFlight.investigation) {
      return;
    }
    if (!options.force && state.investigationState.kind === 'success') {
      return;
    }

    inFlight.investigation = true;
    const reqId = ++requestSeq.investigation;
    const epoch = state.issueEpoch;
    emit({ investigationState: { kind: 'loading' } });

    try {
      const response = await invokeFn<InvestigateIssueResponse>('investigateIssueContext', {});
      if (reqId !== requestSeq.investigation || epoch !== state.issueEpoch) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected investigation response.');
      }
      if (!response.ok) {
        emit({
          investigationState: {
            kind: 'error',
            code: response.error.code,
            message: response.error.message,
          },
        });
        return;
      }
      emit({ investigationState: { kind: 'success', brief: response.brief } });
    } catch (err) {
      if (reqId !== requestSeq.investigation || epoch !== state.issueEpoch) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to run project investigation.';
      emit({ investigationState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.investigation) {
        inFlight.investigation = false;
      }
    }
  }

  async function searchContext(): Promise<void> {
    if (inFlight.search) {
      return;
    }
    const trimmed = state.searchQuery.trim();
    if (!trimmed) {
      emit({
        searchState: {
          kind: 'error',
          code: 'INVALID_CONTEXT',
          message: 'Enter a keyword to search Jira and Confluence context.',
        },
      });
      return;
    }

    inFlight.search = true;
    const reqId = ++requestSeq.search;
    const epoch = state.issueEpoch;
    emit({ searchState: { kind: 'loading' } });

    try {
      const response = await invokeFn<SearchProjectContextResponse>('searchProjectContext', {
        query: trimmed,
      });
      if (reqId !== requestSeq.search || epoch !== state.issueEpoch) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected search response.');
      }
      if (!response.ok) {
        emit({
          searchState: {
            kind: 'error',
            code: response.error.code,
            message: response.error.message,
          },
        });
        return;
      }
      emit({
        searchState: {
          kind: 'success',
          query: response.query,
          results: response.results,
          repositorySnapshotAvailable: response.repositorySnapshotAvailable,
          notes: response.notes,
        },
      });
    } catch (err) {
      if (reqId !== requestSeq.search || epoch !== state.issueEpoch) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to search project context.';
      emit({ searchState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.search) {
        inFlight.search = false;
      }
    }
  }

  async function queryMemory(): Promise<void> {
    if (inFlight.memory) {
      return;
    }
    const trimmed = state.memoryQuestion.trim();
    if (!trimmed) {
      emit({
        memoryState: {
          kind: 'error',
          code: 'INVALID_CONTEXT',
          message: 'Enter a question about decisions, rationale, or historical context.',
        },
      });
      return;
    }

    inFlight.memory = true;
    const reqId = ++requestSeq.memory;
    const epoch = state.issueEpoch;
    emit({ memoryState: { kind: 'loading' } });

    try {
      const response = await invokeFn<QueryOrganizationalMemoryResponse>(
        'queryOrganizationalMemory',
        { question: trimmed }
      );
      if (reqId !== requestSeq.memory || epoch !== state.issueEpoch) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected organizational memory response.');
      }
      if (!response.ok) {
        emit({
          memoryState: {
            kind: 'error',
            code: response.error.code,
            message: response.error.message,
          },
        });
        return;
      }
      emit({ memoryState: { kind: 'success', result: response.result } });
    } catch (err) {
      if (reqId !== requestSeq.memory || epoch !== state.issueEpoch) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to query organizational memory.';
      emit({ memoryState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.memory) {
        inFlight.memory = false;
      }
    }
  }

  async function analyzeIncident(): Promise<void> {
    if (inFlight.incident) {
      return;
    }
    const suspectedFiles = parseChangedFilesInput(state.suspectedFilesText);

    inFlight.incident = true;
    const reqId = ++requestSeq.incident;
    const epoch = state.issueEpoch;
    emit({ incidentState: { kind: 'loading' } });

    try {
      const response = await invokeFn<AnalyzeIncidentResponse>('analyzeIncidentContext', {
        suspectedFiles,
        useSampleRepository: state.useSampleRepoForIncident,
      });
      if (reqId !== requestSeq.incident || epoch !== state.issueEpoch) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected incident triage response.');
      }
      if (!response.ok) {
        emit({
          incidentState: {
            kind: 'error',
            code: response.error.code,
            message: response.error.message,
          },
        });
        return;
      }
      emit({ incidentState: { kind: 'success', brief: response.brief } });
    } catch (err) {
      if (reqId !== requestSeq.incident || epoch !== state.issueEpoch) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to analyze incident context.';
      emit({ incidentState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.incident) {
        inFlight.incident = false;
      }
    }
  }

  async function analyzeImpact(): Promise<void> {
    if (inFlight.impact) {
      return;
    }
    const changedFiles = parseChangedFilesInput(state.changedFilesText);
    if (changedFiles.length === 0) {
      emit({
        impactState: {
          kind: 'error',
          code: 'INVALID_CONTEXT',
          message: 'Enter at least one changed file path (comma or newline separated).',
        },
      });
      return;
    }

    inFlight.impact = true;
    const reqId = ++requestSeq.impact;
    const epoch = state.issueEpoch;
    emit({ impactState: { kind: 'loading' } });

    try {
      const response = await invokeFn<AnalyzeChangeImpactResponse>('analyzeChangeImpact', {
        changedFiles,
        useSampleRepository: state.useSampleRepoForImpact,
      });
      if (reqId !== requestSeq.impact || epoch !== state.issueEpoch) {
        return;
      }
      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('Received an unexpected change impact response.');
      }
      if (!response.ok) {
        emit({
          impactState: {
            kind: 'error',
            code: response.error.code,
            message: response.error.message,
          },
        });
        return;
      }
      emit({ impactState: { kind: 'success', brief: response.brief } });
    } catch (err) {
      if (reqId !== requestSeq.impact || epoch !== state.issueEpoch) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to analyze change impact.';
      emit({ impactState: { kind: 'error', message } });
    } finally {
      if (reqId === requestSeq.impact) {
        inFlight.impact = false;
      }
    }
  }

  function selectTab(tabId: TabId): void {
    emit({ activeTab: tabId });
    if (tabId === 'investigation' && state.investigationState.kind === 'idle') {
      void fetchInvestigation();
    }
  }

  function mount(): void {
    void fetchHealthStatus();
    void fetchIssueContext();
  }

  return {
    getState,
    subscribe,
    mount,
    selectTab,
    fetchHealthStatus,
    fetchIssueContext,
    fetchInvestigation,
    searchContext,
    queryMemory,
    analyzeIncident,
    analyzeImpact,
    setChangedFilesText: (changedFilesText: string) => emit({ changedFilesText }),
    setUseSampleRepoForImpact: (useSampleRepoForImpact: boolean) =>
      emit({ useSampleRepoForImpact }),
    setSearchQuery: (searchQuery: string) => emit({ searchQuery }),
    setMemoryQuestion: (memoryQuestion: string) => emit({ memoryQuestion }),
    setSuspectedFilesText: (suspectedFilesText: string) => emit({ suspectedFilesText }),
    setUseSampleRepoForIncident: (useSampleRepoForIncident: boolean) =>
      emit({ useSampleRepoForIncident }),
  };
}
