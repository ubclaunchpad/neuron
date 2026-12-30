import { renderEmail } from "../render";
import { EmailPanel, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface CoverageRequestedEmailProps {
  className: string;
  shiftDate: string;
  requestingVolunteerName: string;
  reason: string;
}

export default function CoverageRequestedEmail({
  className,
  shiftDate,
  requestingVolunteerName,
  reason,
}: CoverageRequestedEmailProps) {
  return (
    <EmailLayout
      preview={`Coverage needed: ${className} on ${shiftDate}`}
      title="Coverage Needed"
    >
      <EmailText opening>
        <Strong>{requestingVolunteerName}</Strong> is requesting coverage for{" "}
        <Strong>{className}</Strong> on <Strong>{shiftDate}</Strong>.
      </EmailText>
      <EmailPanel title="Reason" lines={[reason]} />
    </EmailLayout>
  );
}

export function renderCoverageRequested(props: CoverageRequestedEmailProps) {
  return renderEmail(<CoverageRequestedEmail {...props} />);
}
