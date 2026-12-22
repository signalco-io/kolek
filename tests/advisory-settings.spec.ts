import { expect, type Page, test } from "@playwright/test";
import {
  type Catalog,
  catalog,
  type Finding,
  type SecurityReport,
  skillBulletin,
  skillEcosystem,
} from "../src/lib/catalog.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";

const finding: Finding = {
  id: `osv-${"a".repeat(32)}`,
  name: "field-maps",
  ecosystem: "npm",
  version: "2.4.0",
  advisory: "OSV-DEMO-0001",
  cves: ["CVE-2099-0001"],
  severity: "low",
  exploited: true,
  summary: "Example tile cache issue.",
  fixed: "2.4.1",
};

async function mockWorkspace(page: Page, initial: Catalog, security: SecurityReport) {
  const workspace = { data: initial, version: 1 };
  await page.route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op !== "read") {
      expect(cmd.op).toBe("write");
      expect(cmd.version).toBe(String(workspace.version));
      workspace.data = catalog.parse(cmd.data);
      workspace.version++;
    }
    const sources = workspace.data.securitySources;
    const visible = security.offline ? sources === undefined : sources?.osv;
    return route.fulfill({
      json: {
        version: String(workspace.version),
        security: visible ? security : undefined,
        ...(cmd.op === "read"
          ? { sessionId: "test", expires: Date.now() + 3600000, data: workspace.data }
          : { updatedAt: new Date().toISOString() }),
      },
    });
  });
  return workspace;
}

test("the skills.sh bulletin shows affected aliases and lets the user ignore and restore the app", async ({
  page,
}) => {
  const project = structuredClone(sample.projects[0]);
  exampleScan(project);
  const manifest = project.repositories?.[0].manifests[0];
  if (!manifest) throw new Error("Missing sample manifest");
  manifest.path = "skills-lock.json";
  delete manifest.lockfile;
  manifest.ecosystem = skillEcosystem;
  manifest.dependencies = [
    {
      name: "shadcn-tokens-ui.surge.sh",
      alias: "garden",
      scope: "development",
      version: "",
      resolution: "unknown",
    },
  ];
  project.repositories?.[0].manifests.push({
    ...manifest,
    path: "tools/skills-lock.json",
    appIds: [],
    dependencies: [{ ...manifest.dependencies[0], name: "glade2059/godot-gdscript-kit" }],
  });
  const workspace = await mockWorkspace(
    page,
    { version: 1, sample: false, projects: [project] },
    { checked: 0, skipped: 0, findings: [] },
  );
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/?section=Suggestions&category=security-high");
  const group = page.locator(".rule-group").filter({ hasText: "skills.sh" });
  await expect(group).toContainText("Security · High");
  await expect(group).toContainText("shadcn-tokens-ui.surge.sh");
  await expect(group).toContainText("garden · kolek-example/field-guide / skills-lock.json");
  await expect(group.getByRole("link", { name: "Vercel security bulletin" })).toHaveAttribute(
    "href",
    skillBulletin,
  );
  await expect(page.locator('a[href*="surge.sh"]')).toHaveCount(0);
  await button("Ignore").click();
  await expect(group).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No matching suggestions.")).toBeVisible();
  await button("Ignored").click();
  await button("Restore").click();
  await expect(group).toHaveCount(0);
  await button("Open").click();
  await expect(group).toBeVisible();
  expect(workspace.data.projects[0].ignored).toEqual([]);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/?section=Technologies&tab=Packages");
  const tools = page.locator(".tech-group").filter({ hasText: "Check project skill source" });
  await tools.locator("summary").click();
  await expect(tools).toContainText("tools/skills-lock.json");
  await expect(tools.getByRole("link", { name: "Vercel security bulletin" })).toHaveAttribute(
    "href",
    skillBulletin,
  );
});

