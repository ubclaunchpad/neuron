"use client";

import type * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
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
  title = "Home",
  aside,
  asideAriaLabel,
  asideOpen,
  onAsideOpenChange,
  children,
}: {
  title?: string;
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
          <PageLayoutHeaderTitle>{title}</PageLayoutHeaderTitle>
        </PageLayoutHeaderContent>
      </PageLayoutHeader>

      <PageLayoutContent>
        <div className="@container/dashboard px-(--page-gutter) py-9">
          {children}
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
      className={cn(
        "grid min-w-0 grid-cols-1 gap-4 @min-[56rem]/dashboard:h-[calc(100dvh-var(--page-header-h)-4.5rem)] @min-[56rem]/dashboard:min-h-[38rem] @min-[56rem]/dashboard:grid-cols-2",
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
  cardRef,
  headingRef,
  viewAllLabel,
  children,
}: {
  title: string;
  href?: React.ComponentProps<typeof Link>["href"];
  badgeCount?: number;
  badgeColor?: React.ComponentProps<typeof Badge>["color"];
  capped?: boolean;
  cardRef?: React.Ref<HTMLDivElement>;
  headingRef?: React.Ref<HTMLAnchorElement>;
  viewAllLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Card
      ref={cardRef}
      className={
        capped ? "flex max-h-full min-h-0 flex-col" : "flex h-full flex-col"
      }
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
      <CardContent
        className={
          capped ? "flex min-h-0 flex-col" : "flex min-h-0 flex-1 flex-col"
        }
      >
        <ScrollArea
          scrollShadow
          className={capped ? "min-h-0" : "min-h-0 flex-1"}
        >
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
