import { ArrowUpRight, ChevronDown, ChevronRight, GitBranch, Package, Search } from "lucide-react";
import { useState } from "react";
import {
  type App,
  type Manifest,
  manifestsFor,
  type Project,
  type Repository,
  sameTech,
} from "../lib/catalog";
import { stamp } from "./date";
import { appUrl, projectUrl, Route, useQuery } from "./navigation";

const level = { source: "Source reviewed", partial: "Partial scan", metadata: "Metadata only" };
const activity: Record<string, string> = {
  commits: "Commits",
  pullRequests: "Pull requests",
  issues: "Issues",
  reviews: "Reviews",
  issueComments: "Issue comments",
  created: "Created",
};
function github(repository: string, revision: string, path?: string) {
  const root = `https://github.com/${repository}`;
  return !path
    ? `${root}/commit/${revision}`
    : root +
        "/tree/" +
        revision +
        (path === "." ? "" : `/${path.split("/").map(encodeURIComponent).join("/")}`);
}
export function SourceLink({ app, project }: { app: App; project: Project }) {
  const source = app.source;
  const r = project.repositories?.find((r) => sameTech(r.fullName, source?.repository ?? ""));
  if (!r || !source) return null;
  return (
    <a
      className="source-link"
      href={github(r.fullName, r.scans[0].revision, source.path)}
      target="_blank"
      rel="noreferrer"
    >
      <GitBranch />
      {r.fullName}
      {source.path === "." ? "" : ` / ${source.path}`}
      <ArrowUpRight />
    </a>
  );
}
function Scan({ r, record }: { r: Repository; record: Repository["scans"][number] }) {
  return (
    <div className="scan-item">
      <div className="inline">
        <a
          href={github(r.fullName, record.revision)}
          title={record.revision}
          target="_blank"
          rel="noreferrer"
        >
          <code>{record.revision.slice(0, 9)}</code> <ArrowUpRight />
        </a>
        <small>
          {level[record.coverage]} · {stamp(record.checkedAt)}
        </small>
      </div>
      <p>{record.summary}</p>
      {record.limitations && (
        <p className="scan-limit">
          <strong>To verify</strong> · {record.limitations}
        </p>
      )}
      <small>
        Packages · {record.added} added · {record.changed} changed · {record.removed} removed
      </small>
      {!!record.paths?.length && (
        <div className="targets">
          {record.paths.map((path, i) => (
            <a
              href={github(r.fullName, record.revision, path)}
              key={path + String(i)}
              target="_blank"
              rel="noreferrer"
            >
              {path} <ArrowUpRight />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
function RepositoryRow({ p, r, detail }: { p: Project; r: Repository; detail: boolean }) {
  const [shown, show] = useState(false);
  const [latest, ...older] = r.scans;
  const apps = p.apps.filter((a) => sameTech(a.source?.repository ?? "", r.fullName));
  const stale = r.manifests.filter((m) => m.revision !== latest.revision).length;
  const dependencies = r.manifests.reduce((acc, m) => acc + m.dependencies.length, 0);
  return (
    <details className="service repository" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <GitBranch />
        <span className="grow">
          <strong>{r.fullName}</strong>
          <small>
            {detail ? "" : `${p.name} · `}
            {r.visibility}
            {r.fork && " · fork"}
            {r.archived && " · archived"} · {r.defaultBranch} · {dependencies}{" "}
            {dependencies === 1 ? "declaration" : "declarations"}
          </small>
        </span>
        <small>
          {level[latest.coverage]}
          <br />
          {stamp(latest.checkedAt)}
        </small>
        <ChevronDown />
      </summary>
      {shown && (
        <div className="service-body">
          <div className="targets">
            {!detail && (
              <Route href={projectUrl(p)}>
                {p.name} <ArrowUpRight />
              </Route>
            )}
            {apps.map((a) => (
              <Route href={appUrl(p, a.id)} key={a.id}>
                {a.name}
              </Route>
            ))}
          </div>
          {r.activity && (
            <small>
              GitHub {r.activity.year} · {r.activity.kinds.map((k) => activity[k] ?? k).join(", ")}
              {r.activity.lastActivityAt && (
                <> · Last observed {stamp(r.activity.lastActivityAt)}</>
              )}
            </small>
          )}
          {!!stale && (
            <p className="scan-limit">
              {stale} manifest{stale === 1 ? " is" : "s are"} from an earlier revision. Verify
              before acting on an update.
            </p>
          )}
          <Scan r={r} record={latest} />
          {!!older.length && (
            <details className="scan-past">
              <summary>
                Earlier scans ({older.length}) <ChevronDown />
              </summary>
              {older.map((record) => (
                <Scan key={record.checkedAt} r={r} record={record} />
              ))}
            </details>
          )}
          {!!r.manifests.length && (
            <details className="scan-past">
              <summary>
                Manifests ({r.manifests.length})<ChevronDown />
              </summary>
              {r.manifests.map((m) => (
                <div key={m.path} className="scan-item">
                  <ManifestSource repository={r.fullName} m={m} />
                  <small>
                    {m.ecosystem} · {m.dependencies.length}{" "}
                    {m.dependencies.length === 1 ? "package" : "packages"} ·{" "}
                    {m.appIds.length
                      ? p.apps
                          .filter((a) => m.appIds.includes(a.id))
                          .map((a) => a.name)
                          .join(", ")
                      : "Project"}
                  </small>
                </div>
              ))}
            </details>
          )}
        </div>
      )}
    </details>
  );
}
export function Repositories({
  projects,
  detail = false,
}: {
  projects: Project[];
  detail?: boolean;
}) {
  const [query, filter] = useState("");
  const [status, setStatus] = useQuery("coverage", ["All", ...Object.values(level)]);
  const all = projects.flatMap((p) => (p.repositories ?? []).map((r) => ({ p, r })));
  if (detail && !all.length) return null;
  const list = all
    .filter(
      ({ p, r }) =>
        (detail || status === "All" || level[r.scans[0].coverage] === status) &&
        [
          p.name,
          r.fullName,
          r.defaultBranch,
          r.visibility,
          r.fork ? "fork" : "",
          r.archived ? "archived" : "",
          r.scans[0].summary,
          ...r.scans.map((s) => s.revision),
          ...r.manifests.map((m) => m.path),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        a.r.scans[0].checkedAt.localeCompare(b.r.scans[0].checkedAt) ||
        a.r.fullName.localeCompare(b.r.fullName),
    );
  return (
    <>
      {detail ? (
        <div className="section spread">
          <h2>Repositories</h2>
        </div>
      ) : (
        <>
          <div className="heading spread">
            <h1>Repositories</h1>
            <small>
              {list.length} of {all.length}
            </small>
          </div>
          <p>Oldest scan first. Open a repository to see evidence, gaps and changes.</p>
          <div className="app-filter">
            <label className="search-field">
              <Search />
              <input
                placeholder="Repository, project, branch or revision"
                aria-label="Search repositories"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
            <select
              aria-label="Scan coverage"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="All">All scans</option>
              {Object.values(level).map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </div>
        </>
      )}
      {list.length ? (
        <div className="rows service-list">
          {list.map(({ p, r }) => (
            <RepositoryRow key={r.fullName} p={p} r={r} detail={detail} />
          ))}
        </div>
      ) : (
        <p className="empty">
          {all.length
            ? "No matching repositories."
            : "Use the inventory skill to record your first scan."}
        </p>
      )}
    </>
  );
}

function ManifestSource({ repository, m }: { repository: string; m: Manifest }) {
  return (
    <div className="manifest-source">
      <a target="_blank" rel="noreferrer" href={github(repository, m.revision, m.path)}>
        {m.path} <ArrowUpRight />
      </a>
      {m.lockfile && (
        <a target="_blank" rel="noreferrer" href={github(repository, m.revision, m.lockfile)}>
          {m.lockfile} <ArrowUpRight />
        </a>
      )}
      <small>
        {m.revision.slice(0, 9)} · Updated {stamp(m.updatedAt)}
      </small>
    </div>
  );
}

function packages(projects: Project[], appId?: string) {
  return projects.flatMap((p) =>
    manifestsFor(p, appId).flatMap(({ repository, manifest: m }) =>
      m.dependencies.map((d) => ({ d, m, p, repository })),
    ),
  );
}
function PackageRow({ items }: { items: ReturnType<typeof packages> }) {
  const [expanded, expand] = useState(false);
  const first = items[0];
  const versions = Map.groupBy(items, (x) => x.d.version || "Unresolved");
  const count = new Set(items.flatMap((x) => x.m.appIds)).size;
  return (
    <details className="tech-group" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        <Package />
        <span className="grow">
          <strong>{first.d.name}</strong>
          <small>
            {first.m.ecosystem} · {Array.from(versions.keys()).join(" · ")}
          </small>
        </span>
        <small>{count ? count + (count === 1 ? " app" : " apps") : "Project"}</small>
        <ChevronRight />
      </summary>
      {expanded &&
        Array.from(versions, ([version, used]) => (
          <div className="tech-version" key={version}>
            <code>{version}</code>
            <div className="package-uses">
              {used.map(({ p, d, m, repository }) => (
                <div key={[repository, m.path, d.scope, d.alias].join(":")}>
                  <strong>{repository}</strong>
                  <small>
                    {d.scope} · {d.resolution}
                    {d.alias && ` · Installed as ${d.alias}`}
                    {d.constraint && ` · Requested ${d.constraint}`}
                  </small>
                  {p.repositories?.find((r) => r.fullName === repository)?.scans[0].revision !==
                    m.revision && (
                    <small className="stale">Earlier revision · Review before updating</small>
                  )}
                  <ManifestSource repository={repository} m={m} />
                  <div className="targets">
                    {m.appIds.length ? (
                      p.apps
                        .filter((a) => m.appIds.includes(a.id))
                        .map((a) => (
                          <Route href={appUrl(p, a.id)} key={a.id}>
                            {p.name} / {a.name}
                          </Route>
                        ))
                    ) : (
                      <Route href={projectUrl(p)}>{p.name}</Route>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
    </details>
  );
}
export function Packages({ projects, appId }: { projects: Project[]; appId?: string }) {
  const [query, filter] = useState("");
  const all = packages(projects, appId);
  const choices = [...new Set(all.map(({ m }) => m.ecosystem))].sort();
  const [kind, select] = useQuery("ecosystem", ["", ...choices]);
  const term = query.trim().toLowerCase();
  const items = all.filter(
    ({ p, m, repository, d }) =>
      (!kind || m.ecosystem === kind) &&
      (!term ||
        [
          p.name,
          m.path,
          repository,
          d.name,
          d.alias,
          d.version,
          d.scope,
          d.resolution,
          d.constraint,
          ...p.apps.filter((a) => m.appIds.includes(a.id)).map((a) => a.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
  const groups = Array.from(Map.groupBy(items, (x) => [x.m.ecosystem, x.d.name].join(":"))).sort(
    (a, b) => a[1][0].d.name.localeCompare(b[1][0].d.name),
  );
  return (
    <>
      <div className="app-filter">
        <label className="search-field">
          <Search />
          <input
            placeholder="Package, version, scope or repository"
            aria-label="Filter packages"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <select
          aria-label="Package ecosystem"
          value={kind}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All ecosystems</option>
          {choices.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <small>
        {groups.length} distinct {groups.length === 1 ? "package" : "packages"} · {items.length}{" "}
        {items.length === 1 ? "declaration" : "declarations"} ·{" "}
        {items.filter(({ d }) => d.resolution === "unknown").length} unresolved
      </small>
      {items.length ? (
        <div className="rows">
          {groups.map(([key, rows]) => (
            <PackageRow key={key} items={rows} />
          ))}
        </div>
      ) : (
        <p className="empty">
          {all.length
            ? "No matching packages."
            : "Use a repository scan to add direct dependencies."}
        </p>
      )}
    </>
  );
}
