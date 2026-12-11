"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import CloseIcon from "@public/assets/icons/close.svg";
import { usePageAside } from "./page-layout";
import { TypographyTitle } from "./ui/typography";

const AsideContext = React.createContext<{
  isScrolled: boolean;
  setIsScrolled: (scrolled: boolean) => void;
  hideClose: boolean;
} | null>(null);

function useAside() {
  const context = React.useContext(AsideContext);
  if (!context)
    throw new Error("Aside components must be inside AsideContainer");
  return context;
}

function AsideContainer({
  className,
  children,
  hideClose = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { hideClose?: boolean }) {
  const [isScrolled, setIsScrolled] = React.useState(false);
  const context = React.useMemo(
    () => ({ isScrolled, setIsScrolled, hideClose }),
    [isScrolled, hideClose],
  );

  return (
    <AsideContext.Provider value={context}>
      <div
        data-slot="aside-container"
        className={cn(
          "relative flex h-full min-h-0 flex-col [--aside-padding-left:1.25rem] [--aside-padding-right:2.25rem]",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </AsideContext.Provider>
  );
}

function AsideHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const { isScrolled, hideClose } = useAside();

  return (
    <div
      data-slot="aside-header"
      data-scrolled={isScrolled}
      className={cn(
        "relative z-10 shrink-0 bg-background pt-[4.25rem] pr-(--aside-padding-right) pb-5 pl-(--aside-padding-left) transition-shadow duration-150 after:pointer-events-none after:absolute after:left-(--aside-padding-left) after:right-(--aside-padding-right) after:bottom-0 after:h-px after:bg-border after:transition-[left,right] after:duration-150",
        isScrolled && "shadow-bottom after:inset-x-0",
        className,
      )}
      {...props}
    >
      <div data-slot="aside-heading" className="space-y-2 pb-2">
        {children}
      </div>
      {!hideClose && <AsideClose className="absolute top-8 right-6" />}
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
      variant="ghost"
      size="icon"
      className={cn("shrink-0 text-muted-foreground", className)}
      aria-label="Close aside"
      onClick={() => setOpen(false)}
      {...props}
    >
      <CloseIcon className="size-4" />
    </Button>
  );
}

function AsideBody({
  className,
  onScroll,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const { setIsScrolled } = useAside();
  const bodyRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const body = bodyRef.current;
    if (body) setIsScrolled(body.scrollTop > 0);
  }, [setIsScrolled]);

  return (
    <div
      ref={bodyRef}
      data-slot="aside-body"
      className={cn(
        "min-h-0 flex-1 space-y-6 overflow-y-auto pt-5 pr-(--aside-padding-right) pb-9 pl-(--aside-padding-left)",
        className,
      )}
      onScroll={(event) => {
        setIsScrolled(event.currentTarget.scrollTop > 0);
        onScroll?.(event);
      }}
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
      data-slot="aside-section"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function AsideSectionTitle({ ...props }: React.HTMLAttributes<HTMLElement>) {
  return <TypographyTitle data-slot="aside-section" {...props} />;
}

function AsideSectionContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <div
      data-slot="aside-section"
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
        "grid gap-2",
        inline ? "[grid-template-columns:40%_minmax(0,1fr)]" : "grid-cols-1",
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
      className={cn("self-start text-muted-foreground", className)}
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
        "flex flex-col align-center overflow-auto justify-center gap-1",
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
        "sticky bottom-0 flex justify-end gap-2 pt-4 mt-6 bg-background",
        className,
      )}
      {...props}
    />
  );
}

export {
  AsideBody,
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
