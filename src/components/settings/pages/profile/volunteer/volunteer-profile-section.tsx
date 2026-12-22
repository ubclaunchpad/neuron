"use client";

import { useVolunteerProfileForm } from "./volunteer-form-provider";

import { FormInputField } from "@/components/form/FormInput";
import { FormTextareaField } from "@/components/form/FormTextarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function VolunteerProfileSection({ isPending }: { isPending: boolean }) {
  const {
    form: { control },
  } = useVolunteerProfileForm();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Volunteer Information</CardTitle>
        <CardDescription>
          Add details that help staff and instructors get to know you.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="grid gap-4">
          <FormInputField
            name="preferredName"
            autoComplete="nickname"
            control={control}
            label="Preferred Name"
          />

          <FormInputField name="pronouns" control={control} label="Pronouns" />

          <div className="grid grid-cols-2 gap-4">
            <FormInputField
              name="city"
              autoComplete="address-level2"
              control={control}
              label="City"
            />
            <FormInputField
              name="province"
              autoComplete="address-level1"
              control={control}
              label="Province"
            />
          </div>

          <FormTextareaField name="bio" control={control} label="Bio" />

          <div className="flex justify-end">
            <Button type="submit" pending={isPending}>
              Save Changes
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
