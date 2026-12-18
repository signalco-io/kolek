import assert from "node:assert/strict";
import { test } from "node:test";
import { cloud } from "../server/cloud.ts";
import { digest, random } from "../server/store.ts";
import { inventoryVersion } from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

const origin = "https://example.test";
function fixture() {
  const state = memory();
  const request = (
    body: unknown,
    token = "",
    site = origin,
    register = "enabled",
    sessionId = "",
  ) =>
    cloud(
      new Request(`${origin}/api/cloud/`, {
        method: "POST",
        headers: {
          origin: site,
          "x-kolek-session": sessionId,
          "content-type": "application/json",
          cookie: `__Host-kolek=${token}`,
        },
        body: JSON.stringify(body),
      }),
      origin,
      () => state.store,
      register,
    );
  const session = async (owner: string, expires = Date.now() + 10000) => {
    const token = random();
    await state.store.create({ id: "session", ownerId: digest(token), workspace: owner, expires });
    return token;
  };
  return { ...state, request, session };
}
test("wrong origin, expired sessions, disabled registration and missing auth fail closed", async () => {
  const { request, session, docs } = fixture();
  assert.equal((await request({ op: "begin", mode: "register" }, "", origin, "")).status, 403);
  assert.equal(
    (await request({ op: "begin", mode: "login" }, "", "https://other.example")).status,
    403,
  );
  assert.equal(docs.size, 0);
  assert.equal((await request({ op: "read" })).status, 401);
  const expired = await session("owner", Date.now() - 1);
  assert.equal((await request({ op: "read" }, expired)).status, 401);
  assert.equal(
    (
      await request(
        { op: "write", inventory: inventoryVersion, data: sample, version: null },
        expired,
      )
    ).status,
    401,
  );
});
test("credentials and oversized data cannot reach the catalog", async () => {
  const { request, session, docs } = fixture();
  const token = await session("first");
  const data = structuredClone(sample);
  data.projects[0].entries[0].body = "password: dummy";
  assert.equal(
    (await request({ op: "write", inventory: inventoryVersion, version: null, data }, token))
      .status,
    400,
  );
  assert.equal(
    (
      await request(
        {
          op: "write",
          inventory: inventoryVersion,
          version: null,
          data: "x".repeat(4 * 1024 * 1024),
        },
        token,
      )
    ).status,
    413,
  );
  assert.equal(docs.size, 1);
});
test("cloud copies and Blob backups use the signed-in owner, with conditional writes and revocable sessions", async () => {
  const { request, session, blobs } = fixture();
  const first = await session("first");
  const other = await session("second");
  const data = { ...structuredClone(sample), workspaceName: "Cloudberry" };
  data.projects[0].groups = ["Demos"];
  const create = { op: "write", inventory: inventoryVersion, version: null, data };
  assert.equal((await request({ ...create, inventory: undefined }, first)).status, 409);
  const written = await request(create, first);
  assert.equal(written.status, 200);
  const { version } = await written.json();
  // Even a refreshed tab with the newest ETag may strip categories or project groups.
  assert.equal(
    (await request({ ...create, inventory: 5, data: sample, version }, first)).status,
    409,
  );
  assert.equal(
    (await request({ ...create, inventory: 4, data: sample, version }, first)).status,
    409,
  );
  assert.equal(
    (await request({ ...create, inventory: 3, data: sample, version }, first)).status,
    409,
  );
  assert.equal((await request(create, first)).status, 409);
  const backup = { op: "backup", version };
  assert.equal((await request(backup, first)).status, 200);
  assert.equal((await request({ ...create, version }, first)).status, 200);
  assert.equal((await request({ ...create, version }, first)).status, 409);
  assert.equal((await request(backup, first)).status, 409);
  assert.deepEqual(blobs.get("first"), data);
  assert.equal((await (await request({ op: "read", ownerId: "first" }, other)).json()).data, null);
  assert.equal((await request({ op: "restore", ownerId: "first" }, other)).status, 404);
  assert.deepEqual((await (await request({ op: "restore" }, first)).json()).data, data);
  await request({ op: "logout" }, first);
  assert.equal((await request({ op: "read" }, first)).status, 401);
});
test("only an opted-in owner's successful cloud save schedules a check and reports stay out of backups", async (t) => {
  const { request, store, session, blobs } = fixture();
  const token = await session("first");
  const other = await session("second");
  const data = structuredClone(sample);
  exampleScan(data.projects[0]);
  data.securitySources = { osv: true, kev: false };
  const tasks: Promise<unknown>[] = [];
  store.defer = (task) => tasks.push(task);
  const ref = { id: "OSV-EXAMPLE-001", modified: "2026-03-01T00:00:00Z" };
  const send = t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(url.endsWith("/querybatch") ? { results: [{ vulns: [ref] }] } : ref),
  );
  const write = { op: "write", version: null, inventory: inventoryVersion, data };
  assert.equal((await request({ ...write, inventory: 6 }, token)).status, 409);
  assert.equal(tasks.length, 0);
  const saved = await (await request(write, token)).json();
  assert(saved.security.pending);
  assert.equal(await tasks[0], "checked");
  assert.equal((await request(write, token)).status, 409);
  const latest = await (await request({ op: "read" }, token)).json();
  assert.equal(latest.version, saved.version);
  assert.equal(latest.security.findings[0].advisory, ref.id);
  assert.deepEqual(latest.data, data);
  assert.equal(
    (await (await request({ op: "read", ownerId: "first" }, other)).json()).security,
    undefined,
  );
  assert.equal((await request({ op: "backup", version: latest.version }, token)).status, 200);
  assert.deepEqual(blobs.get("first"), data);
  assert.equal(send.mock.callCount(), 2);
  assert.equal(tasks.length, 1);
});

