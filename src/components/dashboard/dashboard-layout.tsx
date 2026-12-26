"use client";

import type * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DisplayTimeZoneNote } from "@/components/display-time-zone-note";
import {
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export function DashboardLayout({
  aside,
  asideAriaLabel,
  asideOpen,
  onAsideOpenChange,
  children,
}: {
  aside?: React.ReactNode;
  asideAriaLabel?: string;
  asideOpen?: boolean;
  onAsideOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}) {
  const hasAside = asideOpen !== undefined || aside !== undefined;

  return (
    <PageLayout open={asideOpen} onOpenChange={onAsideOpenChange}>
      <PageLayoutHeader>
        <PageLayoutHeaderContent>
          <PageLayoutHeaderTitle>Home</PageLayoutHeaderTitle>
          <DisplayTimeZoneNote />
        </PageLayoutHeaderContent>
      </PageLayoutHeader>

      <PageLayoutContent>
        <div className="@container/dashboard px-(--page-gutter) py-9">
          {/* On wide screens a dashboard with a grid fills the viewport below
              the header (minus py-9). Anything above the grid, such as a
              prompt, takes its height from the grid rather than overflowing.
              Without a grid, e.g. a welcome message, it keeps its own height. */}
          <div className="flex flex-col @min-[56rem]/dashboard:has-data-[slot=dashboard-grid]:h-[calc(100dvh-var(--page-header-h)-4.5rem)] @min-[56rem]/dashboard:has-data-[slot=dashboard-grid]:min-h-[38rem]">
            {children}
          </div>
        </div>
      </PageLayoutContent>

      {hasAside && (
        <PageLayoutAside ariaLabel={asideAriaLabel}>{aside}</PageLayoutAside>
      )}
    </PageLayout>
  );
}

export function DashboardGrid({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-slot="dashboard-grid"
      className={cn(
        "grid min-w-0 grid-cols-1 gap-4 @min-[56rem]/dashboard:min-h-0 @min-[56rem]/dashboard:flex-1 @min-[56rem]/dashboard:grid-cols-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function DashboardCard({
  title,
  href,
  badgeCount,
  badgeColor = "muted",
  capped = false,
  headingRef,
  viewAllLabel,
  children,
}: {
  title: string;
  href?: React.ComponentProps<typeof Link>["href"];
  badgeCount?: number;
  badgeColor?: React.ComponentProps<typeof Badge>["color"];
  capped?: boolean;
  headingRef?: React.Ref<HTMLAnchorElement>;
  viewAllLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Card
      className={cn("flex min-h-0 flex-col", capped ? "max-h-full" : "h-full")}
    >
      <CardHeader className="shrink-0">
        {href ? (
          <Link
            ref={headingRef}
            href={href}
            className="inline-flex w-fit items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CardTitle>{title}</CardTitle>
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground"
            />
          </Link>
        ) : (
          <CardTitle>{title}</CardTitle>
        )}
        {badgeCount !== undefined && badgeCount > 0 && (
          <CardAction>
            <Badge variant="compact" color={badgeColor}>
              {badgeCount}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className={cn("flex min-h-0 flex-col", !capped && "flex-1")}>
        <ScrollArea scrollShadow className={cn("min-h-0", !capped && "flex-1")}>
          {children}
          {href && viewAllLabel && (
            <div className="mt-3 flex justify-end">
              <Button variant="link-primary" render={<Link href={href} />}>
                {viewAllLabel}
                <ChevronRight aria-hidden />
              </Button>
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
