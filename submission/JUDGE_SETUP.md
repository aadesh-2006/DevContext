# DevContext — Judge Setup & Testing Instructions

This guide explains how Atlassian Codegeist 2026 judges can install, access, and evaluate **DevContext** on Jira Cloud.

- **Public GitHub Repository:** https://github.com/aadesh-2006/DevContext
- **Public Privacy Policy:** https://github.com/aadesh-2006/DevContext/blob/main/PRIVACY.md
- **Forge App ID:** `ari:cloud:ecosystem::app/143ede36-51c8-4f82-885e-4880f9cb7cd6`
- **Production Deployment:** `2.0.0` (Active, `Sharing with anyone`, Jira-only distribution; `development` is `3.3.0` due to Forge independent per-environment versioning—both deployed from the same application source `8de5d61`)
- **Forge Module:** `jira:issuePanel` (`DevContext`)
- **Runtime:** `nodejs24.x`

---

## 1. Prerequisites

- An **Atlassian account** and a **Jira Cloud** site (Jira Software / Jira Cloud).
- **Jira Cloud site administrator permissions** on the target site to install a Forge app.
- Approval of the app's requested read-only scopes (`read:jira-work`, `read:page:confluence`) during installation.
- *(Optional, for self-building from source)* Node.js (`>= 20` / `nodejs24.x` target), npm, and the Atlassian Forge CLI (`@forge/cli`).

---

## 2. Required Atlassian Product & Scopes

- **Required Atlassian Product:** **Jira** (`jira:issuePanel`)
- **Optional Product:** **Confluence** (used only when reading Confluence pages linked from Jira issues; not required for the panel to run)
- **Declared Manifest Scopes (`manifest.yml`):**
  - `read:jira-work` — Read Jira issue details, relationships, changelogs, and comments.
  - `read:page:confluence` — Read Confluence pages linked from Jira issues when Confluence is available and authorized.

DevContext uses read-only scopes and does not mutate Jira issues, comments, or Confluence pages.

---

## 3. Installation Steps

### Option A: Install via Forge Distribution Link *(Recommended for Judges)*

DevContext is deployed to `production` (`v2.0.0`, Active) with Forge Distribution set to **`Sharing with anyone`** for **Jira**.

1. Open the verified **Forge Installation Link**:
   `https://developer.atlassian.com/console/install/143ede36-51c8-4f82-885e-4880f9cb7cd6?signature=AYABeGLqAIL1G33623aSJxn3jdEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUv7C5lTxxQ%2B%2B8ojJdh0azQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHeYgt6uQO3Mu3QXSQIBEIA7lh1aQGhYK3yAp6mistVdrad1b8kCQ0rmoTgQYf9saGAY7Z1sj8JiNCzDsof0iclj7jy7Ss2hKcfsNpgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEHzcHs7LlPoVD0jwyseVWJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMT%2BPxz6pcSArw6mE7AgEQgDupgr4T%2Fs9SK7TnOKF9cqLG8nwU3AtSzykkZDeHJMooKrkZQXzyvURrrp%2FbWMYErw7IrMB2vub6zVxGOAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdVtdmMO7478FpM7QMl5lfYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAydfRA6Tn%2Be29U%2BEdYCARCAOyhSfk%2BmOsO9vC%2FNiZD7aMlYU66Q83BVJBP1eU1Kn7QoaVi9ALjgeJpdHHR1%2BzGsyYNkz71V5xysShSmAgAAAAAMAAAQAAAAAAAAAAAAAAAAANR65u5GkHA4LIvcblt5tOD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQyFx3%2BruG0HEu9vga697QSGsYjllSQlP3lzgtIFS3qhaMzf8lPSRyeC%2FxxRDBtg7ynLrCX5HDAaf8JLOk53%2FFins%3D&product=jira`
2. Select your target **Jira Cloud** site (requires site administrator permissions).
3. Review and approve the requested read-only scopes (`read:jira-work`, `read:page:confluence`).
4. Click **Get app** to complete installation.

### Option B: Deploy & Install from Public Source (Self-Hosted Verification)

1. Clone the repository:
   ```bash
   git clone https://github.com/aadesh-2006/DevContext.git
   cd DevContext
   ```
