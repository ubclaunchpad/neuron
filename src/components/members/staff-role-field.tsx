import { FormSelectField } from "@/components/form/FormSelect";
import { SelectItem } from "@/components/ui/select";
import { DirectProvisionRoleEnum } from "@/models/api/user";
import { Role } from "@/models/interfaces";
import type { Control, FieldPath, FieldValues } from "react-hook-form";

/** The roles an admin can create or invite. Volunteers sign themselves up. */
export function StaffRoleField<
  TFieldValues extends FieldValues,
  TTransformedValues,
>({
  control,
  name,
}: {
  control: Control<TFieldValues, unknown, TTransformedValues>;
  name: FieldPath<TFieldValues>;
}) {
  return (
    <FormSelectField
      control={control}
      name={name}
      label="Role"
      placeholder="Select role"
      required
    >
      {DirectProvisionRoleEnum.options.map((role) => (
        <SelectItem key={role} value={role}>
          {Role.getName(role)}
        </SelectItem>
      ))}
    </FormSelectField>
  );
}
