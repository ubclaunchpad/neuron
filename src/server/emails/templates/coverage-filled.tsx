import { renderEmail } from "../render";
import { EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface CoverageFilledEmailProps {
  className: string;
  shiftDate: string;
  coveredByVolunteerName: string;
  requestingVolunteerName: string;
}

export default function CoverageFilledEmail({
  className,
  shiftDate,
  coveredByVolunteerName,
  requestingVolunteerName,
}: CoverageFilledEmailProps) {
  return (
    <EmailLayout
      preview={`Coverage filled: ${className} on ${shiftDate}`}
      title="Coverage Filled"
    >
      <EmailText opening>
        <Strong>{coveredByVolunteerName}</Strong> has picked up the shift for{" "}
        <Strong>{className}</Strong> on <Strong>{shiftDate}</Strong> (originally
        requested by <Strong>{requestingVolunteerName}</Strong>).
      </EmailText>
    </EmailLayout>
  );
}

export function renderCoverageFilled(props: CoverageFilledEmailProps) {
  return renderEmail(<CoverageFilledEmail {...props} />);
}
