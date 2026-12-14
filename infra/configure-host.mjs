import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL(".", import.meta.url));
const run = (bin, args, input) =>
  execFileSync(bin, args, { cwd, input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] });
const vercel = (...args) => JSON.parse(run("vercel", ["--scope", team, "api", ...args]));
const pulumi = (...args) =>
  run("pulumi", [...args, "--stack", "production", "--non-interactive"]).trim();
const team = "signalco";
const name = "kolek";
const [origin, operation = "check"] = process.argv.slice(2);
if (
  !origin ||
  !["check", "apply"].includes(operation) ||
  new URL(origin).origin !== origin ||
  new URL(origin).protocol !== "https:"
) {
  throw new Error("Usage: node infra/configure-host.mjs https://<production-host> [check|apply]");
}
const project = vercel(`/v9/projects/${name}`);
if (
  project.name !== name ||
  project.link?.org !== "signalco-io" ||
  project.link.repo !== name ||
  project.link.productionBranch !== "main" ||
  project.oidcTokenConfig?.enabled !== true ||
  project.oidcTokenConfig?.issuerMode !== "team" ||
  !project.targets?.production?.alias?.includes(new URL(origin).hostname)
) {
  throw new Error(
    "Expected the signalco-io/kolek main deployment with team OIDC and the selected alias.",
  );
}
const settings = JSON.parse(pulumi("stack", "output", "runtimeSettings", "--json"));
const bindings = JSON.parse(pulumi("stack", "output", "bindings", "--json"));
if (bindings.length !== 3 || !bindings.every((id) => id.startsWith("/subscriptions/")))
  throw new Error("Missing role assignments or federation.");
const id = /^[a-f0-9-]{36}$/i;
if (
  !id.test(settings.AZURE_CLIENT_ID) ||
  !id.test(settings.AZURE_TENANT_ID) ||
  !/^https:\/\/[a-z0-9-]+\.documents\.azure\.com(:443)?\/?$/.test(settings.COSMOSDB_ENDPOINT) ||
  !/^https:\/\/[a-z0-9]+\.blob\.core\.windows\.net\/?$/.test(settings.AZURE_BLOB_ENDPOINT) ||
  settings.COSMOSDB_DATABASE !== "kolek" ||
  settings.COSMOSDB_CONTAINER !== "workspaces" ||
  settings.AZURE_BLOB_CONTAINER !== "backups" ||
  Object.keys(settings).length !== 7
) {
  throw new Error("Unexpected production settings");
}
const variables = Object.entries({
  ...settings,
  KOLEK_ORIGIN: origin,
  NEXT_PUBLIC_KOLEK_CLOUD: "enabled",
}).map(([key, value]) => ({
  key,
  value,
  type: "encrypted",
  target: ["production"],
}));
console.log(
  "Production settings for",
  origin,
  variables.map((v) => v.key),
);
if (operation === "apply") {
  // The CLI rejects top-level arrays on stdin. Each upsert can safely be retried.
  for (const variable of variables) {
    const result = JSON.parse(
      run(
        "vercel",
        [
          "--scope",
          team,
          "api",
          `/v10/projects/${project.id}/env?upsert=true`,
          "--method",
          "POST",
          "--header",
          "Content-Type: application/json",
          "--input",
          "-",
        ],
        JSON.stringify(variable),
      ),
    );
    if (result.error || result.failed?.length) throw new Error(`Failed to set ${variable.key}`);
  }
  const { envs } = vercel(`/v9/projects/${project.id}/env`);
  for (const { key } of variables) {
    const matches = envs.filter((v) => v.key === key && v.target?.includes("production"));
    if (matches.length !== 1 || matches[0].target.length !== 1)
      throw new Error(`Expected one production-only setting for ${key}`);
  }
  console.log("Verified production environment keys. Redeploy main before testing.");
}
