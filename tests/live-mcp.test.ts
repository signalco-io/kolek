import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { authenticate, manage } from "../server/agents.ts";
import { mcp } from "../server/mcp.ts";
import { digest, random } from "../server/store.ts";
import {
  agentSnapshot,
  catalog,
  reviewTargets,
  securityReport,
  skillBulletin,
  skillEcosystem,
  suggestions,
} from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

const origin = "https://kolek.test";
const url = new URL("/api/mcp/", origin);
function fixture() {
  const state = memory();
  const owner = digest("one");
  const issue = async (scope: "read" | "write", target = owner) =>
    (await manage(state.store, target, { op: "issue_agent", name: "Test", scope })).token as string;
  const connect = async (token: string, policy?: string) => {
    const client = new Client({ name: "test-agent", version: "1.0" });
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (input, init) =>
        mcp(new Request(input, init), origin, () => state.store, policy),
    });
    await client.connect(transport);
    // Let the SDK validate each successful call against the advertised JSON schema.
    const { tools } = await client.listTools();
    assert(tools.every((tool) => tool.outputSchema?.required?.includes("version")));
    assert.equal(tools.filter((tool) => tool.annotations?.readOnlyHint).length, 12);
    const call = async (name: string, args: Record<string, unknown>, error = false) => {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(Boolean(result.isError), error, name);
      const item = (result.content as { text: string }[])[0];
      if (error) return item.text;
      const value = JSON.parse(item.text);
      assert.deepEqual(result.structuredContent, value, name);
      return value;
    };
    return { client, call };
  };
  return { ...state, connect, owner, issue };
}
test("HTTP discovery, revocation, expiry and isolation", async (t) => {
  const { connect, owner, issue, store, docs } = fixture();
  const token = await issue("read");
  const { client, call } = await connect(token);
  t.after(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
    "get_app",
    "get_pr_review",
    "get_project",
    "list_apps",
    "list_knowledge",
    "list_packages",
    "list_projects",
    "list_repositories",
    "list_services",
    "list_suggestions",
    "list_technologies",
    "preview_suggestion",
  ]);
  await call("create_project", { name: "Not allowed", version: "empty", description: "" }, true);
  assert.equal(await store.read(owner, "catalog"), undefined);
  assert.equal(JSON.stringify([...docs.values()]).includes(token), false);
  const { agents } = await manage(store, owner, { op: "agents" });
  assert(!JSON.stringify(agents).includes(digest(token)));
  await manage(store, owner, { op: "revoke_agent", id: agents[0].id });
  await assert.rejects(authenticate(store, token));
  await assert.rejects(client.listTools());
  await assert.rejects(client.listResources());
  await assert.rejects(client.listPrompts());
  const expired = await issue("write");
  const record = docs.get(`${owner}/agents`);
  assert(record);
  (record.agents as { expires: number }[])[0].expires = Date.now() - 1;
  await assert.rejects(authenticate(store, expired));
  for (const [target, site, status] of [
    [undefined, origin, 503],
    [origin, "https://other.invalid", 403],
    [origin, origin, 401],
  ] as const) {
    const response = await mcp(
      new Request(url, { method: "POST", headers: { origin: site } }),
      target,
      () => store,
    );
    assert.equal(response.status, status);
  }
});
test("agents can assign, filter and clear project groups", async (t) => {
  const { connect, issue } = fixture();
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const created = await call("create_project", {
    version: (await call("list_projects", {})).version,
    name: "Fir",
    description: "",
    groups: ["Personal", "Demos"],
    apps: [{ name: "Website", stack: [] }],
  });
  const { projectId } = created;
  const renamed = await call("update_project", {
    name: "Spruce",
    projectId,
    version: created.version,
  });
  const list = await call("list_projects", { group: "personal", compact: true });
  assert.deepEqual(list.projects[0].groups, ["Personal", "Demos"]);
  assert.deepEqual((await call("get_project", { projectId })).project.groups, [
    "Personal",
    "Demos",
  ]);
  assert.equal((await call("list_projects", { group: "Personal", query: "Fir" })).total, 0);
  assert.equal((await call("list_apps", { group: "Demos" })).total, 1);
  assert.equal((await call("list_projects", { group: "Demo" })).total, 0);
  await call("update_project", { projectId, version: renamed.version, groups: [] });
  assert.equal((await call("list_projects", { group: "Demos" })).total, 0);
  assert.equal((await call("get_project", { projectId })).project.name, "Spruce");
});
test("authenticated guides and prompts describe the current scope without reading project content", async (t) => {
  const { connect, issue, owner, store } = fixture();
  await store.create({ ownerId: owner, id: "catalog", data: structuredClone(sample) });
  const { client } = await connect(await issue("read"));
  t.after(() => client.close());
  assert.match(client.getInstructions() ?? "", /read-only workspace/);
  assert.match(client.getInstructions() ?? "", /nextOffset/);
  const { resources } = await client.listResources();
  assert.deepEqual(resources.map((r) => r.uri).sort(), [
    "kolek://guide/skills",
    "kolek://guide/start",
  ]);
  const start = await client.readResource({ uri: "kolek://guide/start" });
  const skills = await client.readResource({ uri: "kolek://guide/skills" });
  assert.match(JSON.stringify(start), /list_packages/);
  for (const name of ["inventory", "suggestions", "artwork"])
    assert(
      JSON.stringify(skills).includes(
        `https://github.com/signalco-io/kolek/blob/main/.agents/skills/kolek-${name}/SKILL.md`,
      ),
    );
  assert.deepEqual((await client.listPrompts()).prompts.map((p) => p.name).sort(), [
    "plan_scan",
    "review_merged_pr",
    "review_suggestion",
  ]);
  const plan = await client.getPrompt({ name: "plan_scan" });
  assert.match(JSON.stringify(plan), /read-only/);
  assert.match(JSON.stringify(plan), /skills-lock\.json/);
  const scoped = await client.getPrompt({ name: "plan_scan", arguments: { projectId: "forest" } });
  assert.match(JSON.stringify(scoped), /forest/);
  const review = await client.getPrompt({
    name: "review_suggestion",
    arguments: { suggestionId: "forms-v1" },
  });
  assert.match(JSON.stringify(review), /forms-v1/);
  assert.doesNotMatch(
    JSON.stringify({ start, skills, plan, scoped, review }),
    /Canopy|Garden planning|Preview access/,
  );
  await assert.rejects(client.getPrompt({ name: "review_suggestion" }));
  await assert.rejects(
    client.getPrompt({ name: "plan_scan", arguments: { projectId: "forest\nother" } }),
  );
  await assert.rejects(client.getPrompt({ name: "update_inventory" }));
  await assert.rejects(client.readResource({ uri: "kolek://guide/forest" }));

  const editor = await connect(await issue("write"));
  t.after(() => editor.client.close());
  assert.match(editor.client.getInstructions() ?? "", /edit access/);
  assert.doesNotMatch(JSON.stringify(start), /ignore_suggestion/);
  assert.match(
    JSON.stringify(await editor.client.readResource({ uri: "kolek://guide/start" })),
    /ignore_suggestion/,
  );
  assert.match(
    JSON.stringify(await editor.client.getPrompt({ name: "update_inventory" })),
    /record_scan/,
  );
});
test("versioned edits through the SDK preserve ignored decisions and reject invalid fields", async (t) => {
  const { connect, owner, issue, store } = fixture();
  const data = structuredClone(sample);
  const p = data.projects[0],
    app = p.apps[0];
  const ignored = suggestions(p)[0];
  p.ignored.push(ignored.key);
  await store.create({ ownerId: owner, id: "catalog", data });
  const token = await issue("write");
  const { client, call } = await connect(token);
  t.after(() => client.close());
  assert.equal((await client.listTools()).tools.length, 28);
  const get = () => call("get_project", { projectId: p.id });
  const initial = await get();
  assert.equal(
    initial.project.suggestions.some((s: { key: string }) => s.key === ignored.key),
    false,
  );
  assert(!("ignored" in initial.project));
  const base = { projectId: p.id, version: initial.version };
  const r = await call("update_project", { ...base, name: "Fresh" });
  assert.match(await call("update_project", { ...base, name: "Stale" }, true), /409/);
  await call("update_project", { ...base, version: r.version, pinned: false }, true);
  await call("update_project", { ...base, version: r.version, name: "secret=private" }, true);
  await call(
    "add_entry",
    { ...base, version: r.version, entry: { category: "Note", title: "Token", body: token } },
    true,
  );
  const a = await call("add_app", { ...base, version: r.version, app: { name: "New", stack: [] } });
  const b = await call("update_app", {
    ...base,
    version: a.version,
    appId: a.appId,
    stack: [{ name: "React", version: "19.2.0" }],
  });
  const e = await call("add_entry", {
    ...base,
    version: b.version,
    appId: a.appId,
    entry: { category: "Prompt", title: "Plan", body: "Start here" },
  });
  await call("update_entry", { ...base, version: e.version, entryId: e.entryId, body: "Edited" });
  const after = (await get()).project;
  assert.equal(after.name, "Fresh");
  assert.equal(after.apps.at(-1).stack[0].version, "19.2.0");
  assert.equal(after.entries.at(-1).body, "Edited");
  assert.equal(after.apps[0].id, app.id);
  const stored = await store.read(owner, "catalog");
  assert(stored);
  assert.deepEqual((stored.data as typeof data).projects[0].ignored, [ignored.key]);
  const other = await connect(await issue("write", digest("two")));
  t.after(() => other.client.close());
  assert.deepEqual((await other.call("list_projects", {})).projects, []);
  await other.call("get_project", { projectId: p.id }, true);
});
test("draft access is limited to the configured invitation until claim", async (t) => {
  const { store, connect } = fixture();
  const seed = `klk_seed_${random()}`,
    hash = digest(random());
  const policy = `${Date.now() + 60000}.${hash}.${digest(seed)}`;
  const { client, call } = await connect(seed, policy);
  t.after(() => client.close());
  const p = await call("create_project", {
    version: "empty",
    name: "Example",
    description: "Demo",
    apps: [
      {
        name: "site",
        stack: [],
        entries: [{ title: "Host", body: "Static", category: "Infrastructure" }],
      },
    ],
  });
  const { project } = await call("get_project", { projectId: p.projectId });
  assert.equal(project.entries[0].appId, project.apps[0].id);
  await assert.rejects(authenticate(store, seed, policy.replace(digest(seed), "-")));
  await assert.rejects(authenticate(store, seed, policy.replace(/^\d+/, String(Date.now() - 1))));
  await store.create({ id: "invitation", ownerId: hash });
  await assert.rejects(authenticate(store, seed, policy));
});

