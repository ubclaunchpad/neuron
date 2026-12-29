"use client";

import { useEffect, useRef } from "react";
import { Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dropzone,
  DropzoneArea,
  DropzoneDescription,
  DropzoneHeader,
  DropzoneHint,
  DropzoneMedia,
  DropzoneOpenButton,
} from "@/components/ui/dropzone";
import { cropImageToSquare } from "@/lib/crop-image";
import { cn } from "@/lib/utils";

async function cropSquareImageFile(
  file: File,
  options: { size: number; mimeType: string; quality: number },
): Promise<string | null> {
  try {
    const { previewUrl } = await cropImageToSquare(file, options);
    return previewUrl;
  } catch {
    toast.error("Couldn't read that image. Try a different file.");
    return null;
  }
}

export type SquareImageInputProps = {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  /** What the image is, such as "cover image". Names the upload button. */
  imageLabel: string;
  fallbackText: string;
  alt?: string;
  removeLabel?: string;
  hint?: string;
  maxSize?: number;
  cropSize?: number;
  cropMimeType?: string;
  cropQuality?: number;
  className?: string;
};

export function SquareImageInput({
  value,
  onChange,
  imageLabel,
  fallbackText,
  alt,
  removeLabel = "Remove image",
  hint = "PNG, JPG, SVG, or WebP, up to 4 MB",
  maxSize = 4 * 1024 * 1024,
  cropSize = 512,
  cropMimeType = "image/webp",
  cropQuality = 0.8,
  className,
}: SquareImageInputProps) {
  const previousImageRef = useRef<string | null>(null);
  const cropRequestIdRef = useRef(0);

  useEffect(() => {
    const prev = previousImageRef.current;
    const next = value ?? null;

    if (prev && prev !== next && prev.startsWith("blob:")) {
      URL.revokeObjectURL(prev);
    }

    previousImageRef.current = next;
  }, [value]);

  useEffect(() => {
    return () => {
      // The form may retain the current URL across input remounts.
      cropRequestIdRef.current += 1;
    };
  }, []);

  const trimmedFallback = fallbackText.trim().slice(0, 2).toUpperCase();
  const normalizedFallback =
    trimmedFallback.length > 0 ? trimmedFallback : "IM";

  return (
    <Dropzone
      accept="image/*"
      multiple={false}
      maxSize={maxSize}
      onFilesChange={async (files) => {
        const requestId = ++cropRequestIdRef.current;
        const file = files[0]?.file;
        if (file instanceof File) {
          const previewUrl = await cropSquareImageFile(file, {
            size: cropSize,
            mimeType: cropMimeType,
            quality: cropQuality,
          });
          if (!previewUrl) return;
          if (cropRequestIdRef.current !== requestId) {
            URL.revokeObjectURL(previewUrl);
            return;
          }
          onChange(previewUrl);
        } else if (!file) {
          onChange(null);
        }
      }}
      onError={(errors) => {
        if (errors[0]) toast.error(errors[0]);
      }}
    >
      {/* One 16px gap everywhere: preview to button, and that column to
          the dropzone. The dropzone stretches to the column's height
          rather than the column stretching to fit the dropzone. */}
      <div
        data-slot="square-image-input"
        className={cn("flex flex-col gap-4 sm:flex-row", className)}
      >
        <div
          data-slot="square-image-input-preview"
          className="flex flex-col items-start gap-4"
        >
          <Avatar size="2xl" shape="rounded">
            <AvatarImage
              src={value ?? undefined}
              alt={alt ?? normalizedFallback}
            />
            <AvatarFallback>{normalizedFallback}</AvatarFallback>
          </Avatar>

          <Button
            type="button"
            size="sm"
            variant="destructive-outline"
            disabled={!value}
            onClick={() => {
              cropRequestIdRef.current += 1;
              onChange(null);
            }}
            className="w-full"
          >
            <Trash2 />
            <span>{removeLabel}</span>
          </Button>
        </div>

        <DropzoneArea className="min-w-0">
          <DropzoneHeader>
            <DropzoneMedia variant="icon">
              <Upload />
            </DropzoneMedia>

            <DropzoneDescription>
              Drag and drop or{" "}
              <DropzoneOpenButton
                variant="link-muted"
                size="inline"
                aria-label={`Click to upload ${imageLabel}`}
              >
                click to upload
              </DropzoneOpenButton>
              .
            </DropzoneDescription>

            <DropzoneHint>{hint}</DropzoneHint>
          </DropzoneHeader>
        </DropzoneArea>
      </div>
    </Dropzone>
  );
}
