import { createHash } from "node:crypto";
import { RoleAssignment } from "@pulumi/azure-native/authorization/roleAssignment.js";
import { DatabaseAccount } from "@pulumi/azure-native/cosmosdb/databaseAccount.js";
import { SqlResourceSqlContainer } from "@pulumi/azure-native/cosmosdb/sqlResourceSqlContainer.js";
import { SqlResourceSqlDatabase } from "@pulumi/azure-native/cosmosdb/sqlResourceSqlDatabase.js";
import { SqlResourceSqlRoleAssignment } from "@pulumi/azure-native/cosmosdb/sqlResourceSqlRoleAssignment.js";
import { FederatedIdentityCredential } from "@pulumi/azure-native/managedidentity/federatedIdentityCredential.js";
import { UserAssignedIdentity } from "@pulumi/azure-native/managedidentity/userAssignedIdentity.js";
import { ResourceGroup } from "@pulumi/azure-native/resources/resourceGroup.js";
import { BlobContainer } from "@pulumi/azure-native/storage/blobContainer.js";
import { BlobServiceProperties } from "@pulumi/azure-native/storage/blobServiceProperties.js";
import { StorageAccount } from "@pulumi/azure-native/storage/storageAccount.js";
import { Config, getStack, interpolate } from "@pulumi/pulumi";

if (getStack() !== "production") throw new Error("This program only owns the production stack.");
const config = new Config();
const subscription = new Config("azure-native").require("subscriptionId");
const team = config.get("team") ?? "signalco";
const project = config.get("project") ?? "kolek";
const prefix = config.get("prefix") ?? "kolek";
if (!/^[a-z][a-z0-9]{2,9}$/.test(prefix) || ![team, project].every((v) => /^[a-z0-9-]+$/.test(v)))
  throw new Error("Invalid resource prefix or Vercel slug");
const suffix = createHash("sha256")
  .update(`${subscription}:${prefix}:production`)
  .digest("hex")
  .slice(0, 10);
const tags = { application: project, environment: "production", managedBy: "pulumi" };
const protect = { protect: true };
const group = new ResourceGroup(
  "production",
  {
    resourceGroupName: `${prefix}-production`,
    location: "westeurope",
    tags,
  },
  protect,
);
const groupArgs = { resourceGroupName: group.name };
const region = { ...groupArgs, location: group.location, tags };
const account = new DatabaseAccount(
  "inventory",
  {
    ...region,
    accountName: `${prefix}-db-${suffix}`,
    databaseAccountOfferType: "Standard",
    kind: "GlobalDocumentDB",
    disableLocalAuth: true,
    disableKeyBasedMetadataWriteAccess: true,
    minimalTlsVersion: "Tls12",
    locations: [{ locationName: group.location, failoverPriority: 0 }],
    consistencyPolicy: { defaultConsistencyLevel: "Session" },
    capabilities: [{ name: "EnableServerless" }],
    backupPolicy: { type: "Continuous", continuousModeProperties: { tier: "Continuous7Days" } },
  },
  protect,
);
const dbArgs = { ...groupArgs, accountName: account.name };
const db = new SqlResourceSqlDatabase(
  "database",
  {
    ...dbArgs,
    databaseName: "kolek",
    resource: { id: "kolek" },
  },
  protect,
);
const inventory = new SqlResourceSqlContainer(
  "workspaces",
  {
    ...dbArgs,
    databaseName: db.name,
    containerName: "workspaces",
    resource: {
      id: "workspaces",
      partitionKey: { kind: "Hash", paths: ["/ownerId"], version: 2 },
      defaultTtl: -1,
      // TTL requires indexing. All application reads use the partition key and id.
      indexingPolicy: {
        indexingMode: "consistent",
        automatic: true,
        includedPaths: [],
        excludedPaths: [{ path: "/*" }],
      },
    },
  },
  protect,
);

const storage = new StorageAccount(
  "data",
  {
    ...region,
    accountName: `${prefix}data${suffix}`,
    kind: "StorageV2",
    sku: { name: "Standard_LRS" },
    accessTier: "Hot",
    allowBlobPublicAccess: false,
    allowSharedKeyAccess: false,
    enableHttpsTrafficOnly: true,
    minimumTlsVersion: "TLS1_2",
    defaultToOAuthAuthentication: true,
    allowCrossTenantReplication: false,
  },
  protect,
);
const blobArgs = { ...groupArgs, accountName: storage.name };
const service = new BlobServiceProperties(
  "blob-service",
  {
    ...blobArgs,
    blobServicesName: "default",
    isVersioningEnabled: false,
    deleteRetentionPolicy: { enabled: true, days: 7 },
    containerDeleteRetentionPolicy: { enabled: true, days: 7 },
  },
  protect,
);
const backups = new BlobContainer(
  "backups",
  {
    ...blobArgs,
    containerName: "backups",
    publicAccess: "None",
  },
  { ...protect, dependsOn: [service] },
);

const runtime = new UserAssignedIdentity(
  "runtime",
  { ...region, resourceName: `${prefix}-production-web` },
  protect,
);
const federation = new FederatedIdentityCredential(
  "vercel-production",
  {
    ...groupArgs,
    resourceName: runtime.name,
    federatedIdentityCredentialResourceName: "vercel-production",
    issuer: `https://oidc.vercel.com/${team}`,
    audiences: [`https://vercel.com/${team}`],
    subject: `owner:${team}:project:${project}:environment:production`,
  },
  protect,
);

// Fixed per subscription and workload. Azure RBAC requires GUID resource names.
function assignmentName(kind: string) {
  const h = createHash("sha256").update(`${suffix}:${kind}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const inventoryAccess = new SqlResourceSqlRoleAssignment(
  "inventory-access",
  {
    ...dbArgs,
    roleAssignmentId: assignmentName("inventory"),
    principalId: runtime.principalId,
    roleDefinitionId: interpolate`${account.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002`,
    scope: interpolate`${account.id}/dbs/${db.name}/colls/${inventory.name}`,
  },
  protect,
);
const backupAccess = new RoleAssignment(
  "backup-access",
  {
    roleAssignmentName: assignmentName("backup"),
    principalId: runtime.principalId,
    principalType: "ServicePrincipal",
    roleDefinitionId: `/subscriptions/${subscription}/providers/Microsoft.Authorization/roleDefinitions/ba92f5b4-2d11-453d-a403-e96b0029c9fe`,
    scope: backups.id,
  },
  protect,
);

// Only server-side service identifiers. No account keys are requested.
export const runtimeSettings = {
  AZURE_CLIENT_ID: runtime.clientId,
  AZURE_TENANT_ID: runtime.tenantId,
  COSMOSDB_ENDPOINT: account.documentEndpoint,
  COSMOSDB_DATABASE: db.name,
  COSMOSDB_CONTAINER: inventory.name,
  AZURE_BLOB_ENDPOINT: storage.primaryEndpoints.apply((e) => {
    if (!e?.blob) throw new Error("Missing Blob endpoint");
    return e.blob;
  }),
  AZURE_BLOB_CONTAINER: backups.name,
};
export const resourceGroup = group.name;

export const bindings = [federation.id, inventoryAccess.id, backupAccess.id];
