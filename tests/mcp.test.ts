import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { agentSnapshot, suggestions } from "../src/lib/catalog.ts";
import { sample } from "../src/lib/sample.ts";

test("stdio exposes ten read-only tools and re-reads only the selected snapshot", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "kolek-"));
  const file = join(dir, "context.json");
  const data = structuredClone(sample);
  const client = new Client({ name: "test", version: "0.1.0" });
  t.after(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  });
  const update = () => writeFile(file, JSON.stringify(agentSnapshot(data)));
  await update();
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ["scripts/mcp.ts", file] }),
  );
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "get_app",
    "get_project",
    "list_apps",
    "list_knowledge",
    "list_packages",
    "list_projects",
    "list_repositories",
    "list_services",
    "list_suggestions",
    "list_technologies",
  ]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint));
  const list = await client.callTool({ name: "list_projects", arguments: {} });
  assert.match(JSON.stringify(list.content), /Canopy/);
  const read = () => client.callTool({ name: "get_project", arguments: { id: "forest" } });
  const byProjectId = await client.callTool({
    name: "get_project",
    arguments: { projectId: "forest" },
  });
  assert.deepEqual(byProjectId.content, (await read()).content);
  const conflict = await client.callTool({
    name: "get_project",
    arguments: { id: "forest", projectId: "another" },
  });
  assert.equal(conflict.isError, true);
  const first = suggestions(data.projects[0])[0];
  assert.ok(JSON.stringify((await read()).content).includes(first.title));
  data.projects[0].ignored.push(first.key);
  await update();
  assert.ok(!JSON.stringify((await read()).content).includes(first.title));
  const app = await client.callTool({
    name: "get_app",
    arguments: { projectId: "forest", appId: "forest-app-0" },
  });
  assert.match(JSON.stringify(app.content), /Garden/);
  assert.doesNotMatch(JSON.stringify(app.content), /Field guide|Preview access|Cache Components/);
  const missing = await client.callTool({ name: "get_project", arguments: { id: "missing" } });
  assert.equal(missing.isError, true);
  await writeFile(file, "invalid");
  assert.equal((await read()).isError, true);
});
