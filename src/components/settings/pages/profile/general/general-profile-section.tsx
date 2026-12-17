"use client";

import { useGeneralProfileForm } from "./general-form-provider";
import { ProfileImageInput } from "./profile-image-input";

import { FieldLabel } from "@/components/ui/field";
import { FormInputField } from "@/components/form/FormInput";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function GeneralProfileSection({
  fallbackName,
  isPending,
  pendingEmailChange,
}: {
  fallbackName: string;
  isPending: boolean;
  pendingEmailChange?: string | null;
}) {
  const {
    form: { control, watch, setValue },
  } = useGeneralProfileForm();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile Information</CardTitle>
        <CardDescription>
          Update your profile picture, name, and email address.
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="flex flex-col gap-2">
          <FieldLabel>Profile Picture</FieldLabel>
          <ProfileImageInput
            watch={watch}
            setValue={setValue}
            fallbackName={fallbackName}
          />
        </div>

        <div className="flex gap-8">
          <FormInputField
            name="firstName"
            autoComplete="given-name"
            control={control}
            label="First Name"
            required
          />
          <FormInputField
            name="lastName"
            autoComplete="family-name"
            control={control}
            label="Last Name"
            required
          />
        </div>

        <FormInputField
          name="email"
          autoComplete="email"
          control={control}
          label="Email"
          type="email"
          description={
            pendingEmailChange
              ? `Pending change requested to ${pendingEmailChange}.`
              : undefined
          }
        />

        <div className="flex justify-end">
          <Button type="submit" pending={isPending}>
            Save Changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
