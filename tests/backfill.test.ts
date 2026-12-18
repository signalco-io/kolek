import assert from "node:assert/strict";
import { test } from "node:test";
import type { Advisory, PackageQuery } from "../server/advisory-feeds.ts";
import { backfill, backfillOptions } from "../server/backfill.ts";
import { readSecurity, saveCatalog } from "../server/security.ts";
import { agentSnapshot, type Catalog, evaluationRules } from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

const date = "2026-03-01T04:05:00.000Z";
const cutoff = Date.parse(date);
const options = { cutoff, apply: true };
const cve = "CVE-2099-87102";
const kev = async () => new Set([cve]);
const match = async (queries: PackageQuery[]): Promise<Advisory[][]> =>
  queries.map(({ name }) =>
    name === "field-maps"
      ? [
          {
            id: "GHSA-garden",
            cves: [cve],
            severity: "low",
            summary: "Fictional package advisory",
          },
        ]
      : [],
  );

function fixture() {
  const { store, docs } = memory();
  const data = structuredClone(sample);
  data.sample = false;
  data.projects = [data.projects[0]];
  exampleScan(data.projects[0]);
  store.catalogOwners = async function* () {
    for (const row of docs.values()) if (row.id === "catalog") yield row.ownerId;
  };
  const create = (ownerId: string, value: Catalog = data, updatedAt = date) =>
    store.create({ id: "catalog", ownerId, data: structuredClone(value), updatedAt });
  const run = (apply = true) =>
    backfill(store, { cutoff, apply }, AbortSignal.timeout(2000), match, kev);
  return { store, data, create, run };
}

test("only an explicit and recent UTC cutoff arms the operator job", () => {
  assert.equal(backfillOptions(undefined), undefined);
  assert.throws(() => backfillOptions("apply", cutoff));
  assert.throws(() => backfillOptions(`other/${date}`, cutoff));
  assert.throws(() => backfillOptions(`apply/${date}`, cutoff - 1));
  assert.equal(backfillOptions(`apply/${date}`, cutoff + 86_400_000), undefined);
  assert.deepEqual(backfillOptions(`preview/${date}`, cutoff), { cutoff, apply: false });
  assert.deepEqual(backfillOptions(`apply/${date}`, cutoff + 1), options);
});

test("customer backfill is scoped, isolated, repeatable and leaves catalogs unchanged", async () => {
  const { store, data, create, run } = fixture();
  const original = await create("one");
  const other = structuredClone(data);
  const dependency = other.projects[0].repositories?.[0].manifests[0].dependencies[0];
  assert(dependency);
  dependency.name = "field-stones";
  await create("two", other);
  await create("explicit-off", { ...data, securitySources: { osv: false, kev: true } });
  await create("enabled", { ...data, securitySources: { osv: true, kev: false } });
  await create("example", sample);
  await create("late", data, new Date(cutoff + 1).toISOString());
  await create("empty", { ...data, projects: [] });
  const preview = await run(false);
  assert.deepEqual(preview, {
    catalogs: 7,
    enabled: 1,
    disabled: 1,
    outsideCohort: 2,
    existing: 0,
    empty: 1,
    eligible: 2,
    versions: 2,
    findings: 1,
    exploited: 1,
    written: 0,
    changed: 0,
    deferred: 0,
    failed: 0,
  });
  assert.equal(await store.read("one", "advisories"), undefined);
  assert.deepEqual(await run(), { ...preview, written: 2 });
  const replay = await run();
  assert.equal(replay.existing, 2);
  assert.equal(replay.written, 0);
  for (const name of ["explicit-off", "enabled", "example", "late", "empty"])
    assert.equal(await store.read(name, "advisories"), undefined);
  assert.deepEqual(await store.read("one", "catalog"), original);
  assert.deepEqual((await readSecurity(store, "two", other, date))?.findings, []);
  const report = await readSecurity(store, "one", data, date);
  assert(report?.offline);
  const [hit] = report.findings;
  assert.equal(hit.exploited, true);
  const p = data.projects[0];
  const open = () =>
    agentSnapshot(data, report).projects[0].suggestions.filter((s) => s.id === hit.id);
  assert.equal(open()[0].category, "security-high");
  p.ignored.push(open()[0].key);
  assert.deepEqual(open(), []);
  const ignored = await saveCatalog(store, "one", data, original._etag, date);
  assert.equal(ignored.security?.offline, true);
  assert.equal((await readSecurity(store, "one", other, date))?.findings.length, 0);
  data.securitySources = { osv: true, kev: true };
  assert(!evaluationRules(data, report).some((r) => r.id === hit.id));
  data.securitySources.osv = false;
  const disabled = await saveCatalog(store, "one", data, ignored.version, date);
  assert.equal(disabled.security, undefined);
  assert.equal(await store.read("one", "advisories"), undefined);
  assert.equal((await run()).written, 0);
});

test("failed downloads and concurrent edits never publish a stale offline report", async () => {
  const { store, data, create } = fixture();
  const initial = await create("one");
  const signal = AbortSignal.timeout(2000);
  await assert.rejects(
    backfill(store, options, signal, match, async () => {
      throw new Error("offline");
    }),
  );
  assert.equal(await store.read("one", "advisories"), undefined);
  const run = await backfill(
    store,
    options,
    signal,
    async (queries) => {
      data.securitySources = { osv: false, kev: false };
      await saveCatalog(store, "one", data, initial._etag, date);
      return match(queries);
    },
    kev,
  );
  assert.equal(run.changed, 1);
  assert.equal(run.written, 0);
  assert.equal(await store.read("one", "advisories"), undefined);
});
