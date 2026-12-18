import { setImmediate } from "node:timers/promises";
import { unzipSync } from "fflate";
import compare from "semver/functions/compare.js";
import valid from "semver/functions/valid.js";
import { z } from "zod";
import { type Advisory, advisory, affected, detail, type PackageQuery } from "./advisory-feeds.ts";

const ecosystems = new Set([
  "npm",
  "NuGet",
  "Maven",
  "Packagist",
  "PyPI",
  "Go",
  "crates.io",
  "RubyGems",
  "Pub",
]);
const mib = 1024 * 1024;
const maxArchive = 320 * mib;
const range = z.object({
  type: z.string(),
  events: z.array(z.record(z.string(), z.string())),
});
// Keep the (potentially large) enumerated version lists out of the online detail cache.
const bulkRecord = detail.extend({
  affected: z
    .array(
      affected.extend({
        versions: z.array(z.string()).optional(),
        ranges: z.array(range).optional(),
      }),
    )
    .optional(),
});

async function archive(ecosystem: string, signal: AbortSignal, send: typeof fetch) {
  const url = `https://storage.googleapis.com/osv-vulnerabilities/${ecosystem}/all.zip`;
  const response = await send(url, { signal, redirect: "error", cache: "no-store" });
  if (
    response.status !== 200 ||
    !response.body ||
    Number(response.headers.get("content-length")) > maxArchive
  ) {
    await response.body?.cancel();
    throw new Error("OSV archive unavailable.");
  }
  // Grow in place to avoid duplicating a large archive during concatenation.
  const buffer = new ArrayBuffer(0, { maxByteLength: maxArchive });
  const bytes = new Uint8Array(buffer);
  for await (const chunk of response.body) {
    signal.throwIfAborted();
    const offset = buffer.byteLength;
    if (offset + chunk.length > maxArchive) throw new Error("OSV archive too large.");
    buffer.resize(offset + chunk.length);
    bytes.set(chunk, offset);
  }
  let remaining = 160 * mib;
  let count = 0;
  let selected = 0;
  const records = unzipSync(bytes, {
    filter({ name, size, originalSize }) {
      if (++count > 500_000) throw new Error("Too many OSV archive entries.");
      // OpenSSF malware reports have no CVEs. Skip them before inflation.
      if (name.startsWith("MAL-") || !name.endsWith(".json")) return false;
      const limit = Math.max(size, originalSize);
      remaining -= limit;
      if (limit > 2 * mib || remaining < 0 || ++selected > 50_000)
        throw new Error("OSV archive expands beyond the limit.");
      return true;
    },
  });
  if (!selected || Object.keys(records).length !== selected)
    throw new Error("Invalid OSV archive.");
  return records;
}

function packageKey({ ecosystem, name }: Pick<PackageQuery, "ecosystem" | "name">) {
  if (ecosystem === "PyPI") return name.toLowerCase().replace(/[-_.]+/g, "-");
  if (ecosystem === "NuGet") return name.toLowerCase();
  return name;
}

// OSV events form a timeline. Fixed and limit are exclusive, last_affected is inclusive.
// For other version orders (including Git), only the explicit versions list can match.
function includes(version: string, { type, events }: z.infer<typeof range>) {
  if (type !== "SEMVER" || !valid(version)) return false;
  const changes = [];
  let beforeLimit: boolean | undefined;
  for (const event of events) {
    if (Object.keys(event).length !== 1) return false;
    const [kind, value] = Object.entries(event)[0];
    if (kind === "limit") {
      if (value !== "*" && !valid(value)) return false;
      beforeLimit ||= value === "*" || compare(version, value) < 0;
      continue;
    }
    const at = kind === "introduced" && value === "0" ? "0.0.0-0" : value;
    if (!valid(at) || !["introduced", "fixed", "last_affected"].includes(kind)) return false;
    changes.push({ kind, at });
  }
  if (beforeLimit === false) return false;
  let vulnerable = false;
  for (const { kind, at } of changes.sort((a, b) => compare(a.at, b.at))) {
    const order = compare(version, at);
    if (order < 0) break;
    if (kind !== "last_affected" || order > 0) vulnerable = kind === "introduced";
  }
  return vulnerable;
}

export async function offlineAdvisories(
  packages: PackageQuery[],
  signal: AbortSignal,
  send = fetch,
): Promise<Advisory[][]> {
  signal.throwIfAborted();
  if (packages.length > 10_000 || packages.some((p) => !ecosystems.has(p.ecosystem)))
    throw new Error("Unsupported OSV archive request.");
  const output = packages.map((): Advisory[] => []);
  const indexed = packages.map((p, index) => ({ ...p, index }));
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let hits = 0;
  for (const [ecosystem, queries] of Map.groupBy(indexed, (q) => q.ecosystem)) {
    signal.throwIfAborted();
    const targets = Map.groupBy(queries, packageKey);
    const records = await archive(ecosystem, signal, send);
    let read = 0;
    for (const [filename, bytes] of Object.entries(records)) {
      if (read++ % 500 === 0) await setImmediate();
      signal.throwIfAborted();
      const record = bulkRecord.parse(JSON.parse(decoder.decode(bytes)));
      if (filename !== `${record.id}.json`) throw new Error("Invalid OSV archive record.");
      if (record.withdrawn) continue;
      const matched = new Set<number>();
      for (const entry of record.affected ?? []) {
        const pkg = entry.package;
        if (pkg?.ecosystem !== ecosystem) continue;
        const candidates = targets.get(packageKey(pkg));
        if (!candidates) continue;
        // Composer strips a tag's leading v. OSV may enumerate the original tag.
        const versions = new Set(
          ecosystem === "Packagist"
            ? entry.versions?.map((v) => v.replace(/^v/, ""))
            : entry.versions,
        );
        for (const { version, index } of candidates) {
          if (matched.has(index)) continue;
          if (!versions.has(version) && !entry.ranges?.some((r) => includes(version, r))) continue;
          matched.add(index);
          const hit = advisory(record, { ...pkg, version });
          if (!hit.cves.length) continue;
          if (++hits > 20_000) throw new Error("Too many OSV matches.");
          output[index].push(hit);
        }
      }
    }
  }
  return output;
}
