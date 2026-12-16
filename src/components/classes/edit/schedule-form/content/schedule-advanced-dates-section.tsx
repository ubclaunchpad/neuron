import { FormDateInputField } from "@/components/form/FormDatePicker";
import {
  FieldDescription,
  FieldSeparator,
  FieldSet,
} from "@/components/ui/field";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { ScheduleFormControl } from "../schema";

export function ScheduleAdvancedDatesSection({
  control,
}: {
  control: ScheduleFormControl;
}) {
  return (
    <>
      <FieldSeparator />
      <Accordion type="single" collapsible>
        <AccordionItem value="effective-dates">
          <AccordionTrigger padding="none">
            Override Term Dates
          </AccordionTrigger>
          <AccordionContent>
            <div className="space-y-4 pt-4">
              <FieldDescription>
                These dates override the term dates. Use them to specify a
                custom start and end date for this specific schedule,
                independent of the overall term dates.
              </FieldDescription>
              <FieldSet
                aria-label="Override term dates"
                className="grid sm:grid-cols-2"
              >
                <FormDateInputField
                  control={control}
                  clearable
                  name="effectiveStart"
                  label="Override Start Date"
                />
                <FormDateInputField
                  control={control}
                  clearable
                  name="effectiveEnd"
                  label="Override End Date"
                />
              </FieldSet>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </>
  );
}
