import { renderEmail } from "../render";
import { EmailButton, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface VolunteerApprovedEmailProps {
  volunteerName: string;
}

export default function VolunteerApprovedEmail({
  volunteerName,
}: VolunteerApprovedEmailProps) {
  return (
    <EmailLayout
      preview="Your volunteer account has been approved"
      title="Welcome to BC BWP"
    >
      <EmailText opening>
        Hi <Strong>{volunteerName}</Strong>, your volunteer account has been
        approved! You can now log in and start signing up for shifts.
      </EmailText>
      <EmailButton href="/schedule">View Schedule</EmailButton>
    </EmailLayout>
  );
}

export function renderVolunteerApproved(props: VolunteerApprovedEmailProps) {
  return renderEmail(<VolunteerApprovedEmail {...props} />);
}
