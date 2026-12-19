# DevContext — Devpost Submission Draft

## Project Name
**DevContext**

## Tagline
*Deterministic Engineering Intelligence & Context Unification for Atlassian Forge*

## Category
**Apps for Software Teams**

---

## The Problem
Modern software engineering context is fragmented across Jira issues, Confluence specs, and source repositories. When a production issue hits or a developer prepares a change, engineers lose time manually piecing together:
- **Why** an architecture decision was made (buried in Jira comment threads or Confluence pages).
- **Why** an issue is actually delayed (hidden blockers, incomplete subtasks, and status rework cycles).
- **What** downstream modules could be affected by a proposed file change.
- **How** to assemble a factual, evidence-backed incident triage brief without guessing.

Generic AI chatbots often hallucinate root causes or invent missing context instead of telling engineers what evidence is actually available—and what is missing.

---

## What DevContext Does (The Solution)
**DevContext** is an Atlassian Forge (`nodejs24.x`) Jira issue-panel application that unifies Jira issue context, linked Confluence documentation, and static TypeScript/JavaScript dependency analysis into **four deterministic intelligence modules** inside a clean, 6-tab Custom UI:

1. **Context (`getIssueContext`):** Displays normalized Jira issue details, inward/outward blocker links, subtasks, detected cross-system references (Jira, Confluence, Bitbucket links), and linked Confluence page excerpts (when Confluence is active and permitted).
2. **Change Impact (`analyzeChangeImpact`):** Analyzes proposed changed file paths against a static TypeScript/JavaScript Code Dependency Graph to separate **Confirmed Structural Impact** (direct & transitive dependents, cycles, structural risk) from **Possible Documentation Matches** and **Insufficient Evidence**. Includes an explicit, opt-in **Sample Repository Mode (`SAMPLE SNAPSHOT (DEMO)`)** for demonstrations without Bitbucket OAuth.
3. **Project Investigation & Context Search (`investigateIssueContext`, `searchProjectContext`):** Lazy-loads explainable workflow signals—unresolved blockers, incomplete subtasks, genuine status rework cycles (excluding same-status no-op transitions), unassigned active work, and inaccessible docs—alongside deterministic keyword search across Jira descriptions, comments, and Confluence pages.
4. **Organizational Memory (`queryOrganizationalMemory`):** Answers rationale questions (e.g., *"Why was session refresh kept stateless?"*) with citation-backed snippets, decision-cue detection (`decided`, `because`, `trade-off`, etc.), and documentation staleness signals.
5. **Incident Intelligence (`analyzeIncidentContext`):** Classifies incident-like issues (explicitly distinguishing heuristic matches from verified JSM incident types), assembles a chronological timeline from Jira transitions and comments, matches runbook/mitigation cues, analyzes optional dependency neighborhoods, and renders a safe Markdown `Post-Incident Triage Draft`.
6. **Health (`getHealthStatus`):** Reports backend reachability and the live Forge runtime deployment version via `getAppContext().appVersion` (e.g., `2.0.0` in `production`, `3.3.0` in `development`).

---

## Target Users
- **Software Engineers:** Assess module blast radius and recover past design decisions without interrupting teammates.
- **Tech Leads & Engineering Managers:** Spot hidden blockers, rework loops, and incomplete subtasks directly on an issue.
- **On-Call Responders:** Assemble a factual incident timeline, mitigation notes, and triage draft in seconds.

---

## Technical Implementation
- **Platform:** Atlassian Forge (`nodejs24.x` runtime, `jira:issuePanel`, `@forge/resolver`, `@forge/api`, `@forge/bridge`).
- **Frontend:** React 19 + TypeScript Custom UI bundled with Vite, organized into six WAI-ARIA accessible tabs (`Context`, `Impact`, `Investigation`, `Memory`, `Incident`, `Health`) with request-sequence/epoch stale-response guards and a dependency-free, XSS-safe Markdown renderer (`MarkdownPreview`).
- **Backend Architecture:** Modular TypeScript monolith separating `integrations` (bounded HTTP retries with `Retry-After`), `normalization` (ADF extraction & reference parsing), `knowledge` (TS/JS static import/dependency graph, `RepositorySnapshot` filtering, `tsconfig` alias discovery, Unified Context Index), `intelligence` (pure deterministic analyzers), `services` (trusted `req.context` enforcement & input validation), and `resolvers`.
- **Scopes:** Minimum read-only permissions: `read:jira-work` and `read:page:confluence` via `api.asUser()`.
- **Verification:** `17` Vitest test files (**105 passing tests**), strict TypeScript typechecking (`tsc --noEmit` + frontend `tsc -b`), ESLint, and `forge lint --non-interactive` (`0` issues).

