import { renderEmail } from "../render";
import { EmailActionLink, EmailText, Strong } from "./components/email-content";
import { EmailLayout } from "./components/email-layout";

interface InvitationEmailProps {
  inviteUrl: string;
  inviterName: string;
  inviterEmail: string;
}

export default function InvitationEmail({
  inviteUrl,
  inviterName,
  inviterEmail,
}: InvitationEmailProps) {
  return (
    <EmailLayout
      preview={`${inviterName} invited you to BC BWP`}
      title="You're Invited!"
    >
      <EmailText opening>
        <Strong>{inviterName}</Strong> ({inviterEmail}) has invited you to join
        BC BWP. Click the button below to create your account and get started.
      </EmailText>
      <EmailActionLink url={inviteUrl}>Accept Invitation</EmailActionLink>
    </EmailLayout>
  );
}

export function renderInvitation(props: InvitationEmailProps) {
  return renderEmail(<InvitationEmail {...props} />);
}
