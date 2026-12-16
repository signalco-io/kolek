import { ArrowUpRight, Blocks, ChevronDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { type Project, type Service, serviceInput } from "../lib/catalog";
import { stamp } from "./date";
import { Dialog } from "./dialog";
import { appUrl, projectUrl, Route } from "./navigation";
import { Technology } from "./technology";
import type { Actions } from "./views";

export function Services({
  projects,
  actions,
  detail = false,
  appId,
}: {
  projects: Project[];
  actions: Actions;
  detail?: boolean;
  appId?: string;
}) {
  const [query, filter] = useState("");
  const term = query.trim().toLowerCase();
  const entries = projects.flatMap((p) =>
    (p.services ?? [])
      .filter((s) => !appId || s.appIds.includes(appId))
      .map((s) => ({ p, s, apps: p.apps.filter((a) => s.appIds.includes(a.id)) })),
  );
  const groups = Map.groupBy(entries, ({ s }) => (detail ? s.id : s.name.toLowerCase()));
  const items = Array.from(groups, ([key, group]) => ({
    key,
    uses: group
      .filter(
        ({ p, s, apps }) =>
          !term ||
          [p.name, s.name, s.purpose, s.category, s.source, s.access, ...apps.map((a) => a.name)]
            .join(" ")
            .toLowerCase()
            .includes(term),
      )
      .sort((a, b) => a.p.name.localeCompare(b.p.name)),
  }))
    .filter(({ uses }) => uses.length)
    .sort((a, b) => a.uses[0].s.name.localeCompare(b.uses[0].s.name));
  if (appId && !items.length) return null;
  return (
    <>
      {detail ? (
        <div className="section spread">
          <h2>Services</h2>
          {!appId && (
            <button
              type="button"
              className="button primary edit-data"
              onClick={() => actions.edit({ kind: "service", project: projects[0] })}
            >
              <Plus />
              New service
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="heading spread">
            <h1>Services</h1>
            <small>
              {items.length} of {groups.size}
            </small>
          </div>
          <label className="search-field">
            <Search />
            <input
              placeholder="Service, project, category or app"
              aria-label="Search services"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
        </>
      )}
      {items.length ? (
        <div className="rows service-list">
          {items.map(({ key, uses }) => {
            const { p, s } = uses[0];
            const projectCount = new Set(uses.map(({ p }) => p.id)).size;
            const projectLabel = projectCount === 1 ? p.name : `${projectCount} projects`;
            const categories = [...new Set(uses.map(({ s }) => s.category))];
            const count = new Set(uses.flatMap(({ s }) => s.appIds)).size;
            return (
              <details className="service" key={key}>
                <summary>
                  <Technology name={s.name} categories={categories} />
                  <span className="grow">
                    <strong>{s.name}</strong>
                    <small>
                      {!detail && `${projectLabel} · `}
                      {categories.join(" · ")}
                    </small>
                  </span>
                  <small>
                    {count ? `${count} ${count === 1 ? "app" : "apps"}` : "Project-wide"}
                  </small>
                  <ChevronDown />
                </summary>
                {uses.map(({ p, s, apps }) => (
                  <div className="service-body" key={s.id}>
                    <div className="targets">
                      {!detail && (
                        <Route href={projectUrl(p)}>
                          <Blocks />
                          {p.name}
                        </Route>
                      )}
                      {apps.map((a) => (
                        <Route href={appUrl(p, a.id)} key={a.id}>
                          {a.name}
                          <ArrowUpRight />
                        </Route>
                      ))}
                      {uses.length > 1 && (
                        <small>
                          {s.category}
                          {!apps.length && " · Project-wide"}
                        </small>
                      )}
                    </div>
                    <p>{s.purpose}</p>
                    <div>
                      <strong>Access</strong>
                      <p>{s.access}</p>
                    </div>
                    <small>
                      {s.source} · {stamp(s.updatedAt)}
                    </small>
                    <div className="spread">
                      {s.url && (
                        <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.url}>
                          Open {s.name} <ArrowUpRight />
                        </a>
                      )}
                      <button
                        type="button"
                        className="button edit-data"
                        aria-label={uses.length > 1 ? `Edit service for ${p.name}` : undefined}
                        onClick={() => actions.edit({ kind: "service", project: p, item: s })}
                      >
                        <Pencil />
                        Edit service
                      </button>
                    </div>
                  </div>
                ))}
              </details>
            );
          })}
        </div>
      ) : (
        <p className="empty">
          {query
            ? "No matching services."
            : detail
              ? "Add the services this project relies on."
              : "Open a project to document its services."}
        </p>
      )}
    </>
  );
}

export function ServiceEditor({
  project,
  service,
  save,
  close,
}: {
  project: Project;
  service?: Service;
  save: (p: Project) => Promise<void>;
  close: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, remove] = useState(false);
  async function submit(form: FormData) {
    if (busy) return;
    setBusy(true);
    try {
      const services = project.services ?? [];
      const now = new Date().toISOString();
      if (confirm && service) {
        await save({
          ...project,
          updatedAt: now,
          services: services.filter((s) => s.id !== service.id),
        });
        return;
      }
      const input = serviceInput.safeParse({
        name: form.get("name"),
        category: form.get("category"),
        url: form.get("url") || undefined,
        appIds: form.getAll("apps"),
        purpose: form.get("purpose"),
        access: form.get("access"),
        source: form.get("source"),
      });
      if (!input.success) throw Error(input.error.issues[0]?.message);
      if (
        services.some(
          (s) => s.id !== service?.id && s.name.toLowerCase() === input.data.name.toLowerCase(),
        )
      )
        throw Error("This service already exists.");
      const edited = { ...input.data, id: service?.id ?? crypto.randomUUID(), updatedAt: now };
      await save({
        ...project,
        updatedAt: now,
        services: service
          ? services.map((s) => (s.id === service.id ? edited : s))
          : [...services, edited],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={confirm ? "Remove service?" : service ? "Edit service" : "New service"}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        {confirm ? (
          <p>
            Remove the {service?.name} record from {project.name}? The external service will remain
            active.
          </p>
        ) : (
          <>
            <div className="form-grid">
              <label>
                Name
                <input name="name" required maxLength={72} defaultValue={service?.name} />
              </label>
              <label>
                Category
                <input
                  name="category"
                  required
                  placeholder="Analytics"
                  maxLength={72}
                  defaultValue={service?.category}
                />
              </label>
            </div>
            <label>
              Purpose
              <textarea
                name="purpose"
                required
                rows={3}
                maxLength={1000}
                defaultValue={service?.purpose}
              />
            </label>
            <label>
              Console or service URL
              <input name="url" type="url" maxLength={420} defaultValue={service?.url} />
            </label>
            <label>
              Access procedure
              <textarea
                name="access"
                required
                rows={2}
                maxLength={600}
                placeholder="Where to request access and which role to ask for"
                defaultValue={service?.access}
              />
            </label>
            <label>
              Source
              <input
                name="source"
                required
                maxLength={250}
                placeholder="File, revision or maintainer confirmation"
                defaultValue={service?.source}
              />
            </label>
            {project.apps.length > 0 && (
              <fieldset className="service-options">
                <legend>Linked apps</legend>
                <small>Leave empty for project-wide services.</small>
                {project.apps.map((a) => (
                  <label key={a.id}>
                    <input
                      type="checkbox"
                      name="apps"
                      value={a.id}
                      defaultChecked={service?.appIds.includes(a.id)}
                    />
                    {a.name}
                  </label>
                ))}
              </fieldset>
            )}
            <small>Never store passwords, tokens or access links with credentials.</small>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {service && !confirm && (
            <button
              type="button"
              className="icon danger"
              onClick={() => remove(true)}
              aria-label="Remove service"
            >
              <Trash2 />
            </button>
          )}
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            className={confirm ? "button destructive" : "button primary"}
            disabled={busy}
          >
            {confirm ? "Remove" : service ? "Save changes" : "Create service"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
