import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { readSecurity, refreshSecurity, saveCatalog } from "../server/security.ts";
import {
  agentSnapshot,
  catalog,
  evaluationRules,
  type Manifest,
  snapshotSchema,
  suggestions,
} from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

const owner = "example";
const cve = "CVE-2099-24680";
const ref = "GHSA-garden";
function fixture(t: TestContext) {
  const { store } = memory();
  const data = structuredClone(sample);
  data.projects = [data.projects[0]];
  const project = data.projects[0];
  exampleScan(project);
  const manifest = project.repositories?.[0].manifests[0];
  assert(manifest);
  const state = {
    requests: [] as unknown[],
    kev: 0,
    outage: false,
    cisaOutage: false,
    aliases: [cve],
    hits: [ref],
    revision: 1,
  };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://www.cisa.gov/")) {
      state.kev++;
      assert.equal(init.body, undefined);
      if (state.cisaOutage) return new Response(null, { status: 503 });
      return Response.json({ count: 1, vulnerabilities: [{ cveID: cve }] });
    }
    const modified = `2026-03-0${state.revision}T00:00:00Z`;
    if (url.endsWith("/querybatch")) {
      const { queries } = JSON.parse(String(init.body));
      state.requests.push(queries);
      if (state.outage) return new Response(null, { status: 503 });
      return Response.json({
        results: queries.map(() => ({ vulns: state.hits.map((id) => ({ id, modified })) })),
      });
    }
    return Response.json({
      id: url.split("/").at(-1),
      modified,
      aliases: state.aliases,
      summary: "Fictional map issue",
      database_specific: { severity: "low" },
    });
  });
  const read = () => readSecurity(store, owner, data, undefined);
  const save = async (version: string | null) =>
    saveCatalog(store, owner, catalog.parse(data), version, new Date().toISOString());
  return { store, data, manifest, state, read, save };
}

test("opt-in checks deduplicate and minimize requests, excluding internal, unresolved and unlinked declarations", async (t) => {
  const { state, manifest, data, store, save } = fixture(t);
  const base = manifest.dependencies[0];
  manifest.dependencies.push(
    { ...base, scope: "dev", alias: "local-alias" },
    { ...base, name: "internal-map" },
    { ...base, name: "@team/maps" },
    { ...base, name: "local", resolution: "workspace", version: "" },
    { ...base, name: "unresolved", resolution: "unknown", version: "" },
  );
  const manifests = data.projects[0].repositories?.[0].manifests;
  const add = (ecosystem: string, name: string, appIds = manifest.appIds) => {
    const m: Manifest = {
      ...manifest,
      ecosystem,
      appIds,
      path: ecosystem,
      dependencies: [{ ...base, name, resolution: "declared", version: "1.2.3.4" }],
    };
    manifests?.push(m);
  };
  add("NuGet", "Example.Maps");
  add("Maven", "example.group/maps");
  add("Terraform", "example/maps");
  add("PyPI", "unlinked", []);
  const initial = await save(null);
  assert.equal(initial.security, undefined);
  assert.equal(state.requests.length, 0);
  assert.equal(state.kev, 0);
  data.securitySources = { osv: true, kev: false, exclude: ["@team/*", "internal-map"] };
  const enabled = await save(initial.version);
  assert.equal(state.kev, 0);
  assert.equal(enabled.security?.checked, 3);
  assert.equal(enabled.security?.skipped, 6);
  assert.deepEqual(state.requests, [
    [
      { package: { ecosystem: "npm", name: "field-maps" }, version: "2.4.0" },
      { package: { ecosystem: "NuGet", name: "Example.Maps" }, version: "1.2.3.4" },
      { package: { ecosystem: "Maven", name: "example.group:maps" }, version: "1.2.3.4" },
    ],
  ]);
  const open = snapshotSchema.parse(agentSnapshot(data, enabled.security)).projects[0].suggestions;
  assert.equal(open.filter((s) => s.category === "security-low").length, 3);
  assert.equal((await store.read(owner, "catalog"))?.securityEnabled, true);
  await assert.rejects(save(initial.version));
  assert.equal(state.requests.length, 1);
  data.workspaceName = "Renamed";
  const renamed = await save(enabled.version);
  assert.equal(state.requests.length, 1);
  data.securitySources.osv = false;
  const disabled = await save(renamed.version);
  assert.equal(disabled.security, undefined);
  assert.equal(await store.read(owner, "advisories"), undefined);
  assert.equal((await store.read(owner, "catalog"))?.securityEnabled, false);
  assert.equal(state.requests.length, 1);
});

