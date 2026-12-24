import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  Folder,
  LayoutGrid,
  List,
  Pin,
  PinOff,
  Plus,
  Search,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import {
  type App,
  appSuggestions,
  bySuggestionPriority,
  categories,
  context,
  decideSuggestion,
  formatTool,
  inGroup,
  isAdvisory,
  isOpen,
  manifestsFor,
  observations,
  type Project,
  type PrReview,
  packageVersions,
  projectMatches,
  type Rule,
  ruleVersionMatch,
  type SecurityReport,
  sameTech,
  skillBulletin,
  skillEcosystem,
  suggestionCategory,
  suggestionCounts,
  suggestions,
  technologies,
} from "../lib/catalog";
import { AgentPrompt } from "./agent-prompt";
import { CardCover } from "./card-cover";
import { stamp } from "./date";
import type { EditorState } from "./editor";
import { Emblem, Scenery } from "./identity";
import { Locations, ProjectLinks } from "./locations";
import { appUrl, projectUrl, Route, useQuery } from "./navigation";
import { PrEvidence, PrepareFix, PrReviews } from "./pr-reviews";
import { GroupBar } from "./project-groups";
import { Packages, Repositories } from "./repositories";
import { Rules } from "./rules";
import { Services } from "./services";
import {
  CategoryOptions,
  describeCounts,
  SuggestionBadge,
  SuggestionBadges,
  suggestionLabels,
} from "./suggestion-badges";
import { Tags, Technology } from "./technology";

