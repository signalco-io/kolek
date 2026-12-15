import { expect, test } from "@playwright/test";
import { hostedOrigin, policies, siteOrigin } from "../src/lib/site";

test("public documents and their navigation work without JavaScript", async ({
  browser,
  baseURL,
  viewport,
}) => {
  const page = await browser.newPage({ baseURL, viewport, javaScriptEnabled: false });
  await page.goto("/");
  const privacy = page.getByRole("link", { name: "Privacy", exact: true });
  await privacy.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(policies.privacy.path);

  const descriptions = new Set<string>();
  for (const { path, title } of Object.values(policies)) {
    await page
      .getByRole("navigation", { name: "Legal" })
      .getByRole("link", { name: title })
      .click();
    await expect(page).toHaveURL(path);
    await expect(page).toHaveTitle(`${title} · Kolek`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator('nav [aria-current="page"]')).toHaveText(title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", siteOrigin + path);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description).toBeTruthy();
    descriptions.add(description ?? "");
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(descriptions.size).toBe(Object.keys(policies).length);
  await page.close();
});

test("registration links to hosted terms and privacy without exposing workspace data", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("https://uier.io/**", (route) => route.abort());
  await page.route(`${hostedOrigin}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/cloud/") {
      requests.push(path);
      return route.fulfill({ status: 401, json: { registration: "open" } });
    }
    const response = await route.fetch({ url: `http://127.0.0.1:4051${path}` });
    await route.fulfill({ response });
  });
  await page.goto(`${hostedOrigin}/?access=register`);
  await expect(page.getByRole("button", { name: "Create passkey" })).toBeVisible();
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  const links = page.locator("form").getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute("href", policies.terms.path);
  await links.last().click();
  await expect(page).toHaveURL(hostedOrigin + policies.privacy.path);
  await expect(page.locator('a[href="mailto:kolek-privacy@signalco.io"]').first()).toBeVisible();
  await page.getByRole("link", { name: "Cookie policy", exact: true }).click();
  await expect(page.locator("main")).toContainText("__Host-kolek");
  await expect(page.locator("main")).toContainText("kolek.appearance");
  await expect(page.locator('script[src^="https://uier.io"]')).toHaveCount(0);
  expect(requests).toEqual(["/api/cloud/"]);
});

test("robots, sitemap and security contact use public URLs", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain(`Sitemap: ${siteOrigin}/sitemap.xml`);
  const sitemap = await request.get("/sitemap.xml");
  const urls = Array.from(
    (await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g),
    (match) => match[1],
  );
  const paths = [
    "/",
    "/brand/",
    "/developers/",
    ...Object.values(policies).map(({ path }) => path),
  ];
  expect(urls.sort()).toEqual(paths.map((path) => siteOrigin + path).sort());
  const security = await request.get("/.well-known/security.txt");
  expect(security.headers()["content-type"]).toContain("text/plain");
  expect(await security.text()).toContain("Contact: mailto:kolek-security@signalco.io");
  expect(await security.text()).toContain(`Canonical: ${hostedOrigin}/.well-known/security.txt`);
});
