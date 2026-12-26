"use client";

import { cn } from "@/lib/utils";
import * as React from "react";

type DropzoneContextValue = {
  inputId: string;
  openFileDialog: () => void;
  onFile: (file: File) => void;
};

const DropzoneContext = React.createContext<DropzoneContextValue | null>(null);

function useDropzoneContext() {
  const ctx = React.useContext(DropzoneContext);
  if (!ctx) {
    throw new Error("Dropzone components must be used within <Dropzone>.");
  }
  return ctx;
}

/** Takes one file at a time, dropped on the area or picked from the dialog. */
function Dropzone({
  accept,
  onFile,
  children,
}: {
  /** Filters the file dialog only. A dropped file can be of any type. */
  accept: string;
  onFile: (file: File) => void;
  children: React.ReactNode;
}) {
  const inputId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const openFileDialog = () => inputRef.current?.click();

  return (
    <DropzoneContext.Provider value={{ inputId, openFileDialog, onFile }}>
      {children}
      {/* Hidden file input lives in the provider, not the visual dropzone */}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Picking the same file again must fire another change event.
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </DropzoneContext.Provider>
  );
}

function DropzoneArea({ className, ...props }: React.ComponentProps<"div">) {
  const { openFileDialog, onFile } = useDropzoneContext();
  const [isDragging, setIsDragging] = React.useState(false);

  const handleDrag = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      data-state={isDragging ? "active" : "idle"}
      className={cn(
        // group lets inner components respond to data-state
        "group/dropzone flex min-w-0 flex-1 flex-col items-center justify-center gap-4",
        "rounded-lg border border-dashed border-border bg-background p-6 text-center md:p-12",
        "cursor-pointer transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "data-[state=active]:border-primary/60 data-[state=active]:bg-primary/5",
        className,
      )}
      onClick={openFileDialog}
      onDragEnter={(event) => {
        handleDrag(event);
        setIsDragging(true);
      }}
      onDragLeave={(event) => {
        handleDrag(event);
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDragOver={handleDrag}
      onDrop={(event) => {
        handleDrag(event);
        setIsDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
      {...props}
    />
  );
}

function DropzoneLabel({ className, ...props }: React.ComponentProps<"label">) {
  const { inputId } = useDropzoneContext();

  return (
    <label
      htmlFor={inputId}
      className={cn("cursor-pointer hover:underline", className)}
      // The label opens the dialog itself. Stop the area opening it again.
      onClick={(event) => event.stopPropagation()}
      {...props}
    />
  );
}

function DropzoneHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropzone-header"
      className={cn(
        "flex max-w-sm flex-col items-center gap-2 text-center",
        className,
      )}
      {...props}
    />
  );
}

function DropzoneMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropzone-media"
      className={cn(
        "mb-2 flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
        "group-data-[state=active]/dropzone:bg-primary group-data-[state=active]/dropzone:text-primary-foreground",
        className,
      )}
      {...props}
    />
  );
}

function DropzoneDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="dropzone-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function DropzoneHint({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="dropzone-hint"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dropzone,
  DropzoneArea,
  DropzoneDescription,
  DropzoneHeader,
  DropzoneHint,
  DropzoneLabel,
  DropzoneMedia,
};
