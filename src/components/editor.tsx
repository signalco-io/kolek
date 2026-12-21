import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  type App,
  type Category,
  categories,
  covers,
  type Entry,
  formatTool,
  inGroup,
  lifecycle,
  mergeStack,
  type Project,
  parseStack,
  type Service,
} from "../lib/catalog";
import { Dialog } from "./dialog";
import { Scenery } from "./identity";
import { LocationsEditor, readLinks } from "./locations";
import { FindingsEditor, readFindings } from "./observations";

export type EditorState =
  | { kind: "service"; project: Project; item?: Service }
  | { kind: "project"; project?: Project }
  | { kind: "app"; project: Project; item?: App }
  | { kind: "dependency"; project: Project; item: App; index: number }
  | { kind: "entry"; project: Project; item?: Entry; appId?: string };
export function Editor({
  state,
  groups,
  defaultGroup,
  close,
  save,
}: {
  state: Exclude<EditorState, { kind: "service" }>;
  groups: string[];
  defaultGroup?: string;
  close: () => void;
  save: (value: Project | null) => Promise<void>;
}) {
  const p = state.project;
  const item = state.kind === "project" ? state.project : state.item;
  const label = { project: "project", app: "app", entry: "entry", dependency: "dependency" }[
    state.kind
  ];
  const [cover, setCover] = useState(p?.cover ?? "forest");
  const [confirm, setConfirm] = useState(false);
  const app = state.kind === "app" ? state.item : undefined;
  const dep = state.kind === "dependency" ? state.item.stack[state.index] : undefined;
  const [appIcon, setAppIcon] = useState(app?.favicon);
  const note = state.kind === "entry" ? state.item : undefined;
  const [error, setError] = useState("");
  const linked = app && p?.entries.some((e) => e.appId === app.id);

  const [busy, setBusy] = useState(false);
  const [art, setArt] = useState({ favicon: p?.favicon, screenshot: p?.screenshot });
  async function submit(form: FormData) {
    if (busy) return;
    setBusy(true);
    const field = (key: string) => String(form.get(key) ?? "").trim();
    const now = new Date().toISOString();
    const name = field("name");
    const base = { id: item?.id ?? crypto.randomUUID(), updatedAt: now };
    try {
      if (state.kind === "dependency" && p && dep) {
        const updated = {
          ...dep,
          version: field("version"),
          category: field("group") || undefined,
          knowledge: readFindings(form, dep.knowledge, now),
          updatedAt: now,
        };
        const changed = {
          ...state.item,
          updatedAt: now,
          stack: state.item.stack.map((t, i) => (i === state.index ? updated : t)),
        };
        await save({
          ...p,
          updatedAt: now,
          apps: p.apps.map((a) => (a.id === changed.id ? changed : a)),
        });
      } else if (confirm) {
        if (state.kind === "project") {
          await save(null);
          return;
        }
        if (!p) return;
        await save({
          ...p,
          updatedAt: now,
          apps: p.apps.filter((a) => a.id !== item?.id),
          entries: p.entries
            .filter((e) => e.id !== item?.id)
            .map((e) => (e.appId === item?.id ? { ...e, appId: null, updatedAt: now } : e)),
          repositories: app
            ? p.repositories?.map((r) => ({
                ...r,
                manifests: r.manifests.map((m) =>
                  m.appIds.includes(app.id)
                    ? { ...m, updatedAt: now, appIds: m.appIds.filter((i) => i !== app.id) }
                    : m,
                ),
              }))
            : p.repositories,
          services: app
            ? p.services?.map((s) =>
                s.appIds.includes(app.id)
                  ? { ...s, appIds: s.appIds.filter((id) => id !== app.id), updatedAt: now }
                  : s,
              )
            : p.services,
          prFindings: p.prFindings?.filter((f) => f.appId !== item?.id),
          completed: p.completed?.filter((c) => !c.key.startsWith(`${item?.id}/`)),
          ignored: p.ignored.filter((k) => !k.startsWith(`${item?.id}/`)),
        });
      } else if (state.kind === "project") {
        const selected = form.getAll("groups").map(String);
        const newGroup = field("newGroup");
        if (newGroup) {
          const existing = groups.find((g) => g.toLowerCase() === newGroup.toLowerCase());
          if (!existing || !selected.includes(existing)) selected.push(existing ?? newGroup);
        }
        await save({
          ...p,
          ...art,
          ...base,
          name,
          groups: selected.length ? selected : undefined,
          description: field("description"),
          links: readLinks(form, p?.links, now),
          cover,
          apps: p?.apps ?? [],
          entries: p?.entries ?? [],
          pinned: p?.pinned ?? false,
          ignored: p?.ignored ?? [],
        });
      } else if (state.kind === "app" && p) {
        const types = Array.from(
          new Set(
            field("types")
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        );
        const stack = mergeStack(app?.stack ?? [], parseStack(field("stack")), now);
        const next = {
          ...app,
          ...base,
          name,
          types,
          lifecycle: field("lifecycle") ? lifecycle.parse(field("lifecycle")) : undefined,
          links: readLinks(form, app?.links, now),
          favicon: appIcon,
          knowledge: readFindings(form, app?.knowledge, now),
          stack,
        };
        await save({
          ...p,
          updatedAt: now,
          apps: app ? p.apps.map((a) => (a.id === app.id ? next : a)) : [next, ...p.apps],
        });
      } else if (state.kind === "entry" && p) {
        const next = {
          ...base,
          title: name,
          category: field("category") as Category,
          appId: field("appId") || null,
          body: field("body"),
        };
        await save({
          ...p,
          updatedAt: now,
          entries: note
            ? p.entries.map((e) => (e.id === note.id ? next : e))
            : [next, ...p.entries],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={confirm ? `Delete ${label}?` : (item ? "Edit " : "New ") + label} close={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(new FormData(event.currentTarget));
        }}
      >
        {dep ? (
          <>
            <strong>{dep.name}</strong>
            <label>
              Version
              <input name="version" maxLength={48} defaultValue={dep.version} />
            </label>
            <label>
              Category
              <input name="group" maxLength={72} defaultValue={dep.category} />
            </label>
            <FindingsEditor items={dep.knowledge} />
            <small>Keep credentials and private links out of observations.</small>
          </>
        ) : confirm ? (
          <p>
            Delete <strong>{note?.title ?? app?.name ?? p?.name}</strong>
            {state.kind === "project" ? " and its apps and knowledge" : ""} from your workspace?{" "}
            {linked ? "Linked notes will move to the project. " : ""}This cannot be undone.
          </p>
        ) : (
          <>
            <label>
              {state.kind === "entry" ? "Title" : "Name"}
              <input
                name="name"
                required
                maxLength={72}
                defaultValue={state.kind === "project" ? p?.name : (app?.name ?? note?.title)}
                placeholder={
                  state.kind === "project"
                    ? "Project name"
                    : state.kind === "app"
                      ? "Website, dashboard, API…"
                      : "Entry title"
                }
              />
            </label>
            {state.kind === "project" && (
              <>
                <label>
                  Description
                  <input
                    name="description"
                    placeholder="What does this project do?"
                    maxLength={150}
                    defaultValue={p?.description}
                  />
                </label>
                <fieldset className="member-options">
                  <legend>Groups</legend>
                  {groups.length > 0 && (
                    <div>
                      {groups.map((group) => (
                        <label key={group}>
                          <input
                            type="checkbox"
                            name="groups"
                            value={group}
                            defaultChecked={p ? inGroup(p, group) : group === defaultGroup}
                          />
                          {group}
                        </label>
                      ))}
                    </div>
                  )}
                  <input
                    name="newGroup"
                    aria-label="New group name"
                    placeholder="Add a new group (optional)"
                    maxLength={72}
                  />
                </fieldset>
                <LocationsEditor items={p?.links} />
                <fieldset>
                  <legend>Cover</legend>
                  {art.screenshot && (
                    <div className="cover">
                      <Scenery cover={cover} screenshot={art.screenshot} />
                    </div>
                  )}
                  <div className="covers">
                    {covers.map((id) => (
                      <button
                        type="button"
                        aria-label={id}
                        aria-pressed={!art.screenshot && cover === id}
                        key={id}
                        onClick={() => {
                          setCover(id);
                          setArt({ ...art, screenshot: undefined });
                        }}
                      >
                        <Scenery cover={id} />
                        {!art.screenshot && id === cover && <Check />}
                      </button>
                    ))}
                  </div>
                </fieldset>
                {art.favicon && (
                  <button
                    className="button"
                    type="button"
                    onClick={() => setArt({ ...art, favicon: undefined })}
                  >
                    Remove custom favicon
                  </button>
                )}
              </>
            )}
            {state.kind === "app" && (
              <>
                <label>
                  App types
                  <input
                    name="types"
                    defaultValue={app?.types?.join(", ")}
                    placeholder="Web app, mobile, iOS, Windows…"
                  />
                  <small>Separate platforms and app types with commas.</small>
                </label>
                <label>
                  Lifecycle
                  <select name="lifecycle" defaultValue={app?.lifecycle ?? ""}>
                    <option value="">Unspecified</option>
                    {lifecycle.options.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <small>
                    Archived and retired apps keep their history and stop receiving suggestions.
                  </small>
                </label>
                <label>
                  Technologies and versions
                  <textarea
                    rows={4}
                    name="stack"
                    defaultValue={app?.stack.map(formatTool).join(", ")}
                    placeholder="Next.js@16.5.1, React@19.3.1, Vercel"
                  />
                  <small>
                    Separate items with commas. Removing or renaming an item also removes its
                    observations.
                  </small>
                </label>
                {appIcon && (
                  <button type="button" className="button" onClick={() => setAppIcon(undefined)}>
                    Remove app icon
                  </button>
                )}
                <LocationsEditor items={app?.links} />
                <FindingsEditor items={app?.knowledge} />
              </>
            )}
            {state.kind === "entry" && (
              <>
                <div className="form-grid">
                  <label>
                    Type
                    <select name="category" defaultValue={note?.category ?? "Note"}>
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Scope
                    <select name="appId" defaultValue={note?.appId ?? state.appId ?? ""}>
                      <option value="">Entire project</option>
                      {p?.apps.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Details
                  <textarea
                    name="body"
                    maxLength={4000}
                    required
                    rows={6}
                    defaultValue={note?.body}
                  />
                </label>
              </>
            )}
            <small>Saved to your account. Never enter passwords, tokens or other secrets.</small>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {item && !dep && !confirm && (
            <button
              type="button"
              className="icon danger"
              aria-label={`Delete ${label}`}
              onClick={() => setConfirm(true)}
            >
              <Trash2 />
            </button>
          )}
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className={confirm ? "button destructive" : "button primary"}
          >
            {confirm ? "Delete" : item ? "Save changes" : `Create ${label}`}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
