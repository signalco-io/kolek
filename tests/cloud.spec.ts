import { expect, test } from "@playwright/test";
import { cloud } from "../server/cloud.ts";
import { memory } from "./memory.ts";

test("register a virtual passkey, explicitly save, back up, sign out, sign in and recover", async ({
  page,
}) => {
  test.skip(
    process.env.NEXT_PUBLIC_KOLEK_CLOUD !== "enabled",
    "Build and test with the cloud interface enabled",
  );
  const { store, blobs, docs } = memory();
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
  const origin = "https://kolek.test";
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
      true,
    );
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  await page.goto(origin);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Sample data").click();
  await page.getByText("Cloud workspace", { exact: true }).click();
  await button("Create passkey").click();
  await expect(button("Save to cloud")).toBeVisible();
  expect([...docs.values()].some((d) => d.id === "catalog")).toBe(false);
  await button("Save to cloud").click();
  await button("Confirm save").click();
  await button("Back up cloud copy").click();
  await button("Confirm backup").click();
  await expect(page.getByText("The saved cloud copy is backed up.")).toBeVisible();
  expect(blobs.size).toBe(1);
  await button("Sign out").click();
  await button("Sign in").click();
  await expect(button("Load cloud copy")).toBeVisible();
  await button("Load backup").click();
  await expect(button("Replace workspace")).toBeVisible();
});
