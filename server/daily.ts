import { getDeadline } from "@vercel/functions";
import { Problem, type Store } from "./store.ts";

type Refresh = (
  store: Store,
  owner: string,
  daily: true,
) => Promise<"checked" | "skipped" | "failed">;

// Vercel can deliver the same schedule twice. A conditional lease covers
// the 300-second function lifetime and can be reclaimed after a hard timeout.
async function claim(store: Store) {
  const key = { ownerId: "jobs", id: "advisories" };
  const previous = await store.read(key.ownerId, key.id);
  if (Number(previous?.expires) > Date.now()) return;
  const lease = { ...key, expires: Date.now() + 310_000, offset: Number(previous?.offset) || 0 };
  try {
    const saved = previous ? await store.replace(lease, previous._etag) : await store.create(lease);
    return { lease, etag: saved._etag };
  } catch (error) {
    if (error instanceof Problem && error.status === 409) return;
    throw error;
  }
}

export async function daily(connect: () => Store, refresh: Refresh) {
  // Leave time for the last OSV requests and conditional writes to finish.
  const deadline = (getDeadline()?.getTime() ?? Date.now() + 300_000) - 50_000;
  const counts = { checked: 0, skipped: 0, failed: 0, remaining: 0 };
  try {
    const store = connect();
    if (!store.securityOwners) throw new Error("Missing workspace index.");
    const lock = await claim(store);
    if (!lock) return;
    const { lease, etag } = lock;
    try {
      // Cosmos page order isn't stable. Sort just the opaque IDs and rotate
      // after a partial run so the same workspaces aren't always at the end.
      const owners = [...new Set(await Array.fromAsync(store.securityOwners()))].sort();
      let next = 0;
      async function worker() {
        while (next < owners.length && Date.now() < deadline) {
          const owner = owners[(lease.offset + next++) % owners.length];
          try {
            counts[await refresh(store, owner, true)]++;
          } catch {
            counts.failed++;
          }
        }
      }
      await Promise.all(Array.from({ length: 4 }, worker));
      counts.remaining = owners.length - next;
      lease.offset = counts.remaining ? (lease.offset + next) % owners.length : 0;
    } finally {
      await store.replace({ ...lease, expires: 0 }, etag);
    }
  } catch {
    throw new Error("Daily advisory check unavailable.");
  }
  // handleSchedule marks any resolved callback as successful. Propagate
  // failures with aggregate counts only, never workspace IDs or storage errors.
  if (counts.failed || counts.remaining)
    throw new Error(
      `Daily advisory check incomplete. ${counts.failed} failed, ${counts.remaining} deferred.`,
    );
  return counts;
}
