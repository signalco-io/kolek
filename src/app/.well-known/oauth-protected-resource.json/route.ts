import { siteOrigin as origin } from "../../../lib/site";
export const dynamic = "force-static";
export function GET() {
  return Response.json({
    resource: `${origin}/api/mcp/`,
    resource_name: "Kolek MCP",
    authorization_servers: [origin],
    scopes_supported: ["read", "write"],
    bearer_methods_supported: ["header"],
    resource_documentation: `${origin}/developers/`,
    resource_policy_uri: `${origin}/legal/privacy-policy/`,
    resource_tos_uri: `${origin}/legal/terms-of-service/`,
  });
}
