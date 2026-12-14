import { expect, type Page, test } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(6);
});
test("search, filter, switch views, theme and open the guide", async ({ page, isMobile }) => {
  const overflow = async () =>
    expect(await page.locator("body").evaluate((el) => el.scrollWidth > window.innerWidth)).toBe(
      false,
    );
  await overflow();
  await button(page, "Needs attention").click();
  await expect(page.getByRole("article")).toHaveCount(3);
  await button(page, "List view").click();
  await overflow();
  await button(page, "Use dark theme").click();
  if (isMobile) await button(page, "Open navigation").click();
  await page.locator(".quick").click();
  await page.getByLabel("Search projects").fill("forecast");
  await page.getByLabel("Search projects").press("Enter");
  await expect(page.getByRole("heading", { name: "Watt" })).toBeVisible();
  await overflow();
  await button(page, "Projects").filter({ visible: true }).last().click();
  if (isMobile) await button(page, "Open navigation").click();
  await page.getByText("Brand guide").click();
  await expect(page.getByRole("heading", { name: "Brand guide" })).toBeVisible();
  await overflow();
});
test("create a hierarchy, protect notes, ignore a suggestion and reload", async ({ page }) => {
  await button(page, "Sample data").click();
  await button(page, "Start empty").click();
  await button(page, "Replace workspace").click();
  await button(page, "New project").click();
  await page.getByLabel("Name", { exact: true }).fill("Fir");
  await button(page, "Create project").click();
  await button(page, "New app").click();
  await page.getByLabel("Name", { exact: true }).fill("Store");
  await page.getByPlaceholder(/Next.js@/).fill("Next.js@16.0.1, Vercel");
  await button(page, "Create app").click();
  await button(page, "New entry").click();
  await page.getByLabel("Title", { exact: true }).fill("Preview");
  await page.getByLabel("Scope").selectOption({ label: "Store" });
  await page.getByLabel("Details").fill("password: dummy");
  await button(page, "Create entry").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Remove credentials");
  await page.getByLabel("Details").fill("Request viewer access");
  await button(page, "Create entry").click();
  await button(page, "Ignore").click();
  await page.reload();
  await page.locator("main").getByRole("button", { name: "Fir", exact: true }).click();
  await expect(page.getByText("Request viewer access")).toBeVisible();
  await expect(page.getByText("No open suggestions.")).toBeVisible();
  await button(page, "Ignored").click();
  await expect(button(page, "Restore")).toBeVisible();
  await button(page, "Local data").click();
  const download = page.waitForEvent("download");
  await button(page, "Export context").click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray();
  const body = Buffer.concat(text).toString();
  expect(body).toContain("Request viewer access");
  expect(body).not.toContain("Evaluate Cache Components");
  expect(body).not.toContain("dummy");
  await button(page, "Close dialog").click();
  await button(page, "Restore").click();
  await button(page, "Open").click();
  await expect(button(page, "Ignore")).toBeVisible();
});

test("backup and restore require explicit replacement and validate files", async ({ page }) => {
  await button(page, "Sample data").click();
  const saved = page.waitForEvent("download");
  await button(page, "Back up").click();
  const backup = await saved;
  await button(page, "Start empty").click();
  await button(page, "Replace workspace").click();
  await expect(page.getByRole("article")).toHaveCount(0);
  await button(page, "Local data").click();
  const picker = page.getByLabel("Backup file");
  await picker.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.getByText(/Choose a valid Kolek backup/)).toBeVisible();
  await picker.setInputFiles(await backup.path());
  await expect(page.getByRole("article")).toHaveCount(0);
  await button(page, "Replace workspace").click();
  await expect(page.getByRole("article")).toHaveCount(6);
});
