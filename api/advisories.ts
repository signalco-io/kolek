import { getDeadline } from "@vercel/functions";
import { handleSchedule } from "@vercel/schedules";
import { backfill, backfillOptions } from "../server/backfill.ts";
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
  const deadline = getDeadline()?.getTime() ?? Date.now() + 300_000;
  const counts = await daily(productionStore, refreshSecurity);
  console.info("Daily advisories", counts ?? { busy: true });
  const options = backfillOptions(process.env.KOLEK_ADVISORY_BACKFILL);
  if (!counts || !options) return;
  const remaining = deadline - Date.now() - 15_000;
  if (remaining <= 0) throw new Error("No time left for advisory backfill.");
  const result = await backfill(productionStore(), options, AbortSignal.timeout(remaining)).catch(
    () => {
      throw new Error("Local advisory backfill unavailable.");
    },
  );
  console.info("Local advisory backfill", { apply: options.apply, ...result });
  if (result.failed || result.deferred || result.changed)
    throw new Error("Local advisory backfill incomplete. Review aggregate counts.");
});
