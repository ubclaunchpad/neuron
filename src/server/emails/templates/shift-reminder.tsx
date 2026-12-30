import { renderEmail } from "../render";
import { EmailButton, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface ShiftReminderEmailProps {
  className: string;
  shiftDate: string;
  shiftId: string;
}

export default function ShiftReminderEmail({
  className,
  shiftDate,
  shiftId,
}: ShiftReminderEmailProps) {
  return (
    <EmailLayout
      preview={`Shift reminder: ${className} on ${shiftDate}`}
      title="Shift Reminder"
    >
      <EmailText opening>
        Your shift for <Strong>{className}</Strong> is on{" "}
        <Strong>{shiftDate}</Strong>.
      </EmailText>
      <EmailButton href={`/schedule?shiftId=${shiftId}`}>
        View Shift
      </EmailButton>
    </EmailLayout>
  );
}

export function renderShiftReminder(props: ShiftReminderEmailProps) {
  return renderEmail(<ShiftReminderEmail {...props} />);
}
