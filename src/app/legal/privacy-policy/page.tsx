import { hostedOrigin, policies } from "../../../lib/site";
import { Document, Email, policyMetadata } from "../document";

export const metadata = policyMetadata("privacy");

export default function Privacy() {
  return (
    <Document page="privacy">
      <p>
        Aleksandar Toplek in Croatia is the data controller for accounts, service security, support
        and feedback at <a href={hostedOrigin}>Kolek</a>. Email <Email to="privacy" /> with
        questions or <a href="#rights">requests about your data</a>. A self-hosted site has its own
        operator.
      </p>
      <h2>When you visit or sign in</h2>
      <p>
        Our host receives your IP address, browser information, requested URL, time and response
        status to serve pages, investigate faults and prevent abuse. Project, app and entry IDs can
        appear in URLs, logs and browser history. The{" "}
        <a href={policies.cookies.path}>cookie policy</a> explains the sign-in cookie and browser
        preferences.
      </p>
      <p>
        You can read public pages without an account. Anyone can register with a passkey. We store a
        hashed credential identifier, passkey name, public key, verification counter, workspace ID
        and temporary sign-in records. Your device or passkey provider keeps the private key. We
        receive no fingerprint or face scan. Sign-in requires no email address.
      </p>
      <h2>Inside a workspace</h2>
      <p>
        We save the inventory you or an authorised agent provide, including repository paths, links,
        scan evidence, notes, images, decisions and update times. If you use an optional invitation
        to claim a prepared workspace, we verify the code and record its use. Entries can identify
        contributors or people mentioned in project materials. Keep personal information to a
        minimum.
      </p>
      <p>
        If an organisation decides how to use your information in its inventory, contact it about
        that use. Where we process the inventory on its instructions, our{" "}
        <a href={policies.processing.path}>data processing agreement</a> describes the
        responsibilities of each party.
      </p>
      <p>
        Agents you connect through MCP can read across the workspace and, if you allow it, make
        changes. We store a token hash, ID, name, permissions and expiry. Revoke access under{" "}
        <strong>Account → Manage MCP access</strong>. Revocation stops future access. An external
        client or AI provider may keep information it already received under its own terms.
        Downloaded files are unencrypted and remain under your control.
      </p>
      <h2>Package checks</h2>
      <p>
        If you have not chosen security sources, we may prepare a one-time report by comparing
        recorded package versions with downloaded OSV and CISA KEV data. We do this inside Kolek
        without sending workspace data to either source. Automatic checks remain off. You can remove
        the report under <strong>Workspace settings → Security sources</strong>.
      </p>
      <p>
        If you enable OSV in Workspace settings, our server sends package ecosystems, registry names
        and exact versions to <a href="https://osv.dev/">OSV.dev</a> after inventory updates and
        daily. This can include private package names. Exclude those names or scopes before enabling
        checks. Repository details, workspace identifiers and notes stay out of requests. With CISA
        KEV enabled, our server compares findings against a downloaded catalog without sending
        package data to CISA. You can turn either source off. We replace the saved report on refresh
        and remove it when you turn off OSV.
      </p>
      <h2>Feedback and email</h2>
      <p>
        The app and brand guide load a review tool from{" "}
        <a href="https://uier.io/legal/privacy-policy">uier</a>. It receives connection details and
        can check for an existing reviewer session. During a review, it can record page addresses
        and check results. If you send feedback, project reviewers may see your identity, message,
        selected text, device details, page context and attachments. Inspect the automatic
        screenshot and remove it before sending if it shows private information. These legal pages
        do not load the toolbar.
      </p>
      <p>
        Cloudflare Email Routing forwards email to the operator’s Gmail inbox. Your address,
        message, routing information and attachments help us respond and keep a record of the
        outcome. Please keep secrets and private files out of email.
      </p>
      <h2>Why we process personal data</h2>
      <p>
        We use the following legal bases under the{" "}
        <a href="https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng">
          General Data Protection Regulation (GDPR)
        </a>
        .
      </p>
      <ul>
        <li>
          We need account and workspace information to provide the service you request under our
          terms (GDPR Article 6(1)(b)).
        </li>
        <li>
          We rely on legitimate interests in keeping the service available and secure, answering
          enquiries, resolving feedback and defending legal claims (Article 6(1)(f)).
        </li>
        <li>We process requests and make disclosures when required by law (Article 6(1)(c)).</li>
      </ul>
      <p>
        We do not sell personal data, use it for targeted advertising or make automated decisions
        with legal or similarly significant effects. Suggestions are for you to review.
      </p>
      <h2 id="providers">Hosting and international transfers</h2>
      <p>
        Vercel delivers the website and runs the API in Dublin. Microsoft Azure stores account
        records and inventories in Cosmos DB and optional backups in Blob Storage in West Europe.
        The operator and providers may access data as needed for support, security or legal
        obligations.
      </p>
      <p>
        Global delivery, support and email may involve processing outside the European Economic
        Area, including in the United States. Depending on the provider and destination, safeguards
        may include an EU adequacy decision or European Commission standard contractual clauses. See{" "}
        <a href="https://vercel.com/legal/dpa">Vercel’s processing terms</a> or email{" "}
        <Email to="privacy" /> for details and a copy of the applicable safeguards.
      </p>
      <h2>How long we keep data</h2>
      <ul>
        <li>
          Passkey challenges expire after three minutes and sessions after eight hours. Device
          linking requests expire after five minutes. We store hashes of the code and browser secret
          and record which session approved the request. Removing a passkey revokes its access. We
          retain its hashed identifier and verification record to prevent reuse. Tokens created in
          Account expire after 90 days. Local OAuth access expires after one hour. You can revoke
          either earlier. For local authorization, the server stores a one-time code hash with the
          workspace, callback, requested permissions, resource and proof key challenge for up to two
          minutes.
        </li>
        <li>
          Account records and the current inventory have no automatic inactivity expiry. Changes
          replace the previous inventory. We retain records linking a redeemed invitation to a
          prepared workspace to prevent reuse.
        </li>
        <li>
          One optional cloud backup remains until replaced or deleted. Editing your inventory leaves
          this backup unchanged. Azure recovery copies can persist for seven days after replacement
          or deletion.
        </li>
        <li>
          We keep logs as needed to investigate operational and security issues within provider
          retention settings. We keep feedback and correspondence while resolving the issue and
          afterwards only as needed for follow-up, legal obligations or claims.
        </li>
      </ul>
      <h2 id="rights">Your rights and account deletion</h2>
      <p>
        You can edit entries and download the latest inventory with{" "}
        <strong>Account → Back up</strong>. To request access, correction, erasure, restriction or
        portability where applicable, or to close your account and remove its cloud backup, email{" "}
        <Email to="privacy" />. Describe your request. We may ask you to verify control of the
        workspace. Never send a device code, invitation code, passkey, token or full backup.
      </p>
      <p>
        <strong>
          You can object to processing based on legitimate interests for reasons relating to your
          situation.
        </strong>{" "}
        You can also complain to your local data protection authority or the{" "}
        <a href="https://azop.hr/">Croatian Personal Data Protection Agency (AZOP)</a>.
      </p>
    </Document>
  );
}
