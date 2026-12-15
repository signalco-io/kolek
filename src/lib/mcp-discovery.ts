import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { tools } from "../../server/mcp.ts";
import type { Store } from "../../server/store.ts";
import { siteOrigin as site } from "./site.ts";

export const description =
  "Read and maintain a private inventory of projects, apps, dependencies, services and suggestions using MCP.";

export const resource = new URL("/api/mcp/", site).href;
export const scopes = {
  read: "Read a private workspace and preview suggestions.",
  write:
    "Read and update the workspace, create or ignore suggestions and mark verified work complete.",
};

// Initialize the actual SDK server over a private memory channel. Discovery must
// stay independent of user sessions, credentials and any configured database.
export async function inspectServer() {
  const unavailable = () => {
    throw new Error("Discovery cannot access workspace storage.");
  };
  const store: Store = {
    read: unavailable,
    create: unavailable,
    replace: unavailable,
    remove: unavailable,
    upload: unavailable,
    download: unavailable,
  };
  const server = tools(store, "", true);
  const client = new Client({ name: "kolek-discovery", version: "1.0" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    const info = client.getServerVersion();
    if (!info) throw new Error("Missing MCP server metadata.");
    const inventory = await client.listTools();
    const resources = await client.listResources();
    const prompts = await client.listPrompts();
    if (inventory.nextCursor || resources.nextCursor || prompts.nextCursor)
      throw new Error("MCP discovery must include all pages.");
    return {
      info,
      tools: inventory.tools,
      prompts: prompts.prompts,
      resources: resources.resources,
    };
  } finally {
    await client.close();
    await server.close();
  }
}

export async function manifest() {
  const catalog = await inspectServer();
  const openapi = new URL("/openapi.json", site).href;
  return {
    ...catalog.info,
    description,
    transport: "streamable-http",
    endpoint: resource,
    protocolVersion: LATEST_PROTOCOL_VERSION,
    documentation: new URL("/developers/", site).href,
    openapi,
    authentication: {
      required: true,
      schemes: ["bearer", "oauth2"],
      resource,
      resourceMetadata: new URL("/.well-known/oauth-protected-resource/api/mcp/", site).href,
      authorizationServerMetadata: new URL("/.well-known/oauth-authorization-server", site).href,
      scopes,
    },
    tools: catalog.tools.map(({ name, description, annotations }) => ({
      name,
      description,
      scope: annotations?.readOnlyHint ? "read" : "write",
      inputSchema: `${openapi}#/components/schemas/${name}_input`,
      outputSchema: `${openapi}#/components/schemas/${name}_output`,
    })),
    resources: catalog.resources,
    prompts: catalog.prompts.map((p) => ({
      ...p,
      scope: p.name === "update_inventory" ? "write" : "read",
    })),
  };
}
