import { useCallback } from "react";

import {
  FormInfiniteMultiSelect,
  FormInfiniteMultiSelectField,
} from "@/components/form/FormInfiniteMultiSelect";
import { FormInput } from "@/components/form/FormInput";
import { FormFieldController } from "@/components/form/FormField";
import { FormError, FormField, FormLabel } from "@/components/form/FormLayout";
import { useFieldErrors } from "@/components/form/use-field-errors";
import { Field } from "@/components/ui/field";
import { Role } from "@/models/interfaces";
import { clientApi } from "@/trpc/client";
import { type UseInfiniteQueryResult } from "@tanstack/react-query";
import type { ScheduleFormControl } from "../schema";
import type { ListUser } from "@/models/user";
import type { SelectEntity } from "@/components/ui/infinite-multiselect";
import { useWatch } from "react-hook-form";

// A new array on each render would resubscribe each time.
const VOLUNTEER_ERROR_FIELDS = [
  "preferredVolunteerCount",
  "volunteers",
] as const;

type SelectUser = ListUser & SelectEntity;
type UsersInfiniteQueryData = { entities: SelectUser[] };

function createUseUsersInfiniteQuery(
  rolesToInclude: Role[],
): (search: string) => UseInfiniteQueryResult<UsersInfiniteQueryData, unknown> {
  return (search: string) =>
    clientApi.user.list.useInfiniteQuery(
      {
        search,
        rolesToInclude,
      },
      {
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        placeholderData: (prev) => prev,
        select: (data) => ({
          entities: (data.pages?.flatMap((page) => page.data ?? []) ?? []).map(
            (user) => ({
              ...user,
              label: `${user.name} ${user.lastName}`,
            }),
          ),
        }),
      },
    );
}

const useVolunteersInfiniteQuery = createUseUsersInfiniteQuery([
  Role.volunteer,
]);
const useInstructorsInfiniteQuery = createUseUsersInfiniteQuery([
  Role.instructor,
]);

export function ScheduleUsersSection({
  control,
}: {
  control: ScheduleFormControl;
}) {
  const preferredVolunteerCount = useWatch({
    control,
    name: "preferredVolunteerCount",
  });
  const preferred = Number.parseInt(String(preferredVolunteerCount));
  const errorAt = useFieldErrors(control, VOLUNTEER_ERROR_FIELDS);

  const renderUser = useCallback(
    (user: SelectUser) => (
      <div>
        <div className="text-sm font-medium leading-none">{user.label}</div>
        {user.email ? (
          <div className="text-xs text-muted-foreground mt-0.5">
            {user.email}
          </div>
        ) : null}
      </div>
    ),
    [],
  );

  return (
    <>
      <FormInfiniteMultiSelectField
        control={control}
        name="instructors"
        label="Instructors"
        placeholder="Search instructors"
        entityName="instructors"
        renderListItem={renderUser}
        renderTooltip={renderUser}
        useInfiniteQuery={useInstructorsInfiniteQuery}
      />

      <FormFieldController control={control} name="volunteers">
        {({ value, onChange, ...field }) => (
          <Field>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              {/* Keep this label outside the count controller so it targets the picker. */}
              <FormLabel>
                Volunteers{" "}
                <span className="text-muted-foreground">
                  ({value.length} / {preferred > 0 ? preferred : "*"})
                </span>
              </FormLabel>
              <FormFieldController
                control={control}
                name="preferredVolunteerCount"
              >
                {(countField) => (
                  <FormField orientation="horizontal" className="w-fit">
                    {/* Inline sub-label: quieter than the field label it sits beside. */}
                    <FormLabel required>
                      <span className="font-normal text-muted-foreground">
                        Preferred
                      </span>
                    </FormLabel>
                    <FormInput
                      type="number"
                      controlSize="sm"
                      className="w-14"
                      min={1}
                      aria-label="Preferred volunteer count"
                      {...countField}
                      value={String(countField.value ?? "")}
                    />
                  </FormField>
                )}
              </FormFieldController>
            </div>
            <FormInfiniteMultiSelect
              placeholder="Search volunteers"
              entityName="volunteers"
              renderListItem={renderUser}
              renderTooltip={renderUser}
              useInfiniteQuery={useVolunteersInfiniteQuery}
              {...field}
            />
            <FormError
              errors={[
                errorAt("preferredVolunteerCount"),
                errorAt("volunteers"),
              ]}
            />
          </Field>
        )}
      </FormFieldController>
    </>
  );
}
