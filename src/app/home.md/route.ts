import { description, exampleQuestions, repo, site } from "../../lib/public-site";

export const dynamic = "force-static";
export function GET() {
  return new Response(
    `# Kolek

${description}

## What can I do here?

- Group websites, apps, scripts and libraries under one project. Attach links for production, previews and local development.
- Compare declared and locked dependency versions across repositories. Read the source and date behind each finding.
- Document services and how to request access. Leave credentials in their own secret store.
- Check which apps match an upgrade suggestion. Review each match, ignore it or verify and record the result.

## Example workspace

[Explore the sample projects](${site}#examples) without signing in. The examples below use fictional data.

${exampleQuestions.map(({ question, answer }) => `- **${question}** ${answer}`).join("\n")}

## Connect an agent

[Sign in with a passkey](${site}) and open Account → Manage MCP access. Start with read-only access. Connect a trusted MCP client to ${site}api/mcp/ using Streamable HTTP and store the bearer token in the client's secret store.

Ask which web apps use a particular Node.js version, which repositories need a fresh scan or what changed since a previous review.

[Developer guide](${site}developers/) · [Agent instructions](${site}llms.txt) · [Source code](${repo})
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
