import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { authenticate, manage } from "../server/agents.ts";
import { mcp } from "../server/mcp.ts";
import { digest, random } from "../server/store.ts";
import { suggestions } from "../src/lib/catalog.ts";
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
    const call = async (name: string, args: Record<string, unknown>, error = false) => {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(Boolean(result.isError), error, name);
      const item = (result.content as { text: string }[])[0];
      return error ? item.text : JSON.parse(item.text);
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
    "get_project",
    "list_projects",
  ]);
  await call("create_project", { name: "Not allowed", version: "empty", description: "" }, true);
  assert.equal(await store.read(owner, "catalog"), undefined);
  assert.equal(JSON.stringify([...docs.values()]).includes(token), false);
  const { agents } = await manage(store, owner, { op: "agents" });
  assert(!JSON.stringify(agents).includes(digest(token)));
  await manage(store, owner, { op: "revoke_agent", id: agents[0].id });
  await assert.rejects(authenticate(store, token));
  await assert.rejects(client.listTools());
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
  assert.equal((await client.listTools()).tools.length, 8);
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
