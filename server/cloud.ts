import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { z } from "zod";
import { catalog, inventoryVersion } from "../src/lib/catalog.ts";
import { authorization } from "../src/lib/oauth.ts";
import { invitations, issue, list, manage, revoke } from "./agents.ts";
import { authorize } from "./oauth.ts";
import {
  authenticateCredential,
  management,
  managePasskeys,
  membership,
  pair,
  pairing,
  registerCredential,
  registrationOptions,
  response,
} from "./passkeys.ts";
import { digest, maxCatalogBytes, Problem, random, type Store } from "./store.ts";

const json = (value: unknown, status = 200, cookie?: string) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const cookieName = "__Host-kolek";
const cookie = (secret: string, seconds: number) =>
  `${cookieName}=${secret}; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Strict; Path=/`;
const ttl = 8 * 3600;
const unauthorized = () => new Problem(401, "Sign in with your workspace passkey.");
const bad = () =>
  new Problem(400, "Invalid request. Check the workspace for credentials or unsupported values.");
const version = z
  .string()
  .min(1)
  .max(128)
  .refine((v) => v !== "*");
const action = z.discriminatedUnion("op", [
  ...management.options,
  ...pairing.options,
  issue,
  list,
  revoke,
  z.strictObject({ op: z.literal("authorization_session") }),
  z.strictObject({ op: z.literal("authorize"), request: authorization }),
  z.object({
    op: z.literal("begin"),
    mode: z.enum(["register", "login"]),
    invite: z.string().max(64).optional(),
  }),
  z.object({
    op: z.literal("finish"),
    response,
  }),
  z.object({ op: z.literal("read") }),
  z.object({ op: z.literal("logout") }),
  z.object({
    op: z.literal("write"),
    inventory: z.number().optional(),
    version: version.nullable(),
    data: catalog,
  }),
  z.object({ op: z.literal("backup"), version }),
  z.object({ op: z.literal("restore") }),
]);

const inviteError = () =>
  new Problem(403, "Use a valid, unused invitation code to create a passkey.");

function registration(policy?: string) {
  if (!policy) return "closed";
  return policy.split(",", 1)[0] === "enabled" ? "open" : "invite";
}

// A supplied invitation must still be valid when public registration is open.
function checkInvite(policy: string | undefined, hash: unknown) {
  if (hash === undefined && registration(policy) === "open") return;
  if (!policy) throw new Problem(403, "New cloud workspaces are disabled.");
  if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) throw inviteError();
  const invitation = invitations(policy).find((i) => i.hash === hash);
  if (invitation) return invitation;
  throw inviteError();
}

async function signIn(store: Store, workspace: string, credential: string) {
  const token = random();
  await store.create({
    id: "session",
    ownerId: digest(token),
    workspace,
    credential,
    ttl,
    expires: Date.now() + ttl * 1000,
  });
  return json({ ok: true }, 200, cookie(token, ttl));
}

async function activeSession(store: Store, secretHash: string) {
  const session = await store.read(secretHash, "session");
  if (!session || typeof session.workspace !== "string" || !(Number(session.expires) > Date.now()))
    return;
  try {
    await membership(store, session.workspace, session.credential);
    return { ...session, workspace: session.workspace, expires: Number(session.expires) };
  } catch (error) {
    if (error instanceof Problem && error.status === 403) return;
    throw error;
  }
}

