import { Plus } from "lucide-react";
import { useState } from "react";
import {
  duplicateRule,
  isAdvisory,
  type Project,
  type Rule,
  ruleInput,
  ruleMatch,
  suggestionCategory,
  technologies,
} from "../lib/catalog";
import { Dialog } from "./dialog";
import { CategoryOptions } from "./suggestion-badges";
import type { Actions } from "./views";
export function Rules({ projects, actions }: { projects: Project[]; actions: Actions }) {
  const rules = actions.rules?.filter((rule) => !isAdvisory(rule)) ?? [];
  const [panel, setPanel] = useState<"create" | "manage" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [technology, tech] = useState("");
  const [ecosystem, setEcosystem] = useState("");
  const [range, versions] = useState("*");
  const [requires, host] = useState("");
  const [category, setCategory] = useState("improvement");
  const filter = {
    category,
    technology,
    ecosystem: ecosystem || undefined,
    range,
    requires: requires || undefined,
  };
  const valid = ruleInput.safeParse({ ...filter, title: "Preview", body: "Preview" });
  const targets = valid.success
    ? projects.flatMap((p) =>
        p.apps.flatMap((a) => {
          const match = ruleMatch(valid.data, a, p);
          return match ? [{ name: `${p.name} / ${a.name}`, match }] : [];
        }),
      )
    : [];
  const possible = targets.filter((t) => t.match === "possible");
  const matches = targets.filter((t) => t.match === "match");
  function close() {
    setPanel(null);
    setError("");
    tech("");
    setEcosystem("");
    versions("*");
    setCategory("improvement");
    host("");
  }
  async function updateRule(id: string, changes: Partial<Pick<Rule, "category" | "archived">>) {
    setBusy(true);
    setError("");
    try {
      await actions.saveRules(
        rules.map((item) =>
          item.id === id ? { ...item, ...changes, updatedAt: new Date().toISOString() } : item,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  async function save(form: FormData) {
    const proposal = ruleInput.safeParse({
      ...filter,
      title: form.get("title"),
      body: form.get("body"),
      source: form.get("source") || undefined,
    });
    if (!proposal.success) {
      setError(proposal.error.issues[0].message);
      return;
    }
    if (duplicateRule(rules, proposal.data)) {
      setError("A rule already exists for that title and target.");
      return;
    }
    setBusy(true);
    try {
      await actions.saveRules([
        ...rules,
        { ...proposal.data, id: crypto.randomUUID(), updatedAt: new Date().toISOString() },
      ]);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="inline edit-data">
      {rules.length > 0 && (
        <button type="button" className="button" onClick={() => setPanel("manage")}>
          Manage rules
        </button>
      )}
      <button type="button" className="button primary" onClick={() => setPanel("create")}>
        <Plus />
        New suggestion
      </button>
      {panel && (
        <Dialog title={panel === "manage" ? "Workspace rules" : "New suggestion"} close={close}>
          {panel === "manage" ? (
            <>
              <p>
                Pausing a rule hides its open suggestions from people and agents. Existing decisions
                are preserved.
              </p>
              {rules.map((r) => (
                <div key={r.id} className="grow">
                  <strong>{r.title}</strong>
                  <small>
                    {r.ecosystem && `${r.ecosystem} · `}
                    {r.technology} {r.range}
                    {r.requires && ` · ${r.requires}`}
                  </small>
                  <p>{r.body}</p>
                  <div className="spread rule-controls">
                    <select
                      aria-label={`Category for ${r.title}`}
                      disabled={busy}
                      value={r.category}
                      onChange={(e) =>
                        void updateRule(r.id, {
                          category: suggestionCategory.parse(e.target.value),
                        })
                      }
                    >
                      <CategoryOptions />
                    </select>
                    <button
                      className="button"
                      type="button"
                      disabled={busy}
                      onClick={() => void updateRule(r.id, { archived: !r.archived })}
                    >
                      {r.archived ? "Resume" : "Pause"}
                    </button>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save(new FormData(e.currentTarget));
              }}
            >
              <label>
                Title
                <input
                  name="title"
                  required
                  maxLength={72}
                  placeholder="Review the Node.js version on Vercel"
                />
              </label>
              <label>
                Recommendation
                <textarea
                  required
                  name="body"
                  maxLength={1200}
                  rows={3}
                  placeholder="What should change and how can someone verify it?"
                />
              </label>
              <label>
                Category
                <select
                  name="category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <CategoryOptions />
                </select>
              </label>
              <label>
                Match
                <select
                  value={ecosystem}
                  onChange={(event) => {
                    setEcosystem(event.target.value);
                    tech("");
                  }}
                >
                  <option value="">Stack item</option>
                  {[
                    ...new Set(
                      projects.flatMap((p) =>
                        (p.repositories ?? []).flatMap((r) => r.manifests.map((m) => m.ecosystem)),
                      ),
                    ),
                  ]
                    .sort()
                    .map((v) => (
                      <option key={v} value={v}>
                        {v} package
                      </option>
                    ))}
                </select>
              </label>
              <datalist id="tech-options">
                {Array.from(new Set(projects.flatMap(technologies)))
                  .sort()
                  .map((v) => (
                    <option value={v} key={v} />
                  ))}
              </datalist>
              {ecosystem && (
                <datalist id="package-options">
                  {[
                    ...new Set(
                      projects.flatMap((p) =>
                        (p.repositories ?? []).flatMap((r) =>
                          r.manifests
                            .filter((m) => m.ecosystem === ecosystem)
                            .flatMap((m) => m.dependencies.map((d) => d.name)),
                        ),
                      ),
                    ),
                  ]
                    .sort()
                    .map((n) => (
                      <option key={n} value={n} />
                    ))}
                </datalist>
              )}
              <div className="form-grid">
                <label>
                  {ecosystem ? "Package name" : "Technology"}
                  <input
                    required
                    list={ecosystem ? "package-options" : "tech-options"}
                    maxLength={ecosystem ? 180 : 72}
                    placeholder={ecosystem ? "Exact package name" : "Node.js"}
                    value={technology}
                    onChange={(e) => tech(e.target.value)}
                  />
                </label>
                <label>
                  Version range
                  <input
                    required
                    maxLength={64}
                    value={range}
                    onChange={(e) => versions(e.target.value)}
                    placeholder="<24"
                  />
                </label>
              </div>
              <small>Use a semver range such as &lt;24 or * for all versions.</small>
              <label>
                Also requires
                <input
                  list="tech-options"
                  maxLength={72}
                  value={requires}
                  onChange={(e) => host(e.target.value)}
                  placeholder="Optional, e.g. Vercel"
                />
              </label>
              <label>
                Source
                <input
                  name="source"
                  maxLength={250}
                  placeholder="Optional release note or evidence"
                />
              </label>
              <div className="rule-preview" aria-live="polite">
                <strong>
                  {matches.length} matching {matches.length === 1 ? "app" : "apps"}
                </strong>
                {!!matches.length && <small>{matches.map((t) => t.name).join(", ")}</small>}
                {!!possible.length && (
                  <>
                    <strong>
                      {possible.length} {possible.length === 1 ? "app" : "apps"} may need an update
                    </strong>
                    <small>{possible.map((t) => t.name).join(", ")}</small>
                  </>
                )}
                <small>This rule also applies to future matches.</small>
              </div>
              <button type="submit" className="button primary" disabled={busy}>
                Create suggestion
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
    </div>
  );
}
