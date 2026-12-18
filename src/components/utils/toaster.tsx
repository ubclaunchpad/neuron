"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner theme="light" className="group" position="top-center" {...props} />
  );
};

export { Toaster };
