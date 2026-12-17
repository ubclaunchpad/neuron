"use client";

import { useEffect, useRef } from "react";
import { useWatch } from "react-hook-form";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dropzone,
  DropzoneArea,
  DropzoneDescription,
  DropzoneHeader,
  DropzoneHint,
  DropzoneLabel,
  DropzoneMedia,
} from "@/components/ui/dropzone";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { cropImageToSquare } from "@/lib/crop-image";
import { Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useClassForm } from "../class-form-provider";
import { FormFieldController } from "@/components/form/FormField";

export function ClassImageInput() {
  const {
    form: { control },
  } = useClassForm();

  const currentClassName = useWatch({ control, name: "name" });
  const imageValue = useWatch({ control, name: "image" });
  const previousImageRef = useRef<string | null>(imageValue ?? null);

  // Clean up previous blob URL whenever the image changes
  useEffect(() => {
    const prev = previousImageRef.current;
    const next = imageValue ?? null;

    if (prev && prev !== next && prev.startsWith("blob:")) {
      URL.revokeObjectURL(prev);
    }

    previousImageRef.current = next;
  }, [imageValue]);

  // Clean up the last blob URL when the component unmounts
  useEffect(() => {
    return () => {
      const last = previousImageRef.current;
      if (last?.startsWith("blob:")) {
        URL.revokeObjectURL(last);
      }
    };
  }, []);

  return (
    <FormFieldController control={control} name="image">
      {({ onChange, value }) => (
        <FieldSet>
          <FieldLegend variant="label">Cover image</FieldLegend>
          <FieldDescription>
            Shown on the class card. Images are cropped to a square.
          </FieldDescription>

          <Dropzone
            accept="image/*"
            multiple={false}
            maxSize={4 * 1024 * 1024 /* 4MB */}
            onFilesChange={async (files) => {
              const file = files[0]?.file;
              if (file instanceof File) {
                // Crop image
                const { previewUrl } = await cropImageToSquare(file, {
                  size: 512,
                  mimeType: "image/webp",
                  quality: 0.8,
                });

                onChange(previewUrl);
              } else if (!file) {
                onChange(null);
              }
            }}
            onError={(errors) => {
              toast.error(errors[0]);
            }}
          >
            {/* One 16px gap everywhere: preview to button, and that column to
                the dropzone. The dropzone stretches to the column's height
                rather than the column stretching to fit the dropzone. */}
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex flex-col items-start gap-4">
                <Avatar size="2xl" shape="rounded">
                  <AvatarImage
                    src={value ?? undefined}
                    alt={currentClassName}
                  />
                  <AvatarFallback>
                    {currentClassName.slice(0, 2).toUpperCase() || "CL"}
                  </AvatarFallback>
                </Avatar>

                <Button
                  size="sm"
                  variant="destructive-outline"
                  onClick={() => onChange(null)}
                  className="w-full"
                >
                  <Trash2 />
                  <span>Remove image</span>
                </Button>
              </div>
              <DropzoneArea className="min-w-0">
                <DropzoneHeader>
                  <DropzoneMedia variant="icon">
                    <Upload />
                  </DropzoneMedia>

                  <DropzoneDescription>
                    Drag and drop or{" "}
                    <DropzoneLabel>click to upload</DropzoneLabel>.
                  </DropzoneDescription>

                  <DropzoneHint>
                    PNG, JPG, SVG, or WebP, up to 4 MB
                  </DropzoneHint>
                </DropzoneHeader>
              </DropzoneArea>
            </div>
          </Dropzone>
        </FieldSet>
      )}
    </FormFieldController>
  );
}
