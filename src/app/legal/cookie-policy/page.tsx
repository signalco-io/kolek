import { policies } from "../../../lib/site";
import { Document, Email, policyMetadata } from "../document";

export const metadata = policyMetadata("cookies");

export default function Cookies() {
  return (
    <Document page="cookies">
      <p>
        Hosted Kolek uses one first-party cookie for passkey access. You can read these pages
        without signing in. Kolek sets no advertising or audience measurement cookies.
      </p>
      <h2>Required for sign-in</h2>
      <p>
        When you start registration or sign-in, <code>__Host-kolek</code> holds a random value that
        ties your browser to a single passkey challenge for up to <strong>three minutes</strong>.
        After verification, a new value replaces it and identifies your session for up to{" "}
        <strong>eight hours</strong>. Signing out clears it and ends the session on the server.
      </p>
      <p>
        This cookie applies to the whole host. It travels over HTTPS only, is inaccessible to page
        scripts and is restricted to same-site requests (Secure, HttpOnly, SameSite=Strict).
        Blocking it prevents sign-in. Your inventory is stored separately on the server.
      </p>
      <h2>Theme preference</h2>
      <p>
        Choosing Light or Dark saves that choice under <code>kolek.appearance</code> in local
        storage on this browser until you clear it. Choose <strong>System</strong> in the theme menu
        to remove it. The system default needs no saved preference.
      </p>
      <h2>Optional reviews and feedback</h2>
      <p>
        On the hosted app and brand guide, the uier toolbar can check existing review access through
        a frame on uier.io. If your browser permits it, that check can use the{" "}
        <code>__Secure-uier_review_sso</code> cookie on uier.io for up to 30 days.
      </p>
      <p>
        When a review is active, uier can keep review state for the tab, a project token in local
        storage for up to 30 days, and drafts for up to seven days. Guest identity and toolbar
        preferences can remain until you sign out of the toolbar or clear site data. Some
        preferences survive sign-out. See the{" "}
        <a href="https://uier.io/legal/cookie-policy">uier cookie policy</a> for individual keys,
        review checks and expiry periods.
      </p>
      <h2>Clear stored information</h2>
      <p>
        Sign out of Kolek and the review toolbar separately. Use your browser’s site data settings
        to remove cookies and storage for the Kolek host and, if needed, uier.io. This may discard
        unsent drafts. Your cloud workspace and the passkey in your device’s credential manager
        remain until you remove them separately.
      </p>
      <p>
        For account deletion, see the <a href={`${policies.privacy.path}#rights`}>privacy policy</a>{" "}
        or email <Email to="privacy" />.
      </p>
    </Document>
  );
}
