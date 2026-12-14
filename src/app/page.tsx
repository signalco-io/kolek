"use client";
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronRight,
  ChevronsUpDown,
  FolderClosed,
  HardDrive,
  Layers3,
  Menu,
  Moon,
  Palette,
  PanelLeft,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "../components/dialog";
import { Editor, type EditorState } from "../components/editor";
import { Feedback } from "../components/feedback";
import { Emblem, Logo } from "../components/identity";
import {
  type Actions,
  Detail,
  Knowledge,
  Projects,
  Suggestions,
  Technologies,
} from "../components/views";
import { Workspace } from "../components/workspace";
import { type Catalog, catalog, type Project, storageKey, suggestions } from "../lib/catalog";
import { sample } from "../lib/sample";
import "./workspace.css";

const sections = {
  Projects: FolderClosed,
  Technologies: Layers3,
  Knowledge: BookOpen,
  Suggestions: Sparkles,
};
type Section = keyof typeof sections;
type Modal = "workspace" | "search" | EditorState | null;
const git = "https://github.com/signalco-io/kolek";

function SearchProjects({
  data,
  open,
  close,
}: {
  data: Catalog;
  open: Actions["open"];
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const hits = data.projects.filter((p) =>
    [
      p.name,
      p.description,
      ...p.apps.flatMap((a) => [a.name, ...a.stack.map((t) => t.name)]),
      ...p.entries.map((e) => e.title),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <Dialog title="Find a project" close={close}>
      <label className="search-field">
        <Search />
        <input
          placeholder="Project, app or technology"
          aria-label="Search projects"
          value={query}
          ref={(node) => {
            node?.focus();
          }}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits.length) open(hits[0]);
          }}
        />
      </label>
      {hits.length ? (
        hits.map((p) => (
          <button type="button" className="row" key={p.id} onClick={() => open(p)}>
            <Emblem cover={p.cover} />
            <span className="grow">{p.name}</span>
            <ChevronRight />
          </button>
        ))
      ) : (
        <small>No matches found.</small>
      )}
    </Dialog>
  );
}

