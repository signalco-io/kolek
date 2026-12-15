#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { siteOrigin } from "../src/lib/site.ts";

const help = `Kolek · read-only MCP client
Usage: node scripts/kolek.ts [--authorize] <tool> [JSON object]
       node scripts/kolek.ts [--authorize] tools

Examples
  node scripts/kolek.ts list_projects '{"compact":true}'
  node scripts/kolek.ts --authorize list_apps '{"hostname":"app.example.com"}'

Provide KOLEK_MCP_TOKEN through a secret manager, or use --authorize for
a single interactive request. Set KOLEK_SITE_ORIGIN for your own HTTPS host.
Results on stdout contain private inventory. Keep them out of public logs.`;

const random = () => randomBytes(32).toString("base64url");
export async function localAccess(
  origin: string,
  show: (url: URL) => void,
  send: typeof fetch = fetch,
) {
  const state = random();
  const verifier = random();
  const resource = `${origin}/api/mcp/`;
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  try {
    const address = listener.address();
    if (!address || typeof address === "string") throw new Error("Missing callback address.");
    const host = `127.0.0.1:${address.port}`;
    const redirect_uri = `http://${host}/callback`;
    const client_id = "kolek-local";
    const consent = new URL("/authorize/", origin);
    consent.search = new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri,
      scope: "read",
      resource,
      state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    }).toString();
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Authorization timed out.")), 180_000);
      listener.on("request", (req, res) => {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        const p = new URLSearchParams(req.url?.slice("/callback?".length));
        if (
          req.method !== "GET" ||
          req.headers.host !== host ||
          !req.url?.startsWith("/callback?") ||
          p.get("state") !== state ||
          p.get("iss") !== origin ||
          p.size !== 3
        ) {
          res.writeHead(400).end("Invalid callback.");
          return;
        }
        clearTimeout(timer);
        const value = p.get("code");
        if (!value || !/^[a-zA-Z0-9_-]{43}$/.test(value)) {
          res.end("Access denied. Close this tab.");
          reject(new Error("Access denied."));
          return;
        }
        res.end("Return to your terminal to check the result. You can close this tab.");
        resolve(value);
      });
      show(consent);
    });
    const response = await send(new URL("/api/token/", origin), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id,
        redirect_uri,
        resource,
        code_verifier: verifier,
      }),
    });
    if (!response.ok) throw new Error("Could not exchange code.");
    const result = await response.json();
    if (
      result.scope !== "read" ||
      result.token_type !== "Bearer" ||
      typeof result.access_token !== "string"
    )
      throw new Error("Unexpected grant.");
    return result.access_token;
  } finally {
    listener.close();
    listener.closeAllConnections();
  }
}

export async function read(client: Client, tool: string, args: Record<string, unknown>) {
  const { tools } = await client.listTools();
  const readable = tools.filter((t) => t.annotations?.readOnlyHint === true);
  if (tool === "tools")
    return readable.map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    }));
  if (!readable.some((t) => t.name === tool)) throw new Error("Unknown read tool.");
  const result = await client.callTool({ name: tool, arguments: args });
  if (result.isError || !result.structuredContent) throw new Error("Read failed.");
  return result.structuredContent;
}

async function main() {
  const argv = process.argv.slice(2);
  const interactive = argv[0] === "--authorize";
  if (interactive) argv.shift();
  const [tool, raw = "{}"] = argv;
  if (!tool || tool === "--help") {
    console.log(help);
    return;
  }
  const args = JSON.parse(raw);
  if (
    argv.length > 2 ||
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    !siteOrigin.startsWith("https://")
  )
    throw new Error("Invalid arguments.");
  const token = interactive
    ? await localAccess(siteOrigin, (url) =>
        console.error(`Review this read-only request in your browser:\n${url.href}`),
      )
    : process.env.KOLEK_MCP_TOKEN;
  if (!token) throw new Error("Missing authentication.");
  const client = new Client({ name: "kolek-cli", version: "0.1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp/", siteOrigin), {
        requestInit: { redirect: "error", headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    console.log(JSON.stringify(await read(client, tool, args), null, 2));
  } finally {
    await client.close();
  }
}
if (import.meta.main)
  main().catch(() => {
    console.error(
      "Kolek read failed. Check your host, access, tool and JSON arguments. Run with --help for usage.",
    );
    process.exitCode = 1;
  });
