import { policies } from "../lib/site";

export function LegalLinks() {
  return (
    <span className="legal-links">
      <a href={policies.legal.path}>Legal</a>
      <a href={policies.privacy.path} rel="privacy-policy">
        Privacy
      </a>
      <a href={policies.cookies.path}>Cookies</a>
      <a href={policies.terms.path} rel="terms-of-service">
        Terms
      </a>
    </span>
  );
}
