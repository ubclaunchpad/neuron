import {
  useController,
  useWatch,
  type UseFormClearErrors,
} from "react-hook-form";

import { FormInputField } from "@/components/form/FormInput";
import { useFieldErrors } from "@/components/form/use-field-errors";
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
import { Plus, Trash2 } from "lucide-react";
import { FormSelectField } from "@/components/form/FormSelect";
import type { ScheduleEditSchemaInput, ScheduleFormControl } from "../schema";

type RuleFieldsProps = {
  control: ScheduleFormControl;
  disabled?: boolean;
};

export function ScheduleRecurrenceFields({
  control,
  clearErrors,
  ruleType,
  today,
  disabled,
}: {
  control: ScheduleFormControl;
  clearErrors: UseFormClearErrors<ScheduleEditSchemaInput>;
  disabled?: boolean;
  ruleType: ScheduleEditSchemaInput["rule"]["type"];
  today?: Date;
}) {
  return (
    <>
      <FormSelectField
        control={control}
        name="rule.type"
        label="Frequency"
        placeholder="Choose how often"
        required={!disabled}
        disabled={disabled}
        // The new frequency's fields haven't been submitted yet.
        onValueChange={(next) => {
          if (next !== ruleType) clearErrors("rule");
        }}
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
        <WeeklyFields control={control} disabled={disabled} />
      )}

      {ruleType === "monthly" && (
        <MonthlyFields control={control} disabled={disabled} />
      )}

      {ruleType === "single" && (
        <SingleDateFields control={control} today={today} disabled={disabled} />
      )}
    </>
  );
}

function WeeklyFields({ control, disabled }: RuleFieldsProps) {
  const interval = useWatch({ control, name: "rule.interval" });
  const errorAt = useFieldErrors(control, "rule");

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
        <WeekdayField
          control={control}
          className="min-w-36 flex-1"
          disabled={disabled}
        />
      </div>
      <FieldError
        errors={errorAt("rule.interval") ?? errorAt("rule.weekday")}
      />
    </FieldSet>
  );
}

function MonthlyFields({ control, disabled }: RuleFieldsProps) {
  const errorAt = useFieldErrors(control, "rule");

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
        <WeekdayField
          control={control}
          className="min-w-28 flex-1"
          disabled={disabled}
        />
      </div>
      <FieldError errors={errorAt("rule.nth") ?? errorAt("rule.weekday")} />
    </FieldSet>
  );
}

function WeekdayField({
  control,
  className,
  disabled,
}: {
  control: ScheduleFormControl;
  className: string;
  disabled?: boolean;
}) {
  return (
    <FormSelectField
      control={control}
      name="rule.weekday"
      placeholder="Day"
      aria-label="Weekday"
      fieldClassName={className}
      disabled={disabled}
      hideErrors
    >
      {Object.entries(WeekdayEnum.def.entries).map(([label, value]) => (
        <SelectItem key={value} value={value}>
          {label}
        </SelectItem>
      ))}
    </FormSelectField>
  );
}

function SingleDateFields({
  control,
  today,
  disabled,
}: RuleFieldsProps & { today?: Date }) {
  const { field } = useController({
    control,
    name: "rule.extraDates",
    exact: false,
  });
  const dates = field.value ?? [];
  const errorAt = useFieldErrors(control, "rule");
  // An array of row errors, or one error about the list itself.
  const datesError = errorAt("rule.extraDates");

  return (
    <FieldSet>
      <FieldLegend variant="label">Dates</FieldLegend>
      {!disabled && (
        <FieldDescription>Each date this schedule runs.</FieldDescription>
      )}

      <FieldGroup spacing="compact">
        {/* Rows read from the array itself so removing a row cannot leave
            index-keyed rows showing a neighbour's stale date */}
        {dates.map((value, index) => {
          const error = errorAt(`rule.extraDates.${index}`);
          return (
            <Field key={index} data-invalid={!!error}>
              <div className="flex items-center gap-2">
                <DateInput
                  aria-label={`Class date ${index + 1}`}
                  aria-invalid={!!error}
                  value={isoDateToJSDate(value)}
                  calendarProps={{ today }}
                  onChange={(date) =>
                    field.onChange(
                      dates.map((d, i) =>
                        i === index ? jsDateToIsoDate(date) : d,
                      ),
                    )
                  }
                  className="min-w-0 flex-1"
                  disabled={disabled}
                />
                {!disabled && (
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon"
                    aria-label={`Remove date ${index + 1}`}
                    onClick={() =>
                      field.onChange(dates.filter((_, i) => i !== index))
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
              <FieldError errors={error} />
            </Field>
          );
        })}

        {!disabled && (
          <div className="flex justify-start">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => field.onChange([...dates, ""])}
            >
              <Plus />
              Add a date
            </Button>
          </div>
        )}
      </FieldGroup>
      <FieldError errors={Array.isArray(datesError) ? undefined : datesError} />
    </FieldSet>
  );
}
