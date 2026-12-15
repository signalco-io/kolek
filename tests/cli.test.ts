import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { localAccess, read } from "../scripts/kolek.ts";
import { mcp } from "../server/mcp.ts";
import { authorize, token } from "../server/oauth.ts";
import { digest } from "../server/store.ts";
import { parseAuthorization } from "../src/lib/oauth.ts";
import { memory } from "./memory.ts";

const origin = "https://kolek.test";
const endpoint = new URL("/api/mcp/", origin);

test("CLI checks the callback, exchanges a code and runs only read tools", async (t) => {
  const { store } = memory();
  const workspace = digest("Orchard");
  const ready = Promise.withResolvers<URL>();
  const access = localAccess(origin, ready.resolve, async (input, init) =>
    token(new Request(input, init), origin, () => store),
  );
  const link = await ready.promise;
  const grant = parseAuthorization(link.searchParams, origin);
  assert(grant);
  assert.equal(grant.scope, "read");
  const { code } = await authorize(store, workspace, grant, origin);
  const url = new URL(grant.redirect_uri);
  url.search = new URLSearchParams({ iss: origin, state: "wrong", code }).toString();
  assert.equal((await fetch(url)).status, 400);
  url.searchParams.set("state", grant.state);
  assert.equal((await fetch(url)).status, 200);
  const bearer = await access;
  const client = new Client({ name: "read-test", version: "1" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: `Bearer ${bearer}` } },
      fetch: async (url, init) => mcp(new Request(url, init), origin, () => store),
    }),
  );
  const result = await read(client, "list_projects", { compact: true });
  assert(typeof result === "object" && "total" in result && result.total === 0);
  await assert.rejects(read(client, "create_project", {}), /Unknown read tool/);
  assert.equal(await store.read(workspace, "catalog"), undefined);
});

test("MCP access errors provide safe recovery hints and discovery", async () => {
  const { store } = memory();
  for (const [request, status] of [
    [new Request(endpoint), 405],
    [new Request(endpoint, { method: "POST" }), 401],
    [
      new Request(endpoint, { method: "POST", headers: { Authorization: "Bearer private-value" } }),
      401,
    ],
    [new Request(endpoint, { method: "POST", headers: { Origin: "https://other.invalid" } }), 403],
  ] as const) {
    const response = await mcp(request, origin, () => store);
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    if (status === 401)
      assert.equal(
        response.headers.get("www-authenticate"),
        `Bearer realm="kolek", resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp/", scope="read"`,
      );
    if (status === 405) assert.equal(response.headers.get("allow"), "POST");
    const result = await response.json();
    assert(result.code && result.status === status && result.message && result.resolution);
    assert(!JSON.stringify(result).includes("private-value"));
  }
});