export default function Home() {
  const [data, setData] = useState<Catalog>(sample);
  const [section, setSection] = useState<Section>("Projects");
  const [projectId, setProjectId] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [dark, setDark] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [problem, setProblem] = useState("");
  const saved = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const current = data.projects.find((p) => p.id === projectId);
  const pinned = data.projects.filter((p) => p.pinned);
  const count = data.projects.flatMap(suggestions).filter((s) => !s.ignored).length;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) setData(catalog.parse(JSON.parse(raw)));
      saved.current = raw;
      setDark(localStorage.getItem("kolek.appearance") === "dark");
      setLoaded(true);
    } catch {
      setProblem(
        "Local data could not be opened. Examples are shown read-only to protect any saved changes.",
      );
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawer(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawer(false);
        setModal((m) => m ?? "search");
      }
    }
    window.addEventListener("keydown", onKey);
    const desktop = window.matchMedia("(min-width:901px)");
    const closeDrawer = () => setDrawer(false);
    desktop.addEventListener("change", closeDrawer);
    return () => {
      window.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", closeDrawer);
    };
  }, []);
  function navigate(next: Section, p?: Project) {
    setSection(next);
    setProjectId(p?.id ?? "");
    setDrawer(false);
    setModal(null);
    window.scrollTo(0, 0);
  }
  function persist(next: Catalog) {
    if (!loaded) throw new Error("Storage is unavailable. Your changes were not saved.");
    const checked = catalog.safeParse(next);
    if (!checked.success) throw new Error(checked.error.issues[0]?.message);
    try {
      const raw = localStorage.getItem(storageKey);
      if (saved.current !== raw) throw new Error();
      const serialized = JSON.stringify(checked.data);
      localStorage.setItem(storageKey, serialized);
      saved.current = serialized;
    } catch {
      throw new Error(
        "Unable to save. Check browser storage or reload to get changes from another tab.",
      );
    }
    setData(checked.data);
    setModal(null);
    setProblem("");
  }
  function save(p: Project | null) {
    const original = typeof modal === "object" ? modal?.project : undefined;
    const projects = !p
      ? data.projects.filter((item) => item.id !== original?.id)
      : original
        ? data.projects.map((item) => (item.id === p.id ? p : item))
        : [p, ...data.projects];
    persist({ ...data, projects });
    if (!original && p) navigate("Projects", p);
    if (!p) navigate("Projects");
  }
  const actions: Actions = {
    open: (p) => navigate("Projects", p),
    edit: setModal,
    update: (p) => {
      try {
        persist({
          ...data,
          projects: data.projects.map((item) =>
            item.id === p.id ? { ...p, updatedAt: new Date().toISOString() } : item,
          ),
        });
      } catch (e) {
        setProblem(String(e));
      }
    },
  };
  const close = () => setModal(null);
  const settings = () => {
    setDrawer(false);
    setModal("workspace");
  };
  return (
    <div
      className={`shell${collapsed ? " collapsed" : ""}${drawer ? " expanded" : ""}`}
      data-theme={dark ? "dark" : "light"}
    >
      {drawer && (
        <button
          type="button"
          aria-label="Dismiss navigation"
          className="shade"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside>
        <div className="wordmark spread">
          <button type="button" aria-label="Kolek home" onClick={() => navigate("Projects")}>
            <Logo />
          </button>
          <button
            type="button"
            aria-label="Close navigation"
            className="icon mobile"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <button
          type="button"
          className="quick"
          onClick={() => {
            setDrawer(false);
            setModal("search");
          }}
        >
          <Search />
          Search<kbd>⌘ K</kbd>
        </button>
        <nav aria-label="Workspace">
          <h3>Workspace</h3>
          {(Object.keys(sections) as Section[]).map((key) => {
            const Icon = sections[key];
            return (
              <button
                type="button"
                key={key}
                aria-current={section === key && !current ? "page" : undefined}
                onClick={() => navigate(key)}
              >
                <Icon />
                {key}
                {key === "Suggestions" && count > 0 && <span className="badge">{count}</span>}
              </button>
            );
          })}
          {pinned.length > 0 && (
            <>
              <h3>Pinned</h3>
              {pinned.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  aria-current={p === current ? "page" : undefined}
                  onClick={() => actions.open(p)}
                >
                  <Emblem cover={p.cover} />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </>
          )}
        </nav>
        <div className="bottom">
          <a href="/brand/">
            <Palette />
            Brand guide
          </a>
          <a href={git} target="_blank" rel="noreferrer">
            <Boxes />
            GitHub
            <ArrowUpRight className="end" />
          </a>
          <button className="local" type="button" onClick={settings}>
            <HardDrive />
            <span>
              Local workspace<small>On this browser</small>
            </span>
            <ChevronsUpDown className="end" />
          </button>
        </div>
      </aside>
      <div className="stage" inert={drawer}>
        <header>
          <button
            type="button"
            className="icon desktop"
            aria-label="Toggle sidebar"
            onClick={() => setCollapsed((v) => !v)}
          >
            <PanelLeft />
          </button>
          <button
            type="button"
            className="icon mobile"
            aria-label="Open navigation"
            onClick={() => setDrawer(true)}
          >
            <Menu />
          </button>
          <span className="divider" />
          <button
            type="button"
            className={current ? "crumb back" : "crumb"}
            onClick={() => navigate("Projects")}
          >
            {current ? "Projects" : "Workspace"}
          </button>
          <ChevronRight />
          <strong className="truncate">{current?.name ?? section}</strong>
          <button type="button" className="sample" onClick={settings}>
            <i />
            {data.sample ? "Sample data" : "Local data"}
          </button>
          <Feedback />
          <button
            type="button"
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            className="icon"
            onClick={() => {
              setDark(!dark);
              try {
                localStorage.setItem("kolek.appearance", dark ? "light" : "dark");
              } catch {
                setProblem("Could not save your theme preference.");
              }
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        <main>
          {problem && <p role="alert">{problem}</p>}
          {current ? (
            <Detail key={current.id} actions={actions} project={current} />
          ) : section === "Projects" ? (
            <Projects projects={data.projects} actions={actions} />
          ) : section === "Knowledge" ? (
            <Knowledge projects={data.projects} actions={actions} />
          ) : section === "Technologies" ? (
            <Technologies projects={data.projects} actions={actions} />
          ) : (
            <Suggestions projects={data.projects} actions={actions} />
          )}
        </main>
      </div>
      {modal === "search" && <SearchProjects data={data} open={actions.open} close={close} />}
      {modal === "workspace" && (
        <Workspace
          data={data}
          replace={(d) => {
            try {
              persist(d);
              navigate("Projects");
            } catch (e) {
              close();
              setProblem(String(e));
            }
          }}
          close={close}
        />
      )}
      {modal && typeof modal === "object" && <Editor state={modal} close={close} save={save} />}
    </div>
  );
}
