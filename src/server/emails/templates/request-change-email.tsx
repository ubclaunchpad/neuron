import { renderEmail } from "../render";
import {
  EmailActionLink,
  EmailFootnote,
  EmailGreeting,
  EmailText,
} from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface RequestChangeEmailProps {
  url: string;
  userName?: string;
  newEmail: string;
}

export default function RequestChangeEmail({
  url,
  userName,
  newEmail,
}: RequestChangeEmailProps) {
  return (
    <EmailLayout
      preview="Update your email address"
      title="Update Your Email Address"
    >
      <EmailGreeting name={userName} />
      <EmailText>
        We received a request to update the email address for your account to{" "}
        {newEmail}. Use the button below to confirm the change. This link is
        only valid for a limited time.
      </EmailText>
      <EmailText>
        After you click this confirmation link, we will send a verification
        email to {newEmail}. You must verify that inbox before the change is
        completed.
      </EmailText>
      <EmailActionLink url={url}>Confirm Change</EmailActionLink>
      <EmailFootnote>
        If you did not request a change, you can disregard this email.
      </EmailFootnote>
    </EmailLayout>
  );
}

export function renderRequestChangeEmail(props: RequestChangeEmailProps) {
  return renderEmail(<RequestChangeEmail {...props} />);
}
