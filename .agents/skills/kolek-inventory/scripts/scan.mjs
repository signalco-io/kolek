import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import valid from "semver/functions/valid.js";
import { parseAllDocuments } from "yaml";

const ignore = new Set([
  "node_modules",
  "vendor",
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
  /^(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|requirements\.txt|build\.gradle(?:\.kts)?|[^/]+\.csproj|pubspec\.yaml|Package\.swift)$/;
const icon = /^(favicon|apple-touch-icon|icon)(-\d+x\d+)?\.(svg|png|ico|webp)$/i;

export function scan(root) {
  root = resolve(root);
  const path = (file) => relative(root, file).split(sep).join("/") || ".";
  /** @type {{manifests: {file:string,manager?:{name:string,version:string,pinned:boolean},packages?:{name:string,group:string,version:string,source:string}[]}[],infrastructure:{file:string,provider:string}[],icons:string[],evidence:string[],warnings:string[]}} */
  const report = { manifests: [], infrastructure: [], icons: [], evidence: [], warnings: [] };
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
    const files = readdirSync(dir, { withFileTypes: true })
      .filter((f) => !f.isSymbolicLink())
      .sort((a, b) => a.name.localeCompare(b.name));
    const found =
      files.find((f) => f.isFile() && f.name === "pnpm-lock.yaml") ??
      files.find((f) => f.isFile() && f.name === "package-lock.json");
    if (found) lock = { dir, file: path(join(dir, found.name)), data: read(join(dir, found.name)) };
    for (const item of files) {
      const name = item.name;
      const file = join(dir, name);
      if (item.isDirectory()) {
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
      if (icon.test(name)) report.icons.push(path(file));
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
      const packages = lock?.data?.packages;
      manifest.packages = [];
      for (const group of ["dependencies", "optionalDependencies", "devDependencies"]) {
        for (const [key, declared] of Object.entries(pkg[group] ?? {})) {
          if (!/^(?:@[a-z\d_.-]+\/)?[a-z\d_.-]+$/i.test(key) || key.length > 72) continue;
          // Emit only versions. URLs, paths, scripts and arbitrary values never leave the scan.
          let version = importer?.[group]?.[key]?.version;
          if (!version && packages && lock?.file.endsWith("package-lock.json")) {
            for (let current = folder; ; current = dirname(current)) {
              version = packages[join(current, "node_modules", key).split(sep).join("/")]?.version;
              if (version || current === ".") break;
            }
          }
          const resolved = typeof version === "string" && valid(version.split("(")[0]);
          const exact = typeof declared === "string" && valid(declared);
          const numeric = (value) =>
            value && /^\d+\.\d+\.\d+(?:-(?:rc|alpha|beta|canary|next)\.\d+)?$/.test(value)
              ? value
              : "";
          const observed = numeric(resolved);
          manifest.packages.push({
            name: key,
            group,
            version: observed || numeric(exact),
            source: observed ? lock.file : numeric(exact) ? "manifest" : "unknown",
          });
        }
      }
    }
  }
  visit(root);
  return report;
}
if (import.meta.main) {
  if (!process.argv[2]) throw new Error("Specify a repository directory.");
  console.log(JSON.stringify(scan(process.argv[2]), null, 2));
}
