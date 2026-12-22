import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useId, useState } from "react";
import type { RequestCloud } from "../lib/session";

type Passkey = { id: string; name: string; current: boolean };
type Mode =
  | { kind: "add" | "link" }
  | { kind: "rename" | "remove"; target: Passkey }
  | { kind: "save"; ticket: string; options: PublicKeyCredentialCreationOptionsJSON };

export function Passkeys({ request }: { request: RequestCloud }) {
  const [keys, setKeys] = useState<Passkey[]>();
  const [mode, setMode] = useState<Mode>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();
  const renaming = mode?.kind === "rename";
  const pending = renaming ? "Saving passkey name…" : "Checking passkeys…";
  const renameLabel = error ? "Try again" : "Save passkey name";
  function edit(next?: Mode) {
    setMode(next);
    setError("");
    setStatus("");
  }
  async function perform(task: () => Promise<void>) {
    if (busy) return;
    setError("");
    setStatus("");
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setError(
        err instanceof Error && err.name === "Error"
          ? err.message
          : renaming
            ? "Could not save this name."
            : "Passkey verification didn’t finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify(change: Record<string, string>) {
    const { startAuthentication } = await import("@simplewebauthn/browser");
    const { ticket, options } = await request({ op: "begin_change", change });
    const response = await startAuthentication({ optionsJSON: options });
    return request({ op: "verify_change", ticket, response });
  }
  async function list() {
    const result = await request({ op: "passkeys" });
    const active = result.identify ? await verify({ kind: "identify" }) : result;
    setKeys(active.passkeys);
    edit();
  }
  async function submit(data: FormData) {
    if (!mode) return;
    const name = String(data.get("name") ?? "").trim();
    switch (mode.kind) {
      case "link":
        await verify({ kind: "link", name, code: String(data.get("code")) });
        edit();
        setStatus(
          "Approved. Keep this session open and save a passkey on the new device. Refresh this list when you finish.",
        );
        break;
      case "add": {
        const { ticket, options } = await verify({ kind: "add", name });
        edit({ kind: "save", ticket, options });
        break;
      }
      case "save": {
        const { startRegistration } = await import("@simplewebauthn/browser");
        const response = await startRegistration({ optionsJSON: mode.options });
        const result = await request({ op: "finish_add", ticket: mode.ticket, response });
        setKeys(result.passkeys);
        edit();
        setStatus("Passkey added.");
        break;
      }
      case "rename": {
        const result = await request({ op: "rename_passkey", id: mode.target.id, name });
        setKeys(result.passkeys);
        edit();
        setStatus("Passkey renamed.");
        break;
      }
      case "remove": {
        const result = await verify({ kind: "remove", id: mode.target.id });
        setKeys(result.passkeys);
        edit();
        setStatus("Passkey removed. Sessions using it can no longer access the workspace.");
      }
    }
  }
  return (
    <section className="passkeys" data-uier-decorative="">
      <h2>Passkeys and devices</h2>
      <p>
        Save another passkey or approve a new device for this workspace. A synced passkey can work
        on several devices.
      </p>
      <fieldset disabled={busy}>
        {keys &&
          !mode &&
          keys.map((key) => (
            <div key={key.id} className="inline passkey-row">
              <span>
                <strong>{key.name}</strong>
                {key.current && <small> · Current sign-in</small>}
              </span>
              <button
                type="button"
                className="button"
                aria-label={`Rename ${key.name}`}
                onClick={() => edit({ kind: "rename", target: key })}
              >
                Rename
              </button>
              {!key.current && (
                <button
                  type="button"
                  className="button"
                  aria-label={`Remove ${key.name}`}
                  onClick={() => edit({ kind: "remove", target: key })}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        {!mode && (
          <div className="inline">
            <button type="button" className="button" onClick={() => perform(list)}>
              {keys ? "Refresh passkeys" : "Manage passkeys"}
            </button>
            {keys && (
              <>
                <button type="button" className="button" onClick={() => edit({ kind: "add" })}>
                  Add passkey
                </button>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => edit({ kind: "link" })}
                >
                  Link a device
                </button>
              </>
            )}
          </div>
        )}
        {mode && (
          <form
            key={mode.kind}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void perform(() => submit(data));
            }}
          >
            {mode.kind === "link" && (
              <>
                <h3>Link a device</h3>
                <p>
                  Open Kolek on your new device and choose <strong>Link this device</strong>. Enter
                  the code shown there. Only approve a device in your hands. Anyone who links a
                  device gets full access.
                </p>
                <label>
                  Device code
                  <input
                    name="code"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="A1B2-C3D4-E5F6"
                    maxLength={24}
                    pattern="[0-9A-Fa-f]{4}[ \-]?[0-9A-Fa-f]{4}[ \-]?[0-9A-Fa-f]{4}"
                  />
                </label>
              </>
            )}
            {mode.kind === "add" && (
              <p>Confirm with an existing passkey, then choose where to save the new one.</p>
            )}
            {mode.kind === "save" && (
              <p>
                Verified. Save the new passkey in your preferred password manager or on a security
                key.
              </p>
            )}
            {mode.kind === "remove" && (
              <p>
                Remove <strong>{mode.target.name}</strong> from this workspace? All devices using it
                will lose access. Confirm with the passkey you used to sign in.
              </p>
            )}
            {(mode.kind === "add" || mode.kind === "link" || mode.kind === "rename") && (
              <label>
                Passkey name
                <input
                  name="name"
                  required
                  maxLength={48}
                  autoComplete="off"
                  placeholder="Linux laptop"
                  defaultValue={renaming ? mode.target.name : ""}
                  aria-describedby={renaming && error ? errorId : undefined}
                  onChange={renaming ? () => setError("") : undefined}
                />
              </label>
            )}
            <div className="inline">
              <button
                type="submit"
                className={mode.kind === "remove" ? "button destructive" : "button primary"}
              >
                {mode.kind === "link"
                  ? "Approve device"
                  : renaming
                    ? renameLabel
                    : mode.kind === "remove"
                      ? "Confirm removal"
                      : mode.kind === "save"
                        ? "Save new passkey"
                        : "Verify passkey"}
              </button>
              <button type="button" className="button" onClick={() => edit()}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {error && (
          <p id={errorId} role="alert">
            {error}
          </p>
        )}
      </fieldset>
      <small className="save-status" role="status">
        {busy ? pending : status}
      </small>
    </section>
  );
}
