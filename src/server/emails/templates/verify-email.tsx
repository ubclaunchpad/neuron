import { renderEmail } from "../render";
import {
  EmailActionLink,
  EmailFootnote,
  EmailGreeting,
  EmailText,
} from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface VerifyEmailProps {
  url: string;
  userName?: string;
}

export default function VerifyEmail({ url, userName }: VerifyEmailProps) {
  return (
    <EmailLayout preview="Verify your email address" title="Verify Your Email">
      <EmailGreeting name={userName} />
      <EmailText>
        Welcome to the BC Brain Wellness Program! To get started, please confirm
        your email address by clicking the button below.
      </EmailText>
      <EmailActionLink url={url}>Verify Email Address</EmailActionLink>
      <EmailFootnote>
        If you did not create an account, you can safely ignore this email.
      </EmailFootnote>
    </EmailLayout>
  );
}

export function renderVerifyEmail(props: VerifyEmailProps) {
  return renderEmail(<VerifyEmail {...props} />);
}
