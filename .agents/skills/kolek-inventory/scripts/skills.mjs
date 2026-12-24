import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  packageName,
  repositoryName,
  skillSourceRule,
  sourcePath,
} from "../../../../src/lib/catalog.ts";

// Project and legacy project locations from vercel-labs/skills. Never
// descend into arbitrary hidden directories, home profiles or plugin sources.
const agents = new Set(
  `.adal .agents .aider-desk .augment .autohand .bob .claude .cline .codeartsdoer .codebuddy
  .codemaker .codestudio .codex .commandcode .continue .cortex .crush .cursor .devin .factory
  .forge .gemini .github .goose .grok .hermes .inferencesh .jazz .junie .kilo .kimchi .kiro
  .kode .lingma .mcpjam .minimax .moxby .mux .neovate .ona .opencode .openhands .pi .pochi
  .qoder .qwen .reasonix .roo .rovodev .tabnine .terramind .tinycloud .trae .vibe .windsurf
  .zcode .zencoder .posit agent data`.split(/\s+/),
);

function identifier(value, type) {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\]/.test(value)) return;
  const raw = value.toLowerCase();
  const repo = (name) => {
    const slug = name.replace(/\.git$/, "");
    if (repositoryName.safeParse(slug).success) return slug;
  };
  if ((!type || type === "github") && repositoryName.safeParse(raw).success) return repo(raw);
  if (raw.startsWith("git@github.com:")) return repo(raw.slice("git@github.com:".length));
  let host = raw;
  if (/^(?:https?|git\+https|ssh):\/\//.test(raw)) {
    const url = URL.parse(raw);
    if (!url || url.password || (url.username && url.username !== "git")) return;
    host = url.hostname.replace(/\.$/, "");
    if (host === "github.com" || host === "www.github.com") {
      const [, owner, name] = url.pathname.split("/");
      if (owner && name) return repo(`${owner}/${name}`);
      return;
    }
  }
  if (
    type !== "github" &&
    /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(host) &&
    packageName.safeParse(host).success
  )
    return host;
}

function source(entry) {
  if (entry.sourceType === "local") return;
  const from = identifier(entry.source, entry.sourceType);
  const url = identifier(entry.sourceUrl, "url");
  // A conflicting record needs review. Keep an exact indicator visible
  // even when a second field contains a different source.
  if (from && url && from !== url) {
    if (skillSourceRule(from)) return from;
    if (skillSourceRule(url)) return url;
    return;
  }
  return url ?? from;
}

function validName(value) {
  return /^[\w][\w.-]*$/.test(value) && packageName.safeParse(value).success;
}

export function projectSkills(dir, entries, path, read, report) {
  const locked = new Set();
  function lock(file) {
    const relative = path(file);
    const data = read(file);
    if (
      !sourcePath.safeParse(relative).success ||
      !data?.skills ||
      typeof data.skills !== "object" ||
      Array.isArray(data.skills)
    ) {
      report.warnings.push(relative);
      return;
    }
    const items = Object.entries(data.skills);
    if (items.length > 1000) {
      report.warnings.push(relative);
      return;
    }
    // Report valid evidence even if one entry is malformed. A partial lock
    // must never become a replacement manifest in dependencies.mjs.
    report.skillLocks.push(relative);
    for (const [name, entry] of items) {
      if (!validName(name) || !entry || typeof entry !== "object" || Array.isArray(entry)) {
        report.warnings.push(relative);
        continue;
      }
      const origin = source(entry);
      locked.add(name);
      report.skills.push({
        file: relative,
        name,
        source: origin ?? "unverified-source",
        ...(origin && skillSourceRule(origin) && { bulletinMatch: true }),
      });
    }
  }

  // Check each component before entering it. A common install layout uses
  // symlinks to .agents/skills. Report skipped links without resolving them.
  function inspect(file, directory) {
    try {
      const info = lstatSync(file);
      if (directory ? info.isDirectory() : info.isFile()) return true;
      report.warnings.push(path(file));
    } catch (error) {
      if (error.code !== "ENOENT") report.warnings.push(path(file));
    }
    return false;
  }
  for (const entry of entries) {
    if (entry.name === "skills-lock.json" || entry.name === ".skill-lock.json") {
      const file = join(dir, entry.name);
      if (inspect(file, false)) lock(file);
    }
    if (entry.name === ".agents" && entry.isDirectory()) {
      const file = join(dir, entry.name, ".skill-lock.json");
      if (inspect(file, false)) lock(file);
    }
  }
  for (const entry of entries) {
    if (!agents.has(entry.name)) continue;
    let folder = join(dir, entry.name);
    if (!inspect(folder, true)) continue;
    if (entry.name === ".posit" || entry.name === ".tabnine") {
      folder = join(folder, entry.name === ".posit" ? "assistant" : "agent");
      if (!inspect(folder, true)) continue;
    }
    folder = join(folder, "skills");
    if (!inspect(folder, true)) continue;
    let children;
    try {
      children = readdirSync(folder, { withFileTypes: true });
    } catch {
      report.warnings.push(path(folder));
      continue;
    }
    for (const child of children) {
      const skill = join(folder, child.name);
      if (child.isSymbolicLink()) report.warnings.push(path(skill));
      if (!child.isDirectory()) continue;
      const marker = join(skill, "SKILL.md");
      if (!inspect(marker, false)) continue;
      const file = path(marker);
      if (!validName(child.name) || !sourcePath.safeParse(file).success) {
        report.warnings.push(path(folder));
        continue;
      }
      report.evidence.push(file);
      if (!locked.has(child.name))
        report.skills.push({ file, name: child.name, source: "unverified-source" });
    }
  }
}
