import { ArrowUpRight, Download, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { agentSnapshot, type Catalog, catalog } from "../lib/catalog";
import type { Remote, RequestCloud } from "../lib/session";
import { CloudWorkspace } from "./cloud";
import { Dialog } from "./dialog";
import { visit } from "./navigation";
import { Passkeys } from "./passkeys";
import { SecuritySources } from "./security-sources";

export const defaultWorkspaceName = "My workspace";

function WorkspaceName({
  name,
  save,
  saving,
}: {
  name: string;
  save: (name: string) => Promise<void>;
  saving: boolean;
}) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState("");
  const errorId = useId();
  const [status, setStatus] = useState("");
  const next = draft?.trim();
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving || !next || next === name) return;
        setError("");
        setStatus("Saving…");
        try {
          await save(next);
          setDraft(undefined);
          setStatus("Workspace name saved.");
        } catch (e) {
          setStatus("");
          setError(e instanceof Error ? e.message : "Could not rename the workspace.");
        }
      }}
    >
      <div className="inline">
        <label>
          Workspace name
          <input
            required
            maxLength={72}
            value={draft ?? name}
            disabled={saving}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
              setStatus("");
            }}
          />
        </label>
        <button
          className="button primary"
          type="submit"
          disabled={saving || !next || next === name}
        >
          {error ? "Try again" : "Save name"}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert">
          {error}
        </p>
      )}
      {status && <small role="status">{status}</small>}
    </form>
  );
}

function download({ data, security }: Remote, backup = false) {
  const file = new Blob(
    [JSON.stringify(backup ? data : agentSnapshot(data, security), null, backup ? 0 : 2)],
    {
      type: "application/json",
    },
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = backup ? "kolek-backup.json" : "kolek-context.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Workspace({
  remote,
  request,
  logout,
  save,
  saving,
}: {
  remote: Remote;
  request: RequestCloud;
  logout: () => void;
  save: (d: Catalog) => Promise<void>;
  saving: boolean;
}) {
  const data = remote.data;
  const size = new TextEncoder().encode(JSON.stringify(data)).length / 1024 / 1024;
  const name = data.workspaceName ?? defaultWorkspaceName;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (location.hash === "#security-sources") {
      const section = document.getElementById("security-sources");
      section?.focus({ preventScroll: true });
      section?.scrollIntoView();
      return;
    }
    heading.current?.focus({ preventScroll: true });
  }, []);
  const [pending, setPending] = useState<{ target: string; value: Catalog } | null>(null);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  function close() {
    setPending(null);
    setError("");
  }
  async function restore(file: File) {
    setError("");
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error();
      const value = catalog.parse(JSON.parse(await file.text()));
      setPending({ target: `the backup containing ${value.projects.length} project(s)`, value });
    } catch {
      setError("Choose a valid Kolek backup under 8 MiB. AI context files cannot be restored.");
    }
  }
  return (
    <div className="settings">
      <h1 className="heading" ref={heading} tabIndex={-1}>
        Workspace settings
      </h1>
      <WorkspaceName
        name={name}
        saving={saving}
        save={(workspaceName) => save({ ...data, workspaceName })}
      />
      <section>
        <h2>Cloud account</h2>
        <p>
          Project edits save to your account automatically.{" "}
          {remote.updatedAt && <>Last saved {new Date(remote.updatedAt).toLocaleString()}.</>} Keep
          credentials out of Kolek.
        </p>
        <small>{size.toFixed(2)} MiB of 3.5 MiB used · Private cloud workspace</small>
        <CloudWorkspace
          remote={remote}
          request={request}
          logout={logout}
          pending={(target, value) => {
            setError("");
            setPending({ target, value });
          }}
        />
      </section>
      {remote.sessionId && <Passkeys request={request} />}
      <SecuritySources remote={remote} save={save} saving={saving} />
      <section>
        <h2>AI context</h2>
        <p>
          Download all projects, notes and open suggestions. Review the file before sharing it with
          an agent.
        </p>
        <div className="inline">
          <button type="button" className="button" onClick={() => download(remote)}>
            <Download />
            Export context
          </button>
          <a
            href="https://github.com/signalco-io/kolek/blob/main/docs/mcp.md"
            target="_blank"
            rel="noreferrer"
          >
            MCP setup <ArrowUpRight />
          </a>
        </div>
      </section>
      <section>
        <h2>Private backup</h2>
        <p>
          Keep a full copy, including the workspace name, pins, artwork and suggestion decisions.
          Only restore files you trust.
        </p>
        <div className="inline">
          <button type="button" className="button" onClick={() => download(remote, true)}>
            <Download />
            Back up
          </button>
          <button type="button" className="button" onClick={() => fileInput.current?.click()}>
            <Upload />
            Restore file
          </button>
        </div>
        <input
          hidden
          ref={fileInput}
          aria-label="Backup file"
          type="file"
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void restore(file);
          }}
        />
        {!pending && error && <p role="alert">{error}</p>}
      </section>
      {pending && (
        <Dialog title="Replace workspace?" close={saving ? undefined : close}>
          <p>
            Replace all projects, apps and notes in your account with {pending.target}? This cannot
            be undone.
          </p>
          {pending.value.workspaceName && pending.value.workspaceName !== name && (
            <p>The workspace name will change to {pending.value.workspaceName}.</p>
          )}
          <p>
            Your current security sources and exclusions will stay in place.
            {data.securitySources?.osv && " OSV will check the restored packages."}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="button" onClick={close} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              className="button destructive"
              disabled={saving}
              onClick={async () => {
                const previous = location.href;
                try {
                  await save({
                    ...pending.value,
                    workspaceName: pending.value.workspaceName ?? data.workspaceName,
                    securitySources: data.securitySources,
                    prReviews: undefined,
                  });
                  if (location.href === previous) visit("/", true);
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              Replace workspace
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
