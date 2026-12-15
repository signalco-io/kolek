import { site } from "../../lib/public-site";
export const dynamic = "force-static";
export function GET() {
  return new Response(
    `# Kolek brand guide

Use the original K mark and Geist Sans wordmark. Keep one vertical stroke of clear space around the K. Use the mark alone for small icons.

[SVG mark](${site}brand/mark.svg) · [PNG mark](${site}brand/mark.png) · [Colors, typography and project covers](${site}brand/) · [Kolek](${site})
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
