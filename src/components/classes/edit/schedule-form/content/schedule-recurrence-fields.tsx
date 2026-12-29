import { useFormState, useWatch, type FieldErrors } from "react-hook-form";

import { FormInputField } from "@/components/form/FormInput";
import { PrimitiveArrayController } from "@/components/form/utils/PrimitiveArrayController";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import {
  Field,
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
import { Plus, Trash2 } from "lucide-react";
import { FormSelectField } from "@/components/form/FormSelect";
import type { ScheduleEditSchemaInput, ScheduleFormControl } from "../schema";

export function ScheduleRecurrenceFields({
  control,
  ruleType,
  today,
  disabled,
}: {
  control: ScheduleFormControl;
  disabled?: boolean;
  ruleType: ScheduleEditSchemaInput["rule"]["type"];
  today?: Date;
}) {
  // Deep union to get all type combinations for errors
  const { errors } = useFormState({ control });
  const fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>> =
    errors;

  return (
    <>
      <FormSelectField
        control={control}
        name="rule.type"
        label="Frequency"
        placeholder="Choose how often"
        required={!disabled}
        disabled={disabled}
      >
        <SelectItem key={ScheduleType.weekly} value={ScheduleType.weekly}>
          Weekly
        </SelectItem>
        <SelectItem key={ScheduleType.monthly} value={ScheduleType.monthly}>
          Monthly
        </SelectItem>
        <SelectItem key={ScheduleType.single} value={ScheduleType.single}>
          Specific dates
        </SelectItem>
      </FormSelectField>

      {ruleType === "weekly" && (
        <WeeklyFields
          control={control}
          fullErrors={fullErrors}
          disabled={disabled}
        />
      )}

      {ruleType === "monthly" && (
        <MonthlyFields
          control={control}
          fullErrors={fullErrors}
          disabled={disabled}
        />
      )}

      {ruleType === "single" && (
        <SingleDateFields
          control={control}
          fullErrors={fullErrors}
          today={today}
          disabled={disabled}
        />
      )}
    </>
  );
}

function WeeklyFields({
  control,
  fullErrors,
  disabled,
}: {
  control: ScheduleFormControl;
  disabled?: boolean;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}) {
  const interval = useWatch({ control, name: "rule.interval" });

  return (
    <FieldSet>
      <FieldLegend variant="label">Repeats</FieldLegend>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground shrink-0">Every</span>
        <FormInputField
          control={control}
          name="rule.interval"
          type="number"
          aria-label="Repeat every number of weeks"
          placeholder="1"
          min={1}
          step={1}
          fieldClassName="min-w-16 flex-1"
          disabled={disabled}
          hideErrors
        />
        <span className="text-muted-foreground shrink-0">
          {Number(interval) === 1 ? "week on" : "weeks on"}
        </span>
        <FormSelectField
          control={control}
          name="rule.weekday"
          placeholder="Day"
          aria-label="Weekday"
          fieldClassName="min-w-36 flex-1"
          disabled={disabled}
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
    </FieldSet>
  );
}

function MonthlyFields({
  control,
  fullErrors,
  disabled,
}: {
  control: ScheduleFormControl;
  disabled?: boolean;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Repeats</FieldLegend>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground shrink-0">
          Every month on the
        </span>
        <FormSelectField
          control={control}
          name="rule.nth"
          placeholder="Week"
          aria-label="Week of month"
          fieldClassName="min-w-28 flex-1"
          disabled={disabled}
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
          placeholder="Day"
          aria-label="Weekday"
          fieldClassName="min-w-28 flex-1"
          disabled={disabled}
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
    </FieldSet>
  );
}

function SingleDateFields({
  control,
  fullErrors,
  today,
  disabled,
}: {
  control: ScheduleFormControl;
  disabled?: boolean;
  fullErrors: FieldErrors<DeepAllUnionFields<ScheduleEditSchemaInput>>;
  today?: Date;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Dates</FieldLegend>
      {!disabled && (
        <FieldDescription>Each date this schedule runs.</FieldDescription>
      )}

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
                  <div className="flex items-center gap-2">
                    <DateInput
                      aria-label={`Class date ${index + 1}`}
                      aria-invalid={!!fullErrors.rule?.extraDates?.[index]}
                      value={isoDateToJSDate(value)}
                      calendarProps={{ today }}
                      onChange={(date) => update(index, jsDateToIsoDate(date))}
                      className="min-w-0 flex-1"
                      disabled={disabled}
                    />
                    {!disabled && (
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon"
                        aria-label={`Remove date ${index + 1}`}
                        onClick={() => remove(index)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  <FieldError errors={fullErrors.rule?.extraDates?.[index]} />
                </Field>
              ))}

              {!disabled && (
                <div className="flex justify-start">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => append("")}
                  >
                    <Plus />
                    Add a date
                  </Button>
                </div>
              )}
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
