import { expect, type Page, test } from "@playwright/test";
import { suggestions } from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const account = (page: Page) => page.getByRole("link", { name: "Account", exact: true });
test.beforeEach(async ({ page }, info) => {
  let data = structuredClone(sample);
  if (info.title.startsWith("create a hierarchy")) data.projects = [];
  if (info.title.startsWith("partial security")) {
    for (const [i, version] of ["8.x", "8.4.2", "8.4.3", "7.x"].entries())
      data.projects[0].apps[i].stack = [{ name: "Example Runtime", version }];
  }
  if (info.title.startsWith("suggestion categories")) {
    const updatedAt = data.projects[0].updatedAt;
    data.projects[0].links = [
      { environment: "Production", url: "https://garden.example/", updatedAt },
    ];
    data.rules = (["security-low", "security-high", "security-medium"] as const).map(
      (category) => ({
        id: category,
        category,
        title: `Review ${category} advisory`,
        technology: "Next.js",
        range: "*",
        body: "Verify the affected version.",
        updatedAt,
      }),
    );
  }
  if (info.title.startsWith("review")) {
    const p = data.projects[0];
    p.completed = [
      {
        key: suggestions(p)[0].key,
        summary: "Updated page caching",
        verification: "Navigation checks passed",
        completedAt: new Date().toISOString(),
      },
    ];
  }
  if (info.title.startsWith("repository evidence") || info.title.startsWith("project search"))
    exampleScan(data.projects[0]);
  if (info.title.startsWith("service icons")) {
    const project = data.projects[0];
    exampleScan(project);
    const [service] = project.services ?? [];
    project.services = [
      ["Anthropic", "AI"],
      ["Google Play Console", "Distribution"],
      ["Azure Key Vault", "Configuration"],
      ["Microsoft Azure Database for PostgreSQL", "Database"],
      ["Field Mail", "Email"],
      ["Field Tools", "Custom"],
    ].map(([name, category], index) => ({ ...service, id: `service-${index}`, name, category }));
  }
  if (info.title.startsWith("grouped services")) {
    const [canopy, mesa, beacon] = data.projects;
    exampleScan(canopy);
    const maps = {
      name: "field maps",
      category: "Location",
      purpose: "Find a studio.",
      access: "Ask the studio manager.",
      source: "studio/map.ts",
      updatedAt: mesa.updatedAt,
      appIds: [],
    };
    mesa.services = [{ ...maps, id: "studio-map" }];
    beacon.services = [
      { ...maps, id: "status-map", name: "Field Maps", appIds: beacon.apps.map((a) => a.id) },
      { ...maps, id: "status-mail", name: "Field Mail", category: "Email" },
    ];
  }
  let version = 1;
  await page.context().route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op === "read")
      return route.fulfill({
        json: { sessionId: "test", expires: Date.now() + 3600000, version: String(version), data },
      });
    expect(cmd.op).toBe("write");
    expect(route.request().headers()["x-kolek-session"]).toBe("test");
    if (cmd.version !== String(version))
      return route.fulfill({ status: 409, json: { error: "conflict" } });
    data = cmd.data;
    await route.fulfill({
      json: { version: String(++version), updatedAt: new Date().toISOString() },
    });
  });
  await page.goto("/");
  await expect(button(page, "New project")).toBeVisible();
});
test("the home logo loads eagerly", async ({ page }) => {
  await expect(page.locator('a[aria-label="Kolek home"] img')).toHaveAttribute("loading", "eager");
});

