import { useEffect, useState } from "react";
import { request } from "../lib/session";
import { visit } from "./navigation";

type Link = { code: string; secret: string; expires: number };

export function LinkDevice({ target, load }: { target: string; load: () => void }) {
  const [link, setLink] = useState<Link>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(
      () => {
        setLink(undefined);
        setError("Code expired. Request a new code.");
      },
      Math.max(0, link.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [link]);
  async function proceed() {
    setBusy(true);
    setError("");
    try {
      if (!link) {
        setLink(await request({ op: "request_link" }));
        return;
      }
      const { startRegistration } = await import("@simplewebauthn/browser");
      const proof = { code: link.code, secret: link.secret };
      const { options } = await request({ op: "begin_link", ...proof });
      const response = await startRegistration({ optionsJSON: options });
      await request({ op: "finish_link", ...proof, response });
      visit(target, true, false);
      await load();
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Passkey setup didn’t finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="access-content" data-uier-decorative="">
      <h2>Link this device</h2>
      <p>
        On a device where you’re signed in to Kolek, open{" "}
        <strong>Account → Manage passkeys → Link a device</strong>. You’ll need an existing passkey
        to approve the code.
      </p>
      {link && (
        <>
          <output className="device-code" aria-label="Device code">
            {link.code.match(/.{4}/g)?.join("-")}
          </output>
          <p>
            Enter this code there and approve with your passkey. Then save a new passkey here. Only
            continue if you approved the code yourself.
          </p>
          <small>
            Expires at {new Date(link.expires).toLocaleTimeString()}. Keep this tab open.
          </small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="button primary" type="button" disabled={busy} onClick={proceed}>
        {busy ? "Connecting…" : link ? "Save passkey and sign in" : "Show device code"}
      </button>
      <button
        className="button"
        type="button"
        disabled={busy}
        onClick={() => visit(target, true, false)}
      >
        Back to sign in
      </button>
    </div>
  );
}
