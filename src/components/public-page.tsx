import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { repo } from "../lib/public-site";
import { Appearance } from "./appearance";
import { Feedback } from "./feedback";
import { Logo } from "./identity";
import { LegalLinks } from "./legal-links";
import "./public-page.css";

export function PublicPage({ children, guide = false }: { children: ReactNode; guide?: boolean }) {
  return (
    <div className="public-page">
      <header className="public-top">
        {guide ? (
          <a href="/" aria-label="Kolek home">
            <Logo />
          </a>
        ) : (
          <Logo />
        )}
        <div className="inline">
          {guide ? (
            <a href="/">
              <ArrowLeft aria-hidden="true" /> Open Kolek
            </a>
          ) : (
            <a href="/developers/">Developer guide</a>
          )}
          <Feedback />
          <Appearance />
        </div>
      </header>
      {children}
      <footer className="public-footer">
        <a href="/brand/">Brand guide</a>
        <a href="/llms.txt">Agent index</a>
        <a href={repo}>GitHub</a>
        <a href="https://github.com/signalco-io">Signalco</a>
        <a href="/developers/#about">About</a>
        <a href="/legal/#contact">Contact</a>
        <LegalLinks />
      </footer>
    </div>
  );
}
