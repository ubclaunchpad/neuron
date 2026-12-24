import { EyeOff, Eye } from "lucide-react";
import * as React from "react";

import { autofillProps } from "@/lib/autofill";
import { cn } from "@/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group";
import { SimpleTooltip } from "./tooltip";

function Input({
  className,
  type,
  controlSize = "default",
  autoComplete,
  ...props
}: React.ComponentProps<"input"> & { controlSize?: "default" | "sm" }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input w-full min-w-0 overflow-hidden text-ellipsis rounded-md border bg-transparent px-3 py-1.5 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm",
        controlSize === "sm" ? "h-8" : "h-9",
        "[&::-webkit-calendar-picker-indicator]:bg-none [&::-webkit-calendar-picker-indicator]:hidden",
        '[&[type="number"]]:pr-2',
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive/40 aria-invalid:focus-visible:border-destructive dark:aria-invalid:border-destructive/50 dark:aria-invalid:focus-visible:border-destructive",
        className,
      )}
      {...autofillProps(autoComplete, type)}
      {...props}
    />
  );
}

function PasswordInput(props: Omit<React.ComponentProps<"input">, "type">) {
  const [isPassVisible, setIsPassVisible] = React.useState(false);
  return (
    <InputGroup>
      <InputGroupInput {...props} type={isPassVisible ? "text" : "password"} />
      <InputGroupAddon align="inline-end">
        <SimpleTooltip
          content={isPassVisible ? "Hide password" : "Show password"}
        >
          <InputGroupButton
            aria-label={isPassVisible ? "Hide password" : "Show password"}
            size="icon-sm"
            onClick={() => {
              setIsPassVisible(!isPassVisible);
            }}
          >
            {isPassVisible ? <EyeOff /> : <Eye />}
          </InputGroupButton>
        </SimpleTooltip>
      </InputGroupAddon>
    </InputGroup>
  );
}

export { Input, PasswordInput };
