import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Appearance } from "../../components/appearance";
import { Logo } from "../../components/identity";
import { publicMetadata } from "../../lib/public-site";
import { policies } from "../../lib/site";
import "./legal.css";

type Policy = keyof typeof policies;

export function policyMetadata(key: Policy): Metadata {
  const { title, description, path } = policies[key];
  return publicMetadata(path, title, description);
}

export function Email({ to }: { to: "contact" | "privacy" | "security" }) {
  const address = to === "contact" ? "kolek@signalco.io" : `kolek-${to}@signalco.io`;
  return <a href={`mailto:${address}`}>{address}</a>;
}

export function Document({ page, children }: { page: Policy; children: ReactNode }) {
  return (
    <div className="legal-page">
      <header className="spread">
        <a href="/" aria-label="Kolek home">
          <Logo />
        </a>
        <div className="inline">
          <Appearance />
          <a className="button" href="/">
            <ArrowLeft /> Back to Kolek
          </a>
        </div>
      </header>
      <div className="legal-layout">
        <nav aria-label="Legal">
          {Object.entries(policies).map(([key, { path, title }]) => (
            <a key={key} href={path} aria-current={page === key ? "page" : undefined}>
              {title}
            </a>
          ))}
        </nav>
        <main>
          <h1>{policies[page].title}</h1>
          {page === "privacy" ? (
            <time dateTime="2026-12-18">Last updated 18 December 2026</time>
          ) : (
            <time dateTime="2026-12-15">Last updated 15 December 2026</time>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
