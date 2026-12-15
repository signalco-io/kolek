import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { thumbnail } from "../.agents/skills/kolek-artwork/scripts/prepare.mjs";
import { scan } from "../.agents/skills/kolek-inventory/scripts/scan.mjs";
import { favicon, screenshot } from "../src/lib/catalog.ts";

test("inventory resolves monorepo locks and omits scripts, URL versions, hidden files and symlinks", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "kolek-inventory-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = async (path: string, text: string) => writeFile(join(dir, path), text);
  await mkdir(join(dir, "apps/site"), { recursive: true });
  await file(
    "apps/site/package.json",
    JSON.stringify({
      packageManager: "pnpm@11.2.3+sha512.abcdef",
      scripts: { build: "sensitive" },
      dependencies: { next: "^16", react: "^19", private: "https://sensitive.test" },
    }),
  );
  await file(
    "pnpm-lock.yaml",
    "---\nimporters:\n  .: {packageManagerDependencies: {}}\n---\nimporters:\n  apps/site:\n    dependencies:\n      next:\n        version: 16.5.1(react@19.3.1)\n",
  );
  await file("apps/site/favicon.png", "");
  await file("apps/site/manifest.ts", "sensitive");
  await file("Pulumi.yaml", "sensitive");
  await file(".env", "sensitive");
  await symlink(join(dir, "apps"), join(dir, "linked"));
  const report = scan(dir);
  assert.equal(report.manifests.length, 1);
  assert.deepEqual(report.manifests[0].manager, { name: "pnpm", version: "11.2.3", pinned: true });
  assert.deepEqual(report.evidence, ["apps/site/manifest.ts", "pnpm-lock.yaml"]);
  assert.deepEqual(
    report.manifests[0].packages?.map((pkg) => pkg.version),
    ["16.5.1", "", ""],
  );
  assert.equal(report.infrastructure[0].provider, "Pulumi");
  assert.deepEqual(report.icons, ["apps/site/favicon.png"]);
  assert(!JSON.stringify(report).includes("sensitive"));
  await file(
    "apps/site/package-lock.json",
    JSON.stringify({ packages: { "node_modules/react": { version: "19.3.1" } } }),
  );
  assert.equal(scan(dir).manifests[0].packages?.[1].version, "19.3.1");
});

test("artwork preparation creates bounded thumbnails with distinct image limits", async () => {
  const icon = await thumbnail("favicon", "public/brand/mark.png");
  const cover = await thumbnail("screenshot", "public/covers/forest.webp");
  assert(favicon.safeParse(icon.toString("base64")).success);
  assert(screenshot.safeParse(cover.toString("base64")).success);
  assert(!favicon.safeParse(cover.toString("base64")).success);
  assert(!screenshot.safeParse(cover.subarray(0, 40).toString("base64")).success);
  await assert.rejects(thumbnail("screenshot", "public/brand/mark.svg"));
});
