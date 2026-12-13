# System Architecture: DevContext

> **Note:** This document describes the target architecture for DevContext. Through **Phases 0–7B**, the Forge app shell, Jira & Confluence read-only integrations (`read:jira-work`, `read:page:confluence`), in-memory Engineering Knowledge Engine (Code Dependency Graph v1, `RepositorySnapshot`, Unified Context Index), all four deterministic intelligence modules (Change Impact, Project Investigation, Organizational Memory, Incident Intelligence), and the tabbed Jira issue panel Custom UI are implemented locally. **Deferred / Not Yet Connected:** Bitbucket OAuth integration, a live `RepositorySourceProvider` in `src/index.ts`, Forge Storage persistence, LLM synthesis, Agentic Workflow write-backs, and Phases 8–10 (Rovo, MCP, Teamwork Graph). The earlier Forge `development` deployment (`2.0.0`) predates Milestones 2C–7B.

---

## 1. High-Level System Architecture

DevContext is designed as a **modular monolith** running on **Atlassian Forge** using TypeScript for backend logic and React (Forge Custom UI) for the frontend. Rather than introducing speculative microservices, all core layers live as well-bounded internal modules within the Forge application, using Forge Storage (and, where needed, Forge-hosted compute/async queues) for persistence and background synchronization.

```
+-------------------------------------------------------------------------+
|                     User Interface (Forge Custom UI)                    |
|   Jira Issue/Project Panels | Confluence Context | Bitbucket PR Views   |
+------------------------------------+------------------------------------+
                                     | Forge Bridge (invoke)
+------------------------------------v------------------------------------+
|                  Intelligence & Reasoning Layer                         |
|  - Change Impact Intelligence      - Project Investigation Intelligence |
|  - Organizational Memory           - Incident Intelligence              |
+------------------+----------------------------------+-------------------+
                   |                                  |
                   | Reads Unified Context            | Triggers Scoped Actions
                   v                                  v
+------------------------------------+  +---------------------------------+
|   Engineering Knowledge Layer      |  |   Agentic Workflow Automation   |
|  - Entity & Link Store             |  |  - Action Planners & Guardrails |
|  - Semantic/Keyword Retrieval      |  |  - Human-in-the-Loop Approval   |
|  - Code Dependency Graph           |  |  - Jira/Confluence/BB Writers   |
+------------------+-----------------+  +----------------+----------------+
                   ^                                     |
                   | Normalized Entities & Graph Edges   | Writes via API
+------------------+-------------------------------------+----------------+
|               Context Ingestion & Synchronization Layer                 |
|  - Event Webhooks (Forge Triggers)   - Scheduled Incremental Sync       |
|  - Entity Normalizers                - Cross-Reference Linker           |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
|                     Atlassian Integration Layer                         |
|  Jira REST API | Confluence REST API | Bitbucket Cloud API | TWG (Future)|
+-------------------------------------------------------------------------+
```

---

## 2. Atlassian Integration Layer

The Atlassian Integration Layer provides authenticated, rate-limit-aware clients for Atlassian Cloud services:
- **Jira REST API**: Fetches projects, epics, issues, transitions/changelogs, sprint metadata, comments, and issue links; posts approved comments or updates.
- **Confluence REST API**: Fetches spaces, pages, labels, version history, ADRs, and postmortems; creates or updates draft documentation when approved.
- **Bitbucket Cloud API**: Fetches repositories, branches, pull requests, diffs, commit history, and source files for dependency analysis; posts PR impact comments.
- **Atlassian Teamwork Graph (Future Target)**: Will query organizational relationships (teams, contributors, cross-product associations) via Forge/Atlassian Graph APIs once integrated.

All API access is governed by Forge's declarative `manifest.yml` scopes and Atlassian's user/app permission model.

---

## 3. Context Ingestion and Synchronization

To avoid slow, repetitive live API fan-outs on every user query, DevContext maintains a synchronized local representation of relevant project context:
- **Event-Driven Updates**: Forge product triggers (e.g., Jira issue updated, Bitbucket PR opened/updated) enqueue incremental sync jobs.
- **Scheduled Sync**: Periodic background jobs reconcile missed events and refresh repository snapshots.
- **Normalization & Linking**: Raw payloads are normalized into a canonical internal schema (`Issue`, `Page`, `PullRequest`, `Commit`, `File`, `Module`) and linked via explicit keys (e.g., Jira issue keys in branch names/PR titles, Confluence URLs in Jira descriptions).

---

## 4. Engineering Knowledge Layer

The Engineering Knowledge Layer is the shared data substrate queried by all intelligence modules. It consists of two complementary parts:
1. **Unified Context Index**: Stores normalized Atlassian entities, their cross-system relationships (e.g., `Issue -> PullRequest -> Commit`), and indexed text chunks from descriptions, comments, and Confluence pages for grounded retrieval.
2. **Code Dependency Graph**: Stores structural relationships within Bitbucket repositories (files, modules, imports, exports, and symbol/component boundaries).

