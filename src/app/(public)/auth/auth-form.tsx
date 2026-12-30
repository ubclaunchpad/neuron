"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { CheckCircle2, CircleX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";

type AuthFormProps = Omit<ComponentProps<"form">, "title" | "className"> & {
  title: ReactNode;
  description?: ReactNode;
  primaryAction: ReactNode;
  footer: ReactNode;
};

/** Auth spacing: 4px heading copy, 24px fields, 32px action, 24px on each side of the separator. */
export function AuthForm({
  title,
  description,
  primaryAction,
  footer,
  children,
  ...props
}: AuthFormProps) {
  const titleId = useId();

  return (
    <section className="w-full max-w-lg" aria-labelledby={titleId}>
      <header className="space-y-1 px-8 pt-8 pb-6">
        <h1
          id={titleId}
          className="font-display text-3xl font-normal tracking-tight text-primary sm:text-4xl"
        >
          {title}
        </h1>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </header>
      <div className="flex flex-col gap-6 px-8 pb-8">
        <form aria-labelledby={titleId} {...props}>
          <div data-slot="auth-fields" className="flex flex-col gap-6">
            {children}
          </div>
          <div data-slot="auth-action" className="mt-8">
            {primaryAction}
          </div>
        </form>
        <Separator />
        <footer className="text-center text-sm text-secondary-foreground">
          {footer}
        </footer>
      </div>
    </section>
  );
}

export function AuthErrorAlert({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive-soft" role="alert" aria-live="assertive">
      <CircleX />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function AuthSuccessAlert({ children }: { children: ReactNode }) {
  return (
    <Alert variant="success" role="status" aria-live="polite">
      <CheckCircle2 className="h-4 w-4" />
      <AlertTitle>Success</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
