import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type {
  HealthStatusResponse,
  InvestigateIssueResponse,
  IssueContextResponse,
  NormalizedJiraIssue,
} from '../shared/types';
import {
  createPanelController,
  getNextTabId,
  PANEL_TABS,
} from '../static/frontend/src/panelController';

function makeIssue(key: string, summary = `Issue ${key}`): NormalizedJiraIssue {
  return {
    id: `id-${key}`,
    key,
    summary,
    description: null,
    status: { name: 'In Progress' },
    issueType: { name: 'Story' },
    priority: { name: 'Medium' },
    assignee: null,
    reporter: null,
    project: { id: 'p-1', key: 'DEV', name: 'Dev' },
    parent: null,
    subtasks: [],
    issueLinks: [],
    references: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
    statusTransitions: [],
    changelogCompleteness: 'COMPLETE',
    comments: [],
    commentsCompleteness: 'COMPLETE',
  };
}

function makeHealthResponse(): HealthStatusResponse {
  return {
    status: 'ok',
    appName: 'DevContext',
    appVersion: '0.1.0',
    timestamp: '2026-12-14T00:00:00.000Z',
    message: 'Forge backend ready',
  };
}

function makeInvestigationResponse(issueKey: string): InvestigateIssueResponse {
  return {
    ok: true,
    brief: {
      issueKey,
      generatedAt: '2026-12-14T00:00:00.000Z',
      investigationStatus: 'healthy',
      statusReason: 'No blocking or attention signals detected.',
      signals: [],
      timeline: [],
      evidenceCompleteness: {
        changelog: 'COMPLETE',
        confluenceDocsAccessible: 0,
        confluenceDocsFailed: 0,
        repositorySnapshotAvailable: false,
      },
      unavailableCapabilities: [],
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('panelController lifecycle', () => {
  it('loads only health and issue context on mount, then lazily loads investigation on tab open', async () => {
    const invoke = vi.fn(async (fn: string): Promise<unknown> => {
      if (fn === 'getHealthStatus') {
        return makeHealthResponse();
      }
      if (fn === 'getIssueContext') {
        return {
          ok: true,
          issue: makeIssue('DEV-1'),
          confluencePages: [],
          retrievedAt: '2026-12-14T00:00:00.000Z',
        } satisfies IssueContextResponse;
      }
      if (fn === 'investigateIssueContext') {
        return makeInvestigationResponse('DEV-1');
      }
      throw new Error(`Unexpected call: ${fn}`);
    });

    const controller = createPanelController(invoke as never);
    controller.mount();
    await Promise.resolve();
    await Promise.resolve();

    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['getHealthStatus', 'getIssueContext']);
    expect(controller.getState().investigationState.kind).toBe('idle');

    controller.selectTab('investigation');
    await Promise.resolve();
    await Promise.resolve();

    expect(invoke.mock.calls.map((c) => c[0])).toEqual([
      'getHealthStatus',
      'getIssueContext',
      'investigateIssueContext',
    ]);
    expect(controller.getState().investigationState.kind).toBe('success');

    // Switching away and back preserves cached investigation result without refetching
    controller.selectTab('context');
    controller.selectTab('investigation');
    expect(invoke).toHaveBeenCalledTimes(3);

    // Explicit refresh triggers a new call
    await controller.fetchInvestigation({ force: true });
    expect(invoke).toHaveBeenCalledTimes(4);
  });

  it('prevents duplicate in-flight requests for the same operation', async () => {
    const invDef = deferred<InvestigateIssueResponse>();
    const invoke = vi.fn(async (fn: string): Promise<unknown> => {
      if (fn === 'investigateIssueContext') {
        return invDef.promise;
      }
      return makeHealthResponse();
    });

    const controller = createPanelController(invoke as never);
    controller.selectTab('investigation');
    controller.selectTab('investigation');
    void controller.fetchInvestigation({ force: true });

    expect(invoke).toHaveBeenCalledTimes(1);

    invDef.resolve(makeInvestigationResponse('DEV-1'));
    await new Promise((r) => setTimeout(r, 0));
    expect(controller.getState().investigationState.kind).toBe('success');
  });

  it('resets issue-scoped state on Jira issue switch and drops stale responses from previous issue', async () => {
    let currentIssue = 'DEV-1';
    const staleSearch = deferred<unknown>();

    const invoke = vi.fn(async (fn: string): Promise<unknown> => {
      if (fn === 'getHealthStatus') {
        return makeHealthResponse();
      }
      if (fn === 'getIssueContext') {
        return {
          ok: true,
          issue: makeIssue(currentIssue),
          confluencePages: [],
          retrievedAt: '2026-12-14T00:00:00.000Z',
        } satisfies IssueContextResponse;
      }
      if (fn === 'investigateIssueContext') {
        return makeInvestigationResponse(currentIssue);
      }
      if (fn === 'searchProjectContext') {
        return staleSearch.promise;
      }
      throw new Error(`Unexpected call: ${fn}`);
    });

    const controller = createPanelController(invoke as never);
    controller.mount();
    await Promise.resolve();
    await Promise.resolve();

    controller.selectTab('investigation');
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getState().investigationState.kind).toBe('success');

    // Start a search on DEV-1 that remains in flight
    controller.setSearchQuery('auth');
    const searchPromise = controller.searchContext();
    expect(controller.getState().searchState.kind).toBe('loading');

    // Switch issue context to DEV-2
    currentIssue = 'DEV-2';
    await controller.fetchIssueContext();

    expect(controller.getState().issueKey).toBe('DEV-2');
    expect(controller.getState().investigationState.kind).toBe('idle');
    expect(controller.getState().searchState.kind).toBe('idle');
    expect(controller.getState().searchQuery).toBe('');

    // Resolve the stale DEV-1 search; it must not overwrite DEV-2 state
    staleSearch.resolve({
      ok: true,
      query: 'auth',
      results: [
        {
          entityId: 'jira:DEV-1',
          source: 'jira_issue',
          title: 'DEV-1',
          snippet: 'old issue result',
          score: 5,
          matchedTokens: ['auth'],
        },
      ],
      repositorySnapshotAvailable: false,
      notes: [],
    });
    await searchPromise;

    expect(controller.getState().searchState.kind).toBe('idle');
  });

  it('supports WAI-ARIA keyboard navigation across all panel tabs', () => {
    expect(PANEL_TABS.map((t) => t.id)).toEqual([
      'context',
      'impact',
      'investigation',
      'memory',
      'incident',
      'health',
    ]);
    expect(getNextTabId('context', 'ArrowRight')).toBe('impact');
    expect(getNextTabId('health', 'ArrowRight')).toBe('context');
    expect(getNextTabId('context', 'ArrowLeft')).toBe('health');
    expect(getNextTabId('memory', 'Home')).toBe('context');
    expect(getNextTabId('context', 'End')).toBe('health');
    expect(getNextTabId('context', 'Enter')).toBeNull();
  });

  it('keeps sample repository toggles disabled by default, passes them when enabled, and resets on issue change', async () => {
    let currentIssue = 'DEV-1';
    const invoke = vi.fn(async (fn: string): Promise<unknown> => {
      if (fn === 'getHealthStatus') {
        return makeHealthResponse();
      }
      if (fn === 'getIssueContext') {
        return {
          ok: true,
          issue: makeIssue(currentIssue),
          confluencePages: [],
          retrievedAt: '2026-12-14T00:00:00.000Z',
        } satisfies IssueContextResponse;
      }
      return { ok: false, error: { code: 'INVALID_CONTEXT', retryable: false, message: 'mock' } };
    });

    const controller = createPanelController(invoke as never);
    await controller.fetchIssueContext();

    expect(controller.getState().useSampleRepoForImpact).toBe(false);
    expect(controller.getState().useSampleRepoForIncident).toBe(false);

    controller.setChangedFilesText('src/auth/session.ts');
    controller.setUseSampleRepoForImpact(true);
    controller.setUseSampleRepoForIncident(true);
    await controller.analyzeImpact();
    await controller.analyzeIncident();

    expect(invoke).toHaveBeenCalledWith('analyzeChangeImpact', {
      changedFiles: ['src/auth/session.ts'],
      useSampleRepository: true,
    });
    expect(invoke).toHaveBeenCalledWith('analyzeIncidentContext', {
      suspectedFiles: [],
      useSampleRepository: true,
    });

    currentIssue = 'DEV-2';
    await controller.fetchIssueContext();

    expect(controller.getState().useSampleRepoForImpact).toBe(false);
    expect(controller.getState().useSampleRepoForIncident).toBe(false);
  });

  it('prevents issue-key badge wrapping in narrow panels via CSS', () => {
    const cssPath = path.resolve(__dirname, '../static/frontend/src/styles.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    const badgeBlock = css.match(/\.issue-key-badge\s*\{[^}]*\}/);
    expect(badgeBlock).not.toBeNull();
    expect(badgeBlock![0]).toContain('white-space: nowrap;');
    expect(badgeBlock![0]).toContain('flex-shrink: 0;');
  });
});
