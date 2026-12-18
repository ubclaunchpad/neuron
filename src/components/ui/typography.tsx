import { cn } from "@/lib/utils";

export function TypographyXLTitle({
  children,
  className,
  ...props
}: React.ComponentProps<"h1">) {
  return (
    <h1
      className={cn(
        "font-display text-3xl font-semibold tracking-tight text-balance",
        className,
      )}
      {...props}
    >
      {children}
    </h1>
  );
}

export function TypographyLargeTitle({
  children,
  className,
  ...props
}: React.ComponentProps<"h2">) {
  return (
    <h2
      className={cn(
        "font-display text-2xl font-semibold tracking-tight text-balance",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  );
}

export function TypographyPageTitle({
  children,
  className,
  truncate = false,
  ...props
}: React.ComponentProps<"h3"> & { truncate?: boolean }) {
  return (
    <h3
      className={cn(
        "font-display text-xl font-semibold tracking-tight text-balance",
        truncate && "truncate",
        className,
      )}
      {...props}
    >
      {children}
    </h3>
  );
}

export function TypographyTitle({
  children,
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "font-display text-base font-semibold tracking-tight",
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function TypographyReg({
  children,
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p className={cn("font-body text-sm", className)} {...props}>
      {children}
    </p>
  );
}

export function TypographyRegBold({
  children,
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("font-body text-sm font-semibold", className)}
      {...props}
    >
      {children}
    </span>
  );
}

export function TypographySmall({
  children,
  className,
  tone = "default",
  ...props
}: React.ComponentProps<"small"> & {
  tone?: "default" | "muted" | "primary-muted";
}) {
  return (
    <small
      className={cn(
        "font-body text-xs",
        tone === "muted" && "text-muted-foreground",
        tone === "primary-muted" && "text-primary-muted",
        className,
      )}
      {...props}
    >
      {children}
    </small>
  );
}
