import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { collectVotes } from "./monitor-votes";
import type { SourceKey } from "./monitor-download";

test("historical vote joins preserve zero-padded ids, nulls, omissions and display cap", async () => {
  const dir = await mkdtemp(join(tmpdir(), "votes-test-"));
  const files = {} as Record<SourceKey, string>;
  const put = async (key: SourceKey, text: string) => {
    files[key] = join(dir, key); await writeFile(files[key], text);
  };
  try {
    await put("people", "PersonID,FirstName,LastName,mk_individual_id\np,A,B,12\nq,C,D,13\n");
    await put("vote_members", "vip_id,mk_individual_id\n000405,12\n000406,13\n");
    await put("vote_labels", "result_type_id,result_type_name\n0,בוטל\n1,בעד\n4,לא הצביע\n");
    await put("vote_headers", "vote_id,knesset_num,vote_date,sess_item_dscr,vote_item_dscr\n" +
      Array.from({ length: 55 }, (_, i) => `${i + 1},16,2021-07-13T00:00:00,,`).join("\n"));
    const details = "vote_id,kmmbr_id,vote_result,knesset_num\n" +
      Array.from({ length: 55 }, (_, i) => `${i + 1},000405,1,16`).join("\n") +
      "\n55,000406,99,16\n54,000406,,16\n53,000406,0,16\n52,000406,4,16\n999,000405,1,16\n1,405,1,16\n2,000405,1,17\n";
    await put("vote_details", details);
    const result = await collectVotes(files, ["p", "q", "new"], "2026-10-30T00:00:00Z");
    assert.equal(result.coverage.omitted_rows, 3);
    assert.equal(result.votes.get("p")?.length, 50);
    assert.equal(result.votes.get("p")?.[0].id, "55");
    assert.deepEqual(result.votes.get("new"), []);
    const q = result.votes.get("q")!;
    assert.equal(q[0].result, null); assert.equal(q[0].result_code, "99");
    assert.equal(q[1].result, null); assert.equal(q[1].result_code, null);
    assert.equal(q[2].result, "בוטל"); assert.equal(q[3].result, "לא הצביע");
    assert.equal(q[0].title, null); assert.equal(q[0].primary_url, null);
    await put("vote_details", details + "55,000406,1,16\n");
    await assert.rejects(collectVotes(files, ["q"], "2026-10-30"), /Duplicate individual vote/);
    await put("vote_headers", "vote_id,knesset_num,vote_date,sess_item_dscr,vote_item_dscr\n1,16,2021-02-31,,");
    await assert.rejects(collectVotes(files, ["q"], "2026-10-30"), /Invalid voting date/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
