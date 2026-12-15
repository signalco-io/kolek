import {
  LATEST_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from "@modelcontextprotocol/sdk/types.js";
import { description, inspectServer, resource, scopes } from "./mcp-discovery.ts";
import { siteOrigin } from "./site.ts";

type Schema = Record<string, unknown>;
const string = { type: "string" };
const id = { type: ["string", "integer"] };
const jsonrpc = { const: "2.0" };
const object = (properties: Schema, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
});
const array = (items: Schema) => ({ type: "array", items });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: Schema) => ({ "application/json": { schema } });
const response = (description: string, schema: Schema) => ({ description, content: json(schema) });
const request = (method: string, params: Schema) =>
  object({ jsonrpc, id, method: { const: method }, params });
const client = object({ name: string, version: string });
const text = object({ type: { const: "text" }, text: string });
const tokenUrl = `${siteOrigin}/api/token/`;
const authorizationUrl = `${siteOrigin}/authorize/`;
const token = {
  operationId: "exchangeAuthorizationCode",
  summary: "Exchange a single-use authorization code for a one-hour agent token",
  description:
    "Authorize the public client kolek-local with S256 PKCE, a random state, the MCP resource and one scope. Exchange the code within 120 seconds using the same loopback callback and resource. No client secret or refresh token.",
  security: [],
  requestBody: {
    required: true,
    content: {
      "application/x-www-form-urlencoded": {
        schema: {
          ...object({
            grant_type: { const: "authorization_code" },
            client_id: { const: "kolek-local" },
            redirect_uri: {
              type: "string",
              format: "uri",
              pattern: "^http://127\\.0\\.0\\.1:[1-9][0-9]{3,4}/callback$",
              description: "Port 1024 to 65535.",
            },
            resource: { const: resource },
            code: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$", writeOnly: true },
            code_verifier: {
              type: "string",
              pattern: "^[A-Za-z0-9._~-]{43,128}$",
              writeOnly: true,
            },
          }),
          additionalProperties: false,
        },
      },
    },
  },
  responses: {
    200: response(
      "Access granted",
      object({
        access_token: string,
        token_type: { const: "Bearer" },
        expires_in: { const: 3600 },
        scope: { enum: Object.keys(scopes) },
      }),
    ),
    400: response(
      "Invalid code, client, resource, grant or request",
      object({
        error: {
          enum: [
            "invalid_request",
            "invalid_grant",
            "invalid_client",
            "invalid_target",
            "unsupported_grant_type",
          ],
        },
      }),
    ),
    405: response("POST required", object({ error: { const: "invalid_request" } })),
    503: response("Service unavailable", object({ error: { const: "temporarily_unavailable" } })),
  },
};

