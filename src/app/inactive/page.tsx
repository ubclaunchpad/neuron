"use client";

import { Button } from "@/components/ui/button";
import {
  StatusPage,
  StatusPageActions,
  StatusPageDescription,
  StatusPageHeader,
  StatusPageMedia,
  StatusPageTitle,
} from "@/components/ui/status-page";
import { authClient } from "@/lib/auth/client";
import InactiveGraphic from "@public/assets/graphics/inactive-graphic.svg";
import { LogOut } from "lucide-react";

export default function InactivePage() {
  return (
    <StatusPage>
      <StatusPageMedia>
        <InactiveGraphic aria-hidden="true" />
      </StatusPageMedia>

      <StatusPageHeader>
        <StatusPageTitle>Your account has been deactivated</StatusPageTitle>

        <StatusPageDescription>
          This may be because you are not an active volunteer for this term or
          for other administrative reasons.
          <br />
          Please reach out to{" "}
          <Button variant="link" render={<a href="mailto:bwp@gmail.com" />}>
            <strong>bwp@gmail.com</strong>
          </Button>{" "}
          to reactivate your account.
        </StatusPageDescription>
      </StatusPageHeader>

      <StatusPageActions>
        <Button onClick={() => authClient.signOut()}>
          <LogOut />
          <span>Log Out</span>
        </Button>
      </StatusPageActions>
    </StatusPage>
  );
}
