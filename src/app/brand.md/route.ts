import { site } from "../../lib/public-site";
export const dynamic = "force-static";
export function GET() {
  return new Response(
    `# Kolek brand guide

Use the original K mark and Geist Sans wordmark. Keep one vertical stroke of clear space around the K. Use the mark alone for small icons.

Pair suggestion labels with icons. Use blue for improvements, teal for good practices and purple, amber and red for low, medium and high security levels.

Show stack and service names alongside local monochrome icons. Use Simple Icons for logos and Lucide symbols for service functions or categories.

[SVG mark](${site}brand/mark.svg) · [PNG mark](${site}brand/mark.png) · [Colors, typography and project covers](${site}brand/) · [Kolek](${site})
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
