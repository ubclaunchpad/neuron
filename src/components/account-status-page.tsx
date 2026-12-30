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

/** Tells someone who can't use the app why, and who to contact about it. */
export function AccountStatusPage({
  title,
  reason,
  contactReason,
}: {
  title: string;
  reason: string;
  /** Finishes the sentence "Please reach out to <email> …". */
  contactReason: string;
}) {
  return (
    <StatusPage>
      <StatusPageMedia>
        <InactiveGraphic aria-hidden="true" />
      </StatusPageMedia>

      <StatusPageHeader>
        <StatusPageTitle>{title}</StatusPageTitle>

        <StatusPageDescription>
          {reason}
          <br />
          Please reach out to{" "}
          <Button variant="link" render={<a href="mailto:bwp@gmail.com" />}>
            <strong>bwp@gmail.com</strong>
          </Button>{" "}
          {contactReason}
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
