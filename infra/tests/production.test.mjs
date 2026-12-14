import assert from "node:assert/strict";
import { test } from "node:test";
import pulumi from "@pulumi/pulumi";

test("provision on-demand production resources and scoped data access", async () => {
  const resources = [];
  const subscriptionId = "00000000-0000-0000-0000-000000000001";
  pulumi.runtime.setAllConfig({ "azure-native:subscriptionId": subscriptionId });
  pulumi.runtime.setMocks(
    {
      newResource(args) {
        const { name, inputs } = args;
        resources.push(args);
        const values = {
          ...inputs,
          name:
            inputs.containerName ??
            inputs.databaseName ??
            inputs.accountName ??
            inputs.resourceGroupName ??
            name,
          tenantId: "tenant",
          clientId: "client",
          principalId: "runtime",
          primaryEndpoints: { blob: "https://example.blob.core.windows.net/" },
          documentEndpoint: "https://example.documents.azure.com:443/",
        };
        return { id: `/resources/${name}`, state: values };
      },
      call: ({ inputs }) => inputs,
    },
    "kolek",
    "production",
    false,
  );
  await pulumi.runtime.runInPulumiStack(async () => {
    const stack = await import("../dist/index.js");
    await pulumi.output(stack.bindings).promise();
    const settings = await pulumi.output(stack.runtimeSettings).promise();
    assert.equal(settings.COSMOSDB_CONTAINER, "workspaces");
    assert.equal(settings.AZURE_BLOB_CONTAINER, "backups");
    assert.deepEqual(Object.keys(settings).sort(), [
      "AZURE_BLOB_CONTAINER",
      "AZURE_BLOB_ENDPOINT",
      "AZURE_CLIENT_ID",
      "AZURE_TENANT_ID",
      "COSMOSDB_CONTAINER",
      "COSMOSDB_DATABASE",
      "COSMOSDB_ENDPOINT",
    ]);
  });
  const resource = (name) => {
    const found = resources.find((r) => r.name === name);
    assert.ok(found, name);
    return found.inputs;
  };
  const account = resource("inventory");
  assert.equal(account.disableLocalAuth, true);
  assert.equal(account.disableKeyBasedMetadataWriteAccess, true);
  assert.equal(account.locations.length, 1);
  assert.deepEqual(account.capabilities, [{ name: "EnableServerless" }]);
  assert.equal(account.backupPolicy.continuousModeProperties.tier, "Continuous7Days");
  const container = resource("workspaces");
  assert.deepEqual(container.resource.partitionKey.paths, ["/ownerId"]);
  assert.equal(container.options?.throughput, undefined);
  assert.equal(container.resource.defaultTtl, -1);
  assert.equal(container.resource.indexingPolicy.indexingMode, "consistent");
  assert.deepEqual(container.resource.indexingPolicy.excludedPaths, [{ path: "/*" }]);
  const storage = resource("data");
  assert.equal(storage.allowBlobPublicAccess, false);
  assert.equal(storage.allowSharedKeyAccess, false);
  assert.equal(storage.sku.name, "Standard_LRS");
  assert.equal(storage.enableHttpsTrafficOnly, true);
  assert.equal(resource("backups").publicAccess, "None");
  assert.equal(resource("blob-service").deleteRetentionPolicy.days, 7);
  const federation = resource("vercel-production");
  assert.equal(federation.subject, "owner:signalco:project:kolek:environment:production");
  assert.equal(federation.issuer, "https://oidc.vercel.com/signalco");
  assert.equal(
    resource("inventory-access").scope,
    "/resources/inventory/dbs/kolek/colls/workspaces",
  );
  assert.equal(resource("backup-access").scope, "/resources/backups");
  for (const key of ["inventory-access", "backup-access"])
    assert.equal(resource(key).principalId, "runtime");
  assert.equal(resources.filter((r) => r.type.includes("FederatedIdentityCredential")).length, 1);
});
