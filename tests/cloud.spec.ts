import { expect, type Page, test } from "@playwright/test";
import { authenticate } from "../server/agents.ts";
import { cloud } from "../server/cloud.ts";
import { digest, random } from "../server/store.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

const origin = "https://kolek.test";

async function device(page: Page, store: ReturnType<typeof memory>["store"], policy: () => string) {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.route("https://kolek.test/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path !== "/api/cloud/") {
      const result = await route.fetch({ url: `http://127.0.0.1:4051${path}` });
      await route.fulfill({ response: result });
      return;
    }
    const response = await cloud(
      new Request(req.url(), {
        method: "POST",
        headers: await req.allHeaders(),
        body: req.postData(),
      }),
      origin,
      () => store,
      policy(),
    );
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
}

test("register a virtual passkey, save automatically, back up, sign out, sign in and recover", async ({
  page,
}) => {
  test.skip(
    process.env.NEXT_PUBLIC_KOLEK_CLOUD !== "enabled",
    "Build and test with the cloud interface enabled",
  );
  const { store, blobs, docs } = memory();
  const invite = random();
  const seed = `klk_seed_${random()}`;
  const preload = test.info().project.name === "desktop";
  let enrollment = `${Date.now() + 60000}.${digest(invite)}${preload ? `.${digest(seed)}` : ""}`;
  if (preload) {
    const { owner } = await authenticate(store, seed, enrollment);
    await store.create({
      ownerId: owner,
      id: "catalog",
      data: { ...sample, sample: false },
      updatedAt: new Date().toISOString(),
    });
  }
  await device(page, store, () => enrollment);
  await page.goto(origin);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const account = page.getByRole("link", { name: "Account", exact: true });
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("link", { name: "Create account" }).click();
  await page.getByLabel("Invitation code").fill(invite);
  await button("Create passkey").click();
  await expect(page.getByRole("article")).toHaveCount(preload ? 6 : 0);
  await account.click();
  await button("Manage MCP access").click();
  await page.getByLabel("Agent name").fill("Test agent");
  await button("Create read-only token").click();
  const token = await page.getByLabel("New agent token").inputValue();
  const granted = await authenticate(store, token);
  expect(granted.write).toBe(false);
  await button("Done").click();
  await button("Revoke Test agent").click();
  await expect(button("Revoke Test agent")).toHaveCount(0);
  await expect(authenticate(store, token)).rejects.toThrow();
  if (preload) await expect(authenticate(store, seed, enrollment)).rejects.toThrow();
  if (!preload) {
    expect([...docs.values()].some((d) => d.id === "catalog")).toBe(false);
    await page.goBack();
    await button("New project").click();
    await page.getByLabel("Name", { exact: true }).fill("Private project");
    await button("Create project").click();
    await expect(page.getByRole("heading", { name: "Private project" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Private project" })).toBeVisible();
    await account.click();
  }
  await page.getByLabel("Workspace name").fill("Cloudberry");
  await button("Save name").click();
  await expect(page.getByText("Workspace name saved.")).toBeVisible();
  await button("Back up to cloud").click();
  await button("Confirm backup").click();
  await expect(page.getByText("The saved cloud copy is backed up.")).toBeVisible();
  expect(blobs.size).toBe(1);
  await button("Sign out").click();
  await page.getByRole("link", { name: "Create account" }).click();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByLabel("Invitation code").fill(invite);
  await button("Create passkey").click();
  await expect(page.getByText(/valid, unused invitation/)).toBeVisible();
  enrollment = `enabled,${enrollment}`;
  await page.goto(`${origin}/?access=invite`);
  await page.getByLabel("Invitation code").fill(invite);
  await button("Create passkey").click();
  await expect(page.getByText(/valid, unused invitation/)).toBeVisible();
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Workspace access" }).click();
  await expect(page).toHaveURL(`${origin}/#access`);
  await button("Sign in with passkey").click();
  await expect(page.getByRole("article")).toHaveCount(preload ? 6 : 1);
  await expect(account).toBeInViewport();
  await expect(page).toHaveURL(`${origin}/`);
  await account.click();
  await expect(page.getByLabel("Workspace name")).toHaveValue("Cloudberry");
  await button("Load backup").click();
  await expect(button("Replace workspace")).toBeVisible();
  await button("Cancel").click();
  await button("Sign out").click();

  await page.getByRole("link", { name: "Create account" }).click();
  await expect(button("Create passkey")).toBeVisible();
  await expect(page.getByLabel("Invitation code")).toHaveCount(0);
  await button("Create passkey").click();
  await expect(button("New project")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await account.click();
  await expect(page.getByLabel("Workspace name")).toHaveValue("My workspace");
  await button("Load backup").click();
  await expect(page.getByText("No cloud backup exists yet.")).toBeVisible();
});

test("approve a second browser, share a workspace, revoke its access and add a local passkey", async ({
  browser,
  page,
}) => {
  test.skip(
    process.env.NEXT_PUBLIC_KOLEK_CLOUD !== "enabled",
    "Build and test with the cloud interface enabled",
  );
  const { store, docs } = memory();
  const invite = random();
  const preloaded = test.info().project.name === "desktop";
  let enrollment = preloaded ? `${Date.now() + 60000}.${digest(invite)}.-` : "enabled";
  const other = await browser.newPage({ viewport: page.viewportSize() });
  try {
    await device(page, store, () => enrollment);
    await device(other, store, () => enrollment);
    const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
    const account = (p: Page) => p.getByRole("link", { name: "Account", exact: true });
    await page.goto(`${origin}/?access=register`);
    if (preloaded) await page.getByLabel("Invitation code").fill(invite);
    await button(page, "Create passkey").click();
    await account(page).click();
    await page.getByLabel("Workspace name").fill("Orchard");
    await button(page, "Save name").click();
    await expect(page.getByText("Workspace name saved.")).toBeVisible();
    // Simulate a passkey session created before credentials were recorded on sessions.
    const legacy = [...docs.values()].find((d) => d.id === "session");
    if (!legacy) throw Error("Session missing");
    delete legacy.credential;
    await button(page, "Manage passkeys").click();
    await button(page, "Rename Original passkey").click();
    await page.getByLabel("Passkey name").fill("Mac");
    await button(page, "Save passkey name").click();
    await expect(button(page, "Remove Mac")).toHaveCount(0);
    enrollment = "";
    await other.goto(origin);
    await other.getByRole("link", { name: "Link this device" }).click();
    await button(other, "Show device code").click();
    const code = (await other.getByLabel("Device code").textContent()) ?? "";
    expect(code).toMatch(/^[A-F0-9]{4}(-[A-F0-9]{4}){2}$/);
    await button(other, "Save passkey and sign in").click();
    await expect(other.getByRole("main").getByRole("alert")).toContainText("Approve this code");
    await button(page, "Link a device").click();
    await page.getByLabel("Device code").fill(code.toLowerCase());
    await page.getByLabel("Passkey name").fill("Linux");
    await button(page, "Approve device").click();
    await expect(page.getByText(/Approved\. Keep this session/)).toBeVisible();
    expect(JSON.stringify([...docs.values()])).not.toContain(code.replaceAll("-", ""));
    await button(other, "Save passkey and sign in").click();
    await account(other).click();
    await expect(other.getByLabel("Workspace name")).toHaveValue("Orchard");
    await button(other, "Manage passkeys").click();
    await expect(button(other, "Remove Mac")).toBeVisible();
    await expect(button(other, "Remove Linux")).toHaveCount(0);
    await button(other, "Sign out").click();
    await button(other, "Sign in with passkey").click();
    await account(other).click();
    await expect(other.getByLabel("Workspace name")).toHaveValue("Orchard");
    await other.getByLabel("Workspace name").fill("Orchard in bloom");
    await button(other, "Save name").click();
    await expect(other.getByText("Workspace name saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Workspace name")).toHaveValue("Orchard in bloom");
    await button(page, "Manage passkeys").click();
    await button(page, "Refresh passkeys").click();
    await button(page, "Remove Linux").click();
    await button(page, "Confirm removal").click();
    await expect(page.getByText(/Passkey removed/)).toBeVisible();
    await other.reload();
    await button(other, "Sign in with passkey").click();
    await expect(other.getByRole("main").getByRole("alert")).toBeVisible();
    await button(page, "Add passkey").click();
    await page.getByLabel("Passkey name").fill("Spare");
    await button(page, "Verify passkey").click();
    await button(page, "Save new passkey").click();
    await expect(button(page, "Remove Spare")).toBeVisible();
    await expect(button(page, "Remove Mac")).toHaveCount(0);
    expect(
      [...docs.values()].filter(
        (d) => d.id === "device-link" || d.id === "verify-change" || d.id === "add-passkey",
      ),
    ).toHaveLength(0);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await other.close();
  }
});
