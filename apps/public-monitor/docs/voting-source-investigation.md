# Voting sources — checked 2026-10-30

Investigation was read-only; no changes to the original repository or its PR.

## Official source

Requests to `https://knesset.gov.il/Odata/ParliamentInfo.svc/$metadata`
and `.../KNS_PlenumVote?$top=1` redirected to
`https://www.knesset.gov.il/maintenance-page-geo`. The initial response was
303; following the redirect returned HTML, not OData. The official entity
schema, record identifiers and coverage therefore could not be independently
verified. No individual official URLs are invented. UI links identify the
blocked interface as such, with the check date (not a live availability check).

## Open Knesset

The public catalog at https://oknesset.org/ documents vote headers and individual
results. The index https://production.oknesset.org/pipelines/data/votes/ exposes
CSV resources and Frictionless datapackage descriptors. All four resources below
returned usable CSV, checked across the complete files, not just samples:

| Subdirectory / same-named CSV | Observed rows | Fields used |
| --- | ---: | --- |
| view_vote_rslts_hdr_approved | 24,744 | vote_id, knesset_num, vote_date, sess_item_dscr, vote_item_dscr |
| vote_rslts_kmmbr_shadow | 1,275,825 | vote_id, kmmbr_id, vote_result, knesset_num |
| view_vote_mk_individual | 1,112 | vip_id, mk_individual_id |
| vote_result_type | 5 | result_type_id, result_type_name |

All 24,744 headers had dates, from 2003-10-20 through 2021-07-13 (terms 16–24).
The `_extra` header resource was also downloaded: same 24,744 headers and latest
date, despite its datapackage aggregate count of 24,908 (multiple resources).
Do not confuse package-wide row counts or directory timestamps with vote dates.
No claim is made that these files contain all votes even within this window.

Individual `kmmbr_id` is a zero-padded VIP id, **not** PersonID. Join it through
`view_vote_mk_individual.vip_id` → `mk_individual_id`, then through the existing
`members/mk_individual/mk_individual.csv` to PersonID. Never match by name.
Ambiguous crosswalk entries are excluded. One raw VIP id was absent from the
crosswalk; 1,172 distinct detail vote ids were absent from the headers. Across
the entire safe join (including missing person mappings and mismatched terms),
212,868 detail rows were omitted in this check.

Result lookup codes were 0=בוטל, 1=בעד, 2=נגד, 3=נמנע, 4=לא הצביע.
Blank/unknown codes remain null labels, with the raw code retained when supplied.
Missing rows must not be converted into “did not vote.”

## Connected scope

Only dated, unambiguous, same-term records are attached to people in the current
directory. Up to 50 most recent linked records per person are retained to bound
snapshot and UI size. The initial full-file check yielded records for 37 directory
people (1,850 displayed records). This is a presentation limit, not participation.
The coverage omission count excludes that cap and people outside the directory.
Date-only values are retained because source timestamps have no verified zone;
no UTC time is inferred from midnight date fields.

Each record links to the actual secondary CSV and displays its vote id. Header,
crosswalk and lookup URLs, hashes, byte sizes and HTTP modification dates are
retained in snapshot sources. Individual primary links remain null.
Collection time is separate from vote date and the dated official access check.
New source downloads undergo the existing atomic snapshot validation; failures
retain the prior snapshot. Legacy snapshots show explicit unavailability and
receive one early upgrade attempt, with normal retry timing after failure.
