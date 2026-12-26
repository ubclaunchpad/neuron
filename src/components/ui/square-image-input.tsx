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

const MAX_SIZE_MB = 4;

export type SquareImageInputProps = {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  /** What the image is, such as "cover image". Names the upload button. */
  imageLabel: string;
  /** Its first two characters stand in for a missing image. */
  fallbackText: string;
  alt: string;
};

export function SquareImageInput({
  value,
  onChange,
  imageLabel,
  fallbackText,
  alt,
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

  const handleFile = async (file: File) => {
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      toast.error(
        `${file.name} is too large. Choose an image under ${MAX_SIZE_MB} MB.`,
      );
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image file.");
      return;
    }

    const requestId = ++cropRequestIdRef.current;
    const previewUrl = await cropImageToSquare(file).catch(() => null);
    if (!previewUrl) {
      toast.error("Couldn't read that image. Try a different file.");
      return;
    }
    if (cropRequestIdRef.current !== requestId) {
      URL.revokeObjectURL(previewUrl);
      return;
    }
    onChange(previewUrl);
  };

  return (
    <Dropzone accept="image/*" onFile={(file) => void handleFile(file)}>
      {/* One 16px gap everywhere: preview to button, and that column to
          the dropzone. The dropzone stretches to the column's height
          rather than the column stretching to fit the dropzone. */}
      <div
        data-slot="square-image-input"
        className="flex flex-col gap-4 sm:flex-row"
      >
        <div
          data-slot="square-image-input-preview"
          className="flex flex-col items-start gap-4"
        >
          <Avatar size="2xl" shape="rounded">
            <AvatarImage src={value ?? undefined} alt={alt} />
            <AvatarFallback>
              {fallbackText.slice(0, 2).toUpperCase()}
            </AvatarFallback>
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
            <span>Remove image</span>
          </Button>
        </div>

        <DropzoneArea className="min-w-0">
          <DropzoneHeader>
            <DropzoneMedia>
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

            <DropzoneHint>
              PNG, JPG, SVG, or WebP, up to {MAX_SIZE_MB} MB
            </DropzoneHint>
          </DropzoneHeader>
        </DropzoneArea>
      </div>
    </Dropzone>
  );
}
