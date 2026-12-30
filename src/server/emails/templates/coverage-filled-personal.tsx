import { renderEmail } from "../render";
import { EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface CoverageFilledPersonalEmailProps {
  className: string;
  shiftDate: string;
  coveredByVolunteerName: string;
}

export default function CoverageFilledPersonalEmail({
  className,
  shiftDate,
  coveredByVolunteerName,
}: CoverageFilledPersonalEmailProps) {
  return (
    <EmailLayout
      preview={`Your coverage request was filled: ${className} on ${shiftDate}`}
      title="Your Coverage Request Was Filled"
    >
      <EmailText opening>
        Good news! <Strong>{coveredByVolunteerName}</Strong> has picked up your
        shift for <Strong>{className}</Strong> on <Strong>{shiftDate}</Strong>.
        You no longer need to attend this shift.
      </EmailText>
    </EmailLayout>
  );
}

export function renderCoverageFilledPersonal(
  props: CoverageFilledPersonalEmailProps,
) {
  return renderEmail(<CoverageFilledPersonalEmail {...props} />);
}
