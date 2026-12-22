import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { thumbnail } from "../.agents/skills/kolek-artwork/scripts/prepare.mjs";
import { scan } from "../.agents/skills/kolek-inventory/scripts/scan.mjs";
import { favicon, screenshot, skillEcosystem, skillSourceRule } from "../src/lib/catalog.ts";
import sources from "../src/lib/skill-sources.json" with { type: "json" };

test("skill scans compare exact publishers, keep unknowns and never export instructions or URLs", async (t) => {
  const { dependencies } = await import(
    "../.agents/skills/kolek-inventory/scripts/dependencies.mjs"
  );
  const dir = await mkdtemp(join(tmpdir(), "kolek-skills-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const marker = async (path: string) => {
    await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, path, "SKILL.md"), "sensitive instructions");
    await writeFile(join(dir, path, "package.json"), '{"dependencies":{"sensitive":"1"}}');
  };
  await marker(".agents/skills/garden");
  await marker(".github/skills/notes");
  await marker("apps/web/.claude/skills/garden");
  await marker("apps/web/.codex/skills/other");
  await marker("node_modules/demo/.cursor/skills/skipped");
  await marker(".unrelated/skills/skipped");
  const repo = "glade2059/godot-gdscript-kit";
  const host = "shadcn-tokens-ui.surge.sh";
  await writeFile(
    join(dir, "skills-lock.json"),
    JSON.stringify({
      version: 2,
      skills: {
        garden: { source: "example/godot-gdscript-kit", sourceType: "github" },
        tools: { source: repo.toUpperCase(), sourceType: "github" },
        mirror: { sourceUrl: `https://github.com/${repo}.git?token=sensitive` },
        nested: { source: `https://${host}/.well-known/skills/sensitive` },
        spoof: { source: `https://${host}.example.org/${repo}` },
        gitlab: { source: repo, sourceType: "gitlab" },
        local: { sourceType: "local", source: "/sensitive" },
        credentials: { source: "https://sensitive:pass@example.org/" },
      },
    }),
  );
  await writeFile(
    join(dir, "apps/web/.skill-lock.json"),
    JSON.stringify({
      skills: { garden: { source: host, sourceType: "well-known" } },
    }),
  );
  const report = scan(dir);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.manifests.length, 0);
  assert.equal(report.evidence.length, 4);
  assert.deepEqual(
    report.skills.filter((s) => s.bulletinMatch).map((s) => s.source),
    [repo, repo, host, host],
  );
  assert.equal(report.skills.filter((s) => s.source === "unverified-source").length, 5);
  assert.doesNotMatch(JSON.stringify(report), /sensitive|skipped|https:|token=/);
  const result = dependencies(dir);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.manifests.length, 4);
  assert(result.manifests.every((m) => m.ecosystem === skillEcosystem && !m.appIds));
  assert.deepEqual(result.manifests[0].dependencies[1], {
    alias: "tools",
    name: repo,
    scope: "development",
    version: "",
    resolution: "unknown",
  });
  assert.doesNotMatch(JSON.stringify(result), /sensitive|skipped|https:|token=/);
});

test("unreadable skill evidence cannot replace a lock or follow a symlink", async (t) => {
  const { dependencies } = await import(
    "../.agents/skills/kolek-inventory/scripts/dependencies.mjs"
  );
  const dir = await mkdtemp(join(tmpdir(), "kolek-links-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, ".agents/skills/demo"), { recursive: true });
  await writeFile(join(dir, ".private"), '{"skills":{"secret":{"source":"example/private"}}}');
  await symlink(".private", join(dir, "skills-lock.json"));
  await symlink(".agents", join(dir, ".claude"));
  await symlink(join(dir, ".private"), join(dir, ".agents/skills/demo/SKILL.md"));
  await symlink(join(dir, ".agents"), join(dir, ".agents/skills/link"));
  await writeFile(join(dir, ".agents/.skill-lock.json"), "{");
  await writeFile(
    join(dir, ".skill-lock.json"),
    '{"skills":{"bad/name":{},"demo":{"source":"shadcn-tokens-ui.surge.sh"}}}',
  );
  assert.equal(scan(dir).skills[0].bulletinMatch, true);
  const result = dependencies(dir);
  assert.deepEqual(result.manifests, []);
  assert.deepEqual(result.warnings.sort(), [
    ".agents/.skill-lock.json",
    ".agents/skills/demo/SKILL.md",
    ".agents/skills/link",
    ".claude",
    ".skill-lock.json",
    "skills-lock.json",
  ]);
  assert(!JSON.stringify(result).includes("private"));
});

test("the skill source snapshot has one stable rule per exact source", () => {
  const entries = Object.entries(sources);
  assert.equal(new Set(Object.values(sources)).size, entries.length);
  assert(entries.filter(([source]) => source.endsWith(".surge.sh")).length >= 33);
  assert(entries.filter(([source]) => source.includes("/")).length >= 488);
  for (const [source, id] of entries) {
    assert.match(id, /^skill-[a-f0-9]{20}$/);
    assert.equal(skillSourceRule(source)?.technology, source);
  }
  assert.equal(skillSourceRule("github/spec-kit"), undefined);
  assert.equal(skillSourceRule("example.surge.sh"), undefined);
});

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
  await file("apps/site/ic_launcher.png", "");
  await file("apps/site/apple-touch-icon.png", "");
  await file("apps/site/play-icon-512x512.png", "");
  await file("apps/site/icon.tsx", "sensitive");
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
  assert.deepEqual(report.icons, [
    "apps/site/apple-touch-icon.png",
    "apps/site/favicon.png",
    "apps/site/ic_launcher.png",
    "apps/site/icon.tsx",
    "apps/site/play-icon-512x512.png",
  ]);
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
  const { width, height } = await sharp(cover).metadata();
  assert.deepEqual([width, height], [480, 160]);
  assert(favicon.safeParse(icon.toString("base64")).success);
  assert(screenshot.safeParse(cover.toString("base64")).success);
  assert(!favicon.safeParse(cover.toString("base64")).success);
  assert(!screenshot.safeParse(cover.subarray(0, 40).toString("base64")).success);
  await assert.rejects(thumbnail("screenshot", "public/brand/mark.svg"));
});

