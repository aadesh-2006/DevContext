# DevContext

**AI-powered Engineering Intelligence & Workflow Automation Platform for the Atlassian Ecosystem**

DevContext connects **Jira**, **Confluence**, **Bitbucket**, and **Atlassian Teamwork Graph** to help engineering teams understand requirements, analyze code-change impact, investigate project delays, recover organizational knowledge, investigate incidents, and automate repetitive engineering workflows.

> **Status:** Phase 0 (Product & Architecture Foundation) complete; currently in **Phase 1: Forge Application Foundation**. No application code or live integrations have been implemented yet.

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

## Development Status

- **Completed**: Phase 0 — Product & Architecture Foundation (repository initialization and foundational documentation: `README.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and `docs/decisions/0001-platform-and-technology-direction.md`).
- **Current Phase**: Phase 1 — Forge Application Foundation.
- **Not Yet Implemented**: Forge app manifest/scaffolding, Atlassian API connectors, ingestion/sync pipelines, code dependency parser, intelligence modules, and Custom UI.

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
