import { cn } from "@/lib/utils";

export function TypographyXLTitle({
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
    />
  );
}

export function TypographyLargeTitle({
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
    />
  );
}

export function TypographyPageTitle({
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
    />
  );
}

export function TypographyTitle({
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
    />
  );
}

export function TypographyReg({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return <p className={cn("font-body text-sm", className)} {...props} />;
}

export function TypographyRegBold({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("font-body text-sm font-semibold", className)}
      {...props}
    />
  );
}

export function TypographySmall({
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
    />
  );
}
