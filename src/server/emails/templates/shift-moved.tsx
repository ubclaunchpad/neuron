import { Button, Heading, Section, Text } from "@react-email/components";
import { baseUrl, EmailLayout } from "./components/email-layout";
import { renderEmail } from "../render";

interface ShiftMovedEmailProps {
  className: string;
  shiftDate: string;
  shiftTime: string;
  /** The zone of both times, e.g. "Vancouver time". */
  timeZoneLabel: string;
  previousTime: string;
  shiftId: string;
}

export function ShiftMovedEmail({
  className,
  shiftDate,
  shiftTime,
  timeZoneLabel,
  previousTime,
  shiftId,
}: ShiftMovedEmailProps) {
  return (
    <EmailLayout preview={`New time for ${className} on ${shiftDate}`}>
      <Heading
        as="h2"
        className="m-0 mb-2 font-display text-xl font-semibold text-foreground"
      >
        Shift Time Changed
      </Heading>
      <Text className="mt-0 text-base leading-relaxed text-muted-foreground">
        The shift you&apos;re covering for{" "}
        <strong className="text-foreground">{className}</strong> on{" "}
        <strong className="text-foreground">{shiftDate}</strong> has a new time.
      </Text>
      <Section className="my-4 rounded-lg bg-muted p-4">
        <Text className="m-0 text-sm font-medium text-foreground">
          {shiftTime}{" "}
          <span className="whitespace-nowrap">({timeZoneLabel})</span>
        </Text>
        <Text className="m-0 mt-1 text-sm text-muted-foreground">
          Previously {previousTime}
        </Text>
      </Section>
      <Text className="text-base leading-relaxed text-muted-foreground">
        You&apos;re still covering this shift. If you can&apos;t make the new
        time, let your program coordinator know.
      </Text>
      <Section className="my-4 text-center">
        <Button
          href={new URL(`/schedule?shiftId=${shiftId}`, baseUrl).toString()}
          className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-white"
        >
          View Shift
        </Button>
      </Section>
    </EmailLayout>
  );
}

export default ShiftMovedEmail;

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
