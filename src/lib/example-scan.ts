import type { Project } from "./catalog.ts";

// Additional fictional data for the read-only preview and browser fixtures.
export function exampleScan(p: Project) {
  const app = p.apps[0];
  const revision = "0123456789abcdef0123456789abcdef01234567";
  const updatedAt = p.updatedAt;
  const fullName = "kolek-example/field-guide";
  app.source = { repository: fullName, path: "apps/guide" };
  p.repositories = [
    {
      fullName,
      defaultBranch: "main",
      visibility: "private",
      scans: [
        {
          revision,
          checkedAt: updatedAt,
          coverage: "source",
          summary: "Checked the web client and its package lock.",
          limitations: "The hosting runtime still needs a provider check.",
          paths: ["apps/guide/package.json"],
          added: 1,
          changed: 0,
          removed: 0,
        },
      ],
      manifests: [
        {
          path: "apps/guide/package.json",
          lockfile: "pnpm-lock.yaml",
          appIds: [app.id],
          ecosystem: "npm",
          revision,
          updatedAt,
          dependencies: [
            {
              name: "field-maps",
              version: "2.4.0",
              constraint: "^2.4",
              resolution: "locked",
              scope: "runtime",
            },
          ],
        },
      ],
    },
  ];
  p.services = [
    {
      id: "sample-maps",
      name: "Field Maps",
      category: "Maps",
      purpose: "Public map tiles and styles.",
      access: "Request viewer access from the project maintainer.",
      source: "apps/guide/maps.ts",
      appIds: [app.id],
      updatedAt,
    },
  ];
  app.links = [
    { environment: "Local", url: "http://localhost:3000", updatedAt },
    { environment: "Preview", notes: "Open the preview from the pull request.", updatedAt },
  ];
}
