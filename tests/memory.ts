import { type Document, Problem, type RecordData, type Store } from "../server/store.ts";
import type { Catalog } from "../src/lib/catalog.ts";

export function memory() {
  const docs = new Map<string, Document>();
  const blobs = new Map<string, Catalog>();
  let etag = 0;
  const put = (record: RecordData) => {
    const saved = { ...record, _etag: String(++etag) };
    docs.set(`${record.ownerId}/${record.id}`, saved);
    return saved;
  };
  const store: Store = {
    async read(owner, id) {
      return docs.get(`${owner}/${id}`);
    },
    async create(record) {
      if (docs.has(`${record.ownerId}/${record.id}`)) throw new Problem(409, "Already exists");
      return put(record);
    },
    async replace(record, tag) {
      if (docs.get(`${record.ownerId}/${record.id}`)?._etag !== tag)
        throw new Problem(409, "Changed");
      return put(record);
    },
    async remove(record) {
      if (!docs.delete(`${record.ownerId}/${record.id}`)) throw new Problem(409, "Gone");
    },
    async upload(owner, value) {
      blobs.set(owner, value);
    },
    async download(owner) {
      return blobs.get(owner);
    },
  };
  return { store, docs, blobs };
}
