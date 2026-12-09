import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type { HealthStatusResponse } from '@shared/types';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'success'; data: HealthStatusResponse }
  | { kind: 'error'; message: string };

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  const fetchHealthStatus = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const response = await invoke<HealthStatusResponse>('getHealthStatus');
      if (!response || typeof response.status !== 'string') {
        throw new Error('Received an unexpected response from the Forge backend.');
      }
      setState({ kind: 'success', data: response });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach the DevContext Forge backend.';
      setState({ kind: 'error', message });
    }
  }, []);

  useEffect(() => {
    void fetchHealthStatus();
  }, [fetchHealthStatus]);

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

      <section className="status-card" aria-labelledby="health-heading">
        <div className="status-card-header">
          <h2 id="health-heading" className="section-title">
            Application Health &amp; Status
          </h2>
          {state.kind === 'success' && (
            <span className={`status-pill status-${state.data.status}`}>
              {state.data.status.toUpperCase()}
            </span>
          )}
        </div>

        {state.kind === 'loading' && (
          <div className="status-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Checking Forge backend status…</span>
          </div>
        )}

        {state.kind === 'error' && (
          <div className="status-error" role="alert">
            <p className="error-title">Backend connection unavailable</p>
            <p className="error-detail">{state.message}</p>
            <button type="button" className="retry-button" onClick={() => void fetchHealthStatus()}>
              Retry
            </button>
          </div>
        )}

        {state.kind === 'success' && (
          <dl className="status-grid">
            <div className="status-item">
              <dt>Application</dt>
              <dd>{state.data.appName}</dd>
            </div>
            <div className="status-item">
              <dt>Version</dt>
              <dd>{state.data.appVersion}</dd>
            </div>
            <div className="status-item">
              <dt>Checked At</dt>
              <dd>{new Date(state.data.timestamp).toLocaleString()}</dd>
            </div>
            <div className="status-item status-item-full">
              <dt>Diagnostics</dt>
              <dd>{state.data.message}</dd>
            </div>
          </dl>
        )}
      </section>
    </main>
  );
}
