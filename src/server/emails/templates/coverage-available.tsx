import { renderEmail } from "../render";
import { EmailButton, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface CoverageAvailableEmailProps {
  className: string;
  shiftDate: string;
  coverageRequestId: string;
}

export default function CoverageAvailableEmail({
  className,
  shiftDate,
  coverageRequestId,
}: CoverageAvailableEmailProps) {
  return (
    <EmailLayout
      preview={`Coverage opportunity: ${className} on ${shiftDate}`}
      title="Coverage Opportunity"
    >
      <EmailText opening>
        A shift for <Strong>{className}</Strong> on <Strong>{shiftDate}</Strong>{" "}
        needs coverage.
      </EmailText>
      <EmailButton href={`/coverage?requestId=${coverageRequestId}`}>
        View Coverage Request
      </EmailButton>
    </EmailLayout>
  );
}

export function renderCoverageAvailable(props: CoverageAvailableEmailProps) {
  return renderEmail(<CoverageAvailableEmail {...props} />);
}
