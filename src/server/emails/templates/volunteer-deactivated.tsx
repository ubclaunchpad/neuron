import { renderEmail } from "../render";
import { EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface VolunteerDeactivatedEmailProps {
  volunteerName: string;
}

export default function VolunteerDeactivatedEmail({
  volunteerName,
}: VolunteerDeactivatedEmailProps) {
  return (
    <EmailLayout
      preview="Your Neuron account has been deactivated"
      title="Your Account Has Been Deactivated"
    >
      <EmailText opening>
        Hi <Strong>{volunteerName}</Strong>, your Neuron account has been
        deactivated. If you have any questions, please reach out to an
        administrator.
      </EmailText>
    </EmailLayout>
  );
}

export function renderVolunteerDeactivated(
  props: VolunteerDeactivatedEmailProps,
) {
  return renderEmail(<VolunteerDeactivatedEmail {...props} />);
}
