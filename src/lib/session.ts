import { type Catalog, catalog, type SecurityReport, securityReport } from "./catalog";

export type Enrollment = "invite" | "open" | "closed";
export type Remote = {
  data: Catalog;
  security?: SecurityReport;
  version: string | null;
  sessionId: string;
  expires: number;
  updatedAt: string | null;
};
export type RequestCloud = typeof request;
export class SignedOut extends Error {
  registration: Enrollment;
  constructor(registration: Enrollment) {
    super("Your session has ended. Sign in again.");
    this.registration = registration;
  }
}
export async function request(payload: Record<string, unknown>, sessionId?: string) {
  const response = await fetch("/api/cloud/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(sessionId ? { "X-Kolek-Session": sessionId } : {}),
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Cloud storage is unavailable on this host.");
  const result = await response.json();
  if (response.status === 401 && payload.op !== "finish")
    throw new SignedOut(result.registration ?? "invite");
  if (response.status === 409)
    throw new Error(
      "The workspace changed. Reload and review the latest version before trying again.",
    );
  if (!response.ok) throw new Error(result.error ?? "Cloud request failed.");
  return result;
}
export async function readWorkspace(send: RequestCloud): Promise<Remote> {
  const remote = await send({ op: "read" });
  return {
    ...remote,
    security: securityReport.optional().parse(remote.security),
    data: catalog.parse(remote.data ?? { version: 1, sample: false, projects: [] }),
  };
}
