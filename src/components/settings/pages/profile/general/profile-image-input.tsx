"use client";

import { FormFieldController } from "@/components/form/FormField";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { SquareImageInput } from "@/components/ui/square-image-input";
import { useGeneralProfileForm } from "./general-form-provider";

export function ProfileImageInput({
  fallbackName = "U",
}: {
  fallbackName?: string;
}) {
  const {
    form: { control },
  } = useGeneralProfileForm();

  const name = fallbackName.trim();

  return (
    <FormFieldController control={control} name="image">
      {({ onChange, value }) => (
        <FieldSet>
          <FieldLegend variant="label">Profile Picture</FieldLegend>

          <SquareImageInput
            value={value}
            onChange={onChange}
            imageLabel="profile picture"
            fallbackText={name || "U"}
            alt={name || "Profile picture"}
          />
        </FieldSet>
      )}
    </FormFieldController>
  );
}
