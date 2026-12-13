# Development Roadmap: DevContext

This roadmap separates the **Hackathon MVP** (focused, end-to-end deliverable) from **Post-MVP & Longer-Term Capabilities** (including future bonus targets). Phases 0–7A (and Milestone 7B UX consolidation) are implemented locally on `main`; Bitbucket OAuth, live `RepositorySourceProvider` wiring, and Forge Storage persistence are deferred, and the earlier Forge `development` deployment (`2.0.0`) predates Milestones 2C–7B. Phases 8–10 remain future post-MVP targets.

---

## Part A: Hackathon MVP Scope

### Phase 0: Product Foundation *(Completed)*
- [x] Repository initialization (`aadesh-2006/DevContext`)
- [x] `README.md` product overview and architecture summary
- [x] `docs/PRODUCT.md` detailed product vision and module scope
- [x] `docs/ARCHITECTURE.md` system architecture and graph separation
- [x] `docs/ROADMAP.md` phased development roadmap
- [x] `docs/decisions/0001-platform-and-technology-direction.md` platform & technology ADR

### Phase 1: Forge Application Foundation *(Implemented Locally)*
- [x] Initialize Atlassian Forge project structure (`manifest.yml`, TypeScript toolchain, React Custom UI bundle).
- [x] Configure Forge permissions/scopes for Jira (`read:jira-work`) and Confluence (`read:page:confluence`); Bitbucket OAuth scopes are deferred.
- [x] Establish local development, linting, and testing setup.

### Phase 2: Context Integration *(Jira & Confluence Implemented; Bitbucket Deferred)*
- [x] Implement Jira REST API v3 and Confluence REST API v2 clients with bounded retries and error sanitization.
- [x] Implement on-demand normalization and cross-system reference detection (Jira issue ↔ Confluence page ↔ Bitbucket references).
- [ ] Bitbucket Cloud OAuth / live repository ingestion and background sync triggers *(deferred)*.

### Phase 3: Engineering Knowledge Engine *(Implemented In-Memory; Persistence Deferred)*
- [x] Build the in-memory Unified Context Index (normalized entities, links, and searchable text chunks) and `RepositorySnapshot` ingestion.
- [x] Build **Code Dependency Graph (v1)**: static import/module dependency parser for TypeScript/JavaScript to compute file- and module-level blast radius.
- [ ] Forge Storage persistence for cross-invocation indexing *(deferred)*.

### Phase 4: Change Impact Intelligence *(Milestone 4A Implemented)*
- [x] Compute downstream dependency blast radius (`analyzeChangeSetImpact`) and correlate modified files with Jira/Confluence docs.
- [x] Render structured impact briefs in Forge Custom UI (`Impact` tab); requires a live `RepositorySourceProvider` for repository snapshots (currently unconfigured in `src/index.ts`).

### Phase 5: Project Investigation Intelligence *(Milestone 5A Implemented)*
- [x] Analyze Jira issue transition history, blocker links, rework cycles, stalled status, and context search (`Investigation` tab).
- [ ] Bitbucket PR cycle-time metrics and write-back action proposals *(deferred)*.

---

## Part B: Post-MVP & Longer-Term Capabilities

> **Note:** Phases 6A and 7A deterministic read-only intelligence modules have been implemented locally ahead of schedule; Phases 8–10 remain future post-MVP targets.

### Phase 6: Organizational Memory *(Milestone 6A Implemented)*
- [x] Deterministic Q&A across Jira descriptions, bounded comment threads, and linked Confluence docs with citations and staleness signals (`Memory` tab).
- [ ] Deep workspace-wide indexing and PR discussion indexing *(deferred)*.

### Phase 7: Incident Intelligence *(Milestone 7A & 7B Implemented)*
- [x] Deterministic incident classification, timeline synthesis, Confluence runbook/postmortem matching, dependency neighborhood analysis, and triage draft (`Incident` tab), plus tabbed UI consolidation (Milestone 7B).
- [ ] JSM alert/on-call timelines and Bitbucket deployment correlation *(deferred)*.

### Phase 8: Rovo Agents & MCP Integration *(Future Bonus Target)*
- Expose DevContext intelligence pipelines as Atlassian Rovo agents/actions.
- Expose read/query capabilities via Model Context Protocol (MCP) for external developer workflows and IDE assistants.

### Phase 9: Atlassian Teamwork Graph Integration *(Future Bonus Target)*
- Integrate Atlassian Teamwork Graph APIs to enrich DevContext with team ownership, contributor networks, and cross-product collaboration signals.
- Combine Teamwork Graph organizational context with DevContext's Code Dependency Graph for team-aware blast radius and incident routing.

### Phase 10: Marketplace Preparation & Submission
- Multi-tenant security, data isolation, and performance hardening.
- Expand Code Dependency Graph language support (e.g., Python, Java, Go).
- Billing, licensing, documentation, and Atlassian Marketplace review & submission.
