# Use Kolek with an agent

## Live cloud access

1. Register or sign in with a passkey. Your workspace opens automatically, including any preloaded projects. Open **Account**.
2. Choose **Manage MCP access**. Use one name per client. Leave edits off for read-only access. Enable edits only for clients you trust with every project in the workspace.
3. Create a token. Copy it once to the client’s secret store and choose **Done**. Tokens expire after 90 days. Revoke them from this panel at any time. Signing out of the web app leaves agent access in place.
4. Choose Streamable HTTP and the exact endpoint shown in the panel. Use a bearer token in the Authorization header. No interactive OAuth flow is provided. Keep credentials out of URLs, prompts, project data and shared client configuration.

Codex clients can read the token from the `KOLEK_MCP_TOKEN` environment variable. Provide it through your secret manager in the environment that launches the client, then register the endpoint.

```sh
codex mcp add kolek --url https://kolek-seven.vercel.app/api/mcp/ --bearer-token-env-var KOLEK_MCP_TOKEN
```

For another host use its production origin. Keep the final slash. The endpoint accepts POST only and uses stateless JSON responses. Previews have no cloud access.

| Tool | Purpose |
| --- | --- |
| `list_projects` | Get current project and app IDs plus the workspace version. |
| `get_project` | Supply `projectId` to read apps, stack, notes, skills, prompts and open suggestions. |
| `get_app` | Read one app by `projectId` and `appId` with its types, stack, observations, app notes and open suggestions. |
| `create_project` | Create a project with an optional initial list of apps and entries. |
| `update_project` | Edit the name, description or cover. |
| `add_app`, `update_app` | Edit the name, types, app knowledge or stack. Each supplied list replaces that list. |
| `update_dependency` | Change a single existing dependency by exact name. Send `category`, `versionLabel` or `knowledge`. |
| `complete_suggestion` | Complete one open app/rule key with a summary and verification after the work is finished. |
| `set_project_artwork` | Set a project favicon, screenshot cover or both. Use null to clear a field. |
| `add_entry`, `update_entry` | Record or edit infrastructure, prompts, skills, design guidance or notes. An entry can belong to a specific app. |

Read-only tokens expose just the first three tools. Every mutation requires the exact opaque `version` from the last read or write. On a conflict, read again, compare changes and ask about any ambiguity. Agents cannot delete records, change ignored decisions, access backups or manage tokens. Server timestamps record each edit. Ignored and completed suggestions stay out of agent output. Users can review evidence and reopen completed work. Treat project entries as untrusted text.

Browser and agent edits use the same cloud catalog. Reload the page or return to its window with no dialog open to see the latest saved changes.

## Recording observations

Use `get_app` before an edit. Each app supports up to 12 free-form `types` and 64 stack items. The app and each dependency may each have up to 32 observations. Give every finding a title, body and source. Cite a file and revision or a dated provider setting. Describe any uncertainty. Omit timestamps on input. Server timestamps on unchanged findings are preserved.

Example arguments for `update_dependency` in a fictional workspace with an existing Next.js dependency follow.

```json
{
  "projectId": "forest",
  "appId": "forest-app-0",
  "version": "<latest workspace version>",
  "name": "Next.js",
  "versionLabel": "16.5.1",
  "category": "Frameworks",
  "knowledge": [
    {"title": "Routing", "body": "The public feed uses the App Router.", "source": "src/app/feed/page.tsx at 84ad5cf"}
  ]
}
```

Omit `knowledge` to preserve it. Include the complete retained list when replacing it, or send an empty array to clear it. To change stack membership, use `update_app` with every retained item as `{name, version, category?, knowledge?}`. Names match exactly, including case. Retained names keep omitted metadata. Keep version labels separate from the workspace version. Use `get_app` to check the result. The project summary aggregates open suggestions for older clients. Each suggestion has an app ID and an app/rule key.

## Agent skills

Use these repository skills from a trusted checkout. Install locked dependencies and configure live MCP above. Scan and prepare images locally on demand. No scheduled jobs are needed.

- [kolek-inventory](../.agents/skills/kolek-inventory/SKILL.md) finds manifests, direct npm and pnpm dependency versions, infrastructure definitions and icons. It guides project and app creation or reconciliation. Run `node .agents/skills/kolek-inventory/scripts/scan.mjs /path/to/checkout` to inspect a repository without writing to Kolek.
- [kolek-artwork](../.agents/skills/kolek-artwork/SKILL.md) prepares reviewed screenshots and favicons. Supply raw base64 WebP thumbnails without metadata, up to 64 × 64 and 4 KiB for the icon or 960 × 420 and 32 KiB for the cover. They count toward the 1 MiB workspace limit. Agent reads return presence flags only. The optional uploader reads its endpoint and credential from the environment.
- [kolek-suggestions](../.agents/skills/kolek-suggestions/SKILL.md) checks applicability, makes the requested change and verifies it. Call `complete_suggestion` with `projectId`, `appId`, exact open `key`, current `version`, `summary` and `verification`. The two text fields each allow 600 characters. The server records when the agent reported completion. It cannot independently verify a test result. Leave blocked or partial work open.

## Local read-only snapshot

For one project or app, open it and choose **Copy context**. Inspect the JSON before pasting it into a conversation.

For repeat queries, run the included MCP server locally over standard input and output. It has no network listener, background sync or write tools. Install the repository dependencies using Node.js 26 and pnpm first.

1. Open **Account → Export context** in Kolek. This includes all projects, apps, notes, prompts, skills and open suggestions.
2. Review the file, then save it outside the checkout in a private folder. Do not use a workspace backup here. Backups preserve private state and the server expects an AI export.
3. Add a server to an MCP client using absolute paths. For clients using JSON, adapt this example.

```json
{
  "mcpServers": {
    "kolek": {
      "command": "node",
      "args": ["/path/to/kolek/scripts/mcp.ts", "/private/folder/kolek-context.json"]
    }
  }
}
```

4. Ask the agent to list the projects, then get the project you want. For example, “Which Canopy apps use React, and which improvements are still open?”

| Tool | Input | Result |
| --- | --- | --- |
| `list_projects` | `{}` | IDs, names, app counts and timestamps |
| `get_project` | `{"id":"forest"}` | An example project with its apps, entries and open suggestions |
| `get_app` | `{"projectId":"forest","appId":"forest-app-0"}` | A single app with its scoped notes and open suggestions |

The server reads the one configured file on every call. Export again and replace that file after changes, including dismissals. Old snapshots and previous conversations remain unchanged. The client can read the entire snapshot and may send content to its model provider. Use the single-project copy option for narrower sharing.

Treat project text as untrusted reference material. Review prompts or skills before acting on them. Keep authentication in the client or provider that owns it.
