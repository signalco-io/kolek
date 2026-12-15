import { randomBytes } from "node:crypto";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import { type Document, digest, Problem, random, type Store } from "./store.ts";

export const response = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,2048}$/) }).passthrough();
const name = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const token = z.string().regex(/^[\w-]{43}$/);
const code = z
  .string()
  .max(24)
  .transform((s) => s.toUpperCase().replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^[A-F0-9]{12}$/));
const identify = z.strictObject({ kind: z.literal("identify") });
const add = z.strictObject({ kind: z.literal("add"), name });
const remove = z.strictObject({ kind: z.literal("remove"), id: token });
const storedChange = z.discriminatedUnion("kind", [
  identify,
  add,
  remove,
  z.strictObject({ kind: z.literal("link"), link: z.string(), name }),
]);
const change = z.discriminatedUnion("kind", [
  identify,
  add,
  z.strictObject({ kind: z.literal("link"), name, code }),
  remove,
]);
export const management = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("passkeys") }),
  z.strictObject({ op: z.literal("rename_passkey"), id: token, name }),
  z.strictObject({ op: z.literal("begin_change"), change }),
  z.strictObject({ op: z.literal("verify_change"), ticket: token, response }),
  z.strictObject({ op: z.literal("finish_add"), ticket: token, response }),
]);
export const pairing = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("request_link") }),
  z.strictObject({ op: z.literal("begin_link"), code, secret: token }),
  z.strictObject({ op: z.literal("finish_link"), code, secret: token, response }),
]);

const entry = z.object({ id: token, key: z.string(), name });
type Entry = z.infer<typeof entry>;
const invalid = () => new Problem(403, "Use an active passkey for this workspace and try again.");
const expired = () => new Problem(403, "This request is invalid or expired. Start again.");
const linkId = (value: string) => digest(`device/${value}`);
const maxKeys = 20;
const checkCapacity = (entries: Entry[], label: string) => {
  if (entries.length >= maxKeys) throw new Problem(400, "Remove a passkey before adding another.");
  if (entries.some((e) => e.name.toLowerCase() === label.toLowerCase()))
    throw new Problem(400, "Choose a different passkey name.");
};

