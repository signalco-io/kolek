# Hosting and data

## Static app

Run Node.js 26 with pnpm 11.29.0, install the locked dependencies and run `pnpm build`. Any HTTPS static host can serve `out/` with directory index files. The home page and brand guide use local assets. A clean checkout needs no environment variables.

The Signalco Vercel project uses the repository root, the Other preset and [vercel.json](../vercel.json). Git integration builds main for production. The static export and [Vercel Node functions](https://vercel.com/docs/functions/runtimes/node-js) in `api/cloud.ts` and `api/mcp.ts` deploy together. They run in Dublin only on requests. GitHub Actions runs tests independently. Builds and traffic can incur charges.

## Account storage

Build with `NEXT_PUBLIC_KOLEK_CLOUD=enabled` to remove the standalone read-only preview. The [Pulumi project](../infra/README.md) creates the Azure data services in West Europe. Sign-in is available only in the configured production deployment. Keep preview and development disconnected. No custom domain or DNS is provisioned.

| Component | Responsibility |
| --- | --- |
| Browser | Renders signed-in data in memory and saves changes to the server. No local catalog. |
| Vercel function | Same-origin JSON requests, passkey verification, session checks, validation and storage calls. |
| Cosmos DB for NoSQL | One current catalog per workspace with conditional writes. Public passkey material, short-lived challenges and session records have separate document IDs. |
| Blob Storage | One explicitly saved backup per workspace, held privately in Standard LRS storage. Restoring asks before replacing the signed-in workspace. |
| [Live MCP](mcp.md) | Streamable HTTP on the production origin. A passkey session can issue and revoke per-agent credentials. Only hashes, names, scopes and expiration dates are stored in the workspace’s separate agent record. |
| Local MCP process | Reads a selected AI snapshot from disk. Cloud sessions, passkey records and ignored or completed suggestions never enter that snapshot. |

The server uses [Vercel OIDC](https://vercel.com/docs/oidc/azure) and a production-only Azure managed identity. Data access is scoped to the workspace and backup containers. Cosmos account keys, Blob shared keys and public Blob reads are disabled. The browser never receives an Azure token or signed Blob link.

[Serverless Cosmos](https://learn.microsoft.com/en-us/azure/cosmos-db/serverless) has no provisioned throughput. Reads use the partition key and ID. [Consistent indexing with all user paths excluded](https://learn.microsoft.com/en-us/azure/documentdb/documentdb-indexing-policies) allows expired authentication records to be cleaned up. Storage, requests, retention and network transfer can still cost money. There are no scheduled syncs or standing workers.

## Access and limits

- Each new discoverable passkey creates an independent personal workspace. The server verifies origin, relying party and user verification. Challenges expire in three minutes and are consumed once. An eight-hour HTTP-only secure session cookie is separate from project data. Sign out after use.
- The browser reads the catalog after sign-in and on reload. Returning focus to the window also refreshes it when no editor is open. Each change includes the last workspace version. If another tab, device or agent has written since that read, copy any unsaved text, reload and reconcile the change. There is no automatic conflict merge.
- Links use query parameters on the static root. Project, app and entry IDs are visible in browser history. The server requires the matching account for access. Never put secrets in links.
- Keep cloud requests under 1 MiB. The user-managed Blob backup preserves pins, artwork and suggestion decisions. Azure soft delete and continuous restore use seven-day retention. Treat backup files as private. Never store secrets.
- Passkeys are tied to the host. A domain change or lost passkey may require a new workspace. Keep a local backup. No email recovery, account linking or public directory exists.
- Registration is closed by default. Operators can [issue a single-use invitation](../infra/README.md#create-a-private-workspace) without opening public enrollment. Review enrollment, request limits, recovery and data deletion policy before opening registration to a wider audience.

## Rollback

Return Vercel to a previously verified deployment without destroying the Pulumi stack. Choose a version that preserves any new catalog fields. Verify the home page and brand guide, a disposable workspace edit and the expected unauthenticated API response. Never restore cloud data as a side effect of a code rollback.

## Feedback

The production app and brand guide load a pinned [uier toolbar](https://github.com/signalco-io/uier/tree/main/packages/toolbar) only at `https://kolek-seven.vercel.app`. Invited reviewers can use the megaphone to send feedback, report a bug or request a change. Check the automatic screenshot and remove it before sending if it includes private data. The invitation and agent controls are excluded from automatic captures.

For another deployment, set your own production origin, public project code, script URL and matching integrity value from the uier installation guide in `src/components/feedback.tsx`. Update the allowed origins in `vercel.json` and the production fixture in `tests/feedback.spec.ts`. Check the installation from the project in uier. A pinned release requires manual updates. Review the pin when updating the toolbar or changing the site address.
