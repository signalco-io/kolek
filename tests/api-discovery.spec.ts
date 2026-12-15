import { type APIRequestContext, expect, test } from "@playwright/test";

async function discover(request: APIRequestContext, path: string) {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  expect(response.headers()["content-type"], path).toContain("application/json");
  return response.json();
}

test("public MCP discovery links each scoped tool to its complete OpenAPI schemas", async ({
  request,
}) => {
  const [manifest, alias, spec] = await Promise.all([
    discover(request, "/.well-known/mcp.json"),
    discover(request, "/mcp.json"),
    discover(request, "/openapi.json"),
  ]);
  expect(manifest).toEqual(alias);
  expect(manifest.transport).toBe("streamable-http");
  expect(spec.openapi).toBe("3.1.0");
  const origin = spec.servers[0].url;
  expect(manifest.endpoint).toBe(`${origin}/api/mcp/`);
  expect(manifest.openapi).toBe(`${origin}/openapi.json`);
  expect(manifest.authentication).toMatchObject({
    required: true,
    resource: manifest.endpoint,
    resourceMetadata: `${origin}/.well-known/oauth-protected-resource/api/mcp/`,
  });
  expect(manifest.prompts).toContainEqual(
    expect.objectContaining({ name: "update_inventory", scope: "write" }),
  );
  expect(manifest.resources).toContainEqual(
    expect.objectContaining({ uri: "kolek://guide/skills" }),
  );
  expect(manifest.tools).toContainEqual(
    expect.objectContaining({ name: "preview_suggestion", scope: "read" }),
  );
  expect(manifest.tools).toContainEqual(
    expect.objectContaining({ name: "complete_suggestion", scope: "write" }),
  );
  expect(manifest.tools).toContainEqual(
    expect.objectContaining({ name: "ignore_suggestion", scope: "write" }),
  );
  const schemas = spec.components.schemas;
  expect(schemas.ignore_suggestion_input.required.sort()).toEqual(["key", "projectId", "version"]);
  const calls = schemas.CallTool.properties.params.oneOf;
  expect(calls).toHaveLength(manifest.tools.length);
  for (const [index, tool] of manifest.tools.entries()) {
    const call = calls[index];
    expect(call.properties.name.const).toBe(tool.name);
    expect(call["x-scope"]).toBe(tool.scope);
    expect(tool.inputSchema).toBe(manifest.openapi + call.properties.arguments.$ref);
    expect(tool.outputSchema).toBe(manifest.openapi + call["x-result-schema"].$ref);
    expect(schemas[`${tool.name}_input`].type).toBe("object");
    expect(schemas[`${tool.name}_output`].type).toBe("object");
    if (tool.scope === "write") expect(schemas[`${tool.name}_input`].required).toContain("version");
  }
  expect(schemas.list_apps_input.properties.hostname.type).toBe("string");
  expect(schemas.list_projects_input.properties.query.type).toBe("string");
});

test("MCP describes initialization, errors and the public PKCE token exchange", async ({
  request,
}) => {
  const spec = await discover(request, "/openapi.json");
  const origin = spec.servers[0].url;
  const mcp = spec.paths["/api/mcp/"].post;
  const examples = mcp.requestBody.content["application/json"].examples;
  expect(examples.initialize.value.method).toBe("initialize");
  expect(examples.initialized.value).not.toHaveProperty("id");
  expect(mcp.responses[401].headers["WWW-Authenticate"]).toBeTruthy();
  expect(mcp.responses[202]).not.toHaveProperty("content");
  expect(mcp.security).toEqual([{ bearerAuth: [] }, { oauth2: ["read"] }, { oauth2: ["write"] }]);
  const oauth = spec.components.securitySchemes.oauth2.flows.authorizationCode;
  expect(oauth.authorizationUrl).toBe(`${origin}/authorize/`);
  expect(oauth.tokenUrl).toBe(`${origin}/api/token/`);
  expect(Object.keys(oauth.scopes).sort()).toEqual(["read", "write"]);
  const token = spec.paths["/api/token/"].post;
  expect(token.security).toEqual([]);
  const exchange = token.requestBody.content["application/x-www-form-urlencoded"].schema;
  expect(exchange.properties.resource.const).toBe(`${origin}/api/mcp/`);
  expect(exchange.properties.client_id.const).toBe("kolek-local");
  expect(exchange.required.sort()).toEqual([
    "client_id",
    "code",
    "code_verifier",
    "grant_type",
    "redirect_uri",
    "resource",
  ]);
});

test("the issuer, resource and OpenAPI security scheme agree", async ({ request }) => {
  const server = await discover(request, "/.well-known/oauth-authorization-server.json");
  const resource = await discover(request, "/.well-known/oauth-protected-resource.json");
  const spec = await discover(request, "/openapi.json");
  const flow = spec.components.securitySchemes.oauth2.flows.authorizationCode;
  expect(server.issuer).toBe(spec.servers[0].url);
  expect(server.authorization_endpoint).toBe(flow.authorizationUrl);
  expect(server.token_endpoint).toBe(flow.tokenUrl);
  expect(server.code_challenge_methods_supported).toEqual(["S256"]);
  expect(server.scopes_supported).toEqual(Object.keys(flow.scopes));
  expect(resource.resource).toBe(`${server.issuer}/api/mcp/`);
  expect(resource.authorization_servers).toEqual([server.issuer]);
  expect(resource.scopes_supported).toEqual(server.scopes_supported);
});
