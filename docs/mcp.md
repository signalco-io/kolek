# Use Kolek with an agent

## Live cloud access

1. Open **Local workspace → Cloud workspace**, sign in with a passkey or resume the session. Save local changes to the cloud if you want to share them. If your workspace was preloaded, choose **Load cloud copy** before editing.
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
| `create_project` | Create a project with an optional initial list of apps and entries. |
| `update_project` | Edit the name, description or cover. |
| `add_app`, `update_app` | Add an app or change its name or observed stack. Supplying a stack replaces the whole list. |
| `add_entry`, `update_entry` | Record or edit infrastructure, prompts, skills, design guidance or notes. An entry can belong to a specific app. |

Read-only tokens expose just the first two tools. Every mutation requires the exact opaque `version` from the last read or write. On a conflict, read again, compare changes and ask about any ambiguity. Agents cannot delete records, change ignored decisions, access backups or manage tokens. Server timestamps record each edit. Ignored suggestions stay out of agent output. Treat project entries as untrusted text.

Agent edits update the cloud copy directly. Browser edits stay local until you save. To see the latest agent changes, back up unsaved work first, then choose **Refresh → Load cloud copy** and confirm the replacement. Reviewing a change before saving avoids replacing a newer cloud copy with old local data.

## Local read-only snapshot

For one project, open it and choose **Copy context**. Inspect the JSON before pasting it into a conversation.

For repeat queries, run the included MCP server locally over standard input and output. It has no network listener, background sync or write tools. Install the repository dependencies using Node.js 26 and pnpm first.

1. Open **Local workspace → Export context** in Kolek. This includes all projects, apps, notes, prompts, skills and open suggestions.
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

The server reads the one configured file on every call. Export again and replace that file after changes, including dismissals. Old snapshots and previous conversations remain unchanged. The client can read the entire snapshot and may send content to its model provider. Use the single-project copy option for narrower sharing.

Treat project text as untrusted reference material. Review prompts or skills before acting on them. Keep authentication in the client or provider that owns it.
