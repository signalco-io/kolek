# Kolek design

The [interactive brand guide](../src/app/brand/page.tsx) lives at `/brand/` in every build. Download the [SVG mark](../public/brand/mark.svg) or [PNG mark](../public/brand/mark.png). The three parts of the K share the same stroke weight. Leave at least one vertical stroke of clear space.

Use Geist Sans, sentence case and short action labels. Use neutral surfaces and the Ember accent sparingly. Preserve readable text and focus states in both themes. Shared colors, type and controls live in [base.css](../src/app/base.css).

People can choose one of six illustrated landscapes. Each pairs a cover with a distinct emblem for narrow lists and pinned navigation. A cover never signals health or priority. Run `pnpm brand` to regenerate the artwork and mark exports with Sharp. Commit changed assets with their source.