export type Actions = {
  rules?: Rule[];
  security?: SecurityReport;
  reviews?: PrReview[];
  saveReviews: (reviews: PrReview[]) => Promise<void>;
  saveRules: (rules: Rule[]) => Promise<void>;
  edit: (editor: EditorState) => void;
  update: (project: Project) => void;
};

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
function Memberships({ project }: { project: Project }) {
  const names = project.groups?.join(" · ") || "Ungrouped";
  return (
    <small className="memberships" title={names}>
      <Folder /> {names}
    </small>
  );
}
function Card({
  p,
  actions,
  list,
  showGroups,
}: {
  p: Project;
  actions: Actions;
  list: boolean;
  showGroups: boolean;
}) {
  const counts = suggestionCounts(suggestions(p, actions.rules).filter(isOpen), "appId");
  const summary = describeCounts(counts, "app");
  return (
    <article className="card">
      {!list && (
        <div className="cover" aria-hidden="true">
          <CardCover cover={p.cover} screenshot={p.screenshot} />
        </div>
      )}
      <div className="card-body">
        <div className="spread card-tools">
          <Emblem cover={p.cover} favicon={p.favicon} />
          <ProjectLinks p={p} />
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
        <div className="card-title">
          {showGroups && <Memberships project={p} />}
          <h2>
            <Route className="open-card" href={projectUrl(p)} title={summary || undefined}>
              {p.name}
            </Route>
          </h2>
        </div>
        <p title={p.description}>{p.description || "No description yet"}</p>
        <Tags tags={technologies(p)} />
        <div className="card-foot spread">
          <span>
            <Boxes />
            {p.apps.length} {p.apps.length === 1 ? "app" : "apps"}
          </span>
          {counts.length ? (
            <span className="suggestion-badges" role="img" aria-label={summary}>
              <SuggestionBadges counts={counts} />
            </span>
          ) : (
            stamp(p.updatedAt)
          )}
        </div>
      </div>
    </article>
  );
}
export function Projects({
  projects,
  actions,
  groups,
  group,
  selectGroup,
  editGroup,
}: {
  projects: Project[];
  actions: Actions;
  groups: string[];
  group?: string;
  selectGroup: (name?: string) => void;
  editGroup: (name?: string) => void;
}) {
  const [filter, setFilter] = useQuery("filter", ["All projects", "Pinned", "Needs attention"]);
  const [sort, setSort] = useQuery("sort", ["Last updated", "Name", "Apps"]);
  const [view, setView] = useQuery("view", ["grid", "list"]);
  const list = view === "list";
  const [query, filterProjects] = useState("");
  const shown = projects
    .filter((p) => group === undefined || (group ? inGroup(p, group) : !p.groups?.length))
    .filter((p) => projectMatches(p, query))
    .filter(
      (p) =>
        filter === "All projects" ||
        (filter === "Pinned" ? p.pinned : suggestions(p, actions.rules).some(isOpen)),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Apps"
          ? b.apps.length - a.apps.length
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  const apps = shown.reduce((n, p) => n + p.apps.length, 0);
  const repos = shown.reduce((n, p) => n + (p.repositories?.length ?? 0), 0);
  return (
    <>
      <Head title="Projects">
        <div className="inline project-actions">
          <AgentPrompt projects={projects} />
          <Add label="New project" click={() => actions.edit({ kind: "project" })} />
        </div>
      </Head>
      {projects.length > 0 && (
        <div className="inventory-overview spread">
          <small>
            {shown.length} {shown.length === 1 ? "project" : "projects"} · {apps}{" "}
            {apps === 1 ? "app" : "apps"} · {repos} {repos === 1 ? "repository" : "repositories"}
          </small>
          <label className="search-field">
            <Search />
            <input
              type="search"
              aria-label="Filter projects"
              placeholder="Project, group, app or technology"
              value={query}
              onChange={(e) => filterProjects(e.target.value)}
            />
          </label>
        </div>
      )}
      {projects.length > 0 && (
        <GroupBar names={groups} current={group} select={selectGroup} edit={editGroup} />
      )}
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
            <Card p={p} actions={actions} list={list} showGroups={groups.length > 0} key={p.id} />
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
  detail = false,
  appId,
}: {
  projects: Project[];
  detail?: boolean;
  appId?: string;
}) {
  const [term, setTerm] = useState("");
  const [category, choose] = useQuery("category", ["All", ...categories, "Finding"]);
  const [limit, more] = useState(60);
  const items = projects.flatMap((p) => {
    const names = new Map(p.apps.map((a) => [a.id, a.name]));
    const all = [
      ...p.entries,
      ...(detail && !appId
        ? []
        : p.apps.filter((a) => !appId || a.id === appId).flatMap(observations)),
    ];
    return all.map((e, i) => ({ p, e, index: i, app: e.appId ? names.get(e.appId) : undefined }));
  });
  const searchable = !detail || items.length > 12;
  const entries = items
    .filter(
      ({ p, e, app }) =>
        !searchable ||
        ((category === "All" || e.category === category) &&
          [
            p.name,
            app,
            e.title,
            e.body,
            e.category,
            "technology" in e ? e.technology : "",
            "source" in e ? e.source : "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(term.trim().toLowerCase())),
    )
    .sort((a, b) => b.e.updatedAt.localeCompare(a.e.updatedAt));
  return (
    <>
      {!detail && (
        <Head title="Knowledge">
          <small>
            {entries.length} of {items.length}
          </small>
        </Head>
      )}
      {searchable && (
        <div className="app-filter note-filters">
          <label className="search-field">
            <Search />
            <input
              type="search"
              placeholder="Search notes, prompts and findings"
              aria-label="Search knowledge"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                more(60);
              }}
            />
          </label>
          <select
            aria-label="Knowledge category"
            value={category}
            onChange={(e) => {
              choose(e.target.value);
              more(60);
            }}
          >
            <option value="All">All categories</option>
            {[...categories, "Finding"].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
      )}
      {entries.length ? (
        <div className="rows knowledge-rows">
          {entries.slice(0, limit).map(({ p, e, index, app }) => {
            const title = (
              <span className="grow">
                <small>
                  {!detail && `${p.name} / `}
                  {app ?? "Project"} · {e.category}
                  {"technology" in e && e.technology && ` · ${e.technology}`}
                </small>
                <strong>{e.title}</strong>
                <span className="body-copy">{e.body}</span>
              </span>
            );
            if (e.category === "Finding")
              return (
                <details key={`${p.id}-${index}`} className="finding">
                  <summary className="row">
                    <Technology name={e.technology ?? "Notes"} />
                    {title}
                    {stamp(e.updatedAt)}
                    <ChevronRight />
                  </summary>
                  <div>
                    <small>Source · {e.source}</small>
                    <Route href={appUrl(p, e.appId)}>
                      {app} <ArrowUpRight />
                    </Route>
                  </div>
                </details>
              );
            return (
              <Route
                className="row"
                key={e.id}
                scroll={false}
                href={`${e.appId ? `${appUrl(p, e.appId)}&tab=Knowledge` : projectUrl(p)}&entry=${e.id}`}
              >
                <FileText />
                {title}
                {stamp(e.updatedAt)}
                <ChevronRight />
              </Route>
            );
          })}
        </div>
      ) : (
        <Empty>
          {term || category !== "All" ? "No matching entries." : "No knowledge entries yet."}
        </Empty>
      )}
      {entries.length > limit && (
        <button type="button" className="button" onClick={() => more(limit + 60)}>
          Show more · {entries.length - limit} remaining
        </button>
      )}
    </>
  );
}

function advisoryStatus(report: SecurityReport) {
  if (report.offline)
    return (
      <>
        One-time CVE report{report.checkedAt && <> · {stamp(report.checkedAt)}</>}. Coverage is
        partial. Automatic checks are off.
      </>
    );
  if (report.pending) return "Checking package advisories…";
  if (report.failed) return "OSV could not finish the check. Package findings may be incomplete.";
  if (report.kevFailed) return "CISA KEV could not refresh. Exploitation flags may be out of date.";
  return report.checkedAt && <>Package advisories checked {stamp(report.checkedAt)}.</>;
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
  const [category, chooseCategory] = useQuery("category", ["", ...suggestionCategory.options]);
  const ignored = status === "Ignored";
  const [query, filter] = useState("");
  const term = query.trim().toLowerCase();
  const matches = projects
    .flatMap((p) => suggestions(p, actions.rules).map((s) => ({ p, s })))
    .filter(({ s }) => !appId || s.appId === appId)
    .filter(({ s }) => (status === "Completed" ? !!s.completed : ignored ? s.ignored : isOpen(s)));
  const list = matches
    .filter(({ s }) => !category || s.category === category)
    .filter(
      ({ p, s }) =>
        !term ||
        [
          p.name,
          s.app,
          suggestionLabels[s.category],
          s.title,
          s.body,
          s.technology,
          s.ecosystem,
          ...skillEvidence(p, s),
          s.range,
          s.requires,
          s.source,
          ...Object.values(s.review ?? {}),
          s.completed?.summary,
          s.completed?.verification,
        ]
          .join(" ")
          .toLowerCase()
          .includes(term),
    );
  const groups = Map.groupBy(
    list.sort((a, b) => bySuggestionPriority(a.s, b.s)),
    ({ s }) => s.id,
  );
  return (
    <>
      {!appId && (
        <Head title="Suggestions">
          <div className="inline project-actions">
            <PrReviews projects={projects} actions={actions} />
            <Rules projects={projects} actions={actions} />
          </div>
        </Head>
      )}
      {actions.security && (
        <small role="status" className="security-status">
          {advisoryStatus(actions.security)}{" "}
          <Route href="/?section=Settings#security-sources">Security sources</Route>
        </small>
      )}
      <div className="spread suggestion-filters">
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
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => chooseCategory(e.target.value)}
        >
          <option value="">All categories</option>
          <CategoryOptions />
        </select>
      </div>
      {!appId && (!!matches.length || !!query) && (
        <div className="inventory-overview suggestion-overview spread">
          <small>
            {groups.size} {groups.size === 1 ? "suggestion" : "suggestions"} · {list.length}{" "}
            {list.length === 1 ? "match" : "matches"}
          </small>
          <label className="search-field">
            <Search />
            <input
              type="search"
              aria-label="Filter suggestions"
              placeholder="Suggestion, project or app"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
        </div>
      )}
      {list.length ? (
        <div className="rows">
          {Array.from(groups, ([id, group]) => {
            const rule = group[0].s;
            const possible = group.filter(({ s }) => s.possible).length;
            return (
              <section className="rule-group" key={id}>
                <div className="rule-head">
                  <div className="grow">
                    <div className="inline rule-title">
                      {rule.completed && <Check />}
                      <strong>{rule.title}</strong>
                      <SuggestionBadge category={rule.category} />
                    </div>
                    {!rule.review && (
                      <small>
                        {rule.ecosystem && `${rule.ecosystem} · `}
                        {rule.technology}{" "}
                        {rule.range !== "*" || !sameTech(rule.ecosystem ?? "", skillEcosystem)
                          ? rule.range
                          : ""}
                        {rule.requires && ` · ${rule.requires}`}
                        {!appId && ` · ${group.length} ${group.length === 1 ? "app" : "apps"}`}
                        {!appId && possible > 0 && ` · ${possible} may need an update`}
                      </small>
                    )}
                    <p>{rule.body}</p>
                    {rule.review && <PrEvidence review={rule.review} />}
                    {rule.source && !rule.review && (
                      <small>
                        {rule.source === skillBulletin ? (
                          <a href={skillBulletin} rel="noreferrer" target="_blank">
                            Vercel security bulletin <ArrowUpRight aria-hidden="true" size={14} />
                          </a>
                        ) : isAdvisory(rule) ? (
                          <a href={rule.source} rel="noreferrer" target="_blank">
                            OSV · {rule.source.split("/").at(-1)}{" "}
                            <ArrowUpRight aria-hidden="true" size={14} />
                          </a>
                        ) : (
                          rule.source
                        )}
                      </small>
                    )}
                  </div>
                </div>
                {group.map(({ p, s }) => {
                  const app = p.apps.find((a) => a.id === s.appId);
                  const version = s.review
                    ? undefined
                    : rule.ecosystem
                      ? [
                          ...new Set(
                            packageVersions(p, s.appId, rule.ecosystem, rule.technology).filter(
                              (v) => ruleVersionMatch(rule, v),
                            ),
                          ),
                        ].join(", ")
                      : app?.stack
                          .filter(
                            (t) =>
                              t.name.toLowerCase() === s.technology.toLowerCase() &&
                              (s.completed || ruleVersionMatch(rule, t.version)),
                          )
                          .map((t) => t.version)
                          .join(", ");
                  return (
                    <div
                      key={s.key}
                      className={s.review ? "row suggestion pr-match" : "row suggestion"}
                    >
                      {!appId && <Emblem cover={p.cover} favicon={app?.favicon ?? p.favicon} />}
                      <div className="grow">
                        {!appId && (
                          <Route href={`${appUrl(p, s.appId)}&tab=Suggestions&status=${status}`}>
                            {p.name} / {s.app}
                          </Route>
                        )}
                        {version && (
                          <small>
                            {s.technology} {version}
                          </small>
                        )}
                        {skillEvidence(p, s).map((text) => (
                          <small key={text}>{text}</small>
                        ))}
                        {s.possible && (
                          <p>
                            <strong>May need an update.</strong> Check the exact version against the
                            affected range.
                          </p>
                        )}
                        {s.review && ignored && (
                          <small>
                            {p.prFindings?.find((f) => f.id === s.id)?.dismissed
                              ? "Dismissed"
                              : "Deferred"}
                          </small>
                        )}
                        {s.completed && (
                          <>
                            <p>{s.completed.summary}</p>
                            <span className="body-copy">Verified · {s.completed.verification}</span>
                            <small>Completed by agent · {stamp(s.completed.completedAt)}</small>
                          </>
                        )}
                      </div>
                      {s.review && isOpen(s) && (
                        <>
                          <PrepareFix projectId={p.id} appId={s.appId} matchKey={s.key} />
                          <button
                            type="button"
                            className="button"
                            onClick={() => actions.update(decideSuggestion(p, s, true))}
                          >
                            Dismiss
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="button"
                        onClick={() => actions.update(decideSuggestion(p, s))}
                      >
                        {(ignored || s.completed) && <Undo2 />}
                        {s.completed
                          ? "Reopen"
                          : ignored
                            ? "Restore"
                            : s.review
                              ? "Defer"
                              : "Ignore"}
                      </button>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      ) : (
        <Empty>
          {term || category
            ? "No matching suggestions."
            : `No ${status.toLowerCase()} suggestions.`}
        </Empty>
      )}
      <p className="hint">
        Rules match stack and packages. PR findings apply to individual locations. Agents only see
        open suggestions.
      </p>
    </>
  );
}

function skillEvidence(p: Project, s: ReturnType<typeof suggestions>[number]) {
  if (!s.ecosystem || !sameTech(s.ecosystem, skillEcosystem)) return [];
  return manifestsFor(p, s.appId).flatMap(({ repository, manifest }) => {
    if (!sameTech(manifest.ecosystem, skillEcosystem)) return [];
    const names = manifest.dependencies
      .filter((d) => d.name === s.technology && ruleVersionMatch(s, d.version))
      .map((d) => d.alias ?? d.name);
    return names.length ? [`${names.join(", ")} · ${repository} / ${manifest.path}`] : [];
  });
}

function AppRow({
  p,
  a,
  showProject = false,
  rules,
}: {
  p: Project;
  a: App;
  showProject?: boolean;
  rules?: Rule[];
}) {
  const open = appSuggestions(p, a, rules).filter(isOpen);
  const counts = suggestionCounts(open, "id");
  const summary = describeCounts(counts, "suggestion");
  return (
    <div className="app-line">
      <Route className="row" href={appUrl(p, a.id)}>
        {a.favicon || p.favicon || showProject ? (
          <Emblem cover={p.cover} favicon={a.favicon ?? p.favicon} />
        ) : (
          <Boxes />
        )}
        <span className="grow">
          <strong>{a.name}</strong>
          {(showProject || !!a.types?.length || a.lifecycle) && (
            <small>
              {[
                ...(showProject ? [p.name] : []),
                ...(a.types ?? []),
                ...(a.lifecycle ? [a.lifecycle] : []),
              ].join(" · ")}
            </small>
          )}
          <Tags tags={a.stack.map(formatTool)} />
        </span>
        {stamp(a.updatedAt)}
        <ChevronRight />
      </Route>
      {open.length > 0 && (
        <Route
          className="app-count suggestion-badges"
          href={`${appUrl(p, a.id)}&tab=Suggestions`}
          aria-label={`${a.name} · ${open.length} open ${open.length === 1 ? "suggestion" : "suggestions"} · ${summary}`}
        >
          <SuggestionBadges counts={counts} />
        </Route>
      )}
    </div>
  );
}

export function Apps({ projects, rules }: { projects: Project[]; rules?: Rule[] }) {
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
          a.source?.repository,
          a.source?.path,
          a.lifecycle,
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
      <Head title="Apps">
        <small>
          {items.length} of {all.length}
        </small>
      </Head>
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
            <AppRow p={p} a={a} key={a.id} showProject rules={rules} />
          ))}
        </div>
      ) : (
        <Empty>{all.length ? "No matching apps." : "Open a project to add an app."}</Empty>
      )}
    </>
  );
}

export function Technologies({ projects }: { projects: Project[] }) {
  const [view, setView] = useQuery("tab", ["Stack", "Packages"]);
  return (
    <>
      <Head title="Technologies" />
      <div className="tabs">
        {["Stack", "Packages"].map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
      </div>
      {view === "Packages" ? <Packages projects={projects} /> : <Stack projects={projects} />}
    </>
  );
}

function Stack({ projects }: { projects: Project[] }) {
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
          {Array.from(
            Map.groupBy(items, (x) => x.t.name),
            ([name, group]) => {
              const versions = Map.groupBy(group, (x) => x.t.version || "Unspecified");
              const count = new Set(group.map((x) => x.a.id)).size;
              return (
                <details key={name} className="tech-group" open={term.trim() ? true : undefined}>
                  <summary>
                    <Technology name={name} />
                    <div className="grow">
                      <strong>{name}</strong>
                      <small>{Array.from(versions.keys()).join(" · ")}</small>
                    </div>
                    <small>
                      {count} {count === 1 ? "app" : "apps"}
                    </small>
                    <ChevronRight />
                  </summary>
                  {Array.from(versions, ([version, apps]) => (
                    <div key={version} className="tech-version">
                      <code>{version}</code>
                      <div className="targets">
                        {Array.from(new Map(apps.map((x) => [x.a.id, x])).values(), ({ p, a }) => (
                          <Route key={a.id} href={appUrl(p, a.id)}>
                            <Emblem cover={p.cover} favicon={a.favicon ?? p.favicon} />
                            {p.name} / {a.name}
                            <ArrowUpRight />
                          </Route>
                        ))}
                      </div>
                    </div>
                  ))}
                </details>
              );
            },
          )}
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
      await navigator.clipboard.writeText(JSON.stringify(context(p, actions.rules), null, 2));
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
      {!!p.groups?.length && <Memberships project={p} />}
      <p>{p.description}</p>
      <small>Updated {stamp(p.updatedAt)}</small>
      <Locations items={p.links} compact />
      <div className="section spread">
        <h2>Apps</h2>
        <Add label="New app" click={() => actions.edit({ kind: "app", project: p })} />
      </div>
      {p.apps.length ? (
        <div className="rows">
          {p.apps.map((a) => (
            <AppRow key={a.id} p={p} a={a} rules={actions.rules} />
          ))}
        </div>
      ) : (
        <Empty>Add an app to record its stack and versions.</Empty>
      )}
      <Repositories projects={[p]} detail />
      <Services projects={[p]} actions={actions} detail />
      <div className="section spread">
        <h2>Knowledge</h2>
        <Add label="New entry" click={() => actions.edit({ kind: "entry", project: p })} />
      </div>
      <Knowledge projects={[{ ...p, entries: p.entries.filter((e) => !e.appId) }]} detail />
    </div>
  );
}
