import { openApi } from "../../lib/mcp-openapi";

export const dynamic = "force-static";
export async function GET() {
  return Response.json(await openApi());
}