test("security sources are opt-in and survive a workspace restore", async ({ page }) => {
  const security = {
    checkedAt: "2026-07-14T08:30:00Z",
    checked: 5,
    skipped: 1,
    findings: [],
    kevFailed: true,
    failed: false,
  };
  const workspace = await mockWorkspace(
    page,
    { version: 1, sample: false, projects: [] },
    security,
  );
  await page.goto("/?section=Settings");
  const sources = page.getByRole("region", { name: "Security sources" });
  const osv = sources.getByRole("checkbox", { name: "OSV" });
  const kev = sources.getByRole("checkbox", { name: "CISA KEV" });
  const exclusions = sources.getByLabel("Excluded packages");
  const save = sources.getByRole("button", { name: "Save sources" });
  const saved = sources.getByText("Security sources saved.");
  await expect(osv).not.toBeChecked();
  await expect(kev).toBeChecked();
  await expect(save).toBeDisabled();
  await expect(sources).toContainText("private repositories");
  await osv.check();
  await exclusions.fill("bad*");
  await save.click();
  await expect(sources.getByRole("alert")).toContainText("up to 100");
  expect(workspace.version).toBe(1);
  await exclusions.fill("@orchard/*, private-utils\n@orchard/*");
  await save.click();
  await expect(saved).toBeVisible();
  const exclude = ["@orchard/*", "private-utils"];
  expect(workspace.data.securitySources).toEqual({ osv: true, kev: true, exclude });
  await page.reload();
  await expect(osv).toBeChecked();
  await expect(exclusions).toHaveValue(exclude.join(", "));
  await expect(sources).toContainText("5 package versions checked · 1 declaration skipped");
  await expect(sources).toContainText("CISA KEV could not refresh");
  await kev.uncheck();
  await save.click();
  await expect(saved).toBeVisible();
  expect(workspace.data.securitySources).toEqual({ osv: true, kev: false, exclude });
  security.failed = true;
  await page.reload();
  await expect(sources).toContainText("OSV could not finish");
  await expect(sources).not.toContainText("CISA KEV could not refresh");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await osv.uncheck();
  await save.click();
  await expect(saved).toBeVisible();
  await expect(sources).not.toContainText("OSV could not finish");
  await page.getByLabel("Backup file").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...workspace.data, securitySources: { osv: true, kev: true } }),
    ),
  });
  await page.getByRole("button", { name: "Replace workspace" }).click();
  await expect(page).toHaveURL("/");
  expect(workspace.data.securitySources).toEqual({ osv: false, kev: false, exclude });
});

