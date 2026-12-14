# Use Kolek with an agent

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
