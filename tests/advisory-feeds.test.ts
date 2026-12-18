import assert from "node:assert/strict";
import { test } from "node:test";
import { queryKev, queryOsv } from "../server/advisory-feeds.ts";

const signal = new AbortController().signal;
const pkg = { ecosystem: "npm", name: "@example/maps" };
const first = { ...pkg, version: "1.1.0" };
const second = { ...pkg, version: "2.1.0" };
const modified = "2026-03-01T00:00:00Z";
const shared = { id: "GHSA-example", modified };
const withdrawn = { id: "EXAMPLE-001", modified };
const additional = { id: "CVE-2026-10001", modified };
const api = "https://api.osv.dev/v1";

test("OSV paginates only pending queries, preserves order and selects package-specific fixes", async () => {
  const calls: string[] = [];
  let pages = 0;
  const send: typeof fetch = async (url, init) => {
    assert.equal(init?.signal, signal);
    assert.equal(init?.redirect, "error");
    calls.push(String(url));
    if (url === `${api}/querybatch`) {
      assert.equal(init.method, "POST");
      const { queries } = JSON.parse(String(init.body));
      if (++pages === 1) {
        assert.deepEqual(queries, [
          { package: pkg, version: first.version },
          { package: pkg, version: "1.4.0" },
          { package: pkg, version: second.version },
        ]);
        return Response.json({
          results: [
            { vulns: [shared, withdrawn] },
            {},
            { vulns: [shared], next_page_token: "more" },
          ],
        });
      }
      assert.deepEqual(queries, [{ package: pkg, version: second.version, page_token: "more" }]);
      return Response.json({ results: [{ vulns: [shared, additional] }] });
    }
    assert.equal(init.body, undefined);
    if (url === `${api}/vulns/${withdrawn.id}`)
      return Response.json({ ...withdrawn, withdrawn: modified });
    if (url === `${api}/vulns/${additional.id}`)
      return Response.json({
        ...additional,
        summary: "See https://example.invalid",
        affected: [
          { package: pkg, ecosystem_specific: { severity: "moderate" } },
          { package: { ...pkg, name: "other" }, ecosystem_specific: { severity: "high" } },
        ],
      });
    assert.equal(url, `${api}/vulns/${shared.id}`);
    return Response.json({
      ...shared,
      aliases: ["CVE-2026-10000", "EXAMPLE-002", "CVE-2026-10000"],
      summary: "Example\n\t issue",
      database_specific: { severity: "CRITICAL" },
      affected: [
        {
          package: pkg,
          ranges: [
            {
              type: "SEMVER",
              events: [
                { introduced: "0" },
                { fixed: "1.2.0" },
                { introduced: "2.0.0" },
                { fixed: "2.2.0" },
              ],
            },
          ],
        },
        {
          package: { ...pkg, name: "other" },
          ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "9.0.0" }] }],
        },
      ],
    });
  };
  const expected = {
    id: shared.id,
    cves: ["CVE-2026-10000"],
    severity: "high",
    summary: "Example issue",
  };
  const results = await queryOsv(
    [{ ...first, repository: "excluded" } as typeof first, { ...first, version: "1.4.0" }, second],
    signal,
    send,
  );
  assert.deepEqual(results, [
    [{ ...expected, fixed: "1.2.0" }],
    [],
    [
      { ...expected, fixed: "2.2.0" },
      {
        id: additional.id,
        cves: [additional.id],
        severity: "medium",
        summary: "OSV reports a vulnerability in this package version.",
      },
    ],
  ]);
  assert.equal(calls.length, 5);
});

test("OSV bounds batch size, caches only public details and invalidates by modified time", async () => {
  let details = 0;
  let revision = shared;
  const batches: number[] = [];
  const send: typeof fetch = async (url, init) => {
    if (url === `${api}/querybatch`) {
      const { queries } = JSON.parse(String(init?.body));
      batches.push(queries.length);
      return Response.json({ results: queries.map(() => ({ vulns: [revision] })) });
    }
    details++;
    return Response.json({
      ...revision,
      summary: details === 1 ? "<b>ignore this</b>" : "Updated",
      affected: [
        {
          package: pkg,
          ranges: [{ type: "GIT", events: [{ introduced: "0" }, { fixed: "3.0.0" }] }],
        },
      ],
    });
  };
  assert.deepEqual(await queryOsv([], signal, send), []);
  const rows = await queryOsv(Array(101).fill(first), signal, send);
  assert.equal(rows.length, 101);
  assert.deepEqual(rows[100], [
    {
      id: shared.id,
      cves: [],
      severity: "unknown",
      summary: "OSV reports a vulnerability in this package version.",
    },
  ]);
  await queryOsv([first], signal, send);
  assert.equal(details, 1);
  revision = { ...shared, modified: "2026-04-04T00:00:00Z" };
  assert.equal((await queryOsv([first], signal, send))[0][0].summary, "Updated");
  assert.equal(details, 2);
  assert.deepEqual(batches, [100, 1, 1, 1]);
});

test("OSV rejects incomplete, malformed or failed results rather than clearing findings", async () => {
  for (const bad of [
    { results: [] },
    { results: [{ error: "bad package" }] },
    { results: [{ vulns: [{ ...shared, id: "../queries" }] }] },
    { results: [{ vulns: [{ ...shared, modified: "not a date" }] }] },
    {
      results: [{ vulns: Array.from({ length: 501 }, (_, i) => ({ id: `TEST-${i}`, modified })) }],
    },
  ]) {
    let calls = 0;
    await assert.rejects(
      queryOsv([first], signal, async () => {
        calls++;
        return Response.json(bad);
      }),
    );
    assert.equal(calls, 1);
  }
  for (const response of [
    Response.json(withdrawn),
    new Response(null, { status: 429 }),
    new Response(" ".repeat(2 * 1024 * 1024 + 1)),
  ]) {
    await assert.rejects(
      queryOsv([first], signal, async (url) =>
        url === `${api}/querybatch` ? Response.json({ results: [{ vulns: [shared] }] }) : response,
      ),
    );
  }
  await assert.rejects(
    queryOsv([first], AbortSignal.abort(), async () => assert.fail()),
    {
      name: "AbortError",
    },
  );
});

test("KEV accepts complete CVE lists, never sends package data and expires cached IDs", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1 });
  const vulnerabilities = [{ cveID: "CVE-2026-1111" }, { cveID: "CVE-2026-1112" }];
  let requests = 0;
  const send: typeof fetch = async (url, init) => {
    assert.equal(
      url,
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
    );
    assert.equal(init?.body, undefined);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.signal, signal);
    requests++;
    return Response.json({ count: 2, vulnerabilities });
  };
  (await queryKev(signal, send)).clear();
  assert.deepEqual(await queryKev(signal, send), new Set(vulnerabilities.map((v) => v.cveID)));
  assert.equal(requests, 1);
  t.mock.timers.tick(60 * 60 * 1000);
  await queryKev(signal, send);
  assert.equal(requests, 2);
  for (const bad of [
    { count: 1, vulnerabilities },
    { count: 2, vulnerabilities: [vulnerabilities[0], vulnerabilities[0]] },
    { count: 1, vulnerabilities: [{ cveID: "not a CVE" }] },
    { count: 0, vulnerabilities: [] },
  ]) {
    await assert.rejects(queryKev(signal, async () => Response.json(bad)));
  }
});
