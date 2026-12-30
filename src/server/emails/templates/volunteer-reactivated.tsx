import { renderEmail } from "../render";
import { EmailButton, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface VolunteerReactivatedEmailProps {
  volunteerName: string;
}

export default function VolunteerReactivatedEmail({
  volunteerName,
}: VolunteerReactivatedEmailProps) {
  return (
    <EmailLayout
      preview="Your Neuron account has been reactivated"
      title="Your Account Has Been Reactivated"
    >
      <EmailText opening>
        Hi <Strong>{volunteerName}</Strong>, your Neuron account has been
        reactivated. You can log in again.
      </EmailText>
      <EmailButton href="/schedule">View Schedule</EmailButton>
    </EmailLayout>
  );
}

export function renderVolunteerReactivated(
  props: VolunteerReactivatedEmailProps,
) {
  return renderEmail(<VolunteerReactivatedEmail {...props} />);
}
