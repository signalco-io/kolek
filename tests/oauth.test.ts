import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  exchangeAuthorization,
  startAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { authenticate, manage } from "../server/agents.ts";
import { cloud } from "../server/cloud.ts";
import { mcp } from "../server/mcp.ts";
import { token } from "../server/oauth.ts";
import { digest, random } from "../server/store.ts";
import { parseAuthorization } from "../src/lib/oauth.ts";
import { memory } from "./memory.ts";

const origin = "https://example.test";
const workspace = digest("test-workspace");
const redirect = "http://127.0.0.1:49152/callback";
const resource = `${origin}/api/mcp/`;
const verifier = `${random()}.~`;
const request = {
  response_type: "code",
  client_id: "kolek-local",
  redirect_uri: redirect,
  scope: "read",
  state: random(),
  resource,
  code_challenge_method: "S256",
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
};
async function fixture() {
  const state = memory();
  const cookie = random();
  const sessionId = digest(`tab/${digest(cookie)}`);
  await state.store.create({
    ownerId: digest(cookie),
    id: "session",
    workspace,
    expires: Date.now() + 60_000,
  });
  const action = (data: object, session?: string, secret = cookie, site = origin) =>
    cloud(
      new Request(`${origin}/api/cloud/`, {
        method: "POST",
        headers: {
          origin: site,
          "content-type": "application/json",
          cookie: `__Host-kolek=${secret}`,
          ...(session ? { "x-kolek-session": session } : {}),
        },
        body: JSON.stringify(data),
      }),
      origin,
      () => state.store,
      undefined,
    );
  const approve = async (scope = "read"): Promise<string> => {
    const response = await action({ op: "authorize", request: { ...request, scope } }, sessionId);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(Object.keys(result), ["code"]);
    assert.match(result.code, /^[\w-]{43}$/);
    return result.code;
  };
  const submit = (body: string, init: RequestInit = {}, site: string | undefined = origin) =>
    token(
      new Request(`${origin}/api/token/`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
        body,
        ...init,
      }),
      site,
      () => state.store,
    );
  const form = (code: string, changes: Record<string, string> = {}) =>
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: request.client_id,
      redirect_uri: redirect,
      code,
      resource,
      code_verifier: verifier,
      ...changes,
    }).toString();
  return { ...state, sessionId, action, approve, submit, form };
}

test("authorization accepts only unambiguous PKCE requests for the registered loopback URI", () => {
  const parse = (changes: Record<string, string>) =>
    parseAuthorization(new URLSearchParams({ ...request, ...changes }), origin);
  assert.deepEqual(parse({}), request);
  assert(parse({ scope: "write" }));
  for (const port of [1024, 65535])
    assert(parse({ redirect_uri: `http://127.0.0.1:${port}/callback` }));
  for (const redirect_uri of [
    "http://localhost:49152/callback",
    "https://127.0.0.1:49152/callback",
    "http://127.0.0.1:1023/callback",
    "http://127.0.0.1:65536/callback",
    "http://127.1:49152/callback",
    "http://127.0.0.1:49152@other.test/callback",
    `${redirect}?next=elsewhere`,
    `${redirect}#fragment`,
    `${redirect}/`,
  ])
    assert.equal(parse({ redirect_uri }), null);
  for (const [field, value] of Object.entries({
    client_id: "unregistered",
    code_challenge_method: "plain",
    code_challenge: "short",
    state: "",
    response_type: "token",
    scope: "read write",
    resource: origin,
    other: "extra",
  }))
    assert.equal(parse({ [field]: value }), null);
  for (const key of Object.keys(request)) {
    const params = new URLSearchParams(request);
    params.append(key, "duplicate");
    assert.equal(parseAuthorization(params, origin), null);
    params.delete(key);
    assert.equal(parseAuthorization(params, origin), null);
  }
});

test("consent requires a valid same-origin session and the reviewed tab's binding", async () => {
  const { action, sessionId, store, docs } = await fixture();
  const session = { op: "authorization_session" };
  const approve = { op: "authorize", request };
  assert.deepEqual(await (await action(session)).json(), { sessionId, workspaceName: null });
  await store.create({
    ownerId: workspace,
    id: "catalog",
    data: { workspaceName: "Example", projects: [] },
  });
  assert.deepEqual(await (await action(session)).json(), { sessionId, workspaceName: "Example" });
  assert.equal((await action(session, undefined, "")).status, 401);
  assert.equal((await action(approve)).status, 401);
  assert.equal((await action(approve, random())).status, 401);
  assert.equal((await action(approve, sessionId, random())).status, 401);
  assert.equal((await action(approve, sessionId, undefined, "https://other.test")).status, 403);
  for (const [key, value] of Object.entries({
    resource: origin,
    redirect_uri: origin,
    code_challenge_method: "plain",
    scope: "admin",
    state: "",
    client_id: "other",
    code_verifier: verifier,
  })) {
    const response = await action(
      { op: "authorize", request: { ...request, [key]: value } },
      sessionId,
    );
    assert.equal(response.status, 400);
  }
  assert.equal(docs.size, 2);
});

