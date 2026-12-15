"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { type AuthorizationRequest, parseAuthorization } from "../../lib/oauth";
import { request, SignedOut } from "../../lib/session";

type Session = { sessionId: string; workspaceName: string | null };

export function Consent() {
  const params = useSearchParams();
  const grant = parseAuthorization(new URLSearchParams(params), window.location.origin);
  if (!grant)
    return (
      <>
        <h1>Invalid authorization request</h1>
        <p>
          Start again from the local client. Check the client ID, callback, resource and
          permissions.
        </p>
      </>
    );
  return <Review key={params.toString()} grant={grant} />;
}

function Review({ grant }: { grant: AuthorizationRequest }) {
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const write = grant.scope === "write";
  useEffect(() => {
    let active = true;
    request({ op: "authorization_session" })
      .then((value) => {
        if (active) setSession(value);
      })
      .catch((e) => {
        if (active && !(e instanceof SignedOut))
          setError("Could not check your session. Sign in on the production host.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  function finish(code?: string) {
    const callback = new URL(grant.redirect_uri);
    callback.searchParams.set("state", grant.state);
    callback.searchParams.set("iss", window.location.origin);
    if (code) callback.searchParams.set("code", code);
    else callback.searchParams.set("error", "access_denied");
    window.location.replace(callback.href);
  }
  async function proceed() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!session) {
        const { startAuthentication } = await import("@simplewebauthn/browser");
        const { options } = await request({ op: "begin", mode: "login" });
        const response = await startAuthentication({ optionsJSON: options });
        await request({ op: "finish", response });
        setSession(await request({ op: "authorization_session" }));
      } else {
        const { code } = await request({ op: "authorize", request: grant }, session.sessionId);
        if (!code) throw new Error();
        finish(code);
        return;
      }
    } catch (e) {
      if (e instanceof SignedOut) setSession(null);
      setError(
        e instanceof SignedOut
          ? "Your session changed. Sign in again to review this request."
          : "Could not connect. Check your session and active agent limit, then try again.",
      );
    }
    setBusy(false);
  }
  return (
    <>
      <h1>{write ? "Allow read and write access?" : "Allow read-only access?"}</h1>
      <p>
        A local program using <strong>kolek-local</strong> wants to connect to Kolek for one hour.
      </p>
      <div className="grant">
        {session && <strong>{session.workspaceName || "My workspace"}</strong>}
        <p>Read all projects, apps, notes and services and preview suggestions.</p>
        {write && (
          <p>
            <strong>
              Also change records, create or ignore suggestions and mark work complete.
            </strong>
          </p>
        )}
      </div>
      <p>
        Continue only if you started this connection on this device. Check the callback address
        against your client.
      </p>
      <code>{grant.redirect_uri}</code>
      <p>Revoke access at any time in Account → Manage MCP access.</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button className="button" type="button" onClick={() => finish()} disabled={busy}>
          Deny
        </button>
        <button className="button primary" type="button" disabled={busy} onClick={proceed}>
          {busy
            ? "Checking…"
            : session
              ? write
                ? "Allow read and write"
                : "Allow read-only access"
              : "Sign in with passkey"}
        </button>
      </div>
    </>
  );
}
