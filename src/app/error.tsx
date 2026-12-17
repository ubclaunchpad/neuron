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
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

export default function Error(props: {
  error: Error & { digest?: string };
  reset: () => void; // re-render this segment
}) {
  const router = useRouter();

  useEffect(() => {
    // log or send to Sentry here
    console.error(props.error);
  }, [props.error]);

  return (
    <StatusPage>
      <StatusPageMedia variant="icon" tone="destructive">
        <AlertTriangle aria-hidden="true" />
      </StatusPageMedia>

      <StatusPageHeader>
        <StatusPageTitle tone="default">Something went wrong</StatusPageTitle>
        <StatusPageDescription>
          An unexpected error occurred while loading this page. Try again, or
          refresh the page if the problem persists.
        </StatusPageDescription>
      </StatusPageHeader>

      <StatusPageActions>
        <Button
          onClick={() => {
            startTransition(() => {
              router.refresh();
              props.reset();
            });
          }}
        >
          <RotateCcw />
          <span>Try again</span>
        </Button>
      </StatusPageActions>
    </StatusPage>
  );
}
