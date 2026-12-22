# Hosting and data

## Static app

Run Node.js 26 with pnpm 11.29.0, install the locked dependencies and run `pnpm build`. Any HTTPS static host can serve `out/` with directory index files. The home page, developer guide and brand guide use local assets. A clean checkout needs no environment variables.

Link previews use the public Kolek mark at `https://kolek-seven.vercel.app/brand/mark.png` by default. To serve the preview from your own host, set `KOLEK_SITE_ORIGIN` to its HTTPS origin before building.

The Signalco Vercel project uses the repository root, the Other preset and [vercel.json](../vercel.json). Git integration builds main for production. The static export and [Vercel Node functions](https://vercel.com/docs/functions/runtimes/node-js) in `api/cloud.ts`, `api/mcp.ts`, `api/token.ts` and the private scheduled `api/advisories.ts` deploy together. They run in Dublin. GitHub Actions runs tests independently. Builds and traffic can incur charges.

### Public discovery

Set `KOLEK_SITE_ORIGIN` before the build to publish canonical links, MCP instructions, the sitemap and link previews for your public origin. Use a URL without a path, query or credentials. Public files are generated at build time without connecting to any inventory.

On Vercel the three routes `/`, `/developers/` and `/brand/` serve static Markdown when the client asks for `text/markdown` first. The corresponding files are `/home.md`, `/developers.md` and `/brand.md`. Both variants send `Vary: Accept`. Missing paths return HTTP 404 in HTML or Markdown. Keep the three API routes and real files ahead of the error handlers. On other hosts configure the same routing separately. The local static server only serves the files.

After deployment, request a page with both Accept values in both orders. Check the response type, Vary header and body, then repeat for a nonexistent path. Check that the sitemap only lists public pages. No credentials are needed.

```sh
curl -i -H 'Accept: text/markdown' https://kolek-seven.vercel.app/
curl -i -H 'Accept: text/html' https://kolek-seven.vercel.app/
curl -i -H 'Accept: text/markdown' https://kolek-seven.vercel.app/missing-check
curl -i -H 'Accept: text/html' https://kolek-seven.vercel.app/missing-check
```

The [OAuth guide](mcp.md#discovery-and-local-oauth) covers local clients. On a custom host, make the build-time `KOLEK_SITE_ORIGIN` equal the production `KOLEK_ORIGIN`. Route `/api/token/` to the token function. Serve the exported OAuth JSON files under `/.well-known/` at the matching extensionless URLs and map `/.well-known/oauth-protected-resource/api/mcp/` to the resource document. Preserve trailing slashes on OAuth endpoints. Serve the consent page at `/authorize/` with the security headers in vercel.json. Keep query strings out of logs. The endpoint stores only short-lived code records and hashed agent credentials in the existing Cosmos container. No new infrastructure or scheduled work is needed.

## Public policies and search

The [legal notice](../src/app/legal/page.tsx) and policies under `/legal/` describe the public Signalco installation. They work without JavaScript, an account or API access. Vercel permanently redirects `/privacy/`, `/cookies/` and `/terms/` to their full policy URLs. On other static hosts, configure equivalent redirects if you need these shortcuts. The canonical paths in [site.ts](../src/lib/site.ts) match the exported directories. The sitemap excludes API routes and workspace query strings.

For a fork, set `KOLEK_SITE_ORIGIN` to your public HTTPS origin at build time for canonical links, `robots.txt` and `sitemap.xml`. It defaults to `https://kolek-seven.vercel.app`. This setting does not enable feedback or change the operator. Replace the legal text, contact addresses, registration notice and [security.txt](../public/.well-known/security.txt) before inviting users. Review the security contact and renew the expiry before 1 November 2027. Confirm your host serves `/.well-known/security.txt` as plain text.

The hosted contact, privacy and security aliases forward through Cloudflare Email Routing on `signalco.io`. Keep the destination private. Review retention, provider agreements, transfer safeguards and the deletion procedure before accepting a data processing agreement. Record the written confirmation and the customer’s contact separately from the inventory.

## Account storage

Build with `NEXT_PUBLIC_KOLEK_CLOUD=enabled` to remove the standalone read-only preview. The [Pulumi project](../infra/README.md) creates the Azure data services in West Europe. Sign-in is available only in the configured production deployment. Keep preview and development disconnected. No custom domain or DNS is provisioned.

| Component | Responsibility |
| --- | --- |
| Browser | Renders signed-in data in memory and saves changes to the server. Only an optional appearance preference is kept in local storage. |
| Vercel function | Same-origin JSON requests, passkey verification, session checks, validation and storage calls. |
| Cosmos DB for NoSQL | One current catalog per workspace with conditional writes. Public passkey material, short-lived challenges and session records have separate document IDs. |
| Blob Storage | One explicitly saved backup per workspace, held privately in Standard LRS storage. Restoring asks before replacing the signed-in workspace. |
| [Live MCP](mcp.md) | Streamable HTTP on the production origin. A passkey session can issue and revoke per-agent credentials. Only hashes, names, scopes and expiration dates are stored in the workspace’s separate agent record. |
| Local MCP process | Reads a selected AI snapshot from disk. Cloud sessions, passkey records and ignored or completed suggestions never enter that snapshot. |

The server uses [Vercel OIDC](https://vercel.com/docs/oidc/azure) and a production-only Azure managed identity. Data access is scoped to the workspace and backup containers. Cosmos account keys, Blob shared keys and public Blob reads are disabled. The browser never receives an Azure token or signed Blob link.

[Serverless Cosmos](https://learn.microsoft.com/en-us/azure/cosmos-db/serverless) has no provisioned throughput. Interactive reads use the partition key and ID. [Consistent indexing with all user paths excluded](https://learn.microsoft.com/en-us/azure/documentdb/documentdb-indexing-policies) allows expired authentication records to be cleaned up. One daily query scans the container for enabled workspace IDs. Its request-unit cost grows with container size. Function duration, storage, requests, retention and network transfer can incur charges.

## Package advisories

OSV is off by default, including for existing workspaces. In **Workspace settings → Security sources**, enter private registry names or prefixes ending in `/*` (up to 100, case-insensitive), choose the sources and save. Restoring a backup keeps the destination workspace’s current choices.

- Kolek batches distinct registry names, ecosystems and exact locked or declared versions for [OSV](https://google.github.io/osv.dev/post-v1-querybatch/). This includes dependencies in private repositories. A private registry package can look like a public one. Exclude its registry name, even if installed under an alias. OSV receives no repository paths, app names, workspace IDs, credentials or notes.
- Checks cover app-linked direct dependencies in npm, NuGet, Maven, Composer/Packagist, PyPI, Go, crates.io, RubyGems and Pub. Maven inventory uses `group/artifact` and OSV uses `group:artifact`. Kolek skips unresolved ranges, workspace references, unsupported ecosystems, unlinked manifests and manifests linked only to archived or retired apps. Transitive packages need separate evidence. A match concerns recorded versions and cannot establish production exposure.
- CISA KEV is selected by default and requires OSV matches. The server downloads the [public catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) and compares CVE aliases locally. It caches the catalog for up to an hour and reuses public OSV details by modification timestamp. High, critical and known exploited matches have high priority. Unknown severity is marked in the description and placed at medium priority for review.
- The signed-in browser or an MCP inventory write starts a background check when source settings, package inputs or scan timestamps change. The server stores the report separately in the workspace partition. Generated rules stay out of the catalog and backups. A failed refresh retains still-applicable findings and shows a warning. A successful check replaces the report. Disabling OSV hides findings immediately and removes the report. Ignored and completed keys stay with the app.

The private [Vercel Schedule](https://vercel.com/docs/schedules/quickstart) `daily-advisories` targets `api/advisories` at 03:00 UTC. Use a team with Schedules enabled. The function accepts only the expected static schedule in production with `KOLEK_ORIGIN` set. It needs no public URL, shared secret or source API key. The standalone static export runs no checks.

After deployment, verify the schedule and its execution history under **Schedules**. A conditional lease prevents concurrent runs. Four workers check eligible workspaces. They stop taking new work as the deadline approaches. Failures or unfinished work surface as a failed run. Use **Run Schedule** to retry. Completed daily checks for unchanged inputs are skipped that UTC day and deferred work gets priority. Each workspace check is bounded to 10,000 package queries, 500 distinct advisory IDs, 20,000 matches and a 640 KiB report budget. A timeout or limit leaves an incomplete check visible in settings.

### One-time CVE backfill

The private function can also compare existing inventory with [OSV bulk archives](https://google.github.io/osv.dev/data/) and the public CISA KEV catalog. It downloads whole ecosystem archives. Package names, versions and customer identifiers stay inside Kolek. The snapshot covers CVE aliases on explicit affected versions and supported SemVer intervals. It skips withdrawn advisories and malware reports. Other ecosystem-specific ranges without a matching published version may be missed. The snapshot shows the check date. A later inventory change filters out obsolete matches without checking new packages.

The job skips samples, empty inventories, existing reports and workspaces with any explicit source settings. It creates a separate report only after confirming the catalog version is unchanged. Saving disabled sources removes the snapshot. Opting in requests a fresh online report. The operation never modifies a catalog, backup or suggestion decision.

1. Pick a UTC cutoff at or before the current time. Set the production-only `KOLEK_ADVISORY_BACKFILL` deployment variable to `preview/<cutoff>` using a full ISO timestamp with milliseconds, for example `preview/2026-03-01T04:05:00.000Z`. The option expires 24 hours after the cutoff. Deploy and invoke `daily-advisories` in Vercel Schedules. The normal opt-in daily check still runs. Preview does no snapshot writes.
2. Check the aggregate counts in the function logs. To persist the reports, deploy with `apply/<cutoff>` using the same cutoff and invoke the schedule again. Each batch handles up to 100 workspaces and 10,000 package versions. The function reports failed, changed or deferred work as incomplete. Replays skip existing reports. Investigate failures and review changes before retrying.
3. Check the write counts and schedule history. Remove the variable and redeploy to disarm the backfill immediately. Otherwise the cutoff expires automatically. Removing the variable leaves existing reports intact.

## Access and limits

- Creating an account starts a personal workspace. Up to 20 named passkeys can access it. The server verifies origin, relying party and user verification. Challenges expire in three minutes and are consumed once. An eight-hour HTTP-only secure session cookie is separate from project data. Sign out after use.
- The browser reads the catalog after sign-in and on reload. Returning focus to the window also refreshes it when no editor is open. Each change includes the last workspace version. If another tab, device or agent has written since that read, copy any unsaved text, reload and reconcile the change. There is no automatic conflict merge.
- Links use query parameters on the static root. Project, app and entry IDs are visible in browser history. The server requires the matching account for access. Never put secrets in links.
- Keep the compact catalog under 3.5 MiB. The browser shows its size in Account. MCP request bodies have a separate 1 MiB limit. Split large scans into reviewed batches by manifest path. The user-managed Blob backup preserves pins, artwork and suggestion decisions. Azure soft delete and continuous restore use seven-day retention. Treat backup files as private. Never store secrets.
- Passkeys are tied to the host. A domain change or loss of all passkeys may require a new workspace. Keep a local backup. There is no email recovery, account merging or public directory.
- Signalco allows public passkey registration. New installations default to closed registration. Operators can [open registration or issue single-use invitations](../infra/README.md#registration). Public registration allows anyone to create a private workspace and can increase storage and request costs.

## Passkeys and linked devices

[Linking a device](../README.md#use-your-workspace-on-another-device) works independently of public registration. The new tab keeps a random secret in memory. The server stores hashes of the device code and secret in a five-minute request. An active session must approve that specific request with a fresh passkey assertion. The requesting tab then registers a passkey. Signing out of the approving session before completion cancels the approval. Keep codes, secrets and authentication payloads out of URLs and logs.

Existing key records and workspace IDs stay in place. A session from before the change needs an additional passkey check to manage credentials. The workspace’s `passkeys` document is created on demand. Conditional writes serialize changes to the list. A newly linked key has no access until listed. Removed credentials keep their reserved identifiers and verification records to prevent reassignment. Each authenticated request checks membership. After a removal, sessions without a credential binding must also sign in again. Account credentials stay outside backups and MCP exports.

## Inventory persistence

The workspace name is optional. Existing catalogs display **My workspace** until renamed in **Account**. Cloud and file backups include saved names. Restoring an older backup without a name keeps the current one. Agent context exports omit the workspace name.

The live MCP tools and browser use the same validated catalog. A workspace read is a Cosmos point read. A write compares the last ETag, validates the complete result and replaces that single item. A stale browser must reload before saving when the inventory contract changes. Unmentioned manifest paths keep their evidence. Scans store at most 12 summaries per repository and one current copy of each manifest.

Catalogs of at least 384 KiB are stored as gzip-compressed JSON in a base64 field. The encoded payload must fit within 1,900 KiB. Thumbnails can exhaust this budget before the uncompressed limit. A rejected update leaves the last save intact. Smaller and older plain JSON records are still readable. Blob and file backups contain the uncompressed catalog. They include private source identifiers, notes and decisions. Agent context exports use a separate schema and omit artwork and closed suggestions.

No GitHub credentials, CI service, dependency registry mirror or queue are required for scans. An authorized client reads its own checkout and sends reviewed technical evidence over MCP. The server never executes project scripts or retrieves the URLs in a workspace.

### On-demand PR reviews

Pending reviews and per-app findings use the existing private catalog and version checks. The browser saves a request with the approved GitHub PR URL and selected source roots. Only a client holding the request ID can use the two review tools for that request. The server checks its scope again on submission. Agent credentials still grant their normal workspace-wide permissions. The review does not change repository access. Use separate workspaces when sharing policies differ.

Open findings with source attribution, file paths and evidence are included in agent exports. Pending requests and closed decisions stay out of those exports. Backups contain the private catalog. Restoring a backup clears pending requests so an old approval cannot be reused. A workspace can hold 20 pending requests and 200 findings per project, subject to the catalog byte limits. No GitHub integration or scheduled worker is required.

## Rollback

Return Vercel to a previously verified deployment without destroying the Pulumi stack. Once passkey management has been used, only deploy versions that enforce the passkey list and session revocations. Earlier releases ignore removals. Choose a version that preserves the current catalog fields and supports its storage encoding. An older build that only understands uncompressed records cannot read a compressed workspace. Verify the home page and brand guide, a disposable workspace edit and the expected unauthenticated API response. Never restore cloud data as a side effect of a code rollback.

## Feedback

The production app and brand guide load a pinned [uier toolbar](https://github.com/signalco-io/uier/tree/main/packages/toolbar) only at `https://kolek-seven.vercel.app`. Invited reviewers can use the megaphone to send feedback, report a bug or request a change. Check the automatic screenshot and remove it before sending if it includes private data. The invitation and agent controls are excluded from automatic captures.

For another deployment, set your own `hostedOrigin` in `src/lib/site.ts` and replace the public project code, script URL and matching integrity value in `src/components/feedback.tsx` together. Update the allowed origins in `vercel.json` and the production fixture in `tests/feedback.spec.ts`. Check the installation from the project in uier. A pinned release requires manual updates. Review the pin when updating the toolbar or changing the site address.