export async function cloud(
  request: Request,
  origin: string | undefined,
  connect: () => Store,
  enrollment: string | undefined,
) {
  try {
    if (!origin) return json({ error: "Cloud storage is not configured." }, 503);
    if (request.method !== "POST") return json({ error: "POST required." }, 405);
    if (request.headers.get("origin") !== origin || new URL(request.url).origin !== origin)
      return json({ error: "Invalid origin." }, 403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw bad();
    const text = await request.text();
    if (Buffer.byteLength(text) > maxCatalogBytes + 512)
      throw new Problem(413, "Cloud workspaces can be up to 3.5 MiB.");
    const body = action.safeParse(
      await Promise.resolve()
        .then(() => JSON.parse(text))
        .catch(() => null),
    );
    if (!body.success) throw bad();
    const cmd = body.data;
    const store = connect();
    const secret = request.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((c) => c.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    const rpID = new URL(origin).hostname;
    if (cmd.op === "request_link" || cmd.op === "begin_link" || cmd.op === "finish_link") {
      if (secret && /^[-_A-Za-z0-9]{43}$/.test(secret)) {
        if (await activeSession(store, digest(secret)))
          throw new Problem(403, "Sign out before linking this browser.");
      }
      const result = await pair(store, origin, cmd);
      if ("workspace" in result) return await signIn(store, result.workspace, result.key);
      return json(result);
    }
    if (cmd.op === "begin") {
      const invitation =
        cmd.mode === "register"
          ? checkInvite(enrollment, cmd.invite ? digest(cmd.invite) : undefined)
          : undefined;
      if (invitation && (await store.read(invitation.hash, "invitation"))) throw inviteError();
      const token = random();
      const options =
        cmd.mode === "register"
          ? await registrationOptions(rpID)
          : await generateAuthenticationOptions({ rpID, userVerification: "required" });
      await store.create({
        id: "challenge",
        ownerId: digest(token),
        mode: cmd.mode,
        ...(invitation ? { inviteHash: invitation.hash } : {}),
        challenge: options.challenge,
        ttl: 180,
        expires: Date.now() + 180000,
      });
      return json({ options }, 200, cookie(token, 180));
    }
    if (!secret || !/^[-_A-Za-z0-9]{43}$/.test(secret)) throw unauthorized();
    const key = digest(secret);
    if (cmd.op === "finish") {
      const challenge = await store.read(key, "challenge");
      if (
        !challenge ||
        typeof challenge.challenge !== "string" ||
        Number(challenge.expires) <= Date.now()
      )
        throw unauthorized();
      await store.remove(challenge);
      const ownerId = digest(cmd.response.id);
      if (challenge.mode === "register") {
        const invitation = checkInvite(enrollment, challenge.inviteHash);
        const credential = await registerCredential(
          origin,
          challenge.challenge,
          cmd.response,
        ).catch(() => {
          throw unauthorized();
        });
        // Claim once after successful verification, even with concurrent challenges.
        if (invitation) {
          const remaining = Math.ceil((invitation.expires - Date.now()) / 1000);
          if (remaining <= 0) throw inviteError();
          try {
            await store.create({
              id: "invitation",
              ownerId: invitation.hash,
              ttl: invitation.workspace ? -1 : remaining + 180,
            });
          } catch (error) {
            if (error instanceof Problem && error.status === 409) throw inviteError();
            throw error;
          }
        }
        const workspace = invitation?.workspace ?? ownerId;
        await store.create({ ...credential, workspace });
        return await signIn(store, workspace, ownerId);
      }
      if (challenge.mode !== "login") throw unauthorized();
      const workspace = await authenticateCredential(
        store,
        origin,
        challenge.challenge,
        cmd.response,
      ).catch((error) => {
        if (error instanceof Problem && error.status === 403) throw unauthorized();
        throw error;
      });
      return await signIn(store, workspace, ownerId);
    }
    if (cmd.op === "logout") {
      const session = await store.read(key, "session");
      const expected = request.headers.get("x-kolek-session");
      if (expected && expected !== digest(`tab/${key}`)) throw unauthorized();
      if (session) await store.remove(session);
      return json({ ok: true }, 200, cookie("", 0));
    }
    const session = await activeSession(store, key);
    if (!session) throw unauthorized();
    // A cookie is shared by tabs. Never apply a stale tab's edits to another session.
    const sessionId = digest(`tab/${key}`);
    const expectedSession = request.headers.get("x-kolek-session");
    if (expectedSession && expectedSession !== sessionId) throw unauthorized();
    const ownerId = session.workspace;
    if (
      cmd.op === "passkeys" ||
      cmd.op === "begin_change" ||
      cmd.op === "verify_change" ||
      cmd.op === "finish_add" ||
      cmd.op === "rename_passkey"
    ) {
      if (expectedSession !== sessionId) throw unauthorized();
      return json(await managePasskeys(store, origin, session, cmd));
    }
    if (cmd.op === "authorization_session") {
      const current = await store.read(ownerId, "catalog");
      const workspace = z.object({ workspaceName: z.string().optional() }).safeParse(current?.data);
      return json({ sessionId, workspaceName: workspace.data?.workspaceName ?? null });
    }
    if (cmd.op === "authorize") {
      if (expectedSession !== sessionId) throw unauthorized();
      return json(await authorize(store, ownerId, cmd.request, origin));
    }
    if (cmd.op === "agents" || cmd.op === "issue_agent" || cmd.op === "revoke_agent") {
      return json(await manage(store, ownerId, cmd));
    }
    if (cmd.op === "restore") {
      const data = await store.download(ownerId);
      if (!data) throw new Problem(404, "No cloud backup exists yet.");
      return json({ data });
    }
    if (cmd.op === "write") {
      // Older clients strip inventory data on read, even after refreshing the ETag.
      if (cmd.inventory !== inventoryVersion)
        throw new Problem(409, "Reload Kolek before saving to preserve workspace details.");
      if (Buffer.byteLength(JSON.stringify(cmd.data)) > maxCatalogBytes)
        throw new Problem(413, "The workspace exceeds 3.5 MiB.");
      const record = {
        ownerId,
        id: "catalog",
        data: cmd.data,
        updatedAt: new Date().toISOString(),
      };
      const saved =
        cmd.version === null
          ? await store.create(record)
          : await store.replace(record, cmd.version);
      return json({ version: saved._etag, updatedAt: record.updatedAt });
    }
    const current = await store.read(ownerId, "catalog");
    if (cmd.op === "backup") {
      if (!current || current._etag !== cmd.version)
        throw new Problem(409, "Reopen the latest version before backing up.");
      await store.upload(ownerId, catalog.parse(current.data));
      return json({ ok: true });
    }
    return json({
      sessionId,
      expires: session.expires,
      data: current ? catalog.parse(current.data) : null,
      version: current?._etag ?? null,
      updatedAt: current?.updatedAt ?? null,
    });
  } catch (error) {
    if (error instanceof Problem)
      return json(
        {
          error: error.message,
          ...(error.status === 401 ? { registration: registration(enrollment) } : {}),
        },
        error.status,
      );
    return json({ error: "Cloud storage is unavailable. Try again." }, 503);
  }
}
