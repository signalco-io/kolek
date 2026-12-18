import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { offlineAdvisories } from "../server/offline-advisories.ts";

const signal = new AbortController().signal;
const pkg = { ecosystem: "npm", name: "@example/maps" };
const first = { ...pkg, version: "1.2.3" };
const cve = "CVE-2099-12345";
const modified = "2026-03-01T00:00:00Z";
const archive = (...records: { id: string; affected?: object[]; [key: string]: unknown }[]) =>
  new Response(
    zipSync(
      Object.fromEntries(
        records.map((record) => [
          `${record.id}.json`,
          strToU8(JSON.stringify({ modified, ...record })),
        ]),
      ),
    ),
  );

test("bulk requests disclose only ecosystems and honor CVE aliases and exact versions", async () => {
  const calls: string[] = [];
  const send: typeof fetch = async (url, init) => {
    assert.deepEqual(init, { signal, redirect: "error", cache: "no-store" });
    calls.push(String(url));
    if (calls.length === 2)
      return archive({
        id: cve,
        affected: [{ package: { ecosystem: "PyPI", name: "example-kit" }, versions: ["1.2"] }],
      });
    const match = { package: pkg, versions: ["1.2.3"] };
    return archive(
      {
        id: "GHSA-example",
        aliases: [cve, "OTHER-1"],
        affected: [match, match],
        summary: "Example issue",
        database_specific: { severity: "HIGH" },
      },
      { id: "MAL-1", modified: "skipped" },
      { id: "OTHER-1", affected: [match] },
      { id: "CVE-2099-12346", affected: [match], withdrawn: modified },
      { id: "CVE-2099-12347", affected: [{ ...match, package: { ...pkg, name: "other" } }] },
      { id: "CVE-2099-12348", affected: [{ ...match, package: { ...pkg, ecosystem: "Go" } }] },
    );
  };
  const rows = await offlineAdvisories(
    [
      first,
      { ecosystem: "PyPI", name: "Example._Kit", version: "1.2" },
      { ...first, version: "1.2.4" },
      first,
    ],
    signal,
    send,
  );
  assert.deepEqual(calls, [
    "https://storage.googleapis.com/osv-vulnerabilities/npm/all.zip",
    "https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip",
  ]);
  assert.deepEqual(rows[0], [
    { id: "GHSA-example", cves: [cve], severity: "high", summary: "Example issue" },
  ]);
  assert.deepEqual(rows[1][0].cves, [cve]);
  assert.deepEqual(rows[2], []);
  assert.deepEqual(rows[3], rows[0]);
});

test("SemVer events respect introductions, fixes, reintroductions, limits and last affected", async () => {
  const versions = [
    "0.0.1",
    "1.0.0-beta.1",
    "1.0.0",
    "1.9.9",
    "2.0.0",
    "2.0.1",
    "2.0.2",
    "3.0.0",
    "3.x",
  ];
  const ranges = [
    {
      type: "SEMVER",
      events: [
        { introduced: "0" },
        { fixed: "1.0.0" },
        { introduced: "2.0.0" },
        { fixed: "2.0.1" },
      ],
    },
    { type: "SEMVER", events: [{ last_affected: "1.9.9" }, { introduced: "1.2.0" }] },
    { type: "SEMVER", events: [{ introduced: "2.0.2" }, { limit: "3.0.0" }] },
    { type: "SEMVER", events: [{ introduced: "0" }, { fixed: "invalid" }] },
    { type: "ECOSYSTEM", events: [{ introduced: "0" }] },
    { type: "GIT", events: [{ introduced: "0" }] },
  ];
  const rows = await offlineAdvisories(
    versions.map((version) => ({ ...pkg, version })),
    signal,
    async () =>
      archive(
        ...ranges.map((range, i) => ({
          id: `CVE-2099-111${i}`,
          affected: [{ package: pkg, ranges: [range] }],
        })),
      ),
  );
  assert.deepEqual(
    rows.map((row) => row.map((hit) => hit.id.slice(-1))),
    [["0"], ["0"], [], ["1"], ["0"], [], ["2"], [], []],
  );
  assert.equal(rows[0][0].fixed, "1.0.0");
  assert.equal(rows[4][0].fixed, "2.0.1");
});

test("Composer tags with a leading v match normalized releases", async () => {
  const item = { ecosystem: "Packagist", name: "example/maps" };
  const rows = await offlineAdvisories([{ ...item, version: "1.2.3" }], signal, async () =>
    archive({ id: cve, affected: [{ package: item, versions: ["v1.2.3"] }] }),
  );
  assert.equal(rows[0][0].id, cve);
});

test("invalid requests and damaged or oversized archives never yield a clean scan", async () => {
  const noFetch = async () => assert.fail("unexpected network call");
  assert.deepEqual(await offlineAdvisories([], signal, noFetch), []);
  await assert.rejects(
    offlineAdvisories([first, { ...first, ecosystem: "../secret" }], signal, noFetch),
    /Unsupported/,
  );
  await assert.rejects(offlineAdvisories([first], AbortSignal.abort(), noFetch), {
    name: "AbortError",
  });
  for (const response of [
    new Response(null, { status: 503 }),
    new Response("no zip"),
    new Response("data", { headers: { "content-length": String(400 * 1024 * 1024) } }),
    new Response(zipSync({ "TEST-1.json": new Uint8Array(2 * 1024 * 1024 + 1) })),
    new Response(zipSync({ "OTHER-1.json": strToU8(JSON.stringify({ id: cve, modified })) })),
    archive(),
  ]) {
    await assert.rejects(offlineAdvisories([first], signal, async () => response));
  }
});