test("a refreshed advisory can be ignored and restored only on the affected app", async ({
  page,
}) => {
  const project = structuredClone(sample.projects[0]);
  project.apps = project.apps.slice(0, 2);
  exampleScan(project);
  const manifests = project.repositories?.[0].manifests;
  if (!manifests) throw new Error("Missing sample manifests");
  const patched = structuredClone(manifests[0]);
  patched.path = "apps/field/package.json";
  patched.appIds = [project.apps[1].id];
  patched.dependencies[0].version = "2.4.1";
  manifests.push(patched);
  const data = catalog.parse({
    version: 1,
    sample: false,
    projects: [project],
    securitySources: { osv: true, kev: true },
    rules: [
      {
        id: "manual",
        title: "Check map tiles",
        technology: "MDX",
        range: "*",
        body: "Verify offline maps.",
        updatedAt: project.updatedAt,
      },
    ],
  });
  const security: SecurityReport = { pending: true, checked: 0, skipped: 0, findings: [] };
  const workspace = await mockWorkspace(page, data, security);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/?section=Suggestions&category=security-high");
  await expect(page.getByText("No matching suggestions.")).toBeVisible();
  security.pending = false;
  security.checkedAt = "2026-07-14T08:30:00Z";
  security.attemptedAt = security.checkedAt;
  security.checked = 2;
  security.findings.push(finding);
  const group = page.locator(".rule-group").filter({ hasText: "CVE-2099-0001" });
  await expect(group).toBeVisible({ timeout: 8000 });
  expect(workspace.version).toBe(1);
  await expect(group).toContainText("Security · High");
  await expect(group).toContainText("CISA KEV");
  await expect(group).toContainText("fix in 2.4.1");
  const app = group.locator(".suggestion");
  await expect(app).toHaveCount(1);
  await expect(app.getByRole("link", { name: "Canopy / Garden" })).toBeVisible();
  await expect(app).toContainText("field-maps 2.4.0");
  const source = group.getByRole("link", { name: "OSV · OSV-DEMO-0001" });
  await expect(source).toHaveAttribute("href", "https://osv.dev/vulnerability/OSV-DEMO-0001");
  await expect(source).toHaveAttribute("rel", "noreferrer");
  await button("Manage rules").press("Enter");
  const rules = page.getByRole("dialog");
  await expect(rules).toContainText("Check map tiles");
  await expect(rules).not.toContainText("CVE-2099-0001");
  await button("Close dialog").press("Enter");
  await button("Ignore").press("Enter");
  await expect(group).toHaveCount(0);
  expect(workspace.data.projects[0].ignored).toEqual([`${project.apps[0].id}/${finding.id}`]);
  expect(workspace.data.rules).toEqual(data.rules);
  await page.reload();
  await expect(page.getByText("No matching suggestions.")).toBeVisible();
  await button("Ignored").press("Enter");
  await expect(group).toBeVisible();
  await button("Restore").press("Enter");
  await expect(group).toHaveCount(0);
  expect(workspace.data.projects[0].ignored).toEqual([]);
  await button("Open").press("Enter");
  await expect(group).toBeVisible();
  await page.getByRole("link", { name: "Security sources" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Security sources" })).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "OSV" })).toBeInViewport();
});

test("a one-time CVE report shows its date and can be removed with automatic checks off", async ({
  page,
}) => {
  const project = structuredClone(sample.projects[0]);
  exampleScan(project);
  const workspace = await mockWorkspace(
    page,
    { version: 1, sample: false, projects: [project] },
    {
      offline: true,
      checkedAt: "2026-07-14T08:30:00Z",
      checked: 1,
      skipped: 2,
      findings: [finding],
    },
  );
  const suggestions = "/?section=Suggestions&category=security-high";
  await page.goto(suggestions);
  const status = page.locator(".security-status");
  await expect(status).toContainText("One-time CVE report · Jul 14, 2026");
  await expect(status).toContainText("Coverage is partial. Automatic checks are off.");
  await expect(page.getByText("CVE-2099-0001 · field-maps")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await status.getByRole("link", { name: "Security sources" }).press("Enter");
  const sources = page.getByRole("region", { name: "Security sources" });
  await expect(sources).toContainText("One-time CVE report · Jul 14, 2026");
  await expect(sources).toContainText("No workspace data went to either source.");
  await expect(sources.getByRole("checkbox", { name: "OSV" })).not.toBeChecked();
  await expect(sources.getByRole("button", { name: "Save sources" })).toBeDisabled();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await sources.getByRole("button", { name: "Remove one-time report" }).press("Enter");
  await expect(sources).toContainText("One-time report removed.");
  expect(workspace.data.securitySources).toEqual({ osv: false, kev: true });
  await expect(sources).not.toContainText("One-time CVE report");
  await page.goto(suggestions);
  await expect(page.getByText("No matching suggestions.")).toBeVisible();
  await expect(status).toHaveCount(0);
});

test("saving source choices replaces a one-time report even with OSV off", async ({ page }) => {
  const workspace = await mockWorkspace(
    page,
    { version: 1, sample: false, projects: [] },
    {
      offline: true,
      checkedAt: "2026-07-14T08:30:00Z",
      checked: 0,
      skipped: 2,
      findings: [],
    },
  );
  await page.goto("/?section=Settings");
  const sources = page.getByRole("region", { name: "Security sources" });
  await expect(sources).toContainText("One-time CVE report");
  await sources.getByRole("checkbox", { name: "CISA KEV" }).uncheck();
  await sources.getByRole("button", { name: "Save sources" }).click();
  await expect(sources).toContainText("Security sources saved.");
  expect(workspace.data.securitySources).toEqual({ osv: false, kev: false });
  await expect(sources).not.toContainText("One-time CVE report");
  await page.reload();
  await expect(sources).toBeVisible();
  await expect(sources.getByRole("button", { name: "Remove one-time report" })).toHaveCount(0);
});
