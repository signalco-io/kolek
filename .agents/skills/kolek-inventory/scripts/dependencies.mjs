import { lstatSync, readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import {
  dependencyInput,
  scanManifest,
  skillEcosystem,
  sourcePath,
} from "../../../../src/lib/catalog.ts";
import { scan } from "./scan.mjs";

// Extract identifiers and numeric versions only. These are candidates for review.
// No package manager, project script, MSBuild evaluation or network request runs.
function numeric(value) {
  return typeof value === "string" &&
    /^v?\d+(?:\.\d+){1,3}(?:-(?:rc|beta|alpha|canary|preview|next|dev|pre)\d*(?:[.-]\d+)*)?$/i.test(
      value,
    )
    ? value.replace(/^v/, "")
    : "";
}
function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/\b(\w+)\s*=\s*["']([^"']+)["']/g)].map((m) => [m[1], m[2]]),
  );
}
function nugetVersions(text) {
  return new Map(
    [...text.matchAll(/<PackageVersion\s+([^>]+)>/gi)]
      .map((m) => attributes(m[1]))
      .map((d) => [d.Include ?? d.Update, d.Version]),
  );
}
const scopes = {
  dependencies: "runtime",
  devDependencies: "development",
  peerDependencies: "peer",
  optionalDependencies: "optional",
};
export function dependencies(checkout) {
  const root = resolve(checkout);
  const report = scan(root);
  const warnings = new Set(report.warnings);
  const manifests = [];
  // Each lock replaces one complete manifest. A directory without a matching
  // record supplies a separate marker, never an inferred publisher or version.
  const skills = Map.groupBy(report.skills, (item) => item.file);
  for (const path of new Set([...report.skillLocks, ...skills.keys()])) {
    if (warnings.has(path)) continue;
    const result = scanManifest.safeParse({
      path,
      ecosystem: skillEcosystem,
      dependencies: (skills.get(path) ?? []).map(({ name, source }) => ({
        name: source,
        alias: name,
        scope: "development",
        version: "",
        resolution: "unknown",
      })),
    });
    if (result.success) manifests.push(result.data);
    else warnings.add(path);
  }
  function read(path) {
    if (!sourcePath.safeParse(path).success) return;
    const target = join(root, path);
    // Only scan() results and their regular sibling files are considered.
    try {
      const stat = lstatSync(target);
      if (!stat.isFile() || stat.size > 16 * 1024 * 1024) {
        warnings.add(path);
        return;
      }
      return readFileSync(target, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") warnings.add(path);
    }
  }
  // Only accept literal values from a build's own variable file. Never run Gradle.
  const gradleRoots = new Map();
  for (const { file } of report.manifests) {
    if (!/(^|\/)build\.gradle$/.test(file)) continue;
    const dir = posix.dirname(file);
    if (!/^\s*apply\s+from:\s*["']variables\.gradle["']/m.test(read(file) ?? "")) continue;
    const variables = read(posix.join(dir, "variables.gradle"));
    if (!variables) continue;
    gradleRoots.set(dir, variables);
    // Capacitor can include plugin modules outside the Android directory.
    const settings = read(posix.join(dir, "settings.gradle")) ?? "";
    if (!/^\s*apply\s+from:\s*["']capacitor\.settings\.gradle["']/m.test(settings)) continue;
    const plugins = read(posix.join(dir, "capacitor.settings.gradle")) ?? "";
    for (const m of plugins.matchAll(
      /^\s*project\([^\n]+?\)\.projectDir\s*=\s*new File\(["']([\w./-]+)["']\)/gm,
    )) {
      const module = posix.join(dir, m[1]);
      if (sourcePath.safeParse(module).success) gradleRoots.set(module, variables);
    }
  }
  for (const item of report.manifests) {
    const path = item.file;
    if (!sourcePath.safeParse(path).success) {
      warnings.add(path);
      continue;
    }
    const folder = posix.dirname(path);
    let lockfile;
    let ecosystem;
    const packages = new Map();
    function add(name, scope, declared, locked, workspace = false, alias) {
      const version =
        numeric(locked) ||
        numeric(declared) ||
        (ecosystem === "Maven" && /^\d{1,10}$/.test(declared) ? declared : "");
      const constraint =
        typeof declared === "string" && /^[v\d^~<>=*xX.,| -]{1,96}$/.test(declared)
          ? declared
          : undefined;
      const resolution = numeric(locked)
        ? "locked"
        : workspace
          ? "workspace"
          : version
            ? "declared"
            : "unknown";
      const result = dependencyInput.safeParse({
        name,
        ...(alias ? { alias } : {}),
        scope,
        version: workspace ? "" : version,
        resolution,
        ...(constraint ? { constraint } : {}),
      });
      if (!result.success) {
        warnings.add(path);
        return;
      }
      const key = [alias ?? name, scope].join(" ");
      if (packages.has(key)) {
        warnings.add(path);
        return;
      }
      packages.set(key, result.data);
    }
    try {
      if (item.packages) {
        ecosystem = "npm";
        for (const d of item.packages) {
          const fromLock = !["unknown", "manifest"].includes(d.source);
          if (fromLock) lockfile = d.source;
          add(
            d.name,
            scopes[d.group],
            d.constraint ?? (fromLock ? undefined : d.version),
            fromLock ? d.version : undefined,
            d.workspace,
            d.alias,
          );
        }
      } else {
        const text = read(path);
        if (!text) continue;
        if (path.endsWith("composer.json")) {
          ecosystem = "Composer";
          const file = posix.join(folder, "composer.lock");
          const raw = read(file);
          const pkg = JSON.parse(text);
          const lock = raw ? JSON.parse(raw) : {};
          if (raw) lockfile = file;
          const versions = new Map(
            [...(lock.packages ?? []), ...(lock["packages-dev"] ?? [])].map((d) => [
              d.name,
              d.version,
            ]),
          );
          for (const k of ["require", "require-dev"]) {
            for (const [name, v] of Object.entries(pkg[k] ?? {})) {
              add(
                name,
                k === "require-dev" ? "development" : name.includes("/") ? "runtime" : "platform",
                v,
                versions.get(name),
              );
            }
          }
        } else if (path.endsWith(".csproj")) {
          ecosystem = "NuGet";
          let versions = new Map();
          for (let dir = folder; ; dir = posix.dirname(dir)) {
            const props = read(posix.join(dir, "Directory.Packages.props"));
            if (props) {
              versions = nugetVersions(props.replace(/<!--[\s\S]*?-->/g, ""));
              break;
            }
            if (dir === ".") break;
          }
          for (const m of text
            .replace(/<!--[\s\S]*?-->/g, "")
            .matchAll(
              /<PackageReference\s+([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/PackageReference\s*>)/gi,
            )) {
            const d = attributes(m[1]);
            if (!d.Include) continue;
            add(
              d.Include,
              d.PrivateAssets === "all" ||
                /<PrivateAssets>\s*all\s*<\/PrivateAssets>/i.test(m[2] ?? "")
                ? "development"
                : "reference",
              d.VersionOverride ??
                d.Version ??
                /<Version>\s*([^<>\s]+)\s*<\/Version>/i.exec(m[2] ?? "")?.[1] ??
                versions.get(d.Include),
            );
          }
        } else if (path.endsWith(".terraform.lock.hcl")) {
          ecosystem = "Terraform";
          lockfile = path;
          for (const m of text.matchAll(
            /^provider\s+"registry\.terraform\.io\/([\w./-]+)"\s*\{([^}]+)\}/gm,
          )) {
            const d = attributes(m[2]);
            add(m[1], "provider", d.constraints, d.version);
          }
        } else if (path.endsWith("Package.swift")) {
          ecosystem = "SwiftPM";
          for (const line of text.split(/\r?\n/)) {
            if (!/^\s*\.package\(/.test(line)) continue;
            const m =
              /\.package\(\s*url:\s*"https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)?(?:\.git)?",\s*(exact|from):\s*"([\d.]+)"\s*\)/.exec(
                line,
              );
            if (m?.[1]) add(m[1], "package", m[2] === "exact" ? m[3] : `>=${m[3]}`);
            else warnings.add(path);
          }
        } else if (path.endsWith("pom.xml")) {
          ecosystem = "Maven";
          const pom = text
            .replace(/<!--[\s\S]*?-->/g, "")
            .replace(
              /<(?:build|profiles|dependencyManagement|reporting)>[\s\S]*?<\/(?:build|profiles|dependencyManagement|reporting)>/g,
              "",
            );
          const properties = new Map();
          const block = /<properties>([\s\S]*?)<\/properties>/.exec(pom)?.[1] ?? "";
          for (const m of block.matchAll(/<([\w.-]+)>\s*([\w.-]+)\s*<\/\1>/g))
            properties.set(m[1], m[2]);
          for (const [, body] of pom.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
            const field = (tag) => new RegExp(`<${tag}>\\s*([^<>]+?)\\s*</${tag}>`).exec(body)?.[1];
            const group = field("groupId"),
              artifact = field("artifactId");
            if (!group || !artifact) {
              warnings.add(path);
              continue;
            }
            const spec = field("version");
            const property = /^\$\{([\w.-]+)\}$/.exec(spec ?? "")?.[1];
            add(
              `${group}/${artifact}`,
              field("scope") ?? "compile",
              property ? properties.get(property) : spec,
            );
          }
        } else if (path.endsWith(".config/dotnet-tools.json")) {
          ecosystem = "NuGet";
          for (const [name, d] of Object.entries(JSON.parse(text).tools ?? {}))
            add(name, "tool", d.version);
        } else if (/(^|\/)requirements(?:-[\w.-]+)?\.txt$/.test(path)) {
          ecosystem = "PyPI";
          for (const line of text.split(/\r?\n/)) {
            if (/^\s*--hash=sha(?:256|384|512):[a-f0-9]+\s*\\?\s*$/i.test(line)) continue;
            const m = /^\s*([\w.-]+)(?:\[[\w,.-]+\])?\s*([=~<>.\d,* ]*)\s*\\?\s*(?:#.*)?$/.exec(
              line,
            );
            if (m) add(m[1], "requirement", m[2].trim().replace(/^==/, ""));
            else if (line.trim() && !line.trim().startsWith("#")) warnings.add(path);
          }
        } else if (/build\.gradle(?:\.kts)?$/.test(path)) {
          ecosystem = "Maven";
          let variables = "";
          for (let dir = folder; ; dir = posix.dirname(dir)) {
            if (gradleRoots.has(dir)) {
              variables = gradleRoots.get(dir);
              break;
            }
            if (dir === ".") break;
          }
          const literals = new Map();
          for (const m of `${variables}\n${text}`.matchAll(
            /^\s*(?:(?:def|val|var)\s+)?(\w+)\s*=\s*["']([\w.-]+)["']/gm,
          ))
            literals.set(m[1], m[2]);
          for (const m of text.matchAll(
            /^\s*(implementation|api|classpath|ksp|kapt|annotationProcessor|compileOnly|runtimeOnly|testImplementation|androidTestImplementation)\s*\(?\s*["']([\w.-]+):([\w.-]+):([^"']+)["']/gm,
          )) {
            const key = /^\$\{?(?:rootProject\.ext\.)?(\w+)\}?$/.exec(m[4])?.[1];
            add([m[2], m[3]].join("/"), m[1], key ? literals.get(key) : m[4]);
          }
        } else {
          warnings.add(path);
          continue;
        }
      }
      const result = scanManifest.safeParse({
        path,
        ecosystem,
        lockfile,
        dependencies: [...packages.values()],
      });
      if (result.success) manifests.push(result.data);
      else warnings.add(path);
    } catch {
      warnings.add(path);
    }
  }
  return { manifests, warnings: [...warnings] };
}
if (import.meta.main) {
  if (!process.argv[2]) throw new Error("Specify a repository directory.");
  console.log(JSON.stringify(dependencies(process.argv[2]), null, 2));
}
