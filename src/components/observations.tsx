import { Plus, X } from "lucide-react";
import { useState } from "react";
import type { Observation } from "../lib/catalog";

export function FindingsEditor({ items = [] }: { items?: Observation[] }) {
  const [rows, setRows] = useState(() => items.map((_, i) => i));
  const [next, setNext] = useState(items.length);
  return (
    <fieldset className="findings-editor">
      <legend>Observations</legend>
      {rows.map((index) => (
        <div key={index}>
          <input type="hidden" name="observation" value={index} />
          <label>
            Topic
            <input
              required
              maxLength={72}
              name={`topic-${index}`}
              defaultValue={items[index]?.title}
            />
          </label>
          <label>
            Finding
            <textarea
              required
              maxLength={1200}
              name={`finding-${index}`}
              defaultValue={items[index]?.body}
              rows={3}
            />
          </label>
          <label>
            Source
            <input
              required
              maxLength={250}
              name={`source-${index}`}
              defaultValue={items[index]?.source}
              placeholder="File, revision or provider setting"
            />
          </label>
          <button
            className="button"
            type="button"
            onClick={() => setRows(rows.filter((r) => r !== index))}
          >
            <X />
            Remove observation
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button"
        onClick={() => {
          setRows([...rows, next]);
          setNext(next + 1);
        }}
      >
        <Plus />
        Add observation
      </button>
    </fieldset>
  );
}

export function readFindings(form: FormData, previous: Observation[] | undefined, now: string) {
  const rows = form.getAll("observation").map((id) => {
    const title = String(form.get(`topic-${id}`) ?? "").trim();
    const body = String(form.get(`finding-${id}`) ?? "").trim();
    const source = String(form.get(`source-${id}`) ?? "").trim();
    const prior = previous?.[Number(id)];
    return prior && prior.title === title && prior.body === body && prior.source === source
      ? prior
      : { title, body, source, updatedAt: now };
  });
  return rows.length ? rows : undefined;
}
