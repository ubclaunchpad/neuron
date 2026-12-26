import { AccountStatusPage } from "@/components/account-status-page";

export default function InactivePage() {
  return (
    <AccountStatusPage
      title="Your account has been deactivated"
      reason="This may be because you are not an active volunteer for this term or for other administrative reasons."
      contactReason="to reactivate your account."
    />
  );
}
