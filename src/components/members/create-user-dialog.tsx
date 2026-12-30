"use client";

import { FormDialog } from "@/components/form/FormDialog";
import { FormInputField } from "@/components/form/FormInput";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { fullName } from "@/lib/full-name";
import { CreateUserInput } from "@/models/api/user";
import { clientApi } from "@/trpc/client";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type z from "zod";
import { StaffRoleField } from "./staff-role-field";

type CreateUserSchemaType = z.infer<typeof CreateUserInput>;

export const CreateUserDialog = NiceModal.create(() => {
  const modal = useModal();
  const apiUtils = clientApi.useUtils();

  const form = useForm({
    resolver: zodResolver(CreateUserInput),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      role: "" as CreateUserSchemaType["role"],
      name: "",
      lastName: "",
      email: "",
    },
  });

  const { mutate: createUserMutation, isPending: isCreating } =
    clientApi.user.create.useMutation({
      onSuccess: async (_, input) => {
        await apiUtils.user.list.invalidate();
        toast.success(`${fullName(input)} added.`);
        void modal.hide();
        form.reset();
      },
    });

  const onSubmit = (data: CreateUserSchemaType) => {
    createUserMutation(data);
  };

  return (
    <FormDialog
      title="Create Account"
      description="Create a new user account."
      isSubmitting={isCreating}
      onSubmit={form.handleSubmit(onSubmit)}
      submitButton={
        <Button type="submit" size="sm" pending={isCreating}>
          Create User
        </Button>
      }
    >
      <StaffRoleField control={form.control} name="role" />

      <FieldGroup className="sm:flex-row">
        <FormInputField
          control={form.control}
          name="name"
          label="First Name"
          placeholder="Jane"
          required
        />
        <FormInputField
          control={form.control}
          name="lastName"
          label="Last Name"
          placeholder="Doe"
          required
        />
      </FieldGroup>

      <FormInputField
        control={form.control}
        name="email"
        label="Email Address"
        placeholder="name@example.com"
        type="email"
        autoComplete="off"
        required
      />
    </FormDialog>
  );
});
