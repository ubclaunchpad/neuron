import { renderEmail } from "../render";
import {
  EmailActionLink,
  EmailFootnote,
  EmailGreeting,
  EmailText,
} from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface ForgotPasswordEmailProps {
  url: string;
  userName?: string;
}

export default function ForgotPasswordEmail({
  url,
  userName,
}: ForgotPasswordEmailProps) {
  return (
    <EmailLayout preview="Reset your password" title="Reset Your Password">
      <EmailGreeting name={userName} />
      <EmailText>
        We received a request to reset the password for your account. Use the
        button below to set a new password. This link is only valid for a
        limited time.
      </EmailText>
      <EmailActionLink url={url}>Reset Password</EmailActionLink>
      <EmailFootnote>
        If you did not request a password reset, you can disregard this email.
      </EmailFootnote>
    </EmailLayout>
  );
}

export function renderForgotPassword(props: ForgotPasswordEmailProps) {
  return renderEmail(<ForgotPasswordEmail {...props} />);
}
