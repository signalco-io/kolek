import { z } from "zod";
import {
  type Catalog,
  type PrFinding,
  prCandidate,
  prLesson,
  prReview,
  pullRequestUrl,
  resolveReview,
  sameFinding,
} from "../src/lib/catalog.ts";
import { Problem } from "./store.ts";

export const reviewId = prReview.shape.id.describe(
  "One-time review ID from Suggestions → Learn from a PR.",
);
export const reportFields = {
  reviewId,
  source: pullRequestUrl,
  lesson: prLesson,
  findings: z.array(prCandidate).max(60),
};
const report = z.strictObject(reportFields);

export function readPrReview(data: Catalog, id: string) {
  const request = data.prReviews?.find((r) => r.id === id);
  if (!request) throw new Problem(404, "Pending PR review not found.");
  const review = resolveReview(data.projects, request);
  if (!review)
    throw new Problem(409, "The review scope changed. Cancel and select the apps again.");
  return review;
}

// Called on a private copy under the same ETag guard as other agent writes.
// Nothing is persisted if any target fails validation.
export function submitPrReview(data: Catalog, input: z.infer<typeof report>, updatedAt: string) {
  const { reviewId, lesson, findings, source } = input;
  const { source: approved, targets } = readPrReview(data, reviewId);
  if (source !== approved) throw new Problem(400, "The source PR differs from the request.");
  const saved: { projectId: string; appId: string; key: string }[] = [];
  const seen: PrFinding[] = [];
  for (const candidate of findings) {
    const target = targets.find((t) => t.appId === candidate.appId);
    if (
      !target ||
      target.revision !== candidate.revision ||
      (target.path !== "." &&
        candidate.path !== target.path &&
        !candidate.path.startsWith(`${target.path}/`))
    )
      throw new Problem(400, "Check the approved app, path and revision.");
    const project = data.projects.find((p) => p.id === target.projectId);
    if (!project) throw new Problem(404, "Project not found.");
    const { appId, ...location } = candidate;
    const finding: PrFinding = {
      id: crypto.randomUUID(),
      appId,
      updatedAt,
      review: { ...lesson, ...location, source, repository: target.repository },
    };
    if (seen.some((f) => sameFinding(f, finding)))
      throw new Problem(400, "Combine evidence for each location into one finding.");
    seen.push(finding);
    const existing = project.prFindings?.find((f) => sameFinding(f, finding));
    const key = `${appId}/${existing?.id ?? finding.id}`;
    if (project.ignored.includes(key) || project.completed?.some((c) => c.key === key)) continue;
    if (existing) {
      existing.review = finding.review;
      existing.updatedAt = updatedAt;
    } else {
      project.prFindings ??= [];
      if (project.prFindings.length >= 200)
        throw new Problem(400, "Project PR finding limit reached.");
      project.prFindings.push(finding);
    }
    project.updatedAt = updatedAt;
    saved.push({ projectId: project.id, appId, key });
  }
  data.prReviews = data.prReviews?.filter((r) => r.id !== reviewId);
  return { saved };
}
