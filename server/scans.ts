import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  type Catalog,
  id,
  type Manifest,
  manifestPath,
  type Repository,
  repoInfo,
  sameTech,
  scanInput,
  scanManifest,
  sourcePath,
} from "../src/lib/catalog.ts";
import { Problem } from "./store.ts";

export const scanFields = {
  repository: repoInfo,
  scan: scanInput,
  apps: z
    .array(z.strictObject({ appId: id, path: sourcePath }))
    .max(128)
    .optional(),
  manifests: z.array(scanManifest).max(256).optional(),
  removedPaths: z.array(manifestPath).max(256).optional(),
  unchangedPaths: z.array(manifestPath).max(256).optional(),
};
const input = z.strictObject(scanFields);
function packageMap(manifests: Manifest[]) {
  return new Map(
    manifests.flatMap((m) =>
      m.dependencies.map(
        (d) =>
          [
            JSON.stringify([m.path, m.ecosystem, d.scope, d.name, d.alias]),
            JSON.stringify([
              d.version,
              d.constraint,
              d.resolution,
              m.lockfile,
              [...m.appIds].sort(),
            ]),
          ] as const,
      ),
    ),
  );
}
function delta(old: Manifest[], next: Manifest[]) {
  const prior = packageMap(old);
  const current = packageMap(next);
  let added = 0,
    changed = 0,
    removed = 0;
  for (const [k, v] of current) {
    if (!prior.has(k)) added++;
    else if (prior.get(k) !== v) changed++;
  }
  for (const key of prior.keys()) if (!current.has(key)) removed++;
  return { added, changed, removed };
}

export function recordScan(
  data: Catalog,
  projectId: string,
  {
    repository,
    scan,
    apps = [],
    manifests = [],
    removedPaths = [],
    unchangedPaths = [],
  }: z.infer<typeof input>,
  now: string,
) {
  const project = data.projects.find((p) => p.id === projectId);
  if (!project) throw new Problem(404, "Project not found.");
  const match = (r: Repository) => sameTech(r.fullName, repository.fullName);
  if (data.projects.some((p) => p.id !== projectId && p.repositories?.some(match)))
    throw new Problem(409, "This repository already belongs to a different project.");
  const previous = project.repositories?.find(match);
  const known = new Map(project.apps.map((a) => [a.id, a]));
  const paths = [...manifests.map((m) => m.path), ...removedPaths, ...unchangedPaths];
  if (
    new Set(paths).size !== paths.length ||
    new Set(apps.map((a) => a.appId)).size !== apps.length
  )
    throw new Problem(400, "Supply each app and manifest path only once.");
  const next = new Map(previous?.manifests.map((m) => [m.path, m]));
  if (unchangedPaths.length && scan.coverage === "metadata")
    throw new Problem(400, "A metadata check cannot verify manifest contents.");
  for (const path of unchangedPaths) {
    const old = next.get(path);
    if (!old) throw new Problem(404, "Verified manifest was not found.");
    // The client has checked the old resolution inputs against this revision.
    // The dependency edit date, app associations and versions stay intact.
    next.set(path, { ...old, revision: scan.revision });
  }
  for (const path of removedPaths) {
    if (!next.delete(path)) throw new Problem(404, "Manifest to remove was not found.");
  }
  for (const m of manifests) {
    const old = next.get(m.path);
    const appIds = m.appIds ?? old?.appIds ?? [];
    if (appIds.some((id) => !known.has(id))) throw new Problem(404, "Linked app not found.");
    const record = { ...m, appIds, revision: scan.revision, updatedAt: now };
    // Keep an unchanged manifest's edit date separate from its scan time.
    if (old && isDeepStrictEqual({ ...old, revision: scan.revision, updatedAt: now }, record))
      record.updatedAt = old.updatedAt;
    next.set(m.path, record);
  }
  const sources = [...next.values()];
  const counts = delta(previous?.manifests ?? [], sources);
  const repo: Repository = {
    ...previous,
    ...repository,
    scans: [{ ...scan, checkedAt: now, ...counts }, ...(previous?.scans ?? [])].slice(0, 12),
    manifests: sources,
  };
  for (const mapping of apps) {
    const app = known.get(mapping.appId);
    if (!app) throw new Problem(404, "Source app not found.");
    if (app.source?.repository !== repo.fullName || app.source.path !== mapping.path) {
      app.source = { repository: repo.fullName, path: mapping.path };
      app.updatedAt = now;
    }
  }
  project.repositories = previous
    ? project.repositories?.map((r) => (r === previous ? repo : r))
    : [...(project.repositories ?? []), repo];
  return { projectId, repository: repo.fullName, manifestCount: sources.length, ...counts };
}
