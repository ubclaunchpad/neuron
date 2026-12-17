"use client";

import { useGeneralProfileForm } from "./general-form-provider";
import { ProfileImageInput } from "./profile-image-input";

import { FormInputField } from "@/components/form/FormInput";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";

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
    form: { control },
  } = useGeneralProfileForm();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile Information</CardTitle>
        <CardDescription>
          Update your profile picture, name, and email address.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <FieldGroup>
          <ProfileImageInput fallbackName={fallbackName} />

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
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
