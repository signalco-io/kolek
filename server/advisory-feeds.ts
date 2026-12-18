import gt from "semver/functions/gt.js";
import valid from "semver/functions/valid.js";
import { z } from "zod";
import { safe } from "../src/lib/catalog.ts";

export type PackageQuery = { ecosystem: string; name: string; version: string };
export type Advisory = {
  id: string;
  cves: string[];
  severity: "high" | "medium" | "low" | "unknown";
  summary: string;
  fixed?: string;
};

const osv = "https://api.osv.dev/v1";
const kev = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const cve = /^CVE-\d{4}-\d{4,19}$/;
const reference = z.object({
  id: safe(80).pipe(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:_.-]{0,79}$/)),
  modified: z.iso.datetime(),
});
const result = z.strictObject({
  vulns: z.array(reference).optional(),
  next_page_token: z.string().max(4096).optional(),
});
const severity = z.object({ severity: z.string().catch("").optional() });
const plainText = safe(240);
const release = safe(72);
const fallback = "OSV reports a vulnerability in this package version.";
function summary(text = "") {
  const line = text.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  // Keep the summary as plain text in both Suggestions and MCP. Neither the
  // advisory details nor any source-supplied links are needed.
  if (!line || /<\/?[a-z!]|\/\/|\b(?:www\.|javascript:|data:|mailto:)/i.test(line)) return fallback;
  return plainText.safeParse(line.slice(0, 240)).data ?? fallback;
}
export const affected = z.object({
  package: z.object({ ecosystem: z.string(), name: z.string() }).optional(),
  ecosystem_specific: severity.optional(),
  database_specific: severity.optional(),
  ranges: z
    .array(
      z.object({
        type: z.string(),
        events: z.array(
          z.object({ fixed: z.string().optional(), introduced: z.string().optional() }),
        ),
      }),
    )
    .optional(),
});
export const detail = reference.extend({
  withdrawn: z.iso.datetime().optional(),
  aliases: z.array(z.string()).optional(),
  summary: z.string().optional().transform(summary),
  database_specific: severity.optional(),
  affected: z.array(affected).optional(),
});
type Detail = z.infer<typeof detail>;
const catalog = z.object({
  count: z.number().int().positive(),
  vulnerabilities: z.array(z.object({ cveID: z.string().regex(cve) })),
});

// Keep only public feed data in memory. A new OSV modification timestamp invalidates the record.
type Cache = {
  records: Map<string, Detail>;
  kev?: { expires: number; ids: Set<string> };
};
const caches = new WeakMap<typeof fetch, Cache>();
function cacheFor(send: typeof fetch) {
  const cache = caches.get(send) ?? { records: new Map<string, Detail>() };
  caches.set(send, cache);
  return cache;
}

// Bound decoded bytes even for compressed or chunked responses. Never forward a
// package query on redirect or include remote error bodies in a workspace error.
async function readJson(send: typeof fetch, url: string, signal: AbortSignal, body?: string) {
  signal.throwIfAborted();
  const response = await send(url, {
    signal,
    redirect: "error",
    cache: "no-store",
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body }),
  });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error("Advisory source unavailable.");
  }
  let remaining = (url === kev ? 8 : 2) * 1024 * 1024;
  const bytes: Uint8Array[] = [];
  for await (const chunk of response.body) {
    signal.throwIfAborted();
    remaining -= chunk.length;
    if (remaining < 0) throw new Error("Advisory response too large.");
    bytes.push(chunk);
  }
  return JSON.parse(Buffer.concat(bytes).toString("utf8")) as unknown;
}

export async function queryKev(signal: AbortSignal, send = fetch): Promise<Set<string>> {
  signal.throwIfAborted();
  const cache = cacheFor(send);
  if (!cache.kev || cache.kev.expires <= Date.now()) {
    const { count, vulnerabilities } = catalog.parse(await readJson(send, kev, signal));
    const ids = new Set(vulnerabilities.map((v) => v.cveID));
    if (count !== vulnerabilities.length || ids.size !== count)
      throw new Error("Incomplete CISA catalog.");
    cache.kev = { ids, expires: Date.now() + 60 * 60 * 1000 };
  }
  return new Set(cache.kev.ids);
}

function level(values: (string | undefined)[]): Advisory["severity"] {
  const labels = values.map((value) => value?.toLowerCase());
  if (labels.includes("high") || labels.includes("critical")) return "high";
  if (labels.includes("medium") || labels.includes("moderate")) return "medium";
  return labels.includes("low") ? "low" : "unknown";
}

