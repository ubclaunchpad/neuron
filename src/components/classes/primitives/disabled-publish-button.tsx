import { useId, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const hint = "Add at least one schedule before publishing this class.";

export function DisabledPublishButton({
  size,
  className,
  children,
}: Pick<ComponentProps<typeof Button>, "size" | "className" | "children">) {
  const hintId = useId();
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        closeOnClick={false}
        onPointerDownCapture={(event) => {
          if (event.pointerType === "touch") setOpen((current) => !current);
        }}
        render={
          <Button
            className={className}
            size={size}
            disabled
            focusableWhenDisabled
            aria-describedby={hintId}
          >
            {children}
          </Button>
        }
      />
      <span id={hintId} className="sr-only">
        {hint}
      </span>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