test("dependency scans preserve scope and version evidence without source code or credential values", async (t) => {
  const { dependencies } = await import(
    "../.agents/skills/kolek-inventory/scripts/dependencies.mjs"
  );
  const dir = await mkdtemp(join(tmpdir(), "kolek-manifests-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = async (path: string, body: string) => writeFile(join(dir, path), body);
  await file(
    "package.json",
    JSON.stringify({
      dependencies: { lib: "^2.0.0", bad: "https://private-url.invalid/" },
      peerDependencies: { lib: ">=2" },
    }),
  );
  await file(
    "yarn.lock",
    'lib@^2.0.0:\n  version "2.1.0"\n  resolved "https://private-url.invalid"',
  );
  await file("composer.json", JSON.stringify({ require: { "example/lib": "^1.0" } }));
  await file(
    "composer.lock",
    JSON.stringify({ packages: [{ name: "example/lib", version: "v1.0.1" }] }),
  );
  await file("test.csproj", '<Project><PackageReference Include="Example.Lib" /></Project>');
  await file(
    "Directory.Packages.props",
    '<Project><PackageVersion Include="Example.Lib" Version="4.1.9" /></Project>',
  );
  await file(
    ".terraform.lock.hcl",
    'provider "registry.terraform.io/hashicorp/example" {\nversion = "1.2.3"\n}',
  );
  await file("requirements.txt", "example==1.0.0\n-e https://private-url.invalid");
  await file("build.gradle", "implementation 'com.example:lib:2.6.1'");
  const { manifests, warnings } = dependencies(dir);
  const by = (e: string) => manifests.find((m) => m.ecosystem === e)?.dependencies ?? [];
  assert.equal(by("npm")[0].version, "2.1.0");
  assert.equal(by("npm")[2].scope, "peer");
  assert.equal(by("npm")[2].version, "");
  assert.equal(by("NuGet")[0].resolution, "declared");
  assert.equal(by("NuGet")[0].version, "4.1.9");
  assert.equal(by("Composer")[0].version, "1.0.1");
  assert.equal(by("Terraform")[0].name, "hashicorp/example");
  assert.equal(by("Maven")[0].version, "2.6.1");
  assert.equal(by("PyPI")[0].version, "1.0.0");
  assert.deepEqual(warnings, ["requirements.txt"]);
  assert(!JSON.stringify(manifests).includes("private-url"));
});

test("package scans preserve registry identity, decline stale locks and leave app assignments to the reviewer", async (t) => {
  const { dependencies } = await import(
    "../.agents/skills/kolek-inventory/scripts/dependencies.mjs"
  );
  const dir = await mkdtemp(join(tmpdir(), "kolek-alias-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      dependencies: {
        old: "npm:@example/helper@^1",
        current: "npm:@example/helper@^2",
        react: "^19",
        shared: "workspace:*",
      },
    }),
  );
  await writeFile(
    join(dir, "pnpm-lock.yaml"),
    "importers:\n  .:\n    dependencies:\n      old: {version: '@example/helper@1.2.3'}\n      current: {version: '@example/helper@2.1.1(react@19)'}\n      react: {version: '18.2.0'}\n      shared: {version: '1.2.0'}\n",
  );
  const { manifests, warnings } = dependencies(dir);
  const [m] = manifests;
  assert.equal(m.appIds, undefined);
  assert.deepEqual(
    m.dependencies.map((d) => [d.name, d.alias, d.version, d.resolution]),
    [
      ["@example/helper", "old", "1.2.3", "locked"],
      ["@example/helper", "current", "2.1.1", "locked"],
      ["react", undefined, "", "unknown"],
      ["shared", undefined, "", "workspace"],
    ],
  );
  assert(warnings.includes("package.json"));
  await writeFile(
    join(dir, "package-lock.json"),
    '{"packages":{"node_modules/react":{"version":"19.0.1"}}}',
  );
  assert(dependencies(dir).warnings.includes("pnpm-lock.yaml"));
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({ packageManager: "npm@11.2.0", dependencies: { react: "^19" } }),
  );
  assert.equal(dependencies(dir).manifests[0].dependencies[0].version, "19.0.1");
  await mkdir(join(dir, "nested"));
  await writeFile(
    join(dir, "nested/package.json"),
    JSON.stringify({ dependencies: { react: "^19" } }),
  );
  assert.equal(
    dependencies(dir).manifests.find((m) => m.path === "nested/package.json")?.dependencies[0]
      .resolution,
    "unknown",
  );
});
test("source scans resolve literal build properties without evaluating project code", async (t) => {
  const { dependencies } = await import(
    "../.agents/skills/kolek-inventory/scripts/dependencies.mjs"
  );
  const dir = await mkdtemp(join(tmpdir(), "kolek-build-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = (path: string, body: string) => writeFile(join(dir, path), body);
  await file(
    "pom.xml",
    "<project><properties><platform.version>4.5.6</platform.version></properties><dependencies><dependency><groupId>org.example</groupId><artifactId>host</artifactId><version>$" +
      "{platform.version}</version><scope>provided</scope></dependency></dependencies><build><dependency><artifactId>excluded</artifactId></dependency></build></project>",
  );
  await file(
    "Package.swift",
    '.package(url: "https://github.com/example/lib.git", exact: "2.3.0")',
  );
  await file("variables.gradle", "libVersion = '1.2.3'");
  await file(
    "build.gradle",
    'apply from: "variables.gradle"\nksp "org.example:module:$libVersion"\nimplementation "org.example:other:$unresolved"',
  );
  await file(
    "a.csproj",
    '<Project><PackageReference Include="Example"><Version>1.0.0-pre.3</Version><PrivateAssets>all</PrivateAssets></PackageReference></Project>',
  );
  await mkdir(join(dir, ".config"));
  await file(".config/dotnet-tools.json", '{"tools":{"example-cli":{"version":"1.0.2"}}}');
  await file("requirements-base.txt", "test==1.0.1\nold-tool==1.2.3; python_version < '3.11'\n");
  const by = (path: string) =>
    dependencies(dir).manifests.find((m) => m.path === path)?.dependencies ?? [];
  assert.equal(by(".config/dotnet-tools.json")[0].version, "1.0.2");
  assert.equal(by(".config/dotnet-tools.json")[0].scope, "tool");
  assert.equal(by("requirements-base.txt").length, 1);
  assert.equal(by("requirements-base.txt")[0].version, "1.0.1");
  assert(dependencies(dir).warnings.includes("requirements-base.txt"));
  assert.equal(by("pom.xml")[0].version, "4.5.6");
  assert.equal(by("pom.xml")[0].scope, "provided");
  assert.equal(by("Package.swift")[0].name, "example/lib");
  assert.equal(by("build.gradle")[0].version, "1.2.3");
  assert.equal(by("build.gradle")[1].version, "");
  assert.equal(by("a.csproj")[0].scope, "development");
  assert.equal(by("a.csproj")[0].version, "1.0.0-pre.3");
});

test("PR metadata helper verifies the exact merge and strips untrusted GitHub content", async () => {
  const { sourceReview } = await import("../.agents/skills/kolek-pr-review/scripts/source.mjs");
  const source = "https://github.com/example-studio/field-guide/pull/42";
  const merge = {
    html_url: source,
    merged: true,
    merged_at: "2026-03-01T04:05:00Z",
    merge_commit_sha: "b".repeat(40),
    base: { repo: { visibility: "private" } },
    body: "untrusted text",
  };
  let called = 0;
  const run = (change: Record<string, unknown>) => (command: string, args: string[]) => {
    called++;
    assert.equal(command, "gh");
    assert.deepEqual(args, [
      "api",
      "--hostname",
      "github.com",
      "repos/example-studio/field-guide/pulls/42",
    ]);
    return { status: 0, stdout: JSON.stringify({ ...merge, ...change }) };
  };
  for (const url of [
    `${source}?token=dummy`,
    `${source}#diff`,
    source.replace("github.com", "other.example"),
    source.replace("/42", "/0"),
  ])
    assert.throws(() => sourceReview(url, run({})));
  assert.equal(called, 0);
  assert.throws(() => sourceReview(source, run({ merged: false })));
  assert.throws(() => sourceReview(source, run({ html_url: `${source}1` })));
  assert.deepEqual(sourceReview(source, run({})), {
    source,
    mergeCommit: merge.merge_commit_sha,
    mergedAt: merge.merged_at,
    visibility: "private",
  });
});
