import { Cloud, CloudDownload, CloudUpload, KeyRound } from "lucide-react";
import { useState } from "react";
import { type Catalog, catalog } from "../lib/catalog";

type Agent = { id: string; name: string; scope: "read" | "write"; expires: number };
type Remote = { data: Catalog | null; version: string | null; updatedAt: string | null };
async function request(payload: Record<string, unknown>) {
  const response = await fetch("/api/cloud/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Cloud storage is unavailable on this host.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Cloud request failed.");
  return result;
}

export function CloudWorkspace({
  data,
  pending,
}: {
  data: Catalog;
  pending: (target: string, data: Catalog) => void;
}) {
  const [remote, setRemote] = useState<Remote | null>(null);
  const [invite, setInvite] = useState("");
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [write, setWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<"write" | "backup" | null>(null);
  async function perform(task: () => Promise<void>) {
    setStatus("");
    setBusy(true);
    setConfirm(null);
    try {
      await task();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not connect to your workspace.");
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    const result = await request({ op: "read" });
    setRemote({ ...result, data: result.data ? catalog.parse(result.data) : null });
  }
  async function authenticate(mode: "register" | "login") {
    const { startAuthentication, startRegistration } = await import("@simplewebauthn/browser");
    const { options } = await request({
      op: "begin",
      mode,
      invite: mode === "register" ? invite.trim() || undefined : undefined,
    });
    const response =
      mode === "register"
        ? await startRegistration({ optionsJSON: options })
        : await startAuthentication({ optionsJSON: options });
    await request({ op: "finish", response });
    setInvite("");
    await load();
  }
  async function manageAgent(payload: Record<string, unknown>) {
    const result = await request(payload);
    setAgents(result.agents);
    setToken(result.token ?? "");
    setLabel("");
    setWrite(false);
  }
  async function save() {
    if (!remote || !confirm) return;
    if (confirm === "backup") {
      await request({ op: "backup", version: remote.version });
      setStatus("The saved cloud copy is backed up.");
    } else {
      const result = await request({ op: "write", version: remote.version, data });
      setRemote({ ...result, data });
      setStatus("Workspace saved to the cloud.");
    }
  }
  return (
    <details className="cloud">
      <summary>
        <Cloud />
        Cloud workspace
      </summary>
      <fieldset disabled={busy}>
        {confirm ? (
          <>
            <p>
              {confirm === "backup"
                ? "Back up the last cloud save to private Blob Storage? This replaces your previous backup."
                : "Save all local projects and notes to your cloud workspace? This replaces the last cloud save."}
            </p>
            <div className="inline">
              <button type="button" className="button" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="button primary" onClick={() => perform(save)}>
                Confirm {confirm === "backup" ? "backup" : "save"}
              </button>
            </div>
          </>
        ) : remote ? (
          <>
            <p>
              {remote.updatedAt
                ? `${remote.data?.projects.length} projects in the cloud. Saved ${new Date(remote.updatedAt).toLocaleString()}.`
                : "Your cloud workspace is empty."}{" "}
              Local edits stay on this device until saved.
            </p>
            {data.sample && remote.data && !remote.data.sample && (
              <p>Load the cloud copy to replace the examples in this browser.</p>
            )}
            <div className="inline">
              {!(data.sample && remote.data && !remote.data.sample) && (
                <button className="button" type="button" onClick={() => setConfirm("write")}>
                  <CloudUpload />
                  Save to cloud
                </button>
              )}
              {remote.data && (
                <button
                  className="button"
                  type="button"
                  onClick={() => pending("your last cloud save", remote.data as Catalog)}
                >
                  <CloudDownload />
                  Load cloud copy
                </button>
              )}
            </div>
            <div className="inline">
              {remote.data && (
                <button className="button" type="button" onClick={() => setConfirm("backup")}>
                  Back up cloud copy
                </button>
              )}
              <button
                type="button"
                className="button"
                onClick={() =>
                  perform(async () => {
                    const result = await request({ op: "restore" });
                    pending("the cloud backup", catalog.parse(result.data));
                  })
                }
              >
                Load backup
              </button>
              <button type="button" className="button" onClick={() => perform(load)}>
                Refresh
              </button>
              <button
                type="button"
                className="button"
                onClick={() =>
                  perform(async () => {
                    await request({ op: "logout" });
                    setRemote(null);
                    setAgents(null);
                    setToken("");
                    setStatus("Signed out. Your local copy remains on this device.");
                  })
                }
              >
                Sign out
              </button>
            </div>
            <div className="agent-access" data-uier-decorative="">
              {agents === null ? (
                <button
                  className="button"
                  type="button"
                  onClick={() => perform(() => manageAgent({ op: "agents" }))}
                >
                  Manage MCP access
                </button>
              ) : (
                <>
                  <h3>Agent access</h3>
                  <p>
                    Use Streamable HTTP with a bearer token. Agents can see every project in this
                    cloud workspace. Tokens expire after 90 days.
                  </p>
                  <label>
                    MCP endpoint
                    <input
                      readOnly
                      value={window.location.origin + "/api/mcp/"}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  {agents.map((a) => (
                    <div key={a.id} className="inline">
                      <span>
                        {a.name} · {a.scope === "read" ? "Read" : "Read and write"} · expires{" "}
                        {new Date(a.expires).toLocaleDateString()}
                      </span>
                      <button
                        className="button"
                        type="button"
                        onClick={() => perform(() => manageAgent({ op: "revoke_agent", id: a.id }))}
                      >
                        Revoke {a.name}
                      </button>
                    </div>
                  ))}
                  {token ? (
                    <>
                      <label>
                        New agent token
                        <input
                          readOnly
                          value={token}
                          type="password"
                          autoComplete="off"
                          onFocus={(e) => e.target.select()}
                        />
                      </label>
                      <p>
                        Copy it now to your client’s secret store. It will only be shown once. Keep
                        it out of notes and prompts.
                      </p>
                      <div className="inline">
                        <button
                          className="button"
                          type="button"
                          onClick={() =>
                            perform(async () => {
                              await navigator.clipboard.writeText(token);
                              setStatus("Token copied.");
                            })
                          }
                        >
                          Copy token
                        </button>
                        <button
                          className="button"
                          type="button"
                          onClick={() => {
                            setToken("");
                            setStatus("");
                          }}
                        >
                          Done
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <label>
                        Agent name
                        <input
                          maxLength={48}
                          placeholder="Codex"
                          value={label}
                          onChange={(e) => setLabel(e.target.value)}
                        />
                      </label>
                      <label className="inline">
                        <input
                          type="checkbox"
                          checked={write}
                          onChange={(e) => setWrite(e.target.checked)}
                        />
                        Allow project, app and entry edits
                      </label>
                      <button
                        className="button"
                        type="button"
                        disabled={!label.trim()}
                        onClick={() =>
                          perform(() =>
                            manageAgent({
                              op: "issue_agent",
                              name: label.trim(),
                              scope: write ? "write" : "read",
                            }),
                          )
                        }
                      >
                        Create {write ? "read and write" : "read-only"} token
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <p>
              Use your passkey or reopen an existing session. Nothing uploads until you choose Save
              to cloud.
            </p>
            <div className="inline">
              <button
                className="button"
                type="button"
                onClick={() => perform(() => authenticate("login"))}
              >
                <KeyRound />
                Sign in
              </button>
              <button className="button" type="button" onClick={() => perform(load)}>
                Resume session
              </button>
            </div>
            <p>
              Each new passkey creates a separate workspace tied to this site. Keep a local backup
              before changing domains.
            </p>
            <label data-uier-decorative="">
              Invitation code (if required)
              <input
                autoComplete="one-time-code"
                type="password"
                maxLength={64}
                value={invite}
                onChange={(event) => setInvite(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="button"
              onClick={() => perform(() => authenticate("register"))}
            >
              Create passkey
            </button>
          </>
        )}
        <small role="status">{busy ? "Connecting…" : status}</small>
      </fieldset>
    </details>
  );
}
