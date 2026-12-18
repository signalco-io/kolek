import { useState } from "react";
import { type Catalog, defaultSecuritySources, securitySources } from "../lib/catalog";
import type { Remote } from "../lib/session";
import { stamp } from "./date";

export function SecuritySources({
  remote: { data, security },
  save,
  saving,
}: {
  remote: Remote;
  save: (data: Catalog) => Promise<void>;
  saving: boolean;
}) {
  const current: NonNullable<Catalog["securitySources"]> =
    data.securitySources ?? defaultSecuritySources;
  const oneTime = data.securitySources === undefined && security?.offline;
  const [osv, setOsv] = useState(current.osv);
  const [kev, setKev] = useState(current.kev);
  const [names, setNames] = useState(current.exclude?.join(", ") ?? "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const exclude = [
    ...new Set(
      names
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const changed =
    osv !== current.osv || kev !== current.kev || exclude.join() !== (current.exclude ?? []).join();

  async function persist(sources: typeof current, remove = false) {
    setError("");
    try {
      await save({ ...data, securitySources: sources });
      if (!remove) setNames(exclude.join(", "));
      setSaved(remove ? "One-time report removed." : "Security sources saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save security sources.");
    }
  }

  return (
    <section aria-labelledby="security-sources" data-uier-decorative="">
      <h2 id="security-sources" tabIndex={-1}>
        Security sources
      </h2>
      {oneTime && (
        <>
          <div>
            <strong>
              One-time CVE report{security.checkedAt && <> · {stamp(security.checkedAt)}</>}
            </strong>
            <p>
              Automatic checks are off. Kolek compared package versions with downloaded OSV and CISA
              KEV data. Coverage is partial. No workspace data went to either source. Saving source
              settings removes this report.
            </p>
          </div>
          <div className="inline">
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={() => persist(current, true)}
            >
              Remove one-time report
            </button>
          </div>
        </>
      )}
      <p>
        Enable OSV to check direct dependencies linked to apps after inventory updates and daily.
        Review matches in Suggestions.
      </p>
      <form
        onChange={() => {
          setSaved("");
          setError("");
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving || !changed) return;
          const sources = securitySources.safeParse({
            osv,
            kev,
            ...(exclude.length && { exclude }),
          });
          if (!sources.success) {
            setError("Enter up to 100 package names or prefixes such as @team/*.");
            return;
          }
          await persist(sources.data);
        }}
      >
        <fieldset disabled={saving}>
          <div>
            <label className="inline">
              <input
                type="checkbox"
                checked={osv}
                onChange={(event) => setOsv(event.target.checked)}
                aria-describedby="osv-info"
              />
              OSV
            </label>
            <small id="osv-info">
              OSV receives the ecosystem, registry name and exact version of each locked or declared
              package, including those from private repositories. Kolek skips workspace packages,
              unresolved versions and unsupported ecosystems.
            </small>
          </div>
          <div>
            <label className="inline">
              <input
                type="checkbox"
                checked={kev}
                onChange={(event) => setKev(event.target.checked)}
                aria-describedby="kev-info"
              />
              CISA KEV
            </label>
            <small id="kev-info">
              Flag OSV matches with known exploitation. This requires OSV. Kolek sends no package
              data to CISA.
            </small>
          </div>
          <label>
            Excluded packages (optional)
            <textarea
              rows={2}
              autoComplete="off"
              spellCheck={false}
              value={names}
              onChange={(event) => setNames(event.target.value)}
              aria-describedby="exclusion-info"
              placeholder="@team/*, private-utils"
            />
            <small id="exclusion-info">
              Exclude private package names or prefixes ending in /* before enabling OSV. Separate
              entries with commas or new lines.
            </small>
          </label>
          <div className="inline">
            <button type="submit" className="button primary" disabled={!changed}>
              Save sources
            </button>
            {saved && <small role="status">{saved}</small>}
          </div>
          {error && <p role="alert">{error}</p>}
        </fieldset>
      </form>
      {current.osv && !security?.offline && (
        <div role="status">
          {security?.pending && <small>Checking packages…</small>}
          {security?.failed && (
            <p>OSV could not finish the latest check. Results may be out of date.</p>
          )}
          {current.kev && security?.kevFailed && (
            <p>CISA KEV could not refresh. Exploitation flags may be out of date.</p>
          )}
          {security?.checkedAt && (
            <small>
              Last successful OSV check {new Date(security.checkedAt).toLocaleString()} ·{" "}
              {security.checked} package {security.checked === 1 ? "version" : "versions"} checked ·{" "}
              {security.skipped} {security.skipped === 1 ? "declaration" : "declarations"} skipped
            </small>
          )}
        </div>
      )}
    </section>
  );
}
