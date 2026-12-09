# ADR 0001: Platform and Technology Direction

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** DevContext Maintainers

---

## 1. Context

DevContext aims to unify engineering context across Jira, Confluence, Bitbucket, and Atlassian Teamwork Graph to deliver Change Impact Intelligence, Project Investigation, Organizational Memory, Incident Intelligence, and human-approved workflow automation. Before writing application code, we need to establish clear decisions on the runtime platform, primary language/UI stack, repository hosting model, and architectural boundaries.

---

## 2. Decisions

### 2.1 Atlassian Forge as the Primary Platform
We will build DevContext on **Atlassian Forge** as the primary application platform.

**Rationale:**
- **Native Atlassian Hosting & Shared Tenant Isolation:** Forge provides managed cloud compute and installation-scoped Forge Storage without requiring us to operate external infrastructure. Tenant isolation remains a shared responsibility: while Forge isolates storage per installation, application code must still prevent cross-tenant leakage via shared module-level state or in-memory caches.
- **Built-in Auth & Permissions:** Forge provides authenticated Atlassian API access through `asUser()` and `asApp()`, governed by declared `manifest.yml` scopes and user/app permissions across Jira, Confluence, and Bitbucket (rather than managing arbitrary external API tokens).
- **Native UI Extensibility:** Forge lets us embed DevContext directly inside Jira issues, project views, Confluence pages, and Bitbucket PRs where engineers already work.
- **Ecosystem Alignment:** Forge is the required foundation for future Atlassian Marketplace distribution, Rovo agent extensions, and Teamwork Graph integration.

**Trade-offs:**
- Forge imposes runtime execution limits (memory, timeout, storage quotas) compared to self-hosted servers. Heavy tasks such as repository parsing must be designed incrementally and asynchronously within Forge's async event/queue model.

---

### 2.2 TypeScript and React (Forge Custom UI)
We will use **TypeScript** for all backend Forge functions/resolvers and **React with Forge Custom UI** for the frontend.

**Rationale:**
- **End-to-End Type Safety:** Sharing canonical entity types (`Issue`, `PullRequest`, `DependencyNode`, `ImpactBrief`) between backend and frontend reduces integration bugs.
- **Rich Interactive Visualizations:** Forge UI Kit is well-suited for simple forms, but DevContext requires interactive dependency/blast-radius graphs, investigation timelines, and citation-linked knowledge views—all of which require React Custom UI.
- **Ecosystem Fit:** Atlassian's Forge SDK, CLI, and TypeScript/React tooling are first-class and well-supported.

---

### 2.3 Bitbucket as an Integrated Data Source (Not Self-Hosting Repo)
DevContext's own source code is hosted on **GitHub (`aadesh-2006/DevContext`)**, while **Bitbucket** is an integrated target data source analyzed by the platform.

**Rationale:**
- **Separation of Concerns:** The repository where DevContext is developed does not need to live on Bitbucket for DevContext to ingest and analyze Bitbucket Cloud repositories via API.
- **Clear Development Workflow:** Keeping DevContext's source on GitHub allows standard GitHub-based collaboration, CI, and issue tracking while treating Bitbucket Cloud workspaces/repositories strictly as external customer/test data sources.

---

### 2.4 Modular Monolith Over Microservices
We will structure DevContext as a **modular monolith** inside Forge rather than a distributed microservices architecture.

**Rationale:**
- Keeps deployment, debugging, and iteration fast during the MVP phase.
- Clear internal module boundaries (Integration, Ingestion, Knowledge/Graph, Intelligence, Automation) preserve the option to extract compute-intensive workers later only if Forge runtime limits require it.

---

## 3. Architectural Assumptions & Open Decisions

The following assumptions and decisions remain open and will be revisited during implementation:

1. **LLM Provider & Inference Hosting:** Which LLM provider(s) and Forge egress/gateway pattern will be used for reasoning and embeddings, and how will tenant data privacy/redaction be enforced?
2. **Storage & Vector/Graph Indexing Limits:** Whether Forge Storage (key-value/entity store) is sufficient for the MVP Code Dependency Graph and text chunk retrieval, or whether an external/companion index is needed at larger repository scales.
3. **Bitbucket Code Sync Strategy:** How large repositories will be fetched and parsed incrementally via Bitbucket REST APIs within Forge function timeout limits (e.g., fetching only changed files + manifest/import trees on PR events).
4. **Language Coverage for Code Dependency Graph:** Initial MVP scope targets TypeScript/JavaScript static import analysis; support for additional languages (Python, Java, Go) is deferred.
5. **Rovo & Teamwork Graph APIs:** Exact integration patterns for Rovo agents, MCP, and Teamwork Graph will be finalized post-MVP as platform capabilities and project scope mature.
