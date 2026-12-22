# MedGuard Context — Medical Device Recall & Clinical Safety Engine

**Built for Atlassian Codegeist 2026** | Category: **Apps for Specialized Industries** *(Healthcare / MedTech Clinical Engineering)*  
**Developer Space:** `vital_labs`

> **Zero-PHI, HIPAA-Safe by Design:** MedGuard Context tracks physical medical devices, lot numbers, hospital wards, FDA recall notices, and Confluence Safety SOPs—never patient records—running 100% serverless on Atlassian Forge.

---

## The Problem
When the FDA issues an urgent **Class I (life-critical)** medical device recall (such as an ICU infusion pump or ventilator fault), hospital biomedical engineers lose critical hours manually cross-checking FDA PDFs, equipment spreadsheets, Jira maintenance tickets, and Confluence quarantine SOPs.

## The Solution
**MedGuard Context** connects external FDA recall data with Atlassian Jira, Confluence, **Rovo Agents**, **Atlassian MCP (`rovo:mcp`)**, and **Teamwork Graph (`requestTeamworkGraph`)** inside one serverless Forge app:

1. **Recall Command Center (`jira:globalPage`):**
   - 1-click **Load Hospital Demo Data** (15 devices across ICU, ER, Operating Room, Pediatrics + 3 FDA recalls) and **Sync Live openFDA** (`api.fda.gov`).
   - Instant ward blast-radius matching, containment KPIs, 1-click Jira Recall Incident creation, and immutable Clinical Audit Trail.
2. **Recall Blast-Radius Panel (`jira:issuePanel`):**
   - Auto-matches the recall linked to any Jira ticket, shows FDA Risk Class (`Class I` / `Class II`), priority wards (`ICU → ER → OR → Pediatrics`), live **Containment Progress Bar**, unit-by-unit quarantine controls, 1-click **Create Ward Subtasks**, and 1-click **Publish Confluence Audit Report**.
3. **Rovo Clinical Strategist (`rovo:agent`) + Atlassian MCP Server (`rovo:mcp`):**
   - 4 shared domain actions (`get-recall-blast-radius`, `quarantine-recall-devices`, `create-ward-subtasks`, `publish-compliance-report`) power both **`MedGuard Clinical Strategist`** in Rovo Chat and **`MedGuard Clinical MCP`** (`rovo:mcp`) for external AI/CMMS clients—with zero Forge LLM billing required.
4. **Teamwork Graph Context (`requestTeamworkGraph`):**
   - Queries Atlassian's Teamwork Graph API (`read:graph:issue:jira`, `read:graph:page:confluence`, `read:graph:user:atlassian`) to surface connected clinical Jira work items and Confluence Safety SOPs directly inside Jira and Rovo.

---

## Judge Testing Instructions (Under 2 Minutes)
1. Install **MedGuard Context** via the Forge Production Installation Link into both **Jira** and **Confluence**.
2. *(Optional)* In **Confluence**, create a quick page titled `SOP-101: Class I Infusion Pump Quarantine Protocol` to see live SOP matching.
3. In **Jira**, open **Apps → Your apps → MedGuard Context**.
4. Click **Load Hospital Demo Data** (seeds 15 hospital devices & 3 recalls immediately), then click **Sync Live openFDA** to pull live FDA recall notices.
5. Choose any standard Kanban/Scrum Jira project from the dropdown and click **Create Jira Ticket** on `REC-2026-001` (*Class I Alaris Infusion Pump*).
6. Open the created Jira ticket → click the **`+`** icon next to the title → select **MedGuard Recall Blast Radius**.
   - Click **Create Ward Subtasks** to dispatch prioritized ICU/ER/OR quarantine tasks.
   - Click **Quarantine** on an ICU pump and watch the **Containment Progress Bar** update live.
   - Click **Publish Confluence Audit Report** to auto-generate a Zero-PHI compliance closure page in Confluence.
7. Click **Ask Rovo** (top-right) → switch to **`MedGuard Clinical Strategist`** → try:
   - *"Show all active FDA recalls and which ICU or ER devices are at risk."*
   - *"Quarantine affected ICU units for REC-2026-001 and publish a Confluence audit report."*
8. Return to **Apps → MedGuard Context → Teamwork Graph Context** tab to view live Teamwork Graph nodes and linked Confluence SOPs.

---

## Privacy & Security
See [PRIVACY.md](./PRIVACY.md). All data stays inside Atlassian Forge KVS with `api.asUser()` user-scoped authorization and a single read-only public endpoint (`api.fda.gov`, `inScopeEUD: false`).


#Team project : Sanjana E (sanjanae349@gmail.com)
                and Rakshitha R (rakshithag294@gmail.com)
