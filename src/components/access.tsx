import { ArrowRight, Fingerprint, KeyRound, RefreshCw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { type Enrollment, request } from "../lib/session";
import { hostedOrigin, policies } from "../lib/site";
import { AgentPrompt } from "./agent-prompt";
import { Appearance } from "./appearance";
import { Feedback } from "./feedback";
import { Logo, Scenery } from "./identity";
import { LegalLinks } from "./legal-links";
import { Route, visit } from "./navigation";

export function AccessFooter() {
  return (
    <footer className="public-links">
      <a href="/brand/">Brand guide</a>
      <a href="https://github.com/signalco-io/kolek">GitHub</a>
      <LegalLinks />
    </footer>
  );
}

export function Access({
  registration,
  load,
  problem,
  loading,
  preview,
}: {
  registration: Enrollment;
  load: () => Promise<void>;
  problem: string;
  loading: boolean;
  preview?: () => void;
}) {
  const params = useSearchParams();
  const register = params.get("access") === "register" && registration !== "closed";
  const search = new URLSearchParams(params);
  if (register) search.delete("access");
  else search.set("access", "register");
  const target = search.size ? `/?${search}` : "/";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function authenticate(invite: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { startAuthentication, startRegistration } = await import("@simplewebauthn/browser");
      const { options } = await request({
        op: "begin",
        mode: register ? "register" : "login",
        invite: register ? invite.trim() || undefined : undefined,
      });
      const response = register
        ? await startRegistration({ optionsJSON: options })
        : await startAuthentication({ optionsJSON: options });
      await request({ op: "finish", response });
      if (register) visit(target, true, false);
      await load();
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Passkey verification didn’t finish. Try again with a passkey for this site.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="access">
      <div className="access-top spread">
        <Logo />
        <div className="inline">
          <Feedback />
          <Appearance />
        </div>
      </div>
      <main>
        <div className="access-art">
          <Scenery cover="mesa" priority />
        </div>
        <div className="access-content">
          {loading ? (
            <p role="status">Opening your workspace…</p>
          ) : problem ? (
            <>
              <h1>Workspace unavailable</h1>
              <p role="alert">{problem}</p>
              <button type="button" className="button" onClick={load}>
                <RefreshCw /> Try again
              </button>
              {preview && (
                <button type="button" className="button primary" onClick={preview}>
                  Explore read-only examples
                </button>
              )}
            </>
          ) : (
            <>
              <h1>{register ? "Create your account" : "Sign in to Kolek"}</h1>
              <p>
                {register
                  ? registration === "invite"
                    ? "Enter your invitation code and save a passkey to open your workspace."
                    : "Save a passkey for this site to create a private workspace."
                  : "Use your passkey to access your projects, apps and shared knowledge."}
              </p>
              <form
                data-uier-decorative=""
                onSubmit={(event) => {
                  event.preventDefault();
                  void authenticate(String(new FormData(event.currentTarget).get("invite") ?? ""));
                }}
              >
                {register && registration === "invite" && (
                  <label>
                    Invitation code
                    <input
                      required
                      type="password"
                      name="invite"
                      autoComplete="one-time-code"
                      maxLength={64}
                    />
                  </label>
                )}
                {register && window.location.origin === hostedOrigin && (
                  <small className="registration-terms">
                    By creating a hosted account, you agree to the{" "}
                    <a href={policies.terms.path}>terms of service</a>. See how we handle your data
                    in the <a href={policies.privacy.path}>privacy policy</a>.
                  </small>
                )}
                {error && <p role="alert">{error}</p>}
                <button type="submit" className="button primary" disabled={busy}>
                  {register ? <KeyRound /> : <Fingerprint />}
                  {busy
                    ? "Waiting for passkey…"
                    : register
                      ? "Create passkey"
                      : "Sign in with passkey"}
                </button>
              </form>
              {registration !== "closed" && (
                <div className="auth-switch">
                  {register ? "Already registered?" : "New to Kolek?"}{" "}
                  <Route
                    href={target}
                    onClick={(event) => {
                      if (busy) event.preventDefault();
                      else setError("");
                    }}
                  >
                    {register ? "Sign in" : "Create account"} <ArrowRight />
                  </Route>
                </div>
              )}
            </>
          )}
        </div>
        {!loading && !register && (
          <div className="access-ai">
            <AgentPrompt />
          </div>
        )}
      </main>
      <AccessFooter />
    </div>
  );
}
