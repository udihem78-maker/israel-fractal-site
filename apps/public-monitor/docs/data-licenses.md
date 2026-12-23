# Data sources, terms and attribution

Checked 2026-12-23. This records what each publisher states; it is not legal advice.
It covers data only. No licence has been chosen for the code in this repository.

| Source | Used for | Terms stated by the publisher | What the app does |
|---|---|---|---|
| Knesset ParliamentInfo OData (`knesset.gov.il/OdataV4/ParliamentInfo`) | `/governments` | "Other (Open)" in the Knesset's own data.gov.il record of this OData database (`data.gov.il/dataset/odata`), without a licence text | Names and links the source and that record |
| BudgetKey, the Public Knowledge Workshop (`next.obudget.org`) | Budget figures in `/governments` | "Most site content" under CC BY-SA 4.0 unless stated otherwise (site footer) | Credits, links the licence, states the changes, shares the derived budget values under CC BY-SA 4.0 |
| World Bank, World Development Indicators | Growth, unemployment, inflation in `/governments` | CC BY 4.0 unless the metadata says otherwise; no implied endorsement (`data.worldbank.org/summary-terms-of-use`) | Credits, links the licence, states the changes and that there is no endorsement |
| Open Knesset (`production.oknesset.org`) | People, roles, committees, votes | None found for the data. The pipeline code is MIT, which does not cover the data | Names and links the source |
| data.gov.il, Prime Minister's Office and public bodies | `/domains`, `/bodies` | "Other (Open)" without a licence address, for the package recorded in `government-domain-sources.md` | Names and links the source |

## Before public hosting

- Ask the Public Knowledge Workshop to confirm reuse terms for the Open Knesset data.
- Before commercial use, ask the Knesset about law data: a separate data.gov.il record, for the Knesset web page of
  Israeli laws, is marked "Other (Non-Commercial)". The app reads laws from the OData database, not from that page.
- Publish a privacy policy before enabling accounts. Accounts are off unless authentication keys are configured.
