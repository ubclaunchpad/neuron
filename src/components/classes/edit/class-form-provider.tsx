import type { SingleClass } from "@/models/class";
import { zodResolver } from "@hookform/resolvers/zod";
import { createContext, useContext } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import {
  ClassEditSchema,
  type ClassEditSchemaInput,
  type ClassEditSchemaOutput,
} from "./schema";
import {
  useClassFormSubmit,
  type ClassSubmit,
} from "./hooks/use-class-form-submit";

type ClassFormData = {
  initial: ClassEditSchemaInput;
  editingClass?: SingleClass;
  termId?: string;
};

const ClassFormContext = createContext<
  | (ClassFormData & {
      form: UseFormReturn<ClassEditSchemaInput, unknown, ClassEditSchemaOutput>;
    })
  | null
>(null);

export function ClassFormProvider({
  initial,
  editingClass,
  onSubmit,
  termId,
  children,
}: ClassFormData & {
  onSubmit: ClassSubmit;
  children?: React.ReactNode;
}) {
  const form = useForm({
    resolver: zodResolver(ClassEditSchema),
    defaultValues: initial,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  return (
    <ClassFormContext.Provider value={{ form, initial, editingClass, termId }}>
      <ClassFormWrapper onSubmit={onSubmit}>{children}</ClassFormWrapper>
    </ClassFormContext.Provider>
  );
}

function ClassFormWrapper({
  onSubmit,
  children,
}: {
  onSubmit: ClassSubmit;
  children: React.ReactNode;
}) {
  const { form } = useClassForm();
  const handleFormSubmit = useClassFormSubmit(onSubmit);
  return <form onSubmit={form.handleSubmit(handleFormSubmit)}>{children}</form>;
}

export function useClassForm() {
  const context = useContext(ClassFormContext);
  if (!context)
    throw new Error("useClassForm must be used within ClassFormProvider");
  return context;
}
