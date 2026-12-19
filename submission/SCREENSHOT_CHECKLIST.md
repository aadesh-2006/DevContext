# DevContext — Devpost Screenshot Checklist

Capture these screenshots from the live Jira issue **`https://aadeshgund2006.atlassian.net/browse/DCD-2`** (`DevContext` `v3.3.0`) in your desktop browser:

| # | Tab | Action Before Capture | What Must Be Visible | Suggested Devpost Caption |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Context** | Expand DevContext on `DCD-2` | Single-line `DCD-2` header badge, `Refresh`, `DCD-1` blocker (`is blocked by`), `DCD-3` subtask, and detected `DCD-1` reference | *Context tab: Jira issue details, unresolved blocker DCD-1, subtask DCD-3, and cross-system references.* |
| 2 | **Investigation** | Open Investigation tab & search `session` | `BLOCKED` & `CHANGELOG: COMPLETE` pills, 4 workflow signals (including `To Do, In Progress` rework), timeline, and 3 search hits | *Investigation tab: Explainable BLOCKED status, genuine rework-cycle detection, and deterministic context search.* |
| 3 | **Memory** | Ask `Why was session refresh kept stateless?` | Retrieved `Decision:` comment from `DCD-2` with author attribution and `decided, decision, because, trade-off` cues | *Organizational Memory: Citation-backed decision recovery with heuristic decision cues.* |
| 4 | **Impact** | Check sample mode, enter `src/auth/session.ts`, click **Analyze Impact** | `SAMPLE SNAPSHOT (DEMO)` + `STRUCTURAL RISK: MEDIUM` pills, `Direct dependents: 2 \| Transitive dependents: 4`, 4 affected modules, and sample disclaimer | *Change Impact Intelligence: Static TS/JS blast-radius analysis using the opt-in sample repository (demo mode).* |
| 5 | **Incident** | Check sample mode, enter `src/auth/session.ts`, click **Analyze Incident** | `HEURISTIC INCIDENT MATCH` + `SAMPLE SNAPSHOT (DEMO)` pills, timeline, dependency neighborhood, and formatted Markdown triage draft | *Incident Intelligence: Heuristic classification, timeline synthesis, and XSS-safe Markdown triage draft.* |
| 6 | **Health** | Open Health tab | `OK` pill, `Application: DevContext`, `Version: 3.3.0`, and Diagnostics message | *Health tab: Live Forge runtime version (3.3.0) and backend diagnostics.* |
