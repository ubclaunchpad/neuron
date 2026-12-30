import { AccountStatusPage } from "@/components/account-status-page";

export default function RejectedPage() {
  return (
    <AccountStatusPage
      title="Your account request was not approved"
      reason="Your volunteer verification request has been declined."
      contactReason="if you believe this is a mistake or have any questions."
    />
  );
}
