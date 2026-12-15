import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { favicon, id, screenshot } from "../../../../src/lib/catalog.ts";

const [projectId, version, icon, cover, appId] = process.argv.slice(2);
const token = process.env.KOLEK_MCP_TOKEN;
const endpoint = new URL(process.env.KOLEK_MCP_URL);
if (
  !token ||
  endpoint.protocol !== "https:" ||
  endpoint.username ||
  endpoint.password ||
  endpoint.search ||
  endpoint.hash ||
  endpoint.pathname !== "/api/mcp/"
)
  throw new Error("Set KOLEK_MCP_TOKEN and the trusted HTTPS KOLEK_MCP_URL.");
if (
  !id.safeParse(projectId).success ||
  !version ||
  !icon ||
  !cover ||
  (appId !== undefined && (!id.safeParse(appId).success || cover !== "-" || icon === "-")) ||
  (icon === "-" && cover === "-")
)
  throw new Error(
    "Supply project ID, exact version, icon and cover paths. Use - to leave one unchanged.",
  );
async function asset(path, schema) {
  if (path === "-") return;
  const encoded = await readFile(path, "base64");
  if (!schema.safeParse(encoded).success)
    throw new Error("Invalid thumbnail. Run prepare.mjs first.");
  return encoded;
}
const args = {
  projectId,
  ...(appId ? { appId } : {}),
  version,
  favicon: await asset(icon, favicon),
  screenshot: await asset(cover, screenshot),
};
const client = new Client({ name: "kolek-artwork", version: "1.0" });
try {
  await client.connect(
    new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
    }),
  );
  const result = await client.callTool({
    name: appId ? "set_app_favicon" : "set_project_artwork",
    arguments: args,
  });
  if (result.isError) throw new Error();
  console.log(
    appId
      ? "Saved the app icon. Check get_app and review Apps."
      : "Saved artwork. Check get_project and review the card in Kolek.",
  );
} catch {
  console.error(
    "Could not confirm the save. Check the endpoint, scope and latest project version before retrying.",
  );
  process.exitCode = 1;
} finally {
  await client.close();
}
