import type { ComponentProps } from "react";
import { Button } from "./button";
import { SimpleTooltip } from "./tooltip";

/** An icon-only button. Its label is its tooltip and its accessible name. */
export function IconButton({
  label,
  ...props
}: Omit<ComponentProps<typeof Button>, "aria-label"> & { label: string }) {
  return (
    <SimpleTooltip content={label}>
      <Button aria-label={label} {...props} />
    </SimpleTooltip>
  );
}
