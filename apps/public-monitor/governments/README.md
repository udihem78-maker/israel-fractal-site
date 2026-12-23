# Governments and ministries: history, comparison index, monitoring

Status: SOURCE_OF_TRUTH for historical government data in this repository. Shown at `/governments`.

## Run

```sh
node governments/collect.mjs            # collect Israel and save if a source changed
node governments/collect.mjs il --check # read and validate the sources, save nothing
node --test "governments/test/*.test.mjs"
```

Node 22 or later, no dependencies. Behind a proxy set `NODE_USE_ENV_PROXY=1`.

- Input: Knesset ParliamentInfo OData (official) and the BudgetKey copy of the state budget (secondary),
  World Bank yearly indicators (secondary).
- Output: `data/il.json` (dataset) and `data/il-changes.json` (change log, newest first).
- A run with no source change keeps the file, and refreshes its date weekly.
- A failed download, a short page, or a drop in governments, tenures or budget laws stops the run and keeps the last good files.

`.github/workflows/governments-monitor.yml` runs this daily on the default branch and commits changes.
The server reads the files at start, so a deployed copy shows new data after its next deployment.

## Index (method version 1)

Mean of three 0-100 components with fixed scales, so adding a government never changes another one's score.

| Component | Definition |
|---|---|
| tenure | days in office / 1,461, capped at 100. Office lasts until the next government is sworn in |
| continuity | `100 * exp(-handovers / ministry-years)`: chance that a ministry keeps its head for a year |
| budget | share of days in office on which a full-year budget law for that fiscal year was already published |

It describes stability and continuity, **not** policy quality or outcomes. A government inherits a year that began
without a budget. The score is withheld for the 1948 provisional government, for a sitting government before
180 days, and when a component is missing. Change the method only together with `METHOD_VERSION`.

Budget execution (from 1997) and ordinary parliamentary questions answered within 60 days (from 2013) are shown
beside the index, not inside it, because they do not cover all governments.

## Outcome indicators

`lib/outcomes.mjs` reads real GDP per capita growth (from 1961), unemployment by national estimate (from 1969) and
consumer price inflation (from 1960). Definitions are the same for every country. Each government gets the yearly
values averaged by its days in office; growth and inflation compound, so their average is geometric. The value is
null below 180 covered days or 75% of the term.

They describe the period, not the government's effect, and never enter the index. The national unemployment series
follows changes in the labour force survey, so distant periods compare only roughly. The World Bank revises past
years; each revision is written to the change log.

## Rules for Israeli data

- A handover needs a different full minister within 120 days of the previous one leaving. Acting, additional and
  portfolio-less ministers do not count. A Prime Minister who takes over a vacant ministry does count.
- The Knesset law register dates some budgets by a three-month interim budget. The full-year act is used instead;
  each such case is listed in `data_notes`.
- 2020 had no budget law. Any other missing year would be marked `unknown` and left out, not counted as late.
- Ministry groups are the Knesset's own categories. Budget sections are mapped to them in `countries/il.mjs`; separate
  development sections are not included. Amounts are nominal.

## Licences

Each source in `data/il.json` carries `license` and `license_url`, shown on the page and written into the CSV. Budget
figures come from BudgetKey under CC BY-SA 4.0, so the budget-derived values in the dataset are shared under the same
licence. Details for all sources of the app: [`docs/data-licenses.md`](../docs/data-licenses.md).

## Adding a country

Add `countries/<code>.mjs` exporting `meta` and `collect(asOf)`, which returns the normalized model:
`governments, categories, ministries, stints, questions, budget_laws, budget_totals, budget, laws, outcomes, notes`
(see `normalize` in `countries/il.mjs`). `lib/metrics.mjs` contains no country-specific rules. A four-year full term is
the shared yardstick; a country with another term length needs a decision before scores are compared across countries.
The API route and page currently load Israel only.

## Open

- Outcomes outside the economy (education, health, security) are not connected.
- Ministers' parties are not included.

CHANGELOG: 2026-12-22, first version; growth, unemployment and inflation added the same day.
