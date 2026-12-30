import { renderEmail } from "../render";
import {
  EmailButton,
  EmailGreeting,
  EmailPanel,
  EmailText,
  Strong,
} from "./components/email-content";
import { baseUrl, EmailLayout } from "./components/email-layout";

interface ScheduleAssignmentEmailProps {
  volunteerName: string;
  className: string;
  scheduleDescription: string[];
  scheduleUrl: string;
  changedFrom?: string;
  change: "added" | "removed" | "changed";
}

export default function ScheduleAssignmentEmail({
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
      title={
        changed
          ? "Schedule Changed"
          : isAdded
            ? "New Schedule Assignment"
            : "Schedule Assignment Removed"
      }
    >
      <EmailGreeting name={volunteerName} />
      <EmailText>
        {changed
          ? "Your schedule has changed for"
          : `You have been ${isAdded ? "added to" : "removed from"} the following volunteer schedule for`}{" "}
        <Strong>{className}</Strong>
        {changedFrom && ` from ${changedFrom}`}.
      </EmailText>
      <EmailPanel
        title={isAdded || changed ? "Your schedule" : "Removed schedule"}
        lines={scheduleDescription}
      />
      <EmailButton href={scheduleUrl}>View Schedule</EmailButton>
    </EmailLayout>
  );
}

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
