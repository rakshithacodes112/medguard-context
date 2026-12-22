# Privacy Policy — MedGuard Context

**Effective Date:** December 20, 2026  
**Developer:** vital_labs (`MedGuard Context`)

## 1. Zero-PHI Design Commitment
**MedGuard Context** is engineered as a **Zero-PHI (Protected Health Information)** clinical equipment tracking and FDA recall triage application. The application tracks only **physical biomedical devices** (serial numbers, device models, lot numbers, firmware versions, and hospital ward/location labels), public **FDA medical device recall notices**, and Atlassian work references (Jira issue keys and Confluence page titles). **MedGuard Context never collects, processes, transmits, or stores patient personal data or medical records.**

## 2. Data Storage & Security ("Runs on Atlassian" Architecture)
- **Atlassian-Hosted Storage:** All device inventory, recall records, and clinical audit trail entries are stored exclusively inside Atlassian's encrypted **Forge Key-Value Storage (`@forge/kvs`)** within the customer's Atlassian Cloud tenancy.
- **No External Backend Servers:** MedGuard Context runs 100% serverless on Atlassian Forge. No customer data is exported to any third-party database or external application server.
- **User-Scoped Access (`api.asUser()`):** All Jira, Confluence, and Teamwork Graph API calls execute strictly under the invoking Atlassian user's permissions.

## 3. External Network Access (Read-Only Public Data)
- The app connects solely to the U.S. Food and Drug Administration's public read-only **openFDA Device Recall API** (`https://api.fda.gov/device/recall.json`, configured with `inScopeEUD: false`).
- Zero customer, user, or tenant data is transmitted in outbound requests to `api.fda.gov`.

## 4. Data Retention & Deletion
- All stored app data (`medguard:devices`, `medguard:recalls`, `medguard:audit`) is isolated per Atlassian Cloud installation and follows Atlassian Forge's standard hosted storage lifecycle. Uninstalling the app removes access and triggers Atlassian's standard data retention and deletion schedule.

## 5. Contact
For privacy or security questions regarding MedGuard Context, please open an issue on the project repository or contact `vital_labs` via the Atlassian Developer / Marketplace support channel.
