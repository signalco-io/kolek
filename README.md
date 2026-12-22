<p align="center"><img width="66" src="public/brand/mark.svg" alt="" /></p>
<h1 align="center">Kolek</h1>
<p align="center">An open-source software inventory for people and AI agents.</p>
<p align="center"><a href="https://kolek-seven.vercel.app/">Open Kolek</a> · <a href="https://kolek-seven.vercel.app/developers/">Connect an agent</a> · <a href="docs/mcp.md">MCP reference</a> · <a href="docs/hosting.md">Self-host</a> · <a href="https://kolek-seven.vercel.app/brand/">Brand guide</a></p>

![Kolek showing six example projects with their apps, technologies and suggested improvements](docs/projects.webp)

Kolek keeps a project's apps, stack, infrastructure notes and decisions together. Choose **Create account** to register a passkey on a configured host, or **Sign in with passkey** to reopen your workspace. Anyone can [create a private workspace](https://kolek-seven.vercel.app/?access=register) on the Signalco installation without an invitation.

- On **Projects**, choose **New group** to organize several projects at once. A project can belong to multiple groups, such as **Personal** and **Small projects**. Select a group to filter the list, then choose **Edit group** to rename it, change its members or delete it. Removing a group keeps all its projects.
- Group related apps, scripts, libraries and infrastructure under one project. Add one or more repositories. Open a project’s links to visit an app or check its staging, preview and local conventions.
- Use **Apps** to search across projects by platform, technology or finding. Each app has its own lifecycle, source path, icon, links, categorized stack, knowledge and decisions.
- Use **Repositories** for revision history, scan dates, evidence, coverage gaps and per-scan changes. The oldest checks appear first. Choose **Plan a scan** for a [read-only project or workspace review](docs/mcp.md#plan-a-scan). **Technologies** groups stack items by name and version. Switch to **Packages** for direct declarations, dependency scope, requested versions and lockfile evidence. Filter by version evidence to find unresolved versions or workspace packages.
- **Services** groups services by name across projects. Expand a service to see each project’s linked apps, purpose, access instructions and source. Edits apply only to the selected project. Store reusable instructions and design guidance in **Knowledge**. Keep observed provider versions separate from client libraries and local tooling.
- Project badges count apps with open suggestions in each category. An app can appear in more than one category. Open a project to see the suggestion counts for each app.
- In **Suggestions**, filter by improvement, good practice or security level. Security suggestions appear first, from high to low. Preview a rule for a stack item or a package, or change its category in **Manage rules**. Ignore a match for one app or ask an agent with edit access to defer it. Choose **Restore** under **Ignored** to bring it back. Review an agent’s verification under **Completed**, where you can reopen an item.
- **May need an update** means a security rule covers part of the recorded version range. For example, `8.x` can include both affected and patched releases. Check the exact version in use and record it to resolve the uncertainty.
- Connect an agent to [live MCP](docs/mcp.md) with read-only or edit access. Choose **Add or update with AI** to copy a prompt for the [Kolek skills](docs/mcp.md#agent-skills), select a saved prompt or add your own instructions. Agents can refresh a repository, prepare artwork and verify improvements without putting source code in the workspace.
- The appearance follows your system by default. Choose light or dark for a browser-specific override.

### Learn from a merged PR

In **Suggestions → Learn from a PR**, enter a GitHub pull request and choose which apps to check. Select **Create review**, then give the prompt to your agent. The [PR review workflow](docs/mcp.md#learn-from-a-merged-pr) compares the change and its tests with each selected app’s code. It runs only when requested.

Review the source PR, exact file and line, evidence and exceptions. Choose **Prepare fix** for a separate coding prompt, **Defer** to revisit later or **Dismiss** to reject a finding. Restore either decision under **Ignored**. Only share details that belong in this workspace.

### Automatic security checks

The [project scanner](docs/mcp.md#installed-agent-skills) checks skill lockfiles and agent directories without running any skills. Find reviewed installs under **Technologies → Packages → Agent skills**. An app linked to a source on [JFrog’s list](https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/) gets a high-priority suggestion with [Vercel’s recovery guidance](https://vercel.com/kb/bulletin/security-bulletin-malicious-agent-skills-listed-on-skills-sh). This comparison runs locally, even with OSV off. A match identifies a recorded source. It cannot establish execution or compromise.

Open **Workspace settings → Security sources**. Exclude private registry names or scopes such as `@studio/*` before enabling **OSV**. Kolek sends eligible package names, ecosystems and exact versions to OSV after inventory updates and daily. **CISA KEV** highlights matches with known exploitation. Review the [coverage and data sent](docs/hosting.md#package-advisories) before opting in.

Existing workspaces may also have a dated, one-time CVE report in **Suggestions**. Kolek matches these versions against downloaded public data inside the service. This leaves automatic checks off. Remove the report or opt into automatic checks under **Security sources**.

Find results under **Suggestions**. Open the advisory to check applicability and available fixes. Ignore and restore individual app matches as usual. Updating the inventory to a fixed version removes the matching suggestion.

### Query from a terminal

After installing dependencies, run `node scripts/kolek.ts --authorize list_projects` to review access in your browser and run one read-only query. See the [CLI and OAuth guide](docs/mcp.md#discovery-and-local-oauth), [OpenAPI document](https://kolek-seven.vercel.app/openapi.json) and [MCP manifest](https://kolek-seven.vercel.app/.well-known/mcp.json). Keep results private.

## Use your workspace on another device

If your passkey is available there, choose **Sign in with passkey**. Otherwise, link the new browser to the same account.

1. On the new device, choose [Link this device](https://kolek-seven.vercel.app/?access=link) → **Show device code**. Keep the tab open. The code expires in five minutes.
2. On the signed-in device, open **Account → Manage passkeys → Link a device**. Enter the code, name the new passkey and choose **Approve device**. Verify with an existing passkey. Only approve a code you see on your own device.
3. On the new device, choose **Save passkey and sign in**. Save the passkey with a provider you can use there. Both devices now open the same workspace.

To add a spare on your current device, choose **Account → Manage passkeys → Add passkey**. You can rename a passkey or remove one you no longer use. To remove the passkey you signed in with, first sign in with a different one. Removal blocks all synced copies and their browser sessions on the next request. Revoke agent access separately.

## Where your data lives

Kolek opens your [private cloud workspace](docs/hosting.md) after sign-in. Edits save directly to Azure Cosmos DB. Open **Account** or select the workspace name in the sidebar to reach **Workspace settings**. Edit **Workspace name** and choose **Save name** to rename it.

On the same page you can back up the latest save to Azure Blob Storage, download a private file, restore a backup, manage MCP access or sign out. Restoring replaces the workspace after confirmation.

Kolek no longer reads or writes a browser catalog. Any old browser-only data stays untouched and is never imported automatically. Creating another account starts a separate workspace. A passkey belongs to the current hostname.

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

Inventory discovery runs on demand. An external agent can [check for stale scans](docs/mcp.md#refresh-a-repository), investigate a published advisory or optimization and propose a reusable rule. Kolek evaluates saved rules and optional package findings against recorded inventory. Advisory checks require no AI, repository access or package installation.

Released under [AGPL-3.0-only](LICENSE).
