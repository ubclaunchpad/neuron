import { renderEmail } from "../render";
import {
  EmailButton,
  EmailPanel,
  EmailText,
  Strong,
} from "./components/email-content";
import { baseUrl, EmailLayout } from "./components/email-layout";

interface ScheduleChangedEmailProps {
  className: string;
  /** Which of the class's schedules, e.g. "Mondays weekly, 8–9AM Vancouver time". */
  schedule?: string;
  /** In date order. */
  cancelledShifts: { date: string; time: string }[];
  /** The zone of the cancelled shifts, e.g. "Vancouver time". */
  timeZoneLabel: string;
  cancelReason: string;
  scheduleUrl: string;
}

export default function ScheduleChangedEmail({
  className,
  schedule,
  cancelledShifts,
  timeZoneLabel,
  cancelReason,
  scheduleUrl,
}: ScheduleChangedEmailProps) {
  return (
    <EmailLayout
      preview={`The remaining shifts for ${className} are cancelled`}
      title="Remaining Shifts Cancelled"
    >
      <EmailText opening>
        The remaining shifts for <Strong>{className}</Strong>
        {schedule && ` (${schedule})`} are cancelled, starting{" "}
        <strong className="whitespace-nowrap text-foreground">
          {cancelledShifts[0]?.date}
        </strong>
        .
      </EmailText>
      <EmailPanel
        title={
          <>
            {cancelledShifts.length === 1
              ? "Cancelled shift"
              : "Cancelled shifts"}{" "}
            <span className="whitespace-nowrap">({timeZoneLabel})</span>
          </>
        }
        lines={cancelledShifts.map(({ date, time }) => `${date} at ${time}`)}
      />
      {cancelReason.trim() && (
        <EmailPanel title="Reason" lines={[cancelReason]} />
      )}
      <EmailButton href={scheduleUrl}>View Schedule</EmailButton>
    </EmailLayout>
  );
}

export function renderScheduleChanged(props: ScheduleChangedEmailProps) {
  return renderEmail(<ScheduleChangedEmail {...props} />);
}

ScheduleChangedEmail.PreviewProps = {
  className: "Balance and Strength",
  schedule: "Mondays weekly, 10–11AM Vancouver time",
  cancelledShifts: [
    { date: "Oct 4, 2027", time: "10:00 a.m." },
    { date: "Oct 11, 2027", time: "10:00 a.m." },
    { date: "Oct 18, 2027", time: "10:00 a.m." },
    { date: "Oct 25, 2027", time: "10:00 a.m." },
  ],
  timeZoneLabel: "Vancouver time",
  cancelReason: "The studio is closed for maintenance.",
  scheduleUrl: new URL("/schedule", baseUrl).toString(),
} satisfies ScheduleChangedEmailProps;
