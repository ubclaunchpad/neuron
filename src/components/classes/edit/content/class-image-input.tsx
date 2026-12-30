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

  const name = useWatch({ control, name: "name" }).trim();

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
            fallbackText={name || "CL"}
            alt={name || "Class cover image"}
          />
        </FieldSet>
      )}
    </FormFieldController>
  );
}
