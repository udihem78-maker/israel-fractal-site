# Israel Fractal: site

Static site in three languages presenting the Data Fluidity model (F = D×U/R) for Israeli governance, 1948–2026.
Work in progress. Scores are model assessments by the author, not facts, and the data has not been independently verified.

## Structure

| Path | Content |
|------|---------|
| `index.html` | Landing page and language picker |
| `he/`, `en/`, `ar/` | The report in Hebrew, English and Arabic |
| `papers/` | Academic drafts, not published on the site |
| `apps/public-monitor/` | Public monitor, a separate Node and PostgreSQL app ([README](apps/public-monitor/README.md)), not published on the site |
| `.github/workflows/governments-monitor.yml` | Collects government data daily into `apps/public-monitor/governments/data/` |
| `.github/workflows/deploy-pages.yml` | Publishes the site on push to `master` |

Only the files copied in the "Collect the public pages" step of the workflow are published. To publish a new file or folder, add it there.

## Before adding content

- Do not state that a person or body committed an offence, or give them a score, without a checked source.
- Separate fact, estimate and opinion in the text, and name the source of each figure.
- Do not publish election forecasts without the survey details the law requires.
- Keep internal and marketing files out of this repository.

## Local preview

```bash
python3 -m http.server 8000
```

## Corrections

enh@hemligroups.com. When a figure is corrected, change it in all three languages.

## License

Content: © 2026 enh@hemligroups.com. Attribution required.
