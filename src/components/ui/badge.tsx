import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground shadow-xs",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/80",
        outline: "text-foreground",
        notification:
          "flex h-5 min-w-5 items-center justify-center border-transparent bg-destructive/80 px-1.5 text-destructive-foreground shadow-xs",
        "notification-sm":
          "h-4 min-w-4 justify-center border-0 bg-destructive px-1 py-0 leading-none text-destructive-foreground tabular-nums",
        filter: "rounded border-transparent px-1 py-px font-medium",
        compact: "rounded-md border-transparent px-1.5 py-px font-medium",
        "compact-sm":
          "h-4.5 shrink-0 justify-center rounded-sm border-transparent px-0.75 py-0 font-medium whitespace-nowrap has-[>svg]:px-0.75",
        colored: "border-transparent",
        "colored-outline": "bg-transparent",
      },
      color: {
        default: "",
        muted: "bg-muted text-foreground",
        emphasis: "bg-emphasis text-emphasis-foreground",
        primary: "bg-primary/10 text-primary",
        success: "bg-success-surface text-success-foreground",
        warning: "bg-warning-surface text-warning-foreground",
        error: "bg-destructive/20 text-destructive",
        info: "bg-info-surface text-info-foreground",
      },
    },
    compoundVariants: [
      {
        variant: "colored-outline",
        color: "success",
        class: "border-success bg-success-surface text-success-foreground",
      },
      {
        variant: "colored-outline",
        color: "warning",
        class: "border-warning bg-warning-surface text-warning-foreground",
      },
      {
        variant: "colored-outline",
        color: "info",
        class: "border-info bg-info-surface text-info-foreground",
      },
      {
        variant: "colored-outline",
        color: "error",
        class: "border-destructive bg-destructive/10 text-destructive",
      },
    ],
    defaultVariants: { variant: "default", color: "default" },
  },
);

export interface BadgeProps
  extends
    Omit<React.HTMLAttributes<HTMLDivElement>, "color">,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, color, ...props }: BadgeProps) {
  return (
    <div
      data-slot="badge"
      className={cn(badgeVariants({ variant, color }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
