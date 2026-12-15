import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  LayoutGrid,
  List,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import {
  type App,
  appSuggestions,
  context,
  formatTool,
  isOpen,
  type Project,
  suggestions,
  technologies,
} from "../lib/catalog";
import type { EditorState } from "./editor";
import { Emblem, Scenery } from "./identity";
import { appUrl, projectUrl, Route, useQuery } from "./navigation";
import { Technology } from "./technology";

export type Actions = {
  edit: (editor: EditorState) => void;
  update: (project: Project) => void;
};

export function stamp(date: string) {
  return (
    <time dateTime={date} title={new Date(date).toISOString()}>
      {new Date(date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })}
    </time>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
function Add({ label, click }: { label: string; click: () => void }) {
  return (
    <button type="button" className="button primary" onClick={click}>
      <Plus />
      {label}
    </button>
  );
}
function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="heading spread">
      <h1>{title}</h1>
      {children}
    </div>
  );
}
function Tags({ tags, max = 3 }: { tags: string[]; max?: number }) {
  return (
    <span className="tags">
      {tags.slice(0, max).map((tag, i) => (
        <span key={tag + String(i)} title={tag}>
          <Technology name={tag} />
          {tag}
        </span>
      ))}
      {max === 3 && tags.length > 2 && (
        <span className="narrow-total" title={tags.slice(2).join(", ")}>
          +{tags.length - 2}
        </span>
      )}
      {tags.length > max && (
        <span className="tag-total" title={tags.slice(max).join(", ")}>
          +{tags.length - max}
        </span>
      )}
    </span>
  );
}
function Card({ p, actions }: { p: Project; actions: Actions }) {
  const count = p.apps.filter((a) => appSuggestions(p, a).some(isOpen)).length;
  return (
    <article className="card">
      <div className="cover">
        <Scenery cover={p.cover} screenshot={p.screenshot} priority />
      </div>
      <div className="card-body">
        <div className="spread card-tools">
          <Emblem cover={p.cover} favicon={p.favicon} />
          <button
            type="button"
            aria-label={`Edit ${p.name}`}
            title="Edit project"
            className="icon"
            onClick={() => actions.edit({ kind: "project", project: p })}
          >
            <Ellipsis />
          </button>
        </div>
        <h2>
          <Route className="open-card" href={projectUrl(p)}>
            {p.name}
          </Route>
        </h2>
        <p title={p.description}>{p.description || "No description yet"}</p>
        <Tags tags={technologies(p)} />
        <div className="card-foot spread">
          <span>
            <Boxes />
            {p.apps.length} {p.apps.length === 1 ? "app" : "apps"}
          </span>
          {count > 0 ? (
            <span className="attention">
              <Sparkles />
              {count} {count === 1 ? "app needs review" : "apps need review"}
            </span>
          ) : (
            stamp(p.updatedAt)
          )}
        </div>
      </div>
    </article>
  );
}
export function Projects({ projects, actions }: { projects: Project[]; actions: Actions }) {
  const [filter, setFilter] = useQuery("filter", ["All projects", "Pinned", "Needs attention"]);
  const [sort, setSort] = useQuery("sort", ["Last updated", "Name", "Apps"]);
  const [view, setView] = useQuery("view", ["grid", "list"]);
  const list = view === "list";
  const shown = projects
    .filter(
      (p) =>
        filter === "All projects" || (filter === "Pinned" ? p.pinned : suggestions(p).some(isOpen)),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Apps"
          ? b.apps.length - a.apps.length
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  return (
    <>
      <Head title="Projects">
        <Add label="New project" click={() => actions.edit({ kind: "project" })} />
      </Head>
      <div className="toolbar spread">
        <div className="tabs">
          {["All projects", "Pinned", "Needs attention"].map((item) => (
            <button
              type="button"
              key={item}
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="view-options">
          <div className="sort">
            <ArrowDownWideNarrow />
            <select
              aria-label="Sort projects"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option>Last updated</option>
              <option>Name</option>
              <option>Apps</option>
            </select>
          </div>
          <div className="toggle">
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={!list}
              onClick={() => setView("grid")}
            >
              <LayoutGrid />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={list}
              onClick={() => setView("list")}
            >
              <List />
            </button>
          </div>
        </div>
      </div>
      {shown.length ? (
        <div className={list ? "cards as-list" : "cards"}>
          {shown.map((p) => (
            <Card p={p} actions={actions} key={p.id} />
          ))}
        </div>
      ) : (
        <Empty>
          {projects.length
            ? "No projects match this filter."
            : "Create your first project to start tracking its apps."}
        </Empty>
      )}
    </>
  );
}

export function Knowledge({ projects, detail = false }: { projects: Project[]; detail?: boolean }) {
  const [term, setTerm] = useState("");
  const entries = projects
    .flatMap((p) => p.entries.map((e) => ({ p, e })))
    .filter(({ p, e }) =>
      [p.name, e.title, e.body, e.category].join(" ").toLowerCase().includes(term.toLowerCase()),
    )
    .sort((a, b) => b.e.updatedAt.localeCompare(a.e.updatedAt));
  return (
    <>
      {!detail && (
        <>
          <Head title="Knowledge" />
          <label className="search-field">
            <Search />
            <input
              placeholder="Search notes, prompts and skills"
              aria-label="Search knowledge"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
        </>
      )}
      {entries.length ? (
        <div className="rows">
          {entries.map(({ p, e }) => (
            <Route
              className="row"
              key={e.id}
              scroll={false}
              href={`${e.appId ? `${appUrl(p, e.appId)}&tab=Knowledge` : projectUrl(p)}&entry=${e.id}`}
            >
              <FileText />
              <span className="grow">
                <small>
                  {!detail && `${p.name} / `}
                  {p.apps.find((a) => a.id === e.appId)?.name ?? "Project"} · {e.category}
                </small>
                <strong>{e.title}</strong>
                <span className="body-copy">{e.body}</span>
              </span>
              {stamp(e.updatedAt)}
              <ChevronRight />
            </Route>
          ))}
        </div>
      ) : (
        <Empty>{term ? "No matching entries." : "No knowledge entries yet."}</Empty>
      )}
    </>
  );
}

export function Suggestions({
  projects,
  actions,
  appId,
}: {
  projects: Project[];
  actions: Actions;
  appId?: string;
}) {
  const tabs = ["Open", "Completed", "Ignored"];
  const [status, setStatus] = useQuery("status", tabs);
  const ignored = status === "Ignored";
  const list = projects
    .flatMap((p) => suggestions(p).map((s) => ({ p, s })))
    .filter(({ s }) => !appId || s.appId === appId)
    .filter(({ s }) => (status === "Completed" ? !!s.completed : ignored ? s.ignored : isOpen(s)));
  return (
    <>
      {!appId && <Head title="Suggestions" />}
      <div className="tabs">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab}
            aria-pressed={status === tab}
            onClick={() => setStatus(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      {list.length ? (
        <div className="rows">
          {list.map(({ p, s }) => (
            <div key={s.key} className="row suggestion">
              {s.completed ? <Check /> : <Sparkles />}
              <div className="grow">
                <small>
                  {!appId && (
                    <>
                      <Route href={projectUrl(p)}>{p.name}</Route> /{" "}
                      <Route href={`${appUrl(p, s.appId)}&tab=Suggestions&status=${status}`}>
                        {s.app}
                      </Route>{" "}
                      ·{" "}
                    </>
                  )}
                  {s.technology} {s.range}
                </small>
                <strong>{s.title}</strong>
                {s.completed ? (
                  <>
                    <p>{s.completed.summary}</p>
                    <span className="body-copy">Verified · {s.completed.verification}</span>
                    <small>Completed by agent · {stamp(s.completed.completedAt)}</small>
                  </>
                ) : (
                  <p>{s.body}</p>
                )}
              </div>
              <button
                type="button"
                className="button"
                onClick={() =>
                  actions.update({
                    ...p,
                    ...(s.completed
                      ? { completed: p.completed?.filter((c) => c.key !== s.key) }
                      : {
                          ignored: ignored
                            ? p.ignored.filter((k) => k !== s.key)
                            : [...p.ignored, s.key],
                        }),
                  })
                }
              >
                {(ignored || s.completed) && <Undo2 />}
                {s.completed ? "Reopen" : ignored ? "Restore" : "Ignore"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty>No {status.toLowerCase()} suggestions.</Empty>
      )}
      <p className="hint">
        Suggestions match recorded versions against built-in rules. Agents only see open
        suggestions.
      </p>
    </>
  );
}

function AppRow({ p, a, showProject = false }: { p: Project; a: App; showProject?: boolean }) {
  const open = appSuggestions(p, a).filter(isOpen).length;
  return (
    <div className="app-line">
      <Route className="row" href={appUrl(p, a.id)}>
        {showProject ? <Emblem cover={p.cover} favicon={p.favicon} /> : <Boxes />}
        <span className="grow">
          <strong>{a.name}</strong>
          {(showProject || !!a.types?.length) && (
            <small>{[...(showProject ? [p.name] : []), ...(a.types ?? [])].join(" · ")}</small>
          )}
          <Tags tags={a.stack.map(formatTool)} />
        </span>
        {stamp(a.updatedAt)}
        <ChevronRight />
      </Route>
      {open > 0 && (
        <Route
          className="app-count"
          href={`${appUrl(p, a.id)}&tab=Suggestions`}
          aria-label={`${a.name} · ${open} open ${open === 1 ? "suggestion" : "suggestions"}`}
        >
          <Sparkles />
          {open}
        </Route>
      )}
    </div>
  );
}

export function Apps({ projects }: { projects: Project[] }) {
  const all = projects.flatMap((p) => p.apps.map((a) => ({ p, a })));
  const types = Array.from(new Set(all.flatMap(({ a }) => a.types ?? []))).sort();
  const [type, setType] = useQuery("type", ["", ...types]);
  const [term, setTerm] = useState("");
  const items = all
    .filter(
      ({ a, p }) =>
        (!type || a.types?.includes(type)) &&
        [
          p.name,
          a.name,
          ...(a.types ?? []),
          ...(a.knowledge ?? []).flatMap((f) => [f.title, f.body]),
          ...a.stack.flatMap((t) => [
            t.name,
            t.version,
            t.category,
            ...(t.knowledge ?? []).flatMap((f) => [f.title, f.body]),
          ]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
    )
    .sort((x, y) => x.p.name.localeCompare(y.p.name) || x.a.name.localeCompare(y.a.name));
  return (
    <>
      <Head title="Apps" />
      <div className="app-filter">
        <label className="search-field">
          <Search />
          <input
            placeholder="Search apps, stack and findings"
            aria-label="Search apps"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        {types.length > 0 && (
          <select value={type} aria-label="App type" onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
      </div>
      {items.length ? (
        <div className="rows">
          {items.map(({ p, a }) => (
            <AppRow p={p} a={a} key={a.id} showProject />
          ))}
        </div>
      ) : (
        <Empty>{all.length ? "No matching apps." : "Open a project to add an app."}</Empty>
      )}
    </>
  );
}

export function Technologies({ projects }: { projects: Project[] }) {
  const [term, setTerm] = useState("");
  const items = projects
    .flatMap((p) => p.apps.flatMap((a) => a.stack.map((t) => ({ p, a, t }))))
    .filter(({ t, p, a }) =>
      [
        t.name,
        t.version,
        t.category,
        p.name,
        a.name,
        ...(a.types ?? []),
        ...(t.knowledge ?? []).flatMap((f) => [f.title, f.body]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase()),
    )
    .sort((a, b) => a.t.name.localeCompare(b.t.name));
  return (
    <>
      <Head title="Technologies" />
      <label className="search-field">
        <Search />
        <input
          placeholder="Filter by technology, version or app"
          aria-label="Filter technologies"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      {items.length ? (
        <div className="rows">
          {items.map(({ p, a, t }, i) => (
            <Route className="row" key={a.id + t.name + String(i)} href={appUrl(p, a.id)}>
              <Technology name={t.name} />
              <span className="grow">
                <strong>
                  {t.name} {t.version}
                </strong>
                <small>
                  {p.name} / {a.name} {t.category && ` · ${t.category}`}
                </small>
              </span>
              {stamp(t.updatedAt ?? a.updatedAt)}
              <ArrowUpRight />
            </Route>
          ))}
        </div>
      ) : (
        <Empty>No matching technologies.</Empty>
      )}
    </>
  );
}

export function Detail({ project: p, actions }: { project: Project; actions: Actions }) {
  const [copied, setCopied] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(context(p), null, 2));
      setCopied("Copied");
    } catch {
      setCopied("Copy blocked");
    }
    setTimeout(() => setCopied(""), 2300);
  }
  return (
    <div className="detail">
      <div className="banner">
        <Scenery cover={p.cover} screenshot={p.screenshot} priority />
      </div>
      <div className="spread">
        <Emblem cover={p.cover} favicon={p.favicon} />
        <div className="inline">
          <button
            className="icon"
            type="button"
            aria-label={p.pinned ? "Unpin project" : "Pin project"}
            title={p.pinned ? "Unpin project" : "Pin project"}
            onClick={() => actions.update({ ...p, pinned: !p.pinned })}
          >
            {p.pinned ? <PinOff /> : <Pin />}
          </button>
          <button
            className="button"
            type="button"
            onClick={() => actions.edit({ kind: "project", project: p })}
          >
            Edit project
          </button>
          <button className="button" type="button" onClick={copy}>
            {copied === "Copied" ? <Check /> : <Copy />}
            {copied || "Copy context"}
          </button>
        </div>
      </div>
      <h1>{p.name}</h1>
      <p>{p.description}</p>
      <small>Updated {stamp(p.updatedAt)}</small>
      <div className="section spread">
        <h2>Apps</h2>
        <Add label="New app" click={() => actions.edit({ kind: "app", project: p })} />
      </div>
      {p.apps.length ? (
        <div className="rows">
          {p.apps.map((a) => (
            <AppRow key={a.id} p={p} a={a} />
          ))}
        </div>
      ) : (
        <Empty>Add an app to record its stack and versions.</Empty>
      )}
      <div className="section spread">
        <h2>Knowledge</h2>
        <Add label="New entry" click={() => actions.edit({ kind: "entry", project: p })} />
      </div>
      <Knowledge projects={[{ ...p, entries: p.entries.filter((e) => !e.appId) }]} detail />
    </div>
  );
}
