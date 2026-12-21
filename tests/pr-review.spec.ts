import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, test } from "@playwright/test";
import { cloud } from "../server/cloud.ts";
import { tools } from "../server/mcp.ts";
import { digest, random } from "../server/store.ts";
import { exampleScan } from "../src/lib/example-scan.ts";
import { sample } from "../src/lib/sample.ts";
import { memory } from "./memory.ts";

test("approve a scoped PR review, submit through MCP and decide on its evidence", async ({
  page,
}) => {
  const { store } = memory();
  const data = structuredClone(sample);
  const target = data.projects[0];
  exampleScan(target);
  const owner = digest("test");
  const token = random();
  const origin = "https://kolek.test";
  await store.create({ id: "catalog", ownerId: owner, data });
  await store.create({
    id: "session",
    ownerId: digest(token),
    workspace: owner,
    expires: Date.now() + 60000,
  });
  await page.route("**/api/cloud/", async (route) => {
    const req = route.request();
    const response = await cloud(
      new Request(`${origin}/api/cloud/`, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "x-kolek-session": req.headers()["x-kolek-session"] ?? "",
          cookie: `__Host-kolek=${token}`,
        },
        body: req.postData(),
      }),
      origin,
      () => store,
      undefined,
    );
    await route.fulfill({
      status: response.status,
      contentType: "application/json",
      body: await response.text(),
    });
  });
  const client = new Client({ name: "test-agent", version: "1" });
  const server = tools(store, owner, true);
  const [local, remote] = InMemoryTransport.createLinkedPair();
  await server.connect(remote);
  await client.connect(local);
  try {
    await client.listTools();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    const prompt = dialog.getByLabel("Review before copying");
    const source = "https://github.com/example-studio/field-guide/pull/42";
    await page.goto("/?section=Suggestions");
    await button("Learn from a PR").click();
    await dialog.getByLabel("Merged GitHub pull request").fill(source);
    await button("Create review").click();
    await expect(dialog.getByRole("alert")).toContainText("Choose");
    await dialog.getByRole("checkbox", { name: /Canopy \/ Garden/ }).check();
    await button("Create review").click();
    await expect(prompt).toHaveValue(/get_pr_review/);
    const reviewId = (await prompt.inputValue()).match(/reviewId "([\w-]+)"/)?.[1];
    expect(reviewId).toBeTruthy();
    await button("Close dialog").click();
    await page.reload();
    await button("Learn from a PR · 1 pending").click();
    await dialog.getByRole("button", { name: /field-guide #42/ }).click();
    await expect(prompt).toHaveValue(new RegExp(String(reviewId)));
    await button("Close dialog").click();

    const request = await client.callTool({ name: "get_pr_review", arguments: { reviewId } });
    const review = request.structuredContent as {
      version: string;
      source: string;
      targets: { appId: string; revision: string }[];
    };
    expect(review.source).toBe(source);
    expect(review.targets).toHaveLength(1);
    const { appId, revision } = review.targets[0];
    const finding = {
      appId,
      revision,
      path: "apps/guide/settings.tsx",
      line: 32,
      symbol: "RenameGarden",
      evidence: "The previous error stays visible after retry succeeds.",
      exceptions: "The form already prevents duplicate saves and keeps the draft.",
    };
    const report = await client.callTool({
      name: "submit_pr_review",
      arguments: {
        reviewId,
        source,
        version: review.version,
        lesson: {
          mergeCommit: "a".repeat(40),
          title: "Clear stale errors after a retry",
          behavior: "Announce the current outcome of a save.",
          appliesWhen: "A form can retry a failed request.",
          tests: "tests/rename.ts simulates a failure then verifies recovery.",
        },
        findings: [finding],
      },
    });
    expect(report.isError).toBeFalsy();
    const key = (report.structuredContent as { saved: { key: string }[] }).saved[0].key;
    const visible = async () =>
      JSON.stringify(
        (await client.callTool({ name: "get_app", arguments: { projectId: target.id, appId } }))
          .structuredContent,
      ).includes(key);
    expect(await visible()).toBe(true);
    await page.reload();
    const card = page.locator(".rule-group").filter({ hasText: finding.symbol });
    await expect(card).toContainText(finding.evidence);
    await expect(card).toContainText(finding.exceptions);
    await expect(card.getByRole("link", { name: /field-guide #42/ })).toHaveAttribute(
      "href",
      source,
    );
    await expect(card.getByRole("link", { name: /settings.tsx/ })).toHaveAttribute(
      "href",
      `https://github.com/kolek-example/field-guide/blob/${revision}/${finding.path}#L32`,
    );
    expect(await page.locator("body").evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
    await button("Prepare fix").click();
    await expect(prompt).toHaveValue(new RegExp(key));
    await button("Close dialog").click();
    for (const [action, state] of [
      ["Defer", "Deferred"],
      ["Dismiss", "Dismissed"],
    ]) {
      await button(action).click();
      await expect(card).toHaveCount(0);
      expect(await visible()).toBe(false);
      await button("Ignored").click();
      await expect(card).toContainText(state);
      await card.getByRole("button", { name: "Restore" }).click();
      await expect(card).toHaveCount(0);
      expect(await visible()).toBe(true);
      await button("Open").click();
    }
    await button("Learn from a PR").click();
    await dialog.getByLabel("Merged GitHub pull request").fill(source);
    await dialog.getByRole("checkbox").check();
    await button("Create review").click();
    await button("Cancel review").click();
    await expect(dialog).toHaveCount(0);
    await expect(button("Learn from a PR")).toBeVisible();
  } finally {
    await client.close();
    await server.close();
  }
});
