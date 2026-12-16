import {
  useFormState,
  useWatch,
  type Control,
  type FieldErrors,
} from "react-hook-form";

import { FormInputField } from "@/components/form/FormInput";
import { PrimitiveArrayController } from "@/components/form/utils/PrimitiveArrayController";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { DateInput } from "@/components/ui/date-input";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { SelectItem } from "@/components/ui/select";
import { isoDateToJSDate, jsDateToIsoDate } from "@/lib/temporal-conversions";
import { ScheduleType, WeekdayEnum } from "@/models/api/schedule";
import type { DeepAllUnionFields } from "@/utils/typeUtils";
import AddIcon from "@public/assets/icons/add.svg";
import { XIcon } from "lucide-react";
import { FormSelectField } from "@/components/form/FormSelect";
import type { ScheduleEditSchemaInput, ScheduleFormControl } from "../schema";

interface ScheduleRecurrenceFieldsProps {
  control: ScheduleFormControl;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}

export function ScheduleRecurrenceFields({
  control,
  initial,
}: {
  control: ScheduleFormControl;
  initial: ScheduleEditSchemaInput;
}) {
  // Watch the minimal type, needed for conditional UI
  const ruleType = useWatch({
    control,
    name: "rule.type",
    defaultValue: initial.rule.type,
  });

  // Deep union to get all type combinations for errors
  const { errors } = useFormState({ control });
  const fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>> =
    errors;

  return (
    <FieldSet aria-label="Schedule recurrence">
      <FormSelectField
        control={control}
        name="rule.type"
        label="Frequency"
        placeholder="Select frequency"
        required
      >
        <SelectItem key={ScheduleType.weekly} value={ScheduleType.weekly}>
          Weekly
        </SelectItem>
        <SelectItem key={ScheduleType.monthly} value={ScheduleType.monthly}>
          Monthly
        </SelectItem>
        <SelectItem key={ScheduleType.single} value={ScheduleType.single}>
          Choose Dates
        </SelectItem>
      </FormSelectField>

      {ruleType === "weekly" && (
        <WeeklyFields control={control} fullErrors={fullErrors} />
      )}

      {ruleType === "monthly" && (
        <MonthlyFields control={control} fullErrors={fullErrors} />
      )}

      {ruleType === "single" && (
        <SingleDateFields control={control} fullErrors={fullErrors} />
      )}
    </FieldSet>
  );
}

function WeeklyFields({
  control,
  fullErrors,
}: {
  control: ScheduleFormControl;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Recurrence</FieldLegend>
      <div className="space-y-2">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-sm @xs/field-group:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          <span className="text-muted-foreground shrink-0">Every</span>
          <FormInputField
            control={control}
            name="rule.interval"
            type="number"
            aria-label="Repeat every number of weeks"
            placeholder="1"
            min={1}
            step={1}
            fieldClassName="min-w-0"
            hideErrors
          />
          <span className="text-muted-foreground shrink-0">weeks on</span>
          <FormSelectField
            control={control}
            name="rule.weekday"
            placeholder="Select day"
            aria-label="Weekday"
            fieldClassName="min-w-0"
            hideErrors
          >
            {Object.entries(WeekdayEnum.def.entries).map(([label, value]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </FormSelectField>
        </div>
        <FieldError
          errors={fullErrors.rule?.interval ?? fullErrors.rule?.weekday}
        />
      </div>
    </FieldSet>
  );
}

function MonthlyFields({
  control,
  fullErrors,
}: {
  control: ScheduleFormControl;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Recurrence</FieldLegend>
      <div className="space-y-2">
        <div className="grid grid-cols-2 items-center gap-2 text-sm @xs/field-group:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
          <span className="col-span-2 text-muted-foreground @xs/field-group:col-span-1">
            Every month on the
          </span>
          <FormSelectField
            control={control}
            name="rule.nth"
            placeholder="Select Week"
            aria-label="Week of month"
            fieldClassName="min-w-0"
            hideErrors
          >
            <SelectItem value="1">First</SelectItem>
            <SelectItem value="2">Second</SelectItem>
            <SelectItem value="3">Third</SelectItem>
            <SelectItem value="4">Fourth</SelectItem>
            <SelectItem value="5">Fifth</SelectItem>
          </FormSelectField>
          <FormSelectField
            control={control}
            name="rule.weekday"
            placeholder="Select day"
            aria-label="Weekday"
            fieldClassName="min-w-0"
            hideErrors
          >
            {Object.entries(WeekdayEnum.def.entries).map(([label, value]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </FormSelectField>
        </div>
        <FieldError errors={fullErrors.rule?.nth ?? fullErrors.rule?.weekday} />
      </div>
    </FieldSet>
  );
}

function SingleDateFields({
  control,
  fullErrors,
}: {
  control: ScheduleFormControl;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Specific Dates</FieldLegend>
      <FieldContent>
        <FieldDescription>
          Add one or more specific dates for this class.
        </FieldDescription>
      </FieldContent>

      <PrimitiveArrayController
        control={control}
        name="rule.extraDates"
        render={({ fields, append, remove, update }) => (
          <>
            <FieldGroup spacing="compact">
              {/* Rows read from the array itself so removing a row cannot leave
                  index-keyed rows showing a neighbour's stale date */}
              {fields.map((value, index) => (
                <Field
                  key={index}
                  data-invalid={!!fullErrors.rule?.extraDates?.[index]}
                >
                  <ButtonGroup className="w-full">
                    <DateInput
                      aria-label={`Class date ${index + 1}`}
                      aria-invalid={!!fullErrors.rule?.extraDates?.[index]}
                      value={isoDateToJSDate(value)}
                      onChange={(date) => update(index, jsDateToIsoDate(date))}
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Remove date ${index + 1}`}
                      className="shrink-0"
                      onClick={() => remove(index)}
                    >
                      <XIcon className="size-4" />
                    </Button>
                  </ButtonGroup>
                  <FieldError errors={fullErrors.rule?.extraDates?.[index]} />
                </Field>
              ))}

              <div className="flex justify-start">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="sm"
                  onClick={() => append("")}
                >
                  <AddIcon />
                  <span>Add a date</span>
                </Button>
              </div>
            </FieldGroup>
          </>
        )}
      />
      <FieldError
        errors={
          Array.isArray(fullErrors.rule?.extraDates)
            ? undefined
            : fullErrors.rule?.extraDates
        }
      />
    </FieldSet>
  );
}
