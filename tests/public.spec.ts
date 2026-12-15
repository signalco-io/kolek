import { expect, type Page, test } from "@playwright/test";

const fitsScreen = async (page: Page) => {
  expect(await page.locator("body").evaluate((body) => body.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
};

test.describe("static public pages", () => {
  test.use({ javaScriptEnabled: false });

  test("explore example stacks and agent answers by keyboard without a workspace", async ({
    page,
  }) => {
    const api: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) api.push(request.url());
    });
    await page.goto("/");
    await page.getByRole("link", { name: "Explore examples" }).press("Enter");
    const examples = page.getByRole("region", { name: "Explore a sample workspace" });
    await expect(examples).toBeInViewport();
    for (const [name, app, version] of [
      ["Canopy", "Garden", "React 19.3.1"],
      ["Beacon", "Status page", "Node.js 24.0.0"],
      ["Orbit", "Dashboard", "Vite 8.0.0"],
    ]) {
      const card = examples.locator("details").filter({ hasText: name });
      await expect(card.getByText(app, { exact: true })).toBeHidden();
      await card.locator("summary").press("Space");
      await expect(card.getByText(app, { exact: true })).toBeVisible();
      await expect(card.getByText(version)).toBeVisible();
    }
    const questions = page.getByRole("region", { name: "Ask your agent" });
    await expect(questions.getByText(/both use React/)).toBeVisible();
    await questions.getByText("How should we label plants in Canopy?").press("Enter");
    await expect(questions.getByText(/botanical name/)).toBeVisible();
    await fitsScreen(page);
    await page.getByRole("link", { name: "Workspace access" }).press("Enter");
    await expect(page.getByRole("region", { name: "Workspace access" })).toBeInViewport();
    expect(api).toEqual([]);
  });

  test("the inventory introduction and MCP guide work without a session or scripts", async ({
    page,
  }) => {
    const api: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) api.push(url.pathname);
    });
    await page.goto("/?project=orchard-private");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(main).toContainText("open-source software inventory");
    await expect(main).toContainText("Model Context Protocol");
    const prose = (await main.locator("p").allTextContents()).join(" ").replace(/\s+/g, " ");
    expect(prose.length).toBeGreaterThan(500);
    await expect(main).not.toContainText("orchard-private");
    await expect(page.getByRole("link", { name: "Developer guide" })).toHaveAttribute(
      "href",
      "/developers/",
    );
    await expect(page.getByRole("link", { name: "Agent index" })).toHaveAttribute(
      "href",
      "/llms.txt",
    );
    await fitsScreen(page);
    await page.getByRole("link", { name: "Connect an agent" }).click();
    await expect(page).toHaveURL(/\/developers\/#setup$/);
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(
      "Kolek MCP API developer guide",
    );
    await expect(main).toContainText("Create read-only token");
    await expect(main).toContainText("/api/mcp/");
    await expect(main).toContainText("preview_suggestion");
    await expect(main).toContainText("kolek://guide/skills");
    await expect(main.getByRole("link", { name: "kolek-inventory" })).toHaveAttribute(
      "href",
      "https://github.com/signalco-io/kolek/blob/main/.agents/skills/kolek-inventory/SKILL.md",
    );
    await expect(main.getByRole("link", { name: "GitHub Issues" })).toHaveAttribute(
      "href",
      "https://github.com/signalco-io/kolek/issues",
    );
    await fitsScreen(page);
    expect(api).toEqual([]);
  });
});

test("signed-out access preserves app links and respects the registration policy", async ({
  page,
}) => {
  let registration = "invite";
  const operations: string[] = [];
  await page.route("**/api/cloud/", async (route) => {
    operations.push(route.request().postDataJSON().op);
    await route.fulfill({ status: 401, json: { registration } });
  });

  const destination = "/?project=orchard&app=weather";
  await page.goto(destination);
  const signIn = page.getByRole("button", { name: "Sign in with passkey" });
  await expect(signIn).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("link", { name: "Explore examples" }).press("Enter");
  await page.keyboard.press("Tab");
  const projects = page.getByRole("region", { name: "Explore a sample workspace" });
  await expect(projects.locator("summary").filter({ hasText: "Canopy" })).toBeFocused();
  await projects.locator("summary").filter({ hasText: "Beacon" }).click();
  await expect(page.getByText("Status page", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Workspace access" }).press("Enter");
  await expect(signIn).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(signIn).toBeFocused();
  await expect(page).toHaveURL(`${destination}#access`);
  expect(operations).toEqual(["read"]);
  const create = page.getByRole("link", { name: "Create account" });
  await expect(create).toHaveAttribute("href", `${destination}&access=register`);
  await create.click();
  await expect(page.getByLabel("Invitation code")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create passkey" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute(
    "href",
    destination,
  );
  await fitsScreen(page);
  await page.goBack();
  await expect(signIn).toBeVisible();
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  await page.getByRole("button", { name: "Add or update with AI" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Kolek MCP" })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  registration = "closed";
  await page.goto("/?access=register");
  await expect(signIn).toBeVisible();
  await expect(create).toHaveCount(0);
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  expect(operations.length).toBeGreaterThanOrEqual(2);
  expect(operations.every((op) => op === "read")).toBe(true);
});

test("the public index, structured data and Markdown alternatives agree", async ({
  page,
  request,
}) => {
  const origin = new URL(process.env.KOLEK_SITE_ORIGIN || "https://kolek-seven.vercel.app").origin;
  const text = async (path: string) => {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    return response.text();
  };
  expect(await text("/robots.txt")).toContain(`Sitemap: ${origin}/sitemap.xml`);
  const sitemap = await text("/sitemap.xml");
  expect(sitemap).not.toMatch(/<loc>[^<]*(?:\/api\/|\?)/);
  expect(await text("/llms.txt")).toContain(`[Developer guide](${origin}/developers/)`);
  const home = await text("/home.md");
  expect(home).toContain(`${origin}/#examples`);
  expect(home).toContain("Which apps would a React upgrade affect?");
  await page.route("**/api/cloud/", (route) =>
    route.fulfill({ status: 401, json: { registration: "invite" } }),
  );
  for (const [path, file] of [
    ["/", "/home.md"],
    ["/developers/", "/developers.md"],
    ["/brand/", "/brand.md"],
  ]) {
    expect(sitemap).toContain(`<loc>${origin}${path}</loc>`);
    await page.goto(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", origin + path);
    await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
      "href",
      origin + file,
    );
    expect(await text(file)).toMatch(/^# [^\n]+\n/);
    if (path === "/") {
      const product = await page
        .locator('script[type="application/ld+json"]')
        .first()
        .textContent();
      expect(JSON.parse(product ?? "")).toMatchObject({
        "@type": "SoftwareApplication",
        name: "Kolek",
        url: `${origin}/`,
      });
    }
  }
  expect(await text("/404.md")).toContain("Page not found");
  expect(await text("/404.html")).toContain("<h1>Page not found</h1>");
});
