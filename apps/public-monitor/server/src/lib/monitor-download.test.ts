import assert from "node:assert/strict";
import { test } from "node:test";
import { VOTE_SOURCES, withSources } from "./monitor-download";

const serve = (missing: string) => async (input: string | URL | Request) =>
  String(input).includes(missing) ? new Response("missing", { status: 404 }) : new Response("a,b\n1,2\n");

test("a missing voting file leaves the other sources and lists no voting source", async (t) => {
  t.mock.method(globalThis, "fetch", serve("vote_rslts_kmmbr_shadow"));
  await withSources(async (files, sources, votesAvailable) => {
    assert.equal(votesAvailable, false);
    assert.deepEqual(Object.keys(sources), ["people", "roles", "positions", "ministries", "attendance"]);
    for (const key of VOTE_SOURCES) assert.equal(files[key], undefined);
  });
});

test("a missing roster file still fails the collection", async (t) => {
  t.mock.method(globalThis, "fetch", serve("mk_individual.csv"));
  await assert.rejects(withSources(async () => assert.fail("must not collect")), /people: HTTP 404/);
});
