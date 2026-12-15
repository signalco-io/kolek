import { ChevronDown, Copy, Pencil, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  type App,
  appContext,
  appSuggestions,
  isOpen,
  type Observation,
  type Project,
} from "../lib/catalog";
import { Emblem } from "./identity";
import { appUrl, projectUrl, Route } from "./navigation";
import { Technology } from "./technology";
import { type Actions, Knowledge, Suggestions, stamp } from "./views";

function Findings({ items }: { items: Observation[] }) {
  return (
    <dl className="observations">
      {items.map((item, i) => (
        <div key={item.title + String(i)}>
          <dt>{item.title}</dt>
          <dd>
            {item.body}
            <small>
              {item.source} · {stamp(item.updatedAt)}
            </small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AppDetail({
  app,
  project,
  actions,
}: {
  app: App;
  project: Project;
  actions: Actions;
}) {
  const params = useSearchParams();
  const url = appUrl(project, app.id);
  const tab = params.get("tab") ?? "Stack";
  const [copied, setCopied] = useState("");
  const groups = Map.groupBy(
    app.stack.map((tool, index) => ({ tool, index })),
    ({ tool }) => tool.category || "Other",
  );
  const open = appSuggestions(project, app).filter(isOpen).length;
  const entries = project.entries.filter((e) => e.appId === app.id);
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          { projectId: project.id, project: project.name, app: appContext(project, app) },
          null,
          2,
        ),
      );
      setCopied("Copied");
    } catch {
      setCopied("Copy blocked");
    }
    setTimeout(() => setCopied(""), 2300);
  }
  return (
    <div className="app-detail">
      <Route className="inline parent-project" href={projectUrl(project)}>
        <Emblem cover={project.cover} favicon={project.favicon} />
        {project.name}
      </Route>
      <div className="spread app-heading">
        <h1>{app.name}</h1>
        <div className="inline">
          <button
            type="button"
            className="button edit-data"
            onClick={() => actions.edit({ kind: "app", project, item: app })}
          >
            <Pencil />
            Edit app
          </button>
          <button type="button" className="button" onClick={copy}>
            <Copy />
            {copied || "Copy context"}
          </button>
        </div>
      </div>
      <div className="app-meta">
        {app.types?.map((type) => (
          <span key={type}>{type}</span>
        ))}
        <small>Updated {stamp(app.updatedAt)}</small>
      </div>
      <div className="app-tabs">
        {(["Stack", "Knowledge", "Suggestions"] as const).map((label, i) => (
          <Route
            key={label}
            href={i ? `${url}&tab=${label}` : url}
            aria-current={tab === label ? "page" : undefined}
          >
            {label}
            <span>{[app.stack.length, entries.length, open][i]}</span>
          </Route>
        ))}
      </div>
      {tab === "Suggestions" ? (
        <Suggestions projects={[project]} appId={app.id} actions={actions} />
      ) : tab === "Knowledge" ? (
        <>
          <div className="spread">
            <h2>App knowledge</h2>
            <button
              type="button"
              className="button edit-data"
              onClick={() => actions.edit({ kind: "entry", project, appId: app.id })}
            >
              <Plus />
              New entry
            </button>
          </div>
          <Knowledge projects={[{ ...project, entries }]} detail />
        </>
      ) : (
        <>
          {!!app.knowledge?.length && (
            <div className="app-findings">
              <Findings items={app.knowledge} />
            </div>
          )}
          {Array.from(groups, ([group, items]) => (
            <section className="stack-group" key={group}>
              <h2>{group}</h2>
              <div className="rows">
                {items.map(({ tool, index }) => (
                  <details key={tool.name + String(index)} className="dependency">
                    <summary>
                      <Technology name={tool.name} />
                      <strong>{tool.name}</strong>
                      {tool.version && <code>{tool.version}</code>}
                      <small>
                        {tool.knowledge?.length
                          ? `${tool.knowledge.length} ${tool.knowledge.length === 1 ? "finding" : "findings"}`
                          : ""}
                      </small>
                      <ChevronDown />
                    </summary>
                    <div className="dependency-info">
                      {tool.knowledge?.length ? (
                        <Findings items={tool.knowledge} />
                      ) : (
                        <p>No observations yet.</p>
                      )}
                      <div className="spread">
                        <small>Updated {stamp(tool.updatedAt ?? app.updatedAt)}</small>
                        <button
                          type="button"
                          className="button edit-data"
                          onClick={() =>
                            actions.edit({ kind: "dependency", project, item: app, index })
                          }
                        >
                          Edit dependency
                        </button>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}
          {!app.stack.length && (
            <p className="empty">Edit this app to add technologies and versions.</p>
          )}
        </>
      )}
    </div>
  );
}
