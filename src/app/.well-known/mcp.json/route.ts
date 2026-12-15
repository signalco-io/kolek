import { manifest } from "../../../lib/mcp-discovery";

export const dynamic = "force-static";
export async function GET() {
  return Response.json(await manifest());
}
