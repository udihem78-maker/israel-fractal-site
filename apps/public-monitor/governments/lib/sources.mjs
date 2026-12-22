const TIMEOUT_MS = 90_000;
const PAGE = 100;
const PARALLEL = 3;

export async function getJson(url) {
  let failure;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    try {
      const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // A bot wall answers 200 with HTML; JSON.parse rejects it.
      return JSON.parse(await res.text());
    } catch (error) { failure = error; }
  }
  throw new Error(`${url.slice(0, 160)}: ${failure.message}`, { cause: failure });
}

/** Reads every row of an OData set and fails if the server returns fewer than it counted. */
export async function getAll(base, entity, params = {}) {
  const url = (extra) => `${base}/${entity}?${Object.entries({ ...params, $orderby: "Id", ...extra }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
  const first = await getJson(url({ $count: "true", $top: PAGE }));
  const total = first["@odata.count"];
  if (!Number.isInteger(total)) throw new Error(`${entity}: missing row count`);
  const pages = [first.value];
  const offsets = [];
  for (let skip = PAGE; skip < total; skip += PAGE) offsets.push(skip);
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let skip = offsets.shift(); skip != null; skip = offsets.shift()) {
      pages[skip / PAGE] = (await getJson(url({ $top: PAGE, $skip: skip }))).value;
    }
  }));
  const rows = pages.flat();
  if (new Set(rows.map((r) => r.Id)).size !== total) throw new Error(`${entity}: expected ${total} rows, received ${rows.length}`);
  return rows;
}

export async function query(base, sql) {
  const rows = [];
  for (let page = 0; ; page++) {
    const body = await getJson(`${base}?query=${encodeURIComponent(sql)}&page=${page}`);
    if (!body.success) throw new Error("Budget query failed");
    rows.push(...body.rows);
    if (page + 1 >= body.pages) {
      if (rows.length !== body.total) throw new Error(`Budget query: expected ${body.total} rows, received ${rows.length}`);
      return rows;
    }
  }
}
