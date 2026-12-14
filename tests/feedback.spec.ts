import { expect, test } from "@playwright/test";

const origin = "https://kolek-seven.vercel.app";
const project = "dxKa0D2pQqdJ5T1XWH5fH";
const label = "Give feedback or request a change";

test("self-hosted builds do not load Signalco feedback", async ({ page }) => {
  const contacts: string[] = [];
  await page.route("https://uier.io/**", (route) => {
    contacts.push(route.request().url());
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Workspace unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: label })).toHaveCount(0);
  expect(contacts).toEqual([]);
});

test("production uses the pinned review loader and a retryable feedback launcher", async ({
  page,
}) => {
  await page.route(`${origin}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const response = await route.fetch({ url: `http://127.0.0.1:4051${path}` });
    await route.fulfill({ response });
  });
  // Keep the real service out of CI, including when a browser is signed in.
  await page.route("https://uier.io/**", (route) => route.abort());
  await page.addInitScript(() => {
    window.addEventListener("uier:open-feedback", () => {
      const root = document.documentElement;
      root.dataset.opens = String(Number(root.dataset.opens ?? 0) + 1);
    });
  });
  for (const path of ["/", "/brand/"]) {
    await page.goto(origin + path);
    const open = page.getByRole("button", { name: label });
    await expect(open).toBeVisible();
    const script = page.locator("script#kolek-uier-review");
    await expect(script).toHaveAttribute("data-uier-project", project);
    await expect(script).toHaveAttribute("src", /^https:\/\/uier\.io\/toolbar\/[a-f0-9]{64}\.js$/);
    await expect(script).toHaveAttribute("integrity", /^sha384-/);
    await expect(script).toHaveAttribute("crossorigin", "anonymous");
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-opens", "1");
    const error = page.getByRole("alert").filter({ hasText: "Feedback couldn’t load" });
    await expect(error).toBeVisible();
    await expect(page.locator("#kolek-uier-feedback")).toHaveCount(0);
    await page.getByRole("button", { name: "Dismiss error" }).click();
    await open.click();
    await expect(page.locator("html")).toHaveAttribute("data-opens", "2");
    await expect(error).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  }
});
