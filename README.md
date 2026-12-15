<p align="center"><img width="66" src="public/brand/mark.svg" alt="" /></p>
<h1 align="center">Kolek</h1>
<p align="center">An open-source software inventory for people and AI agents.</p>
<p align="center"><a href="https://kolek-seven.vercel.app/">Open Kolek</a> · <a href="docs/mcp.md">Use with MCP</a> · <a href="docs/hosting.md">Self-host</a> · <a href="https://kolek-seven.vercel.app/brand/">Brand guide</a></p>

![Kolek showing six example projects with their apps, technologies and suggested improvements](docs/projects.webp)

Kolek keeps a project's apps, stack, infrastructure notes and decisions together. Choose **Create account** to register a passkey on a configured host, or **Sign in with passkey** to reopen your workspace. The Signalco installation uses invitations.

- Group related apps in a project. Use **Apps** to search across projects and filter by any classification in the inventory. An app can have several, such as Mobile and iOS.
- Open an app to review its stack by category, scoped notes and suggestions. Expand a dependency to edit its version, category and sourced observations. **Edit app** lets you change classifications, the stack list and app-wide findings. Categories and observations are free text, so agents can describe new framework features as they appear.
- Record observed versions, for example `Next.js@16.5.1, React@19.3.1, Vercel`. Search **Technologies** to find every app using a package.
- Keep design decisions, prompts, skills and infrastructure access procedures at the project or app level. Each project, app and entry records its last update.
- Use the **Suggestions** tab on an app or review all apps together in the sidebar. Ignoring a suggestion affects only that app and rule. Restore it from **Ignored**. Review agent results and verification in **Completed**, where you can reopen an item.
- Connect an agent to [live MCP](docs/mcp.md) with read-only or edit access. Use the [Kolek skills](docs/mcp.md#agent-skills) to inventory an app, set project artwork and complete suggestions. You can also copy project context or export a snapshot.

## Where your data lives

Kolek opens your [private cloud workspace](docs/hosting.md) after sign-in. Edits save directly to Azure Cosmos DB. Open **Account** to back up the latest save to Azure Blob Storage, download a private file, restore a backup, manage MCP access or sign out. Restoring replaces the workspace after confirmation.

Kolek no longer reads or writes a browser catalog. Any old browser-only data stays untouched and is never imported automatically. A preloaded invitation opens the existing cloud inventory immediately. A passkey belongs to the current hostname.

Keep passwords, private keys, signed URLs and tokens out of Kolek. Record the role to request and where to request it. Some common credential formats are rejected. Downloaded JSON files are unencrypted. Treat exports as private and review them before sharing.

## Run locally

Use Node.js 26 and pnpm 11.29.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:4050](http://localhost:4050). Choose **Explore read-only examples** on an unconfigured static host. The fictional preview requires no cloud credentials and persists nothing.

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

`pnpm start` serves the production export at [localhost:4051](http://localhost:4051). Stop it before running browser tests. The public flag disables the example preview. The browser suite tests the sign-in flow using a virtual authenticator and an in-memory store. It provides no access to Azure.

## Scope

Inventory discovery runs on demand through an agent. The three built-in improvement rules match recorded versions. Team sharing, scheduled scanning and live CVE feeds are future work. See the [architecture notes](docs/hosting.md) for the intended boundaries.

Released under [AGPL-3.0-only](LICENSE).