---

## What Makes DevContext Different
- **Deterministic & Grounded First:** Every insight is derived deterministically from real Jira/Confluence payloads and static import graphs—no fabricated root causes or ungrounded LLM claims.
- **Honest Evidence Provenance:** DevContext explicitly tracks `COMPLETE`, `INCOMPLETE`, and `UNAVAILABLE` states for Jira changelogs, comments, Confluence fetches, and repository snapshots.
- **Strict Opt-In Sample Mode:** Because Bitbucket OAuth is deferred in this MVP, repository-backed tabs default to `NO SNAPSHOT` and only use synthetic TypeScript demo files when the user explicitly checks `Use built-in sample TypeScript repository (demo mode)`—badged `SAMPLE SNAPSHOT (DEMO)` with explicit disclaimers.

---

## Challenges & Engineering Decisions
- **Avoiding False-Positive Rework & Doc Matches:** Live testing on Jira revealed that same-status transitions (`To Do → To Do`) triggered false rework signals and generic `"incident"` text in Jira descriptions matched as a "runbook." Both were fixed with targeted normalization/filtering and regression tests.
- **Cross-Product Scope & Context Constraints:** Direct Bitbucket workspace/OAuth resolution from a Jira issue panel was deferred rather than hardcoding workspace assumptions; instead, we built a clean `RepositorySourceProvider` abstraction and opt-in sample provider so the graph engine works today and swaps cleanly to Bitbucket later.
- **Eliminating Mount Fan-Out:** Consolidated six stacked panel sections into accessible tabs and moved `investigateIssueContext` to lazy tab-open loading, cutting mount-time upstream calls in half.

---

## Current Limitations & Future Scope
- **Current MVP Scope:** Read-only Jira integration (`read:jira-work`), Confluence client (`read:page:confluence`, ready for sites with Confluence activated), in-memory per-invocation indexing, heuristic incident classification, and opt-in synthetic TypeScript sample repository snapshots.
- **Future Roadmap (Post-MVP):** Bitbucket Cloud OAuth & live `RepositorySourceProvider`, Forge Storage persistence for workspace-wide indexing, human-approved workflow write-backs, Atlassian Rovo Agents & MCP tools, and Atlassian Teamwork Graph enrichment.

---

## Installation & Links
- **GitHub Repository:** https://github.com/aadesh-2006/DevContext
- **Privacy Policy:** https://github.com/aadesh-2006/DevContext/blob/main/PRIVACY.md
- **Forge Distribution:** `Sharing with anyone` (`production` `v2.0.0`, Jira-only distribution; requires Atlassian account, Jira Cloud site administrator permissions, and scope approval)
- **Judge Installation URL:** `https://developer.atlassian.com/console/install/143ede36-51c8-4f82-885e-4880f9cb7cd6?signature=AYABeGLqAIL1G33623aSJxn3jdEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUv7C5lTxxQ%2B%2B8ojJdh0azQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHeYgt6uQO3Mu3QXSQIBEIA7lh1aQGhYK3yAp6mistVdrad1b8kCQ0rmoTgQYf9saGAY7Z1sj8JiNCzDsof0iclj7jy7Ss2hKcfsNpgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEHzcHs7LlPoVD0jwyseVWJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMT%2BPxz6pcSArw6mE7AgEQgDupgr4T%2Fs9SK7TnOKF9cqLG8nwU3AtSzykkZDeHJMooKrkZQXzyvURrrp%2FbWMYErw7IrMB2vub6zVxGOAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdVtdmMO7478FpM7QMl5lfYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAydfRA6Tn%2Be29U%2BEdYCARCAOyhSfk%2BmOsO9vC%2FNiZD7aMlYU66Q83BVJBP1eU1Kn7QoaVi9ALjgeJpdHHR1%2BzGsyYNkz71V5xysShSmAgAAAAAMAAAQAAAAAAAAAAAAAAAAANR65u5GkHA4LIvcblt5tOD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQyFx3%2BruG0HEu9vga697QSGsYjllSQlP3lzgtIFS3qhaMzf8lPSRyeC%2FxxRDBtg7ynLrCX5HDAaf8JLOk53%2FFins%3D&product=jira`

---

## Built With
`Atlassian Forge` · `TypeScript` · `React` · `Vite` · `Jira REST API v3` · `Confluence REST API v2` · `Vitest` · `ESLint`
