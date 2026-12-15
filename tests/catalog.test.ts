import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agentSnapshot,
  catalog,
  editGroup,
  formatTool,
  groupNames,
  isOpen,
  mergeStack,
  parseStack,
  projectMatches,
  snapshotSchema,
  suggestionCounts,
  suggestions,
} from "../src/lib/catalog.ts";
import { sample } from "../src/lib/sample.ts";

test("the public examples and their AI export match the schemas", () => {
  const data = catalog.parse(sample);
  assert.equal(data.projects.length, 6);
  assert.equal(data.projects.flatMap((p) => suggestions(p)).length, 4);
  assert.deepEqual(snapshotSchema.parse(agentSnapshot(data)), agentSnapshot(data));
});
test("legacy rules default to improvement and counts distinguish apps from rules", () => {
  const project = sample.projects[0];
  const rule = {
    id: "legacy",
    title: "Check page size",
    body: "Compare the sizes of two builds.",
    updatedAt: project.updatedAt,
    technology: "Next.js",
    range: "*",
  };
  const data = catalog.parse({
    ...sample,
    rules: [
      rule,
      {
        ...rule,
        id: "advisory",
        title: "Review advisory",
        category: "security-high",
        technology: "Vercel",
      },
    ],
  });
  const p = data.projects[0];
  const open = () => suggestions(p, data.rules).filter(isOpen);
  assert.equal(data.rules?.[0].category, "improvement");
  assert.deepEqual(suggestionCounts(open(), "appId"), [
    { category: "security-high", count: 2 },
    { category: "improvement", count: 1 },
    { category: "good-practice", count: 1 },
  ]);
  assert.deepEqual(suggestionCounts(open(), "id"), [
    { category: "security-high", count: 1 },
    { category: "improvement", count: 2 },
    { category: "good-practice", count: 1 },
  ]);
  p.ignored.push(`${p.apps[0].id}/advisory`);
  p.completed = [
    {
      key: `${p.apps[1].id}/advisory`,
      summary: "Checked",
      verification: "Tests passed",
      completedAt: p.updatedAt,
    },
  ];
  const snapshot = agentSnapshot(catalog.parse(data));
  assert.deepEqual(snapshot.projects[0].suggestions, open());
  assert.equal(JSON.stringify(snapshot.projects[0]).includes("security-high"), false);
  assert.ok(
    snapshot.projects
      .slice(1)
      .some((other) => other.suggestions.some((s) => s.category === "security-high")),
  );
  assert.deepEqual(snapshotSchema.parse(snapshot), snapshot);
  const legacy = JSON.parse(JSON.stringify(snapshot));
  delete legacy.projects[0].suggestions[0].category;
  assert.deepEqual(snapshotSchema.parse(legacy), snapshot);
  assert.equal(
    catalog.safeParse({ ...sample, rules: [{ ...rule, category: "security" }] }).success,
    false,
  );
});
test("workspace names use the catalog's name rules and stay out of agent snapshots", () => {
  const data = catalog.parse({ ...sample, workspaceName: "  Cloudberry  " });
  assert.equal(data.workspaceName, "Cloudberry");
  assert.deepEqual(agentSnapshot(data), agentSnapshot(sample));
  for (const workspaceName of ["   ", "password: dummy", "x".repeat(73)]) {
    assert.equal(catalog.safeParse({ ...sample, workspaceName }).success, false);
  }
});
test("scoped packages survive a round trip", () => {
  const text = "@scope/tool@2.0.0, @scope/base, PostgreSQL";
  assert.equal(parseStack(text).map(formatTool).join(", "), text);
});
test("groups survive backups and snapshots, and bulk edits preserve unrelated data", () => {
  const { projects } = catalog.parse(sample);
  const [first, second, third] = projects;
  first.groups = ["Personal"];
  first.ignored.push(suggestions(first)[0].key);
  const now = "2026-12-15T11:00:00.000Z";
  const added = editGroup(
    projects,
    undefined,
    "Small projects",
    new Set([first.id, second.id]),
    now,
  );
  assert.deepEqual(groupNames(added), ["Personal", "Small projects"]);
  assert.equal(added[2], third);
  assert.equal(projectMatches(added[0], "SMALL"), true);
  const restored = catalog.parse(JSON.parse(JSON.stringify({ ...sample, projects: added })));
  const snapshot = snapshotSchema.parse(agentSnapshot(restored));
  assert.deepEqual(snapshot.projects[0].groups, ["Personal", "Small projects"]);
  assert.equal(
    snapshot.projects[0].suggestions.some((s) => s.key === first.ignored[0]),
    false,
  );
  assert.throws(() => editGroup(added, "Personal", "SMALL PROJECTS", new Set([first.id]), now));
  const renamed = editGroup(added, "Small projects", "Demos", new Set([first.id, third.id]), now);
  assert.deepEqual(renamed[0].groups, ["Personal", "Demos"]);
  assert.deepEqual(renamed[1].groups, []);
  assert.deepEqual(renamed[2].groups, ["Demos"]);
  const removed = editGroup(renamed, "Demos", "", new Set(), now);
  assert.deepEqual(removed[0], { ...first, updatedAt: now });
  assert.deepEqual(groupNames(removed), ["Personal"]);
});
test("group names reject credentials, blanks and case-insensitive duplicates", () => {
  for (const groups of [["secret=dummy"], ["  "], ["Work", " work "], ["x".repeat(73)]]) {
    const data = structuredClone(sample);
    data.projects[0].groups = groups;
    assert.equal(catalog.safeParse(data).success, false);
    assert.equal(snapshotSchema.safeParse(agentSnapshot(data)).success, false);
  }
});
test("versions are matched per app and ignored keys are omitted from agent data", () => {
  const data = structuredClone(sample);
  const p = data.projects[0];
  p.apps.forEach((a, i) => {
    a.stack = parseStack(["Next.js@16.0.0", "Next.js@15.5.0", "NEXT.JS@17.0.0", "Next.js"][i]);
  });
  const [first, second] = suggestions(p);
  assert.equal(suggestions(p).length, 2);
  p.ignored.push(first.key);
  const exported = agentSnapshot(data).projects[0];
  assert.deepEqual(exported.suggestions, [second]);
  assert.equal(JSON.stringify(exported).includes(first.key), false);
  assert.equal("ignored" in exported, false);
});
test("reject common credentials before persistence and export", () => {
  for (const bad of [
    "password: dummy",
    "https://example.test/a?token=sample",
    "-----BEGIN PRIVATE KEY-----",
    "postgres://user:example@localhost/db",
    "Bearer example",
    `glpat-${"x".repeat(20)}`,
    `AIza${"0".repeat(35)}`,
    "AccountKey=example",
    "SharedAccessSignature=example",
  ]) {
    const data = structuredClone(sample);
    data.projects[0].entries[0].body = bad;
    assert.equal(catalog.safeParse(data).success, false);
    assert.equal(snapshotSchema.safeParse(agentSnapshot(data)).success, false);
    assert.throws(() => parseStack(bad));
  }
});
test("entries must belong to their project", () => {
  const data = structuredClone(sample);
  data.projects[0].entries[0].appId = data.projects[1].apps[0].id;
  assert.equal(catalog.safeParse(data).success, false);
});

test("an SDK and its service keep separate categories and observations after stack edits", () => {
  const updatedAt = "2026-01-02T00:00:00.000Z";
  const knowledge = [{ title: "Transport", body: "HTTPS", source: "client.ts", updatedAt }];
  const before = [
    { name: "tide", version: "1.0.0", category: "Clients", knowledge, updatedAt },
    { name: "Tide", version: "", category: "Services", updatedAt },
  ];
  const now = "2026-01-04T00:00:00.000Z";
  const after = mergeStack(before, parseStack("Tide, tide@1.2.0"), now);
  assert.deepEqual(after, [before[1], { ...before[0], version: "1.2.0", updatedAt: now }]);
});
