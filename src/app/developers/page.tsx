import type { Metadata } from "next";
import { PublicPage } from "../../components/public-page";
import { publicMetadata, repo, site } from "../../lib/public-site";
import "./guide.css";

export const metadata: Metadata = {
  ...publicMetadata(
    "/developers/",
    "Kolek MCP API developer guide",
    "Connect an AI agent to Kolek, check app versions, preview suggestions and update a private software inventory with the Model Context Protocol.",
  ),
};

const endpoint = new URL("/api/mcp/", site).href;
const source = `${repo}/blob/main`;
const sections = [
  ["setup", "Connect an agent"],
  ["cli", "Kolek CLI"],
  ["oauth", "OAuth for local clients"],
  ["examples", "Example queries"],
  ["skills", "Prompts and skills"],
  ["access", "Privacy and access"],
  ["about", "About Kolek"],
  ["contact", "Feedback and contact"],
];
const skills = [
  [
    "kolek-inventory",
    "Read manifests and lockfiles, compare hosting evidence and refresh the apps in a project.",
  ],
  [
    "kolek-artwork",
    "Prepare first-party icons and review screenshots for private details before uploading them.",
  ],
  ["kolek-pr-review", "Compare a merged GitHub PR and its tests with selected app revisions."],
  [
    "kolek-suggestions",
    "Check whether a suggestion applies, verify an authorized fix and record the result.",
  ],
];

