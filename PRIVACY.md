# Privacy Policy — DevContext

**Operator:** Independent Developer — DevContext  
**Preparation Date:** December 19, 2026  
**Contact:** `aadeshgund.2006@gmail.com`

---

## 1. Overview

DevContext is an Atlassian Forge application (`ari:cloud:ecosystem::app/143ede36-51c8-4f82-885e-4880f9cb7cd6`) that provides contextual engineering insights inside Jira issues (`jira:issuePanel`).

This policy describes how DevContext accesses and processes data based on its current implementation.

---

## 2. Data Processed

DevContext requests the following read-only permissions in `manifest.yml`:
- `read:jira-work`
- `read:page:confluence`

When a user opens or interacts with the DevContext panel on a Jira issue, the app may read and process:
- **Jira issue data:** issue fields (such as summary, description, status, priority, issue type, and timestamps), issue relationships and remote links, comments, and status transition history.
- **Confluence page data (when accessible and authorized):** content and metadata of Confluence pages linked from the Jira issue.
- **User-entered panel inputs:** search queries or module/file paths entered into the panel during a session.

Because Jira issues, comments, changelogs, and Confluence pages are created by users, that content may contain personal information (such as author display names, account identifiers, or text within issue descriptions and comments).

**Sample Repository Mode:** DevContext includes an optional, opt-in sample repository mode (`devcontext-sample`) that uses synthetic TypeScript demo data. It does not connect to or read from a live external code repository.

---

## 3. Purpose of Processing

DevContext processes the data above solely to render deterministic engineering context inside the Jira issue panel, including:
- Issue context summaries and linked references
- Change-impact analysis (using synthetic sample repository data when explicitly enabled)
- Project investigation signals (blockers, subtasks, status rework, and context search)
- Organizational memory search across indexed issue and comment context
- Incident triage summaries and status/comment timelines

---

## 4. Storage and Retention

DevContext does **not** use Forge Storage or an external application database to persist users' Jira issue data, Confluence content, or personal data. Retrieved data is processed transiently in memory during Forge resolver invocations to return responses to the Jira issue panel.

---

## 5. Data Sharing and Infrastructure

DevContext runs on Atlassian Forge (`nodejs24.x`) and retrieves Atlassian data through Forge's built-in Jira and Confluence APIs (`requestJira` and `requestConfluence`). `manifest.yml` does not declare external egress permissions, and the application code does not transmit data to third-party servers.

Data handling within Atlassian Cloud and Forge runtime execution (including any platform-level operational logs) is subject to Atlassian's Forge platform infrastructure.

---

## 6. Security and Access Controls

Access to Jira and Confluence data is governed by:
- The read-only scopes declared in `manifest.yml` and approved during installation.
- The permissions and authorization context of the Atlassian site and Forge invocation.

DevContext does not modify Jira issues, comments, or Confluence pages.

---

## 7. User and Administrator Controls

Atlassian site administrators control whether DevContext is installed on their site, can review the requested permissions before and after installation, and may uninstall the application at any time through Atlassian site administration to revoke access.

---

## 8. Policy Updates

This policy may be updated as DevContext evolves (for example, if persistent storage or external repository integrations are added in future versions). Any updates will be reflected in this document with an updated preparation or revision date.

---

## 9. Contact

For questions or concerns regarding this privacy policy or DevContext's data handling, contact:

- **Operator:** Independent Developer — DevContext
- **Email:** `aadeshgund.2006@gmail.com`
