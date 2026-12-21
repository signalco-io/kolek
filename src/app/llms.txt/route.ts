import { repo, site } from "../../lib/public-site";

export const dynamic = "force-static";
export function GET() {
  return new Response(
    `# Kolek

> Open-source software inventory for people and AI agents. Each signed-in workspace is private.

## When to use Kolek

Use Kolek to find an app's repository and runtime, compare versions across apps, review infrastructure and propose upgrades. Check source, hosting settings and deployed versions separately. Keep credentials and signed links out of inventory records.

## Getting started

- [Developer guide](${site}developers/): Connect through MCP and choose a scope.
- [Markdown quickstart](${site}developers.md): Look up an app or plan a read-only scan.
- [MCP tool reference](${repo}/blob/main/docs/mcp.md): Inputs, paging, version checks and examples.
- [Hosted service](${site}legal/): Operator, contact information and security reporting.
- [Privacy](${site}legal/privacy-policy/): Storage, retention and deletion.
- [Source and hosting](${repo}): Run your own installation.

Use Streamable HTTP POST at ${site}api/mcp/ with a bearer credential from Account → Manage MCP access. Keep the trailing slash. The endpoint requires authentication. Never request a token in chat.

## Kolek MCP API and command line

- [OpenAPI 3.1](${site}openapi.json): HTTP operations, tool arguments, output schemas and errors.
- [MCP manifest](${site}.well-known/mcp.json): Transport, tool permissions, prompts and resources.
- [Protected resource](${site}.well-known/oauth-protected-resource/api/mcp/): Resource URL and scopes.
- [OAuth metadata](${site}.well-known/oauth-authorization-server): Local clients use the authorization code flow with S256 PKCE. Ask for read unless edits are authorized.
- [Kolek CLI](${site}developers/#cli): Run read-only queries from a trusted checkout.

## Skills

- [Inventory](${repo}/blob/main/.agents/skills/kolek-inventory/SKILL.md): Review source and record verified changes.
- [Artwork](${repo}/blob/main/.agents/skills/kolek-artwork/SKILL.md): Prepare first-party icons and approved screenshots.
- [PR review](${repo}/blob/main/.agents/skills/kolek-pr-review/SKILL.md) compares merged behavior and tests with explicitly selected app revisions.
- [Suggestions](${repo}/blob/main/.agents/skills/kolek-suggestions/SKILL.md): Preview rules, verify applicability and record completion.
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
