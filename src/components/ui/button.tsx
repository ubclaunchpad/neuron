import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { Spinner } from "./spinner";
import { cn } from "@/lib/utils";

// leading-5, not leading-none: sizes fix the height, and labels in a
// `truncate` span (pickers) clip Inter's descenders in a 1.0 line box.
const buttonVariants = cva(
  "inline-flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm leading-5 font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-disabled:cursor-not-allowed data-disabled:opacity-50 aria-invalid:border-destructive/40 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:border-destructive dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border border-primary bg-primary text-primary-foreground not-data-disabled:hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground not-data-disabled:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        "destructive-outline":
          "border border-input bg-background text-destructive shadow-xs not-data-disabled:hover:border-destructive/30 not-data-disabled:hover:bg-destructive/10 not-data-disabled:hover:text-destructive dark:bg-input/30 dark:not-data-disabled:hover:border-destructive/50 dark:not-data-disabled:hover:bg-destructive/20",
        outline:
          "border bg-background shadow-xs not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:not-data-disabled:hover:bg-input/50",
        "outline-muted":
          "border bg-background text-muted-foreground shadow-xs not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground not-data-disabled:hover:bg-secondary/80",
        ghost:
          "not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground dark:not-data-disabled:hover:bg-accent/50",
        "ghost-muted":
          "text-muted-foreground not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground",
        "ghost-destructive":
          "text-destructive not-data-disabled:hover:bg-destructive/10 not-data-disabled:hover:text-destructive dark:not-data-disabled:hover:bg-destructive/20",
        "outline-primary":
          "border border-primary bg-background shadow-xs not-data-disabled:hover:bg-accent not-data-disabled:hover:text-accent-foreground",
        sidebar:
          "text-sidebar-foreground not-data-disabled:hover:bg-sidebar-accent",
        link: "font-normal text-secondary-foreground",
        "link-emphasis": "font-medium text-foreground",
        "link-muted": "font-normal text-muted-foreground",
        "link-primary": "font-medium text-primary",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-5 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-7",
        "icon-sm": "size-8",
        "responsive-sm": "size-8 gap-1.5 @sm:w-auto @sm:px-2.5",
        "icon-lg": "size-10",
        // For a link within a sentence. The touch minimum would stretch its
        // line, so use this only where a larger target does the same thing.
        inline:
          "[@media(pointer:coarse)]:min-h-0 [@media(pointer:coarse)]:min-w-0",
      },
      pending: {
        // The spinner stands in for the button's icon rather than adding a
        // second mark beside it; text-only buttons just gain the spinner.
        true: "cursor-wait data-disabled:cursor-wait [&>svg:not([data-slot=spinner])]:hidden",
      },
    },
    compoundVariants: [
      {
        variant: ["link", "link-emphasis", "link-muted", "link-primary"],
        class: [
          "relative h-fit gap-1 px-0 py-0 [&>svg]:size-3.5",
          "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-current after:opacity-0 after:transition-opacity",
          "not-data-disabled:hover:after:opacity-100 focus-visible:after:opacity-100",
          "not-data-disabled:hover:brightness-90 focus-visible:brightness-90 dark:not-data-disabled:hover:brightness-110 dark:focus-visible:brightness-110",
        ],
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
      aria-busy={pending || undefined}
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
