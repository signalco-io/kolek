import { hostedOrigin, policies } from "../../../lib/site";
import { Document, Email, policyMetadata } from "../document";

export const metadata = policyMetadata("terms");

export default function Terms() {
  return (
    <Document page="terms">
      <p>
        These terms govern the <a href={hostedOrigin}>Kolek service</a> operated by Aleksandar
        Toplek personally from Croatia. By creating an account you agree to these terms and the{" "}
        <a href={policies.use.path}>acceptable use policy</a>. If you act for an organisation, you
        must have authority to do so. You can save or print these terms.
      </p>
      <h2>Access and recovery</h2>
      <p>
        Anyone can create a free private workspace with a passkey. Check the site address before
        registering. Only link devices you control. Protect your passkeys, sign out on shared
        devices and report unexpected access to <Email to="security" />. Passkeys are tied to the
        host. There is no email reset. If you lose all your passkeys, you may be unable to recover
        the workspace.
      </p>
      <h2>Your projects and agents</h2>
      <p>
        You retain your rights to your material. You give us permission to store, copy, display and
        transmit it as needed to provide the service, including backups and access you authorise.
        You are responsible for permission to upload and share the material. Read the{" "}
        <a href={policies.privacy.path}>privacy policy</a> before adding personal data.
      </p>
      <p>
        If we will process personal data on behalf of your organisation, arrange the{" "}
        <a href={policies.processing.path}>data processing agreement</a> before adding that data. Do
        not include private workspace material in feedback.
      </p>
      <p>
        A connected agent can read across projects. An agent with edit access can change the
        inventory. Check permissions, third-party terms and results before relying on an agent.
        Scans and suggestions may be incomplete or out of date. Verify changes in the relevant
        repository before applying them.
      </p>
      <h2>Availability and backups</h2>
      <p>
        Keep a separate, secure backup. A new cloud backup replaces the previous one and a restore
        replaces the current inventory. We do not guarantee uptime, data recovery or error-free
        operation. To the extent allowed by law, the service is provided as available, without
        additional warranties. Nothing here limits liability or rights that the law protects,
        including mandatory consumer protections.
      </p>
      <h2>Changes and closing an account</h2>
      <p>
        We may change or discontinue features or suspend access to address misuse, legal
        requirements or security risks. Where practicable, we will give advance notice of material
        changes through the service and allow time to export data. We will post revised terms here
        with the update date and seek agreement where required.
      </p>
      <p>
        You can stop using Kolek at any time. Export what you need, revoke agent tokens and{" "}
        <a href={`${policies.privacy.path}#rights`}>request account deletion</a>. Signing out alone
        leaves the workspace and agent access in place.
      </p>
      <h2>Software licence and applicable law</h2>
      <p>
        The <a href={policies.legal.path}>open-source licence</a> separately governs your rights to
        use, modify and distribute the code. These hosted terms do not restrict those rights.
        Croatian law applies subject to mandatory local protections and your right to bring a claim
        in a competent court. Contact <Email to="contact" /> with questions or complaints.
      </p>
    </Document>
  );
}
