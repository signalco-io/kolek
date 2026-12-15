import { siteOrigin as issuer } from "../../../lib/site";

export const dynamic = "force-static";
export function GET() {
  return Response.json({
    issuer,
    authorization_endpoint: `${issuer}/authorize/`,
    token_endpoint: `${issuer}/api/token/`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["read", "write"],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${issuer}/developers/#oauth`,
    op_policy_uri: `${issuer}/legal/privacy-policy/`,
    op_tos_uri: `${issuer}/legal/terms-of-service/`,
  });
}
