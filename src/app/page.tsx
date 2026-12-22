"use client";
import {
  ArrowUpRight,
  Blocks,
  BookOpen,
  Boxes,
  ChevronRight,
  Cloud,
  FolderClosed,
  GitBranch,
  Layers3,
  Menu,
  Palette,
  PanelLeft,
  Scale,
  Search,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Access } from "../components/access";
import { AppDetail } from "../components/app-detail";
import { Appearance } from "../components/appearance";
import { Dialog } from "../components/dialog";
import { Editor, type EditorState } from "../components/editor";
import { Feedback } from "../components/feedback";
import { Emblem, Logo } from "../components/identity";
import { appUrl, projectUrl, Route, visit } from "../components/navigation";
import { GroupEditor } from "../components/project-groups";
import { Repositories } from "../components/repositories";
import { ServiceEditor, Services } from "../components/services";
import { describeCounts } from "../components/suggestion-badges";
import {
  type Actions,
  Apps,
  Detail,
  Knowledge,
  Projects,
  Suggestions,
  Technologies,
} from "../components/views";
import { defaultWorkspaceName, Workspace } from "../components/workspace";
import {
  type Catalog,
  catalog,
  evaluationRules,
  groupNames,
  inventoryVersion,
  isOpen,
  type Project,
  projectMatches,
  securityReport,
  suggestionCounts,
  suggestions,
} from "../lib/catalog";
import {
  type Enrollment,
  type Remote,
  type RequestCloud,
  readWorkspace,
  request,
  SignedOut,
} from "../lib/session";

import "./workspace.css";

const sections = {
  Projects: FolderClosed,
  Apps: Boxes,
  Repositories: GitBranch,
  Technologies: Layers3,
  Services: Blocks,
  Knowledge: BookOpen,
  Suggestions: Sparkles,
};
type Section = keyof typeof sections;
type Modal = "search" | EditorState | { kind: "group"; name?: string } | null;
const settingsUrl = "/?section=Settings";
const git = "https://github.com/signalco-io/kolek";

function SearchProjects({
  data,
  open,
  close,
}: {
  data: Catalog;
  open: (p: Project) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const hits = data.projects.filter((p) => projectMatches(p, query));
  return (
    <Dialog title="Find a project" close={close}>
      <label className="search-field">
        <Search />
        <input
          placeholder="Project, group, app or technology"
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
          <Route className="row" key={p.id} href={projectUrl(p)} onClick={close}>
            <Emblem cover={p.cover} favicon={p.favicon} />
            <span className="grow">{p.name}</span>
            <ChevronRight />
          </Route>
        ))
      ) : (
        <small>No matches found.</small>
      )}
    </Dialog>
  );
}