test("a failed assertion consumes its challenge", async () => {
  const { request, docs } = fixture();
  const result = await request({ op: "begin", mode: "login" });
  const setCookie = result.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /Secure; HttpOnly; SameSite=Strict/);
  const token = setCookie.split(";")[0].split("=")[1];
  assert.equal(docs.size, 1);
  assert.equal((await request({ op: "finish", response: { id: "fake" } }, token)).status, 401);
  assert.equal(docs.size, 0);
});
test("public registration requires explicit opt-in and rechecks the policy at completion", async () => {
  const { request, docs } = fixture();
  const invite = random();
  const entry = `${Date.now() + 60000}.${digest(invite)}`;
  const begin = { op: "begin", mode: "register" };
  for (const [policy, expected] of [
    ["", "closed"],
    [entry, "invite"],
    [`${entry},enabled`, "invite"],
    ["enabled", "open"],
    [`enabled,${entry}`, "open"],
  ]) {
    const read = await request({ op: "read" }, "", origin, policy);
    assert.equal(read.status, 401);
    assert.equal((await read.json()).registration, expected);
    const started = await request(begin, "", origin, policy);
    assert.equal(started.status, expected === "open" ? 200 : 403);
    if (expected !== "open") continue;
    const token = started.headers.get("set-cookie")?.split(";")[0].split("=")[1];
    const finish = { op: "finish", response: { id: "fake" } };
    assert.equal((await request(finish, token, origin, entry)).status, 403);
  }
  assert.equal(docs.size, 0);
  const mixed = `enabled,${entry}`;
  assert.equal((await request({ ...begin, invite: "wrong" }, "", origin, mixed)).status, 403);
  const started = await request({ ...begin, invite }, "", origin, mixed);
  assert.equal(started.status, 200);
  assert.equal([...docs.values()][0].inviteHash, digest(invite));
  const token = started.headers.get("set-cookie")?.split(";")[0].split("=")[1];
  const finish = { op: "finish", response: { id: "fake" } };
  assert.equal((await request(finish, token, origin, "enabled")).status, 403);
  assert.equal(docs.size, 0);
});

