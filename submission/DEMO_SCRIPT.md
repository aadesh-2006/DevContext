# DevContext — Demo Script (Target: ~4 min 30 sec)

> **Important Devpost Rule:** Codegeist 2026 requires the demo video to be **under 5 minutes**. Keep pacing crisp so the recording lands at **4:15–4:45**.

**Target Issue:** `https://aadeshgund2006.atlassian.net/browse/DCD-2` (`DevContext Demo` / `DCD`, Forge `development` `v3.3.0`)

---

## 0:00 – 0:40 | Opening Problem & Hook
- **Visual:** Start on `DCD-2` in Jira (`Production outage: auth session refresh failing under peak load`) with the **DevContext** issue panel visible.
- **Narration:**
  > "When a production issue lands in Jira, the context an engineer needs is scattered across issue links, comment threads, workflow history, and code dependencies. Most AI tools just summarize the ticket—or worse, guess a root cause.
  >
  > **DevContext** is an Atlassian Forge app that brings deterministic engineering intelligence directly into the Jira issue panel, with strict evidence provenance—always telling you what it knows, and what it *cannot* see."

---

## 0:40 – 1:15 | Tab 1: Context (`DCD-2`)
- **Visual:** Show the **Context** tab on `DCD-2`. Point out the compact header (`DCD-2`, summary, `In Progress`), `is blocked by DCD-1`, subtask `DCD-3`, and `Detected Cross-System References: Jira DCD-1`.
- **Narration:**
  > "On `DCD-2`, DevContext extracts the trusted issue context using `api.asUser()`—never trusting client-supplied issue keys—and immediately surfaces our unresolved blocker `DCD-1` and open subtask `DCD-3`."

---

## 1:15 – 2:00 | Tab 2: Investigation & Context Search
- **Visual:** Click the **Investigation** tab (note lazy loading). Point out `BLOCKED`, `CHANGELOG: COMPLETE`, the 4 signals (`DCD-1` HIGH blocker, `DCD-3` MEDIUM subtask, `To Do, In Progress` rework cycle, unassigned active work), and type `session` in **Investigate Context Search** → click **Search**.
- **Narration:**
  > "Opening Investigation triggers lazy analysis—avoiding redundant API calls on mount. DevContext flags the issue as `BLOCKED`, detects a genuine `To Do → In Progress → To Do → In Progress` rework cycle—while ignoring no-op transitions—and lets us deterministically search across the issue and its comments."

---

## 2:00 – 2:35 | Tab 3: Organizational Memory
- **Visual:** Click the **Memory** tab. Enter `Why was session refresh kept stateless?` and click **Ask Memory**. Point out the retrieved `Decision:` comment and `decided, decision, because, trade-off` cues.
- **Narration:**
  > "In Organizational Memory, asking *'Why was session refresh kept stateless?'* retrieves the exact decision comment with author attribution and heuristic decision cues (`decided`, `because`, `trade-off`)—grounded in real Jira data, not hallucinated prose."

---

## 2:35 – 3:25 | Tab 4: Change Impact (Opt-In Sample Mode)
- **Visual:** Click the **Impact** tab. First point out the unchecked demo checkbox (`NO SNAPSHOT` by default), then check **Use built-in sample TypeScript repository (demo mode)**, enter `src/auth/session.ts`, and click **Analyze Impact**. Highlight `SAMPLE SNAPSHOT (DEMO)`, `Direct dependents: 2 | Transitive dependents: 4`, the 4 affected modules, and the synthetic-data disclaimer.
- **Narration:**
  > "Bitbucket OAuth is deferred in this MVP, so DevContext never pretends a live repository is connected. By default it reports `NO SNAPSHOT`. For demonstration, we can explicitly opt into our built-in synthetic TypeScript sample repository, which runs our static Code Dependency Graph on `src/auth/session.ts`, identifies 2 direct and 4 transitive dependents, and clearly badges the output `SAMPLE SNAPSHOT (DEMO)`."

---

## 3:25 – 4:10 | Tab 5: Incident Intelligence & Tab 6: Health
- **Visual:** Click **Incident**, check sample mode, enter `src/auth/session.ts`, click **Analyze Incident**. Highlight `HEURISTIC INCIDENT MATCH`, `SAMPLE SNAPSHOT (DEMO)`, the chronological timeline, and the safely rendered Markdown **Post-Incident Triage Draft**. Then click **Health** and point out `OK` and `Version: 3.3.0`.
- **Narration:**
  > "Incident Intelligence heuristically classifies the outage, builds a unified timeline of transitions and comments, and renders a safe Markdown triage draft with explicit evidence caveats. Finally, Health confirms our Forge runtime version `3.3.0` via `getAppContext()`."

---

## 4:10 – 4:35 | Technical Wrap & Closing
- **Visual:** Quick shot of GitHub repo / test summary (`105` passing tests) or back to `DCD-2`.
- **Narration:**
  > "Under the hood, DevContext is a modular TypeScript monolith on Atlassian Forge (`nodejs24.x`) backed by 105 automated tests, strict input validation, and honest evidence provenance. Build with context, ship with confidence—thank you!"