test("one-time exchange binds the client, callback, resource and verifier without persisting secrets", async () => {
  const { approve, submit, form, docs } = await fixture();
  const code = await approve();
  const records = JSON.stringify([...docs.values()]);
  for (const secret of [code, verifier, request.state]) assert(!records.includes(secret));
  for (const [field, value, reason] of [
    ["client_id", "different", "invalid_client"],
    ["grant_type", "refresh_token", "unsupported_grant_type"],
    ["code_verifier", random(), "invalid_grant"],
    ["code_verifier", "short", "invalid_request"],
    ["redirect_uri", "http://127.0.0.1:49153/callback", "invalid_grant"],
    ["resource", origin, "invalid_target"],
    ["scope", "write", "invalid_request"],
    ["client_secret", random(), "invalid_request"],
    ["code", random(), "invalid_grant"],
  ]) {
    const response = await submit(form(code, { [field]: value }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: reason });
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const body = form(code);
  assert.equal((await submit(`${body}&code=other`)).status, 400);
  assert.equal(
    (
      await submit(body, {
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://other.test",
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (await submit(body, { headers: { "content-type": "application/json" } })).status,
    400,
  );
  assert.equal((await submit(body, {}, "https://other.test")).status, 400);
  assert.equal((await submit(body, {}, "")).status, 503);
  assert.equal((await submit(body, { method: "GET", body: undefined })).status, 405);
  const responses = await Promise.all([submit(body), submit(body)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
  assert.deepEqual(await responses.find((r) => !r.ok)?.json(), { error: "invalid_grant" });
  assert.deepEqual(await (await submit(body)).json(), { error: "invalid_grant" });
});

test("expired codes fail before background TTL cleanup", async () => {
  const { approve, submit, form, docs } = await fixture();
  const code = await approve();
  const grant = [...docs.values()].find((record) => record.id === "oauth-code");
  assert(grant);
  assert.equal(grant.ttl, 120);
  grant.expires = Date.now() - 1;
  assert.deepEqual(await (await submit(form(code))).json(), { error: "invalid_grant" });
});

test("a failed agent write never leaves a redeemable grant", async () => {
  const { approve, submit, form, store } = await fixture();
  const code = await approve();
  const create = store.create;
  store.create = async () => {
    throw new Error("offline");
  };
  const response = await submit(form(code));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "temporarily_unavailable" });
  store.create = create;
  assert.deepEqual(await (await submit(form(code))).json(), { error: "invalid_grant" });
  assert.equal(await store.read(workspace, "agents"), undefined);
});

test("the MCP SDK exchanges PKCE for read-only access to the matching HTTP resource", async (t) => {
  const { action, sessionId, store } = await fixture();
  const options = {
    resource,
    clientInformation: { client_id: "kolek-local" },
    metadata: {
      issuer: origin,
      authorization_endpoint: `${origin}/authorize/`,
      token_endpoint: `${origin}/api/token/`,
      response_types_supported: ["code"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
    },
  };
  const { authorizationUrl, codeVerifier } = await startAuthorization(origin, {
    ...options,
    redirectUrl: redirect,
    scope: "read",
    state: random(),
  });
  const request = parseAuthorization(authorizationUrl.searchParams, origin);
  assert(request);
  const consent = await action({ op: "authorize", request }, sessionId);
  assert.equal(consent.status, 200);
  const bearer = await exchangeAuthorization(origin, {
    ...options,
    authorizationCode: (await consent.json()).code,
    codeVerifier,
    redirectUri: redirect,
    fetchFn: async (url, init) => token(new Request(url, init), origin, () => store),
  });
  const client = new Client({ name: "test-agent", version: "1.0" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: { headers: { Authorization: `Bearer ${bearer.access_token}` } },
      fetch: async (url, init) => mcp(new Request(url, init), origin, () => store),
    }),
  );
  const { tools } = await client.listTools();
  assert(tools.some((tool) => tool.name === "list_projects"));
  assert(tools.every((tool) => tool.annotations?.readOnlyHint === true));
});

test("bearers retain their consented scope, expire after one hour and can be revoked", async () => {
  for (const scope of ["read", "write"]) {
    const { approve, submit, form, store, docs } = await fixture();
    const before = Date.now();
    const response = await submit(form(await approve(scope)));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const result = await response.json();
    const access = result.access_token;
    assert.deepEqual(result, {
      access_token: access,
      token_type: "Bearer",
      expires_in: 3600,
      scope,
    });
    assert(!JSON.stringify([...docs.values()]).includes(access));
    await assert.rejects(authenticate(store, access));
    await assert.rejects(authenticate(store, access, undefined, "https://other.test/api/mcp/"));
    await assert.rejects(authenticate(store, access, undefined, `${origin}/another/`));
    assert.deepEqual(await authenticate(store, access, undefined, resource), {
      owner: workspace,
      write: scope === "write",
    });
    const { agents } = await manage(store, workspace, { op: "agents" });
    assert.equal(agents.length, 1);
    assert(agents[0].expires >= before + 3_600_000 && agents[0].expires <= Date.now() + 3_600_000);
    await manage(store, workspace, { op: "revoke_agent", id: agents[0].id });
    await assert.rejects(authenticate(store, access, undefined, resource));
  }
});
