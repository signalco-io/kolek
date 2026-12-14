import { createHash, randomBytes } from "node:crypto";
import { type Container, CosmosClient } from "@azure/cosmos";
import { ClientAssertionCredential } from "@azure/identity";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { getVercelOidcToken } from "@vercel/oidc";
import { type Catalog, catalog } from "../src/lib/catalog.ts";

export type RecordData = { id: string; ownerId: string; ttl?: number; [key: string]: unknown };
export type Document = RecordData & { _etag: string };
export type Store = {
  read: (owner: string, id: string) => Promise<Document | undefined>;
  create: (record: RecordData) => Promise<Document>;
  replace: (record: RecordData, etag: string) => Promise<Document>;
  remove: (record: Document) => Promise<void>;
  upload: (owner: string, data: Catalog) => Promise<void>;
  download: (owner: string) => Promise<Catalog | undefined>;
};
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const random = () => randomBytes(32).toString("base64url");
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const conflict = () => new Problem(409, "The cloud copy changed. Open it again before saving.");
function handle(error: unknown): never {
  const code = (error as { code?: number }).code;
  if (code === 412 || code === 409) throw conflict();
  throw error;
}
function stored(item: Document | undefined): Document {
  if (!item?._etag) throw new Error("Missing record");
  return item;
}

export function azureStore(records: Container, backups: ContainerClient): Store {
  function backup(owner: string) {
    return backups.getBlockBlobClient(`workspaces/${owner}/backup.json`);
  }
  return {
    async read(owner, id) {
      try {
        return (await records.item(id, owner).read<Document>()).resource;
      } catch (err) {
        if ((err as { code?: number }).code === 404) return;
        throw err;
      }
    },
    async create(record) {
      try {
        return stored((await records.items.create<Document>(record as Document)).resource);
      } catch (err) {
        return handle(err);
      }
    },
    async replace(record, etag) {
      try {
        return stored(
          (
            await records.item(record.id, record.ownerId).replace<Document>(record as Document, {
              accessCondition: { type: "IfMatch", condition: etag },
            })
          ).resource,
        );
      } catch (err) {
        return handle(err);
      }
    },
    async remove(record) {
      try {
        await records
          .item(record.id, record.ownerId)
          .delete({ accessCondition: { type: "IfMatch", condition: record._etag } });
      } catch (err) {
        if ((err as { code?: number }).code === 404) throw conflict();
        handle(err);
      }
    },
    async upload(owner, data) {
      const bytes = Buffer.from(JSON.stringify(data));
      await backup(owner).upload(bytes, bytes.length, {
        blobHTTPHeaders: { blobContentType: "application/json" },
      });
    },
    async download(owner) {
      try {
        const bytes = await backup(owner).downloadToBuffer();
        return catalog.parse(JSON.parse(bytes.toString("utf8")));
      } catch (err) {
        if ((err as { statusCode?: number }).statusCode === 404) return;
        throw err;
      }
    },
  };
}

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Problem(503, "Cloud storage is not configured.");
  return value;
}
let store: Store | undefined;
export function productionStore() {
  if (store) return store;
  const credential = new ClientAssertionCredential(
    required("AZURE_TENANT_ID"),
    required("AZURE_CLIENT_ID"),
    () => getVercelOidcToken(),
  );
  const records = new CosmosClient({
    endpoint: required("COSMOSDB_ENDPOINT"),
    aadCredentials: credential,
  })
    .database(required("COSMOSDB_DATABASE"))
    .container(required("COSMOSDB_CONTAINER"));
  const backups = new BlobServiceClient(
    required("AZURE_BLOB_ENDPOINT"),
    credential,
  ).getContainerClient(required("AZURE_BLOB_CONTAINER"));
  store = azureStore(records, backups);
  return store;
}
