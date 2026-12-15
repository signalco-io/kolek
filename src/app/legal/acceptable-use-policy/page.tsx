import { policies } from "../../../lib/site";
import { Document, Email, policyMetadata } from "../document";

export const metadata = policyMetadata("use");

export default function AcceptableUse() {
  return (
    <Document page="use">
      <p>
        This policy is part of the <a href={policies.terms.path}>terms of service</a>. It applies to
        the hosted workspace, API, connected agents and feedback tools.
      </p>
      <h2>Keep the inventory safe to share</h2>
      <ul>
        <li>
          Record only projects you have permission to document. Respect copyright, confidentiality
          and the privacy of people named in notes, screenshots or scan evidence.
        </li>
        <li>
          Describe how to request access. Keep passwords, private keys, signed URLs, invitation
          codes and tokens out of entries, prompts, feedback and attachments. Automatic checks catch
          only some credentials.
        </li>
        <li>
          Leave out special categories of personal data, criminal records and unrelated personal
          details. Review exports before sharing them with people or tools.
        </li>
      </ul>
      <h2>Stay within authorised access</h2>
      <ul>
        <li>
          Use your own account. Do not impersonate others, bypass permissions, interfere with
          availability or access someone else’s workspace without authority.
        </li>
        <li>
          Give agents the least access they need. Check the scope of each scan and revoke unused
          tokens. Do not use automation to evade service limits or overload the API.
        </li>
        <li>
          Do not use the service for unlawful material, harassment, spam, malicious links or
          deceptive instructions intended to compromise people or their tools.
        </li>
      </ul>
      <h2>Report misuse</h2>
      <p>
        Send a brief description to <Email to="contact" />. Report exposed credentials or unexpected
        access privately to <Email to="security" /> and revoke affected credentials at their source.
        Never include a live secret in a report.
      </p>
      <p>
        We may restrict access or remove material to protect users and comply with the law. Contact
        us to request a review if you believe a restriction was mistaken.
      </p>
    </Document>
  );
}