test("the home page shares an absolute URL for the public mark", async ({ page }) => {
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /^https:\/\/[^/]+\/brand\/mark\.png$/,
  );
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
  await page.getByLabel("Theme", { exact: true }).selectOption("dark");
  if (isMobile) await button(page, "Open navigation").click();
  await page.locator(".quick").click();
  await page.getByLabel("Search projects").fill("forecast");
  await page.getByLabel("Search projects").press("Enter");
  await expect(page.getByRole("heading", { name: "Watt" })).toBeVisible();
  await overflow();
  await page
    .getByRole("link", { name: "Projects", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  if (isMobile) await button(page, "Open navigation").click();
  await page.getByText("Brand guide").click();
  await expect(page.getByRole("heading", { name: "Brand guide" })).toBeVisible();
  await overflow();
});
test("group projects in bulk, combine filters and remove a group without losing projects", async ({
  page,
}) => {
  const cards = page.getByRole("article");
  const checkbox = (name: string) => page.getByRole("checkbox", { name, exact: true });
  await button(page, "New group").press("Enter");
  const name = page.getByLabel("Group name", { exact: true });
  await name.fill("  Side projects  ");
  await name.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Select at least one");
  await expect(
    page.getByRole("group", { name: "Projects", exact: true }),
  ).toHaveAccessibleDescription("Select at least one project.");
  await expect(name).toHaveAccessibleDescription("");
  await checkbox("Canopy").press("Space");
  await checkbox("Beacon").check();
  await button(page, "Create group").press("Enter");
  await expect(button(page, "Side projects")).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(2);
  await button(page, "Pinned").click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Canopy");
  await button(page, "List view").click();
  await button(page, "All projects").click();
  await button(page, "Edit Canopy").click();
  await expect(checkbox("Side projects")).toBeChecked();
  await page.getByLabel("New group name").fill("Personal");
  await button(page, "Save changes").click();
  await expect(button(page, "Personal")).toBeVisible();
  await page.reload();
  await expect(cards).toHaveCount(6);
  await page.getByLabel("Filter projects").fill("personal");
  await expect(cards).toHaveCount(1);
  await page.getByLabel("Filter projects").clear();
  await button(page, "Ungrouped").click();
  await expect(cards).toHaveCount(4);
  await button(page, "Side projects").click();
  await button(page, "Edit group").click();
  await name.fill("PERSONAL");
  await button(page, "Save changes").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("already exists");
  await name.fill("Prototypes");
  await checkbox("Mesa").check();
  await button(page, "Save changes").click();
  await expect(button(page, "Prototypes")).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(3);
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  await button(page, "Edit group").click();
  await button(page, "Delete group").click();
  await button(page, "Delete").click();
  await expect(cards).toHaveCount(6);
  await expect(button(page, "Prototypes")).toHaveCount(0);
  await button(page, "Personal").click();
  await expect(cards).toHaveCount(1);
  await button(page, "New project").click();
  await expect(checkbox("Personal")).toBeChecked();
  await page.getByLabel("Name", { exact: true }).fill("Fern");
  await button(page, "Create project").click();
  await expect(page.getByRole("heading", { name: "Fern" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Personal", { exact: true })).toBeVisible();
});

test("create a hierarchy, protect notes, ignore a suggestion and reload", async ({ page }) => {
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
  await page.getByRole("link", { name: /Store · 1 open suggestion/ }).click();
  await button(page, "Ignore").click();
  await expect(page.getByText("No open suggestions.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Store" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kolek.workspace.v1"))).toBeNull();
  await page.locator(".app-tabs").getByText("Knowledge").click();
  await expect(page.getByText("Request viewer access")).toBeVisible();
  await page.locator(".app-tabs").getByText("Suggestions").click();
  await expect(page.getByText("No open suggestions.")).toBeVisible();
  await button(page, "Ignored").click();
  await expect(button(page, "Restore")).toBeVisible();
  await account(page).click();
  const download = page.waitForEvent("download");
  await button(page, "Export context").click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray();
  const body = Buffer.concat(text).toString();
  expect(body).toContain("Request viewer access");
  expect(body).not.toContain("Evaluate Cache Components");
  expect(body).not.toContain("dummy");
  await page.goBack();
  await button(page, "Restore").click();
  await expect(button(page, "Restore")).toHaveCount(0);
  await button(page, "Open").click();
  await expect(button(page, "Ignore")).toBeVisible();
});

test("workspace settings support keyboard navigation, validation and persistent renames", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await button(page, "Open navigation").click();
  const sidebar = page.getByRole("link", { name: /Account & MCP/ });
  await expect(sidebar).toHaveAttribute("href", "/?section=Settings");
  await sidebar.press("Enter");
  await expect(page).toHaveURL("/?section=Settings");
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(account(page)).toHaveAttribute("aria-current", "page");
  const input = page.getByLabel("Workspace name");
  await expect(input).toHaveValue("My workspace");
  await input.fill("   ");
  await expect(button(page, "Save name")).toBeDisabled();
  await input.fill("password: dummy");
  await input.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Remove credentials");
  const name = "Cloudberry".repeat(7);
  await input.fill(` ${name} `);
  await input.press("Enter");
  await expect(page.getByText("Workspace name saved.")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("article")).toHaveCount(6);
  await page.goForward();
  await page.reload();
  await expect(input).toHaveValue(name);
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
  if (isMobile) await button(page, "Open navigation").click();
  await expect(sidebar).toContainText(name);
  expect(await page.locator("aside").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("a conflicting workspace rename keeps the draft and the newer saved name", async ({
  page,
}) => {
  await account(page).click();
  const input = page.getByLabel("Workspace name");
  await input.fill("First draft");
  const other = await page.context().newPage();
  await other.goto("/?section=Settings");
  await other.getByLabel("Workspace name").fill("Cloudberry");
  await button(other, "Save name").click();
  await expect(other.getByText("Workspace name saved.")).toBeVisible();
  await other.close();
  await button(page, "Save name").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("workspace changed");
  await expect(input).toHaveValue("First draft");
  await page.reload();
  await expect(input).toHaveValue("Cloudberry");
});

test("backup and restore require explicit replacement and validate files", async ({ page }) => {
  await account(page).click();
  const input = page.getByLabel("Workspace name");
  await input.fill("Cloudberry");
  await button(page, "Save name").click();
  await expect(page.getByText("Workspace name saved.")).toBeVisible();
  const saved = page.waitForEvent("download");
  await button(page, "Back up").click();
  const backup = await saved;
  await input.fill("Orchard");
  await button(page, "Save name").click();
  await expect(page.getByText("Workspace name saved.")).toBeVisible();
  await page.getByLabel("Backup file").setInputFiles({
    name: "empty.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, sample: false, projects: [] })),
  });
  await button(page, "Replace workspace").click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("article")).toHaveCount(0);
  await account(page).click();
  await expect(input).toHaveValue("Orchard");
  const picker = page.getByLabel("Backup file");
  await picker.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.getByText(/Choose a valid Kolek backup/)).toBeVisible();
  await picker.setInputFiles(await backup.path());
  await expect(page.getByRole("dialog")).toContainText("name will change to Cloudberry");
  await button(page, "Replace workspace").click();
  await expect(page.getByRole("article")).toHaveCount(6);
  await account(page).click();
  await expect(input).toHaveValue("Cloudberry");
});

test("review agent evidence and reopen a completed suggestion", async ({ page, isMobile }) => {
  if (isMobile) await button(page, "Open navigation").click();
  await page.getByRole("link", { name: /^Suggestions/ }).click();
  await button(page, "Completed").click();
  await expect(page.getByText("Updated page caching")).toBeVisible();
  await expect(page.getByText(/Navigation checks passed/)).toBeVisible();
  await button(page, "Reopen").click();
  await expect(page.getByText("No completed suggestions.")).toBeVisible();
  await page.reload();
  await button(page, "Open").click();
  await expect(button(page, "Ignore")).toHaveCount(4);
});
test("deep links, history, icons and app details", async ({ page }) => {
  const link = page.getByRole("main").getByRole("link", { name: "Canopy" });
  await expect(link).toHaveAttribute("href", "/?project=forest");
  await expect(page.locator('.card [data-stack="nextdotjs"]').first()).toBeVisible();
  await button(page, "Pinned").click();
  await link.click();
  await expect(page).toHaveURL(/project=forest$/);
  await page.locator(".app-line .row").first().click();
  await expect(page).toHaveURL(/app=forest-app-0$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Garden" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(button(page, "Pinned")).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Canopy" })).toBeVisible();
  await page.getByRole("link", { name: /Preview access/ }).click();
  await button(page, "Close dialog").click();
  await expect(page).toHaveURL(/project=forest$/);
});
test("conflicting changes keep the draft visible without overwriting newer edits", async ({
  page,
}) => {
  await button(page, "Edit Canopy").click();
  await page.getByLabel("Name", { exact: true }).fill("My unsaved draft");
  const other = await page.context().newPage();
  await other.goto("/");
  await button(other, "Edit Canopy").click();
  await other.getByLabel("Name", { exact: true }).fill("Newer name");
  await button(other, "Save changes").click();
  await expect(button(other, "Edit Newer name")).toBeVisible();
  await other.close();
  await button(page, "Save changes").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("workspace changed");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("My unsaved draft");
  await page.reload();
  await expect(button(page, "Edit Newer name")).toBeVisible();
});

test("app classifications, sourced findings and stack edits survive reload", async ({ page }) => {
  await page.goto("/?project=forest&app=forest-app-0");
  const next = page.locator("details").filter({ hasText: "Next.js" });
  await next.locator("summary").click();
  await next.getByText("Edit dependency").click();
  await page.getByLabel("Category").fill("Rendering");
  await button(page, "Add observation").click();
  await page.getByLabel("Topic").fill("Route strategy");
  await page.getByLabel("Finding").fill("Streams the public feed");
  await page.getByLabel("Source").fill("src/feed.tsx");
  await button(page, "Save changes").click();
  await expect(page.getByRole("heading", { name: "Rendering" })).toBeVisible();
  await button(page, "Edit app").click();
  await page.getByLabel(/App types/).fill("Web app, Tablet");
  const input = page.getByPlaceholder(/Next.js@/);
  await input.fill((await input.inputValue()).replace("16.5.1", "16.5.2"));
  await button(page, "Save changes").click();
  await expect(page.getByText("Tablet")).toBeVisible();
  await page.reload();
  await expect(next.locator("code")).toHaveText("16.5.2");
  await next.locator("summary").click();
  await expect(next).toContainText("Streams the public feed");
  await expect(next).toContainText("src/feed.tsx");
  await page.goto("/?section=Apps");
  await page.getByLabel("App type").selectOption("Tablet");
  await expect(page.locator(".app-line")).toHaveCount(1);
  await page.reload();
  await expect(page.getByLabel("App type")).toHaveValue("Tablet");
  await page.getByLabel("Search apps").fill("Streams the public feed");
  await expect(page.locator(".app-line")).toContainText("Garden");
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
test("system theme follows the OS and manual overrides persist", async ({ page }) => {
  const theme = page.getByLabel("Theme", { exact: true });
  await expect(theme).toHaveValue("system");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 26, 27)");
  await theme.selectOption("light");
  await page.reload();
  await expect(theme).toHaveValue("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await theme.selectOption("system");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 26, 27)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
test("project shortcuts, environment notes and customized agent prompts", async ({ page }) => {
  await button(page, "Add or update with AI").click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Project", { exact: true }).selectOption("forest");
  await modal.getByLabel("Your instructions").fill("Include the new app");
  const prompt = modal.getByLabel("Review before copying");
  await expect(prompt).toHaveValue(/kolek-inventory/);
  await expect(prompt).toHaveValue(/Include the new app/);
  await modal.getByRole("checkbox").uncheck();
  await expect(prompt).not.toHaveValue(/kolek-inventory/);
  await button(page, "Close dialog").click();
  await button(page, "Edit Canopy").click();
  await button(page, "Add link").click();
  await modal.getByLabel("Environment", { exact: true }).fill("Production");
  await modal.getByLabel("URL", { exact: true }).fill("https://garden.example/");
  await button(page, "Add link").click();
  await modal.getByLabel("Environment", { exact: true }).last().fill("Preview");
  await modal.getByLabel("Notes or URL convention").last().fill("Use the branch deployment.");
  await button(page, "Save changes").click();
  await expect(page.getByRole("link", { name: /Open Canopy/ })).toHaveAttribute(
    "href",
    "https://garden.example/",
  );
  await page.reload();
  await button(page, "Links for Canopy").click();
  await expect(modal).toContainText("Use the branch deployment.");
  await button(page, "Close dialog").click();
  await page.goto("/?project=forest");
  const production = page.getByRole("link", { name: "https://garden.example/" });
  const preview = page.getByText("Use the branch deployment.");
  await expect(production).toBeVisible();
  await expect(preview).toBeHidden();
  await page.getByText("More environments").press("Enter");
  await expect(preview).toBeVisible();
  await expect(production).toHaveCount(1);
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
});
test("suggestion categories prioritize open security matches and retain per-app decisions", async ({
  page,
}) => {
  const card = page.getByRole("article").filter({ hasText: "Canopy" });
  const badges = card.locator(".suggestion-badge");
  const labels = ["High", "Medium", "Low", "Improvement", "Good practice"];
  await expect(badges).toContainText(labels);
  await expect(card.getByRole("img", { name: /Security · High · 1 app/ })).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.getByLabel("Theme", { exact: true }).selectOption(theme);
    const colors = await badges.evaluateAll((items) =>
      items.map((item) => getComputedStyle(item).color),
    );
    expect(new Set(colors).size).toBe(5);
  }
  await button(page, "List view").click();
  await expect(badges.first()).toBeVisible();
  await expect(badges).toContainText(labels);
  expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await card.getByRole("link", { name: "Canopy", exact: true }).click();
  const link = page.getByRole("link", { name: /Garden · 5 open suggestions/ });
  await expect(link.locator(".suggestion-badge")).toContainText(labels);
  await link.click();
  const groupBadges = page.locator(".rule-head .suggestion-badge");
  await expect(groupBadges).toHaveText([
    "Security · High",
    "Security · Medium",
    "Security · Low",
    "Improvement",
    "Good practice",
  ]);
  await page.getByLabel("Filter by category").selectOption("security-high");
  await expect(groupBadges).toHaveText(["Security · High"]);
  await button(page, "Ignore").click();
  await expect(groupBadges).toHaveCount(0);
  await page.goto("/");
  await expect(badges).toHaveCount(4);
  await expect(badges.first()).toContainText(labels[1]);
  await page.goto("/?section=Suggestions");
  await button(page, "Manage rules").click();
  const category = page.getByLabel("Category for Review security-high advisory");
  await category.selectOption("good-practice");
  await expect(category).toHaveValue("good-practice");
  await button(page, "Close dialog").click();
  await button(page, "Ignored").click();
  await page.reload();
  await expect(groupBadges).toHaveText(["Good practice"]);
  await button(page, "Restore").click();
  await expect(groupBadges).toHaveCount(0);
  await page.goto("/");
  await expect(badges).toHaveCount(4);
  await expect(badges.last().locator("b")).toHaveText("1");
  await page.goto("/?section=Apps");
  await expect(link.locator('[data-category="good-practice"] b')).toHaveText("2");
});
test("partial security matches prompt a version check and respect ignore and restore", async ({
  page,
}) => {
  await page.goto("/?section=Suggestions");
  await button(page, "New suggestion").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Review runtime patch");
  await dialog.getByLabel("Recommendation").fill("Check this release.");
  await dialog.getByLabel("Technology").fill("Example Runtime");
  await dialog.getByLabel("Version range").fill(">=8 <8.4.3");
  const preview = dialog.locator(".rule-preview");
  await expect(preview).toContainText("1 matching app");
  await expect(preview).not.toContainText("Garden");
  await dialog.getByLabel("Category").selectOption("security-high");
  await expect(preview).toContainText("1 app may need an update");
  await expect(preview).toContainText("Canopy / Garden");
  await button(page, "Create suggestion").click();
  const group = page.locator(".rule-group").filter({ hasText: "Review runtime patch" });
  const rows = group.locator(".suggestion");
  await expect(rows).toHaveCount(2);
  const warning = rows.filter({ hasText: "May need an update." });
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText("Example Runtime 8.x");
  await expect(warning).toContainText("Check the exact version");
  await warning.getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Garden", exact: true })).toBeVisible();
  await expect(warning).toBeVisible();
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
  await warning.getByRole("button", { name: "Ignore" }).click();
  await expect(warning).toHaveCount(0);
  await page.reload();
  await expect(warning).toHaveCount(0);
  await button(page, "Ignored").click();
  await expect(warning).toBeVisible();
  await button(page, "Restore").click();
  await button(page, "Open").click();
  await expect(warning).toBeVisible();
});

test("grouped technology and suggestion views keep decisions per app", async ({ page }) => {
  await page.goto("/?section=Technologies");
  const pg = page.locator(".tech-group").filter({ hasText: "PostgreSQL" });
  await expect(pg).toHaveCount(1);
  await pg.locator("summary").click();
  await expect(pg.getByRole("link", { name: /Canopy/ })).toHaveCount(2);
  await page.goto("/?section=Suggestions");
  await button(page, "New suggestion").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Plan storage checks");
  await dialog.getByLabel("Recommendation").fill("Review pool size.");
  await expect(dialog.getByLabel("Category")).toHaveValue("improvement");
  await dialog.getByLabel("Category").selectOption("security-medium");
  await dialog.getByLabel("Technology").fill("PostgreSQL");
  await dialog.getByLabel("Version range").fill(">=17");
  await expect(dialog).toContainText("4 matching apps");
  await button(page, "Create suggestion").click();
  const group = page.locator(".rule-group").filter({ hasText: "Plan storage checks" });
  await expect(group).toHaveCount(1);
  await expect(group.locator(".suggestion-badge")).toHaveText("Security · Medium");
  const search = page.getByLabel("Filter suggestions");
  await search.fill("Canopy");
  await expect(group.getByRole("button", { name: "Ignore" })).toHaveCount(2);
  await search.fill("NoSuchSuggestion");
  await expect(page.getByText("No matching suggestions.")).toBeVisible();
  await search.clear();
  await expect(group.getByRole("button", { name: "Ignore" })).toHaveCount(4);
  await group.getByRole("button", { name: "Ignore" }).first().click();
  await expect(group).toContainText("3 apps");
  await page.reload();
  await expect(group.getByRole("button", { name: "Ignore" })).toHaveCount(3);
  await button(page, "Manage rules").click();
  await button(page, "Pause").click();
  await expect(button(page, "Resume")).toBeVisible();
  await button(page, "Close dialog").click();
  await expect(group).toHaveCount(0);
});
test("service icons prefer logos and product symbols before category and generic icons", async ({
  page,
}) => {
  await page.goto("/?section=Services");
  const icon = (name: string) =>
    page.locator(".service summary").filter({ hasText: name }).locator(".tech-icon");
  await expect(icon("Anthropic")).toHaveAttribute("data-stack", "anthropic");
  await expect(icon("Google Play Console")).toHaveAttribute("data-stack", "googleplay");
  await expect(icon("Azure Key Vault")).toHaveClass(/lucide-key-round/);
  await expect(icon("Azure Database for PostgreSQL")).toHaveAttribute("data-stack", "postgresql");
  await expect(icon("Field Mail")).toHaveClass(/lucide-mail/);
  await expect(icon("Field Tools")).toHaveClass(/lucide-boxes/);
  await expect(page.locator('.service summary .tech-icon[aria-hidden="true"]')).toHaveCount(6);
  await page.goto("/?project=forest");
  await expect(icon("Google Play Console")).toBeVisible();
  await expect(icon("Field Mail")).toHaveClass(/lucide-mail/);
});

test("grouped services filter and edit individual project records", async ({ page }) => {
  await page.goto("/?section=Services");
  const search = page.getByLabel("Search services");
  const summary = page.locator(".service summary");
  await expect(summary.locator("strong")).toHaveText(["Field Mail", "Field Maps"]);
  await expect(page.locator(".heading")).toContainText("2 of 2");
  const maps = page.locator(".service").filter({ hasText: "Field Maps" });
  await expect(maps.locator("summary")).toContainText("3 projects · Location · Maps");
  await expect(maps.locator("summary")).toContainText("4 apps");
  await maps.locator("summary").press("Enter");
  await expect(maps.getByRole("link", { name: "Garden" })).toBeVisible();
  const studio = maps.locator(".service-body").filter({ hasText: "Mesa" });
  await expect(studio).toContainText("Location · Project-wide");
  await button(page, "Edit service for Mesa").click();
  await page.getByLabel("Purpose").fill("Locate a meeting room.");
  await button(page, "Save changes").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await search.fill("field maps");
  await expect(page.locator(".heading")).toContainText("1 of 2");
  await summary.click();
  await expect(studio).toContainText("Locate a meeting room.");
  await expect(maps.getByText("Find a studio.")).toHaveCount(1);
  await search.fill("Garden");
  await expect(summary).toContainText("Canopy · Maps");
  await expect(summary).toContainText("1 app");
  await expect(maps.locator(".service-body")).toHaveCount(1);
  await search.fill("no such service");
  await expect(page.getByText("No matching services.")).toBeVisible();
});

test("repository evidence, package usage and a service survive app edits and navigation", async ({
  page,
}) => {
  await page.goto("/?section=Repositories");
  await page.getByLabel("Search repositories").fill("field-guide");
  await page.locator(".repository > summary").click();
  await expect(page.getByText(/hosting runtime still needs/)).toBeVisible();
  await page.getByText("Manifests (1)").click();
  await expect(page.locator(".manifest-source").first()).toContainText("pnpm-lock");
  await page.goto("/?section=Technologies&tab=Packages");
  await page.getByLabel("Filter packages").fill("field-maps");
  await page.locator(".tech-group summary").click();
  await expect(page.locator(".package-uses")).toContainText("locked");
  await page.getByRole("link", { name: "Canopy / Garden" }).click();
  await button(page, "Edit app").click();
  await page.getByLabel("Name", { exact: true }).fill("Field app");
  await button(page, "Save changes").click();
  await expect(page.locator(".source-link")).toContainText("apps/guide");
  await page.reload();
  await page.getByRole("link", { name: /^Packages/ }).click();
  await expect(page.locator(".tech-group")).toContainText("field-maps");
  await page.goto("/?project=forest");
  await button(page, "New service").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Email delivery");
  await dialog.getByLabel("Category").fill("Communication");
  await dialog.getByLabel("Source").fill("infra/mail.tf");
  await dialog.getByLabel("Purpose").fill("Deliver notifications");
  await dialog.getByLabel("Access procedure").fill("Ask for viewer access");
  await dialog.getByLabel("Field app").check();
  await button(page, "Create service").click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/?section=Services");
  await page.getByLabel("Search services").fill("Communication");
  await page.locator(".service summary").click();
  await expect(page.getByText("Deliver notifications")).toBeVisible();
  await page.getByRole("link", { name: "Field app" }).click();
  await expect(page.locator(".service-list")).toContainText("Email delivery");
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
});

test("project search and knowledge include technology evidence and provider links", async ({
  page,
}) => {
  const filter = page.getByLabel("Filter projects");
  await filter.fill("field-maps");
  await expect(page.getByRole("article")).toHaveCount(1);
  await filter.fill("Field Maps");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("main").getByRole("link", { name: "Canopy", exact: true }).click();
  await page.locator(".app-line .row").first().click();
  await page.locator(".env-summary summary").click();
  await expect(page.locator(".env-summary")).toContainText(
    "Open the preview from the pull request.",
  );
  const item = page.locator("details.dependency").filter({ hasText: "Next.js" });
  await item.locator("summary").click();
  await item.getByText("Edit dependency").click();
  await button(page, "Add observation").click();
  await page.getByLabel("Topic").fill("Export evidence");
  await page.getByLabel("Finding").fill("The docs build exports static pages.");
  await page.getByLabel("Source").fill("apps/docs/next.config.ts");
  await button(page, "Save changes").click();
  await page.locator(".app-tabs").getByText("Knowledge").click();
  await expect(page.getByText("Export evidence")).toBeVisible();
  await page.goto("/?section=Knowledge");
  await page.getByLabel("Knowledge category").selectOption("Finding");
  await page.getByLabel("Search knowledge").fill("apps/docs/next.config.ts");
  await page.locator(".finding summary").click();
  await expect(page.getByText("Source · apps/docs/next.config.ts")).toBeVisible();
  await page.locator(".finding a").click();
  await expect(page).toHaveURL(/app=forest-app-0/);
  await page.goBack();
  await expect(page.getByLabel("Knowledge category")).toHaveValue("Finding");
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
});

test("repository evidence review is read-only and version filters survive browser navigation", async ({
  page,
}) => {
  await page.goto("/?section=Repositories");
  await button(page, "Plan a scan").click();
  const dialog = page.getByRole("dialog");
  const prompt = dialog.getByLabel("Review before copying");
  await expect(prompt).toHaveValue(/read-only/);
  await expect(prompt).toHaveValue(/revisions.mjs/);
  await expect(prompt).toHaveValue(/skills-lock\.json/);
  await expect(prompt).toHaveValue(/list_packages with grouped:true/);
  await expect(prompt).not.toHaveValue(/record_scan/);
  await expect(dialog.getByLabel("Saved prompt")).toHaveCount(0);
  await dialog.getByLabel("Project", { exact: true }).selectOption("forest");
  await expect(prompt).toHaveValue(/projectId forest/);
  await dialog.getByRole("checkbox").uncheck();
  await expect(prompt).not.toHaveValue(/revisions.mjs/);
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
  await button(page, "Close dialog").click();
  await page.getByLabel("Scan coverage").selectOption("Earlier manifests");
  await expect(page.getByText("No matching repositories.")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".repository")).toHaveCount(1);
  await page.goto("/?section=Technologies&tab=Packages");
  const evidence = page.getByLabel("Version evidence");
  await evidence.selectOption("unknown");
  await expect(page.getByText("No matching packages.")).toBeVisible();
  await evidence.selectOption("locked");
  await expect(page.locator(".tech-group")).toHaveCount(1);
  await expect(page).toHaveURL(/resolution=locked/);
  await page.reload();
  await expect(evidence).toHaveValue("locked");
  await page.goBack();
  await expect(evidence).toHaveValue("unknown");
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
});

test("group rename locks the draft and membership while retrying a failed save", async ({
  page,
}) => {
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel("Group name");
  const member = dialog.getByRole("checkbox", { name: "Canopy" });
  await button(page, "New group").click();
  await name.fill("Orchard");
  await member.check();
  await button(page, "Create group").click();
  await button(page, "Edit group").click();

  const retry = Promise.withResolvers<void>();
  const writes: string[][] = [];
  await page.route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op !== "write") return route.fallback();
    writes.push(cmd.data.projects.find((p: { name: string }) => p.name === "Canopy").groups);
    if (writes.length === 1)
      return route.fulfill({ status: 503, json: { error: "Could not save this group." } });
    await retry.promise;
    await route.fallback();
  });
  await name.fill("  Summer  ");
  await name.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText("Could not save this group.");
  await expect(name).toHaveValue("  Summer  ");
  await expect(member).toBeChecked();
  await expect(name).toHaveAccessibleDescription("Could not save this group.");
  await expect(dialog.getByRole("status")).toBeEmpty();
  await expect(button(page, "Try again")).toBeEnabled();
  await name.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("Saving group…");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(name).toHaveAccessibleDescription("");
  await expect(name).not.toBeEditable();
  await page.keyboard.type("Autumn");
  await expect(name).toHaveValue("  Summer  ");
  await expect(member).toBeDisabled();
  await expect(button(page, "Save changes")).toBeDisabled();
  await page.keyboard.press("Enter");
  retry.resolve();
  await expect(button(page, "Summer")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([["Summer"], ["Summer"]]);
});

test("passkey rename describes a failed save and announces the retry", async ({ page }) => {
  const key = { id: "device", name: "Laptop", current: true };
  const retry = Promise.withResolvers<void>();
  const writes: string[] = [];
  await page.route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op === "passkeys") return route.fulfill({ json: { passkeys: [key] } });
    if (cmd.op !== "rename_passkey") return route.fallback();
    expect(cmd.id).toBe(key.id);
    writes.push(cmd.name);
    if (writes.length === 1)
      return route.fulfill({ status: 503, json: { error: "Could not save this name." } });
    await retry.promise;
    await route.fulfill({ json: { passkeys: [{ ...key, name: cmd.name }] } });
  });
  await account(page).click();
  await button(page, "Manage passkeys").click();
  await button(page, "Rename Laptop").click();
  const name = page.getByLabel("Passkey name");
  const passkeys = page.locator(".passkeys");
  await name.fill("  Desktop  ");
  await button(page, "Save passkey name").click();
  await expect(passkeys.getByRole("alert")).toHaveText("Could not save this name.");
  await expect(name).toHaveValue("  Desktop  ");
  await expect(name).toHaveAccessibleDescription("Could not save this name.");
  await expect(passkeys.getByRole("status")).toBeEmpty();
  await button(page, "Try again").press("Enter");
  await expect(passkeys.getByRole("status")).toHaveText("Saving passkey name…");
  await expect(passkeys.getByRole("alert")).toHaveCount(0);
  await expect(name).toHaveAccessibleDescription("");
  await expect(name).toBeDisabled();
  await expect(button(page, "Save passkey name")).toBeDisabled();
  retry.resolve();
  await expect(passkeys.getByRole("status")).toHaveText("Passkey renamed.");
  await expect(button(page, "Rename Desktop")).toBeVisible();
  expect(writes).toEqual(["Desktop", "Desktop"]);
});

test("workspace rename announces a failed save and clears it after keyboard retry", async ({
  page,
}) => {
  const held = Promise.withResolvers<void>();
  const writes: string[] = [];
  await page.route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op === "write") {
      writes.push(cmd.data.workspaceName);
      if (writes.length === 1) {
        await held.promise;
        return route.fulfill({ status: 503, json: { error: "Could not save this name." } });
      }
    }
    await route.fallback();
  });
  await account(page).click();
  const input = page.getByLabel("Workspace name");
  const form = page.locator("form").filter({ has: input });
  await input.fill("  Cloudberry  ");
  await input.press("Enter");
  await expect.poll(() => writes.length).toBe(1);
  await expect(input).toBeDisabled();
  await expect(form.locator("button[type=submit]")).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect.soft(form.getByRole("status")).toContainText(/Saving/, { timeout: 1500 });
  held.resolve();
  const alert = form.getByRole("alert");
  await expect(alert).toHaveText("Could not save this name.");
  await expect(input).toHaveValue("  Cloudberry  ");
  expect(writes).toEqual(["Cloudberry"]);
  const describedBy = await input.getAttribute("aria-describedby");
  expect.soft(describedBy).toBeTruthy();
  expect.soft(describedBy).toEqual(await alert.getAttribute("id"));
  await expect.soft(button(page, "Try again")).toBeEnabled({ timeout: 1500 });
  await input.press("Enter");
  await expect(form.getByRole("status")).toHaveText("Workspace name saved.");
  await expect(input).toHaveValue("Cloudberry");
  expect(writes).toEqual(["Cloudberry", "Cloudberry"]);
  await expect(alert).toHaveCount(0, { timeout: 1500 });
});
