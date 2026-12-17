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
import UnverifiedGraphic from "@public/assets/graphics/unverified-graphic.svg";
import { LogOut } from "lucide-react";

export default function UnverifiedPage() {
  return (
    <StatusPage>
      <StatusPageMedia>
        <UnverifiedGraphic aria-hidden="true" />
      </StatusPageMedia>

      <StatusPageHeader>
        <StatusPageTitle>
          Your account is waiting for admin verification
        </StatusPageTitle>

        <StatusPageDescription>
          We’ll email you once your account is approved.
          <br />
          Please reach out to{" "}
          <Button variant="link" render={<a href="mailto:bwp@gmail.com" />}>
            <strong>bwp@gmail.com</strong>
          </Button>{" "}
          if you have any questions.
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
