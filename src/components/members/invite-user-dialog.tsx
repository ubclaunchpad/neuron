"use client";

import { FormDialog } from "@/components/form/FormDialog";
import { FormInputField } from "@/components/form/FormInput";
import { Button } from "@/components/ui/button";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";
import { authClient } from "@/lib/auth/client";
import { DirectProvisionRoleEnum } from "@/models/api/user";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import z from "zod";
import { StaffRoleField } from "./staff-role-field";

const InviteUserSchema = z.object({
  email: z.email("Please enter a valid email address."),
  role: DirectProvisionRoleEnum,
});

type InviteUserSchemaType = z.infer<typeof InviteUserSchema>;

export const InviteUserDialog = NiceModal.create(() => {
  const modal = useModal();
  const form = useForm({
    resolver: zodResolver(InviteUserSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      role: "" as InviteUserSchemaType["role"],
    },
  });

  const { mutateAsync: inviteUserMutation, isPending: isInvitingUser } =
    useMutation({
      mutationFn: async (data: InviteUserSchemaType) => {
        const { error } = await authClient.inviteUser({
          type: "personal",
          email: data.email,
          additionalFields: {
            role: data.role,
          },
        });

        if (error) {
          throw new Error(getBetterAuthErrorMessage(error.code));
        }
      },
      onSuccess: (_, data) => {
        toast.success(`Invitation sent to ${data.email}.`);
        void modal.hide();
      },
    });

  const onSubmit = async (data: InviteUserSchemaType) => {
    await inviteUserMutation(data);
  };

  return (
    <FormDialog
      title="Invite User"
      description="Send an invitation email to an admin or instructor."
      isSubmitting={isInvitingUser}
      onSubmit={form.handleSubmit(onSubmit)}
      submitButton={
        <Button type="submit" size="sm" pending={isInvitingUser}>
          <span>Send Invite</span>
        </Button>
      }
    >
      <StaffRoleField control={form.control} name="role" />

      <FormInputField
        control={form.control}
        name="email"
        label="Email Address"
        placeholder="name@example.com"
        type="email"
        autoComplete="off"
        required
      />

      <p className="text-sm text-muted-foreground text-center">
        The user will receive an email to create their account.
      </p>
    </FormDialog>
  );
});
