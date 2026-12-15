import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "../../components/identity";
import { Consent } from "./consent";
import "./authorize.css";

export const metadata: Metadata = {
  title: "Authorize local access",
  robots: { index: false, follow: false },
  alternates: { canonical: "/authorize/" },
};

export default function Authorize() {
  return (
    <main className="consent">
      <section>
        <a href="/" aria-label="Kolek home">
          <Logo />
        </a>
        <Suspense fallback={<p role="status">Checking the authorization request…</p>}>
          <Consent />
        </Suspense>
        <footer>
          <a href="/developers/#oauth">How access works</a>
          <a href="/legal/privacy-policy/">Privacy</a>
        </footer>
      </section>
    </main>
  );
}
