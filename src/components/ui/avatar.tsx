"use client";

import type * as React from "react";
import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { getEntityAccentColor } from "@/lib/entity-accent";
import { cn } from "@/lib/utils";

function Avatar({
  className,
  size = "default",
  shape = "rounded",
  ...props
}: AvatarPrimitive.Root.Props & {
  size?: "default" | "sm" | "md" | "lg" | "xl" | "2xl" | "full";
  shape?: "circle" | "rounded" | "lg";
}) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={size}
      className={cn(
        "group/avatar relative flex aspect-square shrink-0 overflow-hidden select-none [container-type:inline-size]",
        {
          sm: "size-6",
          default: "size-8",
          md: "size-10",
          lg: "size-10.5",
          xl: "size-22",
          "2xl": "size-35",
          full: "w-full h-auto",
        }[size],
        { circle: "rounded-full", rounded: "rounded-md", lg: "rounded-lg" }[
          shape
        ],
        className,
      )}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: AvatarPrimitive.Image.Props) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      className={cn("aspect-square size-full object-cover", className)}
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  children,
  ...props
}: AvatarPrimitive.Fallback.Props & { children?: string }) {
  const bgColor = getEntityAccentColor(children);

  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      style={{ "--avatar-bg": bgColor } as React.CSSProperties}
      className={cn(
        "flex size-full items-center justify-center bg-(--avatar-bg) text-sm leading-none font-medium text-primary-foreground",
        "group-data-[size=sm]/avatar:text-xs group-data-[size=md]/avatar:text-base group-data-[size=lg]/avatar:text-lg group-data-[size=xl]/avatar:text-3xl group-data-[size=2xl]/avatar:text-5xl group-data-[size=full]/avatar:text-[50cqw]",
        className,
      )}
      {...props}
    >
      {children}
    </AvatarPrimitive.Fallback>
  );
}

export { Avatar, AvatarImage, AvatarFallback };

/** Image and deterministic initials for user and class identities. */
export function UserAvatar({
  src,
  fallbackText,
  className,
  ...props
}: React.ComponentProps<typeof Avatar> & {
  src?: string | null;
  fallbackText: string;
}) {
  return (
    <Avatar className={cn("pointer-events-none", className)} {...props}>
      <AvatarImage src={src ?? undefined} alt={fallbackText} />
      <AvatarFallback>{fallbackText.slice(0, 2).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}
