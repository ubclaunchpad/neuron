import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function DisabledPublishButton({
  size,
  className,
  children,
}: Pick<ComponentProps<typeof Button>, "size" | "className" | "children">) {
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
          >
            {children}
          </Button>
        }
      />
      <TooltipContent>
        Add at least one schedule before publishing this class.
      </TooltipContent>
    </Tooltip>
  );
}
