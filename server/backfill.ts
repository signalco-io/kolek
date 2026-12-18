import { catalog, securityReport } from "../src/lib/catalog.ts";
import { type PackageQuery, queryKev } from "./advisory-feeds.ts";
import { offlineAdvisories } from "./offline-advisories.ts";
import { inventory, matchedFindings, reportId } from "./security.ts";
import { Problem, type Store } from "./store.ts";

// Only an operator can arm the production schedule. A fixed cohort and short
// window prevent later deployments or the next day's check from enrolling users.
export function backfillOptions(value: string | undefined, now = Date.now()) {
  if (!value) return;
  const [mode, date, extra] = value.split("/");
  const cutoff = Date.parse(date);
  if (
    (mode !== "preview" && mode !== "apply") ||
    extra !== undefined ||
    !Number.isFinite(cutoff) ||
    new Date(cutoff).toISOString() !== date ||
    cutoff > now
  )
    throw new Error("Invalid advisory backfill configuration.");
  if (now - cutoff >= 24 * 60 * 60 * 1000) return;
  return { cutoff, apply: mode === "apply" };
}

type Candidate = {
  ownerId: string;
  version: string;
  input: ReturnType<typeof inventory>;
  start: number;
};

// Keep the one-time snapshot separate from the catalog. No OSV API calls,
// account changes, or replacement of a customer's existing report.
export async function backfill(
  store: Store,
  options: { cutoff: number; apply: boolean },
  signal: AbortSignal,
  match = offlineAdvisories,
  kev = queryKev,
) {
  if (!store.catalogOwners) throw new Error("Missing catalog index.");
  const totals = {
    catalogs: 0,
    enabled: 0,
    disabled: 0,
    outsideCohort: 0,
    existing: 0,
    empty: 0,
    eligible: 0,
    versions: 0,
    findings: 0,
    exploited: 0,
    written: 0,
    changed: 0,
    deferred: 0,
    failed: 0,
  };
  const batch: Candidate[] = [];
  const packages: PackageQuery[] = [];
  for (const ownerId of new Set(await Array.fromAsync(store.catalogOwners()))) {
    signal.throwIfAborted();
    totals.catalogs++;
    try {
      const row = await store.read(ownerId, "catalog");
      if (!row) {
        totals.changed++;
        continue;
      }
      const data = catalog.parse(row.data);
      if (data.securitySources) {
        if (data.securitySources.osv) totals.enabled++;
        else totals.disabled++;
        continue;
      }
      if (
        data.sample ||
        typeof row.updatedAt !== "string" ||
        !(Date.parse(row.updatedAt) <= options.cutoff)
      ) {
        totals.outsideCohort++;
        continue;
      }
      if (await store.read(ownerId, reportId)) {
        totals.existing++;
        continue;
      }
      const input = inventory(data);
      if (!input.packages.length) {
        totals.empty++;
        continue;
      }
      if (input.packages.length > 10_000) {
        totals.failed++;
        continue;
      }
      if (packages.length + input.packages.length > 10_000 || batch.length >= 100) {
        totals.deferred++;
        continue;
      }
      batch.push({ ownerId, version: row._etag, input, start: packages.length });
      packages.push(...input.packages);
    } catch {
      totals.failed++;
    }
  }
  totals.eligible = batch.length;
  totals.versions = packages.length;
  if (!packages.length) return totals;
  const attemptedAt = new Date().toISOString();
  const [matches, known] = await Promise.all([match(packages, signal), kev(signal)]);
  if (matches.length !== packages.length) throw new Error("Incomplete local advisory results.");
  for (const { ownerId, version, input, start } of batch) {
    signal.throwIfAborted();
    try {
      const findings = matchedFindings(
        input,
        matches.slice(start, start + input.packages.length),
        known,
      );
      if (!findings) {
        totals.failed++;
        continue;
      }
      const report = securityReport.parse({
        offline: true,
        attemptedAt,
        checkedAt: new Date().toISOString(),
        checked: input.packages.length,
        skipped: input.skipped,
        findings,
      });
      if ((await store.read(ownerId, "catalog"))?._etag !== version) {
        totals.changed++;
        continue;
      }
      if (options.apply) {
        const created = await store.create({ id: reportId, ownerId, report });
        // Do not leave a snapshot behind if an opt-out raced the insert.
        if ((await store.read(ownerId, "catalog"))?._etag !== version) {
          await store.remove(created);
          totals.changed++;
          continue;
        }
        if ((await store.read(ownerId, reportId))?._etag !== created._etag) {
          totals.changed++;
          continue;
        }
        totals.written++;
      }
      totals.findings += findings.length;
      totals.exploited += findings.filter((f) => f.exploited).length;
    } catch (error) {
      if (error instanceof Problem && error.status === 409) totals.changed++;
      else totals.failed++;
    }
  }
  return totals;
}