test("edit access can ignore only one current app match without recording completion", async (t) => {
  const { connect, owner, issue, store } = fixture();
  const data = structuredClone(sample);
  const [p, other] = data.projects;
  const [a, b, unrelated] = p.apps;
  b.stack = structuredClone(a.stack);
  await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("write"));
  const reader = await connect(await issue("read"));
  t.after(() => client.close());
  t.after(() => reader.client.close());
  const ids = { projectId: p.id, appId: a.id };
  const read = () => reader.call("get_app", ids);
  const { version, app } = await read();
  const [match, remaining] = app.suggestions;
  const args = { ...ids, version, key: match.key };
  await reader.call("ignore_suggestion", args, true);
  for (const patch of [
    { projectId: other.id },
    { appId: b.id },
    { key: match.id },
    { appId: unrelated.id, key: `${unrelated.id}/${match.id}` },
    { summary: "Not a completion" },
  ]) {
    await call("ignore_suggestion", { ...args, ...patch }, true);
  }
  const saved = await call("ignore_suggestion", args);
  assert.notEqual(saved.version, version);
  assert.equal(saved.projectId, p.id);
  assert.equal(saved.appId, a.id);
  assert.equal(saved.key, match.key);
  assert.match(await call("ignore_suggestion", { ...args, key: remaining.key }, true), /409/);
  await call("ignore_suggestion", { ...args, version: saved.version }, true);
  const after = await read();
  assert.equal(after.version, saved.version);
  assert.deepEqual(after.app.suggestions, [remaining]);
  assert(!("ignored" in after.app));
  const matches = await reader.call("list_apps", { projectId: p.id, suggestionId: match.id });
  assert.deepEqual(
    matches.apps.map((app: { id: string }) => app.id),
    [b.id],
  );
  const record = await store.read(owner, "catalog");
  assert(record);
  const project = (record.data as typeof data).projects[0];
  assert.deepEqual(project.ignored, [match.key]);
  assert.deepEqual(project.completed ?? [], []);
  assert.equal(project.updatedAt, saved.updatedAt);
});
test("only current open suggestions can be completed and require evidence", async (t) => {
  const { connect, owner, issue, store } = fixture();
  const data = structuredClone(sample);
  const p = data.projects[0];
  const [open, ignored] = suggestions(p);
  p.ignored.push(ignored.key);
  await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const read = () => call("get_project", { projectId: p.id });
  const { version } = await read();
  const args = {
    projectId: p.id,
    key: open.key,
    version,
    summary: "Cached the feed",
    verification: "Ran page tests and compared repeat reads",
  };
  for (const patch of [
    { key: ignored.key },
    { key: "missing/fake" },
    { version: "stale" },
    { verification: "" },
    { summary: "password: sample" },
    { projectId: data.projects[1].id },
  ]) {
    await call("complete_suggestion", { ...args, ...patch }, true);
  }
  const done = await call("complete_suggestion", args);
  assert.equal(done.key, open.key);
  assert.deepEqual((await read()).project.suggestions, []);
  await call("complete_suggestion", { ...args, version: done.version }, true);
  await call("ignore_suggestion", { projectId: p.id, key: open.key, version: done.version }, true);
  const stored = await store.read(owner, "catalog");
  assert(stored);
  const saved = (stored.data as typeof data).projects[0];
  assert.deepEqual(saved.completed, [
    {
      key: open.key,
      summary: args.summary,
      verification: args.verification,
      completedAt: done.updatedAt,
    },
  ]);
  assert.deepEqual(saved.ignored, [ignored.key]);
  const copy = catalog.parse(stored.data);
  copy.projects[0].apps[0].stack = [];
  assert.equal(suggestions(copy.projects[0])[0].completed?.summary, args.summary);
  assert(!JSON.stringify(agentSnapshot(copy)).includes(args.summary));
  assert(!JSON.stringify(agentSnapshot(copy)).includes(open.key));
});
test("artwork is bounded, revocable and excluded from agent context", async (t) => {
  const { connect, owner, issue, store } = fixture();
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const p = await call("create_project", { name: "Portfolio", version: "empty", description: "" });
  const { default: sharp } = await import("sharp");
  const image = async (width: number) =>
    (
      await sharp({ create: { width, height: 48, channels: 4, background: "#ff550080" } })
        .webp()
        .toBuffer()
    ).toString("base64");
  const icon = await image(48);
  const cover = await image(600);
  const base = { projectId: p.projectId, version: p.version };
  for (const favicon of ["https://example.test", "<svg>", cover, "A".repeat(9000)]) {
    await call("set_project_artwork", { ...base, favicon }, true);
  }
  const saved = await call("set_project_artwork", { ...base, favicon: icon, screenshot: cover });
  const read = await call("get_project", { projectId: p.projectId });
  assert.deepEqual(read.artwork, { favicon: true, screenshot: true });
  assert(!JSON.stringify(read).includes(icon));
  assert(!JSON.stringify(read).includes(cover));
  const stored = await store.read(owner, "catalog");
  assert(stored);
  assert.equal((stored.data as typeof sample).projects[0].screenshot, cover);
  await call("set_project_artwork", { ...base, version: saved.version, screenshot: null });
  assert.deepEqual((await call("get_project", { projectId: p.projectId })).artwork, {
    favicon: true,
    screenshot: false,
  });
});

