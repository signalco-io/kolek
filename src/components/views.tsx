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
import { context, formatTool, type Project, suggestions, technologies } from "../lib/catalog";
import type { EditorState } from "./editor";
import { Emblem, Scenery } from "./identity";

export type Actions = {
  open: (project: Project) => void;
  edit: (editor: EditorState) => void;
  update: (project: Project) => void;
};

function stamp(date: string) {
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
        <span key={tag + String(i)}>{tag}</span>
      ))}
      {tags.length > max && <span title={tags.slice(max).join(", ")}>+{tags.length - max}</span>}
    </span>
  );
}
function Card({ p, actions }: { p: Project; actions: Actions }) {
  const count = suggestions(p).filter((s) => !s.ignored).length;
  return (
    <article className="card">
      <div className="cover">
        <Scenery cover={p.cover} priority />
      </div>
      <div className="card-body">
        <div className="spread card-tools">
          <Emblem cover={p.cover} />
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
          <button className="open-card" type="button" onClick={() => actions.open(p)}>
            {p.name}
          </button>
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
              {count} {count === 1 ? "suggestion" : "suggestions"}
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
  const [filter, setFilter] = useState("All projects");
  const [sort, setSort] = useState("Last updated");
  const [list, setList] = useState(false);
  const shown = projects
    .filter(
      (p) =>
        filter === "All projects" ||
        (filter === "Pinned" ? p.pinned : suggestions(p).some((s) => !s.ignored)),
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
              onClick={() => setList(false)}
            >
              <LayoutGrid />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={list}
              onClick={() => setList(true)}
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

export function Knowledge({
  projects,
  actions,
  detail = false,
}: {
  projects: Project[];
  actions: Actions;
  detail?: boolean;
}) {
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
            <button
              type="button"
              className="row"
              key={e.id}
              onClick={() => actions.edit({ kind: "entry", project: p, item: e })}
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
            </button>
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
  detail = false,
}: {
  projects: Project[];
  actions: Actions;
  detail?: boolean;
}) {
  const [ignored, setIgnored] = useState(false);
  const list = projects
    .flatMap((p) => suggestions(p).map((s) => ({ p, s })))
    .filter(({ s }) => s.ignored === ignored);
  return (
    <>
      {!detail && <Head title="Suggestions" />}
      <div className="tabs">
        <button type="button" aria-pressed={!ignored} onClick={() => setIgnored(false)}>
          Open
        </button>
        <button type="button" aria-pressed={ignored} onClick={() => setIgnored(true)}>
          Ignored
        </button>
      </div>
      {list.length ? (
        <div className="rows">
          {list.map(({ p, s }) => (
            <div key={s.key} className="row suggestion">
              <Sparkles />
              <div className="grow">
                <small>
                  {p.name} / {s.app} · {s.technology} {s.range}
                </small>
                <strong>{s.title}</strong>
                <p>{s.body}</p>
              </div>
              <button
                type="button"
                className="button"
                onClick={() =>
                  actions.update({
                    ...p,
                    ignored: ignored ? p.ignored.filter((k) => k !== s.key) : [...p.ignored, s.key],
                  })
                }
              >
                {ignored && <Undo2 />}
                {ignored ? "Restore" : "Ignore"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty>No {ignored ? "ignored" : "open"} suggestions.</Empty>
      )}
      <p className="hint">
        Suggestions match recorded versions against built-in rules. Ignored items stay out of future
        AI exports.
      </p>
    </>
  );
}

export function Technologies({ projects, actions }: { projects: Project[]; actions: Actions }) {
  const [term, setTerm] = useState("");
  const items = projects
    .flatMap((p) => p.apps.flatMap((a) => a.stack.map((t) => ({ p, a, t }))))
    .filter(({ t, p, a }) =>
      [t.name, t.version, p.name, a.name].join(" ").toLowerCase().includes(term.toLowerCase()),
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
            <button
              type="button"
              className="row"
              key={a.id + t.name + String(i)}
              onClick={() => actions.open(p)}
            >
              <Emblem cover={p.cover} />
              <span className="grow">
                <strong>
                  {t.name} {t.version}
                </strong>
                <small>
                  {p.name} / {a.name}
                </small>
              </span>
              {stamp(a.updatedAt)}
              <ArrowUpRight />
            </button>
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
        <Scenery cover={p.cover} priority />
      </div>
      <div className="spread">
        <Emblem cover={p.cover} />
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
            <button
              type="button"
              className="row"
              key={a.id}
              onClick={() => actions.edit({ kind: "app", project: p, item: a })}
            >
              <Boxes />
              <span className="grow">
                <strong>{a.name}</strong>
                <Tags tags={a.stack.map(formatTool)} max={64} />
              </span>
              {stamp(a.updatedAt)}
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <Empty>Add an app to record its stack and versions.</Empty>
      )}
      <div className="section spread">
        <h2>Knowledge</h2>
        <Add label="New entry" click={() => actions.edit({ kind: "entry", project: p })} />
      </div>
      <Knowledge projects={[p]} actions={actions} detail />
      <h2 className="section">Suggestions</h2>
      <Suggestions projects={[p]} actions={actions} detail />
    </div>
  );
}