export async function openApi() {
  const { info, tools, prompts, resources } = await inspectServer();
  const definitions: Schema = {};
  const calls = tools.map((tool) => {
    if (!tool.outputSchema) throw new Error(`Missing result schema for ${tool.name}`);
    definitions[`${tool.name}_input`] = tool.inputSchema;
    definitions[`${tool.name}_output`] = tool.outputSchema;
    return {
      ...object(
        { name: { const: tool.name }, arguments: ref(`${tool.name}_input`) },
        tool.inputSchema.required?.length ? ["name", "arguments"] : ["name"],
      ),
      title: tool.name,
      description: tool.description,
      "x-scope": tool.annotations?.readOnlyHint ? "read" : "write",
      "x-result-schema": ref(`${tool.name}_output`),
    };
  });
  const commands = {
    Initialize: request(
      "initialize",
      object({ protocolVersion: string, capabilities: { type: "object" }, clientInfo: client }),
    ),
    Initialized: {
      ...object({ jsonrpc, method: { const: "notifications/initialized" } }),
      not: { required: ["id"] },
    },
    ListOrPing: object(
      {
        jsonrpc,
        id,
        method: {
          enum: [
            "tools/list",
            "prompts/list",
            "resources/list",
            "resources/templates/list",
            "ping",
          ],
        },
        params: { type: "object" },
      },
      ["jsonrpc", "id", "method"],
    ),
    CallTool: request("tools/call", { oneOf: calls }),
    ReadResource: request("resources/read", object({ uri: { enum: resources.map((r) => r.uri) } })),
    GetPrompt: request("prompts/get", {
      oneOf: prompts.map((prompt) => {
        const args = prompt.arguments ?? [];
        const required = args.filter((a) => a.required).map((a) => a.name);
        return object(
          {
            name: { const: prompt.name },
            arguments: object(
              Object.fromEntries(
                args.map((a) => [a.name, { ...string, description: a.description }]),
              ),
              required,
            ),
          },
          required.length ? ["name", "arguments"] : ["name"],
        );
      }),
    }),
  };
  const error = ref("HttpError");
  const rpcError = ref("JsonRpcError");
  const schemas = {
    ...definitions,
    ...commands,
    McpRequest: { oneOf: Object.keys(commands).map(ref) },
    HttpError: object({
      error: string,
      code: string,
      message: string,
      resolution: string,
      status: { type: "integer" },
    }),
    JsonRpcError: object(
      {
        jsonrpc,
        id: { type: ["integer", "string", "null"] },
        error: object({ code: { type: "integer" }, message: string, data: {} }, [
          "code",
          "message",
        ]),
      },
      ["jsonrpc", "error"],
    ),
    McpResponse: object({
      jsonrpc,
      id,
      result: {
        anyOf: [
          object({ protocolVersion: string, serverInfo: client, capabilities: { type: "object" } }),
          object({ tools: array(object({ name: string, inputSchema: { type: "object" } })) }),
          object({ resources: array(object({ name: string, uri: string })) }),
          object({ resourceTemplates: array({ type: "object" }) }),
          object({ prompts: array(object({ name: string })) }),
          object({ contents: array(object({ uri: string, text: string })) }),
          object({ messages: array(object({ role: string, content: text })) }),
          object(
            {
              content: array(text),
              structuredContent: { anyOf: tools.map((t) => ref(`${t.name}_output`)) },
              isError: { type: "boolean" },
            },
            ["content"],
          ),
          { type: "object", maxProperties: 0 },
        ],
      },
    }),
  };
  return {
    openapi: "3.1.0",
    info: { title: "Kolek MCP API", version: info.version, description },
    servers: [{ url: siteOrigin }],
    externalDocs: { url: `${siteOrigin}/developers/` },
    paths: {
      "/api/token/": { post: token },
      "/api/mcp/": {
        post: {
          operationId: "sendMcpMessage",
          summary: "Send one MCP JSON-RPC message over stateless Streamable HTTP",
          description:
            "Send Authorization: Bearer <token>, Content-Type: application/json and Accept: application/json, text/event-stream on every POST. If supplied, Origin must match the server origin. Send initialize, then notifications/initialized. Include the negotiated MCP-Protocol-Version on subsequent messages. No session ID or batches. Maximum body size is 1 MiB. Use tools/list for the authorized subset. Check result.isError before consuming structuredContent. Writes need the latest workspace version.",
          security: [{ bearerAuth: [] }, { oauth2: ["read"] }, { oauth2: ["write"] }],
          "x-required-headers": {
            Accept: "application/json, text/event-stream",
            "Content-Type": "application/json",
          },
          parameters: [
            {
              in: "header",
              name: "MCP-Protocol-Version",
              description: "Required after initialization.",
              schema: { type: "string", enum: SUPPORTED_PROTOCOL_VERSIONS },
              example: LATEST_PROTOCOL_VERSION,
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: ref("McpRequest"),
                examples: {
                  initialize: {
                    value: {
                      jsonrpc: "2.0",
                      id: 1,
                      method: "initialize",
                      params: {
                        protocolVersion: LATEST_PROTOCOL_VERSION,
                        capabilities: {},
                        clientInfo: { name: "inventory-client", version: "1.0" },
                      },
                    },
                  },
                  initialized: { value: { jsonrpc: "2.0", method: "notifications/initialized" } },
                  discover: { value: { jsonrpc: "2.0", id: 2, method: "tools/list" } },
                  projects: {
                    value: {
                      jsonrpc: "2.0",
                      id: 3,
                      method: "tools/call",
                      params: { name: "list_projects", arguments: { limit: 10 } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: response("MCP result or JSON-RPC error", {
              oneOf: [ref("McpResponse"), rpcError],
            }),
            202: { description: "Notification accepted without a response body" },
            400: response("Invalid request or protocol version", { oneOf: [error, rpcError] }),
            401: {
              ...response("Bearer token missing or invalid", error),
              headers: {
                "WWW-Authenticate": {
                  schema: string,
                  description: "Bearer challenge with protected resource metadata.",
                },
              },
            },
            403: response("Origin denied", error),
            405: response("POST required", error),
            406: response("Accept must include JSON and event streams", rpcError),
            409: response("Workspace version conflict", error),
            413: response("Body exceeds 1 MiB", error),
            415: response("Expected application/json", rpcError),
            503: response("Service unavailable", error),
          },
        },
      },
    },
    components: {
      schemas,
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Use an agent token from Account or an OAuth access token.",
        },
        oauth2: {
          type: "oauth2",
          description:
            "Public client kolek-local. Use PKCE S256 and include resource on both requests. Choose read or write.",
          "x-resource": resource,
          "x-pkce-required": true,
          flows: { authorizationCode: { authorizationUrl, tokenUrl, scopes } },
        },
      },
    },
  };
}