test("app readings isolate decisions, preserve observations and validate evidence", async (t) => {
  const { store, owner, connect, issue } = fixture();
  const data = structuredClone(sample);
  const project = data.projects[0],
    [a, b] = project.apps;
  b.stack = structuredClone(a.stack);
  project.ignored.push(suggestions(project)[0].key);
  await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const ids = { projectId: project.id, appId: a.id };
  const read = () => call("get_app", ids);
  const initial = await read();
  assert.equal(initial.app.suggestions.length, 1);
  assert.deepEqual(initial.app.entries, []);
  const sibling = await call("get_app", { ...ids, appId: b.id });
  assert.equal(sibling.app.suggestions.length, 2);
  await call(
    "complete_suggestion",
    {
      ...ids,
      key: sibling.app.suggestions[0].key,
      summary: "Checked",
      verification: "Ran tests",
      version: initial.version,
    },
    true,
  );
  const item = { title: "Rendering", body: "Streams public feed", source: "src/feed.tsx" };
  const args = { ...ids, name: "Next.js", category: "Framework", version: initial.version };
  await call(
    "update_dependency",
    { ...args, knowledge: [{ ...item, source: "password: xyz" }] },
    true,
  );
  await call(
    "update_dependency",
    { ...args, knowledge: [{ ...item, updatedAt: a.updatedAt }] },
    true,
  );
  const update = await call("update_dependency", { ...args, knowledge: [item] });
  await call("update_dependency", { ...args, versionLabel: "17" }, true);
  await call("update_app", {
    ...ids,
    version: update.version,
    types: ["Web app", "Tablet"],
    knowledge: [item],
    stack: [{ name: "Next.js", version: "16.5.2" }],
  });
  const { app } = await read();
  assert.deepEqual(app.types, ["Web app", "Tablet"]);
  assert.equal(app.knowledge[0].source, item.source);
  assert.equal(app.stack[0].category, "Framework");
  assert.equal(app.stack[0].knowledge[0].updatedAt, update.updatedAt);
  assert.equal(app.stack[0].version, "16.5.2");
  assert.deepEqual(app.suggestions, []);
  assert.deepEqual((await call("get_app", { ...ids, appId: b.id })).app, sibling.app);
});
test("display names and exact linked hostnames disambiguate apps without matching siblings or notes", async (t) => {
  const { store, owner, connect, issue } = fixture();
  const data = structuredClone(sample);
  const [p, q] = data.projects;
  const [a, b] = p.apps;
  const link = (url: string) => ({ environment: "Preview", url, updatedAt: p.updatedAt });
  p.links = [link("https://shared.example/overview")];
  a.links = [
    link("https://app.example/garden"),
    link("http://localhost:4050"),
    link("http://[::1]:4050"),
  ];
  b.links = [
    link("https://other.app.example"),
    { environment: "Local", notes: "app.example", updatedAt: p.updatedAt },
  ];
  q.apps[0].name = "Garden Studio";
  await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("read"));
  t.after(() => client.close());
  const projects = await call("list_projects", { query: " NOpY ", hostname: "APP.example" });
  assert.equal(projects.total, 1);
  assert.equal(projects.projects[0].apps.length, 1);
  assert.equal(projects.projects[0].apps[0].id, a.id);
  assert.equal((await call("list_projects", { hostname: "shared.example" })).total, 1);
  assert.equal((await call("list_apps", { hostname: "shared.example" })).total, 0);
  assert.equal(
    (await call("list_projects", { hostname: "app.example", technology: "MDX" })).total,
    0,
  );
  const first = await call("list_apps", { query: "GaRdEn", limit: 1 });
  assert.equal(first.total, 2);
  assert.equal(
    (await call("list_apps", { query: "garden", offset: first.nextOffset })).apps[0].id,
    q.apps[0].id,
  );
  for (const hostname of ["APP.EXAMPLE", "localhost", "[::1]"]) {
    const result = await call("list_apps", { query: "gard", hostname, includeLinks: true });
    assert.equal(result.total, 1);
    assert.equal(result.apps[0].id, a.id);
    assert.equal(result.apps[0].links[0].url, a.links[0].url);
  }
  assert.equal((await call("list_apps", { hostname: "example" })).total, 0);
  for (const hostname of [
    "https://app.example",
    "app.example:443",
    "*.example",
    "app.example/path",
    "user@app.example",
    "app.example?test",
    "",
  ])
    await call("list_apps", { hostname }, true);
});

test("read-only previews paginate current targets and never expose closed matches", async (t) => {
  const { store, owner, connect, issue } = fixture();
  const data = structuredClone(sample);
  const [p] = data.projects;
  data.projects = [p];
  p.apps = Array.from({ length: 105 }, (_, i) => ({
    id: `target-${i}`,
    name: `App ${i}`,
    updatedAt: p.updatedAt,
    stack: [
      { name: "Node.js", version: "22.x" },
      { name: "Vercel", version: "" },
    ],
  }));
  const rule = {
    title: "Upgrade runtime",
    technology: "Node.js",
    requires: "Vercel",
    range: "22.x",
    body: "Verify the build and runtime.",
  };
  data.rules = [{ ...rule, category: "security-medium", id: "upgrade", updatedAt: p.updatedAt }];
  p.ignored = ["target-0/upgrade"];
  p.completed = [
    {
      key: "target-1/upgrade",
      summary: "Updated",
      verification: "Tests passed",
      completedAt: p.updatedAt,
    },
  ];
  p.apps[2].lifecycle = "retired";
  p.apps[3].lifecycle = "archived";
  const saved = await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("read"));
  t.after(() => client.close());
  const first = await call("preview_suggestion", { rule });
  assert.equal(first.version, saved._etag);
  assert.equal(first.existingId, "upgrade");
  assert.equal(first.category, "security-medium");
  assert.equal(first.total, 101);
  assert.equal(first.apps.length, 100);
  assert.equal(first.truncated, true);
  assert.equal(first.nextOffset, 100);
  assert.equal(first.apps[0].appId, "target-4");
  const last = await call("preview_suggestion", { rule, offset: first.nextOffset, limit: 1 });
  assert.equal(last.apps[0].appId, "target-104");
  assert.equal(last.nextOffset, null);
  assert.equal(last.truncated, false);
  await call("preview_suggestion", { rule, limit: 101 }, true);
  await call("create_suggestion", { rule, version: saved._etag }, true);
  assert.equal((await store.read(owner, "catalog"))?._etag, saved._etag);
  data.rules[0].archived = true;
  await store.replace({ ...saved, data }, saved._etag);
  const paused = await call("preview_suggestion", { rule });
  assert.equal(paused.total, 0);
  assert.equal(paused.existingId, undefined);
  assert.equal(paused.category, "improvement");
});