export function registrationOptions(rpID: string, label?: string) {
  return generateRegistrationOptions({
    rpName: "Kolek",
    rpID,
    userName: `${label ?? "Workspace"} ${random().slice(0, 8)}`,
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
}

function expected(origin: string, challenge: string) {
  return {
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    expectedChallenge: challenge,
    requireUserVerification: true,
  };
}

export async function registerCredential(
  origin: string,
  challenge: string,
  input: z.infer<typeof response>,
) {
  const result = await verifyRegistrationResponse({
    ...expected(origin, challenge),
    response: input as unknown as RegistrationResponseJSON,
  }).catch(() => null);
  if (!result?.verified || result.registrationInfo.credential.id !== input.id) throw invalid();
  const { credential } = result.registrationInfo;
  return {
    id: "key",
    ownerId: digest(input.id),
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
  };
}

// A workspace's conditional membership document is authoritative once created.
// Legacy primary credentials predate this document. Linked keys always require membership.
export async function membership(store: Store, workspace: string, key: unknown, linked = false) {
  const doc = await store.read(workspace, "passkeys");
  if (!doc) {
    if (linked) throw invalid();
    return;
  }
  const entries = z.array(entry).min(1).parse(doc.entries);
  if (key === undefined ? doc.revoked : !entries.some((e) => e.key === key)) throw invalid();
  return { doc, entries };
}

export async function authenticateCredential(
  store: Store,
  origin: string,
  challenge: string,
  input: z.infer<typeof response>,
  account?: string,
) {
  const key = digest(input.id);
  const auth = await store.read(key, "key");
  if (!auth || typeof auth.publicKey !== "string" || typeof auth.counter !== "number")
    throw invalid();
  const workspace = typeof auth.workspace === "string" ? auth.workspace : key;
  if (account && account !== workspace) throw invalid();
  await membership(store, workspace, key, auth.linked === true);
  const result = await verifyAuthenticationResponse({
    ...expected(origin, challenge),
    response: input as unknown as AuthenticationResponseJSON,
    credential: {
      id: input.id,
      publicKey: new Uint8Array(Buffer.from(auth.publicKey, "base64url")),
      counter: auth.counter,
    },
  }).catch(() => null);
  if (!result?.verified) throw invalid();
  await store.replace(
    {
      id: "key",
      ownerId: key,
      workspace,
      publicKey: auth.publicKey,
      counter: result.authenticationInfo.newCounter,
      linked: auth.linked === true,
    },
    auth._etag,
  );
  return workspace;
}

async function registry(store: Store, workspace: string, key: string) {
  const current = await membership(store, workspace, key);
  if (current) return current;
  const entries = [{ key, id: random(), name: "Original passkey" }];
  const doc = await store.create({ id: "passkeys", ownerId: workspace, entries });
  return { doc, entries };
}
function summary(entries: Entry[], key: string) {
  return { passkeys: entries.map((e) => ({ id: e.id, name: e.name, current: e.key === key })) };
}
function save(store: Store, doc: Document, entries: Entry[], revoked = false) {
  return store.replace(
    { id: "passkeys", ownerId: doc.ownerId, entries, revoked: revoked || doc.revoked === true },
    doc._etag,
  );
}

const grant = z.object({
  workspace: z.string(),
  session: z.string(),
  issuer: z.string(),
  verifiedKey: z.string(),
  name,
});
type Grant = z.infer<typeof grant>;
async function checkGrant(store: Store, data: Grant) {
  const session = await store.read(data.session, "session");
  if (
    !session ||
    session.workspace !== data.workspace ||
    session.credential !== data.issuer ||
    !(Number(session.expires) > Date.now())
  )
    throw expired();
  const active = await membership(store, data.workspace, data.issuer, true);
  if (!active?.entries.some((entry) => entry.key === data.verifiedKey)) throw expired();
  checkCapacity(active.entries, data.name);
  return active;
}

async function attach(
  store: Store,
  origin: string,
  doc: Document,
  input: z.infer<typeof response>,
) {
  if (typeof doc.challenge !== "string" || !(Number(doc.expires) > Date.now())) throw expired();
  const data = grant.parse(doc.grant);
  await store.remove(doc);
  const credential = await registerCredential(origin, doc.challenge, input);
  const active = await checkGrant(store, data);
  const entries = [...active.entries, { key: credential.ownerId, id: random(), name: data.name }];
  // Reserve the globally unique credential first. A failed membership write leaves it inert.
  await store.create({ ...credential, workspace: data.workspace, linked: true });
  await save(store, active.doc, entries);
  return { workspace: data.workspace, key: credential.ownerId, ...summary(entries, data.issuer) };
}

async function pendingLink(store: Store, id: string) {
  const link = await store.read(id, "device-link");
  if (!link || !(Number(link.expires) > Date.now())) throw expired();
  return link;
}

export async function pair(store: Store, origin: string, cmd: z.infer<typeof pairing>) {
  if (cmd.op === "request_link") {
    const code = randomBytes(6).toString("hex").toUpperCase();
    const secret = random();
    const expires = Date.now() + 300000;
    await store.create({
      id: "device-link",
      ownerId: linkId(code),
      proof: digest(secret),
      ttl: 300,
      expires,
    });
    return { code, secret, expires };
  }
  const link = await pendingLink(store, linkId(cmd.code));
  if (link.proof !== digest(cmd.secret)) throw expired();
  if (!link.grant) throw new Problem(403, "Approve this code on your signed-in device first.");
  if (cmd.op === "finish_link") {
    if (!(Number(link.challengeExpires) > Date.now())) throw expired();
    return attach(store, origin, link, cmd.response);
  }
  const data = grant.parse(link.grant);
  await checkGrant(store, data);
  const options = await registrationOptions(new URL(origin).hostname, data.name);
  await store.replace(
    {
      id: link.id,
      ownerId: link.ownerId,
      proof: link.proof,
      grant: data,
      challenge: options.challenge,
      expires: link.expires,
      challengeExpires: Date.now() + 180000,
      ttl: Math.max(1, Math.ceil((Number(link.expires) - Date.now()) / 1000)),
    },
    link._etag,
  );
  return { options };
}

export async function managePasskeys(
  store: Store,
  origin: string,
  session: Document,
  cmd: z.infer<typeof management>,
) {
  const workspace = String(session.workspace);
  const key = typeof session.credential === "string" ? session.credential : undefined;
  const rpID = new URL(origin).hostname;
  if (cmd.op === "begin_change") {
    if (!key !== (cmd.change.kind === "identify")) throw invalid();
    const ticket = random();
    const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
    const action = cmd.change;
    if (action.kind === "link") {
      const link = await pendingLink(store, linkId(action.code));
      if (link.grant) throw expired();
    }
    await store.create({
      id: "verify-change",
      ownerId: digest(ticket),
      session: session.ownerId,
      challenge: options.challenge,
      action:
        action.kind === "link"
          ? { kind: "link", name: action.name, link: linkId(action.code) }
          : action,
      expires: Date.now() + 180000,
      ttl: 180,
    });
    return { ticket, options };
  }
  if (cmd.op === "verify_change") {
    const proof = await store.read(digest(cmd.ticket), "verify-change");
    if (
      !proof ||
      proof.session !== session.ownerId ||
      !(Number(proof.expires) > Date.now()) ||
      typeof proof.challenge !== "string"
    )
      throw expired();
    await store.remove(proof);
    const verifiedKey = digest(cmd.response.id);
    await authenticateCredential(store, origin, proof.challenge, cmd.response, workspace);
    const action = storedChange.parse(proof.action);
    if (action.kind === "identify" && !key) {
      await store.replace(
        {
          id: "session",
          ownerId: session.ownerId,
          workspace,
          credential: verifiedKey,
          expires: session.expires,
          ttl: Math.max(1, Math.ceil((Number(session.expires) - Date.now()) / 1000)),
        },
        session._etag,
      );
      return summary((await registry(store, workspace, verifiedKey)).entries, verifiedKey);
    }
    if (!key || action.kind === "identify") throw invalid();
    const { entries, doc } = await registry(store, workspace, key);
    if (action.kind === "remove") {
      const target = entries.find((e) => e.id === action.id);
      if (!target || target.key === key || target.key === verifiedKey || entries.length < 2)
        throw invalid();
      const next = entries.filter((e) => e.id !== action.id);
      await save(store, doc, next, true);
      return summary(next, key);
    }
    checkCapacity(entries, action.name);
    const data = {
      workspace,
      session: session.ownerId,
      issuer: key,
      verifiedKey,
      name: action.name,
    };
    if (action.kind === "link") {
      const link = await pendingLink(store, action.link);
      if (link.grant) throw expired();
      await store.replace(
        {
          id: link.id,
          ownerId: link.ownerId,
          proof: link.proof,
          grant: data,
          expires: link.expires,
          ttl: Math.max(1, Math.ceil((Number(link.expires) - Date.now()) / 1000)),
        },
        link._etag,
      );
      return { ok: true };
    }
    const options = await registrationOptions(rpID, data.name);
    const ticket = random();
    await store.create({
      id: "add-passkey",
      ownerId: digest(ticket),
      grant: data,
      challenge: options.challenge,
      expires: Date.now() + 180000,
      ttl: 180,
    });
    return { ticket, options };
  }
  if (!key) {
    if (cmd.op === "passkeys") return { identify: true };
    throw invalid();
  }
  if (cmd.op === "finish_add") {
    const doc = await store.read(digest(cmd.ticket), "add-passkey");
    if (!doc || grant.parse(doc.grant).session !== session.ownerId) throw expired();
    const result = await attach(store, origin, doc, cmd.response);
    return { passkeys: result.passkeys };
  }
  const { entries, doc } = await registry(store, workspace, key);
  if (cmd.op === "rename_passkey") {
    const target = entries.find((e) => e.id === cmd.id);
    if (!target) throw invalid();
    checkCapacity(
      entries.filter((e) => e !== target),
      cmd.name,
    );
    target.name = cmd.name;
    await save(store, doc, entries);
  }
  return summary(entries, key);
}