**Persistence & Tenant Isolation:** Forge Storage provides installation-scoped persistence, meaning stored records are isolated per app installation. However, tenant isolation is a shared responsibility: developers must avoid storing tenant-specific data in shared module-level variables or unisolated in-memory caches across function invocations to prevent cross-tenant data leakage.

---

## 5. Code Dependency Graph vs. Atlassian Teamwork Graph

DevContext explicitly distinguishes between **organizational/collaboration context** and **code-level structural dependencies**:

| Dimension | Atlassian Teamwork Graph (TWG) | DevContext Code Dependency Graph |
| :--- | :--- | :--- |
| **Primary Purpose** | Models **organizational and work context**: people, teams, projects, Jira issues, Confluence pages, PRs, and who collaborates on what. | Models **technical code structure**: files, directories, modules, imports/exports, function/class references, and test mappings. |
| **Source of Truth** | Atlassian Cloud products and cross-app activity signals. | Static analysis (AST/import parsing) of source code fetched from Bitbucket repositories. |
| **What It Answers** | *"Who owns this area? Which Jira epic and Confluence spec relate to this PR? Which teams are involved?"* | *"If `auth/session.ts` changes, which downstream services, API handlers, and test suites depend on it?"* |
| **Limitation** | **Does not** automatically provide file-level or symbol-level code dependencies. | **Does not** know business priority, team ownership, or why a requirement changed. |

### How They Work Together
Neither graph is sufficient on its own. When analyzing a Bitbucket pull request:
1. DevContext's **Code Dependency Graph** computes the technical blast radius—identifying every downstream module and test affected by the modified files.
2. **Jira, Confluence, and (in the future) Atlassian Teamwork Graph** map those affected modules to owning teams, active Jira epics, recent incidents, and architectural specs.

Combining both lets DevContext answer high-value questions such as: *"This change modifies a shared billing utility imported by 14 modules—including 2 owned by the Checkout team that are currently tied to an active P1 incident."*

---

## 6. Intelligence and Reasoning Layer

Each of the four product modules is implemented as a dedicated reasoning pipeline that combines deterministic graph/data queries with LLM synthesis:
- **Deterministic Retrieval First**: Before invoking any model, the module gathers structured facts (dependency paths, issue transition timestamps, PR review durations, linked Confluence pages).
- **Grounded Synthesis**: LLMs synthesize the retrieved evidence into structured outputs (impact briefs, delay timelines, cited answers, incident hypotheses) with explicit references to source artifacts.
- **Module Pipelines**:
  - *Change Impact Intelligence*: Diffs → Code Dependency Graph traversal → Requirement/Spec alignment check.
  - *Project Investigation Intelligence*: Epic/Sprint issue graph → Changelog & PR cycle-time metrics → Bottleneck detection.
  - *Organizational Memory*: Hybrid search over Confluence + Jira + PR threads → Citation-backed synthesis.
  - *Incident Intelligence*: Incident metadata → Recent commits in affected dependency neighborhood → Runbook/postmortem retrieval.

---

## 7. Agentic Workflow Automation

DevContext translates intelligence into action through bounded, auditable workflows:
- **Action Proposals**: Intelligence modules emit structured action proposals (e.g., `PostPRImpactComment`, `FlagBlockedIssue`, `DraftPostmortemUpdate`).
- **Guardrails & Approval**: Write actions are never executed silently by default; they require user confirmation in the UI or explicit workspace-level opt-in rules.
- **Execution & Audit**: Approved actions are executed through the Atlassian Integration Layer and logged with source attribution.

---

## 8. User Interface

The UI is built with **React** using **Forge Custom UI**, embedded directly where engineering teams work:
- **Jira Issue & Project Panels**: Change impact summaries, requirement-to-code traceability, and project delay investigations.
- **Bitbucket PR Views**: Interactive blast-radius and dependency visualization alongside requirement alignment checks.
- **Confluence Context / Full-Page Workspace**: Organizational memory search, incident investigation workspace, and workflow approval queue.

---

## 9. Data Flow Between Components

1. **Ingestion**: A Bitbucket PR is opened or a Jira issue is updated → Forge trigger fires → Context Ingestion Layer fetches updated metadata/diffs via the Atlassian Integration Layer.
2. **Indexing**: Normalizers update the Unified Context Index; if source files changed, the Code Dependency Graph updates affected file/module edges.
3. **Analysis**: A user opens a Jira issue or Bitbucket PR panel → Custom UI calls a Forge resolver → Intelligence Layer queries the Unified Context Index and Code Dependency Graph → Synthesizes a structured, cited brief.
4. **Automation**: The user reviews a suggested action (e.g., posting the impact brief to the PR or flagging a blocked dependency) → Approves in Custom UI → Workflow Automation executes the write via the Atlassian Integration Layer.