test("security previews, discovery and decisions distinguish possible version matches", async (t) => {
  const { store, owner, connect, issue } = fixture();
  const data = structuredClone(sample);
  const p = data.projects[0];
  const [uncertain, affected] = p.apps;
  for (const [i, version] of ["8.x", "8.4.2", "8.4.3", ""].entries())
    p.apps[i].stack = [{ name: "Example Runtime", version }];
  await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const rule = {
    title: "Review runtime patch",
    body: "Check the runtime release.",
    technology: "Example Runtime",
    category: "security-high",
    range: ">=8 <8.4.3",
  };
  const preview = await call("preview_suggestion", { rule });
  assert.equal(preview.total, 2);
  assert.equal(preview.apps[0].possible, true);
  assert.equal(preview.apps[1].possible, undefined);
  const { suggestionId, version } = await call("create_suggestion", {
    version: preview.version,
    rule,
  });
  const listed = (await call("list_suggestions", { suggestionId })).suggestions[0];
  assert.equal(listed.appCount, 2);
  assert.equal(listed.possibleAppCount, 1);
  const targets = await call("list_apps", { suggestionId });
  assert.equal(targets.total, 2);
  assert.equal(targets.apps[0].possible, true);
  assert.equal(targets.apps[0].matched[0].version, "8.x");
  assert.equal(targets.apps[0].matched[0].possible, true);
  assert.equal(targets.apps[1].possible, undefined);
  assert.equal(
    (await call("list_apps", { technology: rule.technology, range: rule.range })).total,
    1,
  );
  const app = { projectId: p.id, appId: uncertain.id };
  assert.equal((await call("get_app", app)).app.suggestions[0].possible, true);
  assert.equal(
    (await call("get_project", { projectId: p.id })).project.suggestions[0].possible,
    true,
  );
  const duplicate = await call("preview_suggestion", {
    rule: { ...rule, category: "improvement" },
  });
  assert.equal(duplicate.apps[0].possible, true);
  await call("ignore_suggestion", { ...app, key: targets.apps[0].key, version });
  assert.equal((await call("get_app", app)).app.suggestions.length, 0);
  const remaining = await call("preview_suggestion", { rule });
  assert.equal(remaining.total, 1);
  assert.equal(remaining.apps[0].appId, affected.id);
  assert.equal(
    (await call("list_suggestions", { suggestionId })).suggestions[0].possibleAppCount,
    undefined,
  );
});

