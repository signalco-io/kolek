import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { sample } from "../src/lib/sample.ts";

test.use({
  deviceScaleFactor: async ({ isMobile }, use) => {
    await use(isMobile ? 2 : 1);
  },
});

test("card previews scale to the grid and keep the original screenshot on save", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1674, height: 1366 });
  const data = structuredClone(sample);
  const original = (
    await sharp("docs/projects.webp").resize(960, 320, { position: "north" }).webp().toBuffer()
  ).toString("base64");
  data.projects[0].screenshot = original;
  await page.route("**/api/cloud/", async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.op === "read")
      return route.fulfill({
        json: { sessionId: "test", expires: Date.now() + 3600000, version: "1", data },
      });
    expect(cmd.op).toBe("write");
    expect(cmd.data.projects[0].screenshot).toBe(original);
    await route.fulfill({ json: { version: "2", updatedAt: new Date().toISOString() } });
  });
  await page.goto("/");
  const card = page.getByRole("article").filter({ hasText: "Canopy" });
  const canvas = card.locator("canvas");
  const expectPreview = async () => {
    await expect
      .poll(() =>
        canvas.evaluate((el: HTMLCanvasElement) => {
          const target = Math.ceil(el.getBoundingClientRect().width * window.devicePixelRatio);
          const color = el.getContext("2d")?.getImageData(1, 1, 1, 1);
          return el.width === Math.min(960, target) && color?.data[3] === 255;
        }),
      )
      .toBe(true);
  };
  await expectPreview();
  const landscape = page.getByRole("article").filter({ hasText: "Beacon" }).locator(".cover img");
  await landscape.scrollIntoViewIfNeeded();
  await expect(landscape).toHaveJSProperty(
    "currentSrc",
    new URL(isMobile ? "/covers/coast-768.webp" : "/covers/coast-480.webp", page.url()).href,
  );
  await page.setViewportSize({ width: 600, height: 800 });
  await expectPreview();
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator("article .cover")).toHaveCount(0);
  await card.getByRole("link", { name: "Canopy" }).click();
  await expect(page.locator(".banner img")).toHaveAttribute(
    "src",
    `data:image/webp;base64,${original}`,
  );
  await page.getByRole("button", { name: "Unpin project" }).click();
  await expect(page.getByRole("button", { name: "Pin project", exact: true })).toBeVisible();
});
