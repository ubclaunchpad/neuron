import { Button, Heading, Section, Text } from "@react-email/components";

import { renderEmail } from "../render";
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

export function ScheduleChangedEmail({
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
    >
      <Heading
        as="h2"
        className="m-0 mb-2 font-display text-xl font-semibold text-foreground"
      >
        Remaining Shifts Cancelled
      </Heading>
      <Text className="mt-0 text-base leading-relaxed text-muted-foreground">
        The remaining shifts for{" "}
        <strong className="text-foreground">{className}</strong>
        {schedule && ` (${schedule})`} are cancelled, starting{" "}
        <strong className="whitespace-nowrap text-foreground">
          {cancelledShifts[0]?.date}
        </strong>
        .
      </Text>
      <Section className="my-4 rounded-lg bg-muted p-4">
        <Text className="m-0 text-sm font-medium text-foreground">
          {cancelledShifts.length === 1
            ? "Cancelled shift"
            : "Cancelled shifts"}{" "}
          <span className="whitespace-nowrap">({timeZoneLabel})</span>
        </Text>
        {cancelledShifts.map(({ date, time }) => (
          <Text
            key={`${date} ${time}`}
            className="m-0 mt-1 text-sm text-muted-foreground"
          >
            {date} at {time}
          </Text>
        ))}
      </Section>
      {cancelReason.trim() && (
        <Section className="my-4 rounded-lg bg-muted p-4">
          <Text className="m-0 text-sm font-medium text-foreground">
            Reason
          </Text>
          <Text className="m-0 mt-1 text-sm text-muted-foreground">
            {cancelReason}
          </Text>
        </Section>
      )}
      <Section className="my-4 text-center">
        <Button
          href={scheduleUrl}
          className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-white"
        >
          View Schedule
        </Button>
      </Section>
    </EmailLayout>
  );
}

export default ScheduleChangedEmail;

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
