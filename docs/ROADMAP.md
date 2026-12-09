# Development Roadmap: DevContext

This roadmap separates the **Hackathon MVP** (focused, end-to-end deliverable) from **Post-MVP & Longer-Term Capabilities** (including future bonus targets). No application implementation phase is marked complete until implemented and verified; **Phase 0: Product Foundation** is complete, and the project is currently in **Phase 1: Forge Application Foundation**.

---

## Part A: Hackathon MVP Scope

### Phase 0: Product Foundation *(Completed)*
- [x] Repository initialization (`aadesh-2006/DevContext`)
- [x] `README.md` product overview and architecture summary
- [x] `docs/PRODUCT.md` detailed product vision and module scope
- [x] `docs/ARCHITECTURE.md` system architecture and graph separation
- [x] `docs/ROADMAP.md` phased development roadmap
- [x] `docs/decisions/0001-platform-and-technology-direction.md` platform & technology ADR

### Phase 1: Forge Application Foundation *(Current Phase)*
- Initialize Atlassian Forge project structure (`manifest.yml`, TypeScript toolchain, React Custom UI bundle).
- Configure Forge permissions/scopes for Jira, Confluence, and Bitbucket integration.
- Establish local development, linting, and testing setup.

### Phase 2: Context Integration
- Implement Atlassian Integration Layer clients for Jira REST API, Confluence REST API, and Bitbucket Cloud API.
- Implement Context Ingestion & Synchronization (event triggers + manual/scheduled sync) for issues, pages, PRs, commits, and repository files.
- Implement cross-system entity linking (Jira issue ↔ Bitbucket PR ↔ Confluence page).

### Phase 3: Engineering Knowledge Engine
- Build the Unified Context Index in Forge Storage (normalized entities, links, and searchable text chunks).
- Build **Code Dependency Graph (v1)**: static import/module dependency parser for initial target languages (TypeScript/JavaScript) to compute file- and module-level blast radius.

### Phase 4: Change Impact Intelligence (MVP Module 1)
- Compute downstream dependency blast radius for Bitbucket PRs and commits.
- Cross-check modified modules against linked Jira requirements and Confluence specs.
- Render interactive impact briefs in Forge Custom UI (Jira/Bitbucket) with optional user-approved PR/issue comment posting.

### Phase 5: Project Investigation Intelligence (MVP Module 2)
- Analyze Jira issue transition history, blocker links, and Bitbucket PR review/cycle times for an epic or sprint.
- Surface evidence-backed delay causes and bottleneck indicators in Forge Custom UI.
- Support user-approved action proposals (e.g., flagging stalled critical-path items).

---

## Part B: Post-MVP & Longer-Term Capabilities

> **Note:** Items in Part B are planned future capabilities and bonus targets. Listing them here does not indicate current implementation or hackathon bonus eligibility.

### Phase 6: Organizational Memory
- Deep indexing of Confluence ADRs, design docs, Jira comment threads, and historical PR discussions.
- Citation-backed "why was this built this way?" Q&A.
- Contradiction/staleness detection when code changes diverge from documented architecture.

### Phase 7: Incident Intelligence
- Connect Jira / Jira Service Management incident tickets to recent commits and deployments within the Code Dependency Graph neighborhood.
- Retrieve relevant Confluence runbooks and historical postmortems.
- Draft post-incident investigation summaries and follow-up action items.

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