export default function Home() {
  const [remote, setRemote] = useState<Remote | null>(null);
  const [registration, setRegistration] = useState<Enrollment>("invite");
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      setRemote(await readWorkspace(request));
    } catch (error) {
      if (error instanceof SignedOut) setRegistration(error.registration);
      else setProblem(error instanceof Error ? error.message : "Could not open your workspace.");
      setRemote(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const logout = useCallback(() => {
    setRemote(null);
    visit("/", true);
  }, []);
  useEffect(() => {
    if (!remote?.sessionId) return;
    const channel =
      typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("kolek.auth") : null;
    if (channel) channel.onmessage = () => logout();
    const timer = setTimeout(logout, Math.max(0, remote.expires - Date.now()));
    return () => {
      clearTimeout(timer);
      channel?.close();
    };
  }, [remote, logout]);
  async function send(payload: Record<string, unknown>) {
    try {
      return await request(payload, remote?.sessionId);
    } catch (e) {
      if (e instanceof SignedOut) {
        setRegistration(e.registration);
        logout();
      }
      throw e;
    }
  }
  async function preview() {
    const { sample: examples } = await import("../lib/sample");
    const { exampleScan } = await import("../lib/example-scan");
    const sample = structuredClone(examples);
    exampleScan(sample.projects[0]);
    setRemote({ data: sample, version: null, updatedAt: null, sessionId: "", expires: 0 });
  }
  if (!remote)
    return (
      <Access
        load={load}
        loading={loading}
        registration={registration}
        problem={problem}
        preview={process.env.NEXT_PUBLIC_KOLEK_CLOUD === "enabled" ? undefined : preview}
      />
    );
  return (
    <Suspense fallback={<p role="status">Opening your workspace…</p>}>
      <Dashboard
        key={remote.sessionId}
        initial={remote}
        send={send}
        logout={() => {
          if (typeof BroadcastChannel !== "undefined") {
            const channel = new BroadcastChannel("kolek.auth");
            channel.postMessage("logout");
            channel.close();
          }
          logout();
          void load();
        }}
      />
    </Suspense>
  );
}

function Dashboard({
  initial,
  send,
  logout,
}: {
  initial: Remote;
  send: RequestCloud;
  logout: () => void;
}) {
  const [remote, setRemote] = useState(initial);
  const preview = !remote.sessionId;
  const data = remote.data;
  useEffect(() => {
    // The landing page shares this route with the workspace and read-only preview.
    if (location.hash === "#access" || location.hash === "#examples") {
      history.replaceState(null, "", location.pathname + location.search);
      window.scrollTo(0, 0);
    }
  }, []);
  const params = useSearchParams();
  const raw = params.get("section");
  const projectId = params.get("project");
  const section =
    raw === "Settings" && !preview && !projectId
      ? "Settings"
      : raw && Object.hasOwn(sections, raw)
        ? (raw as Section)
        : "Projects";
  const [dialog, setModal] = useState<Modal>(null);
  const [selectedGroup, selectGroup] = useState<string>();
  const groups = groupNames(data.projects);
  const group = selectedGroup && !groups.includes(selectedGroup) ? undefined : selectedGroup;
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const current = data.projects.find((p) => p.id === projectId);
  const app = current?.apps.find((a) => a.id === params.get("app"));
  const entry = current?.entries.find((e) => e.id === params.get("entry"));
  const modal: Modal = current && entry ? { kind: "entry", project: current, item: entry } : dialog;
  const close = () => {
    setModal(null);
    if (current && entry) {
      if (history.state?.kolekDetail) history.back();
      else
        visit(app ? `${appUrl(current, app.id)}&tab=Knowledge` : projectUrl(current), true, false);
    }
  };

  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [problem, setProblem] = useState("");
  const pinned = data.projects.filter((p) => p.pinned);
  const rules = evaluationRules(data, remote.security);
  const counts = suggestionCounts(
    data.projects.flatMap((p) => suggestions(p, rules)).filter(isOpen),
    "id",
  );
  const count = counts.reduce((total, item) => total + item.count, 0);
  useEffect(() => {
    document.title = `${app?.name ?? current?.name ?? section} · Kolek`;
  }, [app, current, section]);
  // Refresh after switching back from an agent or another tab. Never refresh
  // under an editor or apply a response that raced a newer write.
  useEffect(() => {
    if (preview || saving || modal) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      clearTimeout(timer);
      try {
        const latest = await readWorkspace(send);
        if (!active || writing.current) return;
        if (latest.version !== remote.version) {
          if (section !== "Settings") setRemote(latest);
          return;
        }
        // A daily check has its own record and does not change the workspace ETag.
        if (
          latest.security?.attemptedAt !== remote.security?.attemptedAt ||
          latest.security?.pending !== remote.security?.pending
        )
          setRemote(latest);
        if (latest.security?.pending) timer = setTimeout(refresh, 4000);
      } catch {
        if (active) setProblem("Unable to refresh your workspace. Reload to try again.");
      }
    }
    if (remote.security?.pending) timer = setTimeout(refresh, 2500);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [modal, preview, saving, send, remote.version, remote.security, section]);
  useEffect(() => {
    function back() {
      setModal(null);
      setDrawer(false);
    }
    window.addEventListener("popstate", back);
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawer(false);
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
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
      window.removeEventListener("popstate", back);
      desktop.removeEventListener("change", closeDrawer);
    };
  }, []);
  function open(p: Project) {
    visit(projectUrl(p));
    setDrawer(false);
    setModal(null);
  }
  async function persist(next: Catalog) {
    if (preview) throw new Error("Examples are read-only.");
    if (writing.current) throw new Error("A save is in progress.");
    const checked = catalog.safeParse(next);
    if (!checked.success) throw new Error(checked.error.issues[0]?.message);
    writing.current = true;
    setSaving(true);
    try {
      const result = await send({
        op: "write",
        inventory: inventoryVersion,
        version: remote.version,
        data: checked.data,
      });
      setRemote({
        ...remote,
        version: result.version,
        updatedAt: result.updatedAt,
        security: securityReport.optional().parse(result.security),
        data: checked.data,
      });
      setProblem("");
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  async function save(p: Project | null) {
    const original =
      modal && typeof modal === "object" && modal.kind !== "group" ? modal.project : undefined;
    const projects = !p
      ? data.projects.filter((item) => item.id !== original?.id)
      : original
        ? data.projects.map((item) => (item.id === p.id ? p : item))
        : [p, ...data.projects];
    const previous = location.href;
    await persist({ ...data, projects });
    if (previous !== location.href) return;
    close();
    if (!original && p) open(p);
    if (p && app && !p.apps.some((a) => a.id === app.id)) visit(projectUrl(p), true);
    if (!p) visit("/", true);
  }
  const actions: Actions = {
    rules,
    security: remote.security,
    reviews: data.prReviews,
    saveReviews: (prReviews) => persist({ ...data, prReviews }),
    saveRules: (rules) => persist({ ...data, rules }),
    edit: setModal,
    update: async (p) => {
      try {
        await persist({
          ...data,
          projects: data.projects.map((item) =>
            item.id === p.id ? { ...p, updatedAt: new Date().toISOString() } : item,
          ),
        });
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Unable to save.");
      }
    },
  };
  const settingsProps = {
    href: settingsUrl,
    "aria-current": section === "Settings" ? ("page" as const) : undefined,
    onClick: () => setDrawer(false),
  };
  return (
    <div
      className={`shell${collapsed ? " collapsed" : ""}${drawer ? " expanded" : ""}`}
      data-preview={preview || undefined}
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
          <Route aria-label="Kolek home" href="/" onClick={() => setDrawer(false)}>
            <Logo />
          </Route>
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
              <Route
                key={key}
                aria-current={section === key && !current ? "page" : undefined}
                href={key === "Projects" ? "/" : `/?section=${key}`}
                onClick={() => setDrawer(false)}
              >
                <Icon />
                {key}
                {key === "Suggestions" && count > 0 && (
                  <span className="badge" title={describeCounts(counts, "suggestion")}>
                    {count}
                  </span>
                )}
              </Route>
            );
          })}
          {pinned.length > 0 && (
            <>
              <h3>Pinned</h3>
              {pinned.map((p) => (
                <Route
                  key={p.id}
                  aria-current={p === current ? "page" : undefined}
                  href={projectUrl(p)}
                  onClick={() => setDrawer(false)}
                >
                  <Emblem cover={p.cover} favicon={p.favicon} />
                  <span className="truncate">{p.name}</span>
                </Route>
              ))}
            </>
          )}
        </nav>
        <div className="bottom">
          <a href="/legal/">
            <Scale />
            Legal &amp; privacy
          </a>
          <a href="/brand/">
            <Palette />
            Brand guide
          </a>
          <a href={git} target="_blank" rel="noreferrer">
            <Boxes />
            GitHub
            <ArrowUpRight className="end" />
          </a>
          {preview ? (
            <button className="account" type="button" onClick={logout}>
              <Cloud />
              <span>
                Exit preview
                <small>Read-only examples</small>
              </span>
            </button>
          ) : (
            <Route className="account" {...settingsProps}>
              <Cloud />
              <span className="truncate" title={data.workspaceName}>
                {data.workspaceName ?? defaultWorkspaceName}
                <small>Account & MCP</small>
              </span>
              <Settings className="end" />
            </Route>
          )}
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
          <Route
            className={current ? "crumb back truncate" : "crumb"}
            href={app && current ? projectUrl(current) : "/"}
          >
            {app ? current?.name : current ? "Projects" : "Workspace"}
          </Route>
          <ChevronRight />
          <strong className="truncate">{app?.name ?? current?.name ?? section}</strong>
          {preview ? (
            <button type="button" className="status" onClick={logout}>
              <i /> Preview
            </button>
          ) : (
            <Route className="status" {...settingsProps}>
              <i />
              {saving ? "Saving…" : "Account"}
            </Route>
          )}
          <Feedback />
          <Appearance />
        </header>
        <main>
          {problem && <p role="alert">{problem}</p>}
          {projectId && !current ? (
            <p>
              Project unavailable. <Route href="/">Go to projects</Route>
            </p>
          ) : current && app ? (
            <AppDetail key={app.id} actions={actions} project={current} app={app} />
          ) : current && params.has("app") ? (
            <p>
              App unavailable. <Route href={projectUrl(current)}>Return to {current.name}</Route>
            </p>
          ) : current ? (
            <Detail key={current.id} actions={actions} project={current} />
          ) : section === "Settings" ? (
            <Workspace
              remote={remote}
              request={send}
              logout={logout}
              save={persist}
              saving={saving}
            />
          ) : section === "Projects" ? (
            <Projects
              projects={data.projects}
              actions={actions}
              groups={groups}
              group={group}
              selectGroup={selectGroup}
              editGroup={(name) => setModal({ kind: "group", name })}
            />
          ) : section === "Apps" ? (
            <Apps projects={data.projects} rules={rules} />
          ) : section === "Repositories" ? (
            <Repositories projects={data.projects} />
          ) : section === "Knowledge" ? (
            <Knowledge projects={data.projects} />
          ) : section === "Services" ? (
            <Services projects={data.projects} actions={actions} />
          ) : section === "Technologies" ? (
            <Technologies projects={data.projects} />
          ) : (
            <Suggestions projects={data.projects} actions={actions} />
          )}
        </main>
      </div>
      {modal === "search" && <SearchProjects data={data} open={open} close={close} />}
      {modal &&
        typeof modal === "object" &&
        (modal.kind === "group" ? (
          <GroupEditor
            projects={data.projects}
            group={modal.name}
            close={close}
            save={async (projects, selected) => {
              await persist({ ...data, projects });
              selectGroup(selected);
              close();
            }}
          />
        ) : modal.kind === "service" ? (
          <ServiceEditor project={modal.project} service={modal.item} close={close} save={save} />
        ) : (
          <Editor
            key={app?.id ?? entry?.id ?? modal.kind}
            state={modal}
            groups={groups}
            defaultGroup={group}
            close={close}
            save={save}
          />
        ))}
    </div>
  );
}
