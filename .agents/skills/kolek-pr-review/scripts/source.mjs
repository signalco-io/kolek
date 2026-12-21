import { spawnSync } from "node:child_process";
import { z } from "zod";
import { pullRequestUrl, scanInput } from "../../../../src/lib/catalog.ts";

const metadata = z.object({
  html_url: pullRequestUrl,
  merged: z.literal(true),
  merged_at: z.iso.datetime(),
  merge_commit_sha: scanInput.shape.revision,
  base: z.object({ repo: z.object({ visibility: z.enum(["public", "private", "internal"]) }) }),
});

// The caller supplies one approved PR. No target inventory, diff or PR text
// crosses the boundary of this helper, including when gh returns an error.
function github(command, args) {
  const { status, stdout } = spawnSync(command, args, {
    encoding: "utf8",
    stdio: "pipe",
    timeout: 30000,
    maxBuffer: 2 * 1024 * 1024,
  });
  return { status, stdout };
}

export function sourceReview(url, run = github) {
  const source = pullRequestUrl.parse(url);
  const [, , , owner, repo, , number] = source.split("/");
  const result = run("gh", [
    "api",
    "--hostname",
    "github.com",
    `repos/${owner}/${repo}/pulls/${number}`,
  ]);
  if (result.status !== 0) throw new Error("Could not verify the source PR.");
  const pr = metadata.parse(JSON.parse(result.stdout));
  if (pr.html_url.toLowerCase() !== source.toLowerCase()) throw new Error("Check the PR identity.");
  return {
    source,
    mergeCommit: pr.merge_commit_sha,
    mergedAt: pr.merged_at,
    visibility: pr.base.repo.visibility,
  };
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3) throw new Error();
    console.log(JSON.stringify(sourceReview(process.argv[2])));
  } catch {
    console.error(
      "Could not verify a merged PR. Check the GitHub URL, account, access and merge state.",
    );
    process.exitCode = 1;
  }
}
