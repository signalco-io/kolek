<p align="center"><img width="66" src="public/brand/mark.svg" alt="" /></p>
<h1 align="center">Kolek</h1>
<p align="center">An open-source software inventory for people and AI agents.</p>
<p align="center"><a href="https://kolek-seven.vercel.app/">Open Kolek</a> · <a href="docs/mcp.md">Use with MCP</a> · <a href="docs/hosting.md">Self-host</a> · <a href="https://kolek-seven.vercel.app/brand/">Brand guide</a></p>

![Kolek showing six example projects with their apps, technologies and suggested improvements](docs/projects.webp)

Kolek keeps a project's apps, stack, infrastructure notes and decisions together. Start with the fictional examples or choose **Sample data → Start empty**.

- Add one project for a product and an app for each website, service or client.
- Record observed versions, for example `Next.js@16.5.1, React@19.3.1, Vercel`. Search **Technologies** to find every app using a package.
- Keep design decisions, prompts, skills and infrastructure access procedures at the project or app level. Each project, app and entry records its last update.
- Use **Suggestions** to review built-in version rules across projects. Ignoring a suggestion affects only that app and rule. Restore it from the **Ignored** view.
- Connect an agent to [live MCP](docs/mcp.md) with read-only or edit access. You can also copy project context or export a local snapshot.

## Where your data lives

Kolek saves edits in this browser by default. Use **Local workspace → Back up** before clearing browser data or changing hosts. **Restore file** validates a backup and asks before replacing your workspace.

Hosts can enable a [private cloud workspace](docs/hosting.md) with Pulumi, serverless Azure Cosmos DB and Blob Storage. Open **Local workspace → Cloud workspace** on a configured host. Use a passkey, explicitly save a cloud copy, then back up that save if desired. Changes stay local until you save. A passkey belongs to the current hostname.

Keep passwords, private keys, signed URLs and tokens out of Kolek. Record the role to request and where to request it. Some common credential formats are rejected. Free text and local JSON files are unencrypted. Treat exports as private and review them before sharing.

## Run locally

Use Node.js 26 and pnpm 11.29.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:4050](http://localhost:4050). No environment variables or cloud accounts are needed.

## Check a change

```sh
pnpm -C infra install --frozen-lockfile
pnpm -C infra test
pnpm lint
pnpm typecheck
pnpm test
export NEXT_PUBLIC_KOLEK_CLOUD=enabled
pnpm build
pnpm exec playwright install chromium --only-shell
pnpm test:e2e
```

`pnpm start` serves the production export at [localhost:4051](http://localhost:4051). Stop it before running browser tests. Setting the public flag in the test build exercises the optional interface with a virtual authenticator and an in-memory test store. It provides no access to Azure.

## Scope

This first release uses manual data entry and three example suggestion rules. Team sharing, automatic dependency discovery and live CVE feeds are future work. See the [architecture notes](docs/hosting.md) for the intended boundaries.

Released under [AGPL-3.0-only](LICENSE).
