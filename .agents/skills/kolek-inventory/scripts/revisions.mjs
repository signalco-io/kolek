import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { id, repoInfo, safe, scanInput } from "../../../../src/lib/catalog.ts";

class InputError extends Error {}
const batchSize = 20;
// Strip notes, activity and other fields before constructing the query or report.
const fullName = z
  .string()
  .regex(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\/[A-Za-z0-9_.-]+$/)
  .pipe(repoInfo.shape.fullName);
const rows = z.array(
  z.object({
    projectId: safe(60).pipe(id),
    ...repoInfo.pick({ defaultBranch: true, visibility: true, fork: true, archived: true }).shape,
    fullName,
    latest: z.object({
      revision: scanInput.shape.revision,
      coverage: scanInput.shape.coverage,
      checkedAt: z.iso.datetime(),
    }),
    lastSourceCheckedAt: z.iso.datetime().nullable(),
    staleManifestCount: z.int().nonnegative(),
  }),
);
const page = z
  .object({
    repositories: rows,
    nextOffset: z.null(),
    total: z.int().nonnegative().optional(),
    offset: z.literal(0).optional(),
  })
  .refine((p) => p.total === undefined || p.total === p.repositories.length)
  .transform((p) => p.repositories);
const repository = z.object({
  nameWithOwner: fullName,
  visibility: z.enum(["PUBLIC", "PRIVATE", "INTERNAL"]),
  isArchived: z.boolean(),
  isFork: z.boolean(),
  defaultBranchRef: z
    .object({
      name: repoInfo.shape.defaultBranch,
      target: z.object({ oid: scanInput.shape.revision }).nullable(),
    })
    .nullable(),
});

function github(args, input) {
  const { status, stdout } = spawnSync("gh", args, {
    input,
    encoding: "utf8",
    timeout: 30000,
    stdio: "pipe",
  });
  return { status, stdout };
}

function heads(batch, run) {
  // Both arguments are validated GitHub names. Send only these, via stdin.
  const fields = batch.map(({ fullName }, i) => {
    const [owner, name] = fullName.split("/");
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}, followRenames: true) {
      nameWithOwner visibility isArchived isFork defaultBranchRef { name target { oid } }
    }`;
  });
  try {
    const result = run(
      ["api", "graphql", "--hostname", "github.com", "--input", "-"],
      JSON.stringify({ query: `query { ${fields.join("\n")} }` }),
    );
    const { data, errors = [] } = JSON.parse(result.stdout);
    // gh can exit nonzero while returning useful data for unaffected aliases.
    if (!data || (!errors.length && result.status !== 0)) return [];
    const failed = new Map();
    for (const error of errors) {
      const key = error.path?.[0];
      if (!batch.some((_, i) => key === `r${i}`)) return [];
      failed.set(
        key,
        error.type === "NOT_FOUND" || error.type === "FORBIDDEN"
          ? "missingOrInaccessible"
          : "lookupFailed",
      );
    }
    return batch.map((_, i) => {
      const key = `r${i}`;
      if (failed.has(key)) return failed.get(key);
      if (data[key] === null) return "missingOrInaccessible";
      const result = repository.safeParse(data[key]);
      return result.success ? result.data : "lookupFailed";
    });
  } catch {
    // Never echo raw CLI errors, GraphQL messages or unvalidated responses.
    return [];
  }
}

export function revisions(input, args = [], run = github) {
  if (
    args.length &&
    (args.length !== 2 || args[0] !== "--before" || !z.iso.date().safeParse(args[1]).success)
  )
    throw new InputError("Use --before YYYY-MM-DD or omit it.");
  const list = Array.isArray(input) ? rows.safeParse(input) : page.safeParse(input);
  if (!list.success)
    throw new InputError(
      "Supply a complete list_repositories response or merge all pages into one valid array.",
    );
  const records = list.data;
  if (new Set(records.map((r) => r.fullName.toLowerCase())).size !== records.length)
    throw new InputError("Duplicate repository. Re-read all pages at one workspace version.");

  const attention = [];
  let unverified = 0;
  for (let start = 0; start < records.length; start += batchSize) {
    const batch = records.slice(start, start + batchSize);
    const results = heads(batch, run);
    for (const [i, row] of batch.entries()) {
      const result = results[i] ?? "lookupFailed";
      const reasons = [];
      /** @type {Record<string, string | boolean>} */
      const current = {};
      if (typeof result === "string") {
        reasons.push(result);
        unverified++;
      } else {
        const head = result.defaultBranchRef?.target?.oid;
        if (!head) {
          reasons.push("noHead");
          unverified++;
        } else {
          current.revision = head;
          if (head !== row.latest.revision) reasons.push("changed");
        }
        if (result.nameWithOwner.toLowerCase() !== row.fullName.toLowerCase()) {
          reasons.push("moved");
          current.fullName = result.nameWithOwner;
        }
        const metadata = {
          defaultBranch: result.defaultBranchRef?.name,
          visibility: result.visibility.toLowerCase(),
          fork: result.isFork,
          archived: result.isArchived,
        };
        for (const [key, value] of Object.entries(metadata)) {
          if (value !== undefined && row[key] !== undefined && row[key] !== value) {
            reasons.push(`${key}Changed`);
            current[key] = value;
          }
        }
      }
      if (row.latest.coverage !== "source") reasons.push(row.latest.coverage);
      if (row.staleManifestCount) reasons.push("staleManifests");
      if (
        args.length &&
        (!row.lastSourceCheckedAt || Date.parse(row.lastSourceCheckedAt) < Date.parse(args[1]))
      )
        reasons.push(row.lastSourceCheckedAt ? "oldSource" : "noSourceReview");
      if (reasons.length) attention.push({ ...row, reasons, current });
    }
  }
  const priority = (r) =>
    r.reasons.includes("changed") || r.reasons.includes("moved") ? 0 : !r.current.revision ? 1 : 2;
  attention.sort((a, b) => priority(a) - priority(b));
  return { total: records.length, clean: records.length - attention.length, unverified, attention };
}

if (import.meta.main) {
  try {
    if (process.stdin.isTTY) throw new InputError("Supply list_repositories JSON on stdin.");
    const result = revisions(JSON.parse(readFileSync(0, "utf8")), process.argv.slice(2));
    console.log(JSON.stringify(result));
    if (result.unverified) process.exitCode = 2;
  } catch (error) {
    console.error(
      JSON.stringify({
        error: error instanceof InputError ? error.message : "Supply valid JSON on stdin.",
      }),
    );
    process.exitCode = 1;
  }
}
