import { site } from "../../lib/public-site";

export const dynamic = "force-static";
export function GET() {
  return new Response(
    `# 404 · Page not found

No public Kolek page exists at this address. Check the URL or visit the [developer guide](${site}developers/) and [agent instructions](${site}llms.txt).
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