test("invite-only enrollment checks expiry and revocation without storing the code", async () => {
  const { request, docs } = fixture();
  const invite = random();
  const registration = { op: "begin", mode: "register", invite };
  const entry = (ms: number) => `${Date.now() + ms}.${digest(invite)}`;
  const policy = `${entry(-5000)},${entry(60000)}`;
  for (const configured of ["invalid", entry(-1000), `${Date.now() + 10000}.${digest("wrong")}`]) {
    assert.equal((await request(registration, "", origin, configured)).status, 403);
  }
  assert.equal(
    (await request({ ...registration, invite: undefined }, "", origin, policy)).status,
    403,
  );
  assert.equal(docs.size, 0);
  const started = await request(registration, "", origin, policy);
  assert.equal(started.status, 200);
  assert.equal(JSON.stringify([...docs.values()]).includes(invite), false);
  const token = started.headers.get("set-cookie")?.split(";")[0].split("=")[1];
  assert.equal(
    (await request({ op: "finish", response: { id: "fake" } }, token, origin, "")).status,
    403,
  );
  assert.equal(docs.size, 0);
});

test("an editor open in another tab cannot write after switching accounts", async () => {
  const { session, request } = fixture();
  const { registration } = await (await request({ op: "read" }, "", origin, "invite-only")).json();
  assert.equal(registration, "invite");
  const a = await session("first");
  const b = await session("second");
  const { sessionId } = await (await request({ op: "read" }, a)).json();
  assert(sessionId && sessionId !== a);
  const write = { op: "write", inventory: inventoryVersion, version: null, data: sample };
  assert.equal((await request(write, b, origin, "enabled", sessionId)).status, 401);
  assert.equal((await request({ ...write, version: "*" }, b)).status, 400);
  assert.equal((await (await request({ op: "read" }, b)).json()).data, null);
});

test("Cosmos preserves both plain and compressed catalogs with conditional writes and size bounds", async () => {
  const { azureStore, maxCatalogBytes } = await import("../server/store.ts");
  let saved: Record<string, unknown> = {};
  let etag = 0;
  function commit(d: Record<string, unknown>) {
    saved = JSON.parse(JSON.stringify({ ...d, _etag: String(++etag) }));
    return { resource: saved };
  }
  const records = {
    items: { create: commit },
    item: () => ({
      read: () => ({ resource: saved }),
      replace: (d: Record<string, unknown>, opts: { accessCondition: { condition: string } }) => {
        if (opts.accessCondition.condition !== saved._etag) throw { code: 412 };
        return commit(d);
      },
    }),
  };
  const store = azureStore(records as never, {} as never);
  const base = { ownerId: "test", id: "catalog", data: sample };
  const written = await store.create(base);
  assert.equal(saved.encoding, undefined);
  assert.deepEqual((await store.read("test", "catalog"))?.data, sample);
  const large = structuredClone(sample);
  for (let i = 0; i < 500; i++)
    large.projects[0].entries.push({
      id: `x${i}`,
      category: "Note",
      appId: null,
      updatedAt: new Date().toISOString(),
      title: "Entry",
      body: "s".repeat(3500),
    });
  const updated = await store.replace({ ...base, data: large }, written._etag);
  assert.equal(saved.encoding, "gzip-base64");
  assert.equal(saved.data, undefined);
  assert.equal(saved.ownerId, "test");
  assert.deepEqual(updated.data, large);
  assert.deepEqual((await store.read("test", "catalog"))?.data, large);
  await assert.rejects(store.replace(base, written._etag), { status: 409 });
  await assert.rejects(
    store.replace({ ...base, data: "x".repeat(maxCatalogBytes) }, updated._etag),
    { status: 413 },
  );
  assert.deepEqual((await store.read("test", "catalog"))?.data, large);
  saved.payload = "invalid";
  await assert.rejects(store.read("test", "catalog"));
  await store.replace(base, updated._etag);
  assert.deepEqual(saved.data, sample);
});
