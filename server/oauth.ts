import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { type AuthorizationRequest, authorization } from "../src/lib/oauth.ts";
import { issueOAuthAgent, oauthLifetime } from "./agents.ts";
import { digest, Problem, random, type Store } from "./store.ts";

const codeLifetime = 120;
const codeKey = (code: string) => digest(`oauth/code/${code}`);

export async function authorize(
  store: Store,
  workspace: string,
  request: AuthorizationRequest,
  origin: string,
) {
  if (request.resource !== `${origin}/api/mcp/`) throw new Problem(400, "Invalid resource.");
  const code = random();
  // State is opaque to Kolek and is only echoed to the client by the consent page.
  // Never persist the code, verifier, browser session, or client state.
  await store.create({
    ownerId: codeKey(code),
    id: "oauth-code",
    ttl: codeLifetime,
    expires: Date.now() + codeLifetime * 1000,
    workspace,
    client: request.client_id,
    redirect: request.redirect_uri,
    resource: request.resource,
    challenge: request.code_challenge,
    scope: request.scope,
  });
  return { code };
}

const exchange = z.strictObject({
  grant_type: z.literal("authorization_code"),
  client_id: authorization.shape.client_id,
  redirect_uri: authorization.shape.redirect_uri,
  resource: authorization.shape.resource,
  code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
});
const reply = (data: object, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...(status === 405 ? { Allow: "POST" } : {}),
    },
  });
const error = (error: string, status = 400) => reply({ error }, status);

export async function token(request: Request, origin: string | undefined, connect: () => Store) {
  try {
    if (!origin) return error("temporarily_unavailable", 503);
    if (request.method !== "POST") return error("invalid_request", 405);
    const url = new URL(request.url);
    const from = request.headers.get("origin");
    const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (
      url.origin !== origin ||
      (from !== null && from !== origin) ||
      url.search ||
      type !== "application/x-www-form-urlencoded" ||
      request.headers.has("authorization") ||
      Number(request.headers.get("content-length")) > 4096
    )
      return error("invalid_request");
    const text = await request.text();
    if (Buffer.byteLength(text) > 4096) return error("invalid_request");
    const params = new URLSearchParams(text);
    const fields = Object.fromEntries(params);
    if (Object.keys(fields).length !== params.size) return error("invalid_request");
    if (fields.grant_type && fields.grant_type !== "authorization_code")
      return error("unsupported_grant_type");
    if (fields.client_id && fields.client_id !== "kolek-local") return error("invalid_client");
    const parsed = exchange.safeParse(fields);
    if (!parsed.success) return error("invalid_request");
    const input = parsed.data;
    if (input.resource !== `${origin}/api/mcp/`) return error("invalid_target");

    const store = connect();
    const grant = await store.read(codeKey(input.code), "oauth-code");
    const challenge = createHash("sha256").update(input.code_verifier).digest("base64url");
    if (
      !grant ||
      typeof grant.workspace !== "string" ||
      !(Number(grant.expires) > Date.now()) ||
      grant.client !== input.client_id ||
      grant.redirect !== input.redirect_uri ||
      grant.resource !== input.resource ||
      (grant.scope !== "read" && grant.scope !== "write") ||
      typeof grant.challenge !== "string" ||
      Buffer.byteLength(grant.challenge) !== challenge.length ||
      !timingSafeEqual(Buffer.from(grant.challenge), Buffer.from(challenge))
    )
      return error("invalid_grant");

    // Cosmos deletes with If-Match. Only the winner may issue a token, even
    // when multiple requests read the same code before either one consumes it.
    try {
      await store.remove(grant);
    } catch (reason) {
      if (reason instanceof Problem && reason.status === 409) return error("invalid_grant");
      throw reason;
    }
    const access_token = await issueOAuthAgent(store, grant.workspace, grant.scope, input.resource);
    return reply({
      access_token,
      token_type: "Bearer",
      expires_in: oauthLifetime,
      scope: grant.scope,
    });
  } catch {
    return error("temporarily_unavailable", 503);
  }
}
