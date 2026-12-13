# DevContext

**AI-powered Engineering Intelligence & Workflow Automation Platform for the Atlassian Ecosystem**

DevContext connects **Jira**, **Confluence**, **Bitbucket**, and **Atlassian Teamwork Graph** to help engineering teams understand requirements, analyze code-change impact, investigate project delays, recover organizational knowledge, investigate incidents, and automate repetitive engineering workflows.

> **Status:** Phases 0–7A (and Milestone 7B UX consolidation) implemented locally (`main`): Jira & Confluence context integration, Engineering Knowledge Engine, Change Impact Intelligence, Project Investigation & Context Search, Organizational Memory, Incident Intelligence, and the tabbed Jira issue panel Custom UI. Bitbucket OAuth, live `RepositorySourceProvider` wiring, and Forge Storage persistence are deferred; the earlier `development` Forge deployment (`2.0.0`) predates Milestones 2C–7B. Phases 8–10 are post-MVP.

---

## The Problem

Engineering context is fragmented across tools:
- **Requirements and delivery status** live in Jira issues, epics, and sprints.
- **Architecture decisions, specs, and postmortems** live in Confluence pages.
- **Implementation details, pull requests, and code dependencies** live in Bitbucket repositories.
- **Cross-team ownership and collaboration signals** live across Atlassian Teamwork Graph.

Because these systems are loosely linked, engineers and engineering leaders spend significant time manually piecing together context: assessing what a PR might break, figuring out why a sprint is slipping, hunting down why a past technical decision was made, or correlating recent deployments with an active incident. DevContext is designed to be an engineering intelligence and automation layer—not a generic AI chatbot or a thin wrapper around Jira.

---

## Key Capabilities

DevContext is built around **four primary intelligence modules**:

1. **Change Impact Intelligence** — Analyzes proposed or merged Bitbucket code changes against DevContext's code dependency graph, linked Jira requirements, and Confluence specifications to surface blast radius, affected modules, and missing context before merge.
2. **Project Investigation Intelligence** — Investigates project delays, blocked work, scope creep, and delivery bottlenecks by correlating Jira issue history, PR review turnaround, and cross-team dependencies.
3. **Organizational Memory** — Recovers and synthesizes historical engineering decisions, rationale, and tribal knowledge across Confluence pages, Jira discussions, and PR threads, with verifiable source citations.
4. **Incident Intelligence** — Accelerates incident triage and root-cause investigation by correlating incident tickets with recent code changes, affected components, and historical postmortems.

These modules are backed by a shared **Agentic Workflow Automation** layer that turns insights into human-approved actions (e.g., posting structured PR impact summaries, flagging unlinked or high-risk changes, drafting investigation briefs, or updating Jira/Confluence artifacts).

---

## Target Users

- **Software Engineers**: Understand blast radius before merging, trace requirement intent, and recover past design rationale without interrupting teammates.
- **Tech Leads & Architects**: Review high-risk changes, identify architectural coupling, and ensure specs and implementation stay aligned.
- **Engineering Managers & Delivery Leads**: Diagnose sprint delays, spot review or dependency bottlenecks, and track delivery risk with evidence.
- **On-Call & Incident Responders**: Rapidly connect active incidents to recent code changes, owners, and prior incident context.

---

## Technology Direction

