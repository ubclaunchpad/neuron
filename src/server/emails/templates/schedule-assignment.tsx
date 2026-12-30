import { Button, Heading, Section, Text } from "@react-email/components";

import { renderEmail } from "../render";
import { baseUrl, EmailLayout } from "./components/email-layout";

interface ScheduleAssignmentEmailProps {
  volunteerName: string;
  className: string;
  scheduleDescription: string[];
  scheduleUrl: string;
  changedFrom?: string;
  change: "added" | "removed" | "changed";
}

export function ScheduleAssignmentEmail({
  volunteerName,
  className,
  scheduleDescription,
  scheduleUrl,
  change,
  changedFrom,
}: ScheduleAssignmentEmailProps) {
  const isAdded = change === "added";
  const changed = change === "changed";

  return (
    <EmailLayout
      preview={
        changed
          ? `Your schedule for ${className} has changed`
          : isAdded
            ? `You have been added to a volunteer schedule for ${className}`
            : `You have been removed from a volunteer schedule for ${className}`
      }
    >
      <Heading
        as="h2"
        className="m-0 mb-2 font-display text-xl font-semibold text-foreground"
      >
        {changed
          ? "Schedule Changed"
          : isAdded
            ? "New Schedule Assignment"
            : "Schedule Assignment Removed"}
      </Heading>
      <Text className="mt-0 text-base leading-relaxed text-muted-foreground">
        Hi {volunteerName},
      </Text>
      <Text className="text-base leading-relaxed text-muted-foreground">
        {changed
          ? "Your schedule has changed for"
          : `You have been ${isAdded ? "added to" : "removed from"} the following volunteer schedule for`}{" "}
        <strong className="text-foreground">{className}</strong>
        {changedFrom && ` from ${changedFrom}`}.
      </Text>
      <Section className="my-4 rounded-lg bg-muted p-4">
        <Text className="m-0 text-sm font-medium text-foreground">
          {isAdded || changed ? "Your schedule" : "Removed schedule"}
        </Text>
        {scheduleDescription.map((line) => (
          <Text key={line} className="m-0 mt-1 text-sm text-muted-foreground">
            {line}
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

export default ScheduleAssignmentEmail;

export function renderScheduleAssignment(props: ScheduleAssignmentEmailProps) {
  return renderEmail(<ScheduleAssignmentEmail {...props} />);
}

ScheduleAssignmentEmail.PreviewProps = {
  volunteerName: "Sam",
  className: "Balance and Strength",
  scheduleDescription: [
    "Weekly on Mondays, 11AM–12PM Vancouver time (October 4 – 25, 2027)",
  ],
  scheduleUrl: new URL("/schedule", baseUrl).toString(),
  change: "changed",
  changedFrom: "October 4, 2027",
} satisfies ScheduleAssignmentEmailProps;
