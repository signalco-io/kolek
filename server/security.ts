import {
  type Catalog,
  catalog,
  type Finding,
  manifestsFor,
  type SecurityReport,
  securityReport,
} from "../src/lib/catalog.ts";
import { type Advisory, type PackageQuery, queryKev, queryOsv } from "./advisory-feeds.ts";
import { type Document, digest, maxCatalogBytes, Problem, type Store } from "./store.ts";

const ecosystems = new Map(
  ["npm", "NuGet", "Maven", "Packagist", "PyPI", "Go", "crates.io", "RubyGems", "Pub"].map(
    (name) => [name.toLowerCase(), name],
  ),
);
ecosystems.set("composer", "Packagist");
const coordinates = ({ ecosystem, name, version }: PackageQuery) =>
  JSON.stringify([ecosystem.toLowerCase(), name, version]);

function queryFor(item: PackageQuery) {
  const ecosystem = ecosystems.get(item.ecosystem.toLowerCase());
  if (!ecosystem || !item.version) return;
  if (["Maven", "Packagist"].includes(ecosystem) && !/^[\w.-]+\/[\w.-]+$/.test(item.name)) return;
  if (ecosystem === "npm" && !/^v?\d+\.\d+\.\d+(?:[-+]|$)/.test(item.version)) return;
  return {
    ecosystem,
    name: ecosystem === "Maven" ? item.name.replace("/", ":") : item.name,
    version: item.version.replace(/^v/, ""),
  };
}

export function inventory(data: Catalog) {
  const excludes = (data.securitySources?.exclude ?? []).map((s) => s.toLowerCase());
  const targets = new Map<string, { item: PackageQuery; index: number }>();
  const packages: PackageQuery[] = [];
  const indexes = new Map<string, number>();
  let skipped = 0;
  for (const project of data.projects) {
    const active = new Set(
      project.apps
        .filter((a) => a.lifecycle !== "archived" && a.lifecycle !== "retired")
        .map((a) => a.id),
    );
    for (const { manifest } of manifestsFor(project)) {
      if (!manifest.appIds.some((id) => active.has(id))) {
        skipped += manifest.dependencies.length;
        continue;
      }
      for (const { name, version } of manifest.dependencies) {
        const item = { ecosystem: manifest.ecosystem, name, version };
        const query = queryFor(item);
        const lower = name.toLowerCase();
        if (
          !query ||
          excludes.some((s) => (s.endsWith("/*") ? lower.startsWith(s.slice(0, -1)) : lower === s))
        ) {
          skipped++;
          continue;
        }
        const key = coordinates(query);
        const index = indexes.get(key) ?? packages.push(query) - 1;
        indexes.set(key, index);
        targets.set(coordinates(item), { item, index });
      }
    }
  }
  // Also recheck a newly verified revision whose versions stayed the same.
  const scans = data.projects.flatMap(
    (p) => p.repositories?.map((r) => r.scans[0].checkedAt) ?? [],
  );
  const fingerprint = digest(
    JSON.stringify([data.securitySources, [...targets.keys()].sort(), scans.sort(), skipped]),
  );
  return { targets, packages, fingerprint, skipped };
}
type Inventory = ReturnType<typeof inventory>;

const priority = ["unknown", "low", "medium", "high"];
function findingsFor(
  item: PackageQuery,
  advisories: Advisory[],
  kev: Set<string> | undefined,
  previous: Finding[] = [],
): Finding[] {
  // OSV can return the same vulnerability from multiple databases.
  const matches = new Map<string, Finding>();
  const keys = new Map<string, string>();
  // Keep decisions when a previously unnumbered advisory gains a CVE alias.
  for (const f of previous) {
    for (const ref of [f.advisory, ...f.cves]) keys.set(ref, f.id);
  }
  for (const advisory of advisories) {
    const { id: source, cves, severity, summary, fixed } = advisory;
    const aliases = [...cves].sort();
    const refs = [...aliases, source];
    const id =
      refs.map((ref) => keys.get(ref)).find(Boolean) ??
      `osv-${digest(JSON.stringify([coordinates(item), refs[0]])).slice(0, 32)}`;
    for (const ref of refs) keys.set(ref, id);
    const existing = matches.get(id);
    const all = [...new Set([...(existing?.cves ?? []), ...aliases])];
    const keep = existing && priority.indexOf(existing.severity) >= priority.indexOf(severity);
    matches.set(id, {
      ...(keep ? existing : { ...item, id, advisory: source, severity, summary, fixed }),
      cves: all,
      exploited: kev
        ? all.some((cve) => kev.has(cve))
        : previous.some((f) => f.id === id && f.exploited),
    });
  }
  return [...matches.values()];
}

export const reportId = "advisories";
function previousReport(
  previous: Document | undefined,
  input: Inventory,
  kev: boolean,
  offline = false,
): SecurityReport {
  const parsed = securityReport.safeParse(previous?.report);
  if (!parsed.success || !!parsed.data.offline !== offline)
    return { checked: 0, skipped: input.skipped, findings: [] };
  const report = parsed.data;
  return {
    ...report,
    kevFailed: kev && report.kevFailed,
    findings: report.findings
      .filter((f) => input.targets.has(coordinates(f)))
      .map((f) => (kev ? f : { ...f, exploited: false })),
  };
}

