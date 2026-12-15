import { expect, type Page, test } from "@playwright/test";

const fitsScreen = async (page: Page) => {
  expect(await page.locator("body").evaluate((body) => body.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
};

test.describe("static public pages", () => {
  test.use({ javaScriptEnabled: false });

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
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("Kolek MCP developer guide");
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
