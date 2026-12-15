import { z } from "zod";

// The public native client chooses only the listening port. Compare the raw
// redirect URI so alternate IP spellings, userinfo and path aliases never pass.
const callback = z.string().refine((value) => {
  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/callback$/.exec(value);
  return !!match && Number(match[1]) >= 1024 && Number(match[1]) <= 65535;
});
export const authorization = z.strictObject({
  response_type: z.literal("code"),
  client_id: z.literal("kolek-local"),
  redirect_uri: callback,
  scope: z.enum(["read", "write"]),
  resource: z.string().min(1).max(512),
  state: z.string().regex(/^[!-~]{1,512}$/),
  code_challenge_method: z.literal("S256"),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export type AuthorizationRequest = z.infer<typeof authorization>;

export function parseAuthorization(
  params: URLSearchParams,
  origin: string,
): AuthorizationRequest | null {
  const fields = Object.fromEntries(params);
  if (Object.keys(fields).length !== params.size) return null;
  const result = authorization.safeParse(fields);
  if (!result.success || result.data.resource !== `${origin}/api/mcp/`) return null;
  return result.data;
}
