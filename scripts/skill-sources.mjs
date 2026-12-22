// Regenerate from the two JFrog CSVs linked in docs/mcp.md. Read only the
// source column, never ZIP URLs or scripts. Stable IDs preserve decisions.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const sources = new Set();
for (const [file, header, pattern] of [
  [process.argv[2], "host", /^[a-z0-9-]+\.surge\.sh$/],
  [process.argv[3], "repo", /^[a-z0-9-]+\/[a-z0-9._-]+$/],
]) {
  const [first, ...rows] = readFileSync(file, "utf8").trimEnd().split(/\r?\n/);
  if (!first.startsWith(`${header},skill,`) || !rows.length) throw new Error("Unexpected CSV");
  for (const row of rows) {
    const source = row.split(",", 1)[0].toLowerCase();
    if (!pattern.test(source)) throw new Error("Unexpected source identifier");
    sources.add(source);
  }
}
const entries = [...sources]
  .sort()
  .map((source) => [
    source,
    `skill-${createHash("sha256").update(source).digest("hex").slice(0, 20)}`,
  ]);
console.log(JSON.stringify(Object.fromEntries(entries), null, 2));
