import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { authenticate, manage } from "../server/agents.ts";
import { cloud } from "../server/cloud.ts";
import { token } from "../server/oauth.ts";
import { digest, random } from "../server/store.ts";
import { memory } from "./memory.ts";

const origin = "https://kolek.test";
const callback = "http://127.0.0.1:48231/callback";
test("review permission, deny or approve a local client, exchange the code and revoke access", async ({
  page,
  context,
  baseURL,
}) => {
  const { store } = memory();
  const workspace = digest("fictional");
  const secret = random();
  const verifier = random();
  const state = random();
  await store.create({
    id: "session",
    ownerId: digest(secret),
    workspace,
    expires: Date.now() + 60000,
  });
  await store.create({ id: "catalog", ownerId: workspace, data: { workspaceName: "Orchard" } });
  await context.addCookies([
    {
      name: "__Host-kolek",
      value: secret,
      url: origin,
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  const requests: string[] = [];
  await page.route(`${origin}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path !== "/api/cloud/")
      return route.fulfill({ response: await route.fetch({ url: new URL(path, baseURL).href }) });
    requests.push(req.postDataJSON().op);
    const response = await cloud(
      new Request(req.url(), {
        method: req.method(),
        headers: await req.allHeaders(),
        body: req.postData(),
      }),
      origin,
      () => store,
      undefined,
    );
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  await page.route(`${callback}**`, (r) =>
    r.fulfill({ body: "Callback complete", contentType: "text/plain" }),
  );
  const params = new URLSearchParams({
    response_type: "code",
    client_id: "kolek-local",
    redirect_uri: callback,
    scope: "write",
    resource: `${origin}/api/mcp/`,
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const url = `${origin}/authorize/?${params}`;
  await page.goto(`${url}&scope=read`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invalid authorization request");
  expect(requests).toEqual([]);
  await page.goto(url);
  await expect(page.getByText("Orchard", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow read and write" })).toBeVisible();
  await expect(page.getByText(/create or ignore suggestions/)).toBeVisible();
  expect(requests).toEqual(["authorization_session"]);
  await page.getByRole("button", { name: "Deny" }).click();
  await page.waitForURL(`${callback}**`);
  const denied = new URL(page.url()).searchParams;
  expect(denied.get("error")).toBe("access_denied");
  expect(denied.has("code")).toBe(false);
  expect(denied.get("state")).toBe(state);
  params.set("scope", "read");
  await page.goto(`${origin}/authorize/?${params}`);
  await expect(page.getByText("Orchard", { exact: true })).toBeVisible();
  await expect(page.getByText(/create or ignore suggestions/)).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Allow read-only access" }).click();
  await page.waitForURL(`${callback}**`);
  const approved = new URL(page.url()).searchParams;
  expect(approved.get("state")).toBe(state);
  expect(approved.get("iss")).toBe(origin);
  expect(requests).toEqual(["authorization_session", "authorization_session", "authorize"]);
  const result = await token(
    new Request(`${origin}/api/token/`, {
      method: "POST",
      body: new URLSearchParams({
        code: approved.get("code") ?? "",
        grant_type: "authorization_code",
        redirect_uri: callback,
        resource: `${origin}/api/mcp/`,
        client_id: "kolek-local",
        code_verifier: verifier,
      }),
    }),
    origin,
    () => store,
  );
  expect(result.status).toBe(200);
  const bearer = (await result.json()).access_token;
  expect(await authenticate(store, bearer, undefined, `${origin}/api/mcp/`)).toEqual({
    owner: workspace,
    write: false,
  });
  const { agents } = await manage(store, workspace, { op: "agents" });
  await manage(store, workspace, { op: "revoke_agent", id: agents[0].id });
  await expect(authenticate(store, bearer, undefined, `${origin}/api/mcp/`)).rejects.toThrow();
});
