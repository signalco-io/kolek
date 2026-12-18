import { handleSchedule } from "@vercel/schedules";
import { daily } from "../server/daily.ts";
import { refreshSecurity } from "../server/security.ts";
import { productionStore } from "../server/store.ts";

// The private function trigger in vercel.json restricts delivery to Vercel Schedules.
export const POST = handleSchedule(async ({ name, namespace, source }, request) => {
  if (
    request.method !== "POST" ||
    name !== "daily-advisories" ||
    namespace !== "default" ||
    source !== "static"
  )
    throw new Error("Unexpected advisory schedule.");
  if (process.env.VERCEL_ENV !== "production" || !process.env.KOLEK_ORIGIN)
    throw new Error("Scheduled checks are disabled on this host.");
  await daily(productionStore, refreshSecurity);
});
