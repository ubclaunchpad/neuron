"use client";

import { ChevronDown, MapPin, Video } from "lucide-react";
import { useEffect } from "react";
import { useFormState, useWatch } from "react-hook-form";

import { CLASS_CATEGORIES } from "@/components/classes/constants";
import { FormFieldController } from "@/components/form/FormField";
import { FormInputField } from "@/components/form/FormInput";
import { FormError, FormFieldLayout } from "@/components/form/FormLayout";
import { FormSelectField } from "@/components/form/FormSelect";
import { FormTextareaField } from "@/components/form/FormTextarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { LabelRequiredMarker } from "@/components/ui/label";
import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../../ui/dropdown-menu";
import { InputGroupButton } from "../../../ui/input-group";
import { useClassForm } from "../class-form-provider";
import { LocationType } from "@/models/api/class";
import { ClassImageInput } from "./class-image-input";

export function ClassGeneralSection() {
  const {
    form: { control, setValue, getValues, trigger },
  } = useClassForm();
  // The form in context never changes, so its own formState can be out of date.
  const { isSubmitted } = useFormState({ control });

  const category = useWatch({ control, name: "category" });
  const isExercise = category?.includes("Exercise") ?? false;

  useEffect(() => {
    if (isExercise && !getValues("levelRange")) {
      setValue("levelRange", [1, 4], {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  }, [isExercise, setValue, getValues]);

  const locationType = useWatch({ control, name: "locationType" });

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Details</CardTitle>
        <CardDescription>
          What volunteers and instructors see about this class.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <FieldGroup>
          <FormInputField
            control={control}
            name="name"
            label="Title"
            placeholder="e.g. Art from the Heart"
            required
          />

          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <FormSelectField
              control={control}
              name="category"
              label="Category"
              placeholder="Choose a category"
              required
            >
              <SelectGroup>
                <SelectLabel>Class Categories</SelectLabel>
                {CLASS_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectGroup>
            </FormSelectField>

            <FormInputField
              control={control}
              name="subcategory"
              label="Subcategory"
              placeholder="Optional, e.g. Chair yoga"
            />
          </div>

          {isExercise && (
            <FormFieldController control={control} name="levelRange">
              {({ onChange, value, ...field }) => (
                <FieldSet>
                  <FieldLegend
                    variant="label"
                    className="w-full flex justify-between items-end"
                  >
                    <span>
                      Levels <LabelRequiredMarker />
                    </span>
                    <span className="text-sm">
                      Level {value?.[0] ?? 1}{" "}
                      {value?.[0] !== value?.[1] && `- ${value?.[1] ?? 4}`}
                    </span>
                  </FieldLegend>

                  <div className="flex flex-col gap-2">
                    <Slider
                      min={1}
                      max={4}
                      step={1}
                      value={value ?? [1, 4]}
                      onValueChange={onChange}
                      getAriaLabel={(index) =>
                        index === 0 ? "Lowest level" : "Highest level"
                      }
                      {...field}
                    />

                    {/* Labels for each level */}
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Level 1</span>
                      <span>Level 2</span>
                      <span>Level 3</span>
                      <span>Level 4</span>
                    </div>
                  </div>

                  <FormError />
                </FieldSet>
              )}
            </FormFieldController>
          )}

          <FormTextareaField
            control={control}
            name="description"
            label="About this class"
            placeholder="What happens in a session, and who it's for"
          />

          <FormFieldController control={control} name="location">
            {({ value, onChange, ...field }) => (
              <FormFieldLayout
                label="Location"
                description="A meeting link for online classes, or an address for in-person ones."
              >
                <InputGroup>
                  <InputGroupAddon align="inline-start">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <InputGroupButton variant="ghost" size="sm">
                          {locationType === LocationType.InPerson ? (
                            <>
                              <MapPin />
                              In-person
                            </>
                          ) : (
                            <>
                              <Video />
                              Online
                            </>
                          )}
                          <ChevronDown />
                        </InputGroupButton>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-auto">
                        <DropdownMenuRadioGroup
                          value={locationType ?? undefined}
                          onValueChange={(value) => {
                            setValue("locationType", value as LocationType, {
                              shouldDirty: true,
                            });
                            if (isSubmitted) {
                              void trigger("location");
                            }
                          }}
                        >
                          <DropdownMenuRadioItem
                            value={LocationType.InPerson}
                            closeOnClick
                          >
                            <MapPin />
                            In-person
                          </DropdownMenuRadioItem>
                          <DropdownMenuRadioItem
                            value={LocationType.MeetingLink}
                            closeOnClick
                          >
                            <Video />
                            Online
                          </DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </InputGroupAddon>
                  <InputGroupInput
                    {...field}
                    value={value ?? ""}
                    onChange={onChange}
                    placeholder={
                      locationType === LocationType.MeetingLink
                        ? "https://zoom.us/j/..."
                        : "e.g. 123 Main St, Room 101"
                    }
                  />
                </InputGroup>
              </FormFieldLayout>
            )}
          </FormFieldController>

          <ClassImageInput />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