test("daily checks preserve ignored keys across new aliases and leave inventory versions alone", async (t) => {
  const { store, data, state, read, save } = fixture(t);
  state.aliases = [];
  data.securitySources = { osv: true, kev: true };
  const first = await save(null);
  const p = data.projects[0];
  const initial = suggestions(p, evaluationRules(data, first.security)).find(
    (s) => s.category === "security-low",
  );
  assert(initial);
  p.ignored.push(initial.key);
  const ignored = await save(first.version);
  state.revision++;
  state.aliases = [cve];
  state.hits.push("OSV-GARDEN");
  assert.equal(await refreshSecurity(store, owner, true), "checked");
  const daily = await read();
  assert.equal(daily?.findings.length, 1);
  assert.equal(daily.findings[0].exploited, true);
  assert.equal(daily.findings[0].id, initial.id);
  assert.equal((await store.read(owner, "catalog"))?._etag, ignored.version);
  assert(!JSON.stringify(agentSnapshot(data, daily)).includes(cve));
  assert.equal(await refreshSecurity(store, owner, true), "skipped");
  assert.equal(state.requests.length, 2);
  data.securitySources.kev = false;
  const changed = await save(ignored.version);
  assert.equal(changed.security?.findings[0].exploited, false);
  assert.equal(changed.security?.findings[0].id, initial.id);
});

test("partial source failures keep applicable evidence, allow daily retries and never roll back a save", async (t) => {
  const { store, data, state, manifest, save, read } = fixture(t);
  data.securitySources = { osv: true, kev: true };
  state.cisaOutage = true;
  const first = await save(null);
  assert(first.security?.checkedAt);
  assert(first.security.kevFailed);
  assert.equal(first.security.findings[0].exploited, false);
  state.cisaOutage = false;
  state.outage = true;
  assert.equal(await refreshSecurity(store, owner, true), "failed");
  const failed = await read();
  assert(failed?.failed);
  assert.equal(failed.checkedAt, first.security.checkedAt);
  assert(failed.findings[0].exploited);
  state.outage = false;
  assert.equal(await refreshSecurity(store, owner, true), "checked");
  assert(!(await read())?.failed);
  manifest.dependencies[0].version = "2.5.0";
  state.outage = true;
  const patched = await save(first.version);
  assert(patched.security?.failed);
  assert.deepEqual(patched.security.findings, []);
  assert.equal((await store.read(owner, "catalog"))?._etag, patched.version);
  state.outage = false;
  state.hits = [];
  assert.equal(await refreshSecurity(store, owner, true), "checked");
  assert.deepEqual((await read())?.findings, []);
});

test("an older report winning the write race cannot suppress the check for newer packages", async (t) => {
  const { data, store, manifest, save, read } = fixture(t);
  data.securitySources = { osv: true, kev: false };
  const tasks: Promise<unknown>[] = [];
  store.defer = (task) => tasks.push(task);
  const first = await save(null);
  assert(first.security?.pending);
  await tasks[0];
  const previous = await store.read(owner, "advisories");
  assert(previous);
  const replace = store.replace;
  let raced = false;
  store.replace = async (record, tag) => {
    if (!raced && record.id === "advisories") {
      raced = true;
      await replace(previous, tag);
    }
    return replace(record, tag);
  };
  manifest.dependencies[0].version = "2.4.1";
  const next = await save(first.version);
  assert(next.security?.pending);
  assert.deepEqual(next.security.findings, []);
  assert.equal(await tasks[1], "checked");
  assert(raced);
  assert.equal((await read())?.findings[0].version, "2.4.1");
});

test("turning off a workspace while an update runs discards its result", async (t) => {
  const { store, data, save, read } = fixture(t);
  data.securitySources = { osv: true, kev: true };
  const start = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const fetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
    start.resolve();
    await finish.promise;
    return fetch(...args);
  });
  const tasks: Promise<unknown>[] = [];
  store.defer = (task) => tasks.push(task);
  const first = await save(null);
  await start.promise;
  data.securitySources.osv = false;
  await save(first.version);
  finish.resolve();
  assert.equal(await tasks[0], "skipped");
  assert.equal(await store.read(owner, "advisories"), undefined);
  assert.equal(await read(), undefined);
});
