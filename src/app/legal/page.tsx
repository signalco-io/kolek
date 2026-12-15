import { hostedOrigin, policies } from "../../lib/site";
import { Document, Email, policyMetadata } from "./document";

export const metadata = policyMetadata("legal");

export default function Legal() {
  return (
    <Document page="legal">
      <p>
        Aleksandar Toplek operates <a href={hostedOrigin}>Kolek</a> personally from Croatia as a
        Signalco project. These policies cover the invitation-only service at{" "}
        {new URL(hostedOrigin).hostname}. If you use another copy of Kolek, contact the person or
        organisation running that site.
      </p>
      <h2 id="contact">Contact</h2>
      <p>
        For help with invitations, access, service complaints or questions about these terms, email{" "}
        <Email to="contact" />. Include enough detail to identify the issue and tell us how you
        would like it resolved. Leave out credentials and private exports.
      </p>
      <h2>Privacy and account deletion</h2>
      <p>
        To request a copy of your information, close an account or delete a cloud backup, email{" "}
        <Email to="privacy" />. The <a href={`${policies.privacy.path}#rights`}>privacy policy</a>{" "}
        explains how to identify your workspace safely and what happens to recovery copies.
      </p>
      <h2 id="security">Report a security issue</h2>
      <p>
        Email <Email to="security" /> privately with the affected feature, what you observed and how
        to reproduce it using fictional data. Please avoid public reports while the issue is
        unresolved. Stop if you encounter someone else’s information. Do not copy or send it.
      </p>
      <h2>Source code and licensing</h2>
      <p>
        The <a href="https://github.com/signalco-io/kolek">Kolek source code</a> is available under
        the{" "}
        <a href="https://github.com/signalco-io/kolek/blob/main/LICENSE">
          GNU Affero General Public License, version 3 only
        </a>
        . Third-party libraries, fonts and icons retain their respective licences. Project names and
        marks belong to their owners. Your workspace stays private when the software is shared.
      </p>
    </Document>
  );
}
