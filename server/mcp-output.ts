import { z } from "zod";
import {
  categories,
  dependencyInput,
  id,
  manifestPath,
  name,
  pullRequestUrl,
  repositoryName,
  reviewTarget,
  serviceInput,
  snapshotSchema,
  suggestionCategory,
  suggestionKey,
  tool,
} from "../src/lib/catalog.ts";

// Both transports publish the same inventory projections. Reuse the export
// schemas so artwork and private decision records stay out of the contract.
const project = snapshotSchema.shape.projects.element;
const app = project.shape.apps.element;
const suggestion = project.shape.suggestions.element;
const repository = project.shape.repositories.unwrap().element;
const scan = repository.shape.scans.element;
const manifest = repository.shape.manifests.element;
const count = z.int().nonnegative();
const timestamp = z.iso.datetime();
const version = z
  .string()
  .describe("Opaque workspace version. Use the latest value for any write.");
const paging = {
  total: count,
  nextOffset: count.nullable().describe("Start of the next page, or null when complete."),
};
const owner = { projectId: id, project: name };
const appLabel = app.pick({ id: true, name: true, types: true, lifecycle: true });
const file = {
  path: manifestPath,
  ecosystem: name,
  lockfile: manifestPath.optional(),
  revision: scan.shape.revision,
  updatedAt: timestamp,
};
const fileSummary = z.strictObject({ ...file, appIds: z.array(id), packageCount: count });
const useCount = { appCount: count, projectCount: count };
const matched = z.strictObject({
  name: z.string(),
  alias: dependencyInput.shape.alias,
  version: z.string(),
  possible: suggestion.shape.possible,
  ecosystem: name.optional(),
  repository: repositoryName.optional(),
  path: manifestPath.optional(),
  revision: scan.shape.revision.optional(),
  stale: z.boolean().optional(),
});
const rows = {
  projects: z.strictObject({
    id,
    name,
    groups: project.shape.groups,
    updatedAt: timestamp,
    appCount: count,
    links: project.shape.links,
    repositories: z.array(repositoryName).optional(),
    apps: z.array(appLabel).optional(),
  }),
  apps: appLabel.extend({
    ...owner,
    source: app.shape.source,
    updatedAt: timestamp,
    hasFavicon: app.shape.hasFavicon,
    openCount: count,
    stack: z.array(tool.pick({ name: true, version: true, category: true })).optional(),
    links: app.shape.links,
    projectLinks: project.shape.links,
    key: suggestion.shape.key.optional(),
    possible: suggestion.shape.possible,
    matched: z.array(matched).optional(),
    matchedCount: count.optional(),
  }),
  repositories: repository.omit({ scans: true, manifests: true }).extend({
    projectId: id,
    project: name.optional(),
    latest: scan.partial({ summary: true, added: true, changed: true, removed: true }),
    lastSourceCheckedAt: timestamp.nullable(),
    staleManifestCount: count,
    manifestCount: count,
    packageCount: count,
    scans: repository.shape.scans.optional(),
    paths: scan.shape.paths,
    manifests: z.array(fileSummary).optional(),
  }),
  packages: z.union([
    z.strictObject({
      ...owner,
      repository: repositoryName,
      ...file,
      appIds: z.array(id),
      stale: z.boolean(),
      ...dependencyInput.shape,
    }),
    z.strictObject({
      name: dependencyInput.shape.name,
      ecosystem: name,
      versions: z.array(z.string()),
      ...useCount,
      declarationCount: count,
      unresolvedCount: count.optional(),
      workspaceCount: count.optional(),
      staleCount: count.optional(),
    }),
  ]),
  knowledge: z.strictObject({
    ...owner,
    id: id.optional(),
    appId: id.nullable(),
    app: name.optional(),
    category: z.enum([...categories, "Finding"]),
    title: name,
    body: z.string().optional(),
    technology: name.optional(),
    source: z.string().optional(),
    updatedAt: timestamp,
  }),
  services: serviceInput
    .partial({ purpose: true, access: true, source: true })
    .extend({ ...owner, id, updatedAt: timestamp }),
  technologies: z.strictObject({
    name,
    appCount: count,
    versions: z.array(z.strictObject({ version: z.string(), appCount: count })),
  }),
  suggestions: suggestion
    .omit({ key: true, app: true, appId: true, ignored: true, archived: true, possible: true })
    .extend({
      ...useCount,
      possibleAppCount: count
        .optional()
        .describe("Apps in appCount that need an exact version check."),
    }),
};
export type ListName = keyof typeof rows;
export function listOutput(key: ListName, live: boolean) {
  return z.strictObject({
    ...(live ? { version } : {}),
    sample: z.boolean(),
    ...paging,
    [key]: z.array(rows[key]),
  });
}

const projectDetail = project.extend({
  repositories: z
    .array(
      repository.extend({
        manifests: z.array(z.union([fileSummary, manifest])),
      }),
    )
    .optional(),
});
const appDetail = app.extend({
  repository: repository
    .pick({ fullName: true, defaultBranch: true, visibility: true })
    .extend({ latest: scan })
    .optional(),
  manifests: z.array(z.strictObject({ ...file, repository: repositoryName, packageCount: count })),
  services: project.shape.services,
  entries: project.shape.entries,
  suggestions: project.shape.suggestions,
});
export const getProjectOutput = z.strictObject({
  version,
  project: projectDetail,
  artwork: z.strictObject({ favicon: z.boolean(), screenshot: z.boolean() }),
});
export const getAppOutput = z.strictObject({ version, projectId: id, app: appDetail });
export const snapshotProjectOutput = z.strictObject({
  sample: z.boolean(),
  project: projectDetail,
});
export const snapshotAppOutput = z.strictObject({
  sample: z.boolean(),
  projectId: id,
  app: appDetail,
});
export const reviewOutput = z.strictObject({
  version,
  source: pullRequestUrl,
  targets: z.array(
    reviewTarget.extend({
      project: name,
      app: name,
      stack: z.array(tool.pick({ name: true, version: true })),
    }),
  ),
});
export const previewOutput = z.strictObject({
  version,
  category: suggestionCategory,
  ...paging,
  existingId: id.optional(),
  truncated: z.boolean(),
  apps: z.array(
    z.strictObject({ ...owner, appId: id, app: name, possible: suggestion.shape.possible }),
  ),
});

const saved = z.strictObject({ version, updatedAt: timestamp });
const savedProject = saved.extend({ projectId: id });
const savedApp = savedProject.extend({ appId: id });
const savedSuggestion = savedApp.extend({ key: suggestionKey });
const savedService = savedProject.extend({ serviceId: id });
const savedEntry = savedProject.extend({ entryId: id });
export const changeOutputs = {
  record_scan: savedProject.extend({
    repository: repositoryName,
    manifestCount: count,
    added: count,
    changed: count,
    removed: count,
  }),
  add_service: savedService,
  update_service: savedService,
  submit_pr_review: saved.extend({
    saved: z.array(z.strictObject({ projectId: id, appId: id, key: suggestionKey })),
  }),
  create_suggestion: saved.extend({ suggestionId: id }),
  set_app_favicon: savedApp,
  create_project: savedProject,
  update_project: savedProject,
  ignore_suggestion: savedSuggestion,
  complete_suggestion: savedSuggestion,
  set_project_artwork: savedProject,
  add_app: savedApp,
  update_app: savedApp,
  update_dependency: savedApp,
  add_entry: savedEntry,
  update_entry: savedEntry,
};

export function reply(value: Record<string, unknown>, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    ...(isError ? { isError: true } : { structuredContent: value }),
  };
}
