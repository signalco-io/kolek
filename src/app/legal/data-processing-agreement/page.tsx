import { policies } from "../../../lib/site";
import { Document, Email, policyMetadata } from "../document";

export const metadata = policyMetadata("processing");

export default function Processing() {
  return (
    <Document page="processing">
      <p>
        This agreement covers personal data in a hosted inventory that Aleksandar Toplek (the
        processor) handles on behalf of a customer. Before uploading such data, an authorised
        representative should email <Email to="privacy" /> with the customer name, workspace
        reference, contact and agreement date. The agreement takes effect when both parties confirm
        it in writing. Keep a copy with the confirmation.
      </p>
      <p>
        The customer is the controller or acts under a controller’s authority to appoint a further
        processor. This agreement prevails over conflicting{" "}
        <a href={policies.terms.path}>service terms</a> for this processing. The{" "}
        <a href={policies.privacy.path}>privacy policy</a> covers the operator’s own processing of
        account, security and support data.
      </p>
      <h2>Scope and instructions</h2>
      <p>
        For the duration of the service, the processor stores, organises, retrieves, displays, backs
        up, exports and deletes inventory data to run the customer’s workspace. Notes, screenshots,
        project links and repository records may contain names, work contact details, identifiers
        and contributions of employees, contractors and project contacts. Special categories and
        criminal offence data are excluded.
      </p>
      <p>
        The customer determines the purpose, provides required notices, establishes a lawful basis
        and controls agent access. The processor acts only on documented instructions, including for
        international transfers. This agreement, authorised workspace actions and written requests
        document those instructions. If EU or Member State law requires other processing, the
        processor will inform the customer beforehand unless prohibited on important public interest
        grounds. The processor will immediately flag instructions it considers unlawful.
      </p>
      <h2>Security and assistance</h2>
      <p>
        The processor limits access to authorised people under a duty of confidentiality and
        maintains safeguards appropriate to the risk under GDPR Article 32. These include HTTPS,
        passkey verification, expiring sessions, revocable agent credentials, workspace access
        checks, private storage and limited recovery periods.
      </p>
      <p>
        The processor will forward rights requests to the customer, provide appropriate technical
        and organisational assistance in answering them and notify the customer without undue delay
        of a personal data breach. Taking account of the nature of the processing and available
        information, the processor will assist with security, breach notifications, impact
        assessments and prior consultation under Articles 32–36.
      </p>
      <h2>Providers and transfers</h2>
      <p>
        The customer authorises Vercel for web and API hosting and Microsoft Azure for storage and
        recovery. The processor will impose equivalent data protection obligations by written
        agreement and remains responsible for each subprocessor’s performance. Transfers outside the
        EEA must comply with GDPR Chapter V. See the{" "}
        <a href={`${policies.privacy.path}#providers`}>provider and location details</a>.
      </p>
      <p>
        Before adding or replacing a subprocessor, the processor will email the customer’s agreed
        contact with the proposed change and allow time to object on data protection grounds. If no
        alternative can be agreed, the customer may end the affected service and request return or
        deletion before the change.
      </p>
      <h2>Verification and end of service</h2>
      <p>
        The processor will provide information needed to demonstrate compliance and allow and assist
        audits, including inspections, by the customer or its mandated auditor. Contact{" "}
        <Email to="privacy" /> to arrange a review or data return.
      </p>
      <p>
        At the end of the service the processor will, at the customer’s choice, return or delete the
        data and delete remaining copies unless EU or Member State law requires retention. Recovery
        copies remain protected until they expire within seven days.
      </p>
    </Document>
  );
}
