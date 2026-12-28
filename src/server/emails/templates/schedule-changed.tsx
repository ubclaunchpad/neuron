import { Button, Heading, Section, Text } from "@react-email/components";

import { renderEmail } from "../render";
import { baseUrl, EmailLayout } from "./components/email-layout";

interface ScheduleChangedEmailProps {
  className: string;
  effectiveDate: string;
  /** The zone of the effective date, if it isn't the cancelled shifts' zone. */
  effectiveTimeZone?: string;
  cancelledShifts: string[];
  /** The zone of the cancelled shifts, e.g. "Vancouver time". */
  timeZoneLabel: string;
  scheduleUrl: string;
}

export function ScheduleChangedEmail({
  className,
  effectiveDate,
  effectiveTimeZone,
  cancelledShifts,
  timeZoneLabel,
  scheduleUrl,
}: ScheduleChangedEmailProps) {
  return (
    <EmailLayout
      preview={`The schedule for ${className} changes on ${effectiveDate}`}
    >
      <Heading
        as="h2"
        className="m-0 mb-2 font-display text-xl font-semibold text-foreground"
      >
        Schedule Changed
      </Heading>
      <Text className="mt-0 text-base leading-relaxed text-muted-foreground">
        The schedule for{" "}
        <strong className="text-foreground">{className}</strong> changes on{" "}
        <strong className="whitespace-nowrap text-foreground">
          {effectiveDate}
        </strong>
        {effectiveTimeZone && ` (${effectiveTimeZone})`}. See the schedule for
        new dates and times.
      </Text>
      <Section className="my-4 rounded-lg bg-muted p-4">
        <Text className="m-0 text-sm font-medium text-foreground">
          {cancelledShifts.length === 1
            ? "Cancelled shift"
            : "Cancelled shifts"}{" "}
          <span className="whitespace-nowrap">({timeZoneLabel})</span>
        </Text>
        {cancelledShifts.map((shift) => (
          <Text key={shift} className="m-0 mt-1 text-sm text-muted-foreground">
            {shift}
          </Text>
        ))}
      </Section>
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
  effectiveDate: "October 1, 2027",
  cancelledShifts: [
    "Oct 4, 2027 at 10:00 a.m.",
    "Oct 11, 2027 at 10:00 a.m.",
    "Oct 18, 2027 at 10:00 a.m.",
    "Oct 25, 2027 at 10:00 a.m.",
  ],
  timeZoneLabel: "Vancouver time",
  scheduleUrl: new URL("/schedule", baseUrl).toString(),
} satisfies ScheduleChangedEmailProps;
