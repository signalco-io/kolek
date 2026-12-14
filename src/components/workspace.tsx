import { ArrowUpRight, Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { agentSnapshot, type Catalog, catalog } from "../lib/catalog";
import { sample } from "../lib/sample";
import { CloudWorkspace } from "./cloud";
import { Dialog } from "./dialog";

function download(data: Catalog, backup = false) {
  const file = new Blob([JSON.stringify(backup ? data : agentSnapshot(data), null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = backup ? "kolek-backup.json" : "kolek-context.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Workspace({
  data,
  replace,
  close,
}: {
  data: Catalog;
  replace: (d: Catalog) => void;
  close: () => void;
}) {
  const [pending, setPending] = useState<{ target: string; value: Catalog } | null>(null);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  async function restore(file: File) {
    setError("");
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error();
      const value = catalog.parse(JSON.parse(await file.text()));
      setPending({ target: `the backup containing ${value.projects.length} project(s)`, value });
    } catch {
      setError("Choose a valid Kolek backup under 10 MB. AI context files cannot be restored.");
    }
  }
  return (
    <Dialog title="Local workspace" close={close}>
      {pending ? (
        <>
          <p>
            Replace all projects, apps and notes in this browser with {pending.target}? This cannot
            be undone.
          </p>
          <div className="actions">
            <button type="button" className="button" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="button destructive"
              onClick={() => replace(pending.value)}
            >
              Replace workspace
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            {data.sample ? "This workspace includes fictional examples. " : ""}Edits are saved in
            this browser. Clearing site data removes the local copy. Keep credentials and sensitive
            data out of Kolek.
          </p>
          {process.env.NEXT_PUBLIC_KOLEK_CLOUD === "enabled" && (
            <CloudWorkspace
              data={data}
              pending={(target, value) => setPending({ target, value })}
            />
          )}
          <h3>AI context</h3>
          <p>
            Download all projects, notes and open suggestions. Review the file before sharing it
            with an agent.
          </p>
          <div className="inline">
            <button type="button" className="button" onClick={() => download(data)}>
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
          <h3>Private backup</h3>
          <p>
            Keep a full copy, including pins and ignored decisions. Only restore files you trust.
          </p>
          <div className="inline">
            <button type="button" className="button" onClick={() => download(data, true)}>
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
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              type="button"
              className="button"
              onClick={() => setPending({ target: "sample projects", value: sample })}
            >
              Load examples
            </button>
            <button
              type="button"
              className="button"
              onClick={() =>
                setPending({
                  target: "an empty workspace",
                  value: { version: 1, sample: false, projects: [] },
                })
              }
            >
              Start empty
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
