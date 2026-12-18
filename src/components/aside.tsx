"use client";

import { X } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePageAside } from "./page-layout";
import { TypographyTitle } from "./ui/typography";

function AsideContainer({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="aside-container"
      className={cn(
        "flex h-full min-h-0 flex-col bg-background [overflow-wrap:anywhere]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function AsideLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <AsideContainer>
      <AsideHeader>
        <AsideTitle>Unable to load details</AsideTitle>
      </AsideHeader>
      <AsideBody>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </AsideBody>
    </AsideContainer>
  );
}

function AsideHeader({
  status,
  actions,
  children,
  hideClose,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  status?: React.ReactNode;
  actions?: React.ReactNode;
  hideClose?: boolean;
}) {
  return (
    <div
      data-slot="aside-header"
      className={cn(
        "mx-5 max-h-[50dvh] shrink-0 overflow-y-auto border-b py-5",
        className,
      )}
      {...props}
    >
      <div
        data-slot="aside-toolbar"
        className="mb-3 flex flex-wrap items-center justify-between gap-2"
      >
        {status}
        <div className="ml-auto flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-0.5 border-r pr-2 empty:hidden">
            {actions}
          </div>
          {!hideClose && <AsideClose />}
        </div>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function AsideTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <TypographyTitle
      data-slot="aside-title"
      className={cn("inline-block", className)}
      {...props}
    />
  );
}

function AsideDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      data-slot="aside-description"
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

function AsideClose({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const { setOpen } = usePageAside();
  return (
    <Button
      data-slot="aside-close"
      variant="ghost-muted"
      size="icon-sm"
      className={cn("shrink-0", className)}
      aria-label="Close aside"
      onClick={() => setOpen(false)}
      {...props}
    >
      <X />
    </Button>
  );
}

function AsideBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="aside-body"
      className={cn(
        "min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5",
        className,
      )}
      {...props}
    />
  );
}

function AsideSection({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      data-slot="aside-section"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  );
}

function AsideSectionHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <div
      data-slot="aside-section-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function AsideSectionTitle({ ...props }: React.HTMLAttributes<HTMLElement>) {
  return <TypographyTitle data-slot="aside-section-title" {...props} />;
}

function AsideSectionContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <div
      data-slot="aside-section-content"
      className={cn("space-y-3", className)}
      {...props}
    />
  );
}

function AsideField({
  className,
  inline = true,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  inline?: boolean;
}) {
  return (
    <div
      data-slot="aside-field"
      data-inline={inline}
      className={cn(
        "grid gap-x-3 gap-y-1.5",
        inline
          ? "[grid-template-columns:min(36%,7.5rem)_minmax(0,1fr)]"
          : "grid-cols-1",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function AsideFieldLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <h3
      data-slot="aside-field-label"
      className={cn("self-start text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function AsideFieldContent({
  className,
  full = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { full?: boolean }) {
  return (
    <div
      data-slot="aside-field-content"
      data-full={full}
      className={cn(
        "flex min-w-0 flex-col justify-center gap-1",
        full && "col-span-2",
        className,
      )}
      {...props}
    />
  );
}

function AsideFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="aside-footer"
      className={cn(
        "mx-5 flex flex-wrap items-center justify-end gap-2 border-t py-3 empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

export {
  AsideBody,
  AsideLoadError,
  AsideClose,
  AsideContainer,
  AsideDescription,
  AsideField,
  AsideFieldContent,
  AsideFieldLabel,
  AsideHeader,
  AsideSection,
  AsideSectionContent,
  AsideSectionHeader,
  AsideSectionTitle,
  AsideTitle,
  AsideFooter,
};
