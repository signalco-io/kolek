import { z } from "zod";
import { digest, Problem, random, type Store } from "./store.ts";

const role = z.enum(["read", "write"]);
const agent = z.object({
  id: z.string(),
  name: z.string(),
  scope: role,
  hash: z.string(),
  expires: z.number(),
  resource: z.string().optional(),
});
export const issue = z.object({
  op: z.literal("issue_agent"),
  name: z
    .string()
    .trim()
    .regex(/^[\p{L}\p{N} .-]{1,48}$/u),
  scope: role,
});
export const revoke = z.object({ op: z.literal("revoke_agent"), id: z.string().uuid() });
export const list = z.object({ op: z.literal("agents") });
type Management = z.infer<typeof issue> | z.infer<typeof revoke> | z.infer<typeof list>;
const ttl = 90 * 24 * 3600;
export const oauthLifetime = 3600;

function active(value: unknown) {
  return z
    .array(agent)
    .parse(value ?? [])
    .filter((a) => a.expires > Date.now());
}
export async function manage(store: Store, ownerId: string, cmd: Management) {
  return manageAgents(store, ownerId, cmd);
}

export async function issueOAuthAgent(
  store: Store,
  ownerId: string,
  scope: "read" | "write",
  resource: string,
) {
  const { token } = await manageAgents(
    store,
    ownerId,
    {
      op: "issue_agent",
      name: "Kolek Local (OAuth)",
      scope,
    },
    resource,
  );
  if (!token) throw new Error("Agent issuance failed.");
  return token;
}

async function manageAgents(store: Store, ownerId: string, cmd: Management, resource?: string) {
  const current = await store.read(ownerId, "agents");
  let agents = active(current?.agents);
  let token: string | undefined;
  if (cmd.op === "issue_agent") {
    if (agents.length >= 12) throw new Problem(409, "Revoke an agent before adding another.");
    token = `klk_${ownerId}.${random()}`;
    agents.push({
      id: crypto.randomUUID(),
      name: cmd.name,
      hash: digest(token),
      scope: cmd.scope,
      expires: Date.now() + (resource === undefined ? ttl : oauthLifetime) * 1000,
      ...(resource === undefined ? {} : { resource }),
    });
  }
  if (cmd.op === "revoke_agent") agents = agents.filter((a) => a.id !== cmd.id);
  if (cmd.op !== "agents") {
    const record = { ownerId, id: "agents", agents, ttl };
    if (current) await store.replace(record, current._etag);
    else await store.create(record);
  }
  return {
    token,
    agents: agents.map(({ id, name, scope, expires }) => ({ id, name, scope, expires })),
  };
}

// A separate, optional one-use workspace can be populated before the first passkey.
// No deployment credential can choose an existing workspace or use its session.
export function invitations(policy?: string) {
  return (policy ?? "").split(",").flatMap((entry) => {
    const match = /^(\d{13})\.([0-9a-f]{64})(?:\.([0-9a-f]{64}|-))?$/.exec(entry.trim());
    if (!match || Number(match[1]) <= Date.now()) return [];
    const [, expiry, hash, seed] = match;
    return [
      {
        hash,
        expires: Number(expiry),
        seed,
        workspace: seed ? digest(`draft/${hash}`) : undefined,
      },
    ];
  });
}
export async function authenticate(
  store: Store,
  token: string,
  policy?: string,
  resource?: string,
) {
  const key = /^klk_([0-9a-f]{64})\.[\w-]{43}$/.exec(token);
  if (key) {
    const owner = key[1];
    const record = await store.read(owner, "agents");
    const agent = active(record?.agents).find((a) => a.hash === digest(token));
    if (agent && (agent.resource === undefined || agent.resource === resource))
      return { owner, write: agent.scope === "write" };
  } else if (/^klk_seed_[\w-]{43}$/.test(token)) {
    const invite = invitations(policy).find((i) => i.seed === digest(token));
    if (invite?.workspace && !(await store.read(invite.hash, "invitation")))
      return { owner: invite.workspace, write: true };
  }
  throw new Problem(401, "A valid agent token is required.");
}
