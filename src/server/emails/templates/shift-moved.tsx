import { renderEmail } from "../render";
import {
  EmailButton,
  EmailPanel,
  EmailText,
  Strong,
} from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface ShiftMovedEmailProps {
  className: string;
  shiftDate: string;
  shiftTime: string;
  /** The zone of both times, e.g. "Vancouver time". */
  timeZoneLabel: string;
  previousTime: string;
  shiftId: string;
}

export default function ShiftMovedEmail({
  className,
  shiftDate,
  shiftTime,
  timeZoneLabel,
  previousTime,
  shiftId,
}: ShiftMovedEmailProps) {
  return (
    <EmailLayout
      preview={`New time for ${className} on ${shiftDate}`}
      title="Shift Time Changed"
    >
      <EmailText opening>
        Your shift for <Strong>{className}</Strong> on{" "}
        <Strong>{shiftDate}</Strong> has a new time.
      </EmailText>
      <EmailPanel
        title={
          <>
            {shiftTime}{" "}
            <span className="whitespace-nowrap">({timeZoneLabel})</span>
          </>
        }
        lines={[`Previously ${previousTime}`]}
      />
      <EmailText>
        If you can&apos;t make the new time, let your program coordinator know.
      </EmailText>
      <EmailButton href={`/schedule?shiftId=${shiftId}`}>
        View Shift
      </EmailButton>
    </EmailLayout>
  );
}

export function renderShiftMoved(props: ShiftMovedEmailProps) {
  return renderEmail(<ShiftMovedEmail {...props} />);
}

ShiftMovedEmail.PreviewProps = {
  className: "Balance and Strength",
  shiftDate: "October 4, 2027",
  shiftTime: "10:15 a.m. – 11:15 a.m.",
  timeZoneLabel: "Vancouver time",
  previousTime: "10:00 a.m. – 11:00 a.m.",
  shiftId: "00000000-0000-0000-0000-000000000000",
} satisfies ShiftMovedEmailProps;
