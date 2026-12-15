import {
  ArrowRight,
  Fingerprint,
  GitBranch,
  KeyRound,
  Layers3,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { repo } from "../lib/public-site";
import { type Enrollment, request } from "../lib/session";
import { hostedOrigin, policies } from "../lib/site";
import { AgentPrompt } from "./agent-prompt";
import { Scenery } from "./identity";
import { LinkDevice } from "./link-device";
import { Route, visit } from "./navigation";
import { PublicPage } from "./public-page";
import "./access.css";

type AccessProps = {
  registration: Enrollment;
  load: () => Promise<void>;
  problem: string;
  loading: boolean;
  preview?: () => void;
};

export function Access(props: AccessProps) {
  return (
    <PublicPage>
      <main className="landing">
        <div className="landing-intro">
          <h1>Know what runs in every app.</h1>
          <p>
            Kolek is an open-source software inventory for people and AI agents. Group websites,
            apps and scripts by project. See which packages they use, where they run and when
            someone last checked.
          </p>
          <div className="landing-links">
            <a href="/developers/#setup">
              Connect an agent <ArrowRight aria-hidden="true" />
            </a>
            <a href={`${repo}/blob/main/docs/hosting.md`}>Self-host Kolek</a>
          </div>
        </div>
        <section className="access-panel" aria-label="Workspace access">
          <div className="access-art">
            <Scenery cover="mesa" priority />
          </div>
          <Suspense fallback={<Waiting />}>
            <AccessForm {...props} />
          </Suspense>
        </section>
        <section className="landing-features" aria-label="Using Kolek">
          <div>
            <h2>
              <GitBranch aria-hidden="true" /> Trace a version
            </h2>
            <p>
              Find every app using a library. Compare the versions requested in package manifests
              with the versions resolved in lockfiles.
            </p>
          </div>
          <div>
            <h2>
              <Layers3 aria-hidden="true" /> Check what changed
            </h2>
            <p>
              Use the Model Context Protocol (MCP) to let an agent compare a repository with its
              last scan. Save project prompts and <a href="/developers/#skills">agent skills</a> for
              the next review.
            </p>
          </div>
          <div>
            <h2>
              <Sparkles aria-hidden="true" /> Review suggestions
            </h2>
            <p>
              Preview which apps a proposed upgrade affects. Ignore it for one app or ask an agent
              to record a completed fix and how it was verified.
            </p>
          </div>
        </section>
      </main>
    </PublicPage>
  );
}

function Waiting() {
  return (
    <div className="access-content">
      <h2>Private workspace</h2>
      <p role="status">Use a passkey to open your projects and shared knowledge.</p>
      <noscript>
        Enable JavaScript to sign in or register. The developer guide works without it.
      </noscript>
    </div>
  );
}

function AccessForm({ registration, load, problem, loading, preview }: AccessProps) {
  const params = useSearchParams();
  const access = params.get("access");
  const register = registration !== "closed" && (access === "register" || access === "invite");
  const useInvite = register && (registration === "invite" || access === "invite");
  const search = new URLSearchParams(params);
  if (register || access === "link") search.delete("access");
  else search.set("access", "register");
  const target = search.size ? `/?${search}` : "/";
  search.set("access", "link");
  const linkTarget = `/?${search}`;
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
  if (loading) return <Waiting />;
  if (!problem && access === "link") return <LinkDevice target={target} load={load} />;
  return (
    <>
      <div className="access-content">
        {problem ? (
          <>
            <h2>Workspace unavailable</h2>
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
            <h2>{register ? "Create your account" : "Sign in to Kolek"}</h2>
            <p>
              {register
                ? useInvite
                  ? "Enter your invitation code and save a passkey to open your workspace."
                  : "Save a passkey to create a new private workspace. To open an existing workspace, sign in with its passkey."
                : "Use your passkey to access your projects, apps and shared knowledge."}
            </p>
            <form
              data-uier-decorative=""
              onSubmit={(event) => {
                event.preventDefault();
                void authenticate(String(new FormData(event.currentTarget).get("invite") ?? ""));
              }}
            >
              {useInvite && (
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
                  <a href={policies.terms.path}>terms of service</a>. See how we handle your data in
                  the <a href={policies.privacy.path}>privacy policy</a>.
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
            {!register && (
              <div className="auth-switch">
                <Route
                  href={linkTarget}
                  onClick={(event) => {
                    if (busy) event.preventDefault();
                    else setError("");
                  }}
                >
                  Link this device <ArrowRight />
                </Route>
              </div>
            )}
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
      {!register && (
        <div className="access-ai">
          <AgentPrompt />
        </div>
      )}
    </>
  );
}
