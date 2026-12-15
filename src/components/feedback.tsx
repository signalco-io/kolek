"use client";

import { Megaphone, X } from "lucide-react";
import Script from "next/script";
import { useEffect, useState } from "react";
import { hostedOrigin } from "../lib/site";

// Public install code for Signalco / Kolek. A self-hosted copy must not
// connect to our review project or send our reviewers its page context.
const project = "dxKa0D2pQqdJ5T1XWH5fH";
const src =
  "https://uier.io/toolbar/5ba684e4e04d5f217c4364da996a4bc2c27c2982524377cf3435f423502d9c05.js";
const integrity = "sha384-n+TKy2yRCgi9ggrbCrFY86o/RaTXx9fm1ywgytHP5cOH6jwkxyrwbVq8qmGwE8e2";

export function Feedback() {
  const [enabled, setEnabled] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setEnabled(window.location.origin === hostedOrigin);
  }, []);

  if (!enabled) return null;

  function open() {
    setFailed(false);
    // An active reviewer already has a toolbar. UIER's feedback loader also
    // handles the first click without a review session and reopens after close.
    window.dispatchEvent(new Event("uier:open-feedback"));
    if (document.getElementById("kolek-uier-feedback")) return;

    const script = document.createElement("script");
    script.id = "kolek-uier-feedback";
    script.src = src;
    script.integrity = integrity;
    script.crossOrigin = "anonymous";
    script.async = true;
    script.dataset.uierMode = "feedback";
    script.dataset.uierProject = project;
    script.onerror = () => {
      script.remove();
      setFailed(true);
    };
    document.body.appendChild(script);
  }

  return (
    <>
      <Script
        id="kolek-uier-review"
        src={src}
        integrity={integrity}
        crossOrigin="anonymous"
        data-uier-project={project}
        strategy="afterInteractive"
      />
      <button
        type="button"
        className="icon feedback"
        aria-label="Give feedback or request a change"
        title="Give feedback or request a change"
        onClick={open}
      >
        <Megaphone aria-hidden="true" />
      </button>
      {failed && (
        <div className="feedback-error" role="alert">
          Feedback couldn’t load. Check your connection and try the megaphone again.
          <button
            type="button"
            className="icon"
            aria-label="Dismiss error"
            onClick={() => setFailed(false)}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