2. Install dependencies and build the backend and Custom UI frontend:
   ```bash
   npm install
   npm run build
   ```
   *(Optional)* Run the full validation suite (`typecheck`, `lint`, `test`, `build`):
   ```bash
   npm run validate
   ```
3. Register, deploy, and install to your own Jira Cloud site with Forge CLI:
   ```bash
   forge login
   forge register
   forge deploy -e development
   forge install --site <your-site>.atlassian.net --product jira -e development
   ```

---

## 4. How to Open DevContext on a Jira Issue

1. Open any Jira issue in your installed Jira Cloud site.
2. In the issue view, locate the **DevContext** panel under the issue panels / Apps section (or click the **DevContext** button in the issue action bar to expand the panel).
3. On initial mount, DevContext loads only the **Context** overview and **Health** status to avoid unnecessary API calls. The **Investigation** tab loads lazily when opened, and **Impact**, **Memory**, and **Incident** run on demand.

---

## 5. Reproducing the `DCD-2` Demo Scenario

To reproduce the end-to-end demo scenario (matching the `DCD-2` walkthrough):

### Setup a Demo Jira Issue (if testing on your own Jira site)
1. Create a blocking Task (e.g., `Rotate expired Redis signing keys for session store`, Priority: `Highest`, Status: `In Progress`).
2. Create a primary Story/Incident issue (e.g., `Production outage: auth session refresh failing under peak load`, Priority: `Highest`) and link it as **is blocked by** the Task above.
3. Add a Subtask (e.g., `Add canary check for session refresh 401 spike`).
4. Transition the primary issue through a rework cycle (e.g., `To Do` → `In Progress` → `To Do` → `In Progress`).
5. Add two engineering comments on the primary issue:
   - Comment 1 explaining the architectural decision (e.g., *"Decision: keep session refresh stateless and avoid sticky sessions; validate signed tokens against Redis key rotation."*).
   - Comment 2 noting suspected modules (`src/auth/session.ts`, `src/api/authRoutes.ts`).

### Walkthrough Across All 6 Tabs
1. **Context Tab:**
   - Verify issue summary, type, priority, status, blocker link, subtask, and comments load accurately.
2. **Impact Tab:**
   - Toggle **Use built-in sample TypeScript repository (demo mode)** ON.
   - Enter `src/auth/session.ts` and click **Analyze Impact**.
   - Verify direct/transitive dependents, `SAMPLE DEMO DATA` provenance badge, and explicit synthetic-data disclaimer.
3. **Investigation Tab:**
   - Click the **Investigation** tab (loads lazily).
   - Verify `BLOCKED` status, active blocker detection, incomplete subtask detection, and status rework cycle detection.
   - Search for `session` in Context Search to inspect matching indexed chunks.
4. **Memory Tab:**
   - Enter query `Why was session refresh kept stateless?` and click **Search Memory**.
   - Verify the cited Jira comment decision cue and source provenance.
5. **Incident Tab:**
   - Toggle **Use built-in sample TypeScript repository (demo mode)** ON.
   - Enter `src/auth/session.ts` and click **Analyze Incident**.
   - Verify incident classification (heuristic/type-based), chronological status/comment timeline, and safely rendered Markdown triage draft.
6. **Health Tab:**
   - Verify status `OK`, Forge runtime version (`2.0.0` on production installations; `3.3.0` on the author's development site), and explicit capability/provider availability indicators.

---

## 6. Known Limitations

- **Jira-Only Distribution:** External Forge distribution is enabled (`Sharing with anyone`) for **Jira** only. Live Jira integration reads issue fields, relationships, comments, and changelogs via `api.asUser()`.
- **Confluence Activation:** On sites without Confluence activated or where the app is not installed for Confluence, linked Confluence pages are reported transparently as inaccessible/unavailable rather than failing silently.
- **Bitbucket & Live Repository Provider:** Bitbucket OAuth and live `RepositorySourceProvider` wiring are deferred. Repository dependency analysis uses the explicit, opt-in synthetic TypeScript sample repository (`devcontext-sample`) when enabled by the user, and every output clearly labels it as `SAMPLE DEMO DATA`.
- **Deterministic Analysis:** All four intelligence modules run deterministic, evidence-backed analysis and retrieval without external LLM calls.