test("filtered discovery, version ranges and scoped reusable suggestions", async (t) => {
  const { store, owner, connect, issue } = fixture();
  const data = structuredClone(sample);
  const [p, q] = data.projects;
  const stack = (version: string, host = true) => [
    { name: "Node.js", version },
    ...(host ? [{ name: "Vercel", version: "" }] : []),
  ];
  const [a, b, c, d] = p.apps;
  a.stack = stack("22.x");
  b.stack = stack("26.x");
  c.stack = stack("22.1.0", false);
  d.stack = stack("");
  q.apps[0].stack = stack("22.3.0");
  a.types = ["Web app"];
  await store.create({ ownerId: owner, id: "catalog", data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const rule = {
    title: "Review Node deployment",
    category: "security-low",
    technology: "Node.js",
    range: "<24",
    requires: "Vercel",
    body: "Test the runtime upgrade.",
    source: "Runtime guide",
  };
  const preview = await call("preview_suggestion", { rule });
  assert.equal(preview.total, 2);
  assert.equal(preview.category, "security-low");
  const { version } = await call("list_projects", { compact: true });
  assert.equal(preview.version, version);
  await call("create_suggestion", { version, rule: { ...rule, range: "not-semver" } }, true);
  await call("create_suggestion", { version, rule: { ...rule, category: "unknown" } }, true);
  await call("create_suggestion", { version, rule: { ...rule, body: "token=private" } }, true);
  const created = await call("create_suggestion", { version, rule });
  await call("create_suggestion", { version: created.version, rule }, true);
  const suggestionId = created.suggestionId;
  const filtered = await call("list_projects", {
    technology: "node.js",
    range: "<24",
    compact: true,
  });
  assert.equal(filtered.total, 2);
  assert.equal(filtered.projects[0].appCount, 2);
  assert(!filtered.projects[0].apps);
  const byRule = await call("list_suggestions", { suggestionId });
  assert.equal(byRule.suggestions[0].category, rule.category);
  assert.equal((await call("list_suggestions", { category: rule.category })).total, 1);
  assert.equal((await call("list_suggestions", { category: "security-high" })).total, 0);
  const { app } = await call("get_app", { projectId: p.id, appId: a.id });
  assert.equal(app.suggestions[0].category, rule.category);
  assert.equal(byRule.suggestions[0].appCount, 2);
  assert.equal(byRule.suggestions[0].projectCount, 2);
  const apps = await call("list_apps", { suggestionId, limit: 1 });
  assert.equal(apps.total, 2);
  assert.equal(apps.nextOffset, 1);
  assert.equal(apps.apps[0].id, a.id);
  assert.equal(apps.apps[0].matched[0].version, "22.x");
  assert(!("stack" in apps.apps[0]));
  const withStack = await call("list_apps", {
    technology: "node.js",
    appId: a.id,
    includeStack: true,
  });
  assert.deepEqual(
    withStack.apps[0].stack,
    a.stack.map(({ name, version, category }) =>
      category ? { name, version, category } : { name, version },
    ),
  );
  assert.equal((await call("list_apps", { suggestionId, offset: 1 })).apps[0].id, q.apps[0].id);
  const tech = await call("list_technologies", { projectId: p.id, technology: "node.js" });
  assert.equal(tech.total, 1);
  assert.equal(tech.technologies[0].versions.length, 4);
  assert.equal((await call("list_apps", { type: "web app", projectId: p.id })).total, 1);
  const completed = await call("complete_suggestion", {
    projectId: p.id,
    appId: a.id,
    key: apps.apps[0].key,
    summary: "Checked",
    verification: "Built the app",
    version: created.version,
  });
  assert.equal((await call("list_apps", { projectId: p.id, suggestionId })).total, 0);
  const updated = await call("update_app", {
    projectId: p.id,
    appId: b.id,
    stack: stack("22.x"),
    version: completed.version,
  });
  assert.equal((await call("list_apps", { projectId: p.id, suggestionId })).apps[0].id, b.id);
  const ignored = await call("ignore_suggestion", {
    projectId: p.id,
    key: `${b.id}/${suggestionId}`,
    version: updated.version,
  });
  assert.equal(ignored.appId, b.id);
  const read = await connect(await issue("read"));
  t.after(() => read.client.close());
  assert.equal((await read.call("list_suggestions", { projectId: p.id, suggestionId })).total, 0);
  assert.equal(
    (await read.call("list_suggestions", { projectId: p.id, category: rule.category })).total,
    0,
  );
  assert.equal((await read.call("list_apps", { suggestionId })).total, 1);
  const again = await call("preview_suggestion", { rule });
  assert.equal(again.total, 1);
  assert.equal(again.existingId, suggestionId);
  assert.equal(again.apps[0].appId, q.apps[0].id);
  assert(!JSON.stringify(await read.call("get_project", { projectId: p.id })).includes(rule.title));
});
test("links are validated and app images stay out of agent data", async (t) => {
  const { connect, issue, owner, store } = fixture();
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const links = [
    { environment: "Production", url: "https://site.test" },
    { environment: "Preview", notes: "Use the link on the pull request." },
  ];
  const p = await call("create_project", {
    version: "empty",
    name: "Sample",
    description: "",
    links,
    apps: [{ name: "Website", stack: [], links }],
  });
  const { apps } = await call("list_apps", { includeLinks: true });
  const { projects } = await call("list_projects", { includeLinks: true, compact: true });
  assert.deepEqual(projects[0].links, apps[0].projectLinks);
  assert.equal(apps[0].links[1].notes, links[1].notes);
  assert.equal(apps[0].projectLinks[0].url, links[0].url);
  const args = { projectId: p.projectId, appId: apps[0].id, version: p.version };
  for (const url of [
    "https://foo.test?sig=private",
    "http://example.test",
    "javascript:alert(1)",
    "https://u:pw@example.test",
    "https://example.test/#secret",
    "file:///tmp/test",
  ]) {
    await call("update_app", { ...args, links: [{ environment: "Local", url }] }, true);
  }
  const { default: sharp } = await import("sharp");
  const icon = (
    await sharp({ create: { width: 32, height: 32, channels: 4, background: "#dd6666" } })
      .webp()
      .toBuffer()
  ).toString("base64");
  await call("set_app_favicon", { ...args, favicon: "https://site.test/image" }, true);
  const written = await call("set_app_favicon", { ...args, favicon: icon });
  const edit = await call("update_app", {
    ...args,
    version: written.version,
    links: [...links, { environment: "Local", url: "http://localhost:3000" }],
  });
  const get = async () => call("get_app", { projectId: args.projectId, appId: args.appId });
  const app = (await get()).app;
  assert.equal(app.hasFavicon, true);
  assert.equal(app.links[0].updatedAt, p.updatedAt);
  assert.equal(app.links[2].updatedAt, edit.updatedAt);
  assert(!JSON.stringify(app).includes(icon));
  assert(!JSON.stringify(await call("get_project", { projectId: p.projectId })).includes(icon));
  const stored = await store.read(owner, "catalog");
  assert(stored);
  assert(JSON.stringify(stored.data).includes(icon));
  await call("set_app_favicon", { ...args, version: edit.version, favicon: null });
  assert.equal((await get()).app.hasFavicon, false);
});

test("service evidence is scoped to the right apps and discoverable", async (t) => {
  const { connect, issue, store, owner } = fixture();
  const data = structuredClone(sample);
  await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const [p, q] = data.projects;
  const { version } = await call("list_projects", {});
  const args = { projectId: p.id, version };
  const service = {
    name: "Mail service",
    category: "Communication",
    purpose: "Notification delivery",
    access: "Request the email reader role from operators.",
    url: "https://admin.example/",
    source: "infra/mail.tf",
    appIds: [p.apps[0].id],
  };
  for (const patch of [
    { appIds: [q.apps[0].id] },
    { appIds: [p.apps[0].id, p.apps[0].id] },
    { url: "https://example.test?sig=private" },
    { access: "token=private" },
  ]) {
    await call("add_service", { ...args, service: { ...service, ...patch } }, true);
  }
  const created = await call("add_service", { ...args, service });
  const next = { projectId: p.id, version: created.version };
  await call("add_service", { ...next, service: { ...service, name: "MAIL SERVICE" } }, true);
  await call(
    "update_service",
    { ...next, serviceId: created.serviceId, changes: { appIds: [q.apps[0].id] } },
    true,
  );
  const read = await connect(await issue("read"));
  t.after(() => read.client.close());
  const list = await read.call("list_services", { service: "mail service", details: true });
  assert.equal(list.total, 1);
  assert.equal(list.services[0].access, service.access);
  assert.equal((await read.call("list_apps", { service: service.name })).total, 1);
  assert.equal((await read.call("list_projects", { service: service.name })).total, 1);
  assert.equal(
    (await read.call("get_app", { projectId: p.id, appId: p.apps[1].id })).app.services.length,
    0,
  );
  await read.call("add_service", { ...next, service }, true);
  const updated = await call("update_service", {
    ...next,
    serviceId: created.serviceId,
    changes: { appIds: [], url: null },
  });
  const project = (await read.call("get_project", { projectId: p.id })).project;
  assert.equal(project.services[0].url, undefined);
  assert.equal(project.services[0].updatedAt, updated.updatedAt);
  assert.equal((await read.call("list_services", { appId: p.apps[0].id })).total, 0);
  assert.equal((await read.call("list_projects", { service: service.name })).total, 1);
});

test("MCP scans check OSV and KEV, preserve per-app decisions and retire patched matches", async (t) => {
  const { connect, issue, store, owner } = fixture();
  const data = structuredClone(sample);
  const [project] = data.projects;
  data.projects = [project];
  data.securitySources = { osv: true, kev: true };
  project.apps = project.apps.slice(1);
  const projectId = project.id;
  const appIds = project.apps.map((app) => app.id);
  const initial = await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());

  const name = "example-maps";
  const cveID = "CVE-2099-12345";
  const ref = { id: "GHSA-example", modified: "2026-03-01T00:00:00Z" };
  const queries: unknown[] = [];
  const send: typeof fetch = async (url, init) => {
    if (url === "https://api.osv.dev/v1/querybatch") {
      const body = JSON.parse(String(init?.body));
      queries.push(body.queries);
      return Response.json({
        results: [body.queries[0].version === "1.0.0" ? { vulns: [ref] } : {}],
      });
    }
    if (url === `https://api.osv.dev/v1/vulns/${ref.id}`)
      return Response.json({ ...ref, aliases: [cveID], database_specific: { severity: "low" } });
    assert.equal(
      url,
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
    );
    return Response.json({ count: 1, vulnerabilities: [{ cveID }] });
  };
  t.mock.method(globalThis, "fetch", send);
  const scan = (version: string, revision: string, installed: string) =>
    call("record_scan", {
      version,
      projectId,
      repository: { fullName: "example/garden", defaultBranch: "main", visibility: "private" },
      scan: { revision: revision.repeat(40), coverage: "source", summary: "Reviewed manifests" },
      manifests: [
        {
          path: "package.json",
          lockfile: "pnpm-lock.yaml",
          ecosystem: "npm",
          appIds,
          dependencies: [{ name, version: installed, scope: "runtime", resolution: "locked" }],
        },
      ],
    });
  const query = (version: string) => [{ package: { ecosystem: "npm", name }, version }];
  const scanned = await scan(initial._etag, "a", "1.0.0");
  assert.deepEqual(queries, [query("1.0.0")]);
  const [match] = (await call("list_suggestions", { category: "security-high" })).suggestions;
  assert.equal(match.appCount, 3);
  assert.match(match.body, /CISA KEV/);
  assert(match.title.includes(cveID));
  const byId = { suggestionId: match.id };
  const [first, second, third] = (await call("list_apps", byId)).apps;
  const read = async (appId: string) =>
    (await call("get_app", { projectId, appId })).app.suggestions;
  assert.equal((await read(first.id))[0].key, first.key);
  const ignored = await call("ignore_suggestion", {
    projectId,
    version: scanned.version,
    appId: first.id,
    key: first.key,
  });
  const done = await call("complete_suggestion", {
    projectId,
    version: ignored.version,
    appId: second.id,
    key: second.key,
    summary: "Verified mitigation",
    verification: "Ran app tests",
  });
  assert.equal(queries.length, 1);
  const rescanned = await scan(done.version, "b", "1.0.0");
  assert.deepEqual(await read(first.id), []);
  assert.deepEqual(await read(second.id), []);
  assert.equal((await call("list_suggestions", byId)).suggestions[0].appCount, 1);
  const open = await read(third.id);
  assert.equal(open[0].key, third.key);
  assert.deepEqual((await call("get_project", { projectId })).project.suggestions, open);

  const stored = (await store.read(owner, "catalog"))?.data;
  assert(!JSON.stringify(stored).includes(cveID));
  const saved = catalog.parse(stored);
  assert.equal(saved.rules, undefined);
  assert.deepEqual(saved.projects[0].ignored, [first.key]);
  assert.equal(saved.projects[0].completed?.[0].key, second.key);
  const report = securityReport.parse((await store.read(owner, "advisories"))?.report);
  assert.deepEqual(agentSnapshot(saved, report).projects[0].suggestions, open);
  saved.securitySources = { osv: false, kev: true };
  assert.deepEqual(agentSnapshot(saved, report).projects[0].suggestions, []);

  await scan(rescanned.version, "c", "1.0.1");
  assert.deepEqual(queries, [query("1.0.0"), query("1.0.0"), query("1.0.1")]);
  assert.equal((await call("list_suggestions", byId)).total, 0);
  assert.deepEqual(await read(third.id), []);
  const patched = catalog.parse((await store.read(owner, "catalog"))?.data);
  assert.deepEqual(agentSnapshot(patched, report).projects[0].suggestions, []);
});

test("skill source suggestions follow reviewed app links, aliases and individual decisions without OSV", async (t) => {
  const { connect, issue, store, owner } = fixture();
  const data = structuredClone(sample);
  const p = data.projects[0];
  const [a, b] = p.apps;
  await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const ecosystem = skillEcosystem;
  const path = "skills-lock.json";
  const source = "shadcn-tokens-ui.surge.sh";
  const dep = {
    name: source,
    alias: "garden",
    version: "",
    resolution: "unknown",
    scope: "development",
  };
  const manifest = {
    path,
    ecosystem,
    appIds: [a.id],
    dependencies: [
      dep,
      { ...dep, alias: "notes" },
      { ...dep, name: "example/tools-kit", alias: "tools" },
    ],
  };
  const request = {
    repository: { fullName: "example/garden", defaultBranch: "main", visibility: "private" },
    projectId: p.id,
    scan: {
      revision: "a".repeat(40),
      coverage: "partial",
      summary: "Checked project skill sources",
    },
  };
  const recorded = await call("record_scan", {
    ...request,
    version: (await call("list_projects", {})).version,
    manifests: [
      manifest,
      { ...manifest, ecosystem: "npm", path: "package.json", appIds: [b.id] },
      {
        ...manifest,
        path: "tools/skills-lock.json",
        dependencies: [{ ...dep, name: "glade2059/godot-gdscript-kit" }],
        appIds: [],
      },
    ],
  });
  const query = { ecosystem, category: "security-high" };
  const groups = await call("list_suggestions", query);
  assert.equal(groups.total, 1);
  const [rule] = groups.suggestions;
  assert.equal(rule.source, skillBulletin);
  assert.equal(rule.technology, source);
  assert.equal(rule.appCount, 1);
  const targets = await call("list_apps", { suggestionId: rule.id });
  assert.equal(targets.total, 1);
  assert.equal(targets.apps[0].id, a.id);
  assert.deepEqual(
    targets.apps[0].matched.map((m: { alias: string }) => m.alias),
    ["garden", "notes"],
  );
  assert.equal(targets.apps[0].matched[0].path, path);
  const key = targets.apps[0].key;
  const ignored = await call("ignore_suggestion", {
    projectId: p.id,
    appId: a.id,
    key,
    version: recorded.version,
  });
  assert.equal((await call("list_suggestions", query)).total, 0);
  const saved = catalog.parse((await store.read(owner, "catalog"))?.data);
  assert(!agentSnapshot(saved).projects[0].suggestions.some((s) => s.key === key));
  const updated = await call("record_scan", {
    ...request,
    version: ignored.version,
    manifests: [{ ...manifest, dependencies: [{ ...dep, name: "glade2059/godot-gdscript-kit" }] }],
  });
  const changed = await call("list_suggestions", query);
  assert.equal(changed.total, 1);
  assert.notEqual(changed.suggestions[0].id, rule.id);
  await call("record_scan", { ...request, version: updated.version, removedPaths: [path] });
  assert.equal((await call("list_suggestions", query)).total, 0);
});

test("revision scans retain direct dependency evidence, associations and prior review decisions", async (t) => {
  const { connect, issue, store, owner } = fixture();
  const data = structuredClone(sample);
  await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const [p, q] = data.projects,
    [a, b] = p.apps;
  const base = { projectId: p.id, version: (await call("list_projects", {})).version };
  const repository = {
    fullName: "example/garden",
    defaultBranch: "main",
    visibility: "private",
    activity: { year: 2026, kinds: ["commits"] },
  };
  const scan = {
    revision: "a".repeat(40),
    coverage: "source",
    summary: "Reviewed manifests",
    paths: ["app/package.json"],
  };
  const dep = {
    name: "example-lib",
    version: "2.3.2",
    resolution: "locked",
    scope: "runtime",
    constraint: "^2.3.0",
  };
  const manifest = {
    path: "app/package.json",
    appIds: [a.id],
    ecosystem: "npm",
    lockfile: "pnpm-lock.yaml",
    dependencies: [dep],
  };
  const input = {
    ...base,
    repository,
    scan,
    apps: [{ appId: a.id, path: "app" }],
    manifests: [manifest],
  };
  for (const edit of [
    { apps: [{ appId: q.apps[0].id, path: "." }] },
    { apps: [{ appId: b.id, path: "../other" }] },
    { manifests: [manifest, manifest] },
    { manifests: [{ ...manifest, path: "." }] },
    { manifests: [{ ...manifest, lockfile: "." }] },
    { manifests: [{ ...manifest, dependencies: [{ ...dep, version: "2.x" }] }] },
    {
      manifests: [{ ...manifest, dependencies: [{ ...dep, version: "", resolution: "declared" }] }],
    },
    { manifests: [{ ...manifest, dependencies: [{ ...dep, version: "2_beta" }] }] },
    { manifests: [{ ...manifest, dependencies: [{ ...dep, constraint: "my-internal-string" }] }] },
    { manifests: [{ ...manifest, lockfile: undefined }] },
    { manifests: [{ ...manifest, appIds: [q.apps[0].id] }] },
    {
      manifests: [
        { ...manifest, dependencies: [{ ...dep, constraint: "https://user:pw@example.com" }] },
      ],
    },
    { removedPaths: ["missing"] },
    { scan: { ...scan, revision: "main" } },
    { scan: { ...scan, paths: [".env.production"] } },
    { repository: { ...repository, fullName: "https://github.com/example/garden" } },
    { scan: { ...scan, summary: "password: xyz" } },
  ])
    await call("record_scan", { ...input, ...edit }, true);
  const created = await call("record_scan", input);
  assert.equal(created.added, 1);
  await call(
    "record_scan",
    { ...input, projectId: q.id, version: created.version, apps: [], manifests: [] },
    true,
  );
  const byRepo = await call("list_repositories", { repository: "EXAMPLE/garden", manifests: true });
  assert.equal(byRepo.repositories[0].latest.revision, scan.revision);
  assert.equal(byRepo.repositories[0].packageCount, 1);
  assert.equal(
    (await call("list_repositories", { checkedBefore: "2020-01-01T00:00:00Z" })).total,
    0,
  );
  const read = await connect(await issue("read"));
  t.after(() => read.client.close());
  await read.call("record_scan", { ...input, version: created.version }, true);
  const query = { ecosystem: "npm", packageName: dep.name, range: "<3" };
  assert.equal((await read.call("list_packages", query)).packages[0].lockfile, manifest.lockfile);
  assert.equal((await read.call("list_packages", { ...query, scope: "dev" })).total, 0);
  assert.equal((await read.call("list_apps", query)).apps[0].source.path, "app");
  assert.equal((await read.call("list_projects", query)).projects[0].appCount, 1);
  const app = (await read.call("get_app", { projectId: p.id, appId: a.id })).app;
  assert.equal(app.repository.latest.summary, scan.summary);
  assert.equal(app.manifests[0].packageCount, 1);
  assert.equal(
    (await read.call("get_project", { projectId: p.id })).project.repositories[0].manifests[0]
      .dependencies,
    undefined,
  );
  assert.equal(
    (await read.call("get_project", { projectId: p.id, includePackages: true })).project
      .repositories[0].manifests[0].dependencies[0].name,
    dep.name,
  );
  assert.equal(
    (
      await read.call("list_knowledge", {
        projectId: p.id,
        category: "Prompt",
        query: "Garden",
        details: true,
      })
    ).knowledge[0].title,
    p.entries[2].title,
  );
  const rule = {
    technology: dep.name,
    ecosystem: "npm",
    range: "<3",
    title: "Try the next release",
    body: "Test the library upgrade.",
  };
  assert.equal((await call("preview_suggestion", { rule })).total, 1);
  const made = await call("create_suggestion", { rule, version: created.version });
  assert.equal(
    (await call("list_apps", { suggestionId: made.suggestionId })).apps[0].matched[0].version,
    dep.version,
  );
  assert.equal((await call("list_suggestions", query)).total, 1);
  const byID = { suggestionId: made.suggestionId };
  assert.equal((await call("list_suggestions", { ...byID, range: "<3" })).total, 1);
  assert.equal((await call("list_suggestions", { ...byID, technology: dep.name })).total, 1);
  const second = {
    ...manifest,
    path: "second/package.json",
    dependencies: [{ ...dep, version: "4.0.0", constraint: "^4", alias: "other" }],
  };
  const repeat = await call("record_scan", {
    ...input,
    manifests: [{ ...manifest, appIds: undefined }, second],
    version: made.version,
    scan: { ...scan, revision: "b".repeat(40) },
  });
  assert.equal(repeat.changed, 0);
  assert.equal((await call("list_apps", query)).apps[0].id, a.id);
  assert.equal((await call("list_packages", { alias: "other" })).packages[0].name, dep.name);
  assert.equal((await call("list_suggestions", { ...query, range: ">=4" })).total, 0);
  assert.equal((await call("list_apps", { ...byID, ...query, range: ">=4" })).total, 0);
  assert.equal((await call("list_apps", { ...byID, range: "<3" })).total, 1);
  const updated = (await call("list_packages", query)).packages[0];
  assert.equal(updated.updatedAt, created.updatedAt);
  assert.equal(updated.revision, "b".repeat(40));
  const later = await call("record_scan", {
    ...input,
    version: repeat.version,
    scan: { ...scan, revision: "c".repeat(40) },
    manifests: [{ ...manifest, dependencies: [{ ...dep, version: "3.0.0", constraint: "^3" }] }],
  });
  assert.equal(later.changed, 1);
  assert.equal(
    (await call("list_repositories", { stale: true })).repositories[0].staleManifestCount,
    1,
  );
  assert.equal((await call("list_packages", { stale: true })).packages[0].alias, "other");
  assert.equal((await call("list_suggestions", { suggestionId: made.suggestionId })).total, 0);
  assert.equal(
    (await call("list_repositories", { history: true })).repositories[0].scans.length,
    3,
  );
  const result = await call("record_scan", {
    ...input,
    version: later.version,
    manifests: [],
    removedPaths: [manifest.path, second.path],
  });
  assert.equal(result.removed, 2);
  assert.equal((await call("list_packages", {})).total, 0);
});

test("compact scan plans and grouped package reads keep resolution gaps and version provenance", async (t) => {
  const { connect, issue, store, owner } = fixture();
  const data = structuredClone(sample);
  await store.create({ id: "catalog", ownerId: owner, data });
  const { client, call } = await connect(await issue("write"));
  t.after(() => client.close());
  const [p, q] = data.projects;
  const [a, b] = p.apps;
  const packageName = "the-kit";
  const first = { name: packageName, scope: "runtime", version: "1.2.3", resolution: "locked" };
  const manifest = {
    path: "package.json",
    appIds: [a.id, b.id],
    lockfile: "pnpm-lock.yaml",
    ecosystem: "npm",
    dependencies: [first],
  };
  const peer = {
    ...manifest,
    path: "packages/ui/package.json",
    appIds: [b.id],
    dependencies: [
      { ...first, scope: "peer", resolution: "unknown", version: "", constraint: "^1" },
      { ...first, alias: "local-kit", resolution: "workspace", version: "" },
    ],
  };
  const scan = { revision: "a".repeat(40), coverage: "source", summary: "Reviewed dependencies." };
  const input = {
    projectId: p.id,
    repository: { fullName: "example/pines", defaultBranch: "main", visibility: "public" },
    scan,
  };
  const { version } = await call("list_repositories", { compact: true });
  const stored = await call("record_scan", { ...input, version, manifests: [manifest, peer] });
  const short = await call("list_repositories", { compact: true });
  assert.deepEqual(short.repositories[0].latest, {
    revision: scan.revision,
    coverage: "source",
    checkedAt: stored.updatedAt,
  });
  assert.equal(short.repositories[0].projectId, p.id);
  assert.equal(short.repositories[0].lastSourceCheckedAt, stored.updatedAt);
  assert.equal(short.repositories[0].staleManifestCount, 0);
  assert.equal(short.repositories[0].manifestCount, 2);
  assert(!("activity" in short.repositories[0]));
  const next = {
    ...input,
    version: stored.version,
    unchangedPaths: [manifest.path],
    scan: { ...scan, revision: "b".repeat(40), coverage: "partial" },
  };
  for (const edit of [
    { unchangedPaths: ["missing.json"] },
    { unchangedPaths: [manifest.path, manifest.path] },
    { manifests: [manifest] },
    { removedPaths: [manifest.path] },
    { scan: { ...next.scan, coverage: "metadata" } },
  ])
    await call("record_scan", { ...next, ...edit }, true);
  const updated = await call("record_scan", next);
  assert.equal(updated.changed + updated.removed + updated.added, 0);
  const fresh = (await call("list_packages", { stale: false })).packages;
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].revision, next.scan.revision);
  assert.equal(fresh[0].updatedAt, stored.updatedAt);
  assert.deepEqual(fresh[0].appIds, manifest.appIds);
  assert.equal(
    (await call("list_repositories", { compact: true })).repositories[0].staleManifestCount,
    1,
  );
  const second = {
    ...manifest,
    appIds: [q.apps[0].id],
    dependencies: [{ ...first, version: "2.4.0", alias: "new-kit" }],
  };
  const sameName = {
    ...second,
    path: "tools/requirements.txt",
    ecosystem: "PyPI",
    dependencies: [{ ...first, version: "3.0.0", resolution: "declared" }],
    lockfile: undefined,
  };
  await call("record_scan", {
    ...input,
    projectId: q.id,
    version: updated.version,
    repository: { ...input.repository, fullName: "example/more-pines" },
    manifests: [second, sameName],
  });
  const query = { grouped: true, packageName };
  const page = await call("list_packages", { ...query, limit: 1 });
  assert.equal(page.total, 2);
  assert.equal(page.nextOffset, 1);
  const both = [
    ...page.packages,
    ...(await call("list_packages", { ...query, offset: page.nextOffset })).packages,
  ];
  assert.deepEqual(
    both.find((x: { ecosystem: string }) => x.ecosystem === "npm"),
    {
      name: packageName,
      ecosystem: "npm",
      versions: ["1.2.3", "2.4.0"],
      declarationCount: 4,
      projectCount: 2,
      appCount: 3,
      unresolvedCount: 1,
      workspaceCount: 1,
      staleCount: 2,
    },
  );
  const one = await call("list_packages", { ...query, alias: "new-kit", range: ">=2" });
  assert.deepEqual(one.packages, [
    {
      name: packageName,
      ecosystem: "npm",
      versions: ["2.4.0"],
      declarationCount: 1,
      projectCount: 1,
      appCount: 1,
    },
  ]);
  assert.deepEqual(
    (await call("list_packages", { ...query, stale: true })).packages[0].versions,
    [],
  );
  assert.equal(
    (await call("list_packages", { ...query, scope: "peer" })).packages[0].unresolvedCount,
    1,
  );
});

