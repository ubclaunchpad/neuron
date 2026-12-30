import { renderEmail } from "../render";
import { EmailPanel, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface ShiftCancelledEmailProps {
  className: string;
  shiftDate: string;
  cancelReason: string;
  cancelledByName: string;
}

export default function ShiftCancelledEmail({
  className,
  shiftDate,
  cancelReason,
  cancelledByName,
}: ShiftCancelledEmailProps) {
  return (
    <EmailLayout
      preview={`Shift cancelled: ${className} on ${shiftDate}`}
      title="Shift Cancelled"
    >
      <EmailText opening>
        A shift for <Strong>{className}</Strong> on <Strong>{shiftDate}</Strong>{" "}
        has been cancelled by {cancelledByName}.
      </EmailText>
      {cancelReason.trim() && (
        <EmailPanel title="Reason" lines={[cancelReason]} />
      )}
    </EmailLayout>
  );
}

export function renderShiftCancelled(props: ShiftCancelledEmailProps) {
  return renderEmail(<ShiftCancelledEmail {...props} />);
}

ShiftCancelledEmail.PreviewProps = {
  className: "Balance and Strength",
  shiftDate: "October 4, 2027 at 10:00 a.m. (Vancouver time)",
  cancelReason: "The studio is closed for maintenance.",
  cancelledByName: "Alex Chen",
} satisfies ShiftCancelledEmailProps;
