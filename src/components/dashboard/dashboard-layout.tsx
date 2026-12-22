"use client";

import type * as React from "react";
import {
  PageLayout,
  PageLayoutAside,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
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
