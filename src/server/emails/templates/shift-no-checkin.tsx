import { renderEmail } from "../render";
import { EmailPanel, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface ShiftNoCheckinEmailProps {
  className: string;
  shiftDate: string;
  volunteerNames: string;
  volunteerCount: number;
}

export default function ShiftNoCheckinEmail({
  className,
  shiftDate,
  volunteerNames,
  volunteerCount,
}: ShiftNoCheckinEmailProps) {
  return (
    <EmailLayout
      preview={`Missed check-in: ${className} on ${shiftDate}`}
      title="Missed Check-in"
    >
      <EmailText opening>
        {volunteerCount} volunteer{volunteerCount !== 1 ? "s" : ""} did not
        check in for <Strong>{className}</Strong> on{" "}
        <Strong>{shiftDate}</Strong>.
      </EmailText>
      <EmailPanel title="Missing Volunteers" lines={[volunteerNames]} />
    </EmailLayout>
  );
}

export function renderShiftNoCheckin(props: ShiftNoCheckinEmailProps) {
  return renderEmail(<ShiftNoCheckinEmail {...props} />);
}
