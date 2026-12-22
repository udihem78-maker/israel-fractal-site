import assert from "node:assert/strict";
import test from "node:test";
import { loadGovernmentHistory } from "./government-history";

test("the published government dataset matches the API contract and is internally consistent", async () => {
  const history = await loadGovernmentHistory();
  assert.ok(history.governments.length >= 39);
  assert.deepEqual(history.governments.map((g) => g.number), history.governments.map((_, i) => i));
  history.governments.slice(1).forEach((g, i) => assert.equal(history.governments[i].end, g.start));
  assert.equal(history.governments.filter((g) => g.active).length, 1);
  for (const g of history.governments) {
    assert.equal(g.index.score === null, g.index.withheld !== null, `government ${g.number}`);
    for (const m of g.ministries) for (const h of m.heads) assert.ok(h.start >= g.start && (!g.end || (h.end !== null && h.end <= g.end)), `${g.number} ${m.name} ${h.name}`);
  }
});