// OSV has already determined applicability. Only give upgrade guidance for
// explicit fixes on the queried package's release line, never a Git hash.
function fix(ranges: NonNullable<z.infer<typeof affected>["ranges"]>, version: string) {
  if (!valid(version)) return;
  const fixes = new Set<string>();
  for (const { type, events } of ranges) {
    if (type === "GIT") continue;
    // Ecosystem-specific ordering is not generally SemVer. Only handle a
    // single explicit interval with a strictly higher numeric fix.
    if (type !== "SEMVER" && !(type === "ECOSYSTEM" && events.length === 2)) return;
    for (let i = 0; i < events.length; i += 2) {
      const start = events[i].introduced;
      if (!start || (start !== "0" && !valid(start))) return;
      if (start !== "0" && gt(start, version)) continue;
      const end = events[i + 1]?.fixed;
      if (!end || !valid(end) || !release.safeParse(end).success) return;
      if (gt(end, version)) fixes.add(end);
    }
  }
  if (fixes.size === 1) return [...fixes][0];
}

export function advisory(record: Detail, query: PackageQuery): Advisory {
  const matches = (record.affected ?? []).filter(
    (a) => a.package?.ecosystem === query.ecosystem && a.package.name === query.name,
  );
  const fixed = fix(
    matches.flatMap((m) => m.ranges ?? []),
    query.version,
  );
  return {
    id: record.id,
    cves: [...new Set([record.id, ...(record.aliases ?? [])].filter((id) => cve.test(id)))],
    severity: level([
      record.database_specific?.severity,
      ...matches.flatMap((m) => [m.ecosystem_specific?.severity, m.database_specific?.severity]),
    ]),
    summary: record.summary,
    ...(fixed ? { fixed } : {}),
  };
}

export async function queryOsv(
  packages: PackageQuery[],
  signal: AbortSignal,
  send = fetch,
): Promise<Advisory[][]> {
  signal.throwIfAborted();
  if (packages.length > 10_000) throw new Error("Too many package queries.");
  const ids = packages.map(() => new Set<string>());
  const revisions = new Map<string, string>();
  let pages = 0;
  let hits = 0;
  for (let start = 0; start < packages.length; start += 100) {
    let pending = packages.slice(start, start + 100).map(({ ecosystem, name, version }, i) => ({
      index: start + i,
      query: { package: { ecosystem, name }, version },
    }));
    while (pending.length) {
      if (++pages > 200) throw new Error("Too many OSV pages.");
      const body = JSON.stringify({ queries: pending.map((p) => p.query) });
      const { results } = z
        .object({ results: z.array(result).length(pending.length) })
        .parse(await readJson(send, `${osv}/querybatch`, signal, body));
      // Each token applies to one original query, even when its neighbors have no more pages.
      pending = results.flatMap(({ vulns, next_page_token }, i) => {
        const { index, query } = pending[i];
        for (const { id, modified } of vulns ?? []) {
          ids[index].add(id);
          revisions.set(id, modified);
          if (++hits > 20_000 || revisions.size > 500) throw new Error("Too many OSV results.");
        }
        return next_page_token ? [{ index, query: { ...query, page_token: next_page_token } }] : [];
      });
    }
  }

  const cache = cacheFor(send).records;
  const records = new Map<string, Detail>();
  const entries = [...revisions];
  const concurrency = 8;
  for (let i = 0; i < entries.length; i += concurrency) {
    await Promise.all(
      entries.slice(i, i + concurrency).map(async ([id, modified]) => {
        const key = `${id}/${modified}`;
        let record = cache.get(key);
        if (!record) {
          const value = await readJson(send, `${osv}/vulns/${encodeURIComponent(id)}`, signal);
          record = detail.parse(value);
          if (record.id !== id || Buffer.byteLength(JSON.stringify(record)) > 64 * 1024)
            throw new Error("Unexpected OSV record.");
          if (cache.size >= 512) cache.delete(cache.keys().next().value ?? "");
          cache.set(key, record);
        }
        if (!record.withdrawn) records.set(id, record);
      }),
    );
  }
  return ids.map((matches, index) =>
    [...matches].flatMap((id) => {
      const record = records.get(id);
      return record ? [advisory(record, packages[index])] : [];
    }),
  );
}
