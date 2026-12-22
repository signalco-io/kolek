import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import satisfies from "semver/functions/satisfies.js";
import valid from "semver/functions/valid.js";
import validRange from "semver/ranges/valid.js";
import { parseAllDocuments } from "yaml";
import { projectSkills } from "./skills.mjs";

const ignore = new Set([
  "node_modules",
  "vendor",
  "vendor-prod",
  "bower_components",
  "dist",
  "target",
  "build",
  "out",
  "coverage",
  "test-results",
  "playwright-report",
  "Pods",
  "__pycache__",
]);
const infrastructure = [
  [/^Pulumi\.ya?ml$/i, "Pulumi"],
  [/\.tf$/i, "Terraform"],
  [/\.bicep$/i, "Azure Bicep"],
  [/^vercel\.json$/i, "Vercel"],
  [/^(?:dockerfile(?:\..*)?|(?:docker-)?compose\.ya?ml)$/i, "Docker"],
  [/^wrangler\.(toml|jsonc?)$/i, "Cloudflare Workers"],
  [/^netlify\.toml$/i, "Netlify"],
  [/^firebase\.json$/i, "Firebase"],
  [/^azure-pipelines\.ya?ml$/i, "Azure Pipelines"],
];
const manifests =
  /^(pom\.xml|composer\.json|\.terraform\.lock\.hcl|package\.json|pyproject\.toml|go\.mod|Cargo\.toml|requirements(?:-[\w.-]+)?\.txt|build\.gradle(?:\.kts)?|[^/]+\.csproj|pubspec\.yaml|Package\.swift)$/;
// Report candidate paths only. The agent checks the active manifest and build
// targets before choosing an image, especially for wrappers and generated icons.
const icon =
  /^(?:(?:favicon|apple-touch-icon|android-chrome|icon|app[-_]?icon|play-icon|ic_launcher|launcher[-_]icon|touch|mark)(?:[-_]?(?:\d+(?:x\d+)?|foreground|round|maskable|monochrome))?\.(?:png|webp|svg|ico|icns|xml|tsx|jsx)|appicon\.appiconset\/contents\.json)$/i;
const evidencePath =
  /^(?:AndroidManifest\.xml|Info\.plist|electron-builder\.(?:yaml|json|yml|[cm]?[jt]s)|(?:app-registry|dev|dev-with-proxy|desktop-apps|run-app-command|vite\.config|manifest|vercel|next\.config)\.[cm]?[jt]s|(?:development|deployment|local-development)\.md)$/i;

