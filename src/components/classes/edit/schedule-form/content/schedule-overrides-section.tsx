import { useState } from "react";
import { useFormState } from "react-hook-form";
import { useFieldErrors } from "@/components/form/use-field-errors";
import { FieldDescription } from "@/components/ui/field";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { ScheduleFormControl } from "../schema";

/**
 * Where a schedule departs from its term: its own date range and the dates
 * only it skips. Children supply the date and holiday controls.
 */
export function ScheduleOverridesSection({
  control,
  defaultOpen,
  locked,
  children,
}: {
  control: ScheduleFormControl;
  /** Start open when the schedule already has an override. */
  defaultOpen?: boolean;
  /** Publishing has settled the overrides, so they are shown read-only. */
  locked?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const { submitCount } = useFormState({ control });
  const errorAt = useFieldErrors(control, [
    "effectiveStart",
    "effectiveEnd",
    "holidays",
  ]);
  const hasError = Boolean(
    errorAt("effectiveStart") ?? errorAt("effectiveEnd") ?? errorAt("holidays"),
  );

  // A failed submit opens the section so its errors are visible; the user can
  // still collapse it afterwards.
  const [seenSubmitCount, setSeenSubmitCount] = useState(submitCount);
  if (seenSubmitCount !== submitCount) {
    setSeenSubmitCount(submitCount);
    if (hasError) setOpen(true);
  }

  return (
    <Accordion
      value={open ? "overrides" : ""}
      onValueChange={(value) => setOpen(value === "overrides")}
    >
      <AccordionItem value="overrides">
        <AccordionTrigger variant="section">Overrides</AccordionTrigger>
        <AccordionContent>
          {/* The trigger is this section's heading: description sits close
              under it, the controls follow at the section gap. */}
          <div className="flex flex-col gap-5 pt-1">
            <FieldDescription variant="subtitle">
              {locked
                ? "This schedule’s dates and holidays are set now that the class is published."
                : "This schedule follows the term’s dates and holidays. Set its own dates or add days only it skips."}
            </FieldDescription>
            {children}
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
