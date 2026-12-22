"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
} from "react";
import { useForm, type FieldErrors, type UseFormReturn } from "react-hook-form";
import {
  TermEditSchema,
  type TermEditSchemaInput,
  type TermEditSchemaOutput,
} from "./schema";
import type { DeepAllUnionFields } from "@/utils/typeUtils";
import type { clientApi } from "@/trpc/client";
import type { QueryClient } from "@tanstack/react-query";

export type TermSubmitOptions = {
  publish?: boolean;
};

type ApiUtils = ReturnType<typeof clientApi.useUtils>;

/** A term's dates, holidays, and visibility shape its classes, shifts, and
 * coverage, and deleting it removes all of them; refresh every view of those. */
export function refreshTermQueries(
  apiUtils: ApiUtils,
  queryClient: QueryClient,
) {
  return Promise.all([
    apiUtils.term.invalidate(),
    apiUtils.class.invalidate(),
    apiUtils.shift.invalidate(),
    apiUtils.attendance.invalidate(),
    apiUtils.coverage.invalidate(),
    // The schedule's month cache is a plain query built from shift.list.
    queryClient.invalidateQueries({ queryKey: ["shift-range"] }),
  ]);
}

type TermSubmit = (
  data: TermEditSchemaOutput,
  options?: TermSubmitOptions,
) => void;

type TermFormContextValue = {
  form: UseFormReturn<TermEditSchemaInput, any, TermEditSchemaOutput>;
  fullErrors: FieldErrors<DeepAllUnionFields<TermEditSchemaInput>>;
  submitting: boolean;
  isDirty: boolean;
  editing: boolean;
  termId?: string;
  published: boolean;
  /** Which submit is in flight, so only that button shows a spinner. */
  publishing: boolean;
  /** Validates, then saves and publishes in one step. */
  submitAndPublish: () => void;
};

const TermFormContext = createContext<TermFormContextValue | null>(null);

export function TermFormProvider({
  initial,
  onSubmit,
  submitting,
  editing,
  termId,
  published = false,
  children,
  ...props
}: {
  initial: TermEditSchemaInput;
  onSubmit: TermSubmit;
  submitting: boolean;
  editing: boolean;
  termId?: string;
  published?: boolean;
  children: React.ReactNode;
} & Omit<ComponentProps<"form">, "onSubmit">) {
  const form = useForm({
    resolver: zodResolver(TermEditSchema),
    values: initial,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  // Deep union to get all type combinations for errors
  const fullErrors: FieldErrors<DeepAllUnionFields<TermEditSchemaInput>> =
    form.formState.errors;
  const { isDirty, isSubmitting } = form.formState;
  // Validation is async, so count it as submitting: otherwise a second click
  // can pass validation before the save starts and create a duplicate term.
  const busy = submitting || isSubmitting;
  const [publishing, setPublishing] = useState(false);
  const submit = (publish: boolean, event?: React.BaseSyntheticEvent) => {
    if (busy) {
      event?.preventDefault();
      return;
    }
    setPublishing(publish);
    void form.handleSubmit((data) => onSubmit(data, { publish }))(event);
  };
  const submitAndPublish = () => submit(true);

  return (
    <TermFormContext.Provider
      value={{
        form,
        fullErrors,
        submitting: busy,
        isDirty,
        editing,
        termId,
        published,
        publishing,
        submitAndPublish,
      }}
    >
      <form {...props} onSubmit={(event) => submit(false, event)}>
        {children}
      </form>
    </TermFormContext.Provider>
  );
}

export function useTermForm() {
  const context = useContext(TermFormContext);
  if (!context)
    throw new Error("useTermForm must be used within TermFormProvider");
  return context;
}
