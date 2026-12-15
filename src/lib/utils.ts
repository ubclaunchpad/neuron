import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Register custom font-size tokens from globals.css so tailwind-merge
// does not classify `text-md` as a color and strip it next to `text-primary`.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["md"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
