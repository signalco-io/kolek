import { useState } from "react";
import { type Catalog, catalog } from "../lib/catalog";
import type { Remote, RequestCloud } from "../lib/session";

type Agent = { id: string; name: string; scope: "read" | "write"; expires: number };

export function CloudWorkspace({
  remote,
  pending,
  request,
  logout,
}: {
  remote: Remote;
  pending: (target: string, data: Catalog) => void;
  request: RequestCloud;
  logout: () => void;
}) {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [write, setWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState(false);
  async function perform(task: () => Promise<void>) {
    setStatus("");
    setBusy(true);
    setConfirm(false);
    try {
      await task();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not connect to your workspace.");
    } finally {
      setBusy(false);
    }
  }
  async function manageAgent(payload: Record<string, unknown>) {
    const result = await request(payload);
    setAgents(result.agents);
    setToken(result.token ?? "");
    setLabel("");
    setWrite(false);
  }

  return (
    <div className="cloud">
      <fieldset disabled={busy}>
        {confirm ? (
          <>
            <p>Replace your previous private backup with the latest saved workspace?</p>
            <div className="inline">
              <button type="button" className="button" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() =>
                  perform(async () => {
                    await request({ op: "backup", version: remote.version });
                    setStatus("The saved cloud copy is backed up.");
                  })
                }
              >
                Confirm backup
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="inline">
              {remote.version && (
                <button className="button" type="button" onClick={() => setConfirm(true)}>
                  Back up to cloud
                </button>
              )}
              <button
                className="button"
                type="button"
                onClick={() =>
                  perform(async () => {
                    const result = await request({ op: "restore" });
                    pending("the cloud backup", catalog.parse(result.data));
                  })
                }
              >
                Load backup
              </button>
              <button
                className="button"
                type="button"
                onClick={() =>
                  perform(async () => {
                    await request({ op: "logout" });
                    logout();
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
                    cloud workspace. Tokens created here expire after 90 days. Local OAuth access
                    expires after one hour.
                  </p>
                  <label>
                    MCP endpoint
                    <input
                      readOnly
                      value={`${window.location.origin}/api/mcp/`}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  {agents.map((a) => (
                    <div key={a.id} className="inline">
                      <span>
                        {a.name} · {a.scope === "read" ? "Read" : "Read and write"} · expires{" "}
                        {new Date(a.expires).toLocaleString()}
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
                        Allow edits, including ignoring or completing suggestions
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
        )}
        <small role="status">{busy ? "Connecting…" : status}</small>
      </fieldset>
    </div>
  );
}
