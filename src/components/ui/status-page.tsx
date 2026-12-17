import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

type StatusPageProps = {
  variant?: "fullscreen" | "embedded";
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentProps<"main">, "className" | "children">;

function StatusPage({
  variant = "fullscreen",
  className,
  children,
  ...props
}: StatusPageProps) {
  const content = (
    <div
      data-slot="status-page-inner"
      className="flex w-full max-w-3xl flex-col items-center gap-6"
    >
      {children}
    </div>
  );

  if (variant === "embedded") {
    return (
      <section
        data-slot="status-page"
        data-variant="embedded"
        className={cn(
          "grid w-full place-items-center overflow-hidden rounded-xl border bg-background px-6 py-12",
          className,
        )}
        {...props}
      >
        {content}
      </section>
    );
  }

  return (
    <main
      data-slot="status-page"
      data-variant="fullscreen"
      className={cn(
        "grid min-h-dvh w-full place-items-center overflow-hidden bg-background p-6",
        className,
      )}
      {...props}
    >
      {content}
    </main>
  );
}

const statusPageMediaVariants = cva("flex items-center justify-center", {
  variants: {
    variant: {
      illustration:
        "[&>svg]:h-auto [&>svg]:w-56 sm:[&>svg]:w-64 md:[&>svg]:w-72",
      icon: "size-14 rounded-full [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-7",
    },
    tone: {
      default: "",
      destructive: "",
    },
  },
  compoundVariants: [
    {
      variant: "icon",
      tone: "default",
      class: "bg-muted text-muted-foreground",
    },
    {
      variant: "icon",
      tone: "destructive",
      class: "bg-destructive/10 text-destructive",
    },
  ],
  defaultVariants: {
    variant: "illustration",
    tone: "default",
  },
});

function StatusPageMedia({
  className,
  variant = "illustration",
  tone = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof statusPageMediaVariants>) {
  return (
    <div
      data-slot="status-page-media"
      data-variant={variant}
      data-tone={tone}
      className={cn(statusPageMediaVariants({ variant, tone }), className)}
      {...props}
    />
  );
}

function StatusPageHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="status-page-header"
      className={cn("flex flex-col items-center gap-2 text-center", className)}
      {...props}
    />
  );
}

function StatusPageTitle({
  className,
  tone = "primary",
  ...props
}: React.ComponentProps<"h1"> & {
  tone?: "primary" | "default" | "destructive";
}) {
  return (
    <h1
      data-slot="status-page-title"
      data-tone={tone}
      className={cn(
        "font-display text-2xl font-semibold tracking-tight text-balance",
        tone === "primary" && "text-primary",
        tone === "default" && "text-foreground",
        tone === "destructive" && "text-destructive",
        className,
      )}
      {...props}
    />
  );
}

function StatusPageDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="status-page-description"
      className={cn("max-w-xl text-foreground/90 text-balance", className)}
      {...props}
    />
  );
}

function StatusPageActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="status-page-actions"
      className={cn(
        "flex flex-wrap items-center justify-center gap-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  StatusPage,
  StatusPageActions,
  StatusPageDescription,
  StatusPageHeader,
  StatusPageMedia,
  StatusPageTitle,
};
