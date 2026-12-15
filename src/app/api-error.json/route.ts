export const dynamic = "force-static";

export function GET() {
  return Response.json({
    status: 404,
    code: "not_found",
    error: "not_found",
    message: "Unknown Kolek API endpoint.",
    resolution: "See /openapi.json or /developers/ for supported requests.",
  });
}
