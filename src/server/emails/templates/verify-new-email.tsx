import { renderEmail } from "../render";
import {
  EmailActionLink,
  EmailFootnote,
  EmailGreeting,
  EmailText,
} from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface VerifyNewEmailProps {
  url: string;
  userName?: string;
}

export default function VerifyNewEmail({ url, userName }: VerifyNewEmailProps) {
  return (
    <EmailLayout
      preview="Verify your new email address"
      title="Verify Your New Email Address"
    >
      <EmailGreeting name={userName} />
      <EmailText>
        You recently requested to change the email address associated with your
        BC Brain Wellness Program account. Please verify this new email address
        by clicking the button below.
      </EmailText>
      <EmailActionLink url={url}>Verify New Email Address</EmailActionLink>
      <EmailFootnote>
        If you did not request this change, you can safely ignore this email.
      </EmailFootnote>
    </EmailLayout>
  );
}

export function renderVerifyNewEmail(props: VerifyNewEmailProps) {
  return renderEmail(<VerifyNewEmail {...props} />);
}
