# Hosting and architecture

## Deploy

Kolek builds one Next.js App Router application with React, TypeScript and local fonts. Run `pnpm install --frozen-lockfile` and `pnpm build` on Node.js 26. Serve only the generated `out/` directory on an HTTPS static host. Preserve directory index files for `/` and `/brand/`. Use localhost for local development.

The Signalco Vercel project uses the repository root, the Other preset and [vercel.json](../vercel.json). The Git integration builds main for production and can build previews from branches. GitHub Actions validates changes independently. The checks use read-only repository access and require no project secrets. Vercel can publish before GitHub checks finish.

There is no always-on process, server function, managed database, scheduler, telemetry client or paid model call in the app. Builds, asset traffic and hosting plan charges still depend on the provider. No domain is required.

To roll back the site, promote a previously verified production deployment in Vercel or revert the change in Git. Verify the home page, brand guide and a local edit after deployment. A deployment rollback does not revert browser data. Back up before changing origins or migrating data formats.

## Boundaries

- The static bundle includes only [fictional examples](../src/lib/sample.ts). Never put real inventory in source files or build variables.
- [The catalog](../src/lib/catalog.ts) defines the versioned schema, technology matching, ignored keys and export projection. Version rules require concrete semantic versions. Missing or invalid versions yield no match. Absence of suggestions says nothing about security.
- User changes are stored in localStorage. A stale tab refuses to overwrite a changed workspace. Reload it to pick up saved changes. Local storage has browser-specific limits and no server recovery.
- The [MCP adapter](../scripts/mcp.ts) reads an explicit, reviewed snapshot on demand. It is separate from the website.

## Future shared workspace

When shared reads and writes are needed, keep one application and move the catalog behind authenticated, workspace-scoped capabilities used by both the UI and MCP. Evaluate a scale-to-zero Postgres database with migrations and an owner boundary before introducing continuous sync. Preserve source, observation time and edit time separately.

For cross-project advisories, store versioned rules and evaluate them against observed apps when data or rules change. Keep decisions scoped to the rule revision and app. Apply the same exclusions to UI, searches and agent results. Distinguish incomplete inventory from known unaffected apps. A new advisory source needs attribution, freshness and review before automated action.