export function matchedFindings(
  input: Inventory,
  matches: Advisory[][],
  known: Set<string> | undefined,
  previous: Finding[] = [],
) {
  const byPackage = Map.groupBy(previous, coordinates);
  const findings = [];
  let bytes = 0;
  for (const { item, index } of input.targets.values()) {
    const group = findingsFor(item, matches[index], known, byPackage.get(coordinates(item)));
    bytes += Buffer.byteLength(JSON.stringify(group));
    // Leave room for a maximum-sized catalog in the same cloud response.
    if (bytes > 640 * 1024) return;
    findings.push(...group);
  }
  return findings;
}

async function check(
  input: Inventory,
  previous: SecurityReport,
  useKev: boolean,
  daily: boolean,
): Promise<SecurityReport> {
  const attemptedAt = new Date().toISOString();
  const signal = AbortSignal.timeout(daily ? 25_000 : 18_000);
  const { packages, skipped } = input;
  const [osv, kev] = await Promise.allSettled([
    packages.length ? queryOsv(packages, signal) : Promise.resolve([]),
    useKev && packages.length ? queryKev(signal) : Promise.resolve(new Set<string>()),
  ]);
  const kevFailed = kev.status === "rejected";
  const known = kev.status === "fulfilled" ? kev.value : undefined;
  if (osv.status === "fulfilled") {
    const findings = matchedFindings(input, osv.value, known, previous.findings);
    if (findings) {
      return securityReport.parse({
        attemptedAt,
        checkedAt: new Date().toISOString(),
        checked: packages.length,
        skipped,
        findings,
        kevFailed,
      });
    }
  }
  return {
    ...previous,
    attemptedAt,
    failed: true,
    kevFailed,
    findings: previous.findings.map((f) => ({
      ...f,
      exploited: known ? f.cves.some((id) => known.has(id)) : f.exploited,
    })),
  };
}

export async function refreshSecurity(
  store: Store,
  owner: string,
  daily = false,
): Promise<"checked" | "skipped" | "failed"> {
  try {
    let previous = await store.read(owner, reportId);
    const current = await store.read(owner, "catalog");
    if (!current) return "skipped";
    const data = catalog.parse(current.data);
    if (!data.securitySources?.osv) {
      if (previous && data.securitySources) await store.remove(previous);
      return "skipped";
    }
    const input = inventory(data);
    const day = new Date().toISOString().slice(0, 10);
    if (previous?.fingerprint === input.fingerprint && (!daily || previous.daily === day))
      return "skipped";
    const { kev } = data.securitySources;
    const report = await check(input, previousReport(previous, input, kev), kev, daily);
    const failed = report.failed || report.kevFailed;
    const record = {
      id: reportId,
      ownerId: owner,
      fingerprint: input.fingerprint,
      daily: daily && !failed ? day : undefined,
      report,
    };
    for (let attempt = 0; ; attempt++) {
      const latest = await store.read(owner, "catalog");
      if (
        latest?._etag !== current._etag &&
        (!latest || inventory(catalog.parse(latest.data)).fingerprint !== input.fingerprint)
      )
        return "skipped";
      try {
        if (previous) await store.replace(record, previous._etag);
        else await store.create(record);
        return failed ? "failed" : "checked";
      } catch (error) {
        // An older scan may have finished between our catalog read and report
        // write. Reconcile once, only while this inventory is still current.
        if (attempt || !(error instanceof Problem && error.status === 409)) throw error;
        previous = await store.read(owner, reportId);
        if (previous?.fingerprint === input.fingerprint) {
          const winner = securityReport.parse(previous.report);
          if (!winner.failed && !winner.kevFailed) return "skipped";
        }
      }
    }
  } catch {
    // A feed error or an overlapping check must never undo a successful inventory save.
    return "failed";
  }
}

export async function readSecurity(
  store: Store,
  owner: string,
  data: Catalog,
  updatedAt: unknown,
  afterSave = false,
): Promise<SecurityReport | undefined> {
  if (data.securitySources && !data.securitySources.osv) {
    if (afterSave) await refreshSecurity(store, owner);
    return;
  }
  try {
    const previous = await store.read(owner, reportId);
    if (!data.securitySources) {
      if (!previous) return;
      const report = previousReport(previous, inventory(data), true, true);
      return report.checkedAt ? report : undefined;
    }
    const input = inventory(data);
    const report = previousReport(previous, input, data.securitySources.kev);
    if (previous?.fingerprint === input.fingerprint) return report;
    if (afterSave) {
      const task = refreshSecurity(store, owner);
      if (store.defer) store.defer(task);
      else {
        await task;
        return readSecurity(store, owner, data, updatedAt);
      }
    }
    const pending = typeof updatedAt === "string" && Date.now() - Date.parse(updatedAt) < 40_000;
    return { ...report, pending, failed: !pending };
  } catch {
    if (!data.securitySources) return;
    return { checked: 0, skipped: 0, failed: true, findings: [] };
  }
}

export async function saveCatalog(
  store: Store,
  ownerId: string,
  data: Catalog,
  version: string | null,
  updatedAt: string,
) {
  if (Buffer.byteLength(JSON.stringify(data)) > maxCatalogBytes)
    throw new Problem(413, "The workspace exceeds 3.5 MiB.");
  const record = {
    ownerId,
    id: "catalog",
    securityEnabled: !!data.securitySources?.osv,
    data,
    updatedAt,
  };
  const saved =
    version === null ? await store.create(record) : await store.replace(record, version);
  const security = await readSecurity(store, ownerId, data, updatedAt, true);
  return { version: saved._etag, updatedAt, security };
}
