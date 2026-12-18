import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { handleSchedule } from "@vercel/schedules";
import { POST } from "../api/advisories.ts";
import { daily } from "../server/daily.ts";
import { refreshSecurity } from "../server/security.ts";
import { azureStore } from "../server/store.ts";
import { memory } from "./memory.ts";

function dispatch(overrides: Record<string, string> = {}, method = "POST") {
  return new Request("https://example.test", {
    method,
    headers: {
      "ce-specversion": "1.0",
      "ce-type": "com.vercel.schedule.v1beta",
      "ce-source": "/schedule/default/daily-advisories",
      "ce-id": "execution-example",
      "ce-vssscheduleid": "schedule-example",
      "ce-vssschedulename": "daily-advisories",
      "ce-vssnamespace": "default",
      "ce-vssscheduledat": "2026-03-01T03:00:00Z",
      "ce-vssschedulesource": "static",
      "ce-vssexpression": "0 3 * * *",
      ...overrides,
    },
  });
}

function fixture(owners: string[]) {
  const { store } = memory();
  store.securityOwners = async function* () {
    yield* owners;
  };
  return (refresh: Parameters<typeof daily>[1]) => daily(() => store, refresh);
}

test("Vercel Schedules invokes a private function once a day at 03:00 UTC", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.crons, undefined);
  assert.deepEqual(config.schedules["daily-advisories"], {
    schedule: "0 3 * * *",
    timezone: "UTC",
    function: "api/advisories",
  });
  const handler = config.functions["api/advisories.ts"];
  assert.equal(handler.maxDuration, 300);
  assert.deepEqual(handler.experimentalTriggers, [{ type: "schedule/v1beta" }]);
  assert.doesNotMatch(JSON.stringify(config.routes), /advisories/);
});

test("the SDK rejects malformed events and only the expected production schedule reaches storage", async (t) => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    VERCEL_ENV: "preview",
    KOLEK_ORIGIN: "https://example.test",
  };
  t.mock.property(process, "env", env);
  assert.equal((await POST(new Request("https://example.test", { method: "POST" }))).status, 400);
  assert.equal((await POST(dispatch({ "ce-vssscheduledat": "not a date" }))).status, 400);
  await assert.rejects(POST(dispatch()), /disabled on this host/);
  env.VERCEL_ENV = "production";
  for (const request of [
    dispatch({}, "GET"),
    dispatch({ "ce-vssschedulename": "other" }),
    dispatch({ "ce-vssnamespace": "other" }),
    dispatch({ "ce-vssschedulesource": "dynamic" }),
  ])
    await assert.rejects(POST(request), /Unexpected advisory schedule/);
  // No Azure settings in the fixture. The real handler must propagate a
  // sanitized failure, instead of acknowledging a run that did no work.
  await assert.rejects(POST(dispatch()), { message: "Daily advisory check unavailable." });
  env.KOLEK_ORIGIN = "";
  await assert.rejects(POST(dispatch()), /disabled on this host/);
});

test("Cosmos enumerates just enabled owners through all pages, including empty pages", async () => {
  const records = {
    items: {
      query(sql: string, options: { enableScanInQuery: boolean }) {
        assert.equal(
          sql,
          "SELECT VALUE c.ownerId FROM c WHERE c.id = 'catalog' AND c.securityEnabled = true",
        );
        assert.equal(options.enableScanInQuery, true);
        return {
          async *getAsyncIterator() {
            yield { resources: ["first"] };
            yield { resources: [] };
            yield { resources: ["second"] };
          },
        };
      },
    },
  };
  const store = azureStore(records as never, {} as never);
  assert(store.securityOwners);
  assert.deepEqual(await Array.fromAsync(store.securityOwners()), ["first", "second"]);
});

test("daily rechecks consent after enumeration and skips a successful same-day replay", async () => {
  const { store } = memory();
  for (const ownerId of ["enabled", "disabled"]) {
    await store.create({
      id: "catalog",
      ownerId,
      data: {
        version: 1,
        sample: false,
        securitySources: { osv: ownerId === "enabled", kev: true },
        projects: [],
      },
    });
  }
  store.securityOwners = async function* () {
    yield "enabled";
    yield "disabled";
  };
  const invoke = () => daily(() => store, refreshSecurity);
  assert.deepEqual(await invoke(), { checked: 1, skipped: 1, failed: 0, remaining: 0 });
  assert.equal(await store.read("disabled", "advisories"), undefined);
  assert.deepEqual(await invoke(), { checked: 0, skipped: 2, failed: 0, remaining: 0 });
});

test("isolated workspace failures reach Schedules without exposing private data", async () => {
  const run = fixture(["a", "b", "c", "d", "e", "f", "b"]);
  const seen: string[] = [];
  let active = 0;
  let peak = 0;
  let fail = true;
  const handler = handleSchedule(async () => {
    await run(async (_store, owner, dailyCheck) => {
      assert.equal(dailyCheck, true);
      seen.push(owner);
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      if (fail && owner === "a") throw new Error("private");
      if (fail && owner === "b") return "failed";
      return owner === "c" ? "skipped" : "checked";
    });
  });
  await assert.rejects(handler(dispatch()), {
    message: "Daily advisory check incomplete. 2 failed, 0 deferred.",
  });
  assert.deepEqual(seen.sort(), ["a", "b", "c", "d", "e", "f"]);
  assert.equal(peak, 4);
  fail = false;
  const retry = await handler(dispatch());
  assert.equal(retry.status, 200);
  assert.equal(await retry.text(), "");
});

test("overlapping invocations share a conditional lease and release it after failures", async () => {
  const run = fixture(["a"]);
  let calls = 0;
  const invoke = () =>
    run(async () => {
      calls++;
      throw new Error("private");
    });
  const results = await Promise.allSettled([invoke(), invoke()]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(calls, 1);
  assert.equal((await run(async () => "checked"))?.checked, 1);
});

test("expired leases are reclaimable and an interrupted scan releases its lease", async () => {
  const { store } = memory();
  await store.create({ ownerId: "jobs", id: "advisories", expires: Date.now() - 1 });
  let interrupted = true;
  store.securityOwners = async function* () {
    yield "example";
    if (interrupted) throw new Error("private diagnostic detail");
  };
  const invoke = () =>
    daily(
      () => store,
      async () => "checked",
    );
  await assert.rejects(invoke(), { message: "Daily advisory check unavailable." });
  interrupted = false;
  assert.equal((await invoke())?.checked, 1);
});

test("a partial run starts with deferred workspaces on retry, even if Cosmos page order changes", async (t) => {
  const owners = ["a", "b", "c", "d", "e", "f"];
  const run = fixture(owners);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const attempt = async () => {
    const seen: string[] = [];
    await assert.rejects(
      run(async (_store, owner) => {
        seen.push(owner);
        await Promise.resolve();
        now += 63_000;
        return "checked";
      }),
      /0 failed, 2 deferred/,
    );
    return seen;
  };
  assert.deepEqual(await attempt(), ["a", "b", "c", "d"]);
  owners.reverse();
  assert.deepEqual(await attempt(), ["e", "f", "a", "b"]);
});