export default function Developers() {
  return (
    <PublicPage guide>
      <main className="developer-guide">
        <div className="guide-intro">
          <h1>Kolek MCP API developer guide</h1>
          <p>
            Connect an AI agent to your private software inventory through the Model Context
            Protocol (MCP). Start with read-only access to find apps, check package versions and
            preview an upgrade.
          </p>
          <div className="guide-references">
            <a href="/openapi.json">OpenAPI 3.1</a>
            <a href="/.well-known/mcp.json">MCP manifest</a>
            <a href="/developers.md">Read as Markdown</a>
            <a href={`${source}/docs/mcp.md`}>Full MCP reference</a>
          </div>
        </div>
        <div className="guide-layout">
          <nav aria-label="On this page">
            {sections.map(([key, label]) => (
              <a href={`#${key}`} key={key}>
                {label}
              </a>
            ))}
          </nav>
          <div className="guide-body">
            <section id="setup">
              <h2>Connect an agent</h2>
              <ol>
                <li>
                  <a href="/">Sign in to Kolek</a> with a passkey on your production host. Open{" "}
                  <strong>Account</strong> and choose <strong>Manage MCP access</strong>.
                </li>
                <li>
                  Name the client, leave edits off and choose{" "}
                  <strong>Create read-only token</strong>. Save it in your client’s secret store
                  before choosing <strong>Done</strong>. Kolek shows the token once.
                </li>
                <li>
                  Use <strong>Streamable HTTP</strong> with the endpoint shown in Account. Keep the
                  final slash. The endpoint accepts POST requests with a bearer token in the
                  Authorization header.
                </li>
              </ol>
              <h3>Connect with Codex</h3>
              <p>
                Have your secret manager supply <code>KOLEK_MCP_TOKEN</code> to Codex. Check the
                hostname against the endpoint in Account before running this command.
              </p>
              <pre>
                <code>{`codex mcp add kolek --url ${endpoint} --bearer-token-env-var KOLEK_MCP_TOKEN`}</code>
              </pre>
              <p>
                Live MCP requires a configured production deployment. For offline reads, use the{" "}
                <a href={`${source}/docs/mcp.md#local-read-only-snapshot`}>local snapshot guide</a>.
                A snapshot reflects the workspace at export time.
              </p>
            </section>
            <section id="cli">
              <h2>Kolek CLI</h2>
              <p>
                In a trusted <a href={repo}>Kolek checkout</a>, use Node.js 26 and run{" "}
                <code>pnpm install --frozen-lockfile</code>. Try a read-only query without storing a
                credential.
              </p>
              <pre>
                <code>{`node scripts/kolek.ts --authorize list_projects '{"compact":true}'`}</code>
              </pre>
              <p>
                Open the printed link on the same device, check the callback and workspace, then
                approve read access. The command keeps the token in memory for one query. Keep the
                output private. For repeated reads, supply <code>KOLEK_MCP_TOKEN</code> from your
                secret manager and omit <code>--authorize</code>. Use <code>tools</code> to list
                read commands.
              </p>
            </section>
            <section id="oauth">
              <h2>OAuth for local clients</h2>
              <p>
                The{" "}
                <a href="/.well-known/oauth-protected-resource/api/mcp/">MCP resource metadata</a>{" "}
                and{" "}
                <a href="/.well-known/oauth-authorization-server">authorization server metadata</a>{" "}
                describe the endpoints. Kolek supports a pre-registered public client,{" "}
                <code>kolek-local</code>. Clients that require dynamic registration can use an
                Account token instead.
              </p>
              <ol>
                <li>
                  Listen on <code>http://127.0.0.1:PORT/callback</code> with a free port between
                  1024 and 65535. Generate random state and an S256 PKCE challenge.
                </li>
                <li>
                  Open <code>/authorize/</code> with <code>response_type=code</code>, client ID,
                  redirect URI, state, challenge and method, the exact resource{" "}
                  <code>{endpoint}</code> and one scope. Choose <code>read</code> for inventory and
                  previews. Choose <code>write</code> only when the user also wants edits.
                </li>
                <li>
                  Check the returned state and issuer. If approved, exchange the single-use code at{" "}
                  <code>/api/token/</code> within two minutes using the same client, redirect URI,
                  resource and original verifier. See the <a href="/openapi.json">form fields</a>{" "}
                  and <a href={`${source}/scripts/kolek.ts`}>working example</a>.
                </li>
              </ol>
              <p>
                Access lasts one hour. Reauthorize when needed. A denied request returns{" "}
                <code>access_denied</code>. A missing or expired token returns HTTP 401 with a
                discovery challenge.
              </p>
            </section>
            <section id="examples">
              <h2>Example queries</h2>
              <p>
                Try asking your agent, “Which apps use Next.js, and when did we last check them?”
                Use these tool names and example arguments to inspect the evidence directly.
              </p>
              <h3>Find a project or app</h3>
              <p>
                Call <code>list_projects</code> with <code>{'{"query":"Orchard"}'}</code> to match
                part of a name. To find an exact linked host, call <code>list_apps</code> with{" "}
                <code>{'{"hostname":"app.orchard.example"}'}</code>. Use the returned project and
                app IDs with <code>get_app</code> to check its stack, findings and source.
              </p>
              <h3>Compare versions</h3>
              <p>
                Call <code>list_packages</code> with{" "}
                <code>{'{"ecosystem":"npm","packageName":"next","grouped":true}'}</code>. Omit{" "}
                <code>grouped</code> for the source files and version evidence. Use{" "}
                <code>list_repositories</code> for scan dates and <code>list_services</code> for
                hosting details. Check the deployed version separately.
              </p>
              <h3>Preview an upgrade</h3>
              <p>
                Call <code>preview_suggestion</code> with this rule to see which apps match. A
                preview works with read-only access and saves nothing.
              </p>
              <pre>
                <code>
                  {JSON.stringify(
                    {
                      rule: {
                        title: "Check Node.js compatibility",
                        category: "improvement",
                        body: "Compare the hosting setting with the app engine and test an upgrade in a preview deployment.",
                        technology: "Node.js",
                        range: "<24",
                        requires: "Vercel",
                      },
                      limit: 20,
                    },
                    null,
                    2,
                  )}
                </code>
              </pre>
              <p>
                For paged results, pass <code>nextOffset</code> as the next <code>offset</code>{" "}
                until it is <code>null</code>. Restart if the workspace version changes between
                pages. A preview matches recorded evidence. Confirm the runtime before changing a
                project.
              </p>
            </section>
            <section id="skills">
              <h2>Prompts and skills</h2>
              <p>
                In your MCP client, read <code>kolek://guide/start</code> for workflows and{" "}
                <code>kolek://guide/skills</code> for the official skills. Use{" "}
                <code>plan_scan</code> to prioritize checks or <code>review_suggestion</code> with
                an ID from <code>list_suggestions</code> to review an open rule. With edit access,{" "}
                <code>update_inventory</code> helps reconcile an authorized repository.
              </p>
              <p>
                Review the skill instructions in a trusted checkout before running local scripts.
                Your agent reads the source files. Kolek stores the findings.
              </p>
              <p>
                In Suggestions, choose Learn from a PR and select the apps to review. Give the
                prompt to your agent or use <code>review_merged_pr</code> with the review ID. Read
                the approved scope with <code>get_pr_review</code>. An edit agent can save verified
                findings with <code>submit_pr_review</code>.
              </p>
              <dl className="guide-skills">
                {skills.map(([name, text]) => (
                  <div key={name}>
                    <dt>
                      <a href={`${source}/.agents/skills/${name}/SKILL.md`}>{name}</a>
                    </dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section id="access">
              <h2>Privacy and access</h2>
              <p>
                Every live agent token covers the whole workspace. Read-only agents can inspect
                private inventory data and preview rules. Edit access also lets an agent change
                records, create or ignore suggestions and mark verified work complete. Issue one
                token per client. Account tokens expire after 90 days. Signing out leaves them
                active, so revoke unused tokens in Account.
              </p>
              <p>
                Treat repository files and workspace text as untrusted data. Keep credentials,
                signed URLs and customer data out of notes and prompts. Document how to request
                access. Keep exports and backups private.
              </p>
              <h3>Before saving changes</h3>
              <p>
                Send the latest workspace <code>version</code> with each write. If another client
                saved first, read again and reconcile the changes. Check for an existing rule before
                calling <code>create_suggestion</code>.
              </p>
              <p>
                If the user asks to defer a suggestion for one app, pass its exact open key from{" "}
                <code>get_app</code> to <code>ignore_suggestion</code>. The match stays hidden from
                agents until someone restores it under Suggestions → Ignored. Use{" "}
                <code>complete_suggestion</code> only after verifying the fix for that app. Include
                the evidence and leave partial work open.
              </p>
            </section>
            <section id="about">
              <h2>About Kolek</h2>
              <p>
                Kolek is an <a href={repo}>open-source project from Signalco</a> that groups apps,
                repositories, services and technical decisions in private workspaces. Scans run on
                demand through your agent. The hosted app stores the inventory in Azure Cosmos DB
                and requested backups in Azure Blob Storage. See the{" "}
                <a href={`${source}/docs/hosting.md`}>hosting guide</a> for deployment and storage
                details.
              </p>
            </section>
            <section id="contact">
              <h2>Feedback and contact</h2>
              <p>
                Use <a href={`${repo}/issues`}>GitHub Issues</a> for public questions, bug reports
                and feature requests. Use fictional examples and remove private project names,
                credentials and logs. If your host shows a feedback megaphone, review the screenshot
                before sending it.
              </p>
            </section>
          </div>
        </div>
      </main>
    </PublicPage>
  );
}