test("PR reviews pin approved apps, preserve decisions and never become stack rules", async (t) => {
  const { connect, owner, issue, store } = fixture();
  const data = structuredClone(sample);
  const [first, second] = data.projects;
  exampleScan(first);
  exampleScan(second);
  second.services = [];
  const repo = second.repositories?.[0];
  assert(repo);
  repo.fullName = "kolek-example/second";
  second.apps[0].source = { repository: repo.fullName, path: "." };
  const [a, b] = reviewTargets(data.projects).map((r) => r.target);
  const source = "https://github.com/example-studio/field-guide/pull/42";
  const [reviewId, again, closed, empty, stale] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  data.prReviews = [reviewId, again, closed, empty, stale].map((id) => ({
    id,
    source,
    targets: id === empty ? [a] : [a, b],
  }));
  await store.create({ ownerId: owner, id: "catalog", data });
  const reader = await connect(await issue("read"));
  const { client, call } = await connect(await issue("write"));
  t.after(() => reader.client.close());
  t.after(() => client.close());
  const get = () => reader.call("get_pr_review", { reviewId });
  const { version, targets } = await get();
  assert.equal(targets.length, 2);
  assert(!JSON.stringify(targets).includes("Preview access"));
  assert.equal((await call("get_pr_review", { reviewId: empty })).targets.length, 1);
  assert.doesNotMatch(JSON.stringify(agentSnapshot(data)), new RegExp(reviewId));
  const prompt = { name: "review_merged_pr", arguments: { reviewId } };
  assert.doesNotMatch(JSON.stringify(await reader.client.getPrompt(prompt)), /submit_pr_review/);
  assert.match(JSON.stringify(await client.getPrompt(prompt)), /submit_pr_review/);
  await assert.rejects(client.getPrompt({ ...prompt, arguments: { reviewId: "invalid" } }));
  const lesson = {
    mergeCommit: "a".repeat(40),
    title: "Make retry accessible",
    behavior: "Retain input after failure.",
    appliesWhen: "A form saves over the network.",
    tests: "tests/retry.ts checks the failed request.",
  };
  const item = {
    appId: a.appId,
    revision: a.revision,
    path: "apps/guide/form.tsx",
    line: 2,
    symbol: "NameForm",
    evidence: "Retry discarded the draft.",
    exceptions: "An in-flight save is already guarded.",
  };
  const other = { ...item, appId: b.appId, path: "src/modal.tsx" };
  const report = { reviewId, source, version, lesson, findings: [item, other] };
  const submit = (args: Record<string, unknown>, error = false) =>
    call("submit_pr_review", { ...report, ...args }, error);
  await reader.call("submit_pr_review", report, true);
  for (const invalid of [
    { source: `${source}1` },
    { source: `${source}?a=b` },
    { version: "stale" },
    { reviewId: empty },
    { lesson: { ...lesson, mergeCommit: "branch" } },
    { lesson: { ...lesson, tests: " " } },
    ...[
      { appId: first.apps[1].id },
      { revision: "e".repeat(40) },
      { path: "apps/guide2/form.tsx" },
      { path: "apps/guide/../secrets" },
      { path: "apps/guide/.env" },
      { line: 0 },
      { evidence: "token=dummy" },
      { code: "raw" },
      { line: 300 },
    ].map((change) => ({ findings: [item, { ...item, ...change }] })),
  ])
    await submit(invalid, true);
  assert.equal((await get()).version, version);
  const result = await submit({});
  assert.equal(result.saved.length, 2);
  const [one, two] = result.saved;
  await call("get_pr_review", { reviewId }, true);
  await submit({ version: result.version }, true);
  const list = await call("list_suggestions", { projectId: first.id });
  const finding = list.suggestions.find((s: { review?: unknown }) => s.review);
  assert.equal(finding.review.symbol, item.symbol);
  assert.equal(finding.review.mergeCommit, lesson.mergeCommit);
  assert.equal((await call("list_apps", { suggestionId: finding.id })).apps[0].key, one.key);
  assert.equal(
    (await call("list_suggestions", { suggestionId: finding.id, projectId: second.id })).total,
    0,
  );
  assert(!JSON.stringify(await call("get_project", { projectId: first.id })).includes(other.path));
  assert.equal(
    (await call("get_project", { projectId: second.id })).project.suggestions.filter(
      (s: { review?: unknown }) => s.review,
    ).length,
    1,
  );
  const refresh = await submit({
    reviewId: again,
    version: result.version,
    findings: [{ ...item, line: 3 }, other],
  });
  assert.deepEqual(refresh.saved, result.saved);
  const ignored = await call("ignore_suggestion", { ...one, version: refresh.version });
  const done = await call("complete_suggestion", {
    ...two,
    version: ignored.version,
    summary: "Updated form",
    verification: "Retry test passed.",
  });
  const hidden = await submit({ reviewId: closed, version: done.version });
  assert.deepEqual(hidden.saved, []);
  const checked = await submit({ reviewId: empty, version: hidden.version, findings: [] });
  assert.deepEqual(checked.saved, []);
  assert.equal((await call("list_apps", { suggestionId: finding.id })).total, 0);
  assert(!JSON.stringify(await call("list_suggestions", {})).includes(item.symbol));
  const saved = await store.read(owner, "catalog");
  assert(saved);
  const final = catalog.parse(saved.data);
  assert.equal(final.rules, undefined);
  assert.equal(final.projects[0].prFindings?.[0].review.line, 3);
  assert(!JSON.stringify(agentSnapshot(final)).includes(item.symbol));
  final.projects[0].apps[0].lifecycle = "archived";
  const modified = await store.replace({ ...saved, data: final }, saved._etag);
  assert.match(await call("get_pr_review", { reviewId: stale }, true), /409/);
  assert.match(await submit({ reviewId: stale, version: modified._etag }, true), /409/);
});
