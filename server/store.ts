import { createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { type Container, CosmosClient } from "@azure/cosmos";
import { ClientAssertionCredential } from "@azure/identity";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { waitUntil } from "@vercel/functions";
import { getVercelOidcToken } from "@vercel/oidc";
import { type Catalog, catalog } from "../src/lib/catalog.ts";

export type RecordData = { id: string; ownerId: string; ttl?: number; [key: string]: unknown };
export type Document = RecordData & { _etag: string };
export type Store = {
  defer?: (task: Promise<unknown>) => void;
  securityOwners?: () => AsyncIterable<string>;
  catalogOwners?: () => AsyncIterable<string>;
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
// Only the catalog payload is compressed. Owner, record ID and ETag remain
// Cosmos fields. Reads support the original uncompressed representation.
export const maxCatalogBytes = 3.5 * 1024 * 1024;
function encode(record: RecordData): RecordData {
  if (record.id !== "catalog") return record;
  const { data, ...header } = record;
  const json = JSON.stringify(data);
  const bytes = Buffer.byteLength(json);
  if (bytes > maxCatalogBytes) throw new Problem(413, "The workspace exceeds 3.5 MiB.");
  if (bytes < 384 * 1024) return record;
  const gzip = gzipSync(json, { level: 4 }).toString("base64");
  if (gzip.length > 1900 * 1024)
    throw new Problem(413, "The compressed inventory is too large. Reduce artwork before saving.");
  return { ...header, encoding: "gzip-base64", payload: gzip };
}
function stored(item: Document | undefined): Document {
  if (!item?._etag) throw new Error("Missing record");
  if (item.id === "catalog" && item.encoding === "gzip-base64") {
    const { payload, encoding: _encoding, ...header } = item;
    if (typeof payload !== "string") throw new Error("Missing workspace payload.");
    const json = gunzipSync(Buffer.from(payload, "base64"), {
      maxOutputLength: maxCatalogBytes,
    }).toString("utf8");
    return { ...header, data: JSON.parse(json) };
  }
  return item;
}

export function azureStore(records: Container, backups: ContainerClient): Store {
  function backup(owner: string) {
    return backups.getBlockBlobClient(`workspaces/${owner}/backup.json`);
  }
  async function* owners(predicate: string) {
    const pages = records.items.query<string>(
      `SELECT VALUE c.ownerId FROM c WHERE c.id = 'catalog'${predicate}`,
      { enableScanInQuery: true, maxItemCount: 100 },
    );
    for await (const { resources } of pages.getAsyncIterator()) yield* resources;
  }
  return {
    // The opt-in flag sits outside the compressed catalog. Only the operator
    // backfill enumerates the other partitions.
    securityOwners: () => owners(" AND c.securityEnabled = true"),
    catalogOwners: () => owners(""),
    async read(owner, id) {
      try {
        const item = (await records.item(id, owner).read<Document>()).resource;
        return item ? stored(item) : undefined;
      } catch (err) {
        if ((err as { code?: number }).code === 404) return;
        throw err;
      }
    },
    async create(record) {
      try {
        return stored((await records.items.create<Document>(encode(record) as Document)).resource);
      } catch (err) {
        return handle(err);
      }
    },
    async replace(record, etag) {
      try {
        return stored(
          (
            await records
              .item(record.id, record.ownerId)
              .replace<Document>(encode(record) as Document, {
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
  store.defer = waitUntil;
  return store;
}
