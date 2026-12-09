# Product Vision: DevContext

## 1. Vision

Software engineering teams rarely fail from a lack of tools—they struggle because engineering context is scattered across disconnected systems. A single feature or bug fix touches Jira issues, Confluence architecture docs, Bitbucket pull requests, commit histories, and team communication channels.

**DevContext** is an AI-powered **Engineering Intelligence & Workflow Automation Platform** built natively for the Atlassian ecosystem. Its goal is to unify organizational context and codebase structure so teams can reason about *why* systems are built a certain way, *what* will break when code changes, *why* delivery is slowing down, and *how* to resolve incidents faster—while automating the repetitive coordination work in between.

DevContext is explicitly designed to be **more than an AI chatbot or a thin Jira wrapper**:
- Every insight must be grounded in structured relationships and verifiable Atlassian/code artifacts (issues, pages, commits, PRs, files).
- Intelligence must connect *organizational intent* (Jira/Confluence/Teamwork) with *technical reality* (Bitbucket code and dependencies).
- Outputs should drive concrete, human-approved workflow actions rather than stopping at passive text summaries.

---

## 2. Core Intelligence Modules

### 2.1 Change Impact Intelligence
**Goal:** Help engineers and reviewers understand the full technical and product blast radius of a code change before it merges.

- **Inputs:** Bitbucket pull requests, diffs, file/module dependency graph, linked Jira issues, and related Confluence specs.
- **Capabilities:**
  - Maps modified files to downstream dependent modules, services, and tests using DevContext's Code Dependency Graph.
  - Cross-references changed components against Jira acceptance criteria and Confluence design docs to detect scope drift or missed requirements.
  - Highlights high-risk changes (e.g., shared core utilities, frequently coupled files, or areas with recent incident history).
  - Generates structured impact briefs directly in PR or issue context.

### 2.2 Project Investigation Intelligence
**Goal:** Diagnose why a project, epic, or sprint is delayed or at risk using evidence rather than guesswork.

- **Inputs:** Jira issue transitions, blocker links, sprint history, Bitbucket PR cycle times, and team/ownership signals.
- **Capabilities:**
  - Identifies hidden bottlenecks such as stalled PR reviews, recurring rework cycles, unlinked scope additions, or cross-team handoff delays.
  - Builds an evidence-backed timeline of how an epic or sprint evolved.
  - Surfaces actionable recommendations (e.g., splitting blocked work, flagging unreviewed PRs tied to critical-path issues).

### 2.3 Organizational Memory
**Goal:** Preserve and recover engineering knowledge so teams don't lose critical rationale when people switch teams or projects age.

- **Inputs:** Confluence architecture decision records (ADRs), design docs, meeting notes, Jira comment threads, and historical Bitbucket PR discussions.
- **Capabilities:**
  - Answers "why was this built this way?" queries with direct citations to the underlying Confluence pages, Jira issues, and PRs.
  - Surfaces conflicting or outdated documentation when code has diverged from an older spec.
  - Helps onboard engineers onto unfamiliar modules by summarizing historical context and key contributors.

### 2.4 Incident Intelligence
**Goal:** Shorten Mean Time to Resolution (MTTR) by connecting active incidents to recent changes, affected code paths, and historical postmortems.

- **Inputs:** Incident tickets (Jira Service Management / Jira), recent Bitbucket deployments and commits, Code Dependency Graph, and Confluence postmortems/runbooks.
- **Capabilities:**
  - Correlates incident symptoms and affected components with recent code changes in the dependency neighborhood.
  - Retrieves relevant past incidents, runbooks, and postmortem action items from Confluence.
  - Drafts structured investigation summaries and follow-up tasks for post-incident review.

---

## 3. Shared Context Integration & Workflow Automation

All four modules sit on top of two shared platform pillars:

1. **Shared Context Integration**
   - Normalizes entities across Jira (projects, epics, issues, comments), Confluence (spaces, pages, ADRs, postmortems), Bitbucket (repositories, commits, PRs, diffs, source files), and—over time—Atlassian Teamwork Graph (people, teams, cross-tool relationships).
   - Maintains explicit cross-system links (e.g., Jira issue ↔ Bitbucket PR ↔ modified files ↔ Confluence spec) so every module benefits from a single, consistent engineering graph.

2. **Agentic Workflow Automation**
   - Moves beyond read-only Q&A by executing scoped, auditable actions within Atlassian tools.
   - Examples:
     - Posting a structured Change Impact Report as a Bitbucket PR comment or Jira issue panel update.
     - Flagging a stalled critical-path Jira issue with its blocking PRs.
     - Creating draft Confluence postmortem or ADR updates when code changes diverge from documented architecture.
   - **Human-in-the-loop by default:** Automated writes (comments, status suggestions, task creation) require explicit configuration or user confirmation.

---

## 4. MVP Priorities vs. Future Capabilities

To ensure a focused, deliverable initial release (hackathon MVP) without over-engineering, scope is strictly divided:

### MVP Priorities (Phases 1–5)
- **Atlassian Forge App Foundation:** TypeScript backend + React Custom UI running inside Jira/Atlassian Cloud.
- **Core Context Integration:** Read-only ingestion and linking for Jira issues, Confluence pages, and Bitbucket repositories/PRs.
- **Engineering Knowledge Engine + Code Dependency Graph (v1):** Normalized entity store, text chunking/retrieval, and static import/module dependency parsing for supported languages (e.g., TypeScript/JavaScript).
- **Primary MVP Intelligence Modules:**
  - **Change Impact Intelligence** (PR/issue blast radius + requirement alignment)
  - **Project Investigation Intelligence** (sprint/epic bottleneck & delay analysis)
- **Basic Workflow Actions:** Generating structured impact/investigation reports and posting user-approved summaries back to Jira/Bitbucket.

### Future Capabilities (Post-MVP / Bonus Targets)
- **Full Organizational Memory & Incident Intelligence:** Dedicated UIs, contradiction detection, and incident-to-commit correlation.
- **Rovo Agents & MCP Integration:** Exposing DevContext intelligence as Atlassian Rovo agents and Model Context Protocol (MCP) tools. *(Future target; not yet implemented or eligible.)*
- **Atlassian Teamwork Graph Integration:** Enriching DevContext with organizational people/team/collaboration signals from Teamwork Graph. *(Future target; not yet implemented or eligible.)*
- **Multi-Language Code Dependency Analysis:** Expanding AST/import parsing beyond initial languages.
- **Atlassian Marketplace Readiness:** Multi-tenant hardening, security review, billing/licensing, and Marketplace listing.