- **Primary Platform**: [Atlassian Forge](https://developer.atlassian.com/platform/forge/) — chosen for native Atlassian Cloud hosting, built-in OAuth/permission boundaries, UI extensibility inside Jira/Confluence/Bitbucket, and future alignment with Rovo and Atlassian Marketplace distribution.
- **Language & UI**: TypeScript for backend Forge resolvers/functions and React (Forge Custom UI) for rich interactive visualizations such as impact graphs, investigation timelines, and knowledge views.
- **Source Code Hosting vs. Data Integration**: DevContext's own source code is hosted on GitHub (`aadesh-2006/DevContext`), while **Bitbucket** serves as an integrated target data source analyzed by the platform.
- **Modular Monolith**: A cohesive, modular TypeScript architecture running within Forge, avoiding premature microservices complexity.

See [ADR 0001: Platform and Technology Direction](docs/decisions/0001-platform-and-technology-direction.md) for the full rationale.

---

## High-Level Architecture

```
+-----------------------------------------------------------------------+
|                        User Interface (Forge Custom UI)               |
|         Jira / Confluence / Bitbucket Panels & Full-Page Views        |
+-----------------------------------+-----------------------------------+
                                    |
+-----------------------------------v-----------------------------------+
|             Intelligence, Reasoning & Agentic Automation              |
|  Change Impact | Project Investigation | Org Memory | Incident Triage |
+-----------------------------------+-----------------------------------+
                                    |
+-----------------------------------v-----------------------------------+
|                      Engineering Knowledge Layer                      |
|   Unified Context Index (Entities, Links, Chunks) + Code Dep. Graph   |
+-----------------------------------+-----------------------------------+
                                    |
+-----------------------------------v-----------------------------------+
|                Atlassian Integration & Sync Layer                     |
|    Jira REST API  |  Confluence REST API  |  Bitbucket API  |  TWG    |
+-----------------------------------------------------------------------+
```

DevContext explicitly separates **organizational context** (modeled via Jira, Confluence, Bitbucket metadata, and Atlassian Teamwork Graph) from **file- and module-level code structure** (modeled by DevContext's own Code Dependency Graph). See [Architecture Documentation](docs/ARCHITECTURE.md) for details.

---

## Implemented Application Architecture (Through Phase 7B)

The repository implements a modular TypeScript monolith on Atlassian Forge (`nodejs24.x`, `jira:issuePanel`, `read:jira-work`, `read:page:confluence`):

```text
DevContext/
├── manifest.yml                 # Forge manifest (jira:issuePanel, nodejs24.x, Jira + Confluence scopes)
├── shared/types.ts              # Shared backend/frontend contracts
├── src/
│   ├── index.ts                 # Forge resolver entrypoint (health, context, 4 intelligence modules)
│   ├── integrations/            # Bounded HTTP client, Jira REST v3 & Confluence REST v2 adapters
│   ├── normalization/           # ADF text extraction, Jira/Confluence normalizers, reference extractor
│   ├── knowledge/               # Code Dependency Graph, RepositorySnapshot, Change Impact, Context Index
│   ├── intelligence/            # Deterministic Change Impact, Project Investigation, Org Memory, Incident
│   ├── services/                # Invocation orchestration & input validation (trusted req.context)
│   └── resolvers/               # Thin Forge resolver handlers
├── static/frontend/src/         # React + TypeScript Custom UI (tabbed panel + panelController)
└── tests/                       # Vitest unit & integration test suites
```

---

## Local Development

### Prerequisites
- **Node.js**: `22.x` or `24.x` (developed and verified with `v24.24.0`)
- **npm**: `11.x` (on Windows PowerShell with restricted script execution, use `npm.cmd` and `forge.cmd`)
- **Atlassian Forge CLI**: `16.x` (`npm install -g @forge/cli`)
- **Atlassian Developer Account & Jira Cloud Site**: Required only when registering, deploying, or tunneling the app (`forge login`, `forge register`)

### Setup & Dependencies
```bash
npm.cmd install
npm.cmd --prefix static/frontend install
```

### Available Scripts
- `npm.cmd run build` — Compiles backend TypeScript (`dist/`) and builds the React Custom UI (`static/frontend/build/`).
- `npm.cmd run build:backend` — Compiles backend TypeScript via `tsconfig.build.json`.
- `npm.cmd run build:frontend` — Type-checks and bundles the React Custom UI via Vite.
- `npm.cmd run dev:frontend` — Runs the Vite dev server for isolated frontend UI work.
- `npm.cmd run typecheck` — Runs `tsc --noEmit` across backend, shared types, tests, and Custom UI.
- `npm.cmd run lint` — Runs ESLint across all TypeScript source and test files.
- `npm.cmd run test` — Runs unit tests with Vitest.
- `npm.cmd run forge:lint` — Validates `manifest.yml` and Forge app structure using `forge lint --non-interactive`.
- `npm.cmd run validate` — Runs `typecheck`, `lint`, `test`, and `build` sequentially.

### Running Locally with Forge Tunnel
Before deploying or tunneling to an Atlassian Cloud site for the first time:
1. Authenticate the Forge CLI: `forge.cmd login`
2. Register the app to replace the placeholder `app.id` in `manifest.yml`: `forge.cmd register`
3. Build the Custom UI and deploy once to your development environment:
   ```bash
   npm.cmd run build
   forge.cmd deploy
   forge.cmd install
   ```
4. Start the local Forge tunnel for live backend iteration:
   ```bash
   forge.cmd tunnel
   ```

---

## Development Status

- **Implemented Locally (Phases 0–7B)**:
  - **Phase 0–1**: Product/architecture docs and registered Forge app (`143ede36-51c8-4f82-885e-4880f9cb7cd6`, `nodejs24.x`).
  - **Phase 2**: Jira issue/changelog/comments/remote-links integration (`read:jira-work`), Confluence page integration (`read:page:confluence`), ADF extraction, and cross-system reference detection. *(Bitbucket OAuth is deferred.)*
  - **Phase 3**: Static TS/JS Code Dependency Graph, `RepositorySnapshot` ingestion/filtering, Change-Set Impact, and in-memory Unified Engineering Context Index with deterministic search. *(Forge Storage persistence is deferred.)*
  - **Phases 4–7B**: Deterministic Change Impact Intelligence, Project Investigation & Context Search, Organizational Memory, Incident Intelligence, and the tabbed Jira issue panel Custom UI.
- **Current Demo / Deployment Limitations**:
  - No live `RepositorySourceProvider` is wired in `src/index.ts` (repository-backed impact/neighborhood analysis reports snapshot unavailability honestly unless a provider is supplied).
  - The earlier Forge `development` deployment (`2.0.0`) predates Milestones 2C–7B and is not installed on a Jira Cloud site yet.
  - Phases 8–10 (Rovo Agents & MCP, Atlassian Teamwork Graph, Marketplace readiness) are future post-MVP targets.

---

## Planned Roadmap

1. **MVP (Hackathon Scope)**:
   - Forge application foundation (TypeScript + React Custom UI)
   - Context integration for Jira, Confluence, and Bitbucket
   - Engineering knowledge index + foundational Code Dependency Graph
   - Core **Change Impact Intelligence** and **Project Investigation** workflows
2. **Post-MVP Expansion**:
   - **Organizational Memory** and **Incident Intelligence** modules
   - **Rovo Agents & MCP** integration (future bonus target)
   - **Atlassian Teamwork Graph** enrichment (future bonus target)
   - **Atlassian Marketplace** readiness and submission

For the full phased plan, see [Roadmap](docs/ROADMAP.md).

---

## Documentation

- [Product Vision & Capabilities](docs/PRODUCT.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Development Roadmap](docs/ROADMAP.md)
- [ADR 0001: Platform & Technology Direction](docs/decisions/0001-platform-and-technology-direction.md)
