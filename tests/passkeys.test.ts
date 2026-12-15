import assert from "node:assert/strict";
import { test } from "node:test";
import { cloud } from "../server/cloud.ts";
import { digest, random } from "../server/store.ts";
import { memory } from "./memory.ts";

const origin = "https://kolek.test";
function fixture() {
  const { store, docs } = memory();
  function send(body: unknown, cookie = "", tab = "") {
    return cloud(
      new Request(`${origin}/api/cloud/`, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: `__Host-kolek=${cookie}`,
          "x-kolek-session": tab,
        },
        body: JSON.stringify(body),
      }),
      origin,
      () => store,
      undefined,
    );
  }
  async function signedIn(workspace: string, credential?: string) {
    const cookie = random();
    const id = digest(cookie);
    const session = await store.create({
      id: "session",
      ownerId: id,
      workspace,
      credential,
      expires: Date.now() + 60000,
    });
    return { cookie, session, request: (body: unknown) => send(body, cookie, digest(`tab/${id}`)) };
  }
  return { store, docs, send, signedIn };
}

test("a pairing code cannot authorize a session, switch accounts or outlive its request", async () => {
  const { send, signedIn, docs, store } = fixture();
  const owner = await signedIn("orchard", "first");
  const link = await send({ op: "request_link" });
  assert.equal(link.status, 200);
  assert.match(link.headers.get("cache-control") ?? "", /no-store/);
  const { code, secret } = await link.json();
  const rows = JSON.stringify([...docs.values()]);
  assert(!rows.includes(code) && !rows.includes(secret));
  const begin = { op: "begin_link", code, secret };
  assert.equal((await send({ ...begin, workspace: "orchard" })).status, 400);
  assert.equal((await send(begin)).status, 403);
  assert.equal((await owner.request({ op: "request_link" })).status, 403);
  const change = { op: "begin_change", change: { kind: "link", name: "Laptop", code } };
  assert.equal((await send(change)).status, 401);
  assert.equal((await send(change, owner.cookie)).status, 401);
  assert.equal((await send(change, owner.cookie, "stale")).status, 401);
  const { ticket } = await (await owner.request(change)).json();
  assert(!JSON.stringify([...docs.values()]).includes(code));
  const verify = { op: "verify_change", ticket, response: { id: "fake" } };
  const stranger = await signedIn("different", "second");
  assert.equal((await stranger.request(verify)).status, 403);
  assert(await store.read(digest(ticket), "verify-change"));
  assert.equal((await owner.request(verify)).status, 403);
  assert.equal(await store.read(digest(ticket), "verify-change"), undefined);
  assert.equal((await owner.request(verify)).status, 403);
  const record = await store.read(digest(`device/${code}`), "device-link");
  assert(record && !record.grant);
  await store.replace({ ...record, expires: Date.now() - 1 }, record._etag);
  assert.equal((await owner.request(change)).status, 403);
  assert.equal((await send(begin)).status, 403);
  assert.equal([...docs.values()].filter((d) => d.id === "key").length, 0);
});

test("approved requests require the original browser proof and a live approving session", async () => {
  const { send, signedIn, store } = fixture();
  const owner = await signedIn("orchard", "first");
  const { passkeys } = await (await owner.request({ op: "passkeys" })).json();
  assert.equal(passkeys.length, 1);
  assert.deepEqual(Object.keys(passkeys[0]).sort(), ["current", "id", "name"]);
  const { code, secret } = await (await send({ op: "request_link" })).json();
  const link = await store.read(digest(`device/${code}`), "device-link");
  assert(link);
  const grant = {
    workspace: "orchard",
    issuer: "first",
    verifiedKey: "first",
    session: owner.session.ownerId,
    name: "Laptop",
  };
  await store.replace({ ...link, grant }, link._etag);
  const begin = { op: "begin_link", code, secret };
  assert.equal((await send({ ...begin, secret: random() })).status, 403);
  assert.equal((await send(begin)).status, 200);
  const finish = { op: "finish_link", code, secret, response: { id: "fake" } };
  assert.equal((await send({ ...finish, secret: random() })).status, 403);
  assert(await store.read(link.ownerId, link.id));
  await owner.request({ op: "logout" });
  assert.equal((await send(begin)).status, 403);
  assert.equal((await send(finish)).status, 403);
  assert.equal(await store.read(link.ownerId, link.id), undefined);
  assert.equal((await send(finish)).status, 403);
});

test("removed keys and unbound legacy sessions cannot act after revocation", async () => {
  const { store, signedIn } = fixture();
  const removed = await signedIn("orchard", "removed");
  const active = await signedIn("orchard", "current");
  const legacy = await signedIn("orchard");
  const id = random();
  await store.create({
    ownerId: "orchard",
    id: "passkeys",
    entries: [{ id, name: "Laptop", key: "current" }],
    revoked: true,
  });
  for (const session of [removed, legacy]) {
    for (const op of ["read", "agents", "restore", "authorization_session", "passkeys"]) {
      assert.equal((await session.request({ op })).status, 401);
    }
  }
  assert.equal((await active.request({ op: "read" })).status, 200);
  assert.equal(
    (await active.request({ op: "rename_passkey", id: random(), name: "Other" })).status,
    403,
  );
  assert.equal((await active.request({ op: "rename_passkey", id, name: "  " })).status, 400);
  const rename = await active.request({ op: "rename_passkey", id, name: "My laptop" });
  assert.deepEqual((await rename.json()).passkeys, [{ id, name: "My laptop", current: true }]);
  assert.equal((await legacy.request({ op: "read" })).status, 401);
});
