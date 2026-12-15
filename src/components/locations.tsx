import { ArrowUpRight, ChevronDown, Link2, Plus, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { type LocationInfo, locations, type Project, stampLinks } from "../lib/catalog";
import { stamp } from "./date";
import { Dialog } from "./dialog";
import { Emblem } from "./identity";

export function LocationsEditor({ items = [] }: { items?: LocationInfo[] }) {
  const [rows, setRows] = useState(items.map((_, i) => i));
  const [next, setNext] = useState(items.length);
  return (
    <fieldset className="findings-editor">
      <legend>Links and environments</legend>
      {rows.map((i) => (
        <div key={i}>
          <input type="hidden" name="location" value={i} />
          <div className="form-grid">
            <label>
              Environment
              <input
                name={`env-${i}`}
                required
                maxLength={72}
                placeholder="Production"
                defaultValue={items[i]?.environment}
              />
            </label>
            <label>
              Link label
              <input
                name={`label-${i}`}
                maxLength={72}
                placeholder="Dashboard"
                defaultValue={items[i]?.label}
              />
            </label>
          </div>
          <label>
            URL
            <input
              name={`url-${i}`}
              maxLength={420}
              type="url"
              defaultValue={items[i]?.url}
              placeholder="https://example.com"
            />
          </label>
          <label>
            Notes or URL convention
            <textarea
              name={`notes-${i}`}
              rows={2}
              maxLength={500}
              defaultValue={items[i]?.notes}
              placeholder="For a preview, use the deployment link on the pull request."
            />
          </label>
          <button
            type="button"
            className="button"
            onClick={() => setRows(rows.filter((r) => r !== i))}
          >
            <X />
            Remove link
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button"
        disabled={rows.length >= 24}
        onClick={() => {
          setRows([...rows, next]);
          setNext(next + 1);
        }}
      >
        <Plus />
        Add link
      </button>
      <small>
        Use HTTPS or localhost. Leave dynamic URLs in notes. No credentials or signed links.
      </small>
    </fieldset>
  );
}
export function readLinks(form: FormData, old: LocationInfo[] | undefined, now: string) {
  const inputs = form.getAll("location").map((i) => {
    const field = (k: string) => String(form.get(`${k}-${i}`) ?? "").trim() || undefined;
    return {
      environment: field("env"),
      url: field("url"),
      label: field("label"),
      notes: field("notes"),
    };
  });
  const parsed = locations.safeParse(inputs);
  if (!parsed.success) throw Error(parsed.error.issues[0]?.message);
  return inputs.length ? stampLinks(parsed.data, now, old) : undefined;
}
function isProduction(link: LocationInfo) {
  return link.environment.toLowerCase() === "production";
}

export function Locations({
  items,
  compact = false,
}: {
  items?: LocationInfo[];
  compact?: boolean;
}) {
  if (!items?.length) return null;
  if (compact && items.length > 1) {
    const production = items.filter(isProduction);
    const others = items.filter((link) => !isProduction(link));
    return (
      <>
        <Locations items={production} />
        {others.length > 0 && (
          <details className="env-summary condensed">
            <summary>
              <Link2 />
              {production.length ? "More environments" : "Links and environments"}
              <small>{others.length}</small>
              <ChevronDown />
            </summary>
            <Locations items={others} />
          </details>
        )}
      </>
    );
  }
  return (
    <div className="locations">
      {items.map((l, i) => (
        <div key={l.environment + String(i)}>
          <div>
            <strong>{l.environment}</strong>
            <small>Updated {stamp(l.updatedAt)}</small>
          </div>
          <div>
            {l.url ? (
              <a href={l.url} title={l.url} target="_blank" rel="noopener noreferrer">
                {l.label ?? l.url}
                <ArrowUpRight />
                {l.label && <small>{l.url}</small>}
              </a>
            ) : (
              l.label
            )}
            {l.notes && <p>{l.notes}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
export function ProjectLinks({ p }: { p: Project }) {
  const [show, setShow] = useState(false);
  const groups = [{ id: p.id, name: p.name, links: p.links, favicon: p.favicon }, ...p.apps].filter(
    (a) => a.links?.length,
  );
  if (!groups.length) return null;
  const links = groups.flatMap((a) => a.links ?? []);
  const direct = links.filter((l, i) => l.url && links.findIndex((x) => x.url === l.url) === i);
  const primary = direct.find(isProduction) ?? direct[0];
  return (
    <div className="quick-links">
      {primary && (
        <a
          href={primary.url}
          title={primary.url}
          aria-label={`Open ${p.name} · ${primary.label ?? primary.environment}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ArrowUpRight />
        </a>
      )}
      {(links.length > 1 || !primary) && (
        <button
          type="button"
          title="Links and environments"
          aria-label={`Links for ${p.name}`}
          onClick={() => setShow(true)}
        >
          <Link2 />
          {direct.length || null}
        </button>
      )}
      {show &&
        createPortal(
          <Dialog title={`${p.name} links`} close={() => setShow(false)}>
            {groups.map((g) => (
              <section className="link-group" key={g.id}>
                <h3 className="inline">
                  <Emblem cover={p.cover} favicon={g.favicon ?? p.favicon} />
                  {g.name}
                </h3>
                <Locations items={g.links} />
              </section>
            ))}
          </Dialog>,
          document.body,
        )}
    </div>
  );
}
