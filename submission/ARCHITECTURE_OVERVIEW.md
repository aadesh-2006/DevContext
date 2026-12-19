# DevContext — Architecture Overview

## 1. System Architecture
DevContext is implemented as a **modular TypeScript monolith** on **Atlassian Forge** (`nodejs24.x`), with a React 19 + TypeScript Custom UI (`static/frontend`) communicating with Forge resolver functions via `@forge/bridge`.

```mermaid
flowchart TB
    subgraph UI["Forge Custom UI (React + TypeScript)"]
        App["App.tsx (6 Accessible Tabs)"]
        Ctrl["panelController.ts (Lifecycle, Epoch & Seq Guards)"]
        MD["MarkdownPreview.tsx (XSS-Safe Renderer)"]
        App --> Ctrl
        App --> MD
    end

    subgraph Resolvers["Forge Resolver Layer (src/index.ts)"]
        R1["getHealthStatus"]
        R2["getIssueContext"]
        R3["analyzeChangeImpact"]
        R4["investigateIssueContext / searchProjectContext"]
        R5["queryOrganizationalMemory"]
        R6["analyzeIncidentContext"]
    end

    subgraph Services["Service & Security Layer (src/services/)"]
        ICS["issueContextService (Trusted req.context, Bounded Fetches)"]
        CIS["changeImpactService"]
        IVS["investigationService"]
        MMS["memoryService"]
        INS["incidentService"]
    end

    subgraph Core["Knowledge & Deterministic Intelligence"]
        Norm["Normalization (ADF, Jira, Confluence, References)"]
        Graph["Code Dependency Graph v1 (TS/JS Static Imports)"]
        Repo["RepositorySnapshot + Opt-In Sample Provider"]
        Idx["Unified Engineering Context Index (In-Memory)"]
        Engines["Deterministic Analyzers (Impact, Investigation, Memory, Incident)"]
    end

    subgraph Atlassian["Atlassian Cloud APIs (api.asUser)"]
        Jira["Jira REST API v3 (read:jira-work)"]
        Conf["Confluence REST API v2 (read:page:confluence)"]
    end

    Ctrl -->|"@forge/bridge invoke"| Resolvers
    Resolvers --> Services
    CIS & IVS & MMS & INS --> ICS
    ICS --> Jira
    ICS --> Conf
    ICS --> Norm
    Norm --> Idx
    Repo --> Graph
    Graph --> Engines
    Idx --> Engines
```

---

## 2. Layer-by-Layer Breakdown

### Forge Custom UI & Lifecycle (`static/frontend/src/`)
- **`panelController.ts`:** Eliminates duplicate mount-time API fan-out (loads only `getHealthStatus` and `getIssueContext` on mount; lazy-loads `investigateIssueContext` on tab open). Enforces per-operation `inFlight` deduplication, monotonic `requestSeq` counters, and `issueEpoch` resets when Jira issue identity changes.
- **`App.tsx`:** WAI-ARIA `tablist` / `tabpanel` navigation (`Context`, `Impact`, `Investigation`, `Memory`, `Incident`, `Health`) with keyboard support (`ArrowLeft`, `ArrowRight`, `Home`, `End`) and compact `.issue-header-bar`.
- **`MarkdownPreview.tsx` & `markdown.ts`:** Parses `#`–`###` headings, `- ` lists, `**bold**`, `*italic*`, and `` `code` `` into React elements without `dangerouslySetInnerHTML`.

### Resolvers & Services (`src/resolvers/`, `src/services/`)
- Every interactive resolver extracts Jira issue identity exclusively from trusted Forge `req.context` (`extractIssueIdOrKey`), never from client payloads.
- Input validation in `incidentService` bounds file counts (`MAX_SUSPECTED_FILES = 25`), path lengths (`512` chars), `repositoryId`/`ref` lengths (`256` chars), null bytes, and `..` traversal segments; `changeImpactService`, `investigationService`, and `memoryService` likewise validate and bound their respective payloads.

### Jira & Confluence Integration (`src/integrations/`, `src/normalization/`)
- **`http.ts`:** Bounded retries with `Retry-After` parsing (seconds & HTTP-date) and sanitized client-safe `IntegrationError` mapping (`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`, `UPSTREAM_ERROR`).
- **`jiraClient.ts` & `jiraNormalizer.ts`:** Uses `api.asUser().requestJira()` for issue fields, remote links, bounded changelog (`<= 50` histories), and bounded comments (`<= 25` comments), tracking `COMPLETE` / `INCOMPLETE` / `UNAVAILABLE`.
- **`confluenceClient.ts` & `confluenceNormalizer.ts`:** Uses `api.asUser().requestConfluence()` for up to 3 linked numeric Confluence pages per invocation, isolating individual page errors without failing primary Jira context.

### Engineering Knowledge & Deterministic Intelligence (`src/knowledge/`, `src/intelligence/`)
- **Code Dependency Graph v1:** Pure TS/JS import/re-export/require parser, path & `tsconfig` alias resolver, cycle-safe O(V + E) blast-radius analysis.
- **Unified Context Index:** Normalizes Jira issues, Jira comments, Confluence pages, and code files into deduplicated entities, links, and deterministically scored text chunks.
- **Four Pure Analyzers:** Deterministic pipelines for Change Impact, Project Investigation (excluding no-op same-status transitions from rework), Organizational Memory (decision cues + staleness), and Incident Triage (heuristic classification + chronological timeline + Markdown draft).

### Repository Snapshot Abstraction & Sample Provider Limitations
- **`RepositorySourceProvider` (`src/knowledge/repository/`):** Source-agnostic interface (`fetchSnapshot`) with `createInMemoryRepositoryProvider` deep-cloning on every read.
- **Opt-In Sample Provider (`sampleRepositoryProvider.ts`):** Because Bitbucket OAuth is deferred and no live `RepositorySourceProvider` is wired in `src/index.ts`, `useSampleRepository` defaults to `false` (`NO SNAPSHOT`). When explicitly opted in, it supplies a bounded (`< 10 KB`), 6-file synthetic TypeScript snapshot (`devcontext-sample@main`), badged `SAMPLE SNAPSHOT (DEMO)` with explicit disclaimers.
