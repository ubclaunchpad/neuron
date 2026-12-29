"use client";

import { useWatch } from "react-hook-form";

import { FormFieldController } from "@/components/form/FormField";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { SquareImageInput } from "@/components/ui/square-image-input";
import { useClassForm } from "../class-form-provider";

export function ClassImageInput() {
  const {
    form: { control },
  } = useClassForm();

  const currentClassName = useWatch({ control, name: "name" });
  const trimmedName = currentClassName.trim();
  const initials = trimmedName.slice(0, 2).toUpperCase();

  return (
    <FormFieldController control={control} name="image">
      {({ onChange, value }) => (
        <FieldSet>
          <FieldLegend variant="label">Cover image</FieldLegend>
          <FieldDescription>
            Shown on the class card. Images are cropped to a square.
          </FieldDescription>

          <SquareImageInput
            value={value}
            onChange={onChange}
            imageLabel="cover image"
            fallbackText={initials.length > 0 ? initials : "CL"}
            alt={trimmedName.length > 0 ? trimmedName : "Class cover image"}
          />
        </FieldSet>
      )}
    </FormFieldController>
  );
}
