import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { Spinner } from "./spinner";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm leading-none font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border border-primary bg-primary text-primary-foreground not-disabled:hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground not-disabled:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        "destructive-outline":
          "border border-input bg-background text-destructive shadow-xs not-disabled:hover:border-destructive/30 not-disabled:hover:bg-destructive/10 not-disabled:hover:text-destructive dark:bg-input/30 dark:not-disabled:hover:border-destructive/50 dark:not-disabled:hover:bg-destructive/20",
        outline:
          "border bg-background shadow-xs not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:not-disabled:hover:bg-input/50",
        "outline-muted":
          "border bg-background text-muted-foreground shadow-xs not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground not-disabled:hover:bg-secondary/80",
        ghost:
          "not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground dark:not-disabled:hover:bg-accent/50",
        "ghost-muted":
          "text-muted-foreground not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground",
        "outline-primary":
          "border border-primary bg-background shadow-xs not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground",
        sidebar: "text-sidebar-foreground not-disabled:hover:bg-sidebar-accent",
        link: "font-normal text-secondary-foreground underline-offset-4 hover:underline",
        "link-emphasis":
          "font-medium text-foreground underline-offset-4 hover:underline",
        "link-muted":
          "font-normal text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-5 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-7",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
      pending: {
        true: "cursor-wait disabled:cursor-wait",
      },
    },
    compoundVariants: [
      {
        variant: ["link", "link-emphasis", "link-muted"],
        class: "h-fit px-0 py-0",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  pending = false,
  disabled = false,
  type = "button",
  render,
  nativeButton = !render,
  children,
  ...props
}: Omit<ButtonPrimitive.Props, "className" | "render"> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    pending?: boolean;
    render?: ButtonPrimitive.Props["render"];
  }) {
  return (
    <ButtonPrimitive
      type={nativeButton ? type : undefined}
      nativeButton={nativeButton}
      data-slot="button"
      disabled={disabled || pending}
      data-pending={pending || undefined}
      className={cn(buttonVariants({ variant, size, pending }), className)}
      render={render}
      {...props}
    >
      {pending && <Spinner />}
      {children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