export function scan(root) {
  root = resolve(root);
  const path = (file) => relative(root, file).split(sep).join("/") || ".";
  /** @type {{manifests: {file:string,manager?:{name:string,version:string,pinned:boolean},packages?:{name:string,group:string,version:string,source:string,constraint?:string,workspace?:boolean,alias?:string}[]}[],infrastructure:{file:string,provider:string}[],icons:string[],evidence:string[],skills:{file:string,name:string,source:string,bulletinMatch?:boolean}[],skillLocks:string[],warnings:string[]}} */
  const report = {
    manifests: [],
    infrastructure: [],
    icons: [],
    evidence: [],
    skills: [],
    skillLocks: [],
    warnings: [],
  };
  function read(file) {
    try {
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw new Error();
      const text = readFileSync(file, "utf8");
      if (!file.endsWith(".yaml")) return JSON.parse(text);
      // A pnpm lock can start with a separate package-manager document.
      const importers = Object.create(null);
      for (const doc of parseAllDocuments(text, { logLevel: "silent" })) {
        if (doc.errors.length) throw new Error();
        Object.assign(importers, doc.toJS({ maxAliasCount: 0 })?.importers);
      }
      return { importers };
    } catch {
      report.warnings.push(path(file));
      return null;
    }
  }
  function visit(dir, lock) {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    projectSkills(dir, entries, path, read, report);
    const files = entries.filter((f) => !f.isSymbolicLink());
    const locks = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock"].filter((n) =>
      files.some((f) => f.isFile() && f.name === n),
    );
    let selected = locks[0];
    if (locks.length > 1) {
      const mgr =
        files.some((f) => f.isFile() && f.name === "package.json") &&
        read(join(dir, "package.json"))?.packageManager;
      const requested = typeof mgr === "string" && /^(npm|yarn|pnpm)@/.exec(mgr)?.[1];
      const pick = locks.find((n) =>
        n.startsWith(requested === "npm" ? "package-lock" : requested || "none"),
      );
      if (pick) selected = pick;
      else report.warnings.push(...locks.map((n) => path(join(dir, n))));
    }
    const yarn = selected === "yarn.lock" ? { name: selected } : undefined;
    const found = selected && !yarn ? { name: selected } : undefined;
    if (!found && yarn) {
      const file = join(dir, yarn.name);
      const versions = new Map();
      try {
        if (lstatSync(file).size > 16 * 1024 * 1024) throw new Error();
        let keys = [];
        for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
          if (/^[^\s#].*:$/.test(line)) keys = line.slice(0, -1).replaceAll('"', "").split(/,\s*/);
          const version = /^ {2}version:? "?([\w.+-]+)"?\s*$/.exec(line)?.[1];
          if (version) for (const key of keys) versions.set(key, version);
        }
        lock = { dir, file: path(file), data: { versions } };
      } catch {
        report.warnings.push(path(file));
        lock = undefined;
      }
    }
    if (found) lock = { dir, file: path(join(dir, found.name)), data: read(join(dir, found.name)) };
    for (const item of files) {
      const name = item.name;
      const file = join(dir, name);
      if (item.isDirectory()) {
        // The skill inventory inspects these separately. Never treat bundled
        // scripts or sample manifests inside an installed skill as app code.
        if (name === "skills" && [".github", "agent", "data"].includes(path(dir).split("/").at(-1)))
          continue;
        if (name === ".config") {
          // Inspect only the dotnet tool manifest. Never walk other configuration.
          const tools = join(file, "dotnet-tools.json");
          try {
            if (lstatSync(tools).isFile()) report.manifests.push({ file: path(tools) });
          } catch (error) {
            if (error.code !== "ENOENT") report.warnings.push(path(tools));
          }
          continue;
        }
        if (path(file) === ".github" || (!ignore.has(name) && !name.startsWith(".")))
          visit(file, lock);
        continue;
      }
      if (!item.isFile()) continue;
      if (path(file).startsWith(".github/")) {
        if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path(file)))
          report.infrastructure.push({ file: path(file), provider: "GitHub Actions" });
        continue;
      }
      if (
        /^(?:(?:yarn|bun)\.lockb?|pnpm-lock\.yaml|package-lock\.json|next\.config\.[cm]?[jt]s|(?:[\w-]+\.)?webmanifest|manifest\.(?:json|[jt]s)|(?:[\w-]+-)?(?:sw|service-worker|worker)\.[jt]s|gradle-wrapper\.properties)$/i.test(
          name,
        )
      )
        report.evidence.push(path(file));
      if (evidencePath.test(name) && !report.evidence.includes(path(file)))
        report.evidence.push(path(file));
      if (
        icon.test(name) ||
        /(?:^|\/)AppIcon\.appiconset\/(?:Contents\.json|[^/]+\.png)$/i.test(path(file)) ||
        /(?:^|\/)icons\/\d+\.(?:png|webp)$/i.test(path(file))
      )
        report.icons.push(path(file));
      for (const [pattern, provider] of infrastructure)
        if (pattern.test(name)) report.infrastructure.push({ file: path(file), provider });
      if (!manifests.test(name)) continue;
      const manifest = { file: path(file) };
      report.manifests.push(manifest);
      if (name !== "package.json") continue;
      const pkg = read(file);
      if (!pkg) continue;
      // A lockfile alone says nothing about the exact package manager used.
      if (typeof pkg.packageManager === "string") {
        const manager =
          /^(pnpm|yarn|npm|bun)@([^+]+)(?:\+sha(?:224|256|384|512)\.[0-9a-f]+)?$/i.exec(
            pkg.packageManager,
          );
        if (manager) {
          const version = /^\d+\.\d+\.\d+$/.test(manager[2]) ? valid(manager[2]) : null;
          manifest.manager = { name: manager[1], version: version || "", pinned: !!version };
        }
      }
      const folder = lock ? relative(lock.dir, dir).split(sep).join("/") || "." : ".";
      const importer = lock?.data?.importers?.[folder];
      const packages =
        folder === "." || Object.hasOwn(lock?.data?.packages ?? {}, folder)
          ? lock?.data?.packages
          : undefined;
      manifest.packages = [];
      for (const group of [
        "dependencies",
        "optionalDependencies",
        "devDependencies",
        "peerDependencies",
      ]) {
        for (const [key, declared] of Object.entries(pkg[group] ?? {})) {
          if (!/^(?:@[a-z\d_.-]+\/)?[a-z\d_.-]+$/i.test(key) || key.length > 180) {
            report.warnings.push(path(file));
            continue;
          }
          const alias =
            typeof declared === "string" &&
            /^npm:((?:@[a-z\d_.-]+\/)?[a-z\d_.-]+)@([v\d^~<>=*xX.| -]{1,96})$/i.exec(declared);
          const spec = alias ? alias[2] : declared;
          const target = alias ? alias[1] : key;
          const workspace = typeof declared === "string" && declared.startsWith("workspace:");
          // Emit only versions. URLs, paths, scripts and arbitrary values never leave the scan.
          const record = importer?.[group]?.[key];
          let version = record?.version ?? (typeof record === "string" ? record : undefined);
          if (lock?.data?.versions && typeof declared === "string")
            version =
              lock.data.versions.get(`${key}@${declared}`) ??
              lock.data.versions.get(`${key}@npm:${declared}`);
          if (!version && packages && lock?.file.endsWith("package-lock.json")) {
            for (let current = folder; ; current = dirname(current)) {
              version = packages[join(current, "node_modules", key).split(sep).join("/")]?.version;
              if (version || current === ".") break;
            }
          }
          if (group === "peerDependencies" || workspace) version = undefined;
          if (
            !version &&
            lock?.file.endsWith("package-lock.json") &&
            !packages &&
            folder === "." &&
            group !== "peerDependencies"
          )
            version = lock.data?.dependencies?.[key]?.version;
          if (alias && typeof version === "string" && version.startsWith(`${target}@`))
            version = version.slice(target.length + 1);
          const numeric = (value) =>
            typeof value === "string" &&
            /^\d+\.\d+\.\d+(?:-(?:rc|alpha|beta|canary|next|preview|dev|pre)\d*(?:[.-]\d+)*)?$/.test(
              value,
            ) &&
            valid(value)
              ? value
              : "";
          const constraint =
            typeof spec === "string" &&
            spec.length <= 96 &&
            /^[v\d^~<>=*xX.| -]+$/.test(spec) &&
            validRange(spec)
              ? spec
              : undefined;
          const exact = numeric(spec);
          let observed =
            !workspace && typeof version === "string" ? numeric(version.split("(")[0]) : "";
          if (
            observed &&
            ((constraint && !satisfies(observed, constraint)) ||
              (typeof record?.specifier === "string" &&
                record.specifier !== declared &&
                !String(declared).startsWith("catalog:")))
          ) {
            report.warnings.push(path(file));
            observed = "";
          }
          manifest.packages.push({
            name: target,
            ...(alias ? { alias: key } : {}),
            group,
            ...(constraint ? { constraint } : {}),
            ...(workspace ? { workspace: true } : {}),
            version: observed || numeric(exact),
            source: observed ? lock.file : numeric(exact) ? "manifest" : "unknown",
          });
        }
      }
    }
  }
  visit(root);
  report.warnings = [...new Set(report.warnings)];
  return report;
}
if (import.meta.main) {
  if (!process.argv[2]) throw new Error("Specify a repository directory.");
  console.log(JSON.stringify(scan(process.argv[2]), null, 2));
}
