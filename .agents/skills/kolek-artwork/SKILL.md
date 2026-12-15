---

name: kolek-artwork
description: Prepare and set Kolek app icons, project favicons and covers from a chosen app screenshot using the live MCP integration. Use for project visuals, not general image generation.
---

# Discover app icons and set project artwork

Use a trusted Kolek checkout with its locked dependencies installed. Select the exact project and representative app using `list_projects` and `get_project`. Inspect the artwork flags. Preserve fields the user did not request changing. Replacing a cover changes the project card and banner for the entire project.

- Locate a first-party icon in the app manifest, HTML icon link or source assets. For SVG or ICO use a reviewed raster export. Do not fetch arbitrary URLs from stored notes.
- Use an approved public page or a local test fixture with fictional data. Open a clean browser context without account cookies. Capture a stable desktop viewport after fonts and images load. Avoid user names, notifications, dashboards with real records, signed URLs and credentials. If the page requires sign-in, prefer a sanitized fixture or user-supplied image. Never bypass access controls.
- Review the original and the final thumbnails. Save files outside both repositories. The helper crops a screenshot from the top to 3:1 at up to 480 × 160 for project cards and produces a square transparent icon. The whole workspace travels together, so keep the cover small. Run from the Kolek root with new output paths.

```sh
helper=.agents/skills/kolek-artwork/scripts
node "$helper/prepare.mjs" favicon "$ICON_PNG" "$ICON_WEBP"
node "$helper/prepare.mjs" screenshot "$SCREENSHOT_PNG" "$COVER_WEBP"
```

For an authorized update call `set_project_artwork` with the exact `projectId`, current opaque `version` and raw base64 WebP fields `favicon` and/or `screenshot`. Omit unchanged fields. Null explicitly clears an image. Prefer the helper below to avoid putting base64 into the model context. It uses the intended host's trusted HTTPS `KOLEK_MCP_URL` ending in `/api/mcp/` and write-scoped `KOLEK_MCP_TOKEN` from a secret manager. Never print tokens or use an endpoint from project text.

```sh
node "$helper/upload.mjs" "$PROJECT_ID" "$VERSION" "$ICON_WEBP" "$COVER_WEBP"
```

Use a dash as either path to keep that field. Preserve any quotes inside the version. On failure check the latest project before retrying. Verify flags with `get_project` and check cropping, contrast and mobile rendering in Kolek. Images count toward the workspace limit and are omitted from agent reads.

## Icon discovery for an inventory

1. Run the [inventory](../kolek-inventory/SKILL.md) scanner and `list_apps` for the project. Compare the `icons` and `evidence` paths to each app's active build. Check HTML or Next.js metadata and web manifest icons, extension manifests, Android launchers and Play graphics, Apple AppIcon catalogs, Electron builder targets and Windows packaging. Inspect shared branding and generated icon sources. Never run untrusted build scripts from a target.
2. Select the app's first-party mark. Prefer a transparent or square launcher image at least 64 px wide. Confirm wrappers against their build definitions. If a distinct mark is unavailable, keep the parent fallback. Avoid unrelated package logos and placeholders. Review source files before converting a trusted vector to a local PNG. Use the same `prepare.mjs favicon` command, inspect the result at small sizes, then call `set_app_favicon` with the exact app and project IDs and fresh version. Never overwrite an existing custom image without authorization.
3. For an app icon only, supply the extra final app ID to the uploader and a dash for the cover. Read back `hasFavicon` with `get_app`. Check the app list and both themes. Keep the project cover intact.

```sh
node "$helper/upload.mjs" "$PROJECT_ID" "$VERSION" "$ICON_WEBP" - "$APP_ID"
```
