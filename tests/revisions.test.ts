import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { revisions } from "../.agents/skills/kolek-inventory/scripts/revisions.mjs";

const sha = "a".repeat(40);
const checkedAt = "2026-03-02T00:00:00Z";
function entry(name = "garden") {
  return {
    projectId: "garden-inventory",
    fullName: `example/${name}`,
    defaultBranch: "main",
    visibility: "private",
    fork: false,
    archived: false,
    latest: { revision: sha, checkedAt, coverage: "source", summary: "Private review notes" },
    lastSourceCheckedAt: checkedAt,
    staleManifestCount: 0,
  };
}
function remote(name = "garden", oid = sha) {
  return {
    nameWithOwner: `example/${name}`,
    visibility: "PRIVATE",
    isFork: false,
    isArchived: false,
    defaultBranchRef: { name: "main", target: { oid } },
  };
}
function fixture(data: object, errors: object[] = []) {
  return () => ({ status: errors.length ? 1 : 0, stdout: JSON.stringify({ data, errors }) });
}

test("a complete MCP page sends only repository names to GitHub and omits clean rows", () => {
  const page = { total: 1, repositories: [entry()], nextOffset: null, version: "opaque-version" };
  const report = revisions(page, [], (args: string[], input: string) => {
    assert.deepEqual(args, ["api", "graphql", "--hostname", "github.com", "--input", "-"]);
    const { query } = JSON.parse(input);
    assert.match(query, /r0: repository\(owner: "example", name: "garden", followRenames: true\)/);
    assert.doesNotMatch(query, /opaque-version|Private review notes|garden-inventory|mutation/);
    return fixture({ r0: remote("Garden") })();
  });
  assert.deepEqual(report, { total: 1, clean: 1, unverified: 0, attention: [] });
});

test("incomplete pages, duplicates, unsafe names and bad scan evidence fail before any API call", () => {
  let calls = 0;
  const unexpected = () => {
    calls++;
    return fixture({})();
  };
  for (const input of [
    { repositories: [entry()], nextOffset: 1 },
    { repositories: [entry()], nextOffset: null, total: 2 },
    { repositories: [entry()], nextOffset: null, offset: 1 },
    { repositories: [entry()] },
    [entry(), entry("Garden")],
    [...Array.from({ length: 20 }, (_, i) => entry(`app-${i}`)), entry("../bad")],
    [entry('garden"')],
    [entry("garden?extra")],
    [entry("garden\n")],
    [entry(".")],
    [entry("..")],
    [{ ...entry(), fullName: "bad-/garden" }],
    [{ ...entry(), fullName: "bad--owner/garden" }],
    [{ ...entry(), fullName: "owner/repo/package.json" }],
    [{ ...entry(), fullName: "https://github.com/example/garden" }],
    [{ ...entry(), fullName: "invalid name/garden" }],
    [{ ...entry(), latest: { ...entry().latest, revision: "main" } }],
    [{ ...entry(), staleManifestCount: -1 }],
  ])
    assert.throws(() => revisions(input, [], unexpected));
  for (const args of [["--before", "2026-02-29"], ["--before"], ["--host", "other.invalid"]])
    assert.throws(() => revisions([entry()], args, unexpected));
  assert.equal(revisions([], [], unexpected).total, 0);
  assert.equal(calls, 0);
});

test("changed and moved repositories lead, while partial, stale and old source checks stay visible", () => {
  const rows = [
    {
      ...entry("partial"),
      latest: { ...entry().latest, coverage: "partial" },
      staleManifestCount: 1,
    },
    { ...entry("old"), lastSourceCheckedAt: "2026-03-01T23:59:59Z" },
    {
      ...entry("pending"),
      latest: { ...entry().latest, coverage: "metadata" },
      lastSourceCheckedAt: null,
    },
    entry("same"),
    entry("garden"),
    entry("renamed"),
  ];
  const later = "b".repeat(40);
  const report = revisions(
    rows,
    ["--before", "2026-03-02"],
    fixture({
      r0: remote("partial"),
      r1: remote("old"),
      r2: remote("pending"),
      r3: remote("same"),
      r4: remote("garden", later),
      r5: {
        ...remote("orchard"),
        isArchived: true,
        visibility: "PUBLIC",
        isFork: true,
        defaultBranchRef: { name: "stable", target: { oid: sha } },
      },
    }),
  );
  assert.equal(report.clean, 1);
  assert.equal(report.unverified, 0);
  assert.deepEqual(
    report.attention.map((item) => item.reasons),
    [
      ["changed"],
      ["moved", "defaultBranchChanged", "visibilityChanged", "forkChanged", "archivedChanged"],
      ["partial", "staleManifests"],
      ["oldSource"],
      ["metadata", "noSourceReview"],
    ],
  );
  assert.equal(report.attention[0].current.revision, later);
  assert.equal(report.attention[1].current.fullName, "example/orchard");
  assert.doesNotMatch(JSON.stringify(report), /Private review notes/);
});

test("a GraphQL partial failure preserves confirmed siblings without leaking the raw error", () => {
  const report = revisions(
    [entry(), entry("hidden"), entry("empty"), entry("unknown")],
    [],
    fixture(
      {
        r0: remote(),
        r1: null,
        r2: { ...remote("empty"), defaultBranchRef: null },
      },
      [{ type: "NOT_FOUND", path: ["r1"], message: "untrusted CLI message" }],
    ),
  );
  assert.equal(report.clean, 1);
  assert.equal(report.unverified, 3);
  assert.deepEqual(
    report.attention.map((item) => item.reasons),
    [["missingOrInaccessible"], ["noHead"], ["lookupFailed"]],
  );
  assert.doesNotMatch(JSON.stringify(report), /untrusted CLI message|deleted/);
});

test("one failed batch cannot hide a later check or pass as clean", () => {
  const rows = Array.from({ length: 21 }, (_, i) => entry(`app-${i}`));
  let calls = 0;
  const report = revisions(rows, [], () =>
    ++calls === 1 ? { status: 1, stdout: "not JSON" } : fixture({ r0: remote("app-20") })(),
  );
  assert.equal(calls, 2);
  assert.equal(report.clean, 1);
  assert.equal(report.unverified, 20);
  for (const result of [
    fixture({ r0: remote() }, [{ message: "global error" }])(),
    { status: 1, stdout: JSON.stringify({ data: { r0: remote() } }) },
    fixture({ r0: { ...remote(), nameWithOwner: "invalid" } })(),
  ])
    assert.equal(revisions([entry()], [], () => result).unverified, 1);
});

test("the CLI accepts JSON on stdin and keeps malformed input private", () => {
  const invoke = (input: string) =>
    spawnSync(process.execPath, [".agents/skills/kolek-inventory/scripts/revisions.mjs"], {
      encoding: "utf8",
      input,
      env: { NODE_ENV: "test", PATH: process.execPath },
    });
  const clean = invoke("[]");
  assert.equal(clean.status, 0);
  assert.equal(JSON.parse(clean.stdout).clean, 0);
  const invalid = invoke("malformed private input");
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stderr, /malformed private input/);
  const unavailable = invoke(JSON.stringify([entry()]));
  assert.equal(unavailable.status, 2);
  assert.equal(JSON.parse(unavailable.stdout).unverified, 1);
});
